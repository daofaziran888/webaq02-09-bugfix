/** 工作台的记录、分页结果与操作回执。 */

export type EntryRow = {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  [field: string]: string | number | boolean
}

export type ModuleMeta = {
  key: string
  name: string
  entity: string
  desc: string
  fields: string[]
  statuses: string[]
  actions: string[]
  actionTargets: Record<string, string>
  hold?: { action: string; source: string; match_field: string; source_status: string; message: string } | null
  metrics: string[]
}

export type PageResult = {
  items: EntryRow[]
  total: number
  page: number
  size: number
}

export type ActionResult = {
  ok: boolean
  message: string
}

export type OverviewResult = {
  cards: { label: string; value: number }[]
  modules: { name: string; created: number; pending: number; abnormal: number }[]
}

/** 外业接续（续办）回执：同一份旧交接的一次实际接收结果。 */
export type HandoverReceipt = {
  /** 回执编号，例如 RC-20261210-001 */
  receiptNo: string
  /** 被接续的旧交接记录 id */
  handoverId: number
  /** 旧交接登记编号，例如 HAND-0004 */
  handoverNo: string
  /** 本次实际接收的测线（观测段）标识 */
  line: string
  /** 共用测线实际进入的新测区名称 */
  zone: string
  /** 对应观测记录 id */
  observationId: number
  /** 观测模块，当前为水准观测 leveling */
  observationModule: string
  /** 原交接的接手人员（接续人） */
  receiver: string
  /** 办理时间 ISO 字符串 */
  issuedAt: string
  /** 备注 */
  note: string
}
