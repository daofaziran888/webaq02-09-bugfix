// 捕获浏览器控制台异常与页面报错，确认整条业务链路无前端报错。
const { connect, goto, evalJs } = require('./cdp-driver.cjs')
const BASE = process.argv[2] || 'http://127.0.0.1:8123'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function run() {
  const cdp = await connect()
  const issues = []
  cdp.on('Runtime.exceptionThrown', (p) => issues.push('exception: ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text)))
  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error') issues.push('console.error: ' + p.args.map((a) => a.value || a.description || '').join(' '))
  })

  await goto(cdp, `${BASE}/`)
  await evalJs(cdp, `localStorage.clear()`)
  await goto(cdp, `${BASE}/zone`)
  await sleep(300)
  await evalJs(cdp, `document.querySelector('[data-testid="row-4"] [data-testid="action-4-撤回记录"]').click()`)
  await sleep(200)
  await goto(cdp, `${BASE}/handover`)
  await sleep(300)
  await evalJs(cdp, `document.querySelector('[data-testid="action-4-确认交接"]').click()`)
  await sleep(200)
  await evalJs(cdp, `document.querySelector('[data-testid="handover-continuance-wrap"] summary').click()`)
  await sleep(500)
  await evalJs(cdp, `
    const sel = document.querySelector('[data-testid="zone-select-BL-S1→BL-S1-END"]');
    if (sel) { sel.value = '北岭新测区B'; sel.dispatchEvent(new Event('change',{bubbles:true})); }
  `)
  await sleep(100)
  await evalJs(cdp, `document.querySelector('[data-testid="submit-continuance-4"]').click()`)
  await sleep(400)
  await goto(cdp, `${BASE}/zone`)
  await sleep(300)
  await evalJs(cdp, `document.querySelector('[data-testid="zone-adoption-wrap"] summary').click()`)
  await sleep(500)

  if (issues.length) {
    console.log('发现前端报错：')
    for (const i of issues) console.log(' - ' + i)
    process.exit(1)
  }
  console.log('整条业务链路无浏览器异常/控制台错误')
  process.exit(0)
}
run().catch((e) => { console.error(e); process.exit(1) })
