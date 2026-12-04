// 发布前必跑：把线上最新数据拉回本地 data.json，防止发布时旧本地数据覆盖线上
// 用法：node pull-online-data.js
// 流程：admin 登录线上 → GET /api/backup（全量库）→ 本地旧 data.json 备份到 backup_pre_deploy_<时间戳>/ → 写入本地 data.json
const fs = require('fs');
const path = require('path');

const ONLINE = 'https://cuotipu-21253.app.workbuddy.host';
// 分享码：平台要求带 sharecode 才能访问应用，缺失会返回 403「链接不完整」
const SHARECODE = 'XNKCN4ZSSK';
const SC = '?sharecode=' + SHARECODE;
// 管理员凭据从 seed.local.json（已 .gitignore）或环境变量读取，代码库内不留明文。
const ADMIN = (() => {
  if (process.env.CUOTIPU_ADMIN_USER && process.env.CUOTIPU_ADMIN_PWD) {
    return { username: process.env.CUOTIPU_ADMIN_USER, password: process.env.CUOTIPU_ADMIN_PWD };
  }
  try {
    const arr = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed.local.json'), 'utf8'));
    const a = arr.find(u => u.role === 'admin');
    if (a) return { username: a.username, password: a.password };
  } catch (e) { /* 交由下方统一报错 */ }
  throw new Error('缺少管理员凭据：请在 seed.local.json 配置 admin 用户，或设置 CUOTIPU_ADMIN_USER / CUOTIPU_ADMIN_PWD');
})();
const DIR = __dirname;

(async () => {
  // 先访问一次首页取会话 cookie，后续接口请求带上；否则平台网关直接 403
  const home = await fetch(ONLINE + '/' + SC);
  if (!home.ok) throw new Error('线上首页不可达：HTTP ' + home.status + '（应用可能已下线或分享码失效）');
  const ck = (home.headers.getSetCookie ? home.headers.getSetCookie() : []).map(x => x.split(';')[0]).join('; ');

  const login = await fetch(ONLINE + '/api/login' + SC, {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, ck ? { Cookie: ck } : {}),
    body: JSON.stringify(ADMIN)
  }).then(r => r.json());
  if (!login.token) throw new Error('线上登录失败：' + JSON.stringify(login));

  const res = await fetch(ONLINE + '/api/backup' + SC, { headers: Object.assign({ 'X-Token': login.token }, ck ? { Cookie: ck } : {}) });
  if (!res.ok) throw new Error('拉取线上备份失败：HTTP ' + res.status);
  const text = await res.text();
  const db = JSON.parse(text);
  if (!Array.isArray(db.users) || !Array.isArray(db.questions)) throw new Error('线上备份格式异常，已中止');

  const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const localFile = path.join(DIR, 'data.json');
  if (fs.existsSync(localFile)) {
    const bdir = path.join(DIR, 'backup_pre_deploy_' + ts);
    fs.mkdirSync(bdir, { recursive: true });
    fs.copyFileSync(localFile, path.join(bdir, 'data.json'));
    console.log('本地旧 data.json 已备份到 ' + bdir);
  }
  fs.writeFileSync(localFile, text);
  console.log('已同步线上数据到本地 data.json ｜ 用户 ' + db.users.length + ' ｜ 错题 ' + db.questions.length + ' ｜ 作文 ' + (db.essays || []).length);
  console.log('下一步才可执行发布（workbuddy_sites_deploy）。');
})().catch(e => { console.error('SYNC_FAIL: ' + e.message); process.exit(1); });
