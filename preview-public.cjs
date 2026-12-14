/**
 * 本地静态预览 + 公网域名映射（2026-12-14）
 * 用途：验收公网站「公网演示账号」分支。
 * 登录页用 location.hostname 判定内网/公网，本机 127.0.0.1 会被判成内网，
 * 因此这里把 kissleilei.github.io 映射到本地端口，浏览器访问该域名即走公网分支。
 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const DIST = path.resolve(__dirname, 'dist');
const PORT = Number(process.env.PREVIEW_PORT || 4188);
const HOST = 'kissleilei.github.io';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2'
};

http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (!p.startsWith('/YI-SHENG')) p = '/YI-SHENG' + p;
  let file = path.join(DIST, p);
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(DIST, 'index.html');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '0.0.0.0', () => {
  console.log('公网预览已启动：http://' + HOST + ':' + PORT + '/YI-SHENG/');
});
