<template>
  <section class="continuance-panel" data-testid="continuance-panel">
    <header class="panel-head">
      <h3>接续办理（撤回区域接领）</h3>
      <button class="btn ghost" type="button" data-testid="continuance-reload" @click="() => reload()">刷新接续信息</button>
    </header>

    <article v-for="item in handovers" :key="String(item.id)" class="handover-card" :data-testid="`handover-card-${item.id}`">
      <header class="handover-card-head">
        <div>
          <strong>{{ item['登记编号'] }}</strong>
          <span class="muted">交出：{{ item['交出人员'] }} ／ 接手：{{ item['接手人员'] }}</span>
        </div>
        <span class="status-tag" :data-status="String(item.status)">{{ item.status }}</span>
      </header>
      <p class="basis-line">
        交接依据：交接区域「{{ item['交接区域'] }}」，
        <template v-if="withdrawnName(item) === item['交接区域']">
          该测区当前状态为「已撤回」，不能直接确认交接，须按下列接续资格办理。
        </template>
        <template v-else>
          关联测区状态：{{ zoneStatus(item) }}
        </template>
      </p>

      <div v-if="details[Number(item.id)]" class="line-list">
        <table class="data-table compact">
          <thead>
            <tr>
              <th>测线（观测段）</th>
              <th>是否已开始</th>
              <th>办结情况</th>
              <th>接续资格</th>
              <th>合法接续测区</th>
              <th>实际接收回执</th>
              <th>本次接收</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="line in details[Number(item.id)]!.lines"
              :key="line.line"
              :data-testid="`line-${item.id}-${line.line}`"
              :data-eligibility="line.eligibility"
            >
              <td>{{ line.line }}</td>
              <td>{{ line.started ? '已开始' : '未开始' }}</td>
              <td>{{ line.done ? '已办结（原班成果）' : '未办结' }}</td>
              <td>
                <span class="eligibility-tag" :class="line.eligibility">{{ eligibilityText(line.eligibility) }}</span>
                <p class="muted small">{{ line.reasonText }}</p>
              </td>
              <td>
                <span v-if="line.candidateZones.length">{{ line.candidateZones.map(z => z.name).join('、') }}</span>
                <span v-else class="muted">无合法测区</span>
              </td>
              <td>
                <template v-if="line.receiptNo">
                  <strong data-testid="adopted-zone">{{ line.adoptedZone }}</strong>
                  <span class="muted small">（{{ line.receiptNo }}）</span>
                </template>
                <span v-else class="muted">尚未接走</span>
              </td>
              <td>
                <select
                  v-if="line.eligibility === 'eligible' && !line.receiptNo"
                  :data-testid="`zone-select-${line.line}`"
                  v-model="selections[line.line]"
                >
                  <option value="" disabled>选择接收测区</option>
                  <option v-for="zone in line.candidateZones" :key="zone.id" :value="zone.name">{{ zone.name }}</option>
                </select>
                <span v-else class="muted">—</span>
              </td>
            </tr>
          </tbody>
        </table>

        <div class="receipt-history" v-if="details[Number(item.id)]!.receipts.length">
          <h4>实际接收回执</h4>
          <ul>
            <li
              v-for="receipt in details[Number(item.id)]!.receipts"
              :key="receipt.receiptNo"
              :data-testid="`receipt-${receipt.receiptNo}`"
            >
              {{ receipt.receiptNo }}：{{ receipt.line }} 已接入「{{ receipt.zone }}」，接续人 {{ receipt.receiver }}
            </li>
          </ul>
        </div>

        <div class="card-actions">
          <button
            class="btn primary"
            type="button"
            :data-testid="`submit-continuance-${item.id}`"
            @click="submit(Number(item.id))"
          >办理接续</button>
          <span v-if="messageFor[Number(item.id)]" class="action-message" :data-testid="`continuance-message-${item.id}`">
            {{ messageFor[Number(item.id)] }}
          </span>
        </div>
      </div>
    </article>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { listEntries } from '@/api/local-service'
import type { EntryRow } from '@/data/types'
import {
  handoverContinuationDetail,
  processContinuation,
  type ContinuationDetail,
} from '@/domain/handover-continuance'

const handovers = ref<EntryRow[]>([])
const details = ref<Record<number, ContinuationDetail>>({})
const selections = ref<Record<string, string>>({})
const messageFor = ref<Record<number, string>>({})

const ELIGIBILITY_TEXT: Record<string, string> = {
  eligible: '可接续',
  'blocked-not-started': '未开始不可接',
  'blocked-done': '已办结不接续',
  'blocked-coverage': '无合法测区',
}

function eligibilityText(kind: string): string {
  return ELIGIBILITY_TEXT[kind] ?? kind
}

function zoneStatus(item: EntryRow): string {
  const detail = details.value[Number(item.id)]
  return detail?.withdrawnZone ? String(detail.withdrawnZone.status) : '未找到测区'
}

function withdrawnName(item: EntryRow): string {
  const detail = details.value[Number(item.id)]
  return detail?.withdrawnZone?.status === '已撤回' ? String(item['交接区域']) : ''
}

async function reload(preserveMessages = false) {
  handovers.value = listEntries('handover').items
  const next: Record<number, ContinuationDetail> = {}
  for (const item of handovers.value) {
    next[Number(item.id)] = handoverContinuationDetail(Number(item.id))
  }
  details.value = next
  if (!preserveMessages) messageFor.value = {}
}

async function submit(handoverId: number) {
  const detail = details.value[handoverId]
  if (!detail) return
  const requests = detail.lines
    .filter((line) => line.eligibility === 'eligible' && !line.receiptNo && selections.value[line.line])
    .map((line) => ({ line: line.line, zone: selections.value[line.line]! }))
  const result = processContinuation(handoverId, requests)
  if (result.ok) {
    selections.value = {}
    // 先刷新数据再回填成功回执信息，避免 reload 把刚落盘的提示清掉。
    await reload(true)
  }
  messageFor.value = { ...messageFor.value, [handoverId]: result.message }
}

onMounted(reload)
</script>
