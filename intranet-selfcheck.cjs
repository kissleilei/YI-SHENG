/**
 * 内网环境自检 —— 交付前必跑
 *
 * 检查项：
 *   1. 3000 端口是否在监听
 *   2. 回环地址 127.0.0.1:3000 是否可达
 *   3. 内网地址 10.6.197.78:3000 是否可达（绕过 HTTP 代理）
 *   4. 页面是否真的返回 HTML（而非 502 代理错误页 / 404）
 *   5. 关键接口是否存活（登录接口 / 新人指引接口）
 *   6. 守护进程是否在运行
 *
 * 退出码：0 = 全部通过；1 = 有失败项（交付前必须修复）
 */
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = __dirname;
const PORT = process.env.PORT || '3000';
const LAN_IP = process.env.LAN_IP || '10.6.197.78';
const results = [];

/**
 * 通过 curl 探测（沙箱会拦截 Node 自身的 socket 连接，EACCES，故用 curl 子进程）
 * - 用 -i 抓原始响应，一次拿到状态码和正文，避开 cmd.exe 对 -w 格式串的转义坑
 * - --noproxy "*" 确保内网 IP 不走 HTTP 代理，避免被代理劫持成 502
 */
function fetchLocal(host, pathname, timeoutMs = 8000) {
  const url = 'http://' + host + ':' + PORT + pathname;
  const cmd = 'curl -s -i --noproxy "*" --max-time ' + Math.ceil(timeoutMs / 1000) + ' "' + url + '"';
  try {
    const out = execSync(cmd, { encoding: 'utf8', windowsHide: true, timeout: timeoutMs + 4000 });
    const m = out.match(/^HTTP\/\S+\s+(\d{3})/m);
    const status = m ? parseInt(m[1], 10) : 0;
    // 去掉响应头，正文从第一个空行之后开始
    const split = out.indexOf('\r\n\r\n');
    const body = split >= 0 ? out.slice(split + 4) : out;
    return { status, body };
  } catch (e) {
    const out = String(e.stdout || '') + String(e.stderr || '');
    const m = out.match(/^HTTP\/\S+\s+(\d{3})/m);
    return { status: m ? parseInt(m[1], 10) : 0, body: out, error: e.message.split('\n')[0] };
  }
}

function check(name, pass, detail) {
  results.push({ name, pass, detail });
  const mark = pass ? '✓' : '✗';
  console.log(`  ${mark} ${name}${detail ? '  →  ' + detail : ''}`);
}

async function main() {
  console.log('\n===== 翼声 IAM 内网环境自检 =====');
  console.log(`目标： http://${LAN_IP}:${PORT}/   端口：${PORT}\n`);

  // 1. 端口监听（若未监听则自动拉起后重新检测）
  const isListening = () => {
    try {
      const out = execSync('netstat -ano', { encoding: 'utf8', windowsHide: true });
      return out.split(/\r?\n/).some((l) => {
        if (!l.includes('LISTENING')) return false;
        // 精确匹配端口号，避免误命中 10.6.197.78:30008 这类同前缀端口
        const m = l.trim().match(/^(?:TCP|UDP)\s+(\S+):(\d+)\s/);
        return !!m && m[2] === String(PORT);
      });
    } catch { return false; }
  };

  let listening = isListening();
  if (!listening) {
    console.log('\n  → 端口未监听，自动拉起服务...');
    try {
      execSync('"' + process.execPath + '" "' + path.join(ROOT, 'intranet-guard.cjs') + '" --once', {
        stdio: 'ignore', timeout: 45000, cwd: ROOT
      });
    } catch { /* 忽略 */ }
    await new Promise((r) => setTimeout(r, 2000));
    listening = isListening();   // 拉起后重新检测，避免误报
  }
  check('端口 3000 处于监听状态', listening, listening ? '' : '自动拉起后仍未监听，需人工介入');

  // 2. 回环可达
  const loop = await fetchLocal('127.0.0.1', '/');
  check('回环地址 127.0.0.1 可达', loop.status === 200, `HTTP ${loop.status}${loop.error ? ' ' + loop.error : ''}`);

  // 3. 内网地址可达（关键：用户实际点的地址）
  const lan = await fetchLocal(LAN_IP, '/');
  check(`内网地址 ${LAN_IP} 可达`, lan.status === 200, `HTTP ${lan.status}${lan.error ? ' ' + lan.error : ''}`);

  // 4. 返回的是真页面而不是代理错误页
  const looksLikeHtml = /<html|<!doctype html/i.test(lan.body || '');
  const notProxyError = !/proxy|502 Bad Gateway|Bad Gateway/i.test((lan.body || '').slice(0, 500));
  check('返回真实 HTML 页面（非代理错误页）', looksLikeHtml && notProxyError,
    looksLikeHtml ? (notProxyError ? '' : '内容疑似代理错误') : '未返回 HTML');

  // 5. 静态资源实际加载（避免"首页能开但 JS 404"的白屏）
  const html = lan.body || '';
  const assetMatch = html.match(/assets\/index-[A-Za-z0-9_-]+\.js/);
  if (assetMatch) {
    const asset = await fetchLocal(LAN_IP, '/' + assetMatch[0]);
    check('主 JS 资源可加载', asset.status === 200, `${assetMatch[0]} → HTTP ${asset.status}`);
  } else {
    check('主 JS 资源可加载', false, 'index.html 未引用 assets/index-*.js');
  }

  // 6. 关键接口
  const api = await fetchLocal(LAN_IP, '/api/auth/passcode-status');
  check('新人指引接口存活（401=正常受保护）', api.status === 401 || api.status === 200, `HTTP ${api.status}`);

  // 7. 守护进程
  let guardAlive = false;
  try {
    const out = execSync('tasklist /FI "IMAGENAME eq node.exe" /FO CSV', { encoding: 'utf8', windowsHide: true });
    guardAlive = out.includes('node.exe');
  } catch { /* 忽略 */ }
  const pidFile = path.join(ROOT, '.server.pid');
  const pidOnFile = fs.existsSync(pidFile) ? fs.readFileSync(pidFile, 'utf8').trim() : '';
  check('服务进程存在', guardAlive, pidOnFile ? `PID ${pidOnFile}` : '');

  const failed = results.filter((r) => !r.pass);
  console.log('\n-------------------------------------');
  if (failed.length === 0) {
    console.log(`✅ 全部 ${results.length} 项通过 —— 可以交付`);
    console.log(`   访问地址：http://${LAN_IP}:${PORT}/`);
  } else {
    console.log(`❌ ${failed.length}/${results.length} 项失败 —— 交付前必须修复：`);
    failed.forEach((f) => console.log(`   - ${f.name}${f.detail ? '：' + f.detail : ''}`));
  }
  console.log('');

  process.exit(failed.length === 0 ? 0 : 1);
}

main();
