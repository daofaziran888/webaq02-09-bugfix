/**
 * 外业接续办理工作流。
 *
 * 规则要点（与 handover-rules.ts 配合）：
 * - 撤回生效后，同一份旧区域不能再被新交接领取（确认动作已在交接规则里拦截）；
 * - 原接手人员返回接续旧单时，只有「已真正开始、尚未办结、且有合法新测区覆盖」
 *   的测线才能办理接收；
 * - 同一条共用测线即使有两个合法接续范围，一次续办也只能选定其中一个新测区，
 *   已接走的测线不能被第二个测区重复接收；
 * - 尚未开始的观测没有任何接收依据，一律不能标记为已接走；
 * - 每次实际接收都落一张接续回执，回执能查到共用测线最终进入了哪个新测区；
 * - 测区登记侧只能在被选中的有效区域看到被采用的观测，已办结的其他段仍归原班。
 */
import { listRows, saveRows, listReceipts, saveReceipts } from '@/data/local-store'
import type { ActionResult, EntryRow, HandoverReceipt } from '@/data/types'
import {
  DONE_STATUS,
  evaluateLine,
  eligibleZonesForLine,
  handoverLines,
  isLineDone,
  lineKey,
  zoneCoversLine,
  zoneByName,
} from './handover-rules'

const MODULE = 'leveling'

/** 测线视图：供接续面板展示每段的开始/办结状态与接续资格。 */
export interface LineStatusView {
  line: string
  observationId: number
  status: string
  started: boolean
  done: boolean
  eligibility: ReturnType<typeof evaluateLine>['kind']
  reasonText: string
  candidateZones: { id: number; name: string }[]
  adoptedZone: string
  receiptNo: string
}

export interface ContinuationDetail {
  handover: EntryRow | null
  withdrawnZone: EntryRow | undefined
  lines: LineStatusView[]
  receipts: HandoverReceipt[]
}

const REASON_TEXT: Record<LineStatusView['eligibility'], string> = {
  eligible: '现场作业已开始且未办结，可接续到合法新测区',
  'blocked-not-started': '现场尚未开始，没有任何接收依据，不能接走',
  'blocked-done': '该段已办结，成果仍归原班，不再接续',
  'blocked-coverage': '已开始但没有已确认且覆盖该测线的新测区，暂不能接续',
}

function receiptByLine(): Map<string, HandoverReceipt> {
  const map = new Map<string, HandoverReceipt>()
  for (const receipt of listReceipts()) map.set(receipt.line, receipt)
  return map
}

function nextReceiptNo(now: Date): string {
  const ymd = now.toISOString().slice(0, 10).replace(/-/g, '')
  const seq = listReceipts().filter((item) => item.receiptNo.includes(`RC-${ymd}-`)).length + 1
  return `RC-${ymd}-${String(seq).padStart(3, '0')}`
}

/** 原单详情：哪些段已经开始、哪些可接续、共用线已进哪个新测区。 */
export function handoverContinuationDetail(handoverId: number): ContinuationDetail {
  const handover = listRows('handover').find((row) => Number(row.id) === Number(handoverId)) ?? null
  const zones = listRows('zone')
  const levelingRows = listRows(MODULE)
  const receipts = receiptByLine()

  const lines: LineStatusView[] = handover
    ? handoverLines(handover, levelingRows).map((row) => {
        const line = lineKey(row)
        const evaluation = evaluateLine(zones, levelingRows, line)
        const existing = receipts.get(line)
        return {
          line,
          observationId: Number(row.id),
          status: String(row.status),
          started: evaluation.started,
          done: isLineDone(levelingRows, line),
          eligibility: evaluation.kind,
          reasonText: REASON_TEXT[evaluation.kind],
          candidateZones: evaluation.zones.map((zone) => ({
            id: Number(zone.id),
            name: String(zone['测区名称']),
          })),
          adoptedZone: existing?.zone ?? '',
          receiptNo: existing?.receiptNo ?? '',
        }
      })
    : []

  return {
    handover,
    withdrawnZone: handover ? zoneByName(zones, String(handover['交接区域'])) : undefined,
    lines,
    receipts: listReceipts().filter((receipt) => receipt.handoverId === Number(handoverId)),
  }
}

export interface ReceiveRequest {
  line: string
  zone: string
}

/**
 * 执行一次续办：整批校验通过后才统一落盘，保证同一次办理要么全部生效要么全部不生效。
 */
export function processContinuation(
  handoverId: number,
  requests: ReceiveRequest[],
): ActionResult {
  const handover = listRows('handover').find((row) => Number(row.id) === Number(handoverId))
  if (!handover) return { ok: false, message: '没有找到需要接续的外业交接' }

  const zones = listRows('zone')
  const levelingRows = listRows(MODULE)
  const ownLines = new Set(handoverLines(handover, levelingRows).map((row) => lineKey(row)))
  const existing = receiptByLine()

  if (requests.length === 0) {
    return { ok: false, message: '请选择至少一条实际接收的测线' }
  }

  // 去重：同一次续办里同一条测线不允许重复提交。
  const seen = new Set<string>()
  for (const request of requests) {
    if (seen.has(request.line)) {
      return { ok: false, message: `测线 ${request.line} 在同一次续办中重复提交` }
    }
    seen.add(request.line)
  }

  // 整批前置校验。
  for (const request of requests) {
    if (!ownLines.has(request.line)) {
      return { ok: false, message: `测线 ${request.line} 不属于交接 ${handover['登记编号']}` }
    }
    if (existing.has(request.line)) {
      const prior = existing.get(request.line)!
      return {
        ok: false,
        message: `测线 ${request.line} 已由回执 ${prior.receiptNo} 接入「${prior.zone}」，不能被第二个测区重复接收`,
      }
    }
    const evaluation = evaluateLine(zones, levelingRows, request.line)
    if (evaluation.kind !== 'eligible') {
      return { ok: false, message: `测线 ${request.line} 不能接续：${REASON_TEXT[evaluation.kind]}` }
    }
    const target = zoneByName(zones, request.zone)
    if (!target || target.status !== DONE_STATUS || !zoneCoversLine(target, request.line)) {
      return {
        ok: false,
        message: `「${request.zone}」不是覆盖测线 ${request.line} 的已确认合法测区，不能接收该观测`,
      }
    }
  }

  // 校验通过：写观测标记 + 回执。
  const now = new Date()
  const newReceipts: HandoverReceipt[] = []
  const nextLeveling = levelingRows.map((row) => ({ ...row }))
  for (const request of requests) {
    const index = nextLeveling.findIndex((row) => lineKey(row) === request.line)
    if (index < 0) continue
    const receipt: HandoverReceipt = {
      receiptNo: nextReceiptNo(now),
      handoverId: Number(handover.id),
      handoverNo: String(handover['登记编号']),
      line: request.line,
      zone: request.zone,
      observationId: Number(nextLeveling[index].id),
      observationModule: MODULE,
      receiver: String(handover['接手人员']),
      issuedAt: now.toISOString(),
      note: `接续交接 ${handover['登记编号']}，测线实际接入${request.zone}`,
    }
    newReceipts.push(receipt)
    nextLeveling[index] = {
      ...nextLeveling[index],
      接续状态: '已接走',
      接续回执: receipt.receiptNo,
      接收测区: request.zone,
    }
  }

  saveRows(MODULE, nextLeveling)
  saveReceipts([...listReceipts(), ...newReceipts])
  const summary = newReceipts
    .map((receipt) => `${receipt.line}→${receipt.zone}（${receipt.receiptNo}）`)
    .join('；')
  return { ok: true, message: `接续办理完成：${summary}` }
}

/** 某条测线当前的接收回执（用于判断共用线最终归属）。 */
export function receiptForLine(line: string): HandoverReceipt | undefined {
  return listReceipts().find((receipt) => receipt.line === line)
}

/** 测区登记侧：只返回实际被该有效区域接收的观测。 */
export function adoptedObservationsForZone(zoneName: string): EntryRow[] {
  return listRows(MODULE).filter(
    (row) => String(row['接收测区'] ?? '') === zoneName && row['接续状态'] === '已接走',
  )
}

/** 已办结且未被接续的段：仍是原班的实际结果。 */
export function originalCrewFinishedLines(handoverId: number): EntryRow[] {
  const handover = listRows('handover').find((row) => Number(row.id) === Number(handoverId))
  if (!handover) return []
  const taken = new Set(listReceipts().map((receipt) => receipt.line))
  return handoverLines(handover, listRows(MODULE)).filter(
    (row) => row.status === DONE_STATUS && !taken.has(lineKey(row)),
  )
}

/** 当前可选的合法接续测区（已确认）。 */
export function availableSuccessorZones(): EntryRow[] {
  return listRows('zone').filter((zone) => zone.status === DONE_STATUS)
}

export { eligibleZonesForLine }
