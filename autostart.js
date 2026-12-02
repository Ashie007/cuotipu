// 桃花岛-逍遥错题铺 静默启动器（无窗口，由 WorkBuddy 生成 2026.09.10）
// 由任务计划 TaohuadaoCuotipuAutostart 调用：
//   node.exe autostart.js
// 逻辑：先检测 8899 端口是否已有服务在跑，没有则用 windowsHide 隐藏窗口派生 server.js，本进程随即退出。
// 注意：派生进程 stdio 为 ignore，控制台无任何输出，故启动过程必须写日志，否则失败无痕。
const { spawn } = require('child_process');
const net = require('net');
const path = require('path');
const fs = require('fs');

const PORT = 8899;
const serverJs = path.join(__dirname, 'server.js');
const LOG_DIR = path.join(__dirname, 'logs');
const LOG_FILE = path.join(LOG_DIR, 'autostart.log');
const LOG_MAX = 1024 * 1024;   // 超过 1MB 截断，避免长期累积

function log(msg) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    let size = 0;
    try { size = fs.statSync(LOG_FILE).size; } catch (e) { /* 文件不存在 */ }
    if (size > LOG_MAX) { fs.truncateSync(LOG_FILE, 0); size = 0; }
    // 新建或清空后先写 UTF-8 BOM：Windows 记事本与 PowerShell 5.1 默认按 ANSI 读，
    // 没有 BOM 时中文会显示成乱码（文件本身是 UTF-8，但读取端认不出来）。
    if (size === 0) fs.appendFileSync(LOG_FILE, '\uFEFF');
    fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${msg}\n`);
  } catch (e) { /* 日志失败不得影响启动 */ }
}

function isPortBusy(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => { socket.destroy(); resolve(false); });
  });
}

(async () => {
  if (await isPortBusy(PORT)) {
    // 服务已在运行，直接退出，不重复启动
    log(`端口 ${PORT} 已被占用，服务在运行，跳过启动`);
    process.exit(0);
  }

  if (!fs.existsSync(serverJs)) {
    log(`错误：未找到 ${serverJs}`);
    process.exit(1);
  }

  const child = spawn(process.execPath, [serverJs], {
    cwd: __dirname,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,          // 关键：Windows 下隐藏派生进程的控制台窗口
  });

  child.on('error', (err) => log(`派生失败：${err.message}`));
  log(`已派生 server.js，pid=${child.pid}，cwd=${__dirname}`);
  child.unref();
  process.exit(0);
})();
