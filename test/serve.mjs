// 仅用于测试：本地静态站点 + （可选）HLS 分片代理。
// 用法：node test/serve.mjs [端口]
//   /            测试页
//   /hls.min.js  从 node_modules 提供
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const port = Number(process.argv[2] || 8765);
const root = new URL('./site/', import.meta.url).pathname;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg' };

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  let p = decodeURIComponent(u.pathname);
  if (p === '/hls.min.js') {
    const buf = await readFile(new URL('../node_modules/hls.js/dist/hls.min.js', import.meta.url));
    res.writeHead(200, { 'content-type': 'text/javascript' });
    return res.end(buf);
  }
  if (p === '/') p = '/index.html';
  const file = normalize(join(root, p));
  if (!file.startsWith(root)) {
    res.writeHead(403);
    return res.end('forbidden');
  }
  try {
    const buf = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
    res.end(buf);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});

server.listen(port, '127.0.0.1', () => console.log(`test site: http://127.0.0.1:${port}/`));