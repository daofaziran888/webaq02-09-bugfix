<template>
  <section class="zone-adoption-panel" data-testid="zone-adoption-panel">
    <header class="panel-head">
      <h3>接续恢复：各有效测区采用的观测</h3>
      <button class="btn ghost" type="button" data-testid="adoption-reload" @click="reload">刷新采用情况</button>
    </header>

    <article
      v-for="zone in zones"
      :key="String(zone.id)"
      class="zone-card"
      :data-testid="`zone-adoption-${zone.id}`"
      :data-zone="String(zone['测区名称'])"
    >
      <header class="handover-card-head">
        <strong>{{ zone['测区名称'] }}</strong>
        <span class="status-tag" :data-status="String(zone.status)">{{ zone.status }}</span>
      </header>
      <p class="muted small">登记编号 {{ zone['登记编号'] }} ／ 覆盖测线 {{ coveredText(zone) }}</p>
      <table v-if="adopted[Number(zone.id)]?.length" class="data-table compact">
        <thead>
          <tr><th>接收测线</th><th>接续回执</th><th>观测状态</th></tr>
        </thead>
        <tbody>
          <tr
            v-for="row in adopted[Number(zone.id)]"
            :key="String(row.id)"
            :data-testid="`adopted-row-${zone.id}-${row.id}`"
          >
            <td>{{ String(row['起点号']) }}→{{ String(row['终点号']) }}</td>
            <td>{{ row['接续回执'] }}</td>
            <td>{{ row.status }}（{{ row['接续状态'] }}）</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="muted small" data-testid="adopted-empty">本测区暂无接续采用的观测。</p>
    </article>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { listEntries } from '@/api/local-service'
import type { EntryRow } from '@/data/types'
import { adoptedObservationsForZone } from '@/domain/handover-continuance'
import { zoneCoveredLines } from '@/domain/handover-rules'

const zones = ref<EntryRow[]>([])
const adopted = ref<Record<number, EntryRow[]>>({})

function coveredText(zone: EntryRow): string {
  return zoneCoveredLines(zone).join('、') || '—'
}

function reload() {
  zones.value = listEntries('zone').items
  const next: Record<number, EntryRow[]> = {}
  for (const zone of zones.value) {
    next[Number(zone.id)] = adoptedObservationsForZone(String(zone['测区名称']))
  }
  adopted.value = next
}

onMounted(reload)
</script>
