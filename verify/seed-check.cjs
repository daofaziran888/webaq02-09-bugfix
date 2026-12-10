// 验证首次访问（localStorage 为空）时概览能正确播种并显示数据。
const { connect, goto, evalJs } = require('./cdp-driver.cjs')
const BASE = process.argv[2] || 'http://127.0.0.1:8123'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function run() {
  const cdp = await connect()
  await goto(cdp, `${BASE}/`)
  await evalJs(cdp, `localStorage.clear()`)
  await goto(cdp, `${BASE}/`)
  await sleep(800) // 等待异步播种完成
  const result = await evalJs(cdp, `
    (() => {
      const rows = Array.from(document.querySelectorAll('table tbody tr'));
      const firstRow = rows[0] ? rows[0].textContent.replace(/\\s+/g, ' ').trim() : '';
      const totalCard = document.querySelectorAll('.stat-value')[1] ? document.querySelectorAll('.stat-value')[1].textContent : '';
      const stored = localStorage.getItem('survey-field-desk:entries');
      return { moduleCount: rows.length, firstRow, totalCard, hasStored: !!stored, moduleKeys: stored ? Object.keys(JSON.parse(stored)).length : 0 };
    })()
  `)
  console.log(JSON.stringify(result, null, 2))
  const ok = result.moduleCount === 18 && result.hasStored && result.moduleKeys === 18 && Number(result.totalCard) > 0
  console.log(ok ? '✓ 首次访问自动播种，概览展示 18 个模块且有登记总量' : '✗ 播种或概览数据异常')
  process.exit(ok ? 0 : 1)
}
run().catch((e) => { console.error(e); process.exit(1) })
