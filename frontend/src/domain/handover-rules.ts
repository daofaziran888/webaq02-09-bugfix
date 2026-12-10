/**
 * 外业交接接续规则（纯函数，不直接写库）。
 *
 * 背景：测区被「撤回」后，交接不能再像正常区域一样确认。但已经真正开始的
 * 现场作业与尚未开始的待办，接续资格不同：
 *
 * - 已开始的观测段：现场已有实际成果，允许原接手人员接续到合法的新测区；
 * - 未开始的观测段：没有任何接收依据，任何新交接都不能领取，也不能标记为已接走。
 *
 * 本模块只做判定，落盘动作在 handover.ts / local-service.ts 里完成，
 * 避免与列表存储层形成循环依赖。
 */
import type { EntryRow } from '@/data/types'

export const STARTED_STATUS = '待确认'
export const DONE_STATUS = '已确认'
export const NOT_STARTED_STATUS = '草稿'
export const WITHDRAWN_STATUS = '已撤回'

/** 测线标识：水准观测用「起点号→终点号」表示一段现场测线。 */
export function lineKey(row: EntryRow): string {
  return `${String(row['起点号'])}→${String(row['终点号'])}`
}

/** 交接单对应的旧测区：交接区域名称在测区登记中按名称精确匹配。 */
export function zoneByName(zones: EntryRow[], zoneName: string): EntryRow | undefined {
  return zones.find((zone) => String(zone['测区名称']) === String(zoneName))
}

/** 一条测线是否已真正开始（存在非草稿、非撤回的观测记录）。 */
export function isLineStarted(levelingRows: EntryRow[], line: string): boolean {
  return levelingRows.some(
    (row) => lineKey(row) === line && row.status !== NOT_STARTED_STATUS && row.status !== WITHDRAWN_STATUS,
  )
}

/** 一条测线是否已办结（观测记录已确认）。 */
export function isLineDone(levelingRows: EntryRow[], line: string): boolean {
  return levelingRows.some((row) => lineKey(row) === line && row.status === DONE_STATUS)
}

/** 测区的「覆盖测线」附注：登记时以逗号分隔写入共享测线标识。 */
export function zoneCoveredLines(zone: EntryRow): string[] {
  return String(zone['附注'] ?? '')
    .split(/[，,、\s]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

/** 新测区是否正式覆盖某条测线。 */
export function zoneCoversLine(zone: EntryRow, line: string): boolean {
  return zoneCoveredLines(zone).includes(line)
}

/** 接续目标必须是已确认、且正式覆盖该测线的新测区。 */
export function eligibleZonesForLine(zones: EntryRow[], line: string): EntryRow[] {
  return zones.filter(
    (zone) => zone.status === DONE_STATUS && zoneCoversLine(zone, line),
  )
}

/**
 * 一段观测的接续资格。
 * - eligible：已开始未办结，且存在合法接续测区，可办理接续；
 * - blocked-not-started：尚未开始，没有接收依据，禁止领取；
 * - blocked-done：已办结，成果仍归原班，不再接续；
 * - blocked-coverage：已开始但没有合法（已确认且覆盖该线）的新测区。
 */
export type ContinuationEligibility =
  | { kind: 'eligible'; line: string; started: boolean; zones: EntryRow[] }
  | { kind: 'blocked-not-started' | 'blocked-done' | 'blocked-coverage'; line: string; started: boolean; zones: EntryRow[] }

export function evaluateLine(
  zones: EntryRow[],
  levelingRows: EntryRow[],
  line: string,
): ContinuationEligibility {
  const started = isLineStarted(levelingRows, line)
  const done = isLineDone(levelingRows, line)
  const zonesForLine = eligibleZonesForLine(zones, line)
  if (done) {
    return { kind: 'blocked-done', line, started, zones: zonesForLine }
  }
  if (!started) {
    return { kind: 'blocked-not-started', line, started, zones: zonesForLine }
  }
  if (zonesForLine.length === 0) {
    return { kind: 'blocked-coverage', line, started, zones: zonesForLine }
  }
  return { kind: 'eligible', line, started, zones: zonesForLine }
}

/** 交接单关联的观测段（水准观测记录，按交接区域附注约定）。 */
export function handoverLines(handover: EntryRow, levelingRows: EntryRow[]): EntryRow[] {
  const region = String(handover['交接区域'] ?? '')
  return levelingRows.filter((row) =>
    String(row['附注'] ?? '')
      .split(/[，,、\s]+/)
      .map((item) => item.trim())
      .includes(region),
  )
}

/**
 * 「确认交接」动作的拦截规则。
 *
 * 交接区域指向的测区已撤回时：
 * - 不允许再把该交接确认成有效交接（无论是重复确认旧单，还是领取同一份旧区域的新单）；
 * - 已开始的现场作业改走「接续办理」，未开始的待办没有任何接续资格。
 * 返回拦截原因；返回 undefined 表示按通用动作规则继续。
 */
export function confirmHandoverBlockReason(
  handover: EntryRow,
  zones: EntryRow[],
  levelingRows: EntryRow[],
): string | undefined {
  const zone = zoneByName(zones, String(handover['交接区域'] ?? ''))
  if (!zone || zone.status !== WITHDRAWN_STATUS) return undefined

  const lines = handoverLines(handover, levelingRows)
  const hasStarted = lines.some((row) =>
    row.status !== NOT_STARTED_STATUS && row.status !== WITHDRAWN_STATUS,
  )
  if (hasStarted) {
    return '交接区域「'
      .concat(String(handover['交接区域']))
      .concat('」已撤回：已开始的现场作业须按「接续办理」接入合法新测区，不能直接确认交接')
  }
  return '交接区域「'
    .concat(String(handover['交接区域']))
    .concat('」已撤回且现场作业尚未开始：没有接收依据，不能确认或领取该交接')
}
