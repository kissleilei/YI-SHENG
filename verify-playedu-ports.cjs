/**
 * PlayEdu 三端部署验收
 * 验证：PC学员端9800 / H5学员端9801 / 管理端9900 / API 9700 均可访问
 */
const BASE = process.env.PLAYEDU_HOST || 'http://10.10.3.7';
const ports = [
  { port: 9800, name: 'PC学员端' },
  { port: 9801, name: 'H5学员端' },
  { port: 9900, name: '后台管理端' },
  { port: 9700, name: 'API服务' }
];
const http = require('http');
function check(port) {
  return new Promise(resolve => {
    const req = http.get(`${BASE}:${port}/`, res => {
      let body = '';
      res.on('data', c => body += c);
      res.on('end', () => resolve({ port, status: res.statusCode, len: body.length }));
    });
    req.on('error', e => resolve({ port, status: 0, err: e.code }));
    req.setTimeout(8000, () => { req.destroy(); resolve({ port, status: 0, err: 'TIMEOUT' }); });
  });
}
(async () => {
  console.log('\n===== PlayEdu 三端验收 =====\n目标主机：' + BASE + '\n');
  const results = await Promise.all(ports.map(p => check(p.port)));
  let pass = 0;
  results.forEach((r, i) => {
    const ok = r.status > 0 && r.status < 500;
    if (ok) pass++;
    console.log(`  ${ok ? '✅' : '❌'} ${ports[i].name} :${r.port} — HTTP ${r.status}${r.err ? ' (' + r.err + ')' : ''}`);
  });
  console.log(`\n===== 结果：${pass}/4 可访问 =====`);
  process.exit(pass === 4 ? 0 : 1);
})();
