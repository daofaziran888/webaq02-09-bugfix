import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'zone'
export const ENTITY = '测区登记'
export const NAME = '测区登记'
export const OPERATION_TERM = "登记测区"
export const FIELDS = ["测区名称", "坐标范围", "作业日期", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["测区名称", "坐标范围", "作业日期"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"登记测区": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}

/** 查询测区关联的控制点列表 */
export function zoneControlPoints(zoneName: string): EntryRow[] {
  const controls = listRows('control')
  const zone = listRows('zone').find(r => r['测区名称'] === zoneName)
  if (!zone) return []
  return controls.filter(c => String(c['点号']).startsWith(zoneName.slice(0, 2)))
}

/** 查询测区内进行中的交接 */
export function zoneActiveHandovers(zoneName: string): EntryRow[] {
  const handovers = listRows('handover')
  return handovers.filter(h => 
    h['交接区域'] === zoneName && h.status === '已确认'
  )
}

/** 测区关联的 GNSS 定位记录 */
export function zoneGnssRecords(zoneName: string): EntryRow[] {
  const gnssRecords = listRows('gnss')
  const controls = zoneControlPoints(zoneName)
  const controlPointIds = new Set(controls.map(c => String(c['点号'])))
  return gnssRecords.filter(g => controlPointIds.has(String(g['点号'])))
}

/**
 * 接续恢复后，该测区实际接收采用的观测。
 * 只有正式办理过接续、且回执指向本测区的观测才会出现；
 * 没有任何接收依据的观测、或被其他合法测区接收的共用线，都不会混入本测区。
 */
export function zoneAdoptedObservations(zoneName: string): EntryRow[] {
  return listRows('leveling').filter(
    (row) => row['接续状态'] === '已接走' && String(row['接收测区'] ?? '') === zoneName,
  )
}