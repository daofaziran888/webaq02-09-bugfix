import { SEED_ROWS } from './seed'
import type { EntryRow, HandoverReceipt } from './types'

// 本地持久化：数据放在 localStorage 里，刷新、关掉再打开都还在。
const STORAGE_KEY = 'survey-field-desk:entries'
// 外业接续回执独立存放，避免污染各业务模块的标准记录结构。
const RECEIPTS_KEY = 'survey-field-desk:handover-receipts'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readStorage(): Record<string, EntryRow[]> {
  const fallback = clone(SEED_ROWS)
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback
  }
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, EntryRow[]>
    return { ...fallback, ...parsed }
  } catch {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
}

let cache: Record<string, EntryRow[]> | null = null

export function allRows(): Record<string, EntryRow[]> {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function listRows(key: string): EntryRow[] {
  return allRows()[key] ?? []
}

export function saveRows(key: string, rows: EntryRow[]): void {
  const next = { ...allRows(), [key]: rows }
  cache = next
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  }
}

export function resetRows(key: string): EntryRow[] {
  const rows = clone(SEED_ROWS[key] ?? [])
  saveRows(key, rows)
  return rows
}

export function storageKey(): string {
  return STORAGE_KEY
}

/* ------------------------------------------------------------------ */
/* 外业接续回执持久化                                                 */
/* ------------------------------------------------------------------ */

let receiptCache: HandoverReceipt[] | null = null

function readReceipts(): HandoverReceipt[] {
  if (receiptCache !== null) return receiptCache
  if (typeof window === 'undefined' || !window.localStorage) {
    receiptCache = []
    return receiptCache
  }
  const raw = window.localStorage.getItem(RECEIPTS_KEY)
  if (!raw) {
    receiptCache = []
    return receiptCache
  }
  try {
    receiptCache = JSON.parse(raw) as HandoverReceipt[]
  } catch {
    receiptCache = []
  }
  return receiptCache
}

export function listReceipts(): HandoverReceipt[] {
  return readReceipts().map((item) => ({ ...item }))
}

export function saveReceipts(receipts: HandoverReceipt[]): void {
  receiptCache = receipts.map((item) => ({ ...item }))
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(RECEIPTS_KEY, JSON.stringify(receiptCache))
  }
}

export function resetReceipts(): void {
  saveReceipts([])
}
