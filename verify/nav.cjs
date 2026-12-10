// 验证迷你路由的客户端导航、懒加载面板与独立 desk 页面。
const { connect, goto, evalJs } = require('./cdp-driver.cjs')
const BASE = process.argv[2] || 'http://127.0.0.1:8123'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let passed = 0
const failures = []
function check(name, condition, extra) {
  if (condition) { passed++; console.log(`  ✓ ${name}`) }
  else { failures.push(name); console.log(`  ✗ ${name}${extra ? ` — ${extra}` : ''}`) }
}

async function run() {
  const cdp = await connect()
  await goto(cdp, `${BASE}/`)
  await evalJs(cdp, `localStorage.clear()`)
  await goto(cdp, `${BASE}/`)
  await sleep(300)

  // 初始是概览页
  check('首屏渲染运营概览', await evalJs(cdp, `document.querySelector('h2') ? document.querySelector('h2').textContent : ''`) === '运营概览')

  // 客户端点击导航到外业交接（不整页刷新）
  await evalJs(cdp, `Array.from(document.querySelectorAll('.nav-item')).find(a => a.textContent === '外业交接').click()`)
  await sleep(400)
  const url1 = await evalJs(cdp, `window.location.pathname`)
  const heading = await evalJs(cdp, `document.querySelector('h2') ? document.querySelector('h2').textContent : ''`)
  check('点击导航后 URL 切换到 /handover', url1 === '/handover', url1)
  check('客户端导航后渲染外业交接工作台', heading === '外业交接', heading)

  // 再点回概览
  await evalJs(cdp, `Array.from(document.querySelectorAll('.nav-item')).find(a => a.textContent === '运营概览').click()`)
  await sleep(300)
  check('可导航回概览', await evalJs(cdp, `window.location.pathname`) === '/')

  // 直接深链到某模块（popstate/刷新式进入）
  await goto(cdp, `${BASE}/leveling`)
  await sleep(300)
  check('深链 /leveling 直接渲染水准观测', await evalJs(cdp, `document.querySelector('h2').textContent`) === '水准观测')

  // 懒加载跨模块面板
  await evalJs(cdp, `document.querySelector('[data-testid="cross-module-panel"] summary').click()`)
  await sleep(600)
  const flowText = await evalJs(cdp, `document.querySelector('[data-testid="cross-module-panel"]').textContent`)
  check('跨模块分析面板懒加载并渲染', flowText.includes('跨模块数据流') && flowText.length > 60)

  // 接续面板懒加载
  await goto(cdp, `${BASE}/handover`)
  await sleep(300)
  await evalJs(cdp, `document.querySelector('[data-testid="handover-continuance-wrap"] summary').click()`)
  await sleep(600)
  check('接续办理面板懒加载并渲染', await evalJs(cdp, `!!document.querySelector('[data-testid="continuance-panel"]')`) === true)

  // 测区采用面板懒加载
  await goto(cdp, `${BASE}/zone`)
  await sleep(300)
  await evalJs(cdp, `document.querySelector('[data-testid="zone-adoption-wrap"] summary').click()`)
  await sleep(600)
  check('测区采用面板懒加载并渲染', await evalJs(cdp, `!!document.querySelector('[data-testid="zone-adoption-panel"]')`) === true)

  // 独立 desk.html 与其懒加载 profile
  await goto(cdp, `${BASE}/desk.html`)
  await sleep(300)
  check('desk 页面渲染', await evalJs(cdp, `document.querySelector('h1').textContent`) === '现场路线图册')
  await evalJs(cdp, `document.querySelector('#open').click()`)
  await sleep(400)
  const profile = await evalJs(cdp, `document.querySelector('#profile').textContent`)
  check('desk 懒加载剖面内容', profile.includes('北坡') && profile.includes('东谷'))

  // 返回工作台链接
  await evalJs(cdp, `document.querySelector('nav a').click()`)
  await sleep(300)
  check('desk 可返回工作台', (await evalJs(cdp, `window.location.pathname`)) === '/')

  console.log(`\n结果：${passed} 项通过，${failures.length} 项失败`)
  process.exit(failures.length ? 1 : 0)
}
run().catch((err) => { console.error(err); process.exit(1) })
