// 端到端业务验证（真实 Chromium + 生产构建）：
// 撤回测区拦截确认、已开始/未开始接续资格、共用线唯一归属、回执与测区采用。
const { connect, goto, evalJs } = require('./cdp-driver.cjs')

const BASE = process.argv[2] || 'http://127.0.0.1:8123'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let passed = 0
const failures = []

function check(name, condition, extra) {
  if (condition) {
    passed++
    console.log(`  ✓ ${name}`)
  } else {
    failures.push(name)
    console.log(`  ✗ ${name}${extra ? ` — ${extra}` : ''}`)
  }
}

async function run() {
  const cdp = await connect()

  // 干净起点：清掉本地数据后整页重载，让应用用内存外的初始种子重新播种。
  await goto(cdp, `${BASE}/`)
  await evalJs(cdp, `localStorage.clear()`)
  await goto(cdp, `${BASE}/zone`)
  await sleep(300)
  await evalJs(cdp, `document.querySelector('[data-testid="row-4"] [data-testid="action-4-撤回记录"]').click()`)
  await sleep(300)
  const zoneStatus = await evalJs(
    cdp,
    `document.querySelector('[data-testid="row-4"]').getAttribute('data-status')`,
  )
  check('北岭测区撤回后状态为已撤回', zoneStatus === '已撤回', `实际=${zoneStatus}`)

  // 两个新测区仍为已确认
  const zoneAStatus = await evalJs(
    cdp,
    `document.querySelector('[data-testid="row-5"]').getAttribute('data-status')`,
  )
  const zoneBStatus = await evalJs(
    cdp,
    `document.querySelector('[data-testid="row-6"]').getAttribute('data-status')`,
  )
  check('北岭新测区A保持已确认', zoneAStatus === '已确认', `实际=${zoneAStatus}`)
  check('北岭新测区B保持已确认', zoneBStatus === '已确认', `实际=${zoneBStatus}`)

  // ---------- 2. 外业交接列表打开 HAND-4 并确认，应被拦截 ----------
  await goto(cdp, `${BASE}/handover`)
  await sleep(300)
  const beforeStatus = await evalJs(
    cdp,
    `document.querySelector('[data-testid="row-4"]').getAttribute('data-status')`,
  )
  await evalJs(cdp, `document.querySelector('[data-testid="action-4-确认交接"]').click()`)
  await sleep(300)
  const afterStatus = await evalJs(
    cdp,
    `document.querySelector('[data-testid="row-4"]').getAttribute('data-status')`,
  )
  const errorText = await evalJs(
    cdp,
    `document.querySelector('.error-text') ? document.querySelector('.error-text').textContent : ''`,
  )
  check('HAND-4 撤回区域确认被拦截，状态未变成已确认', afterStatus === beforeStatus && afterStatus !== '已确认', `before=${beforeStatus} after=${afterStatus}`)
  check('页面给出撤回/接续提示', errorText.includes('撤回') && errorText.includes('接续'), `提示=${errorText}`)

  // ---------- 3. 新开一份领取同一北岭旧区域的交接，确认同样被拦截 ----------
  await evalJs(cdp, `document.querySelector('[data-testid="open-create"]').click()`)
  await sleep(200)
  await evalJs(cdp, `
    document.querySelector('[data-testid="create-交出人员"]').value = '钱班';
    document.querySelector('[data-testid="create-交出人员"]').dispatchEvent(new Event('input', {bubbles:true}));
    document.querySelector('[data-testid="create-接手人员"]').value = '孙工';
    document.querySelector('[data-testid="create-接手人员"]').dispatchEvent(new Event('input', {bubbles:true}));
    document.querySelector('[data-testid="create-交接区域"]').value = '北岭测区';
    document.querySelector('[data-testid="create-交接区域"]').dispatchEvent(new Event('input', {bubbles:true}));
  `)
  await evalJs(cdp, `document.querySelector('[data-testid="submit-create"]').click()`)
  await sleep(300)
  const newId = await evalJs(cdp, `
    Math.max(...Array.from(document.querySelectorAll('tbody tr[data-testid]')).map(tr => Number(tr.getAttribute('data-testid').replace('row-',''))))
  `)
  await evalJs(cdp, `document.querySelector('[data-testid="action-${newId}-确认交接"]').click()`)
  await sleep(300)
  const newRowStatus = await evalJs(
    cdp,
    `document.querySelector('[data-testid="row-${newId}"]').getAttribute('data-status')`,
  )
  const newError = await evalJs(
    cdp,
    `document.querySelector('.error-text') ? document.querySelector('.error-text').textContent : ''`,
  )
  check('新交接不能领取已撤回的北岭旧区域', newRowStatus === '草稿', `实际=${newRowStatus}`)
  check('新交接确认提示无接收依据或需接续', newError.includes('撤回'), `提示=${newError}`)

  // ---------- 4. 展开接续办理，核对三段接续资格 ----------
  await evalJs(cdp, `document.querySelector('[data-testid="handover-continuance-wrap"] summary').click()`)
  await sleep(500)
  const lines = await evalJs(cdp, `
    Array.from(document.querySelectorAll('[data-testid^="line-4-"]')).map(tr => ({
      id: tr.getAttribute('data-testid'),
      eligibility: tr.getAttribute('data-eligibility'),
      hasSelect: !!tr.querySelector('select'),
      text: tr.textContent.replace(/\\s+/g, ' ').trim().slice(0, 120),
    }))
  `)
  const byLine = Object.fromEntries(lines.map((l) => [l.id, l]))
  const s1 = lines.find((l) => l.id.includes('BL-S1→'))
  const s2 = lines.find((l) => l.id.includes('BL-S2→'))
  const s3 = lines.find((l) => l.id.includes('BL-S3→'))
  check('已开始未办结的共用线 BL-S1 资格为 eligible', !!s1 && s1.eligibility === 'eligible', JSON.stringify(s1))
  check('BL-S1 有两个合法接续测区可选', !!s1 && s1.text.includes('北岭新测区A') && s1.text.includes('北岭新测区B'), s1 && s1.text)
  check('未开始的 BL-S2 资格为 blocked-not-started 且无接收下拉', !!s2 && s2.eligibility === 'blocked-not-started' && !s2.hasSelect, JSON.stringify(s2))
  check('已办结的 BL-S3 资格为 blocked-done 且无接收下拉', !!s3 && s3.eligibility === 'blocked-done' && !s3.hasSelect, JSON.stringify(s3))

  // ---------- 5. 把共用线 BL-S1 接续到北岭新测区A ----------
  const selectExists = await evalJs(cdp, `!!document.querySelector('[data-testid="zone-select-BL-S1→BL-S1-END"]')`)
  check('BL-S1 出现接收测区下拉', selectExists === true, `selectExists=${selectExists}`)
  if (selectExists) {
    await evalJs(cdp, `
      const sel = document.querySelector('[data-testid="zone-select-BL-S1→BL-S1-END"]');
      sel.value = '北岭新测区A';
      sel.dispatchEvent(new Event('change', {bubbles:true}));
    `)
    await sleep(150)
    await evalJs(cdp, `document.querySelector('[data-testid="submit-continuance-4"]').click()`)
    await sleep(400)
  }
  const adoptMsg = await evalJs(
    cdp,
    `document.querySelector('[data-testid="continuance-message-4"]') ? document.querySelector('[data-testid="continuance-message-4"]').textContent : ''`,
  )
  check('续办成功并返回回执信息', adoptMsg.includes('接续办理完成') && adoptMsg.includes('北岭新测区A') && /RC-\d{8}-\d{3}/.test(adoptMsg), adoptMsg)

  // 持久化断言：观测被标记、回执落库
  const persisted = await evalJs(cdp, `
    (() => {
      const entries = JSON.parse(localStorage.getItem('survey-field-desk:entries'));
      const lev = entries.leveling.find(r => r['起点号'] === 'BL-S1');
      const receipts = JSON.parse(localStorage.getItem('survey-field-desk:handover-receipts') || '[]');
      return {
        levStatus: lev['接续状态'],
        levZone: lev['接收测区'],
        levReceipt: lev['接续回执'],
        receiptCount: receipts.length,
        receipt: receipts[0] || null,
        s2Taken: entries.leveling.find(r => r['起点号'] === 'BL-S2')['接续状态'] || null,
      };
    })()
  `)
  check('BL-S1 观测标记为已接走且指向新测区A', persisted.levStatus === '已接走' && persisted.levZone === '北岭新测区A', JSON.stringify(persisted))
  check('回执记录共用线进入的具体新测区', persisted.receipt && persisted.receipt.line.includes('BL-S1') && persisted.receipt.zone === '北岭新测区A', JSON.stringify(persisted.receipt))
  check('无接收依据的 BL-S2 未被标记为已接走', persisted.s2Taken === null, `实际=${persisted.s2Taken}`)

  // ---------- 6. 同一条共用线不能再被新测区B重复接收 ----------
  // 刷新面板后 BL-S1 应已无下拉，且展示已归属 A
  await evalJs(cdp, `document.querySelector('[data-testid="continuance-reload"]').click()`)
  await sleep(300)
  const s1After = await evalJs(cdp, `
    (() => {
      const tr = Array.from(document.querySelectorAll('[data-testid^="line-4-"]')).find(t => t.getAttribute('data-testid').includes('BL-S1→'));
      return { hasSelect: !!tr.querySelector('select'), adopted: tr.querySelector('[data-testid="adopted-zone"]') ? tr.querySelector('[data-testid="adopted-zone"]').textContent : '' };
    })()
  `)
  check('接续后 BL-S1 不再提供接收下拉', s1After.hasSelect === false, JSON.stringify(s1After))
  check('原单详情可查 BL-S1 已归属北岭新测区A', s1After.adopted === '北岭新测区A', JSON.stringify(s1After))

  // ---------- 7. 测区登记采用情况：只有 A 看到 BL-S1，B 为空，S3 仍归原班 ----------
  await goto(cdp, `${BASE}/zone`)
  await sleep(300)
  await evalJs(cdp, `document.querySelector('[data-testid="zone-adoption-wrap"] summary').click()`)
  await sleep(500)
  const adoption = await evalJs(cdp, `
    Array.from(document.querySelectorAll('[data-testid^="zone-adoption-"]')).map(card => ({
      zone: card.getAttribute('data-zone'),
      rows: Array.from(card.querySelectorAll('tbody tr')).map(tr => tr.textContent.replace(/\\s+/g,' ').trim()),
      empty: !!card.querySelector('[data-testid="adopted-empty"]'),
    }))
  `)
  const cardA = adoption.find((a) => a.zone === '北岭新测区A')
  const cardB = adoption.find((a) => a.zone === '北岭新测区B')
  check('北岭新测区A 能看到被采用的 BL-S1 观测', !!cardA && cardA.rows.some((r) => r.includes('BL-S1→BL-S1-END')), JSON.stringify(cardA))
  check('北岭新测区B 看不到 BL-S1（共用线未被两区同时使用）', !!cardB && cardB.empty, JSON.stringify(cardB))
  const allAdoptedText = adoption.flatMap((a) => a.rows).join(' ')
  check('已办结的 BL-S3 未出现在任何新测区采用列表（仍归原班）', !allAdoptedText.includes('BL-S3'), allAdoptedText)

  console.log(`\n结果：${passed} 项通过，${failures.length} 项失败`)
  // WebSocket 会让事件循环保持，显式退出。
  process.exit(failures.length ? 1 : 0)
}

run().catch((err) => {
  console.error('E2E 执行异常：', err)
  process.exit(1)
})
