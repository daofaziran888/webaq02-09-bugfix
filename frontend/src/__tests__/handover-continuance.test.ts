// @ts-nocheck
/**
 * 外业接续规则与办理工作流的单元测试。
 * 覆盖：撤回区域确认拦截、四类接续资格、整批原子性、共用线唯一归属、
 * 未开始观测禁止接走、测区采用隔离、原班已办结成果保留。
 */
import { describe, it, expect, beforeEach } from 'vitest'

import { listRows, saveRows, resetRows, resetReceipts, listReceipts } from '../data/local-store'
import {
  confirmHandoverBlockReason,
  evaluateLine,
  eligibleZonesForLine,
  isLineStarted,
  lineKey,
  zoneCoversLine,
} from '../domain/handover-rules'
import {
  handoverContinuationDetail,
  processContinuation,
  adoptedObservationsForZone,
  originalCrewFinishedLines,
  receiptForLine,
} from '../domain/handover-continuance'

const S1 = 'BL-S1→BL-S1-END'
const S2 = 'BL-S2→BL-S2-END'
const S3 = 'BL-S3→BL-S3-END'

function seedLeveling() {
  return [
    { id: 4, status: '待确认', pending: true, abnormal: false, '起点号': 'BL-S1', '终点号': 'BL-S1-END', '高差值': '1.284', '登记编号': 'LEVE-0004', '负责人': '吴工', '生效版本': 'v1', '附注': '北岭测区' },
    { id: 5, status: '草稿', pending: true, abnormal: false, '起点号': 'BL-S2', '终点号': 'BL-S2-END', '高差值': '', '登记编号': 'LEVE-0005', '负责人': '吴工', '生效版本': 'v1', '附注': '北岭测区' },
    { id: 6, status: '已确认', pending: false, abnormal: false, '起点号': 'BL-S3', '终点号': 'BL-S3-END', '高差值': '-0.642', '登记编号': 'LEVE-0006', '负责人': '吴工', '生效版本': 'v1', '附注': '北岭测区' },
  ]
}

function seedZones() {
  return [
    { id: 4, status: '已撤回', pending: false, abnormal: true, '测区名称': '北岭测区', '坐标范围': 'X:41200-41800', '作业日期': '2026-11-18', '登记编号': 'ZONE-0004', '负责人': '吴工', '生效版本': 'v1', '附注': '旧测区' },
    { id: 5, status: '已确认', pending: false, abnormal: false, '测区名称': '北岭新测区A', '坐标范围': 'X:41200-41500', '作业日期': '2026-12-01', '登记编号': 'ZONE-0005', '负责人': '郑工', '生效版本': 'v2', '附注': S1 },
    { id: 6, status: '已确认', pending: false, abnormal: false, '测区名称': '北岭新测区B', '坐标范围': 'X:41500-41800', '作业日期': '2026-12-01', '登记编号': 'ZONE-0006', '负责人': '王工', '生效版本': 'v2', '附注': S1 },
  ]
}

function seedHandovers() {
  return [
    { id: 4, status: '待确认', pending: true, abnormal: false, '交出人员': '赵班', '接手人员': '吴工', '交接区域': '北岭测区', '登记编号': 'HAND-0004', '负责人': '吴工', '生效版本': 'v1', '附注': '北岭测区外业交接' },
  ]
}

beforeEach(() => {
  saveRows('leveling', seedLeveling())
  saveRows('zone', seedZones())
  saveRows('handover', seedHandovers())
  resetReceipts()
})

describe('撤回区域确认拦截', () => {
  it('已开始作业的撤回区域：确认交接被拦截并引导接续', () => {
    const handover = listRows('handover')[0]
    const reason = confirmHandoverBlockReason(handover, listRows('zone'), listRows('leveling'))
    expect(reason).toBeTruthy()
    expect(reason).toContain('已撤回')
    expect(reason).toContain('接续办理')
  })

  it('未开始作业的撤回区域：确认交接以无接收依据拦截', () => {
    // 把所有观测置为草稿（未开始）
    const leveling = listRows('leveling').map((r) => ({ ...r, status: '草稿', pending: true }))
    saveRows('leveling', leveling)
    const handover = listRows('handover')[0]
    const reason = confirmHandoverBlockReason(handover, listRows('zone'), listRows('leveling'))
    expect(reason).toBeTruthy()
    expect(reason).toContain('没有接收依据')
  })

  it('区域未撤回时不拦截', () => {
    const zones = listRows('zone').map((z) => (z.id === 4 ? { ...z, status: '已确认' } : z))
    saveRows('zone', zones)
    const handover = listRows('handover')[0]
    expect(confirmHandoverBlockReason(handover, listRows('zone'), listRows('leveling'))).toBeUndefined()
  })
})

describe('接续资格判定', () => {
  it('已开始未办结且有两个合法测区：eligible', () => {
    const result = evaluateLine(listRows('zone'), listRows('leveling'), S1)
    expect(result.kind).toBe('eligible')
    expect(result.started).toBe(true)
    expect(result.zones.map((z) => z['测区名称']).sort()).toEqual(['北岭新测区A', '北岭新测区B'])
  })

  it('未开始：blocked-not-started', () => {
    const result = evaluateLine(listRows('zone'), listRows('leveling'), S2)
    expect(result.kind).toBe('blocked-not-started')
    expect(result.started).toBe(false)
  })

  it('已办结：blocked-done', () => {
    const result = evaluateLine(listRows('zone'), listRows('leveling'), S3)
    expect(result.kind).toBe('blocked-done')
  })

  it('已开始但无覆盖测区：blocked-coverage', () => {
    const zones = listRows('zone').map((z) => (z.id === 5 ? { ...z, '附注': 'OTHER-LINE' } : z))
    const onlyB = zones.filter((z) => z.id !== 5)
    saveRows('zone', onlyB.map((z) => (z.id === 6 ? { ...z, '附注': 'OTHER-LINE' } : z)))
    const result = evaluateLine(listRows('zone'), listRows('leveling'), S1)
    expect(result.kind).toBe('blocked-coverage')
  })

  it('只有已确认测区才有接续资格', () => {
    const zones = listRows('zone').map((z) => (z.id === 5 ? { ...z, status: '待确认' } : z))
    const eligible = eligibleZonesForLine(zones, S1).map((z) => z.id)
    expect(eligible).toEqual([6])
  })

  it('lineKey / isLineStarted / zoneCoversLine 基础判定', () => {
    const row = listRows('leveling')[0]
    expect(lineKey(row)).toBe(S1)
    expect(isLineStarted(listRows('leveling'), S1)).toBe(true)
    expect(isLineStarted(listRows('leveling'), S2)).toBe(false)
    expect(zoneCoversLine(listRows('zone')[1], S1)).toBe(true)
    expect(zoneCoversLine(listRows('zone')[1], S2)).toBe(false)
  })
})

describe('接续办理 processContinuation', () => {
  it('合格测线接入选定测区，落回执并标记观测', () => {
    const result = processContinuation(4, [{ line: S1, zone: '北岭新测区A' }])
    expect(result.ok).toBe(true)
    expect(result.message).toContain('北岭新测区A')
    expect(result.message).toMatch(/RC-\d{8}-\d{3}/)

    const updated = listRows('leveling').find((r) => lineKey(r) === S1)
    expect(updated['接续状态']).toBe('已接走')
    expect(updated['接收测区']).toBe('北岭新测区A')

    const receipt = receiptForLine(S1)
    expect(receipt).toBeTruthy()
    expect(receipt.zone).toBe('北岭新测区A')
    expect(receipt.handoverNo).toBe('HAND-0004')
    expect(receipt.receiver).toBe('吴工')
  })

  it('未开始的测线不能接走', () => {
    const before = listReceipts().length
    const result = processContinuation(4, [{ line: S2, zone: '北岭新测区A' }])
    expect(result.ok).toBe(false)
    expect(result.message).toContain('不能接续')
    expect(listReceipts().length).toBe(before)
    const row = listRows('leveling').find((r) => lineKey(r) === S2)
    expect(row['接续状态']).toBeUndefined()
  })

  it('已办结的测线不再接续，仍归原班', () => {
    const result = processContinuation(4, [{ line: S3, zone: '北岭新测区A' }])
    expect(result.ok).toBe(false)
    expect(originalCrewFinishedLines(4).some((r) => lineKey(r) === S3)).toBe(true)
  })

  it('同一条共用线不能被第二个测区重复接收', () => {
    const first = processContinuation(4, [{ line: S1, zone: '北岭新测区A' }])
    expect(first.ok).toBe(true)
    const second = processContinuation(4, [{ line: S1, zone: '北岭新测区B' }])
    expect(second.ok).toBe(false)
    expect(second.message).toContain('重复接收')
    // 归属仍是 A
    expect(receiptForLine(S1).zone).toBe('北岭新测区A')
  })

  it('不覆盖该测线的测区不能接收', () => {
    const result = processContinuation(4, [{ line: S1, zone: '不存在的测区' }])
    expect(result.ok).toBe(false)
    expect(result.message).toContain('合法测区')
  })

  it('空请求被拒绝', () => {
    expect(processContinuation(4, []).ok).toBe(false)
  })

  it('整批原子性：一条非法则全部不生效', () => {
    const result = processContinuation(4, [
      { line: S1, zone: '北岭新测区A' },
      { line: S2, zone: '北岭新测区A' }, // 未开始，非法
    ])
    expect(result.ok).toBe(false)
    expect(listReceipts().length).toBe(0)
    const s1 = listRows('leveling').find((r) => lineKey(r) === S1)
    expect(s1['接续状态']).toBeUndefined()
  })

  it('不属于该交接的测线被拒绝', () => {
    const result = processContinuation(4, [{ line: 'OTHER→X', zone: '北岭新测区A' }])
    expect(result.ok).toBe(false)
    expect(result.message).toContain('不属于')
  })
})

describe('测区采用隔离与原单详情', () => {
  beforeEach(() => {
    processContinuation(4, [{ line: S1, zone: '北岭新测区A' }])
  })

  it('只有被选中的有效测区看到采用观测', () => {
    const inA = adoptedObservationsForZone('北岭新测区A')
    const inB = adoptedObservationsForZone('北岭新测区B')
    expect(inA.some((r) => lineKey(r) === S1)).toBe(true)
    expect(inB.length).toBe(0)
  })

  it('原单详情列出三段并标明共用线归属与回执', () => {
    const detail = handoverContinuationDetail(4)
    expect(detail.lines.map((l) => l.line).sort()).toEqual([S1, S2, S3])
    const s1 = detail.lines.find((l) => l.line === S1)
    expect(s1.adoptedZone).toBe('北岭新测区A')
    expect(s1.receiptNo).toMatch(/RC-\d{8}-\d{3}/)
    const s2 = detail.lines.find((l) => l.line === S2)
    expect(s2.adoptedZone).toBe('')
    expect(s2.eligibility).toBe('blocked-not-started')
  })

  it('已办结的其他段仍是原班实际结果', () => {
    const finished = originalCrewFinishedLines(4)
    expect(finished.map((r) => lineKey(r))).toEqual([S3])
  })
})
