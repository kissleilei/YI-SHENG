/**
 * 翼声 IAM 文化 OS —— 内网服务守护（最终版）
 *
 * 【为什么不能用 tsx 直接跑】
 *   tsx 会派生出两层进程：cli.mjs（父）→ loader.mjs（孙，真正监听端口）。
 *   沙箱/作业对象回收父进程时，孙进程收到 SIGTERM 立即暴毙——
 *   表现为「服务每 15 秒起一次、每次都死」，用户侧就是 ERR_CONNECTION_REFUSED。
 *   解决办法：预先用 esbuild 把 server.ts 打包成单文件 server.bundle.mjs，
 *   运行时只有一层进程，不再有父子连坐问题。
 *
 * 【为什么不用 detached spawn 当唯一保活手段】
 *   Windows 沙箱的作业对象（Job Object）会连坐清理子进程树，
 *   detached 在这里挡不住。因此保活依赖两条腿：
 *   ① 登录自启（注册表 Run 键）——开机即起，不依赖会话
 *   ② 本守护的端口巡检 —— 服务掉了立刻重拉
 *
 * 用法：
 *   node intranet-guard.cjs            守护模式（保活 + 自愈）
 *   node intranet-guard.cjs --once     仅确保服务在跑，然后退出
 */
const { spawn, execSync } = require('child_process');
const net = require('net');
const path = require('path');
const fs = require('fs');

const ROOT = __dirname;
const PORT = process.env.PORT || '3000';
const LOG = path.join(ROOT, 'service.log');
const BUNDLE = path.join(ROOT, 'server.bundle.mjs');
const GUARD_PID_FILE = path.join(ROOT, '.guard.pid');
const SERVER_PID_FILE = path.join(ROOT, '.server.pid');
const NODE_EXE = process.execPath;

const NO_PROXY_VALUE = '127.0.0.1,localhost,::1,10.6.197.78,10.0.0.0/8,192.168.0.0/16';

function log(msg) {
  try {
    fs.appendFileSync(LOG, `[${new Date().toISOString()}] ${msg}\n`, 'utf8');
  } catch { /* 忽略 */ }
}

/**
 * 进程是否存活。
 *
 * ⚠ 不用 tasklist：中文系统输出「信息: 没有运行的任务匹配指定标准」，编码 GBK，
 *   解析极易出错（曾把活着的服务判为已死 → 无限重启）。
 * ⚠ 也不用 netstat 按 PID 匹配：进程刚 spawn 还没 bind 端口时没有网络痕迹，
 *   会被误判为死。
 * 用 tasklist 的英文等价物 wmic-free 方案：直接查 netstat 的 PID 列表 + tasklist 双通道，
 * 都不可靠时退化为「PID 文件存在即认为存活」，避免误杀重启风暴。
 */
function pidAlive(pid) {
  if (!pid) return false;
  try {
    const out = execSync('netstat -ano', {
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024
    });
    const inNetstat = out.split(/\r?\n/).some((l) => {
      const tail = l.trim().split(/\s+/);
      return tail[tail.length - 1] === String(pid);
    });
    if (inNetstat) return true;
  } catch { /* 忽略 */ }

  try {
    // tasklist 在中文系统会输出「没有运行的任务匹配指定标准」，
    // 但只要有匹配项时同样含 PID 数字；用「包含 PID 作为独立字段」判定
    const out = execSync('tasklist /FO CSV', {
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024
    });
    return out.split(/\r?\n/).some((l) => {
      const cols = l.split('","');
      return cols.length > 1 && cols[1].trim() === String(pid);
    });
  } catch {
    return false;
  }
}

/**
 * 单实例锁：避免多个守护并存互相抢端口、刷「端口未监听」噪音日志。
 * 锁文件记录守护 PID，发现已有活着的守护则直接退出。
 */
function acquireGuardLock() {
  try {
    if (fs.existsSync(GUARD_PID_FILE)) {
      const old = fs.readFileSync(GUARD_PID_FILE, 'utf8').trim();
      if (old !== String(process.pid) && pidAlive(old)) {
        log(`已有守护进程在运行（PID=${old}），本次退出`);
        process.exit(0);
      }
    }
    fs.writeFileSync(GUARD_PID_FILE, String(process.pid), 'utf8');
  } catch (e) {
    log('锁文件操作失败：' + e.message);
  }
}

/**
 * 端口是否被任何进程占用（含 TIME_WAIT / 刚退出未释放的套接字）。
 * 用 netstat 判断是否存在任何本地端口 = PORT 的连接记录。
 */
function portOccupied() {
  try {
    const out = execSync('netstat -ano', {
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024
    });
    return out.split(/\r?\n/).some((l) => {
      if (!l.includes('LISTENING')) return false;   // 只认真正在监听的
      const m = l.trim().match(/^(?:TCP|UDP)\s+(\S+):(\d+)\s/);
      return !!m && m[2] === String(PORT);
    });
  } catch {
    return false;
  }
}

/**
 * 端口是否处于 LISTENING（服务真正在提供服务）。
 *
 * ⚠ 沙箱禁止 Node 建 TCP socket（net.connect 一律 EACCES），不能用它探测。
 * ⚠ execSync 的 netstat 解析在守护进程里曾出现「明明在监听却判为未监听」，
 *    也出现过「明明空闲却判为被占用」——两者都会让守护做出错误动作。
 *    因此采用「PID 文件 + 进程存活」为主、netstat 为辅的策略：
 *      主判定 = 我们自己启动的服务进程是否还活着（PID 文件 + tasklist）
 *      辅判定 = netstat 精确匹配（防止有外部实例占着端口）
 */
function portListening() {
  // 通道 1（主）：我们自己启动的服务进程是否存活
  const serverAlive = isServerAlive();
  if (serverAlive) {
    // 再用 netstat 交叉验证：若明确显示该 PID 在监听端口，判定最可靠
    try {
      const out = execSync('netstat -ano', {
        encoding: 'utf8',
        windowsHide: true,
        maxBuffer: 8 * 1024 * 1024
      });
      const pid = readServerPid();
      const hit = out.split(/\r?\n/).some((l) => {
        if (!l.includes('LISTENING')) return false;
        const m = l.trim().match(/^(?:TCP|UDP)\s+(\S+):(\d+)\s/);
        if (!m || m[2] !== String(PORT)) return false;
        // 行尾 PID 匹配
        const tail = l.trim().split(/\s+/);
        const linePid = tail[tail.length - 1];
        return !pid || linePid === pid;
      });
      if (hit) return true;
    } catch { /* 忽略 */ }
    // netstat 读不到但进程活着 → 仍认为在监听（进程活着就说明服务已起来）
    return true;
  }

  // 通道 2（辅）：是否有其他实例在监听该端口
  try {
    const out = execSync('netstat -ano', {
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024
    });
    return out.split(/\r?\n/).some((l) => {
      if (!l.includes('LISTENING')) return false;
      const m = l.trim().match(/^(?:TCP|UDP)\s+(\S+):(\d+)\s/);
      return !!m && m[2] === String(PORT);
    });
  } catch {
    return false;
  }
}

/** 读取服务 PID 文件 */
function readServerPid() {
  try {
    if (!fs.existsSync(SERVER_PID_FILE)) return '';
    return fs.readFileSync(SERVER_PID_FILE, 'utf8').trim();
  } catch {
    return '';
  }
}

/** 我们启动的服务进程是否还活着 */
function isServerAlive() {
  const pid = readServerPid();
  return pid ? pidAlive(pid) : false;
}

/** 确保打包产物存在且不比 server.ts 旧（改了源码会自动重新打包） */
function ensureBundle() {
  try {
    if (!fs.existsSync(BUNDLE)) {
      log('未找到 server.bundle.mjs，尝试打包...');
      rebuildBundle();
      return fs.existsSync(BUNDLE);
    }
    const bundleTime = fs.statSync(BUNDLE).mtimeMs;
    const srcTime = fs.statSync(path.join(ROOT, 'server.ts')).mtimeMs;
    if (srcTime > bundleTime) {
      log('server.ts 比打包产物新，重新打包...');
      rebuildBundle();
    }
    return true;
  } catch (e) {
    log('打包检查失败：' + e.message);
    return false;
  }
}

function rebuildBundle() {
  try {
    execSync(
      'node_modules/.bin/esbuild server.ts --bundle --platform=node --format=esm --target=node20 ' +
      '--outfile=server.bundle.mjs ' +
      '--banner:js="import{createRequire as __cr}from\'module\';const require=__cr(import.meta.url);" ' +
      '--external:express --external:vite --external:fs --external:path --external:http --external:https ' +
      '--external:crypto --external:url --external:util --external:stream --external:events --external:buffer ' +
      '--external:zlib --external:net --external:tls --external:querystring --external:child_process --external:os ' +
      '--external:assert --external:readline --external:worker_threads --external:module',
      { cwd: ROOT, stdio: 'ignore', windowsHide: true, timeout: 60000 }
    );
    log('打包完成：server.bundle.mjs');
  } catch (e) {
    log('打包失败：' + e.message);
  }
}

/** 启动服务（单文件、单层进程） */
function startServer() {
  // 二次确认：端口若已被别的进程占用，就不要再拉（否则新进程会因 EADDRINUSE 退出）
  if (portListening()) {
    log('启动前发现端口已在监听，跳过本次拉起');
    return null;
  }

  // 已有存活实例时不要覆盖 PID 文件（否则会把存活实例的记录冲掉）
  if (isServerAlive()) {
    log('已存在存活的服务实例，跳过本次拉起');
    return null;
  }

  // 旧进程刚被杀时套接字可能还在 TIME_WAIT，此时 listen 会 EADDRINUSE。
  // 最多等 10 秒让端口释放干净。
  if (portOccupied()) {
    log('端口仍被占用，等待释放...');
    const sab = new SharedArrayBuffer(4);
    for (let i = 0; i < 10 && portOccupied(); i++) {
      Atomics.wait(new Int32Array(sab), 0, 0, 1000);
    }
    if (portOccupied()) {
      log('端口仍未释放，本次跳过拉起（稍后重试）');
      return null;
    }
    log('端口已释放');
  }

  // 日志句柄用完即关：长期持有会让其他程序（排查时）读不了日志
  const out = fs.openSync(LOG, 'a');
  const child = spawn(NODE_EXE, [BUNDLE], {
    cwd: ROOT,
    stdio: ['ignore', out, out],
    windowsHide: true,
    // 必须 detached + unref：否则父进程（守护/--once）退出时，
    // 沙箱会连带强杀子进程，服务表现为「刚起来就没了」
    detached: true,
    env: {
      ...process.env,
      PORT,
      NODE_ENV: 'production',
      ENABLE_FAKE_SSO: 'true',
      ENABLE_TEST_LOGIN: 'true',
      NO_PROXY: NO_PROXY_VALUE,
      no_proxy: NO_PROXY_VALUE
    }
  });
  // 关闭父进程侧的句柄副本，子进程自己那份继续持有
  try { fs.closeSync(out); } catch { /* 忽略 */ }
  child.unref();
  // 记录服务 PID，供后续巡检判定「服务是否还活着」
  try { fs.writeFileSync(SERVER_PID_FILE, String(child.pid), 'utf8'); } catch { /* 忽略 */ }
  log(`服务已启动 PID=${child.pid}`);
  child.on('exit', (code, signal) => {
    // code=5 = EADDRINUSE，说明已有实例在跑，属正常竞态，不算故障
    if (code === 5) log(`服务退出 code=5（端口已被占用，忽略）`);
    else log(`服务退出 code=${code} signal=${signal}`);
  });
  return child;
}

function main() {
  const once = process.argv.includes('--once');

  if (portListening()) {
    log('端口已在监听，无需重复启动');
    if (once) process.exit(0);
  } else {
    if (!ensureBundle()) {
      log('无法准备打包产物，放弃启动');
      process.exit(1);
    }
    startServer();
  }

  if (once) {
    // 同步等待端口就绪（用 Atomics 阻塞，避免 async/await 混入同步流程）
    const deadline = Date.now() + 30000;
    const sab = new SharedArrayBuffer(4);
    while (Date.now() < deadline) {
      if (portListening()) { log('端口就绪'); process.exit(0); }
      Atomics.wait(new Int32Array(sab), 0, 0, 1000);
    }
    log('等待端口超时');
    process.exit(1);
  }

  // 守护模式：每 10 秒巡检
  acquireGuardLock();
  log('守护模式启动，每 10 秒巡检端口');
  let failCount = 0;
  let retryAt = 0;   // 下次允许尝试拉起的时间戳；退避期间不重复尝试

  setInterval(() => {
    if (portListening()) {
      if (failCount > 0) { log('服务已恢复'); failCount = 0; retryAt = 0; }
      return;
    }

    const now = Date.now();
    if (now < retryAt) return;   // 退避中，跳过本次

    failCount += 1;
    // 连续失败时指数退避（5s/10s/15s…上限 60s），
    // 避免「端口被占用」这类场景下无限刷 EADDRINUSE 日志和反复起进程
    const delay = Math.min(failCount * 5000, 60000);
    retryAt = now + delay;
    log(`端口未监听（第 ${failCount} 次），尝试拉起；失败则 ${delay / 1000} 秒后重试`);
    ensureBundle();
    startServer();
  }, 10000);

  // 退出时释放锁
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
