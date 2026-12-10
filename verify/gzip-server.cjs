// 带 gzip 的静态文件服务器，用于在 Chromium 里测量真实传输字节数。
// 放在仓库外的独立目录，不参与前端构建。
const http = require('http')
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

const root = process.argv[2]
const port = Number(process.argv[3] || 8123)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0])
  let filePath = path.join(root, urlPath === '/' ? 'index.html' : urlPath)
  if (!filePath.startsWith(root)) {
    res.writeHead(403)
    res.end('forbidden')
    return
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA 回退：无扩展名的路径交给前端路由，返回 index.html
    if (!path.extname(urlPath)) {
      filePath = path.join(root, 'index.html')
    } else {
      res.writeHead(404)
      res.end('not found')
      return
    }
  }
  const data = fs.readFileSync(filePath)
  const accept = String(req.headers['accept-encoding'] || '')
  const headers = { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' }
  if (accept.includes('gzip') && ['.js', '.css', '.html', '.json'].includes(path.extname(filePath))) {
    headers['Content-Encoding'] = 'gzip'
    res.writeHead(200, headers)
    res.end(zlib.gzipSync(data, { level: 6 }))
  } else {
    res.writeHead(200, headers)
    res.end(data)
  }
})

server.listen(port, '127.0.0.1', () => {
  console.log(`gzip static server: http://127.0.0.1:${port}/ root=${root}`)
})
