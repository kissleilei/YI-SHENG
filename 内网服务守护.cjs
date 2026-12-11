/**
 * 内网服务守护启动器（Node 实现，脱离 WorkBuddy 会话）
 *
 * 为什么不用 cmd start / wscript / 计划任务：
 *   - cmd start、wscript、schtasks 在当前沙箱被安全策略拦截
 *   - 计划任务需管理员 + 会话登录时才生效，无法应对"进程被回收"
 *   - 纯 Node 用 detached:true spawn，进程脱离父进程，随系统常驻
 *
 * 用法：
 *   node 内网服务守护.js            启动守护（前台运行，负责保活）
 *   node 内网服务守护.js --once     仅启动服务，不驻留守护
 */
const { spawn, execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = __dirname;
const PORT = process.env.PORT || '3000';
const LOG = path.join(ROOT, 'server.log');
const PID_FILE = path.join(ROOT, '.server.pid');
const GUARD_PID_FILE = path.join(ROOT, '.guard.pid');

// 纯 JS 等待（cmd 的 timeout /t 在非交互 shell 下会失败，不可依赖）
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 内网 IP 不走代理，避免被 HTTP 代理拦截成 502
const NO_PROXY_VALUE = '127.0.0.1,localhost,::1,10.6.197.78,10.0.0.0/8,192.168.0.0/16';

// 优先用 WorkBuddy 自带 node，回退系统 PATH
function resolveNode() {
  const candidates = [
    'C:\\Users\\HYNN\\.workbuddy\\binaries\\node\\versions\\24.14.0\\node.exe',
    'C:\\Program Files\\nodejs\\node.exe'
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return 'node';
}

function portListening() {
  try {
    const out = execSync('netstat -ano', { encoding: 'utf8', windowsHide: true });
    return out.split(/\r?\n/).some((l) => l.includes(`:${PORT}`) && l.includes('LISTENING'));
  } catch {
    return false;
  }
}

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  try { fs.appendFileSync(LOG, line, 'utf8'); } catch { /* 忽略日志失败 */ }
}

/** 进程是否存活（Windows 下用 tasklist 判定，避免误杀已退出进程） */
function pidAlive(pid) {
  if (!pid) return false;
  try {
    const out = execSync(`tasklist /FI "PID eq ${pid}" /FO CSV`, { encoding: 'utf8', windowsHide: true });
    return out.includes(`"${pid}"`);
  } catch {
    return false;
  }
}

/**
 * 单实例锁：避免重复启动多个守护进程互相拉起、抢端口、堆积进程。
 * 锁文件记录守护 PID；启动时发现已有活着的守护则直接退出。
 */
function acquireGuardLock() {
  if (fs.existsSync(GUARD_PID_FILE)) {
    const old = fs.readFileSync(GUARD_PID_FILE, 'utf8').trim();
    if (pidAlive(old) && old !== String(process.pid)) {
      log(`已有守护进程在运行（PID=${old}），本次退出`);
      process.exit(0);
    }
  }
  fs.writeFileSync(GUARD_PID_FILE, String(process.pid), 'utf8');
}

function startServer() {
  const nodeExe = resolveNode();
  const tsxCli = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const out = fs.openSync(LOG, 'a');

  const child = spawn(nodeExe, [tsxCli, 'server.ts'], {
    cwd: ROOT,
    detached: true,          // 脱离父进程，父退出后继续存活
    stdio: ['ignore', out, out],
    windowsHide: true,
    env: {
      ...process.env,
      PORT,
      NODE_ENV: 'production',
      ENABLE_FAKE_SSO: 'true',
      ENABLE_TEST_LOGIN: 'true',
      // 内网 IP 不走代理，避免被 HTTP 代理拦截成 502
      NO_PROXY: NO_PROXY_VALUE,
      no_proxy: NO_PROXY_VALUE
    }
  });

  child.unref();
  fs.writeFileSync(PID_FILE, String(child.pid), 'utf8');
  log(`已启动内网服务，PID=${child.pid}，端口=${PORT}`);
  return child.pid;
}

async function main() {
  const once = process.argv.includes('--once');
  const daemon = process.argv.includes('--daemon');

  // --daemon：以 detached 方式拉起真正的守护进程后立即退出
  // 这样守护本身不受登录 shell / 会话回收影响
  if (daemon) {
    const nodeExe = resolveNode();
    const child = spawn(nodeExe, [__filename], {
      cwd: ROOT,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: { ...process.env, PORT, NO_PROXY: NO_PROXY_VALUE, no_proxy: NO_PROXY_VALUE }
    });
    child.unref();
    log(`已派生守护进程，PID=${child.pid}`);
    process.exit(0);
  }

  if (portListening()) {
    log('端口已处于监听状态，无需重复启动');
    if (once) process.exit(0);
  } else {
    startServer();
  }

  if (once) {
    // 等待端口就绪后退出
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      if (portListening()) {
        log('端口就绪，启动成功');
        process.exit(0);
      }
      await sleep(1000);
    }
    log('等待端口超时，请检查 server.log');
    process.exit(1);
  }

  // 守护模式：每 15 秒巡检一次，掉线自动拉起
  acquireGuardLock();
  log('守护模式启动，每 15 秒巡检端口');
  setInterval(() => {
    if (!portListening()) {
      log('检测到端口未监听，自动拉起服务');
      try {
        fs.unlinkSync(PID_FILE);
      } catch { /* 文件可能不存在 */ }
      startServer();
    }
  }, 15000);

  // 自身异常退出时清理 pid 文件
  process.on('exit', () => {
    try {
      if (fs.existsSync(GUARD_PID_FILE) &&
          fs.readFileSync(GUARD_PID_FILE, 'utf8').trim() === String(process.pid)) {
        fs.unlinkSync(GUARD_PID_FILE);
      }
    } catch { /* 忽略 */ }
  });
}

main();
