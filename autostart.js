// 桃花岛-逍遥错题铺 静默启动器（无窗口，由 WorkBuddy 生成 2026.09.10）
// 由任务计划 TaohuadaoCuotipuAutostart 调用：
//   node.exe autostart.js
// 逻辑：先检测 8899 端口是否已有服务在跑，没有则用 windowsHide 隐藏窗口派生 server.js，本进程随即退出。
const { spawn } = require('child_process');
const net = require('net');
const path = require('path');

const PORT = 8899;
const serverJs = path.join(__dirname, 'server.js');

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
    process.exit(0);
  }

  const child = spawn(process.execPath, [serverJs], {
    cwd: __dirname,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,          // 关键：Windows 下隐藏派生进程的控制台窗口
  });
  child.unref();
  process.exit(0);
})();
