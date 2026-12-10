// 通过 CDP 驱动无头 Chromium：测量脚本传输字节数并执行 E2E 交互。
// 用法：node cdp-driver.cjs <url>
const http = require('http')

function getJson(path, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: 9222, path, method }, (res) => {
      let body = ''
      res.on('data', (chunk) => (body += chunk))
      res.on('end', () => resolve(JSON.parse(body)))
    })
    req.on('error', reject)
    req.end()
  })
}

let msgId = 0
const pending = new Map()
const eventHandlers = []

async function connect(targetUrl) {
  const targets = await getJson('/json')
  let page = targets.find((t) => t.type === 'page' && t.url.startsWith('http')) || targets.find((t) => t.type === 'page')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true })
    ws.addEventListener('error', reject, { once: true })
  })
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data)
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(JSON.stringify(msg.error)))
      else resolve(msg.result)
    } else if (msg.method) {
      for (const handler of eventHandlers) handler(msg)
    }
  })
  function send(method, params = {}) {
    const id = ++msgId
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      ws.send(JSON.stringify({ id, method, params }))
    })
  }
  function on(method, handler) {
    eventHandlers.push((msg) => {
      if (msg.method === method) handler(msg.params)
    })
  }
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  return { send, on, goto }
}

// 先让调用方挂好网络监听，再导航，确保不丢事件。
async function goto(cdp, targetUrl) {
  const loaded = new Promise((resolve) => {
    const handler = (msg) => {
      if (msg.method === 'Page.loadEventFired') {
        eventHandlers.splice(eventHandlers.indexOf(handler), 1)
        resolve()
      }
    }
    eventHandlers.push(handler)
  })
  await cdp.send('Page.navigate', { url: targetUrl })
  await loaded
  // 给 SPA 路由/异步 chunk 一点收尾时间
  await new Promise((r) => setTimeout(r, 800))
}

async function evalJs(cdp, expression, awaitPromise = true) {
  const result = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise,
    returnByValue: true,
  })
  if (result.exceptionDetails) {
    throw new Error(JSON.stringify(result.exceptionDetails.exception?.value || result.exceptionDetails.text))
  }
  return result.result.value
}

module.exports = { connect, goto, evalJs, getJson }
