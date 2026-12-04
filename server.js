// 桃花岛-逍遥「错题铺」 后端服务（零依赖 Node 原生 HTTP）
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const createRefresh = require('./refresh'); // 「刷新」栏目（每日资讯卡片，零依赖独立模块）

// 全局兜底：云端沙箱环境下任何未捕获异常都不允许杀死进程（否则全线 502）
process.on('uncaughtException', e => console.error('[uncaught]', e && e.message));
process.on('unhandledRejection', e => console.error('[unhandled]', e && e.message));

const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const PORT = process.env.PORT || 8899;

// 数据文件：默认项目目录 data.json；DATA_DIR 可指定独立目录（用于并行测试实例，避免与生产实例互相覆盖）
// 目录只读时（云端沙箱常见）自动降级到系统临时目录
let DB_FILE = path.join(process.env.DATA_DIR || ROOT, 'data.json');
(function pickWritablePath() {
  try { fs.writeFileSync(DB_FILE + '.wtest', 'x'); fs.unlinkSync(DB_FILE + '.wtest'); }
  catch (e) {
    const alt = path.join(os.tmpdir(), 'cuotipu-data.json');
    try {
      if (fs.existsSync(DB_FILE) && !fs.existsSync(alt)) fs.copyFileSync(DB_FILE, alt);
      DB_FILE = alt;
      console.log('[storage] 项目目录只读，数据文件改用 ' + alt);
    } catch (e2) { console.error('[storage] 无可写目录', e2 && e2.message); }
  }
})();

// ---------- 数据层 ----------
function seed() {
  return {
    users: [
      { id: 'u1', username: 'ayao',  password: '654321', name: '阿遥', role: 'student', grade: '初二', school: '深圳宝安外国语学校' },
      { id: 'u2', username: 'atong', password: '123456', name: '阿通', role: 'student', grade: '初三', school: '深圳宝安中学' },
      { id: 'u3', username: 'sier',  password: '123456', name: '思迩', role: 'admin',   grade: '',     school: '家长·教练' }
    ],
    questions: [],   // 错题
    essays: [],      // 作文评审（语文）
    practiceLog: [], // 举一反三练习记录 {userId, qid, vid, kp, subject, correct, date}
    feynmanLog: [],  // 费曼评判记录 {userId, qid, transcript, verdict, score, method, appealed, revised}
    goals: [],       // 目标
    checkins: [],    // {userId, date: 'YYYY-MM-DD'}
    pointsLog: [],   // {userId, date, delta, reason}
    trash: []        // 回收站：软删除的错题（保留 30 天）
  };
}
// ---------- 中学生模拟实验（PhET 工具箱）映射表 ----------
// 独立文件 data.phet.json，与错题库data.json 完全隔离（模块不读取错题、不生成任务、不判对错）。
// 内容为2026.10.05 逐条实测结果：44 条中文仿真全部 HTTP 200 且允许 iframe 嵌入。
const PHET_FILE = path.join(ROOT, 'data.phet.json');
const PHET_SITE = 'https://phet.colorado.edu/zh_CN/';
const PHET_OFFLINE = 'https://phet.colorado.edu/zh_CN/offline-access';
let phetCache = null;
function persistPhet() {
  try { fs.writeFileSync(PHET_FILE, JSON.stringify({ _meta: { updatedAt: new Date().toISOString().slice(0, 10), license: 'CC-BY-4.0', attribution: phetSims().length + ' 条仿真，版权归 PhET Interactive Simulations, University of Colorado Boulder' }, sims: phetCache }, null, 2), 'utf8'); }
  catch (e) { console.error('[lab] 映射表写盘失败:', e && e.message); }
}
function phetSims() {
  if (phetCache) return phetCache;
  try {
    const raw = JSON.parse(fs.readFileSync(PHET_FILE, 'utf8'));
    phetCache = Array.isArray(raw) ? raw : (raw.sims || []);
  } catch (e) {
    console.error('[lab] 映射表读取失败:', e && e.message);
    phetCache = [];
  }
  return phetCache;
}
// 收藏/最近/指南状态查询：孩子只看自己；家长可指定 userId 查看某个孩子（数据隔离 R1/R2）
function labStateFor(user, userId) {
  const target = (user.role === 'admin' && userId) ? (db.users.find(u => u.id === userId) || user) : user;
  const favs = (db.labFavs && db.labFavs[target.id]) || [];
  const recent = (db.labRecent && db.labRecent[target.id]) || [];
  const slugs = new Set(phetSims().map(s => s.slug));
  return {
    user: { id: target.id, name: target.name, role: target.role, grade: target.grade },
    favs: favs.filter(x => slugs.has(x)),          // 过滤已下架/失效 slug，避免前端渲染死链
    recent: recent.filter(x => slugs.has(x)),
    guideState: (db.labGuide && db.labGuide[target.id]) || 'open',
    // 家长视角：附带两个孩子的汇总（不改变本人数据）
    kids: user.role === 'admin'
      ? db.users.filter(u => u.role === 'student').map(u => ({
          id: u.id, name: u.name, grade: u.grade,
          favCount: ((db.labFavs && db.labFavs[u.id]) || []).length,
          recentCount: ((db.labRecent && db.labRecent[u.id]) || []).length,
          lastOpen: u.name + '最近打开过 ' + (((db.labRecent && db.labRecent[u.id]) || [])[0] || '—')
        }))
      : []
  };
}

let db;
function persist() {
  try { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 1)); }
  catch (e) { console.error('[storage] 写库失败（数据保留在内存中）:', e && e.message); }
}
function load() {
  try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch (e) { db = seed(); persist(); }
  if (!db.users) db = seed();
  if (!Array.isArray(db.essays)) db.essays = []; // 2026.09.28 新增作文评审模块，旧库自动补字段
  if (!Array.isArray(db.practiceLog)) db.practiceLog = []; // 举一反三练习记录
  if (!Array.isArray(db.feynmanLog)) db.feynmanLog = []; // 2026.09.29 v2.2 费曼评判记录
  if (!Array.isArray(db.trash)) db.trash = []; // 2026.09.29 v3 回收站（删除的错题保留 30 天可恢复）
  if (!Array.isArray(db.pdfs)) db.pdfs = []; // 2026-12-03 试卷资料库：上传的 PDF 自动归档
  if (!Array.isArray(db.essayPlans)) db.essayPlans = []; // 2026-12-04 作文写作引导（写作前的思路/素材/结构）
  if (!db.labFavs || typeof db.labFavs !== 'object' || Array.isArray(db.labFavs)) db.labFavs = {};  // 2026.10.05 v2.3 模拟实验：每账号独立收藏 {userId:[slug]}
  if (!db.labRecent || typeof db.labRecent !== 'object' || Array.isArray(db.labRecent)) db.labRecent = {};  // 2026.10.05 v2.3 模拟实验：每账号独立最近打开 {userId:[slug]}
  if (!db.labGuide || typeof db.labGuide !== 'object' || Array.isArray(db.labGuide)) db.labGuide = {};  // 2026.10.05 v2.3 模拟实验：使用指南关闭状态 {userId:'open'|'closed'}
  // 2026.10.08「刷新」栏目 v2.0：仅新增两张表（当日卡片 + 归档卡片）；用户侧已读状态存前端 localStorage，不落库
  if (!Array.isArray(db.refreshCard)) db.refreshCard = [];
  if (!Array.isArray(db.refreshArchive)) db.refreshArchive = [];
  if (!db.refreshMeta || typeof db.refreshMeta !== 'object' || Array.isArray(db.refreshMeta)) db.refreshMeta = { lastDate: '', lastStatus: '', lastAt: '', lastMode: '', lastError: '' };
  // 回收站自动清理：超过 30 天的彻底移除
  const cutoff = Date.now() - 30 * 864e5;
  const before = db.trash.length;
  db.trash = db.trash.filter(t => new Date(t.deletedAt || 0).getTime() > cutoff);
  if (db.trash.length !== before) persist();
  // 2026.10.06 v2.4 变式题 answerKey 语义修复：历史上填空题误把数值答案（如 "24/7"）存进 answerKey，
  // 导致前端误渲染成 A/B/C/D 空按钮、判定接口按字母比对。迁移：answerKey 仅保留 A-D 单选字母，
  // 其余移入 exactAnswer（作答时规范化精确比对，不等价再走 AI 判定）。
  const fixAk = v => {
    if (!v || !v.answerKey) return false;
    const ak = String(v.answerKey).trim().toUpperCase();
    if (/^[A-D]$/.test(ak)) { if (v.answerKey !== ak) { v.answerKey = ak; return true; } return false; }
    if (!v.exactAnswer) v.exactAnswer = ak;
    v.answerKey = '';
    return true;
  };
  let migCnt = 0;
  const walkVs = arr => (arr || []).forEach(q => (q.variants || []).forEach(v => { if (fixAk(v)) migCnt++; }));
  walkVs(db.questions); walkVs(db.trash);
  if (migCnt) { console.log('[migrate] answerKey→exactAnswer 修正 ' + migCnt + ' 道变式题'); persist(); }
}
let saveTimer = null;
function save(now) {
  if (now) { persist(); return; }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persist, 300);
}
load();

// 持久化 session（token -> userId）。解决 2026.09.09 的「服务重启后旧 token 触发 401」问题：
// 重启或重新发布时从 data.json 恢复，旧登录态不会失效。logout 时同步清理。
let sessions = new Map();
const SESSIONS_FILE = DB_FILE + '.sessions.json';
function loadSessions() {
  try {
    const raw = fs.readFileSync(SESSIONS_FILE, 'utf8');
    const obj = JSON.parse(raw);
    sessions = new Map(Object.entries(obj));
    // 自动清理指向不存在账号的孤儿 token
    const valid = new Map();
    for (const [t, uid] of sessions) if (db.users.find(u => u.id === uid)) valid.set(t, uid);
    sessions = valid;
  } catch (e) { sessions = new Map(); }
}
function persistSessions() {
  try { fs.writeFileSync(SESSIONS_FILE, JSON.stringify(Object.fromEntries(sessions))); }
  catch (e) { console.error('[sessions] 持久化失败:', e && e.message); }
}
loadSessions();
const uid = () => crypto.randomBytes(8).toString('hex');
const today = () => new Date().toISOString().slice(0, 10);

// ---------- VLM（GPT-4o 视觉识别） ----------
const VLM_CFG_FILE = path.join(ROOT, 'vlm_config.json');
function vlmConfig() {
  let file = {};
  try { file = JSON.parse(fs.readFileSync(VLM_CFG_FILE, 'utf8')); } catch (e) {}
  const rt = (db && db.vlm) || {}; // 运行时配置（教练室网页端设置，存 data.json）优先于文件
  return {
    baseUrl: (rt.baseUrl || file.baseUrl || 'https://ark.cn-beijing.volces.com/api/v3').replace(/\/+$/, ''),
    apiKey: rt.apiKey || file.apiKey || '',
    model: rt.model || file.model || 'doubao-seed-2-0-lite-260428',
    thinking: rt.thinking || file.thinking || '' // 'enabled' 强制开深度思考；默认 seed 系列自动关闭以提速
  };
}
// ---------- AI 通道错误分类（v3.2 自愈）：限流 / 鉴权 / 超时 / 网络 / 服务端 / 其它 ----------
// 目的：让上层能区分"通道不可用"与"题目本身出不来"，从而在限流时快速失败、省 token、并把状态暴露给前端。
function classifyAiError(status, bodyText) {
  const body = String(bodyText || '');
  const code = (() => { try { return (JSON.parse(body).error || {}).code || ''; } catch (e) { return ''; } })();
  const s = Number(status) || 0;
  // 方舟额度用尽 / 安心体验模式熔断 / TPM 超额：QuotaExceeded、SetLimitExceeded、RateLimitExceeded…
  if (s === 429 || /SetLimitExceeded|RateLimit|TPM|usage limit|quota|insufficient/i.test(code + ' ' + body))
    return { kind: 'limit', status: s, retryAfterMs: 60000 };
  if (s === 401 || s === 403 || /invalid.?api.?key|unauthorized|authentication/i.test(code + ' ' + body))
    return { kind: 'auth', status: s };
  if (s >= 500) return { kind: 'server', status: s };
  return { kind: 'other', status: s };
}
function arkError(status, bodyText) {                       // 非 2xx 统一出口（带 kind / retryAfterMs）
  const c = classifyAiError(status, bodyText);
  const e = new Error('VLM API ' + status + ': ' + String(bodyText || '').slice(0, 200));
  e.status = status; e.kind = c.kind;
  if (c.retryAfterMs) e.retryAfterMs = c.retryAfterMs;
  return e;
}
function arkNetworkError(err) {                             // fetch 失败 / AbortController 超时（没有响应体）
  const aborted = err && (err.name === 'AbortError' || /abort/i.test(err.message || ''));
  const e = new Error(aborted ? 'VLM 请求超时（AI 通道无响应）' : 'VLM 网络错误: ' + (err && err.message));
  e.kind = aborted ? 'timeout' : 'network';
  return e;
}
const OCR_PROMPT = '你是一名初中教辅录入员。请识别图片中题目（含潦草手写、涂改痕迹）的内容，只输出题目文本：题干、选项、已知条件，保持原有编号。数学/物理/化学公式用线性文本表示（如 x^2、√2、1/2、H2O、CO2↑）。若题目含几何图、函数图象、电路图等无法纯文字表达的图形，在文本末尾另起一行输出【含图：一句话描述图形内容】。若图片模糊到完全无法辨认，只输出 [UNREADABLE]。不要输出任何解释、客套话或 markdown 标记。';
async function callVlmOcr(dataUrl) {
  const cfg = vlmConfig();
  if (!cfg.apiKey) { const e = new Error('NO_KEY'); e.code = 'NO_KEY'; throw e; }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  try {
    const baseBody = {
      model: cfg.model, max_tokens: 1600, temperature: 0.1,
      messages: [{ role: 'user', content: [
        { type: 'text', text: OCR_PROMPT },
        { type: 'image_url', image_url: { url: dataUrl } }
      ] }]
    };
    // doubao-seed 系列默认关闭深度思考以提速（OCR 不需要长推理）；接入点不支持该参数时自动降级重试
    const wantFast = cfg.thinking === 'disabled' ? true : cfg.thinking === 'enabled' ? false : /doubao-seed|^ep-/i.test(cfg.model); // ep- 接入点 ID 不自带模型名，方舟接入点默认同样关思考提速
    const post = body => fetch(cfg.baseUrl + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey },
      signal: ctrl.signal,
      body: JSON.stringify(body)
    });
    let resp = await post(wantFast ? Object.assign({ thinking: { type: 'disabled' } }, baseBody) : baseBody);
    if (!resp.ok && wantFast && resp.status === 400) resp = await post(baseBody);
    if (!resp.ok) {
      const t = await resp.text().catch(() => '');
      throw arkError(resp.status, t);
    }
    const j = await resp.json();
    if (j.usage) console.log('[VLM usage]', JSON.stringify(j.usage)); // 红线#12：每次调用打印 token 用量，便于成本核算（不含任何凭证）
    const text = (((j.choices || [])[0] || {}).message || {}).content || '';
    return String(text).trim();
  } catch (e) {
    if (e && (e.kind || e.code === 'NO_KEY')) throw e;   // 已分类的错误 / NO_KEY 原样抛出
    throw arkNetworkError(e);                            // fetch 失败、超时（AbortError）归一
  } finally { clearTimeout(timer); }
}
// 文本对话（L4 AI 生成解析用）：与 OCR 同一通道，seed 系列关思考提速
async function callVlmText(prompt, maxTok) {
  const cfg = vlmConfig();
  if (!cfg.apiKey) { const e = new Error('NO_KEY'); e.code = 'NO_KEY'; throw e; }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  try {
    const baseBody = {
      model: cfg.model, max_tokens: maxTok || 1200, temperature: 0.3,
      messages: [{ role: 'user', content: prompt }]
    };
    const wantFast = cfg.thinking === 'disabled' ? true : cfg.thinking === 'enabled' ? false : /doubao-seed|^ep-/i.test(cfg.model); // ep- 接入点 ID 不自带模型名，方舟接入点默认同样关思考提速
    const post = body => fetch(cfg.baseUrl + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey },
      signal: ctrl.signal,
      body: JSON.stringify(body)
    });
    let resp = await post(wantFast ? Object.assign({ thinking: { type: 'disabled' } }, baseBody) : baseBody);
    if (!resp.ok && wantFast && resp.status === 400) resp = await post(baseBody);
    if (!resp.ok) {
      const t = await resp.text().catch(() => '');
      throw arkError(resp.status, t);
    }
    const j = await resp.json();
    return String((((j.choices || [])[0] || {}).message || {}).content || '').trim();
  } catch (e) {
    if (e && (e.kind || e.code === 'NO_KEY')) throw e;   // 已分类的错误 / NO_KEY 原样抛出
    throw arkNetworkError(e);                            // fetch 失败、超时（AbortError）归一
  } finally { clearTimeout(timer); }
}

// ---------- 作文评审 / 相似题生成（WorkBuddy AI 长文本输出 + 可选多图，超时放宽到 180s） ----------
async function callVlmEssay(prompt, images, maxTok, timeoutMs) {
  const cfg = vlmConfig();
  if (!cfg.apiKey) { const e = new Error('NO_KEY'); e.code = 'NO_KEY'; throw e; }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || 180000);
  try {
    const content = [{ type: 'text', text: prompt }];
    (images || []).slice(0, 4).forEach(u => { if (typeof u === 'string' && u.startsWith('data:image')) content.push({ type: 'image_url', image_url: { url: u } }); });
    const baseBody = { model: cfg.model, max_tokens: maxTok || 3000, temperature: 0.4, messages: [{ role: 'user', content }] };
    const wantFast = cfg.thinking === 'disabled' ? true : cfg.thinking === 'enabled' ? false : /doubao-seed|^ep-/i.test(cfg.model);
    const post = body => fetch(cfg.baseUrl + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey },
      signal: ctrl.signal,
      body: JSON.stringify(body)
    });
    let resp = await post(wantFast ? Object.assign({ thinking: { type: 'disabled' } }, baseBody) : baseBody);
    if (!resp.ok && wantFast && resp.status === 400) resp = await post(baseBody);
    if (!resp.ok) {
      const t = await resp.text().catch(() => '');
      throw arkError(resp.status, t);
    }
    const j = await resp.json();
    if (j.usage) console.log('[VLM usage]', JSON.stringify(j.usage));
    return String((((j.choices || [])[0] || {}).message || {}).content || '').trim();
  } catch (e) {
    if (e && (e.kind || e.code === 'NO_KEY')) throw e;   // 已分类的错误 / NO_KEY 原样抛出
    throw arkNetworkError(e);                            // fetch 失败、超时（AbortError）归一
  } finally { clearTimeout(timer); }
}
// AI 输出 JSON 的稳健解析：剥 markdown 代码块，截取首个 {/[ 到最后 }/]；
// 兜底处理：①字符串值里的字面换行/制表符；②非法转义序列（如 LaTeX \( \frac 中的反斜杠）
function sanitizeJsonText(t) {
  let out = '', inStr = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '"') { inStr = !inStr; out += ch; continue; }
    if (inStr && ch === '\\') {
      const nx = t[i + 1];
      if (nx === '"' || nx === '\\' || nx === '/' || nx === 'b' || nx === 'f' || nx === 'n' || nx === 'r' || nx === 't') { out += ch + nx; i++; continue; }
      if (nx === 'u' && /^[0-9a-fA-F]{4}$/.test(t.slice(i + 2, i + 6))) { out += ch + t.slice(i + 1, i + 6); i += 5; continue; }
      out += '\\\\'; // 非法转义（LaTeX 命令）：保留为字面反斜杠
      continue;
    }
    if (inStr && ch === '\n') { out += '\\n'; continue; }
    if (inStr && ch === '\r') { continue; }
    if (inStr && ch === '\t') { out += '\\t'; continue; }
    out += ch;
  }
  return out;
}
function parseAiJson(text) {
  if (!text) return null;
  const t = String(text).trim().replace(/^```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  const cands = [t];
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) cands.push(t.slice(a, b + 1));
  const c = t.indexOf('['), d = t.lastIndexOf(']');
  if (c >= 0 && d > c) cands.push(t.slice(c, d + 1));
  for (const cand of cands) {
    try { return JSON.parse(cand); } catch (e) {}
    try { return JSON.parse(sanitizeJsonText(cand)); } catch (e) {}
  }
  return null;
}

// 2026.10.06 v2.4 填空题精确比对键：全角→半角、去空白、小写化；分数 a/b 与小数按数值等价。
// 返回 "n:数值"（可比较数值）或 "s:字符串"（只能字符串全等）。
function ansKey(s) {
  let t = String(s || '').trim().toLowerCase()
    .replace(/[\uFF01-\uFF5E]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/。|，/g, m => m === '，' ? ',' : '')
    .replace(/[\s　]+/g, '');
  const m = t.match(/^(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/);
  if (m && +m[2] !== 0) return 'n:' + ((+m[1]) / (+m[2])).toFixed(6);
  if (/^-?\d+(?:\.\d+)?$/.test(t)) return 'n:' + (+t).toFixed(6);
  return 's:' + t;
}

// ==================== BUG-1/3：术语清洗 + 学科出题模板 + 图形校验（v2.2） ====================
// ① 残缺 token 拦截清单（LaTeX \t 被吃成制表符等转义事故的特征串，独立 token 匹配避免误伤）
const BROKEN_TOKENS = {
  riangle: '三角形', quare: '正方形', irc: '圆', ngle: '角', lpha: 'α', eta: 'β', heta: 'θ',
  ongruent: '≌', imilar: '∽', erpendicular: '⊥', arallel: '∥', qrt: '√',
  rapezoid: '梯形', hombus: '菱形', iangle: '三角形', amma: 'γ', elta: 'δ'
};
const BROKEN_RE = /(?<![A-Za-z])(riangle|quare|irc|ngle|lpha|eta|heta|ongruent|imilar|erpendicular|arallel|qrt|rapezoid|hombus|iangle|amma|elta)(?![A-Za-z])/g;
// ② 英文数学名词 → 中文/Unicode 符号（出题后强制替换）
const EN_MATH_TERMS = [
  [/\bperpendicular\b/gi, '⊥'], [/\bparallel\b/gi, '∥'], [/\bcongruent\b/gi, '≌'], [/\bsimilar\b/gi, '∽'],
  [/\btriangle\b/gi, '三角形'], [/\bsquare\b/gi, '正方形'], [/\brectangle\b/gi, '矩形'], [/\bcircle\b/gi, '圆'],
  [/\btrapezoid\b/gi, '梯形'], [/\brhombus\b/gi, '菱形'], [/\bangle\b/gi, '角'], [/\bsqrt\b/gi, '√'],
  [/\balpha\b/gi, 'α'], [/\bbeta\b/gi, 'β'], [/\btheta\b/gi, 'θ'], [/\bgamma\b/gi, 'γ'], [/\bdelta\b/gi, 'δ'], [/\bpi\b/gi, 'π']
];
// ③ LaTeX 命令残留（未放进 \( \) 的裸命令）→ 符号
const LATEX_LEFTOVER = [
  [/\\triangle/g, '△'], [/\\angle/g, '∠'], [/\\perp\b/g, '⊥'], [/\\parallel/g, '∥'], [/\\cong/g, '≌'],
  [/\\sim\b/g, '∽'], [/\\square/g, '□'], [/\\circ\b/g, '°'], [/\\odot/g, '⊙'], [/\\times/g, '×'],
  [/\\div\b/g, '÷'], [/\\pm\b/g, '±'], [/\\cdot/g, '·'], [/\\alpha/g, 'α'], [/\\beta/g, 'β'],
  [/\\theta/g, 'θ'], [/\\gamma/g, 'γ'], [/\\delta/g, 'δ'], [/\\pi\b/g, 'π'], [/\\Omega/g, 'Ω'],
  [/\\mu\b/g, 'μ'], [/\\rho\b/g, 'ρ'], [/\\infty/g, '∞'], [/\\leq?\b/g, '≤'], [/\\geq?\b/g, '≥'], [/\\neq?/g, '≠'],
  [/\\because/g, '∵'], [/\\therefore/g, '∴'], [/\\degree/g, '°'], [/\\mathrm\{([A-Za-z])\}/g, '$1']
];
// 术语清洗：修残缺 token、换英文数学名词、清 LaTeX 残留、去孤立控制字符。返回 { text, hits }
function fixMathTerms(text) {
  if (!text) return { text: '', hits: 0 };
  let t = String(text).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
  let hits = 0;
  t = t.replace(BROKEN_RE, m => { hits++; return BROKEN_TOKENS[m] || m; });
  for (const [re, rep] of LATEX_LEFTOVER) t = t.replace(re, m => { hits++; return typeof rep === 'string' ? rep : rep; });
  for (const [re, rep] of EN_MATH_TERMS) t = t.replace(re, m => { hits++; return rep; });
  return { text: t, hits };
}
// 「如图」硬约束：题干出现图引用词时必须有图
const FIG_REF_RE = /(如图|下图|上图|图中|如图所示|见图|读图|识图|右图|左图)/;
// 支持的图形类型（与前端 renderFigure 一一对应）
const FIG_TYPES = ['triangle', 'quad', 'polygon', 'circle', 'coord', 'numberline', 'circuit', 'force', 'light', 'lever', 'stats', 'timeline', 'device'];
// 图形规格基本校验：类型在白名单且有实际内容
function validFigure(fig) {
  if (!fig || typeof fig !== 'object' || !FIG_TYPES.includes(fig.type)) return false;
  if (['triangle', 'quad', 'polygon'].includes(fig.type)) return fig.vertices && Object.keys(fig.vertices).length >= 3;
  if (fig.type === 'circle') return !!fig.center;
  if (fig.type === 'coord') return Array.isArray(fig.plots) && fig.plots.length > 0;
  if (fig.type === 'numberline') return Array.isArray(fig.points) && fig.points.length > 0;
  if (fig.type === 'circuit') return Array.isArray(fig.components) && fig.components.length > 0;
  if (fig.type === 'force') return Array.isArray(fig.forces) && fig.forces.length > 0;
  if (fig.type === 'light') return Array.isArray(fig.rays) && fig.rays.length > 0;
  if (fig.type === 'stats') return Array.isArray(fig.data) && fig.data.length > 0;
  if (fig.type === 'timeline') return Array.isArray(fig.events) && fig.events.length > 0;
  if (fig.type === 'device' || fig.type === 'lever') return Array.isArray(fig.elements) && fig.elements.length > 0;
  return false;
}
// ④b 图形几何质检（v3.3）：不拦截出题，只产出提示数组（写入 figWarn 随题下发，前端据此显示"图形可能有误"标识）。
//     检查项：坐标越界 / 标签过长 / 几何顶点过近 / 电路元件过近·悬空 / 导线断头 / 电路 label 估算重叠
function figGeoCheck(fig) {
  const errs = [];
  if (!fig || typeof fig !== 'object') return errs;
  const pts = [];   // 所有坐标点 [x,y]
  const texts = []; // 所有 label/text 字符串
  const COORD_KEYS = new Set(['vertices', 'center', 'vertex', 'from', 'to']);
  (function walk(o, key) {
    if (o == null) return;
    if (Array.isArray(o)) {
      if (o.length >= 2 && typeof o[0] === 'number' && typeof o[1] === 'number'
          && (COORD_KEYS.has(key) || key === 'wires' || key === 'points' || key === 'plots')) {
        // wires 是扁平四元组 [x1,y1,x2,y2]；points/plots 元素是 [x,y] 对，在递归中成对进入
        if (key === 'wires' && o.length === 4) { pts.push([o[0], o[1]], [o[2], o[3]]); return; }
        if (o.length === 2) { pts.push([o[0], o[1]]); return; }
      }
      o.forEach(v => walk(v, key));
      return;
    }
    if (typeof o === 'object') {
      if (typeof o.x === 'number' && typeof o.y === 'number') pts.push([o.x, o.y]);
      for (const k of Object.keys(o)) {
        if ((k === 'label' || k === 'text' || k === 'centerLabel' || k === 'bodyLabel') && typeof o[k] === 'string' && o[k]) texts.push(o[k]);
        // vertices 是 {字母:[x,y]} 映射，其值直接按坐标对采集（字母键名不应丢坐标语义）
        if (key === 'vertices' && Array.isArray(o[k]) && o[k].length >= 2 && typeof o[k][0] === 'number' && typeof o[k][1] === 'number') { pts.push([o[k][0], o[k][1]]); continue; }
        walk(o[k], k);
      }
    }
  })(fig, '');
  // 1) 坐标越界（允许少量余量，超出才报）
  for (const [x, y] of pts) {
    if (x < 10 || x > 290 || y < 5 || y > 230) { errs.push('坐标越界(' + Math.round(x) + ',' + Math.round(y) + ')'); break; }
  }
  // 2) 标签过长
  const long = texts.filter(t => t.length > 10);
  if (long.length) errs.push('标签过长:「' + long[0].slice(0, 6) + '…」等' + long.length + '处');
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // 3) 几何顶点过近
  if (['triangle', 'quad', 'polygon'].includes(fig.type) && fig.vertices) {
    const vs = Object.values(fig.vertices).filter(v => Array.isArray(v) && v.length >= 2);
    for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) {
      if (dist(vs[i], vs[j]) < 28) { errs.push('顶点过近(' + Math.round(dist(vs[i], vs[j])) + 'px)'); i = vs.length; break; }
    }
  }
  // 4) 电路专项检查
  if (fig.type === 'circuit' && Array.isArray(fig.components)) {
    const cs = fig.components.filter(c => typeof c.x === 'number' && typeof c.y === 'number');
    const ws = (Array.isArray(fig.wires) ? fig.wires : []).filter(w => Array.isArray(w) && w.length === 4);
    const wEnds = [];
    ws.forEach(w => wEnds.push([w[0], w[1]], [w[2], w[3]]));
    // 元件过近
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      if (Math.hypot(cs[i].x - cs[j].x, cs[i].y - cs[j].y) < 45) { errs.push('元件过近(' + (cs[i].kind || '') + '~' + (cs[j].kind || '') + ')'); i = cs.length; break; }
    }
    // 元件悬空：元件端子（中心 ±22 沿 dir）附近 26px 内没有任何 wire 端点
    const terminals = c => c.dir === 'v' ? [[c.x, c.y - 22], [c.x, c.y + 22]] : [[c.x - 22, c.y], [c.x + 22, c.y]];
    for (const c of cs) {
      const ts = terminals(c);
      const connected = ts.some(t => wEnds.some(e => dist(t, e) <= 26));
      if (!connected && wEnds.length) { errs.push('元件悬空:' + (c.kind || '?') + '(' + Math.round(c.x) + ',' + Math.round(c.y) + ')'); break; }
    }
    // 导线断头：wire 端点附近 26px 内既无元件端子也无其他 wire 端点
    const allTerms = cs.flatMap(terminals);
    for (const e of wEnds) {
      const nearTerm = allTerms.some(t => dist(t, e) <= 26);
      const nearOther = wEnds.some(o => o !== e && dist(o, e) <= 8);
      if (!nearTerm && !nearOther) { errs.push('导线断头(' + Math.round(e[0]) + ',' + Math.round(e[1]) + ')'); break; }
    }
    // 5) label 估算重叠（估算宽：CJK 11px / ASCII 6px，高 13；元件包围盒 ±20×±12）
    const estW = t => { let w = 0; for (const ch of String(t)) w += /[⺀-鿿豈-﫿＀-￯]/.test(ch) ? 11 : 6; return Math.max(w, 8); };
    const boxes = cs.map((c, i) => {
      const ly = c.dir === 'v' ? c.y + 15 : c.y + 26; // 与前端默认偏移一致的估算位
      const w = estW(c.label || ''), h = 13;
      return { i, x1: c.x - w / 2, y1: ly - h / 2, x2: c.x + w / 2, y2: ly + h / 2, has: !!c.label };
    });
    const compBox = cs.map(c => ({ x1: c.x - 20, y1: c.y - 12, x2: c.x + 20, y2: c.y + 12 }));
    const hit = (a, b) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
    let overlap = false;
    for (const b of boxes) {
      if (!b.has) continue;
      // label 压到别的元件，或与别的 label 相撞（压自身元件由渲染端避让，不算）
      if (compBox.some((cb, j) => j !== b.i && hit(b, cb))) { overlap = true; break; }
      if (boxes.some(o => o !== b && o.has && hit(b, o))) { overlap = true; break; }
    }
    if (overlap) errs.push('标签可能重叠(估算)');
  }
  return errs.slice(0, 5);
}
const CN_ONLY_SUBJECTS = ['语文', '历史', '道德与法治', '道法', '地理', '生物'];
// ④ 出题自检关卡 v5.0（分级放行）：返回 {hard:[], soft:[]}
//     hard = 题目本体残缺/不可作答 → 必须丢弃（配 repairCandidate 抢救机会）
//     soft = 图形辅助信息瑕疵 → 放行并写入 figWarn；高危矛盾自动弃图转文字版（绝不丢题）
//     目标：优先保证出满 count 道题，同时绝不让错误图形误导学生。
function validateVariantGraded(v, subject) {
  const hard = [], soft = [];
  const c = (v.content || '').trim();
  // ① 最小长度：题干低于 15 字视为残缺
  if (!c || c.length < 15) hard.push('题干过短/残缺');
  // ② 残缺 token（LaTeX 转义事故特征串）
  const bad = c.match(BROKEN_RE);
  if (bad) hard.push('残缺token:' + bad.join(','));
  // ③ 题号碎片：形如 "2.XXX" "（3）XXX" 去掉编号后无实质内容
  const mNum = c.match(/^\s*[（(]?\d{1,2}[.、．)）]\s*/);
  if (mNum && c.slice(mNum[0].length).trim().length < 10) hard.push('疑似题号碎片(只有编号没有题目)');
  // ④ 截断检测：以 ... / … 结尾，或括号明显不配对
  if (/\.\.\.\s*$|…\s*$/.test(c)) hard.push('题干疑似被截断(省略号结尾)');
  const open = (c.match(/[（(【]/g) || []).length, close = (c.match(/[）)】]/g) || []).length;
  if (open !== close) hard.push('括号不配对(疑似截断)');
  // ⑤ 可作答性：不得含"略/见原文/同上"类残缺指代
  if (/材料略|内容略|（略）|\(略\)|见原文|见上图原文|同上题|同上一题/.test(c)) hard.push('含"略/见原文/同上"，不可独立作答');
  // ⑥ 语言一致性：中文学科题干不得混入孤立英文片段（3 个及以上连续英文单词）
  if (CN_ONLY_SUBJECTS.includes(subject) && /[A-Za-z]{2,}(?:\s+[A-Za-z]{2,}){2,}/.test(c)) hard.push('中文学科题干混入英文片段');
  // ⑦ 学科一致性：英语学科题干必须含英文内容（词汇默写/翻译类指令性题干除外，如"根据中文提示写出英文…"）
  if (subject === '英语' && !/[A-Za-z]{3,}/.test(c) && !/英文|英语|翻译|写出|默写|单词|短语/.test(c)) hard.push('英语学科题干不含英文');
  // ⑧ 选择题选项齐全：答案为 A-D 时题干必须含四个选项标记
  if (/^[A-D]$/.test(v.answerKey || '')) {
    const hasAll = ['A', 'B', 'C', 'D'].every(L => new RegExp('[\\s（(．.。,，]?' + L + '[.、．)）\\s]').test(c) || c.includes(L + '.') || c.includes(L + '．'));
    if (!hasAll) hard.push('选择题选项不齐全');
  }
  // ⑧b 选择题选项内容硬校验：四个选项标记齐全、顺序 A→B→C→D、每项内容非空且非占位符
  if (!hard.length && /^[A-D]$/.test(v.answerKey || '')) {
    const marks = [];
    for (const L of ['A', 'B', 'C', 'D']) {
      const re = new RegExp('(?:^|[\\s（(．。,)）>，,])' + L + '[.、．)）][ \\t]*', 'g');
      const mm = re.exec(c);
      if (!mm) { hard.push('选择题缺少选项 ' + L + '（或选项无内容）'); continue; }
      marks.push({ L, start: mm.index, bodyAt: mm.index + mm[0].length });
    }
    if (!hard.length) {
      // 选项标记在题干中的位置必须严格递增（A→B→C→D），否则视为顺序混乱/误匹配
      let inOrder = true;
      for (let i = 1; i < marks.length; i++) if (marks[i].start <= marks[i - 1].start) inOrder = false;
      if (marks.length !== 4 || !inOrder) hard.push('选择题选项顺序/数量异常:' + marks.map(m => m.L).join(''));
      let totalOpt = 0;
      for (let i = 0; i < marks.length; i++) {
        const end = i + 1 < marks.length ? marks[i + 1].start : c.length;
        const seg = c.slice(marks[i].bodyAt, end).replace(/\s+/g, ' ').trim();
        if (seg.length < 1) { hard.push('选择题选项 ' + marks[i].L + ' 内容为空'); continue; }
        if (/^(\.\.\.|…|\{\s*\}|（\s*）|\(\s*\))$/.test(seg)) hard.push('选择题选项 ' + marks[i].L + ' 为占位符');
        totalOpt += seg.replace(/\s+/g, '').length;
      }
      if (marks.length === 4 && totalOpt < 8) hard.push('选择题选项内容过短(疑似只有字母)');
    }
  }
  // ⑨ 图一致性：题干出现图引用词时必须有有效图形；图中顶点字母必须出现在题干中
  //    v5.0：有"如图"但图形缺失/非法时，若有干净 textAlt 则自动弃图转文字版（soft，不丢题）；否则交 repair 补
  const hasRef = FIG_REF_RE.test(c);
  const ta = String(v.textAlt || '').trim();
  const taClean = ta && ta.length >= 15 && !FIG_REF_RE.test(ta);
  if (hasRef && !validFigure(v.figure)) {
    if (taClean) { v.figure = null; soft.push('原配图缺失，已自动转为文字自描述版（题干仍可独立作答）'); }
    else hard.push('有"如图"但无有效图形且无可用文字版');
  }
  if (validFigure(v.figure) && figLabels(v.figure).length) {
    const missing = figLabels(v.figure).filter(l => !c.includes(l));
    if (missing.length) soft.push('图字母与题干不一致:' + missing.join(','));
  }
  // ⑩ v5.0 几何标注一致性：**高危项自动弃图转文字版**（图会直接误导学生做题，比没图更糟），
  //    其余标为 soft 警告放行。只有题干与解析皆空才归 hard。
  if (validFigure(v.figure) && ['triangle', 'quad', 'polygon'].includes(v.figure.type)) {
    const geoText = (c + ' ' + (v.textAlt || '')).replace(/＝/g, '=').replace(/（/g, '(').replace(/）/g, ')');
    const killFig = [];   // 收集高危矛盾 → 统一弃图
    const claimed90 = [];
    let mm;
    const re3 = /∠\s*[A-Z]\s*([A-Z])\s*[A-Z]\s*=\s*90\s*(?:°|度)/g;
    while ((mm = re3.exec(geoText))) claimed90.push(mm[1]);
    const re1 = /∠\s*([A-Z])\s*=\s*90\s*(?:°|度)/g;
    while ((mm = re1.exec(geoText))) claimed90.push(mm[1]);
    if (claimed90.length) {
      const ra = (Array.isArray(v.figure.right_angle) ? v.figure.right_angle : []).map(x => String(x).trim().toUpperCase());
      const av = v.figure.angle_values || {};
      const marked = x => ra.includes(x) || Number(av[x]) === 90;
      const miss = [...new Set(claimed90)].filter(x => !marked(x));
      if (miss.length) killFig.push('直角符号未标在题干指明的顶点:' + miss.join(','));
    }
    // angle_values 与题干角度数值矛盾（例：题干 ∠A=40°，图上 A 处却标 50°）
    const av2 = v.figure.angle_values || {};
    const reVal = /∠\s*([A-Z])(?:\s*([A-Z])\s*([A-Z]))?\s*=\s*(\d{1,3})\s*(?:°|度)/g;
    while ((mm = reVal.exec(geoText))) {
      const vert = mm[2] ? mm[2] : mm[1], val = +mm[4];
      if (vert && av2[vert] !== undefined && Number(av2[vert]) !== val) { killFig.push('图中角度数值与题干矛盾:∠' + vert + ' 题干' + val + '°/图' + av2[vert] + '°'); break; }
    }
    // 编号角数值矛盾（题干 ∠3=25° 但图上标 40°）——同样高危
    const anRe0 = /∠\s*(\d)\s*(?:=\s*(\d{1,3})\s*(?:°|度))?/g;
    const anClaims0 = {};
    while ((mm = anRe0.exec(geoText))) { const n = +mm[1]; if (mm[2]) anClaims0[n] = +mm[2]; else if (!(n in anClaims0)) anClaims0[n] = null; }
    (Array.isArray(v.figure.angle_nums) ? v.figure.angle_nums : []).forEach(e => {
      const n = +e.num;
      if (anClaims0[n] != null && e.value != null && +e.value !== anClaims0[n]) killFig.push('编号角数值与题干矛盾:∠' + n + ' 题干' + anClaims0[n] + '°/图' + e.value + '°');
    });
    if (killFig.length) {
      // 有干净的文字版就直接转文字版；没有则弃图但保留题干文字（题干本身通常仍可作答）
      v.figure = null;
      soft.push(killFig.slice(0, 2).join('；') + (taClean ? '' : '（已去掉可能误导的配图，请以题干文字为准）'));
    } else {
      // 等边完备性：题干写明的等边（AB=AC）必须进 equal_marks，或图中边长差 <3% —— soft（图上可目测）
      const eqRe = /\b([A-Z]{2})\s*=\s*([A-Z]{2})\b/g;
      const eqClaims = [];
      while ((mm = eqRe.exec(geoText))) { if (mm[1] !== mm[2]) eqClaims.push([mm[1], mm[2]]); }
      if (eqClaims.length) {
        const em = Array.isArray(v.figure.equal_marks) ? v.figure.equal_marks : [];
        const markedPairs = new Set();
        em.forEach(e => (Array.isArray(e.sides) ? e.sides : []).forEach(s => { if (Array.isArray(s) && s.length === 2) markedPairs.add((String(s[0]) + String(s[1])).split('').sort().join('')); }));
        const vts = v.figure.vertices || {};
        const sideLen = s => { const a = vts[s[0]], b = vts[s[1]]; return (Array.isArray(a) && Array.isArray(b)) ? Math.hypot(a[0] - b[0], a[1] - b[1]) : NaN; };
        const eqMiss = [];
        for (const [s1, s2] of eqClaims) {
          if (!(vts[s1[0]] && vts[s1[1]] && vts[s2[0]] && vts[s2[1]])) continue;
          if (markedPairs.has(s1.split('').sort().join('')) && markedPairs.has(s2.split('').sort().join(''))) continue;
          const l1 = sideLen(s1), l2 = sideLen(s2);
          if (!isNaN(l1) && !isNaN(l2) && Math.abs(l1 - l2) / Math.max(l1, l2, 1) < 0.03) continue;
          eqMiss.push(s1 + '=' + s2);
        }
        if (eqMiss.length) soft.push('等边未在图中标注:' + eqMiss.slice(0, 3).join(','));
      }
      // 编号角完备性：题干出现的编号角必须在 figure.angle_nums 中标注 —— soft
      const anClaims = anClaims0;
      const claimedNums = Object.keys(anClaims).map(Number);
      if (claimedNums.length) {
        const an = Array.isArray(v.figure.angle_nums) ? v.figure.angle_nums : [];
        const anMiss = claimedNums.filter(n => !an.some(e => +e.num === n));
        if (anMiss.length) soft.push('编号角未在图中标注:' + anMiss.map(n => '∠' + n).join(','));
      }
    }
  }
  return { hard, soft };
}
// 兼容 wrapper：保留原validateVariant 签名与返回形态（hard.concat(soft)），
// 现有 tools/test_validate_variants.js 等测试与既有调用零改动继续可用。
function validateVariant(v, subject) {
  const g = validateVariantGraded(v, subject);
  return g.hard.concat(g.soft);
}
function figLabels(fig) {
  if (!fig) return [];
  if (fig.vertices) return Object.keys(fig.vertices).filter(k => /^[A-Z]$/.test(k));
  if (fig.type === 'circle' && fig.points) return fig.points.map(p => p.label).filter(x => /^[A-Z]$/.test(x || ''));
  return [];
}
// ⑤ 分学科出题模板（题型/图形类型/符号规范/考纲注意）
const SUBJ_GEN = {
  '数学': {
    extra: '简单数学符号一律用 Unicode（△ ∠ ⊥ ∥ ≌ ∽ √ ° ⊙ ² ³），不要用 LaTeX 命令；只有分式、根号套嵌等复杂公式才用 \\( \\) 包 LaTeX。严禁用英文单词表示数学名词（triangle/square/angle 等一律写中文或符号）。',
    figs: 'triangle(三角形)/quad(四边形)/circle(圆)/coord(函数坐标系)/numberline(数轴)/stats(统计图)'
  },
  '物理': {
    extra: '使用标准物理量与单位符号（Ω μ ℃ ρ m/s² N J W Pa V A），单位不得遗漏、换算不得出错；矢量必须标明方向；不得用英文单词表示物理量名称。',
    figs: 'circuit(电路图)/force(受力分析图)/light(光路图)/lever(杠杆滑轮斜面示意)/coord(s-t、v-t、U-I 图像)'
  },
  '化学': {
    extra: '化学式下标用 Unicode 下标（H₂O CO₂）或 H2O 线性写法，气体/沉淀箭头 ↑↓、可逆符号 ⇌ 规范使用；方程式必须配平并标注反应条件。',
    figs: 'device(实验装置图)/stats(溶解度曲线)/coord(反应图像)'
  },
  '生物': {
    extra: '结构名称标注必须准确，与题干一一对应，不得出现常识性错误。',
    figs: 'device(细胞/器官结构图，用引线标注)/stats(数据图表)'
  },
  '语文': {
    extra: '如需要文本材料，直接在题目内给出完整小段材料原文（不得写"材料略"），并写明字数/答题要求。',
    figs: 'device(漫画/徽标示意图)'
  },
  '英语': {
    extra: '完形/阅读题直接在题目内给出完整短文原文与选项，不得省略。',
    figs: 'stats(图表题)/device(海报/地图示意)'
  },
  '道德与法治': { extra: '材料引述要完整、口径稳妥，价值导向正确。', figs: 'device(漫画/情境插图)/stats(图表)' },
  '历史': { extra: '史实、年代、人物表述必须准确；材料题给出完整材料原文。', figs: 'timeline(时间轴)/device(历史地图/文物示意)' },
  '地理': { extra: '图例、方向、比例尺标注清晰；地名与题干一致。', figs: 'device(等高线/区域地图/气候统计图)/stats(气候统计图)' }
};
// 图形 JSON 输出格式说明（注入出题 prompt）
const FIG_SPEC_DOC = `若题目必须配图（题干出现"如图"），同时输出 "figure" 字段（JSON 对象，坐标用 0-300 宽、0-240 高的画布坐标，y 向下），支持的 type：
- triangle/polygon: {"type":"triangle","vertices":{"A":[x,y],"B":[x,y],"C":[x,y]},"segments":[["A","B"],["B","C"],["C","A"]],"equal_marks":[{"sides":[["A","B"],["A","C"]],"count":1}],"right_angle":["B"],"angle_values":{"A":40},"points_on":[{"name":"D","on":["B","C"],"pos":"mid"}],"aux_segments":[["A","D"]]}
- 【直角与角度标注铁律】right_angle 数组里的顶点必须恰好是题干中写明 90° 的角的顶点——三字母角 ∠ACB=90° 的顶点是中间字母 C，right_angle 必须写 ["C"]，绝不允许标到其他顶点；angle_values 里的顶点字母与度数必须与题干文字完全一致，禁止在图中标出题干没有或与题干矛盾的数值。
- quad: 同 triangle，vertices 四个顶点
- circle: {"type":"circle","center":[150,120],"r":70,"points":[{"label":"A","deg":30}],"centerLabel":"O","segments":[["O","A"]]}
- coord: {"type":"coord","xLabel":"x","yLabel":"y","plots":[{"kind":"line","points":[[x1,y1],[x2,y2]],"label":"l"}或{"kind":"parabola","vertex":[h,k],"a":1,"label":"y=...","xRange":[a,b]}或{"kind":"points","points":[[x,y],...]}]}
- numberline: {"type":"numberline","min":-3,"max":5,"points":[{"v":2,"label":"A"}]}
- circuit: {"type":"circuit","wires":[[x1,y1,x2,y2],...],"components":[{"kind":"battery|switch|resistor|bulb|ammeter|voltmeter","x":0,"y":0,"dir":"h|v","label":"R₁=10Ω","cells":2}],"notes":[{"x":0,"y":0,"text":"2节干电池"}]}（cells 仅 battery 可选，表示多节电池串联；notes 为外置文字标注）
- force: {"type":"force","body":{"x":150,"y":120},"forces":[{"deg":0,"label":"F=5N","len":70}],"bodyLabel":"小车"}
- light: {"type":"light","elements":[{"kind":"mirror|lens|normal","x":0,"y":0,"dir":"v|h","label":""}],"rays":[{"points":[[x,y],...],"arrow":true,"label":"入射光线"}]}
- lever: {"type":"lever","elements":[{"kind":"beam|fulcrum|weight|pulley|incline","x":0,"y":0,"w":0,"h":0,"label":""}],"notes":[{"x":0,"y":0,"text":"F"}]}
- stats: {"type":"stats","chart":"bar|line|pie","data":[{"label":"一月","v":12}],"title":"","unit":""}
- timeline: {"type":"timeline","events":[{"x":40,"label":"1840","note":"鸦片战争"}]}
- device: {"type":"device","elements":[{"kind":"box|ellipse|flask|tube","x":0,"y":0,"w":60,"h":40,"label":"试管"}],"leaders":[{"from":[x,y],"to":[x,y],"label":"细胞核"}]}
- 【标签长度铁律】任何 label 不得超过 8 个字符。电路元件 label 只写参数值（如 "R₁=10Ω"、"3V"、"L"），禁止写 "电源(2节干电池)" 这类长描述；需要说明的文字一律放进 notes: [{"x":..,"y":..,"text":".."}] 外置标注（text 也不宜超过 12 字）。
- 【坐标安全区】所有顶点/元件/文字坐标必须落在 x∈[25,275]、y∈[20,215] 内，给标签外移留出余量；电路元件中心两两间距不得小于 55，几何图形顶点两两间距不得小于 30。
- 【电路连接铁律】每根 wire 的端点必须落在某个元件端子或另一根 wire 端点附近（±15 以内）；每个元件必须接入电路（其 x,y 附近 ±20 内必须有 wire 端点），禁止元件悬空、禁止导线断头；多节电池用 "cells":2 表示，不要写进 label。
- 【几何条件完备铁律】题干中每一个显式条件都必须在图中体现：写明 90° 的角必须进 right_angle；写明度数的角必须进 angle_values；写明的等边（如 AB=AC）必须进 equal_marks；编号角（∠1、∠3 等）必须进 angle_nums: [{"at":"顶点字母","num":3,"value":25}]（value 为度数，未知则省略 value）。任何一条条件画不出来，就禁止输出 figure、题干禁止出现"如图"，改用 textAlt 文字自描述版——宁可不配图，绝不出错图。
若无法输出符合上述格式的图形，禁止在题干写"如图"，必须把图形承载的全部条件用文字完整写出（自描述版）。`;

// ---------- 作文评分标准（三档可切换；维度满分按百分制口径，前端同步一份镜像用于本地折算与等级映射） ----------
const ESSAY_STDS = {
  sz: { // 中考·深圳卷：作文 45 分 + 书写 3 分
    name: '中考·深圳卷（45+3分制）', base: 600, localFull: 45, writeFull: 3,
    dims: [['内容立意', 40], ['语言表达', 30], ['思路结构', 18], ['文面书写', 12]],
    typoRule: '错别字每 3 个扣 1 分（重复不计，上限 3 分）',
    bands: [[90, '一类文(41-45分)'], [80, '二类文(36-40分)'], [70, '三类文(32-35分)'], [30, '四类文(14-31分)'], [0, '五类文(≤13分)']]
  },
  ty: { // 中考·通用 50 分制
    name: '中考·通用（50分制）', base: 600, localFull: 50, writeFull: 0,
    dims: [['内容', 40], ['语言', 32], ['结构', 20], ['文面', 8]],
    typoRule: '错别字每 3 个扣 1 分（重复不计，上限 3 分）',
    bands: [[88, '一类文(50-44分)'], [70, '二类文(43-35分)'], [52, '三类文(34-26分)'], [32, '四类文(25-16分)'], [0, '五类文(15-0分)']]
  },
  gk: { // 高考 60 分制：基础等级 内容20+表达20，发展等级 特征20
    name: '高考（60分制）', base: 800, localFull: 60, writeFull: 0,
    dims: [['内容', 34], ['表达', 33], ['发展特征', 33]],
    typoRule: '错别字每 1 个扣 1 分（重复不计）',
    bands: [[90, '一类文(60-54分)'], [75, '二类文(53-45分)'], [55, '三类文(44-33分)'], [35, '四类文(32-21分)'], [0, '五类文(≤20分)']]
  }
};

// ---------- 掌握度 / 间隔复习 ----------
function nextReviewDate(mastery) {
  const days = mastery < 30 ? 1 : mastery < 60 ? 2 : mastery < 80 ? 4 : mastery < 90 ? 7 : 15;
  return new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
}
function applyReview(q, result) {
  q.history = q.history || [];
  q.history.push({ date: today(), result });
  if (result === 'right') {
    q.mastery = Math.min(100, (q.mastery || 20) + (q.difficulty <= 2 ? 20 : 15));
  } else {
    q.wrongCount = (q.wrongCount || 1) + 1;
    q.mastery = Math.max(0, (q.mastery || 20) - 20);
  }
  let mastered = false;
  if (q.mastery >= 90 && q.status !== 'mastered') {
    q.status = 'mastered';
    mastered = true;
    db.pointsLog.push({ userId: q.userId, date: today(), delta: 5, reason: '消灭错题「' + (q.content || '').slice(0, 12) + '…」+5 积分（=5 元）' });
  }
  if (q.mastery < 90 && q.status === 'mastered') q.status = 'active';
  q.nextReview = nextReviewDate(q.mastery);
  return mastered;
}
function checkin(userId) {
  const d = today();
  if (!db.checkins.some(c => c.userId === userId && c.date === d)) {
    db.checkins.push({ userId, date: d });
  }
}

// ---------- HTTP 工具 ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon' };
function send(res, code, data, type) {
  try {
    const body = typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data);
    res.writeHead(code, { 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch (e) { console.error('[send]', e && e.message); }
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > 25 * 1024 * 1024) { reject(new Error('body too large')); req.destroy(); return; } chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { resolve({}); } });
    req.on('error', reject);
  });
}
function auth(req) {
  const t = req.headers['x-token'];
  const uid_ = t && sessions.get(t);
  return uid_ ? db.users.find(u => u.id === uid_) : null;
}

// 语音转写（录音 WAV → 文字）：与 OCR 同一通道，seed 系列关思考提速；替代浏览器 SpeechRecognition（Chrome 语音识别走 Google 服务，国内不可用）
const ASR_PROMPT = '你是一名中文听写员。请把这段中文语音逐字转录为文字，只输出转录文本本身。朗读内容可能包含初中题目，数学/物理/化学公式用线性文本表示（如 x^2、1/2、√2、H2O）。不要输出任何解释、客套话或 markdown 标记。若完全听不清或没有语音内容，只输出 [UNREADABLE]。';
async function callVlmAsr(b64) {
  const cfg = vlmConfig();
  if (!cfg.apiKey) { const e = new Error('NO_KEY'); e.code = 'NO_KEY'; throw e; }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  try {
    const baseBody = {
      model: cfg.model, max_tokens: 1500, temperature: 0.1,
      messages: [{ role: 'user', content: [
        { type: 'text', text: ASR_PROMPT },
        { type: 'input_audio', input_audio: { data: b64, format: 'wav' } }
      ] }]
    };
    const wantFast = cfg.thinking === 'disabled' ? true : cfg.thinking === 'enabled' ? false : /doubao-seed|^ep-/i.test(cfg.model); // ep- 接入点 ID 不自带模型名，方舟接入点默认同样关思考提速
    const post = body => fetch(cfg.baseUrl + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey },
      signal: ctrl.signal,
      body: JSON.stringify(body)
    });
    let resp = await post(wantFast ? Object.assign({ thinking: { type: 'disabled' } }, baseBody) : baseBody);
    if (!resp.ok && wantFast && resp.status === 400) resp = await post(baseBody);
    if (!resp.ok) {
      const t = await resp.text().catch(() => '');
      throw arkError(resp.status, t);
    }
    const j = await resp.json();
    return String((((j.choices || [])[0] || {}).message || {}).content || '').trim();
  } catch (e) {
    if (e && (e.kind || e.code === 'NO_KEY')) throw e;   // 已分类的错误 / NO_KEY 原样抛出
    throw arkNetworkError(e);                            // fetch 失败、超时（AbortError）归一
  } finally { clearTimeout(timer); }
}

// ---------- 「刷新」栏目（v2.0 精简版）----------
// 与错题模块完全解耦：只读 refresh_*.json 配置 + 抓取信源，写 db.refreshCard/refreshArchive。
// AI 改写复用现有 VLM 通道（callVlmEssay）；通道不可用（429/无 Key）时自动降级为素材卡，绝不报错阻断。
const refresh = createRefresh({
  getDb: () => db,
  save,
  callAI: (prompt, images, maxTok, timeoutMs) => callVlmEssay(prompt, images, maxTok, timeoutMs)
});

const routes = {
  'POST /api/login': async (req, res, b) => {
    const u = db.users.find(x => x.username === b.username && x.password === b.password);
    if (!u) return send(res, 401, { error: '账号或密码不正确' });
    const token = uid();
    sessions.set(token, u.id); persistSessions();
    // v5.0 刷新钩子：09:00 后首次登录时，若当日尚未刷新则立即触发（补偿机制）。
    //   幂等在 refresh.ensureCycle 内：任一账号触发成功后，其余账号当天不再触发（内容是全局的）。
    try { const r = refresh.ensureDaily({}); if (r.promise) r.promise.catch(() => {}); } catch (e) {}
    send(res, 200, { token, user: { id: u.id, username: u.username, name: u.name, role: u.role, grade: u.grade, school: u.school } });
  },
  'POST /api/logout': async (req, res) => {
    sessions.delete(req.headers['x-token']); persistSessions();
    send(res, 200, { ok: true });
  },
  // 修改密码：仅管理员（思迩）可改自己的密码；两个孩子的密码固定不可改（2026.09.08 用户规则）
  'POST /api/passwd': async (req, res, b, q, user) => {
    if (user.role !== 'admin') return send(res, 403, { error: '仅家长账号可修改密码，孩子账号密码固定不变' });
    const oldP = String(b.oldPassword || ''), newP = String(b.newPassword || '');
    if (user.password !== oldP) return send(res, 400, { error: '当前密码不正确' });
    if (newP.length < 6) return send(res, 400, { error: '新密码至少 6 位' });
    if (newP === oldP) return send(res, 400, { error: '新密码不能与当前密码相同' });
    user.password = newP; save();
    send(res, 200, { ok: true });
  },
  // VLM 状态（不泄露密钥）
  'GET /api/vlm-status': async (req, res) => {
    const c = vlmConfig();
    send(res, 200, { configured: !!c.apiKey, model: c.model, baseUrl: c.baseUrl, keyPreview: c.apiKey ? c.apiKey.slice(0, 6) + '…' + c.apiKey.slice(-3) : '' });
  },
  // VLM 在线配置（仅家长），保存即生效
  'POST /api/vlm-config': async (req, res, b, q, user) => {
    if (user.role !== 'admin') return send(res, 403, { error: '仅家长账号可配置' });
    db.vlm = db.vlm || {};
    if (b.apiKey !== undefined) db.vlm.apiKey = String(b.apiKey).trim();
    if (b.baseUrl) db.vlm.baseUrl = String(b.baseUrl).trim();
    if (b.model) db.vlm.model = String(b.model).trim();
    save();
    const c = vlmConfig();
    send(res, 200, { ok: true, configured: !!c.apiKey, model: c.model, baseUrl: c.baseUrl });
  },
  // AI 识别题目图片
  'POST /api/asr': async (req, res, b) => {
    let audio = String(b.audio || '');
    const comma = audio.indexOf(',');
    if (audio.startsWith('data:')) audio = audio.slice(comma + 1); // 兼容 data:audio/wav;base64, 前缀
    if (!audio || audio.length < 200) return send(res, 400, { error: '录音太短或为空' });
    if (audio.length > 15 * 1024 * 1024) return send(res, 413, { error: '录音过长，请控制在 3 分钟以内' });
    try {
      const text = await callVlmAsr(audio);
      if (!text || text.includes('[UNREADABLE]')) return send(res, 200, { ok: false, unreadable: true });
      send(res, 200, { ok: true, text });
    } catch (e) {
      if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
      send(res, 200, { ok: false, error: String(e.message || e).slice(0, 300) });
    }
  },
  'POST /api/ocr': async (req, res, b) => {
    const image = String(b.image || '');
    if (!image.startsWith('data:image')) return send(res, 400, { error: '图片格式不正确' });
    if (image.length > 8 * 1024 * 1024) return send(res, 413, { error: '图片过大，请压缩后重试' });
    try {
      const text = await callVlmOcr(image);
      if (!text || text.includes('[UNREADABLE]')) return send(res, 200, { ok: false, unreadable: true });
      send(res, 200, { ok: true, text });
    } catch (e) {
      if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
      send(res, 200, { ok: false, error: String(e.message || e).slice(0, 300) });
    }
  },
  // L4：WorkBuddy AI 生成题目详细解析（v3 N4：学科结构化答案模板 + 反向验证 + 置信度标注 + 非空/栏目硬校验 + 保存回读）
  'POST /api/explain': async (req, res, b, q, user) => {
    const item = db.questions.find(x => x.id === String(b.id || '') && (x.userId === user.id || user.role === 'admin'));
    if (!item) return send(res, 404, { error: '题目不存在' });
    // 人工确认锁定的答案不允许 AI 覆盖（编辑弹窗可解锁）
    if (item.answerLocked && !b.force) return send(res, 200, { ok: false, locked: true, error: '该题答案已被人工确认锁定，如需 AI 重新生成请先在「编辑」中解除锁定' });
    const subj = item.subject;
    const isSci = ['数学', '物理', '化学', '生物'].includes(subj);
    // ① 分学科结构化答案模板（硬约束：禁止只给结论）
    const TEMPLATES = {
      '数学': '【解题步骤】分步书写，含关键变形与每一步依据；\n【最终答案】化简到最简形式；\n【所用定理/公式】列出本题用到的定理公式名称；\n【易错提醒】本题最容易错的 1-2 个点；\n【替代解法】给出至少 1 种与主解法思路真正不同的解法（如几何题的全等判定法/面积法/坐标法，代数题的配方法/公式法/因式分解法），注明适用条件、步骤数与优劣对比（哪种更通用、哪种更快、哪种易错）；若本题只有一种合理解法，明确写"本题仅此一种常规解法"并说明原因，禁止用同一思路换皮凑数。',
      '物理': '【已知】列出全部已知量（带单位）；\n【求】明确待求量；\n【解】写出所用公式、变形与代入过程（数字带单位）；\n【答】最终数值 + 单位；\n【易错点】方向、单位换算、矢量符号等注意事项。',
      '化学': '【化学方程式】配平并标注反应条件与状态符号；\n【计算步骤】按计量关系列式计算；\n【最终答案】数值 + 单位；\n【易错点】。',
      '语文': '【参考答案】分点作答（①②③…），每点是完整表述而不是结论词；\n【采分点】每点对应分值（如 ①xxx（2分））；\n【原文依据】引用原文关键句并定位到段落；\n【答题思路】本题型的答题公式（如"手法 + 内容 + 情感"三步）；\n【常见失分点】学生最容易丢分的地方。\n硬性要求：参考答案绝不允许只写"思乡之情"这类四个字结论词，必须展开为可逐点对照的完整答案。',
      '英语': '【正确答案】；\n【逐项分析】每个选项为什么对/为什么错；\n【关键生词/语法点】本题必须掌握的词汇与语法。'
    };
    const tpl = TEMPLATES[subj] || '【参考答案】分点作答；\n【答题角度】本类题的思考角度；\n【常见失分点】。';
    const qInfo = '题目（' + item.qtype + '，难度' + item.difficulty + '/5，知识点：' + item.knowledgePoint + '）：' + (item.content || '（见图形描述）') + (item.figureDesc ? '\n题目图形描述：' + item.figureDesc : '');
    const fmt = '只输出合法 JSON（不要 markdown 代码围栏、不要任何解释）：{"answer":"按上面模板分栏的完整答案文本（每栏以【栏目名】开头，栏与栏之间用 \\n 分隔）","confidence":"high/mid/low（你对答案唯一确定性的把握）","open":true/false（是否为开放性主观题，如语文阅读、材料分析）}\n公式用线性文本（x^2、1/2、H2O）或 \\( \\) LaTeX。总长度 600 字以内。';
    const buildPrompt = issue => '你是一位优秀的初中' + subj + '老师。请为下面这道题写出标准答案与解析，供初中生自学对照。\n' + qInfo + '\n'
      + '【输出模板——必须逐栏齐全】\n' + tpl + '\n'
      + (issue ? '【重要】上一版答案未通过校验（' + issue + '），请针对性修正后重新完整作答。\n' : '') + fmt;
    // ② 反向验证 prompt（数理化）：代入验算 / 量纲检查 / 配平校验
    const buildVerify = ans => {
      const how = subj === '数学' ? '把最终答案代回原题验算（方程是否成立、不等式是否成立、解是否在定义域/取值范围内）'
        : subj === '物理' ? '量纲检查（单位是否自洽）+ 数量级合理性判断（如速度不可能超光速、密度不可能为负）'
        : subj === '化学' ? '方程式配平校验（原子守恒 + 电荷守恒）+ 计算结果复核'
        : '答案与题干条件的一致性复核';
      return '你是一位严谨的初中' + subj + '老师。请验证以下答案的正确性。\n' + qInfo + '\n待验证答案：\n' + ans + '\n验证方式：' + how + '。\n只输出合法 JSON：{"pass":true或false,"issue":"不通过的具体原因（通过则为空字符串）"}';
    };
    try {
      let answer = '', meta = null, lastIssue = '';
      for (let attempt = 1; attempt <= 3; attempt++) {
        const j = parseAiJson(await callVlmText(buildPrompt(lastIssue), 1500)); // v3 提速：限制输出长度，结构化模板 1500 token 足够
        if (!j || typeof j.answer !== 'string') { lastIssue = '返回格式异常'; continue; }
        const ans = j.answer.trim();
        // ③ 硬校验：非空 + 最小长度 + 语文必须含采分点栏目（杜绝"思乡之情"式四字答案）
        if (ans.length < 60) { lastIssue = '答案过短（不足 60 字），必须按模板逐栏展开'; continue; }
        if (subj === '语文' && !/【采分点】/.test(ans)) { lastIssue = '缺少【采分点】栏目'; continue; }
        if (isSci && !/【/.test(ans)) { lastIssue = '未按模板分栏'; continue; }
        answer = ans;
        meta = { confidence: ({ high: '高', mid: '中', low: '低' })[j.confidence] || '中', open: !!j.open, verified: false, at: new Date().toISOString() };
        break;
      }
      if (!answer) return send(res, 200, { ok: false, error: 'AI 三次生成均未通过校验（' + (lastIssue || '未知原因').slice(0, 80) + '），请稍后重试或手动编辑答案' });
      // ④ 保存（留痕旧版本）+ 回读校验 + 立即返回（达标 ≤10s）
      if (item.answer) {
        item.answerHistory = (item.answerHistory || []).concat([{ answer: item.answer.slice(0, 3000), by: 'AI 旧版', at: item.answerMeta && item.answerMeta.at || '' }]).slice(-5);
      }
      item.answer = answer;
      item.answerMeta = meta;
      item.answerLocked = false;
      delete item.answerFlag;
      save(true);
      if (item.answer !== answer || !item.answerMeta) return send(res, 200, { ok: false, error: '保存校验未通过，请重试' });
      send(res, 200, { ok: true, answer, meta, verifying: isSci });
      // ⑤ 反向验证（数理化，后台异步：代入验算/量纲检查/配平校验）
      //    通过 → 标记"已过验算"；不通过 → 后台自动重生成 1 次修正，仍不通过 → 进入家长复核队列
      if (isSci) {
        (async () => {
          try {
            const v = parseAiJson(await callVlmText(buildVerify(answer), 500));
            if (v && v.pass === true) {
              if (item.answer === answer && !item.answerLocked) { item.answerMeta.verified = true; save(); }
              return;
            }
            const issue = String((v && v.issue) || '验算未通过').slice(0, 120);
            console.log('[explain] 反向验证未过，后台重生成:', issue);
            const j2 = parseAiJson(await callVlmText(buildPrompt('验算发现问题：' + issue), 1800));
            if (j2 && typeof j2.answer === 'string' && j2.answer.trim().length >= 60) {
              const ans2 = j2.answer.trim();
              const v2 = parseAiJson(await callVlmText(buildVerify(ans2), 500));
              if (v2 && v2.pass === true && item.answer === answer && !item.answerLocked) {
                item.answerHistory = (item.answerHistory || []).concat([{ answer: answer.slice(0, 3000), by: 'AI 验算未过自动修正前版本', at: meta.at }]).slice(-5);
                item.answer = ans2;
                item.answerMeta = { confidence: ({ high: '高', mid: '中', low: '低' })[j2.confidence] || '中', open: !!j2.open, verified: true, at: new Date().toISOString(), autoFixed: true };
                save(true);
                return;
              }
            }
            // 重生成仍不过 → 标记进入家长复核队列
            if (item.answer === answer && !item.answerLocked) {
              item.answerMeta.verified = false;
              item.answerFlag = { by: '系统验算', at: new Date().toISOString(), note: '自动验算存疑：' + issue };
              save(true);
            }
          } catch (ve) { console.log('[explain] 异步验证异常(不阻断):', String(ve.message || ve).slice(0, 80)); }
        })();
      }
    } catch (e) {
      if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
      send(res, 200, { ok: false, error: String(e.message || e).slice(0, 300) });
    }
  },
  'GET /api/users': async (req, res) => {
    send(res, 200, db.users.map(u => ({ id: u.id, name: u.name, role: u.role, grade: u.grade, school: u.school })));
  },
  // 取某学生全部数据（本人或家长）
  'GET /api/data': async (req, res, b, q, user) => {
    let target = user;
    if (q.get('userId') && user.role === 'admin') target = db.users.find(u => u.id === q.get('userId')) || user;
    const questions = db.questions.filter(x => x.userId === target.id);
    const points = db.pointsLog.filter(p => p.userId === target.id).reduce((s, p) => s + p.delta, 0);
    send(res, 200, {
      user: { id: target.id, name: target.name, role: target.role, grade: target.grade, school: target.school },
      questions,
      goals: db.goals.filter(g => g.userId === target.id),
      checkins: db.checkins.filter(c => c.userId === target.id).map(c => c.date),
      practice: (db.practiceLog || []).filter(p => p.userId === target.id).slice(-300),
      points,
      pointsLog: db.pointsLog.filter(p => p.userId === target.id).slice(-50).reverse()
    });
  },
  'POST /api/questions': async (req, res, b, q, user) => {
    const items = Array.isArray(b.items) ? b.items : [b];
    // 归属学生：仅家长(admin)可指定归属（录入页「归属学生」字段），孩子录入恒归自己
    let owner = user;
    if (user.role === 'admin' && b.userId) {
      const t = db.users.find(u => u.id === String(b.userId));
      if (t) owner = t;
    }
    const created = [];
    for (const it of items) {
      const qn = {
        id: uid(), userId: owner.id,
        subject: it.subject || '数学', qtype: it.qtype || '解答题',
        content: String(it.content || '').slice(0, 5000),
        answer: String(it.answer || '').slice(0, 3000),
        knowledgePoint: it.knowledgePoint || '未标注',
        errorCause: it.errorCause || '', difficulty: Math.min(5, Math.max(1, +it.difficulty || 3)),
        isFalse: !!it.isFalse, hasFigure: !!it.hasFigure, figureDesc: String(it.figureDesc || '').slice(0, 1000),
        images: Array.isArray(it.images) ? it.images.slice(0, 4) : [],
        figureImg: typeof it.figureImg === 'string' ? it.figureImg : '',
        source: it.source || '手动', exam: String(it.exam || '').slice(0, 100),
        points: +it.points || 5,
        wrongCount: 1, mastery: 20, status: 'active', history: [{ date: today(), result: 'wrong' }],
        nextReview: nextReviewDate(20), createdAt: new Date().toISOString()
      };
      db.questions.push(qn); created.push(qn);
    }
    checkin(owner.id); save(true); // 入铺即落盘（同步写），避免防抖窗口内进程退出丢数据
    send(res, 200, { ok: true, count: created.length, ids: created.map(c => c.id), userId: owner.id, ownerName: owner.name });
  },
  'PUT /api/questions': async (req, res, b, q, user) => {
    const id = q.get('id');
    const item = db.questions.find(x => x.id === id && (x.userId === user.id || user.role === 'admin'));
    if (!item) return send(res, 404, { error: '题目不存在' });
    // v3 N4 人工纠偏：答案被人工修改 → 留痕历史版本 + 标记"已确认锁定"（AI 不再覆盖）+ 清除复核标记
    if (b.answer !== undefined && String(b.answer) !== (item.answer || '')) {
      if (item.answer) {
        item.answerHistory = (item.answerHistory || []).concat([{ answer: String(item.answer).slice(0, 3000), by: (item.answerLocked ? '人工确认版' : 'AI/旧版'), at: (item.answerMeta && item.answerMeta.at) || '' }]).slice(-5);
      }
      item.answer = String(b.answer).slice(0, 5000);
      item.answerLocked = true;
      item.answerMeta = { confidence: '高', open: false, verified: false, at: new Date().toISOString(), manual: true, by: user.name };
      delete item.answerFlag;
    }
    // 复核标记：「答案有误/解析不清」→ 进入家长复核队列；clearFlag 表示已处理
    if (b.answerFlag) item.answerFlag = { by: user.name, at: new Date().toISOString(), note: String(b.answerFlag.note || '').slice(0, 200) };
    if (b.clearFlag) delete item.answerFlag;
    if (b.answerLocked !== undefined && b.answer === undefined) item.answerLocked = !!b.answerLocked; // 手动解锁（配合 AI 重生成）
    ['subject', 'qtype', 'content', 'knowledgePoint', 'errorCause', 'exam', 'figureDesc', 'source'].forEach(k => { if (b[k] !== undefined) item[k] = String(b[k]).slice(0, 5000); });
    ['isFalse', 'hasFigure'].forEach(k => { if (b[k] !== undefined) item[k] = !!b[k]; });
    if (b.difficulty !== undefined) item.difficulty = Math.min(5, Math.max(1, +b.difficulty || 3));
    if (b.points !== undefined) item.points = +b.points || 5;
    if (b.images !== undefined) item.images = Array.isArray(b.images) ? b.images.slice(0, 4) : [];
    if (b.figureImg !== undefined) item.figureImg = typeof b.figureImg === 'string' ? b.figureImg : '';
    // 改派归属学生：仅家长(admin)可把题目改派给其他账号（用于归位历史错挂到家长名下的题）
    if (b.userId !== undefined && user.role === 'admin') {
      const t = db.users.find(u => u.id === String(b.userId));
      if (t) item.userId = t.id;
    }
    save();
    send(res, 200, { ok: true });
  },
  // v3 N5：软删除——错题进入回收站（保留 30 天可恢复），不做物理删除
  'DELETE /api/questions': async (req, res, b, q, user) => {
    const id = q.get('id');
    const i = db.questions.findIndex(x => x.id === id && (x.userId === user.id || user.role === 'admin'));
    if (i < 0) return send(res, 404, { error: '题目不存在' });
    const [item] = db.questions.splice(i, 1);
    item.deletedAt = new Date().toISOString();
    item.deletedBy = user.name;
    db.trash.push(item); save(true);
    send(res, 200, { ok: true, id: item.id });
  },
  // 批量删除（权限逐条校验：孩子只能删自己的，家长可删任一；返回实际删除条数与被拒条数）
  'POST /api/questions/batch-delete': async (req, res, b, q, user) => {
    const ids = Array.isArray(b.ids) ? b.ids.map(String).slice(0, 200) : [];
    if (!ids.length) return send(res, 400, { error: '未选择要删除的错题' });
    let done = 0, denied = 0;
    for (const id of ids) {
      const i = db.questions.findIndex(x => x.id === id && (x.userId === user.id || user.role === 'admin'));
      if (i < 0) { denied++; continue; }
      const [item] = db.questions.splice(i, 1);
      item.deletedAt = new Date().toISOString();
      item.deletedBy = user.name;
      db.trash.push(item); done++;
    }
    save(true);
    send(res, 200, { ok: true, done, denied });
  },
  // 回收站：孩子看自己的，家长看全部（附归属学生名）
  'GET /api/trash': async (req, res, b, q, user) => {
    const list = db.trash
      .filter(t => user.role === 'admin' || t.userId === user.id)
      .sort((a, b2) => (b2.deletedAt > a.deletedAt ? 1 : -1))
      .map(t => {
        const owner = db.users.find(u => u.id === t.userId);
        const leftDays = Math.max(0, 30 - Math.floor((Date.now() - new Date(t.deletedAt || 0).getTime()) / 864e5));
        return { id: t.id, userId: t.userId, ownerName: owner ? owner.name : t.userId, subject: t.subject, qtype: t.qtype, knowledgePoint: t.knowledgePoint, content: (t.content || '').slice(0, 80), deletedAt: t.deletedAt, deletedBy: t.deletedBy || '', leftDays };
      });
    send(res, 200, list);
  },
  // 回收站恢复（放回归属学生错题簿末尾）
  'POST /api/trash/restore': async (req, res, b, q, user) => {
    const i = db.trash.findIndex(x => x.id === String(b.id || '') && (x.userId === user.id || user.role === 'admin'));
    if (i < 0) return send(res, 404, { error: '回收站里没有这道错题（可能已恢复或已过期清理）' });
    const [item] = db.trash.splice(i, 1);
    delete item.deletedAt; delete item.deletedBy;
    db.questions.push(item); save(true);
    send(res, 200, { ok: true });
  },
  // 回收站彻底删除（不可恢复）
  'DELETE /api/trash': async (req, res, b, q, user) => {
    const i = db.trash.findIndex(x => x.id === q.get('id') && (x.userId === user.id || user.role === 'admin'));
    if (i < 0) return send(res, 404, { error: '记录不存在' });
    db.trash.splice(i, 1); save(true);
    send(res, 200, { ok: true });
  },
  // 清空回收站（孩子清空自己的；家长清空全部）
  'POST /api/trash/empty': async (req, res, b, q, user) => {
    const before = db.trash.length;
    db.trash = user.role === 'admin' ? [] : db.trash.filter(t => t.userId !== user.id);
    save(true);
    send(res, 200, { ok: true, removed: before - db.trash.length });
  },
  'POST /api/review': async (req, res, b, q, user) => {
    const item = db.questions.find(x => x.id === b.id && x.userId === user.id);
    if (!item) return send(res, 404, { error: '题目不存在' });
    const mastered = applyReview(item, b.result === 'right' ? 'right' : 'wrong');
    checkin(user.id); save();
    send(res, 200, { ok: true, mastery: item.mastery, status: item.status, wrongCount: item.wrongCount, mastered });
  },
  'POST /api/goals': async (req, res, b, q, user) => {
    const targetId = (user.role === 'admin' && b.userId) ? b.userId : user.id;
    db.goals = db.goals.filter(g => !(g.userId === targetId && g.subject === b.subject));
    const g = { id: uid(), userId: targetId, subject: b.subject || '数学', current: +b.current || 0, target: +b.target || 0, examDate: b.examDate || '', note: String(b.note || '').slice(0, 200), createdAt: today() };
    db.goals.push(g); save();
    send(res, 200, { ok: true, goal: g });
  },
  'DELETE /api/goals': async (req, res, b, q, user) => {
    const i = db.goals.findIndex(g => g.id === q.get('id'));
    if (i >= 0) { db.goals.splice(i, 1); save(); }
    send(res, 200, { ok: true });
  },
  'GET /api/export': async (req, res, b, q, user) => {
    let target = user;
    if (q.get('userId') && user.role === 'admin') target = db.users.find(u => u.id === q.get('userId')) || user;
    const data = {
      student: { name: target.name, grade: target.grade, school: target.school },
      exportedAt: new Date().toISOString(),
      questions: db.questions.filter(x => x.userId === target.id),
      goals: db.goals.filter(g => g.userId === target.id),
      checkins: db.checkins.filter(c => c.userId === target.id)
    };
    const fname = 'cuotipu_' + target.name + '_' + today() + '.json';
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': "attachment; filename=\"cuotipu_" + today() + ".json\"; filename*=UTF-8''" + encodeURIComponent(fname) });
    res.end(JSON.stringify(data, null, 1));
  },
  // ==================== 作文评审（语文） ====================
  // 作文手稿誊写 OCR：逐字誊写、保留段落、不批改；首行输出置信度供前端提示「建议重拍」
  'POST /api/essay/ocr': async (req, res, b) => {
    const image = String(b.image || '');
    if (!image.startsWith('data:image')) return send(res, 400, { error: '图片格式不正确' });
    if (image.length > 8 * 1024 * 1024) return send(res, 413, { error: '图片过大，请压缩后重试' });
    const prompt = '你是一名语文作文录入员。请把图片中的手写作文逐字誊写为文本。输出格式：第一行只输出 [置信度:高] 或 [置信度:中] 或 [置信度:低]（按字迹清晰度判断），然后空一行，输出誊写正文：保留原有段落（段落之间空一行）；若作文有标题，正文第一行输出标题；明显的错别字按原文照录，不要批改、不要点评、不要加任何解释或 markdown 标记。若图片完全无法辨认，只输出 [UNREADABLE]。';
    try {
      let text = await callVlmEssay(prompt, [image], 3000);
      if (!text || text.includes('[UNREADABLE]')) return send(res, 200, { ok: false, unreadable: true });
      let conf = '中';
      const m = text.match(/^\[置信度[：:](高|中|低)\]\s*/);
      if (m) { conf = m[1]; text = text.slice(m[0].length).trim(); }
      send(res, 200, { ok: true, text, conf });
    } catch (e) {
      if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
      send(res, 200, { ok: false, error: String(e.message || e).slice(0, 300) });
    }
  },
  'POST /api/essays': async (req, res, b, q, user) => {
    let owner = user;
    if (user.role === 'admin' && b.userId) {
      const t = db.users.find(u => u.id === String(b.userId));
      if (t) owner = t;
    }
    const text = String(b.text || '').slice(0, 20000);
    const es = {
      id: uid(), userId: owner.id,
      title: String(b.title || '').slice(0, 100),
      std: ['sz', 'ty', 'gk'].includes(b.std) ? b.std : 'sz', // sz=中考深圳卷45+3 | ty=中考通用50 | gk=高考60
      text,
      wordCount: text.replace(/[\s\p{P}\p{S}]/gu, '').length, // 字数统计：不含标点与空白
      images: Array.isArray(b.images) ? b.images.slice(0, 4) : [],
      score: null, review: null, polishFine: null, polishUp: null, modelEssay: null,
      coachNote: '',
      createdAt: new Date().toISOString()
    };
    db.essays.push(es); checkin(owner.id); save(true);
    send(res, 200, { ok: true, id: es.id, userId: owner.id, ownerName: owner.name });
  },
  'GET /api/essays': async (req, res, b, q, user) => {
    let target = user;
    if (q.get('userId') && user.role === 'admin') target = db.users.find(u => u.id === q.get('userId')) || user;
    const list = db.essays.filter(e => e.userId === target.id).sort((a, b2) => (b2.createdAt > a.createdAt ? 1 : -1));
    send(res, 200, list);
  },
  'PUT /api/essays': async (req, res, b, q, user) => {
    const es = db.essays.find(x => x.id === q.get('id') && (x.userId === user.id || user.role === 'admin'));
    if (!es) return send(res, 404, { error: '作文不存在' });
    if (b.title !== undefined) es.title = String(b.title).slice(0, 100);
    if (b.text !== undefined) { es.text = String(b.text).slice(0, 20000); es.wordCount = es.text.replace(/[\s\p{P}\p{S}]/gu, '').length; }
    if (b.std !== undefined && ['sz', 'ty', 'gk'].includes(b.std)) es.std = b.std;
    // 教练批注：仅家长(sier)可写，学生端只读可见
    if (b.coachNote !== undefined && user.role === 'admin') es.coachNote = String(b.coachNote).slice(0, 1000);
    save();
    send(res, 200, { ok: true, wordCount: es.wordCount });
  },
  'DELETE /api/essays': async (req, res, b, q, user) => {
    const i = db.essays.findIndex(x => x.id === q.get('id') && (x.userId === user.id || user.role === 'admin'));
    if (i < 0) return send(res, 404, { error: '作文不存在' });
    db.essays.splice(i, 1); save();
    send(res, 200, { ok: true });
  },
  // 2026-12-04 新增：写作前引导 —— 只给题目与要求，先启发思路、素材与结构，不代写
  'POST /api/essay/plan': async (req, res, b, q, user) => {
    const title = String(b.title || '').slice(0, 100);
    const requirement = String(b.requirement || '').slice(0, 3000);
    if (!title && !requirement) return send(res, 400, { error: '请先填写作文题目或作文要求' });
    const grade = (db.users.find(u => u.id === user.id) || {}).grade || '初中';
    const std = ESSAY_STDS[b.std] || ESSAY_STDS.sz;
    const prompt = '你是一位很会启发学生的' + grade + '语文老师。学生现在要写一篇作文，但还没动笔，正卡在"不知道写什么、怎么写"。'
      + '请帮他打开思路，但**绝对不要代写作文**，也不要给完整范文。\n'
      + '作文题目：' + (title || '（题目见要求）') + '\n'
      + '作文要求：' + (requirement || '（学生未提供，请按题目常规要求推断）') + '\n'
      + '评分标准：' + std.name + '（' + std.full + '分制），基准 ' + std.base + ' 字。\n'
      + '只输出 JSON（不要 markdown 围栏）：\n'
      + '{"questions":["启发式提问1","提问2","提问3","提问4","提问5"],\n'
      + ' "angles":[{"name":"立意方向（6字内）","desc":"这个方向具体写什么","fit":"为什么适合这道题/这个学生"}],\n'
      + ' "materials":[{"scene":"可用素材的方向（不要编造具体事件）","from":"从哪类真实经历里找","use":"适合放在哪一段"}],\n'
      + ' "outline":[{"part":"开头/中间/结尾等","idea":"这一段写什么","words":建议字数}],\n'
      + ' "traps":["最容易写偏或写空的地方1","2","3"],\n'
      + ' "openings":["可以直接化用的开头句式1","2"]}\n'
      + '要求：questions 给 5 条，必须具体到这道题（不要"你觉得呢"这类空问）；'
      + 'angles 给 3 个不同立意；materials 给 4 条真实可用的素材方向；outline 给 4-6 段结构并标注字数；traps 给 3 条。\n'
      + '硬约束：**禁止虚构学生没有的经历与人物**；素材只能给"去哪找"的方向，不能替他编故事；语气要像老师跟学生说话。';
    try {
      const raw = await callVlmEssay(prompt, [], 2400);
      const j = parseAiJson(raw);
      if (!j || !Array.isArray(j.questions)) throw new Error('AI 返回格式异常，请重试');
      ['angles', 'materials', 'outline', 'traps', 'openings'].forEach(k => { if (!Array.isArray(j[k])) j[k] = []; });
      const plan = {
        id: uid(), userId: user.id, title, requirement, std: b.std || 'sz',
        guide: j, draftText: '', status: 'planning',
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
      };
      db.essayPlans.push(plan);
      if (db.essayPlans.length > 200) db.essayPlans = db.essayPlans.slice(-200);
      save(true);
      send(res, 200, { ok: true, plan });
    } catch (e) {
      if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
      send(res, 200, { ok: false, error: String(e.message || e).slice(0, 300) });
    }
  },
  'GET /api/essay/plans': async (req, res, b, q, user) => {
    let target = user;
    if (q.get('userId') && user.role === 'admin') target = db.users.find(u => u.id === q.get('userId')) || user;
    const list = db.essayPlans.filter(p => p.userId === target.id).sort((a, b2) => (b2.updatedAt > a.updatedAt ? 1 : -1));
    send(res, 200, list);
  },
  'PUT /api/essay/plans': async (req, res, b, q, user) => {
    const p = db.essayPlans.find(x => x.id === q.get('id') && (x.userId === user.id || user.role === 'admin'));
    if (!p) return send(res, 404, { error: '方案不存在' });
    if (b.draftText !== undefined) p.draftText = String(b.draftText).slice(0, 20000);
    if (b.status !== undefined) p.status = String(b.status).slice(0, 20);
    if (b.title !== undefined) p.title = String(b.title).slice(0, 100);
    p.updatedAt = new Date().toISOString();
    save();
    send(res, 200, { ok: true });
  },
  'DELETE /api/essay/plans': async (req, res, b, q, user) => {
    const i = db.essayPlans.findIndex(x => x.id === q.get('id') && (x.userId === user.id || user.role === 'admin'));
    if (i < 0) return send(res, 404, { error: '方案不存在' });
    db.essayPlans.splice(i, 1); save();
    send(res, 200, { ok: true });
  },
  // 2026-12-04 新增：按作者本人的修改意见生成新一稿（可反复迭代，直至定稿）
  'POST /api/essay/revision': async (req, res, b, q, user) => {
    const es = db.essays.find(x => x.id === String(b.id || '') && (x.userId === user.id || user.role === 'admin'));
    if (!es) return send(res, 404, { error: '作文不存在' });
    const instruction = String(b.instruction || '').slice(0, 1000);
    if (!instruction) return send(res, 400, { error: '请先写下你的修改要求' });
    const baseText = String(b.baseText || es.text || '').slice(0, 20000);
    if (baseText.trim().length < 50) return send(res, 400, { error: '底稿字数太少，无法修改' });
    const author = db.users.find(u => u.id === es.userId) || user;
    const std = ESSAY_STDS[es.std] || ESSAY_STDS.sz;
    const round = Array.isArray(es.revisions) ? es.revisions.length + 1 : 1;
    const prompt = '你是一位语文老师，正在按**学生本人**提出的修改意见改作文。这是第 ' + round + ' 轮修改。\n'
      + '作文标题：' + (es.title || '（无题）') + '\n'
      + '当前底稿：\n' + baseText + '\n'
      + '学生本人的修改要求：' + instruction + '\n'
      + (es.review && Array.isArray(es.review.problems) && es.review.problems.length
        ? '此前评阅指出的问题（可参考，但以学生要求为主）：' + es.review.problems.map(p => p.type + '（' + p.loc + '）').join('、') + '\n' : '')
      + '修改原则：① 严格执行学生的修改要求；② 学生没要求改的地方，尽量保持原样（尤其不要动他的语言风格与真实素材）；'
      + '③ 禁止虚构学生没有的经历、人物、细节；④ 保持第一人称；⑤ 改完字数仍要符合 ' + std.name + '（基准 ' + std.base + ' 字）要求。\n'
      + '只输出 JSON（不要 markdown 围栏）：\n'
      + '{"text":"修改后的作文全文（保留段落，段落间空一行）",\n'
      + ' "changes":[{"old":"原文片段(20字内)","new":"改后片段","reason":"对应学生哪条要求"}],\n'
      + ' "estScore":按' + std.name + '百分制预估得分(0-100整数),\n'
      + ' "note":"这一轮主要做了什么（一句话）",\n'
      + ' "todo":["如果还想再改，下一步可以动哪里（给学生 2-3 条建议）"]}\n'
      + '注意：changes 列 3-10 处主要改动；old 必须是底稿中真实存在的连续片段，new 必须是新稿中真实存在的连续片段。';
    try {
      const raw = await callVlmEssay(prompt, [], 3600);
      const j = parseAiJson(raw);
      if (!j || !j.text) throw new Error('AI 返回格式异常，请重试');
      if (!Array.isArray(j.changes)) j.changes = [];
      const out = {
        rid: uid(), n: round,
        instruction,
        text: String(j.text).slice(0, 20000),
        changes: j.changes.slice(0, 12).map(c => ({ old: String(c.old || '').slice(0, 60), new: String(c.new || '').slice(0, 80), reason: String(c.reason || '').slice(0, 120) })),
        estScore: typeof j.estScore === 'number' ? Math.max(0, Math.min(100, Math.round(j.estScore))) : null,
        note: String(j.note || '').slice(0, 200),
        todo: Array.isArray(j.todo) ? j.todo.slice(0, 3).map(x => String(x).slice(0, 120)) : [],
        wordCount: String(j.text).replace(/[\s\p{P}\p{S}]/gu, '').length,
        at: new Date().toISOString(),
        isFinal: false
      };
      if (!Array.isArray(es.revisions)) es.revisions = [];
      es.revisions.push(out);
      if (es.revisions.length > 12) es.revisions = es.revisions.slice(-12);
      save(true);
      send(res, 200, { ok: true, revision: out, total: es.revisions.length });
    } catch (e) {
      if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
      send(res, 200, { ok: false, error: String(e.message || e).slice(0, 300) });
    }
  },
  // 定稿：把某一轮标为最终稿
  'POST /api/essay/finalize': async (req, res, b, q, user) => {
    const es = db.essays.find(x => x.id === String(b.id || '') && (x.userId === user.id || user.role === 'admin'));
    if (!es) return send(res, 404, { error: '作文不存在' });
    const rid = String(b.rid || '');
    (es.revisions || []).forEach(r => { r.isFinal = (r.rid === rid); });
    es.finalRid = rid; save(true);
    send(res, 200, { ok: true });
  },
  // ① AI 评分：百分制 + 本地折算双轨；分项表/审题/亮点/问题/改进清单/错别字病句表/扣分细则
  'POST /api/essay/grade': async (req, res, b, q, user) => {
    const es = db.essays.find(x => x.id === String(b.id || '') && (x.userId === user.id || user.role === 'admin'));
    if (!es) return send(res, 404, { error: '作文不存在' });
    if (!es.text || es.text.trim().length < 50) return send(res, 400, { error: '作文字数太少，请先誊写/录入正文' });
    const author = db.users.find(u => u.id === es.userId) || user;
    const std = ESSAY_STDS[es.std] || ESSAY_STDS.sz;
    const dimSpec = std.dims.map(d => d[0] + '（满分' + d[1] + '）').join('、');
    const prompt = '你是一位资深' + std.name + '语文阅卷组长。请严格按照该标准，为下面这篇' + (author.grade || '初中') + '学生的考场作文评分并出具评阅报告。\n'
      + '作文标题：' + (es.title || '（未写标题）') + '\n作文字数（不含标点）：约 ' + (es.wordCount || es.text.length) + ' 字（' + (es.std === 'gk' ? '高考' : '中考') + '基准 ' + std.base + ' 字）\n作文正文：\n' + es.text + '\n'
      + ((es.images || []).length ? '（随附手稿照片，「文面书写」维度请结合照片评判；其余维度以正文文本为准。）\n' : '')
      + '评分维度（百分制口径）：' + dimSpec + '。\n'
      + '扣分细则（自动核算并逐条列出）：①无标题或标题不当 -2 分；②字数不足每少 50 字 -1 分；③' + std.typoRule + '；④标点错误多、卷面潦草酌情 -1~4 分；⑤出现真实校名/人名/地名 -1~2 分；⑥套作、文体不明酌情扣分。\n'
      + '只输出 JSON（不要 markdown 代码块、不要任何解释），格式：\n'
      + '{"dims": [ ' + std.dims.map(d => '{"name":"' + d[0] + '","score":0-' + d[1] + '的整数,"reason":"扣分原因一句话"}').join(', ') + ' ],\n'
      + ' "penalties": [ {"item":"扣分项(如：无标题/字数不足/错别字/标点卷面/真实信息/套作)","points":扣的分数,"note":"核算依据一句话"} ],\n'
      + ' "score": 0-100的整数总分（=各维度得分之和 - 扣分之和，不得低于0）,\n'
      + ' "summary": "一句话总评（含等级档位判断，如：二类文上档，立意清楚但缺少心理转折的细节支撑）",\n'
      + ' "shenti": {"verdict":"切题/基本切题/偏题/离题","reason":"判断理由，须引用原文关键句定位"},\n'
      + ' "strengths": [ {"quote":"原文原句","why":"好在哪"} , {"quote":"...","why":"..."}, {"quote":"...","why":"..."} ],\n'
      + ' "problems": [ {"loc":"第几段/哪一句","type":"问题类型(立意浅/素材空/转折缺失/语病/详略失衡等)","desc":"问题说清楚"} , {"loc":"...","type":"...","desc":"..."}, {"loc":"...","type":"...","desc":"..."} ],\n'
      + ' "improvements": [ "可执行改进动作1（如：第3段补一处感官细节，把『我很难过』改成具体的动作描写）", "动作2", "动作3" ],\n'
      + ' "typos": [ {"loc":"第几段","original":"原文","fixed":"修改为","type":"错别字/病句/标点"} ] }\n'
      + '要求：亮点必须引用原文原句；问题必须定位到段落或句子；strengths 给 3 条、problems 给 3 条、improvements 给 3-5 条；typos 如实列出（没有就给空数组）。';
    try {
      const raw = await callVlmEssay(prompt, (es.images || []).slice(0, 2), 3200);
      const j = parseAiJson(raw);
      if (!j || typeof j.score !== 'number' || !Array.isArray(j.dims) || !j.dims.length) throw new Error('AI 返回格式异常，请重试');
      j.score = Math.max(0, Math.min(100, Math.round(j.score)));
      ['penalties', 'strengths', 'problems', 'improvements', 'typos'].forEach(k => { if (!Array.isArray(j[k])) j[k] = []; });
      es.score = j.score; es.review = j; es.gradedAt = new Date().toISOString(); save(true);
      send(res, 200, { ok: true, score: es.score, review: es.review });
    } catch (e) {
      if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
      send(res, 200, { ok: false, error: String(e.message || e).slice(0, 300) });
    }
  },
  // ② AI 修改润色：mode=fine 精修版（最小改动）/ mode=up 升格版（一类文水平）；改动处结构化标注
  'POST /api/essay/polish': async (req, res, b, q, user) => {
    const es = db.essays.find(x => x.id === String(b.id || '') && (x.userId === user.id || user.role === 'admin'));
    if (!es) return send(res, 404, { error: '作文不存在' });
    if (!es.text || es.text.trim().length < 50) return send(res, 400, { error: '作文字数太少，请先誊写/录入正文' });
    const author = db.users.find(u => u.id === es.userId) || user;
    const std = ESSAY_STDS[es.std] || ESSAY_STDS.sz;
    const isUp = b.mode === 'up';
    const prompt = '你是一位语文教学名师。请对下面这篇' + (author.grade || '初中') + '学生的作文给出' + (isUp ? '【升格版】修改' : '【精修版】修改') + '。\n'
      + '作文标题：' + (es.title || '（无题）') + '\n作文原文：\n' + es.text + '\n'
      + (es.review && Array.isArray(es.review.problems) && es.review.problems.length ? '评阅指出的主要问题：' + es.review.problems.map(p => p.type + '（' + p.loc + '）').join('、') + '\n请针对性修改。\n' : '')
      + (isUp
        ? '升格版要求：在原文基础上提升立意深度、结构张力与语言文采，达到' + std.name + '一类文水平；可以重写部分句子、增补细节与点题句，但仍须保留原作者的素材、人物与第一人称视角。\n'
        : '精修版要求：保留原意、原素材、学生原有语言风格，只做最小必要改动（语病、衔接、冗余、点题句），让学生看得懂每处为什么改。\n')
      + '硬约束：禁止虚构学生没有的经历、人物与细节；保留第一人称与真实素材；不做成人化腔调改写。\n'
      + '只输出 JSON（不要 markdown 代码块）：\n'
      + '{"text": "修改后的作文全文（保留段落，段落之间空一行）",\n'
      + ' "changes": [ {"old":"原文片段(20字以内)","new":"改后片段","reason":"为什么改","dim":"对应评分维度(' + std.dims.map(d => d[0]).join('/') + ')"} ],\n'
      + ' "estScore": 按' + std.name + '百分制口径预估修改后得分(0-100整数),\n'
      + ' "note": "整体改动思路一句话"}\n'
      + '注意：changes 列出 5-12 处主要改动；old 必须是原文中真实存在的连续片段，new 必须是修改后全文中真实存在的连续片段（前端靠它们做删除线/高亮对照）。';
    try {
      const raw = await callVlmEssay(prompt, [], 3600);
      const j = parseAiJson(raw);
      if (!j || !j.text) { console.log('[polish debug] raw head:', String(raw).slice(0, 300)); console.log('[polish debug] raw tail:', String(raw).slice(-300)); throw new Error('AI 返回格式异常，请重试'); }
      if (!Array.isArray(j.changes)) j.changes = [];
      const wc = String(j.text).replace(/[\s\p{P}\p{S}]/gu, '').length;
      const out = {
        text: String(j.text).slice(0, 20000),
        changes: j.changes.slice(0, 15).map(c => ({ old: String(c.old || '').slice(0, 60), new: String(c.new || '').slice(0, 80), reason: String(c.reason || '').slice(0, 120), dim: String(c.dim || '').slice(0, 10) })),
        estScore: typeof j.estScore === 'number' ? Math.max(0, Math.min(100, Math.round(j.estScore))) : null,
        note: String(j.note || '').slice(0, 200),
        wordCount: wc,
        at: new Date().toISOString()
      };
      if (isUp) es.polishUp = out; else es.polishFine = out;
      save(true);
      send(res, 200, { ok: true, mode: isUp ? 'up' : 'fine', polish: out });
    } catch (e) {
      if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
      send(res, 200, { ok: false, error: String(e.message || e).slice(0, 300) });
    }
  },
  // ③ AI 范文：同题/同体裁/同学段口气 + 结构提纲 + 背诵段落 + 好词好句 + 仿写建议 + 3天背诵计划
  'POST /api/essay/model': async (req, res, b, q, user) => {
    const es = db.essays.find(x => x.id === String(b.id || '') && (x.userId === user.id || user.role === 'admin'));
    if (!es) return send(res, 404, { error: '作文不存在' });
    if (!es.text || es.text.trim().length < 50) return send(res, 400, { error: '作文字数太少，请先誊写/录入正文' });
    const author = db.users.find(u => u.id === es.userId) || user;
    const std = ESSAY_STDS[es.std] || ESSAY_STDS.sz;
    const wcRange = es.std === 'gk' ? '800-1000' : '600-900';
    const prompt = '你是一位语文教学名师。请根据下面这篇' + (author.grade || '初中') + '学生的作文，写一篇供原作者背诵参考的范文。\n'
      + '原作文标题：' + (es.title || '（无题）') + '\n原作文正文：\n' + es.text + '\n'
      + '要求：①与原作文同题（或同类型题）、同体裁、同学段（' + (author.grade || '初中') + '）口气；②字数 ' + wcRange + ' 字；③质量达到' + std.name + '一类文水平（≈90 分以上），但语言风格接近原作者——是学生「够得着、背得下」的范文，不写成成人范文腔；④突出可模仿的亮点：开头结尾、细节描写、金句。\n'
      + '只输出 JSON（不要 markdown 代码块）：\n'
      + '{"title": "范文标题",\n'
      + ' "text": "范文全文（段落之间空一行）",\n'
      + ' "outline": ["开头：一句话段意", "发展：一句话段意", "转折：一句话段意", "高潮：一句话段意", "结尾：一句话段意"],\n'
      + ' "memorable": ["最值得背诵的段落原文摘录（从范文中照抄）", "摘录2"],\n'
      + ' "phrases": ["好词好句或句式模板（如：不是……而是……），10 条左右"],\n'
      + ' "imitate": ["仿写建议：如何把范文方法迁移到自己下一次写作，3 条"],\n'
      + ' "plan": "3 天背诵计划（第1天背结构+开头结尾，第2天背主体，第3天默写复盘），写清每天做什么"}\n'
      + '注意：memorable 给 2-4 段，必须照抄范文中的真实段落；outline 五段每段一句话。';
    try {
      const raw = await callVlmEssay(prompt, [], 3600);
      const j = parseAiJson(raw);
      if (!j || !j.text) throw new Error('AI 返回格式异常，请重试');
      ['outline', 'memorable', 'phrases', 'imitate'].forEach(k => { if (!Array.isArray(j[k])) j[k] = []; });
      es.modelEssay = {
        title: String(j.title || '').slice(0, 100), text: String(j.text).slice(0, 20000),
        outline: j.outline.map(x => String(x).slice(0, 100)), memorable: j.memorable.map(x => String(x).slice(0, 600)),
        phrases: j.phrases.map(x => String(x).slice(0, 120)), imitate: j.imitate.map(x => String(x).slice(0, 150)),
        plan: String(j.plan || '').slice(0, 500), at: new Date().toISOString()
      };
      save(true);
      send(res, 200, { ok: true, modelEssay: es.modelEssay });
    } catch (e) {
      if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
      send(res, 200, { ok: false, error: String(e.message || e).slice(0, 300) });
    }
  },
  // ==================== 举一反三：平台内直接出题（v3：学科模板 + 图形规格 + 术语清洗 + 完整性校验关卡 + 降级链） ====================
  // 说明：暂未接入外部真题库，同考点练习由 AI 按原题考点现场生成（仿真题），返回内容均经过完整性校验，绝不返回裸链接或残缺题
  'POST /api/variants': async (req, res, b, q, user) => {
    const item = db.questions.find(x => x.id === String(b.id || '') && (x.userId === user.id || user.role === 'admin'));
    if (!item) return send(res, 404, { error: '题目不存在' });
    // v3.2 自愈：AI 通道正处于限流/熔断窗口时，一次 AI 都不调，直接快速失败（省 token；额度恢复后本接口自动可用）
    const _h = refresh.aiHealth && refresh.aiHealth();
    if (_h && _h.kind === 'limit' && Date.now() < (_h.until || 0)) {
      const ms = Math.min(60000, _h.until - Date.now());
      return send(res, 200, {
        ok: false, failKind: 'limit', retryAfterMs: ms,
        error: 'AI 通道正在限流（额度或 TPM 超额），约 ' + Math.ceil(ms / 1000) + ' 秒后自动恢复，请稍等或点「重试」再来一次。'
      });
    }
    const owner = db.users.find(u => u.id === item.userId) || user;
    const isSci = ['数学', '物理', '化学', '生物'].includes(item.subject);
    const count = Math.min(3, Math.max(1, +b.count || 3));
    const existing = Array.isArray(item.variants) ? item.variants : [];
    const LEVELS = ['基础巩固', '变式提升', '综合拓展'];
    // v3：前端并行逐题请求时可显式指定 level，保证并行批次难度梯度不撞车
    const fixedLv = (b.level && LEVELS.includes(String(b.level))) ? String(b.level) : null;
    const startLv = existing.length % 3;
    const lvSpec = fixedLv ? Array.from({ length: count }, () => fixedLv)
      : Array.from({ length: count }, (_, i) => LEVELS[(startLv + i) % 3]);
    const prevFps = (item.variantHistory || []).slice(-24);
    const subj = SUBJ_GEN[item.subject] || SUBJ_GEN['数学'];
    // —— 出题 prompt 构造（mode: full=完整要求含图形 / simple=降低图形复杂度 / notext=文字自描述版 / basic=同考点基础题兜底）——
    // plan：buildPlan 先行产出的命题规划（v3.1 两段式；为 null 时退化为单段式，不阻断）
    function buildPrompt(mode, need, plan) {
      const lvNeed = lvSpec.slice(0, need);
      let head = '你是一位初中' + item.subject + '命题老师。请根据下面这道错题，出 ' + need + ' 道考查同一知识点【' + item.knowledgePoint + '】的仿真练习题，供' + (owner.grade || '初中') + '学生巩固使用。\n'
        + '原题（' + item.qtype + '，难度' + item.difficulty + '/5，错因：' + (item.errorCause || '未标注') + '）：' + (item.content || '（见图形描述）') + (item.figureDesc ? '\n原题图形描述：' + item.figureDesc : '')
        + (item.figureImg ? '\n（原题含学生拍摄的配图，说明它依赖图形理解）' : '') + '\n';
      if (plan) head += '命题规划（由教研组审定，必须严格按此执行：每题的考点切入角度与数据/情境设定不得更改）：' + JSON.stringify(plan) + '\n';
      const rules = [];
      rules.push('【数量硬约束】本次必须输出恰好 ' + need + ' 道题，即 ' + need + ' 个 JSON 对象，一个都不能少；缺一道即算整轮失败。哪怕某道题要简化，也必须把 ' + need + ' 道全部输出。');
      rules.push('难度梯度依次为：' + lvNeed.join('、') + '（基础巩固=同模型换数据/换情境；变式提升=增加一个中间步骤；综合拓展=与相邻知识点小综合）。');
      rules.push('题型与原题一致（' + item.qtype + '），考点一致，但数据或情境必须翻新，不得照搬原题；题目必须完整可作答（选择题含 A/B/C/D 四个选项且只有一个正确项），答案唯一可验证，理科解析须有完整步骤与最终答案。');
      rules.push('选择题硬性要求：content 必须完整包含题干和 A/B/C/D 四个选项的【文字内容】，格式为"题干…… A. 选项一 B. 选项二 C. 选项三 D. 选项四"；禁止只给选项字母不给内容，禁止任何选项留空；answerKey 只能是单个大写字母 A/B/C/D，且必须有且仅有一个正确项。');
      rules.push('【每一道题都必须字段完整】无论第几道题，都必须同时给出 content / answerKey / answer / echo 四个字段，绝不允许把后续题目简写成省略号或只给 content。');
      rules.push('学科专项要求：' + subj.extra);
      if (isSci) rules.push('复杂公式用 LaTeX 行内格式 \\( \\)；解析给出完整解题步骤与最终答案，不能只给结果。');
      if (isSci) rules.push('交卷前必须自行验算一遍：数值计算、单位、最终答案与题目条件全部核对无误；几何配图时直角符号必须标在题干写明 90° 的角的顶点（三字母角 ∠ACB=90° 的顶点是中间字母 C），图中角度数值必须与题干文字一致；若配图无法完整表达题干全部显式条件（直角/等边/角度数/编号角），直接放弃配图走 textAlt 文字自描述版，不得输出与题干不符的图。');
      rules.push('学段匹配' + (owner.grade || '初中') + '考纲，不出超纲考点。');
      if (prevFps.length) rules.push('以下已出过的题不得重复或高度雷同（题干开头）：' + prevFps.join(' ｜ '));
      rules.push('题目必须自包含：学生只看平台上的题干+图形就能作答，不需要任何外部材料；禁止输出残缺单词（如 riangle），禁止输出无法渲染的 LaTeX 命令。');
      if (item.hasFigure || item.figureImg) rules.push('【原题含图 → 每道题都必须带图】本题原题依赖图形理解，因此本次 ' + need + ' 道题【每一道】都必须带同类图形情境（函数图像 / 电路图 / 几何图 / 图表等），并给出可渲染的 figure（同时给 textAlt 图形文字版）；若某道题确实无法配出正确图形，则【直接省略该题，不要输出无图题】。');
      if (mode === 'full') rules.push('配图规则：' + FIG_SPEC_DOC + '\n本题科可用图形类型：' + subj.figs + '。');
      if (mode === 'simple') rules.push('配图规则：如必须配图，只用最简单示意图（' + subj.figs + '），规格同上但元素尽量少；能用文字说清的就不要配图。' + FIG_SPEC_DOC);
      // v5.0：notext 不再彻底禁图，改为「允许配图，但配图题必须同时给 textAlt」——
      // 原实现明令"禁止配图"，导致 full/simple 失败后出的题必然无图（用户"刻意避开有图题"的根因）。
      // 保底目标是「脱离图形也能作答」，用「配图 + 强制 textAlt」同样满足且体验更好。
      if (mode === 'notext') rules.push('本轮为【保底出题】：允许配图，但配图题【必须同时给出 textAlt】——把图形承载的全部条件（直角/等边/角度数/编号角/顶点位置关系）在 textAlt 里用文字完整写出，保证脱离图形也能独立作答；不得输出与题干文字矛盾的图。若无法保证图与文字一致，则只给 textAlt 不给图。');
      if (mode === 'basic') rules.push('本轮只出【同考点基础题】：把复杂题型简化成本考点最基础的考查形式（如实验探究题换成基础选择题），确保一定能出出来。');
      // v5.0：抽出统一的单题 schema，第 2/3 题不再被简化成 "content":"..."（原实现导致后两题缺字段/缺图）
      const oneSchema = (lv, withFig) =>
        '{"level":"' + lv + '",'
        + '"content":"题干全文（选择题必须完整含 A. B. C. D. 四选项，格式：题干…… A. 选项一 B. 选项二 C. 选项三 D. 选项四）",'
        + '"answerKey":"选择题填唯一正确选项字母 A/B/C/D；非选择题填精确答案字符串",'
        + '"answer":"参考答案与完整解析（数理化必须有完整解题步骤与最终答案）",'
        + '"echo":"一句话错因回扣：本题与你在原题中的错因（' + (item.errorCause || '未标注') + '）如何对应",'
        + '"source":"题目来源（如：改编自人教版八上教材习题 / 某年某地中考真题改编 / 原创仿真题；必须是真实可信的来源，禁止编造）",'
        + '"accuracy":"正确度：高/中（高=答案可完全采信；凡拿不准必须写中并在answer里注明不确定点，宁缺毋滥）"'
        + (withFig ? ',"figure":图形规格对象（本题不需要配图则省略该字段）,"textAlt":"配图题必填：脱离图形也能独立作答的完整题干文字版（无图题省略该字段）"' : '')
        + '}';
      const fmt = '【必须恰好 ' + need + ' 个 JSON 对象】顺序为 ' + lvNeed.join('、') + '，一个都不能少。\n'
        + '只输出合法 JSON 数组（不要 markdown 代码围栏、不要任何多余解释、字符串内不要出现未转义的换行）：\n['
        + lvNeed.map((l, i) => (i ? ', ' : '') + oneSchema(l, mode !== 'basic')).join('') + ']';
      return head + '命题要求：\n' + rules.map((r, i) => (i + 1) + '. ' + r).join('\n') + '\n' + fmt;
    }
    // —— v3.1 Plan 两段式：第一段先出命题规划（切入角度+数据设定），第二段按规划出题 ——
    // 规划失败/超时返回 null，自动退化为无规划单段式，不降低成功率
    function buildPlanPrompt(need) {
      const lvNeed = lvSpec.slice(0, need);
      return '你是初中' + item.subject + '命题老师。针对下面这道错题，请先做命题规划：为 ' + need + ' 道练习题各设计【考点切入角度】与【数据/情境设定】，确保彼此不重复、难度梯度为 ' + lvNeed.join('、') + '，且与该题近期已出题目不雷同。\n'
        + '原题（考点【' + item.knowledgePoint + '】，题型' + item.qtype + '，错因' + (item.errorCause || '未标注') + '）：' + (item.content || '（见图形描述）') + '\n'
        + (prevFps.length ? '近期已出题目开头（必须避开）：' + prevFps.slice(-6).join(' ｜ ') + '\n' : '')
        + '【必须恰好 ' + need + ' 条】只输出合法 JSON（不要 markdown 围栏）：{"plan":['
        + lvNeed.map((l, i) => (i ? ',' : '') + '{"level":"' + l + '","angle":"考点切入角度（具体到哪个知识点、哪一步）","data":"数据/情境设定（具体数值或情境）"}').join('')
        + ']}';
    }
    async function buildPlan(need) {
      try {
        const raw = await callVlmEssay(buildPlanPrompt(need), [], 500, 12000); // v5.0：规划 12s 预算（失败仅退化为单段式，压缩它给单轮留余量）
        const j = parseAiJson(raw);
        if (j && Array.isArray(j.plan) && j.plan.length) { console.log('[variants] 规划阶段完成（' + j.plan.length + ' 条）'); return j.plan; }
        return null;
      } catch (e) { console.log('[variants] 规划阶段跳过:', String(e.message || e).slice(0, 80)); return null; }
    }
    // —— v5.0 新增：repairCandidate 抢救机制 ——
    // 硬错误本应丢题，但部分 hard 是「机械可修」的（选项漏了/缺文字自描述版）。
    // 与其整题丢弃导致"只出1-2道"，不如花一次轻量调用把它救回来。
    // 每轮最多修 1 道，作为成本闸（避免整轮退化为逐题重生成）。
    let repairedThisRound = 0;
    async function repairCandidate(cand, hards) {
      const H = hards.join(';');
      const isOptIssue = /选项/.test(H);
      const needAlt = /无有效图形且无可用文字版/.test(H);
      if (!isOptIssue && !needAlt) return null;          // 不可机械修复 → 让上层丢弃
      if (repairedThisRound >= 1) return null;           // 本轮已修过一道，等降级链
      repairedThisRound++;
      try {
        if (isOptIssue) {
          // 从解析里回捞选项段落补进题干
          const m = String(cand.answer || '').match(/A\s*[.、．][^\n]{0,80}?D\s*[.、．][^\n]{0,80}/);
          if (m && !/选项/.test(cand.content)) {
            cand.content = cand.content.replace(/[。．.\s]*$/, ' ' + m[0]);
            const g2 = validateVariantGraded(cand, item.subject);
            if (!g2.hard.length) { console.log('[variants] repair 修好选项:', cand.content.slice(0, 40)); return cand; }
            cand.content = c.text;                        // 回滚，避免污染
          }
        }
        if (needAlt || FIG_REF_RE.test(cand.content)) {
          // 轻量调用补 textAlt（800 token / 20s）
          const rp = '请把下面这道题改写成【不依赖图形、脱离图形也能独立作答】的完整题干文字版，'
            + '把图形承载的全部条件（直角、等边、角度数、编号角、顶点位置关系）用文字完整写出。'
            + '不要输出图形，只输出 JSON：{"textAlt":"文字版题干"}\n'
            + '原题：' + cand.content;
          const raw = await callVlmEssay(rp, [], 800, 20000);
          const j = parseAiJson(raw) || {};
          const ta = fixMathTerms(String(j.textAlt || '')).text.slice(0, 3000);
          if (ta && ta.length >= 15 && !FIG_REF_RE.test(ta)) {
            cand.textAlt = ta;
            if (needAlt) cand.figure = null;                // 本来就没图；若有图则保留（soft 而已）
            const g2 = validateVariantGraded(cand, item.subject);
            if (!g2.hard.length) { console.log('[variants] repair 补好文字版:', cand.content.slice(0, 40)); return cand; }
          }
        }
      } catch (e) { console.log('[variants] repair 异常:', String(e.message || e).slice(0, 80)); }
      return null;
    }
    // —— 单轮生成 + 解析 + 清洗 + 自检（v3.1：失败自动重试 1 次，NO_KEY 除外）——
    async function genRoundOnce(mode, need, plan) {
      const raw = await callVlmEssay(buildPrompt(mode, need, plan), [], 3600, 45000); // v5.0：45s（原 40s）；max_tokens 保持 3600（count 恒为 1，一道题 3600 token 充裕，降了会加剧 JSON 截断）
      let arr = parseAiJson(raw);
      if (arr && !Array.isArray(arr) && typeof arr === 'object') { // 数组被对象包裹自动拆包
        const k = Object.keys(arr).find(key => Array.isArray(arr[key]));
        if (k) arr = arr[k];
      }
      if (!Array.isArray(arr) || !arr.length) { console.log('[variants] parse fail, mode=' + mode, String(raw).slice(0, 200)); throw new Error('AI 返回格式异常'); }
      const fps = new Set(item.variantHistory || []);
      const out = [];
      // v5.0：不再arr.slice(0, need) 硬截断——AI 多给的题是白捡的出题量，改为「够 need 就停」
      for (const v of arr) {
        if (out.length >= need) break;
        // 全字段术语清洗（残缺 token / 英文数学名词 / LaTeX 残留）
        const c = fixMathTerms(String(v.content || '').slice(0, 3000));
        const a = fixMathTerms(String(v.answer || '').slice(0, 2000));
        const e = fixMathTerms(String(v.echo || '').slice(0, 150));
        const ta = fixMathTerms(String(v.textAlt || '').slice(0, 3000));
        // v2.4：answerKey仅收 A-D 单选字母；填空/计算题的精确答案进 exactAnswer（渲染为输入框，判定走精确比对+AI 等价兜底）
        const rawAk = String(v.answerKey || '').trim().toUpperCase();
        const isChoice = /^[A-D]$/.test(rawAk);
        const cand = {
          vid: uid(),
          // v5.0：level 用 lvSpec[out.length]（原 lvSpec[i]，break 后 i 与实际位序脱钩会错位）
          level: String(v.level || lvSpec[out.length] || '基础巩固').slice(0, 10),
          content: c.text,
          answerKey: isChoice ? rawAk : '',
          exactAnswer: isChoice ? '' : rawAk.slice(0, 50),
          answer: a.text, echo: e.text, textAlt: ta.text,
          source: String(v.source || '').slice(0, 100),
          accuracy: String(v.accuracy || '').slice(0, 20),
          figure: validFigure(v.figure) ? v.figure : null,
          badge: mode === 'basic' ? 'AI 生成 · 仿真题（同考点基础题）' : 'AI 生成 · 仿真题',
          createdAt: new Date().toISOString()
        };
        // v3.3 图形几何质检：不拦截出题，问题写入 figWarn 随题下发（前端据此显示"图形可能有误"标识 + 一键切文字版）
        if (cand.figure) {
          const gerrs = figGeoCheck(cand.figure);
          if (gerrs.length) { console.log('[variants] 图形质检提示:', gerrs.join(';'), '|', cand.content.slice(0, 40)); cand.figWarn = gerrs; }
        }
        // v5.0 出题自检关卡：分级放行 —— hard 先尝试 repair 抢救，仍不行才丢；soft 一律降级为警告保留题目
        const g = validateVariantGraded(cand, item.subject);
        if (g.hard.length) {
          const fixed = await repairCandidate(cand, g.hard);
          if (!fixed) { console.log('[variants] 自检拦截:', g.hard.join(';'), '|', cand.content.slice(0, 50)); continue; }
        }
        const softAll = (g.soft || []).concat(Array.isArray(cand.figWarn) ? cand.figWarn : []);
        if (softAll.length) cand.figWarn = softAll.slice(0, 5);
        // v5.0：有警告的题必须保证有文字版兜底（实测存量中约 31% 的配图题缺 textAlt）
        if (!cand.textAlt && cand.figWarn && cand.figWarn.length && FIG_REF_RE.test(cand.content)) {
          cand.textAlt = cand.content;   // 至少题干本身可独立阅读
        }
        if (fps.has(cand.content.slice(0, 40))) { console.log('[variants] 去重拦截:', cand.content.slice(0, 40)); continue; }
        out.push(cand);
      }
      // ⑥ 验算关卡：数理化题入库前强制 AI 独立重算一遍（v5.0：不再因"无修正"弃题）
      //    v5.0 修复：原判断 `out[i].answerKey && ...` 对非选择题恒为假（answerKey 在构造时已置''），
      //    导致填空/计算题一旦验算不过必定 _drop 整题 —— 这是"只出1-2道"的头号后端原因。
      //    新策略：优先采纳修正；非选择题采纳修正解析；无修正但原解析存在则【不弃题】，
      //    清空答案走 /api/variants/judge 的 AI 判定兜底 + verifyWarn 可见警示。
      if (out.length && ['数学', '物理', '化学'].includes(item.subject)) {
        try {
          const vp = '你是严谨的初中' + item.subject + '阅卷老师。请对下面 ' + out.length + ' 道题逐题独立验算：自己重新完整算一遍，不要顺着参考答案的步骤走，重点核对数值计算、单位、以及答案与题目条件是否自洽。\n'
            + out.map((o, i) => '【第' + (i + 1) + '题】' + o.content + '\n参考答案：' + (o.answerKey || o.exactAnswer || '（见解析）') + '\n参考解析：' + o.answer).join('\n\n')
            + '\n\n只输出 JSON 数组，每题一项：{"i":题号,"ok":true或false,"answerKey":"修正后的正确选项字母（仅选择题且答案错误时填）","answer":"修正后的完整答案与解析（含步骤，仅答案错误时填）"}。答案正确就只写 {"i":..,"ok":true}。';
          const vraw = await callVlmEssay(vp, [], 2400, 30000); // v5.0：30s（原 45s）——不再弃题，不值得久等
          const vlist = parseAiJson(vraw);
          if (Array.isArray(vlist) && vlist.length) {
            for (const chk of vlist) {
              const i = (+chk.i || 0) - 1;
              if (i < 0 || i >= out.length || out[i]._drop) continue;
              if (chk.ok === false || chk.ok === 'false') {
                const fixAk = String(chk.answerKey || '').trim().toUpperCase();
                const fixAns = fixMathTerms(String(chk.answer || '')).text.slice(0, 2000);
                if (out[i].answerKey && /^[A-D]$/.test(fixAk) && fixAns) {
                  // ① 选择题拿到可信修正 → 采纳
                  out[i].answerKey = fixAk; out[i].answer = fixAns;
                  console.log('[variants] 验算修正(选择题) 第' + (i + 1) + '题 → ' + fixAk);
                } else if (fixAns) {
                  // ② 非选择题拿到修正解析 → 采纳解析，清空精确答案走 AI 判定兜底
                  out[i].answer = fixAns; out[i].exactAnswer = '';
                  out[i].verifyWarn = 'AI 独立验算给出了修正解析，已更新答案，建议对照原题自查';
                  console.log('[variants] 验算修正(非选择题) 第' + (i + 1) + '题（答案留空走AI判定兜底）');
                } else if (String(out[i].answer || '').trim()) {
                  // ③ 无修正但原解析存在 → 不再弃题：清空答案走 AI 判定 + 显著警示
                  out[i].answerKey = ''; out[i].exactAnswer = '';
                  out[i].verifyWarn = 'AI 独立验算未通过且无可信修正：答案已留空由 AI 判定兜底，请对照原题自查';
                  console.log('[variants] 验算未通过，降级为警告（不弃题） 第' + (i + 1) + '题');
                } else {
                  // ④ 唯一保留的弃用条件：题干与解析皆空，题目无内容
                  out[i]._drop = true;
                  console.log('[variants] 题干与解析皆空，弃用 第' + (i + 1) + '题');
                }
              }
            }
          }
        } catch (e) {
          console.log('[variants] 验算关卡异常（放行原题，不阻断出题）:', String(e.message || e).slice(0, 100));
        }
      }
      return out.filter(o => !o._drop);
    }
    // genRound：Plan 两段式（规划 → 出题）+ 失败重试（NO_KEY 不重试，直接抛出）
    // v3.2：限流/鉴权类失败立即抛给上层跳出降级链（不是题目难度问题，再下探 4 级纯烧 token）；
    //       网络/超时/服务端类只退避 2s 重试 1 次。
    async function genRound(mode, need) {
      const plan = await buildPlan(need);
      let lastErr;
      for (let r = 0; r < 2; r++) {
        try { return await genRoundOnce(mode, need, plan); }
        catch (e) {
          if (e.code === 'NO_KEY') throw e;
          lastErr = e;
          const k = e.kind || (/429|RateLimit|TPM|SetLimit|usage limit/i.test(String(e.message || e)) ? 'limit' : 'other');
          if (k === 'limit' || k === 'auth') throw e;        // 通道问题：立即上抛
          if (r === 0 && (k === 'network' || k === 'timeout' || k === 'server')) {
            console.log('[variants] ' + mode + ' 通道' + k + '，2 秒后重试 1 次');
            await new Promise(ok => setTimeout(ok, 2000));
          }
        }
      }
      throw lastErr;
    }
    try {
      // —— 四级降级链：full → simple → notext → basic，攒够 count 道为止；部分失败自动补 ——
      // v5.0：full/simple 各给 2 次机会（原各 1 次）。几何配图是 AI 最易失败的一环，
      // 给同一模式第二次机会比直接降级到 notext/basic（题目形态被改写、甚至无图）更划算。
      const chain = ['full', 'full', 'simple', 'simple', 'notext', 'basic'];
      let vars = [], usedMode = 'full', lastErr = '', lastKind = '', lastRetryMs = 0;
      for (const mode of chain) {
        if (vars.length >= count) break;
        usedMode = mode;
        try {
          const got = await genRound(mode, count - vars.length);
          vars = vars.concat(got);
        } catch (e) {
          lastErr = String(e.message || e);
          if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
          lastKind = e.kind || (/429|RateLimit|TPM|SetLimit|usage limit/i.test(lastErr) ? 'limit' : '');
          if (e.retryAfterMs) lastRetryMs = e.retryAfterMs;
          console.log('[variants] 降级链 ' + mode + ' 失败(' + (lastKind || 'gen') + '):', lastErr.slice(0, 120));
          // 通道问题（限流/鉴权）与题目难度无关：立即停止下探，省 token
          if (lastKind === 'limit' || lastKind === 'auth') break;
        }
      }
      if (!vars.length) {
        // 最终兜底：不返回空白，明确告知并保留重试（绝不提示"保存成功"）
        const isLimit = lastKind === 'limit' || /429|RateLimit|TPM|SetLimit|usage limit/i.test(lastErr || '');
        const limitTip = isLimit ? '。AI 通道触发限流或额度已用尽：额度恢复后会自动恢复正常，稍等几分钟点「重试」即可；若持续失败，请家长在教练室检查 AI 通道额度或更换模型配置' : '';
        return send(res, 200, {
          ok: false,
          error: '这道题暂时没出好（' + (lastErr || '生成失败').slice(0, 80) + '），请点「重试」再来一次' + limitTip + '。出题与 L1-L5 讲解、费曼模式相互独立，任何时候都可以直接出题。',
          failKind: isLimit ? 'limit' : (lastErr.includes('格式') ? 'format' : 'gen'),
          retryAfterMs: isLimit ? (lastRetryMs || 60000) : undefined
        });
      }
      // v3：写入时基于最新的 item.variants 合并（前端并行逐题请求时避免互相覆盖）
      item.variants = (Array.isArray(item.variants) ? item.variants : []).concat(vars).slice(-30);
      item.variantHistory = (item.variantHistory || []).concat(vars.map(v => v.content.slice(0, 40))).slice(-60);
      save(true);
      // 保存后回读校验：确认变式题已真正落库，内容与返回一致
      const saved = (item.variants || []).filter(x => vars.some(v => v.vid === x.vid));
      if (saved.length !== vars.length || saved.some(x => !x.content || x.content.length < 15)) {
        console.error('[variants] 回读校验失败', item.id);
        return send(res, 200, { ok: false, error: '保存校验未通过，请点「重试」再来一次' });
      }
      const notes = [];
      if (usedMode === 'notext') notes.push('图形题已改为文字自描述版');
      if (usedMode === 'basic') notes.push('本题为同考点基础题');
      // v5.0：随响应回传 soft 警告汇总，前端可据此提示"本题配图已自动调整/可手动补图"
      const warn = [];
      for (const x of saved) {
        if (Array.isArray(x.figWarn) && x.figWarn.length) warn.push(x.figWarn.join('；'));
        if (x.verifyWarn) warn.push(x.verifyWarn);
      }
      send(res, 200, { ok: true, variants: saved, degraded: usedMode !== 'full', degradeNote: notes.join('；'), mode: usedMode, warn: warn.slice(0, 5) });
    } catch (e) {
      if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
      send(res, 200, { ok: false, error: String(e.message || e).slice(0, 300) });
    }
  },
  // 举一反三：单题补图（v5.0 新增）——只针对指定 vid 重出一份 figure + textAlt，**不重出题**
  //   解决：降级链 notext 曾明令禁图 / 图形数据异常 / 用户想换成更清晰的配图
  'POST /api/variants/figure': async (req, res, b, q, user) => {
    const item = db.questions.find(x => x.id === String(b.id || '') && (x.userId === user.id || user.role === 'admin'));
    if (!item) return send(res, 404, { error: '题目不存在' });
    const vid = String(b.vid || '');
    const idx = (item.variants || []).findIndex(x => x.vid === vid);
    if (idx < 0) return send(res, 404, { error: '这条练习题不存在' });
    const v = item.variants[idx];
    // 幂等闸：已有能渲染的图不重复烧 token（force=true 时强制重出）
    if (validFigure(v.figure) && !b.force) {
      return send(res, 200, { ok: true, figure: v.figure, textAlt: v.textAlt, figWarn: v.figWarn || [], skipped: '已有有效图形' });
    }
    // 限流熔断窗口内直接快速失败（复用出题路由的写法）
    const _h = refresh.aiHealth && refresh.aiHealth();
    if (_h && _h.kind === 'limit' && Date.now() < (_h.until || 0)) {
      const ms = Math.min(60000, _h.until - Date.now());
      return send(res, 200, { ok: false, failKind: 'limit', retryAfterMs: ms, error: 'AI 通道限流中，约 ' + Math.ceil(ms / 1000) + ' 秒后可重试补图' });
    }
    try {
      const subj = SUBJ_GEN[item.subject] || SUBJ_GEN['数学'];
      const prompt = '你是初中' + item.subject + '命题老师。请为下面这道题补一份【图形规格 JSON】和【文字自描述版题干】。\n'
        + '考点【' + item.knowledgePoint + '】，题型' + item.qtype + '：' + (v.content || '') + '\n'
        + (v.textAlt ? '已有文字版（若已够用可原样返回）：' + v.textAlt + '\n' : '')
        + '配图规格规则：' + FIG_SPEC_DOC + '\n本题科可用图形类型：' + subj.figs + '。\n'
        + 'textAlt 必须把图形承载的全部条件（直角/等边/角度数/编号角/顶点位置关系）在文字里写全，保证脱离图形也能独立作答；图与文字不得矛盾。\n'
        + '只输出 JSON（不要 markdown 围栏）：{"figure":图形规格对象,"textAlt":"文字版完整题干"}';
      const raw = await callVlmEssay(prompt, [], 2000, 40000);
      const j = parseAiJson(raw) || {};
      const fig = validFigure(j.figure) ? j.figure : null;
      const ta = fixMathTerms(String(j.textAlt || '')).text.slice(0, 3000);
      if (!fig && !(ta && ta.length >= 15)) {
        return send(res, 200, { ok: false, error: 'AI 未能补出有效图形或文字版，请稍后重试' });
      }
      // 补图只取 soft 警告，绝不因"图字母不一致"等把用户的补图请求判死
      const g = validateVariantGraded({ content: v.content, textAlt: ta || v.textAlt, figure: fig, answerKey: v.answerKey }, item.subject);
      v.figure = fig;
      v.textAlt = ta || v.textAlt || '';
      delete v.figWarn;
      v.figWarn = (g.soft || []).slice(0, 5);   // 清旧警告再写新的
      delete v.verifyWarn;
      save(true);
      const back = item.variants[idx] || {};
      if (!!back.figure !== !!fig) return send(res, 200, { ok: false, error: '补图保存校验未通过，请重试' });
      console.log('[variants] 补图成功', vid, '| soft:', (back.figWarn || []).join('；') || '无');
      send(res, 200, { ok: true, figure: back.figure, textAlt: back.textAlt, figWarn: back.figWarn || [], vid });
    } catch (e) {
      if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
      send(res, 200, { ok: false, error: String(e.message || e).slice(0, 200), failKind: (e.kind === 'limit' || e.kind === 'auth') ? e.kind : '' });
    }
  },
  // 举一反三：删除单条练习题（v2.4 补：历史出错的题目此前无删除入口，只能靠"换一批"越积越多）
  'POST /api/variants/delete': async (req, res, b, q, user) => {
    const item = db.questions.find(x => x.id === String(b.id || '') && (x.userId === user.id || user.role === 'admin'));
    if (!item) return send(res, 404, { error: '题目不存在' });
    const vid = String(b.vid || '');
    const before = (item.variants || []).length;
    item.variants = (item.variants || []).filter(x => x.vid !== vid);
    if (item.variants.length === before) return send(res, 404, { error: '这条练习题不存在或已删除' });
    save(true);
    if ((item.variants || []).some(x => x.vid === vid)) return send(res, 500, { error: '删除校验未通过，请重试' });
    send(res, 200, { ok: true, left: item.variants.length });
  },
  // 举一反三作答判定：选择题比对 answerKey；非选择题 AI 判定
  'POST /api/variants/judge': async (req, res, b, q, user) => {
    const item = db.questions.find(x => x.id === String(b.id || '') && (x.userId === user.id || user.role === 'admin'));
    if (!item) return send(res, 404, { error: '题目不存在' });
    const v = (item.variants || []).find(x => x.vid === String(b.vid || ''));
    if (!v) return send(res, 404, { error: '变式题不存在' });
    const ua = String(b.userAnswer || '').trim();
    if (!ua) return send(res, 400, { error: '请先作答再提交' });
    if (v.answerKey) {
      const correct = ua.toUpperCase() === v.answerKey;
      return send(res, 200, { ok: true, correct, comment: correct ? '回答正确！' : '正确答案是 ' + v.answerKey + '，对照解析找一找哪一步出了问题。' });
    }
    // v2.4：填空/计算题精确答案——规范化后数值等价直接判对；不等价不直接判错（形式可能不同），继续走 AI 等价判定
    if (v.exactAnswer && ansKey(ua) === ansKey(v.exactAnswer)) {
      return send(res, 200, { ok: true, correct: true, comment: '回答正确！' });
    }
    const prompt = '你是一位初中' + item.subject + '老师。请判定学生作答是否正确（允许等价表述、计算结果相同即算对）。\n'
      + '题目：' + v.content + '\n参考答案：' + v.answer + '\n学生作答：' + ua + '\n'
      + '只输出 JSON：{"correct": true或false, "comment": "一句话点评（错的话指出关键问题）"}';
    try {
      const raw = await callVlmEssay(prompt, [], 600);
      const j = parseAiJson(raw);
      if (!j || typeof j.correct !== 'boolean') throw new Error('判定失败，请重试');
      send(res, 200, { ok: true, correct: j.correct, comment: String(j.comment || '').slice(0, 200) });
    } catch (e) {
      if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
      send(res, 200, { ok: false, error: String(e.message || e).slice(0, 300) });
    }
  },
  // 举一反三练习记录：判定后登记，用于掌握度统计 / 连续答对过关 / 家长端练习量正确率
  'POST /api/practice': async (req, res, b, q, user) => {
    const item = db.questions.find(x => x.id === String(b.qid || '') && (x.userId === user.id || user.role === 'admin'));
    if (!item) return send(res, 404, { error: '题目不存在' });
    if (!Array.isArray(db.practiceLog)) db.practiceLog = [];
    db.practiceLog.push({
      id: uid(), userId: item.userId, qid: item.id, vid: String(b.vid || ''),
      kp: item.knowledgePoint, subject: item.subject,
      correct: !!b.correct, date: today(), ts: new Date().toISOString()
    });
    if (db.practiceLog.length > 2000) db.practiceLog = db.practiceLog.slice(-2000);
    checkin(item.userId); save();
    // 连续答对统计（同知识点最近记录）
    const kpLogs = db.practiceLog.filter(p => p.userId === item.userId && p.kp === item.knowledgePoint);
    let streak = 0;
    for (let i = kpLogs.length - 1; i >= 0; i--) { if (kpLogs[i].correct) streak++; else break; }
    send(res, 200, { ok: true, kpTotal: kpLogs.length, kpCorrect: kpLogs.filter(p => p.correct).length, streak, passed: streak >= 3 });
  },
  // ==================== 费曼模式·讲给 AI 听（v2.2 BUG-2：解法正确性判定，不再做关键词覆盖度比对） ====================
  // 评判范式：转写纠错 → 解法识别 → 分步正确性 → 结论等价性 → 综合评分；硬性规则"解法与标准答案不同绝不扣分"
  'POST /api/feynman/judge': async (req, res, b, q, user) => {
    const item = db.questions.find(x => x.id === String(b.id || '') && (x.userId === user.id || user.role === 'admin'));
    if (!item) return send(res, 404, { error: '题目不存在' });
    const owner = db.users.find(u => u.id === item.userId) || user;
    let text = String(b.text || '').trim();
    if (text.length < 10) return send(res, 400, { error: '讲解太短啦，至少讲两三句话' });
    // ① 数学 ASR 纠错词典（只修明确的听写错误，不把正常词改乱）
    const ASR_SAFE = [[/跟好|根好|更号|跟号/g, '根号'], [/萨斯/g, 'SAS'], [/艾克斯/g, 'x'], [/(?<![\u4e00-\u9fa5])派(?![\u4e00-\u9fa5])/g, 'π']];
    ASR_SAFE.forEach(([re, rep]) => { text = text.replace(re, rep); });
    const f2 = fixMathTerms(text); text = f2.text; // 同样清一遍残缺 token
    // ② 识别文本读不通（ASR 严重失真）→ 提示重说，不判错
    const meaningful = (text.match(/[\u4e00-\u9fa5a-zA-Z0-9]/g) || []).length;
    if (meaningful < text.length * 0.35 || meaningful < 8) {
      return send(res, 200, { ok: true, unclear: true, message: '没听清这段讲解（识别文本读不通），请重说一遍，或直接在文本框里手动修改后再评判。', transcript: text });
    }
    // ③ 多解法库（懒生成：第一次评判时若无则现场生成，缓存到题目上）
    if (!Array.isArray(item.solutionLibrary) || !item.solutionLibrary.length) {
      try {
        const sp = '你是一位初中' + item.subject + '名师。请为下面这道题给出 2-3 种不同解法（标准解法 + 至少 1 种常见替代解法，如几何题给"全等判定法"和"坐标法/面积法"，方程题给"公式法"和"因式分解法"）。\n'
          + '题目：' + (item.content || '') + '\n参考答案：' + (item.answer || '（无）') + '\n'
          + '只输出 JSON 数组：[{"name":"解法名称","outline":"关键思路 2-3 步，每步一句话"}]';
        const sj = parseAiJson(await callVlmEssay(sp, [], 1200, 60000));
        if (Array.isArray(sj) && sj.length) { item.solutionLibrary = sj.slice(0, 3).map(s => ({ name: String(s.name || '').slice(0, 40), outline: String(s.outline || '').slice(0, 400) })); }
      } catch (e) { console.log('[feynman] 解法库生成失败(不阻断评判):', String(e.message || e).slice(0, 80)); }
    }
    // ④ 评判 prompt（v2.2 评分规则写死）
    const isAppeal = !!b.appeal;
    const prompt = '你是一位初中' + item.subject + '特级教师，正在评判一名' + (owner.grade || '初中') + '学生"讲题"的讲解录音转写稿。'
      + (isAppeal ? '【本次为申诉复核】学生对上次评判不服，请以更严格的"解法正确性判定"重新审视，并结合学生的补充说明。学生补充说明：' + String(b.appealNote || '（无）') + '\n' : '\n')
      + '【核心原则】你评判的是学生讲解的数学正确性，不是他讲得是否与标准答案一字不差。学生可能使用与标准答案不同的解法（不同定理、不同思路、不同顺序），只要逻辑自洽、关键步骤成立、最终结论与正确答案等价，一律判为正确并给 85 分以上。\n'
      + '【绝对禁止的扣分项】解法与标准答案不同；步骤顺序不同；用的定理/方法更高级或更基础；口语化表达（"然后把这个移到那边"）；跳了显然步骤。\n'
      + '【等价性判定】数值相等、表达式化简等价（√8=2√2、(x-1)(x-2)=x²-3x+2、30°=π/6）、几何不同判定定理得出同一结论，均视为结论正确。\n'
      + '【题目】' + (item.content || '') + '\n【正确答案】' + (item.answer || '（未录入）') + '\n'
      + (item.solutionLibrary && item.solutionLibrary.length ? '【参考解法库（不限于此，学生用库外解法只要自洽同样判对）】\n' + item.solutionLibrary.map((s, i) => '解法' + (i + 1) + '·' + s.name + '：' + s.outline).join('\n') + '\n' : '')
      + '【学生讲解转写稿】' + text + '\n'
      + '【评分维度（100 分制）】结论正确性 40 分（最终答案与正确答案等价即满分）；关键步骤正确且完整 30 分（关键推理成立即满分，跳了显然步骤最多扣 5）；逻辑连贯性 15 分；表达清晰度 10 分（口语化、顺序不同不扣分，含糊到无法理解才扣）；术语规范 5 分（叫错名称但用对意思最多扣 2）。\n'
      + '【分数下限】结论正确 + 关键步骤正确 → 总分不低于 85；结论正确但步骤有跳步/表达乱 → 80-89；部分正确 → 50-79 并指出卡在哪一步；结论错误 → 指出错在第几步、给出正确思路，不笼统打低分。\n'
      + '若判定为错误，必须指出具体错在第几步、为什么错，不能只说"与标准答案不符"。\n'
      + '只输出合法 JSON（不要 markdown 代码围栏）：{"verdict":"correct/partial/wrong","score":0-100的整数,"method":"识别到的学生解法名称（如 面积法/坐标法/因式分解法）","dims":{"conclusion":0-40,"steps":0-30,"logic":0-15,"expression":0-10,"terms":0-5},"stepFeedback":[{"step":"第几步/哪个环节","ok":true或false,"note":"一句话判定说明"}],"strengths":["亮点1","亮点2"],"suggestion":"给学生的一段反馈（80字内，语气温和鼓励）","correctIdea":"若判错：错在第几步+正确思路（判对则为空字符串）"}';
    try {
      const raw = await callVlmEssay(prompt, [], 1600, 90000);
      const j = parseAiJson(raw);
      if (!j || !['correct', 'partial', 'wrong'].includes(j.verdict)) throw new Error('AI 评判返回格式异常，请重试');
      // ⑤ 分数下限服务端强制（规则写死，不信任模型自觉）
      let score = Math.max(0, Math.min(100, Math.round(+j.score || 0)));
      if (j.verdict === 'correct') score = Math.max(score, 85);
      else if (j.verdict === 'partial') score = Math.max(50, Math.min(79, score));
      else score = Math.min(score, 69);
      const rec = {
        id: uid(), userId: item.userId, qid: item.id, subject: item.subject, kp: item.knowledgePoint,
        transcript: text.slice(0, 3000), verdict: j.verdict, score,
        method: String(j.method || '').slice(0, 40), dims: j.dims || {},
        appealed: isAppeal, revised: isAppeal, // 申诉复核结论即复核结论
        at: new Date().toISOString()
      };
      if (!Array.isArray(db.feynmanLog)) db.feynmanLog = [];
      // 申诉复核：改判回写该生该题最近一次记录
      if (isAppeal) {
        const last = [...db.feynmanLog].reverse().find(r => r.qid === item.id && r.userId === item.userId);
        if (last) { last.revised = true; last.revisedScore = score; last.revisedVerdict = j.verdict; last.revisedAt = rec.at; }
      }
      db.feynmanLog.push(rec);
      if (db.feynmanLog.length > 1000) db.feynmanLog = db.feynmanLog.slice(-1000);
      save(true);
      send(res, 200, {
        ok: true, verdict: j.verdict, score, method: rec.method, dims: j.dims || {},
        stepFeedback: Array.isArray(j.stepFeedback) ? j.stepFeedback.slice(0, 8).map(s => ({ step: String(s.step || '').slice(0, 60), ok: !!s.ok, note: String(s.note || '').slice(0, 120) })) : [],
        strengths: Array.isArray(j.strengths) ? j.strengths.slice(0, 4).map(s => String(s).slice(0, 100)) : [],
        suggestion: String(j.suggestion || '').slice(0, 300),
        correctIdea: String(j.correctIdea || '').slice(0, 400),
        transcript: text, appealed: isAppeal,
        solutionLibrary: item.solutionLibrary || []
      });
    } catch (e) {
      if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
      send(res, 200, { ok: false, error: String(e.message || e).slice(0, 300) });
    }
  },
  // 费曼讲解记录：学生查自己的；家长(admin)可查两个孩子的低分(<80)记录并人工改分
  'GET /api/feynman/log': async (req, res, b, q, user) => {
    const uid_ = user.role === 'admin' && q.get('userId') ? String(q.get('userId')) : user.id;
    let logs = (db.feynmanLog || []).filter(r => r.userId === uid_);
    if (q.get('low')) logs = logs.filter(r => (r.revised ? (r.revisedScore ?? r.score) : r.score) < 80);
    send(res, 200, logs.slice(-100).reverse());
  },
  'PUT /api/feynman/log': async (req, res, b, q, user) => {
    if (user.role !== 'admin') return send(res, 403, { error: '仅家长可人工改分' });
    const rec = (db.feynmanLog || []).find(r => r.id === q.get('id'));
    if (!rec) return send(res, 404, { error: '记录不存在' });
    const ns = Math.max(0, Math.min(100, Math.round(+b.score)));
    rec.revised = true; rec.revisedScore = ns;
    if (b.verdict && ['correct', 'partial', 'wrong'].includes(b.verdict)) rec.revisedVerdict = b.verdict;
    rec.revisedBy = user.name; rec.revisedAt = new Date().toISOString();
    save(true);
    send(res, 200, { ok: true, score: ns });
  },
  // ==================== 中学生模拟实验（PhET 工具箱）v2 ====================
  // 设计边界（重要）：
  //  ① 完全解绑错题——不读取错题、不生成任务、不判对错、不强制回填
  //  ② 使用 PhET 免费版（无账号、无数据回传）。平台侧只记录「本地行为」：收藏了哪个、最近打开过哪个
  //  ③ 任何位置都不得声称采集到学生在 PhET 内的操作数据（PhET 免费版拿不到，需 PhET-iO 付费授权）
  //  ④ CC-BY-4.0 强制署名：前端每个仿真加载时渲染 (名称) by PhET Interactive Simulations, University of Colorado Boulder
  // 映射表来源：tools/phet_probe*.js 于 2026.10.05 逐条实测（HTTP 200 + 中文 title + X-Frame-Options 允许嵌入）
  'GET /api/lab/sims': async (req, res, b, q, user) => {
    const includeHidden = user.role === 'admin' && q.get('all') === '1';
    const sims = phetSims().filter(s => includeHidden || s.status === 'ok');
    send(res, 200, {
      sims,
      stats: {
        total: phetSims().length,
        ok: phetSims().filter(s => s.status === 'ok').length,
        pending: phetSims().filter(s => s.status !== 'ok').length,
        allSite: PHET_SITE
      }
    });
  },
  // 我的收藏 / 最近玩过（ayao 与 atong 数据隔离；家长可查两人）
  'GET /api/lab/mine': async (req, res, b, q, user) => {
    send(res, 200, labStateFor(user, q.get('userId')));
  },
  'POST /api/lab/fav': async (req, res, b, q, user) => {
    const slug = String(b.slug || '').trim();
    if (!slug) return send(res, 400, { error: '缺少 slug' });
    const sim = phetSims().find(s => s.slug === slug);
    if (!sim) return send(res, 404, { error: '仿真不存在' });
    if (!db.labFavs || typeof db.labFavs !== 'object' || Array.isArray(db.labFavs)) db.labFavs = {};
    // 不可变更新：始终基于当前值构造新数组后整体替换，避免任何引用/并发歧义
    const cur = Array.isArray(db.labFavs[user.id]) ? db.labFavs[user.id].slice() : [];
    const i = cur.indexOf(slug);
    if (b.fav === false || b.fav === 0) { if (i >= 0) cur.splice(i, 1); }
    else if (i < 0) cur.unshift(slug);
    db.labFavs[user.id] = cur;
    save();
    send(res, 200, { ok: true, favs: cur, count: cur.length });
  },
  'POST /api/lab/recent': async (req, res, b, q, user) => {
    const slug = String(b.slug || '').trim();
    if (!slug) return send(res, 400, { error: '缺少 slug' });
    if (!phetSims().some(s => s.slug === slug)) return send(res, 404, { error: '仿真不存在' });
    if (!db.labRecent || typeof db.labRecent !== 'object' || Array.isArray(db.labRecent)) db.labRecent = {};
    const arr = Array.isArray(db.labRecent[user.id]) ? db.labRecent[user.id].slice() : [];
    const i = arr.indexOf(slug);
    if (i >= 0) arr.splice(i, 1);
    arr.unshift(slug);
    if (arr.length > 30) arr.length = 30;
    db.labRecent[user.id] = arr;
    save();
    send(res, 200, { ok: true, recent: arr });
  },
  // 使用指南弹窗状态（每个账号独立记忆「已关闭」）
  'POST /api/lab/guide': async (req, res, b, q, user) => {
    if (!db.labGuide) db.labGuide = {};
    const key = b.closed === false ? 'open' : 'closed';
    db.labGuide[user.id] = key;
    save();
    send(res, 200, { ok: true, state: key });
  },
  // 管理员维护映射表：改说明 / 改标签 / 隐藏 / 标记待修正
  'POST /api/lab/sim-update': async (req, res, b, q, user) => {
    if (user.role !== 'admin') return send(res, 403, { error: '仅家长账号可维护仿真列表' });
    const slug = String(b.slug || '');
    const all = phetSims();
    const i = all.findIndex(s => s.slug === slug);
    if (i < 0) return send(res, 404, { error: '仿真不存在' });
    const s = all[i];
    if (b.desc !== undefined) s.desc = String(b.desc).slice(0, 200);
    if (b.en !== undefined) s.en = String(b.en).slice(0, 120);
    if (b.status !== undefined) s.status = ['ok', 'pending', 'hidden'].includes(b.status) ? b.status : s.status;
    if (Array.isArray(b.grades)) s.grades = b.grades.filter(x => ['初二', '初三'].includes(x));
    if (b.chapter !== undefined) s.chapter = String(b.chapter).slice(0, 40);
    persistPhet();
    send(res, 200, { ok: true, sim: s });
  },
  // 管理员新增自定义仿真（仅链接与嵌入，不二次分发本体）
  'POST /api/lab/sim-add': async (req, res, b, q, user) => {
    if (user.role !== 'admin') return send(res, 403, { error: '仅家长账号可添加仿真' });
    const slug = String(b.slug || '').trim();
    if (!/^[a-z0-9][a-z0-9-]{1,48}$/.test(slug)) return send(res, 400, { error: 'slug 格式不正确（小写字母、数字、连字符）' });
    if (phetSims().some(s => s.slug === slug)) return send(res, 400, { error: '该 slug 已存在' });
    const url = String(b.url || '').trim() || (`https://phet.colorado.edu/sims/html/${slug}/latest/${slug}_zh_CN.html`);
    if (!/^https:\/\/phet\.colorado\.edu\//.test(url)) return send(res, 400, { error: '仅允许 phet.colorado.edu 官方链接（合规要求：不二次分发本体）' });
    if (!/(_zh_CN|_all)\.html$/.test(url)) return send(res, 400, { error: '链接必须以 _zh_CN.html 结尾（中文优先）' });
    phetSims().push({
      slug,
      en: String(b.en || slug).slice(0, 120),
      cn: String(b.cn || '').slice(0, 80) || slug,
      desc: String(b.desc || '').slice(0, 200),
      subject: String(b.subject || '物理').slice(0, 20),
      grades: Array.isArray(b.grades) ? b.grades.filter(x => ['初二', '初三'].includes(x)) : ['初二'],
      chapter: String(b.chapter || '').slice(0, 40),
      url,
      embeddable: true,
      status: 'ok',
      addedAt: new Date().toISOString().slice(0, 10),
      addedBy: 'admin'
    });
    persistPhet();
    send(res, 200, { ok: true, count: phetSims().length });
  },
  // 用途：重新发布会用本地目录覆盖云端数据，发布前先backup、发布后 restore，保证线上数据不丢
  // ---------- 「刷新」栏目 v2.0（每日资讯卡片：今日 / 触发 / 归档 / 状态）----------
  'GET /api/refresh/today': async (req, res) => { send(res, 200, refresh.viewToday()); },
  'POST /api/refresh/trigger-daily': async (req, res, b) => {
    const r = refresh.ensureDaily({ force: !!(b && b.force), date: (b && b.date) || undefined, upgrade: !!(b && b.upgrade) });
    if (r.promise) r.promise.catch(() => {});   // 异步执行，绝不阻塞请求
    send(res, 200, { ok: true, started: !!r.started, skipped: !!r.skipped, reason: r.reason || '', date: r.date, upgraded: r.upgraded || 0 });
  },
  // v3.2 自愈：手动触发「就地升级」——把当日素材卡重新过一遍 AI 改写（额度恢复后把降级卡片刷回正常态）
  'POST /api/refresh/upgrade': async (req, res, b) => {
    const r = refresh.upgradeDaily({ force: !!(b && b.force), date: (b && b.date) || undefined });
    if (r.promise) r.promise.catch(() => {});
    send(res, 200, { ok: true, started: !!r.started, skipped: !!r.skipped, reason: r.reason || '', kind: r.kind || '', targets: r.targets || 0, retryAfterMs: r.retryAfterMs || 0, date: r.date });
  },
  'GET /api/refresh/archive': async (req, res, b, q) => { send(res, 200, refresh.viewArchive((q.get('date') || '').trim())); },
  'GET /api/refresh/status': async (req, res) => { send(res, 200, refresh.status()); },

  'GET /api/backup': async (req, res, b, q, user) => {
    if (user.role !== 'admin') return send(res, 403, { error: '仅家长账号可备份' });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': "attachment; filename=\"cuotipu_backup_" + today() + ".json\"" });
    res.end(JSON.stringify(db));
  },
  'POST /api/restore': async (req, res, b, q, user) => {
    if (user.role !== 'admin') return send(res, 403, { error: '仅家长账号可恢复' });
    const d = b && b.data;
    if (!d || !Array.isArray(d.users) || !Array.isArray(d.questions)) return send(res, 400, { error: '备份数据格式不正确' });
    db = d;
    if (!Array.isArray(db.essays)) db.essays = [];
    if (!Array.isArray(db.practiceLog)) db.practiceLog = [];
    if (!Array.isArray(db.feynmanLog)) db.feynmanLog = [];
    if (!Array.isArray(db.goals)) db.goals = [];
    if (!Array.isArray(db.checkins)) db.checkins = [];
    if (!Array.isArray(db.pointsLog)) db.pointsLog = [];
    if (!Array.isArray(db.trash)) db.trash = [];
    save(true);
    // 清理指向不存在账号的孤儿 session
    const valid = new Map();
    for (const [t, uid_] of sessions) if (db.users.find(u => u.id === uid_)) valid.set(t, uid_);
    sessions = valid; persistSessions();
    send(res, 200, { ok: true, users: db.users.length, questions: db.questions.length, essays: db.essays.length });
  },
  // 2026-12-03 试卷资料库：上传的 PDF 自动归档，含日期与删除键
  'GET /api/archive': async (req, res, b, q, user) => {
    if (user.role !== 'admin') return send(res, 403, { error: '仅家长账号可管理' });
    if (q.get('id')) {
      const p = (db.pdfs || []).find(x => x.id === q.get('id'));
      return send(res, 200, p ? { id: p.id, name: p.name, dataUrl: p.dataUrl, kind: p.kind || 'pdf', text: p.text || '' } : { error: '未找到' });
    }
    send(res, 200, { items: (db.pdfs || []).map(p => ({ id: p.id, name: p.name, date: p.date, size: p.size, kind: p.kind || 'pdf', hasText: !!p.text })) });
  },
  'POST /api/archive': async (req, res, b, q, user) => {
    if (user.role !== 'admin') return send(res, 403, { error: '仅家长账号可管理' });
    const name = String(b.name || '').slice(0, 200);
    const dataUrl = String(b.dataUrl || '');
    if (!name || !dataUrl) return send(res, 400, { error: '参数缺失' });
    if (dataUrl.length > 14000000) return send(res, 400, { error: '文件过大（上限约 10MB）' });
    if (!Array.isArray(db.pdfs)) db.pdfs = [];
    const ALLOW = ['image', 'pdf', 'doc', 'ppt', 'xls', 'file'];
    let kind = ALLOW.includes(b.kind) ? b.kind : (/^data:image\//.test(dataUrl) ? 'image' : 'pdf');
    const text = String(b.text || '').slice(0, 20000);
    db.pdfs.unshift({ id: uid(), name, dataUrl, kind, text, size: Math.round(dataUrl.length * 0.75), date: today() });
    if (db.pdfs.length > 60) db.pdfs = db.pdfs.slice(0, 60); // 最多 60 份，最早的自动淘汰
    save(true);
    send(res, 200, { ok: true, count: db.pdfs.length });
  },
  'DELETE /api/archive': async (req, res, b, q, user) => {
    if (user.role !== 'admin') return send(res, 403, { error: '仅家长账号可管理' });
    const id = q.get('id');
    db.pdfs = (db.pdfs || []).filter(p => p.id !== id);
    save(true);
    send(res, 200, { ok: true });
  },
  // 2026-12-04 新增：文件流直出，供浏览器内联预览（PDF 用内置阅读器、图片用 img）
  // 注意：iframe/img 无法带 X-Token 头，故支持 ?token= 查询参数，仅用于本只读接口
  'GET /api/archive/file': async (req, res, b, q, user) => {
    if (user.role !== 'admin') return send(res, 403, { error: '仅家长账号可查看' });
    const p = (db.pdfs || []).find(x => x.id === q.get('id'));
    if (!p) return send(res, 404, { error: '未找到' });
    const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(p.dataUrl || '');
    if (!m) return send(res, 400, { error: '文件数据异常' });
    const mime = m[1] || 'application/octet-stream';
    const buf = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8');
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': buf.length,
      'Content-Disposition': 'inline; filename="' + encodeURIComponent(p.name || 'file') + '"',
      'Cache-Control': 'private, max-age=600'
    });
    res.end(buf);
  }
};

// ---------- 服务器 ----------
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    const pathname = u.pathname;
    // 「刷新」内部任务接口（不对外暴露：必须是已登录家长账号）
    if (pathname === '/internal/fetch-daily') {
      const uu = auth(req);
      if (!uu || uu.role !== 'admin') return send(res, 403, { error: 'forbidden' });
      const bd = await readBody(req);
      const useUpgrade = !!(bd && bd.upgrade);
      const r = useUpgrade
        ? refresh.upgradeDaily({ force: true, date: (bd && bd.date) || undefined })
        : refresh.ensureDaily({ force: true, date: (bd && bd.date) || undefined });
      if (r.promise) r.promise.catch(() => {});
      return send(res, 200, { ok: true, started: !!r.started, skipped: !!r.skipped, reason: r.reason || '', upgraded: r.upgraded || 0, date: r.date });
    }
    if (pathname.startsWith('/api/')) {
      const key = req.method + ' ' + pathname;
      const handler = routes[key];
      if (!handler) return send(res, 404, { error: '接口不存在: ' + key });
      if (pathname !== '/api/login') {
        let user = auth(req);
        // 2026-12-04：文件流预览供 iframe/img 内联使用，无法带 X-Token，允许 ?token= 传入
        if (!user && pathname === '/api/archive/file') {
          const qt = u.searchParams.get('token');
          const uid_ = qt && sessions.get(qt);
          if (uid_) user = db.users.find(x => x.id === uid_) || null;
        }
        if (!user) return send(res, 401, { error: '请先登录' });
        const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await readBody(req);
        return Promise.resolve(handler(req, res, body, u.searchParams, user)).catch(e => send(res, 500, { error: String(e.message || e) }));
      }
      return Promise.resolve(handler(req, res, await readBody(req), u.searchParams, null)).catch(e => send(res, 500, { error: String(e.message || e) }));
    }
    // 静态文件
    let fp = path.normalize(path.join(PUB, pathname === '/' ? 'index.html' : pathname));
    if (!fp.startsWith(PUB)) return send(res, 403, 'forbidden', 'text/plain');
    fs.readFile(fp, (err, data) => {
      if (err) return send(res, 404, 'not found', 'text/plain');
      send(res, 200, data, MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream');
    });
  } catch (e) {
    send(res, 500, { error: String(e.message || e) });
  }
});
// 回归测试可 require 本文件取内部函数（不启动服务）；直接 node server.js 才监听端口
if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => console.log('桃花岛-逍遥错题铺 running at http://localhost:' + PORT));
  // v3.2 自愈后台看守：每 10 分钟探测一次 AI 通道；额度恢复后自动把当日素材卡升级为 AI 改写版。
  // 只在主进程启动（require 用于回归测试时不启定时器，避免测试进程不退出）。
  try { refresh.startWatchdog({ intervalMs: 10 * 60 * 1000 }); } catch (e) { console.error('[refresh] watchdog 启动失败:', e && e.message); }
  // v4.0 周期调度器：每 2 小时自动换新一批（每 60 秒 tick 检查一次，条件满足才起一轮）
  try { refresh.startScheduler({ intervalMs: 60 * 1000 }); } catch (e) { console.error('[refresh] scheduler 启动失败:', e && e.message); }
}
module.exports = { validateVariant, fixMathTerms, parseAiJson, validFigure, figGeoCheck, ansKey, figLabels, classifyAiError, arkError, getDb: () => db };
