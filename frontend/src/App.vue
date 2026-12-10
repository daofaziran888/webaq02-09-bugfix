<template>
  <div class="app-shell">
    <aside class="app-side">
      <h1 class="app-title">测绘外业记录</h1>
      <nav class="nav-list">
        <RouterLink v-for="item in navItems" :key="item.path" :to="item.path" class="nav-item">
          {{ item.label }}
        </RouterLink>
      </nav>
    </aside>
    <main class="app-main">
      <header class="app-head">
        <span class="head-desc">登记测区控制点与观测手簿，管理仪器台账与坐标转换，生成测绘成果报告。</span>
      </header>
      <RouterView :key="router.state.currentPath" />
    </main>
  </div>
</template>

<script setup lang="ts">
import { NAV_ITEMS as navItems } from '@/router/nav-items'
import { useRouter } from '@/router/mini-router'

const router = useRouter()
</script>
