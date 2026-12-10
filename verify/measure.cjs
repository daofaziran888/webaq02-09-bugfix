// 测量指定页面首载实际传输的脚本字节（gzip 后网络字节），并列出每个脚本。
const { connect, evalJs, goto } = require('./cdp-driver.cjs')

const url = process.argv[2]

async function main() {
  const resources = new Map()
  const cdp = await connect()
  cdp.on('Network.responseReceived', (params) => {
    resources.set(params.requestId, {
      url: params.response.url,
      mime: params.response.mimeType,
      headers: params.response.headers,
    })
  })
  cdp.on('Network.loadingFinished', (params) => {
    const item = resources.get(params.requestId)
    if (item) item.encoded = params.encodedDataLength
  })
  await goto(cdp, url)
  // 等待网络活动稳定
  await new Promise((r) => setTimeout(r, 1200))
  const scripts = [...resources.values()].filter((r) =>
    r.mime.includes('javascript') || r.url.endsWith('.js'),
  )
  let total = 0
  for (const s of scripts) {
    total += s.encoded || 0
    console.log(`${String(s.encoded).padStart(7)} B  ${s.url}`)
  }
  console.log(`---\nSCRIPT TRANSFER TOTAL: ${total} B`)
  const title = await evalJs(cdp, 'document.title')
  console.log(`title=${title}`)
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
