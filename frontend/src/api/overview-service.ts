import type { OverviewResult } from '@/data/types'

// 概览只需要各模块记录的状态计数，直接读 localStorage 即可，
// 不必经过 local-store（那条链路会把整份示例种子拉进首屏脚本）。
const STORAGE_KEY = 'survey-field-desk:entries'

type StoredRow = {
  status?: string
  pending?: boolean
  abnormal?: boolean
}

function readStored(): Record<string, StoredRow[]> {
  if (typeof window === 'undefined' || !window.localStorage) return {}
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) return {}
  try {
    return JSON.parse(raw) as Record<string, StoredRow[]>
  } catch {
    return {}
  }
}

function summarize(stored: Record<string, StoredRow[]>): Promise<OverviewResult> {
  // 模块清单本身很小，且概览要按固定 18 个模块口径统计；元数据独立成块、体量可控。
  return import('@/data/modules').then(({ MODULE_BY_KEY }) => {
    const modules = [...MODULE_BY_KEY.values()].map((meta) => {
      const entries = stored[meta.key] ?? []
      return {
        name: meta.name,
        created: entries.length,
        pending: entries.filter((row) => row.pending).length,
        abnormal: entries.filter((row) => row.abnormal).length,
      }
    })
    const cards = [
      { label: '业务模块', value: modules.length },
      { label: '登记总量', value: modules.reduce((sum, item) => sum + item.created, 0) },
      { label: '待处理', value: modules.reduce((sum, item) => sum + item.pending, 0) },
      { label: '异常量', value: modules.reduce((sum, item) => sum + item.abnormal, 0) },
    ]
    return { cards, modules }
  })
}

export async function loadOverview(): Promise<OverviewResult> {
  // 首次访问时本地还没有数据：按需动态加载数据层完成示例播种，
  // 之后概览直接读 localStorage，不再下载种子与数据服务。
  if (typeof window !== 'undefined' && window.localStorage && !window.localStorage.getItem(STORAGE_KEY)) {
    const { allRows } = await import('@/data/local-store')
    allRows() // 触发播种写入 localStorage
  }
  return summarize(readStored())
}
