// 桃花岛-逍遥「错题铺」 后端服务（零依赖 Node 原生 HTTP）
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

// 全局兜底：云端沙箱环境下任何未捕获异常都不允许杀死进程（否则全线 502）
process.on('uncaughtException', e => console.error('[uncaught]', e && e.message));
process.on('unhandledRejection', e => console.error('[unhandled]', e && e.message));

const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const PORT = process.env.PORT || 8899;

// 数据文件：优先项目目录，目录只读时（云端沙箱常见）自动降级到系统临时目录
let DB_FILE = path.join(ROOT, 'data.json');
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
// 初始账号（含真实姓名、学校、密码）外置到 seed.local.json，该文件已被 .gitignore 排除。
// 代码库内不保留任何真实凭据与个人信息；文件缺失时初始账号为空，不影响已有 data.json 的运行。
function seedUsers() {
  try {
    const p = path.join(__dirname, 'seed.local.json');
    if (!fs.existsSync(p)) return [];
    const arr = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    console.error('[seed] 读取 seed.local.json 失败:', e && e.message);
    return [];
  }
}
function seed() {
  return {
    users: seedUsers(),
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
  // 回收站自动清理：超过 30 天的彻底移除
  const cutoff = Date.now() - 30 * 864e5;
  const before = db.trash.length;
  db.trash = db.trash.filter(t => new Date(t.deletedAt || 0).getTime() > cutoff);
  if (db.trash.length !== before) persist();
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
      throw new Error('VLM API ' + resp.status + ': ' + t.slice(0, 200));
    }
    const j = await resp.json();
    if (j.usage) console.log('[VLM usage]', JSON.stringify(j.usage)); // 红线#12：每次调用打印 token 用量，便于成本核算（不含任何凭证）
    const text = (((j.choices || [])[0] || {}).message || {}).content || '';
    return String(text).trim();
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
      throw new Error('VLM API ' + resp.status + ': ' + t.slice(0, 200));
    }
    const j = await resp.json();
    return String((((j.choices || [])[0] || {}).message || {}).content || '').trim();
  } finally { clearTimeout(timer); }
}

// ---------- 作文评审 / 相似题生成（豆包 AI 长文本输出 + 可选多图，超时放宽到 180s） ----------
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
      throw new Error('VLM API ' + resp.status + ': ' + t.slice(0, 200));
    }
    const j = await resp.json();
    if (j.usage) console.log('[VLM usage]', JSON.stringify(j.usage));
    return String((((j.choices || [])[0] || {}).message || {}).content || '').trim();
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
// ④ 出题自检关卡（v3 加强版）：术语清洁 + 图一致性 + 完整性/语言/学科/可作答性校验
// 任一不通过 → 拦截并重新生成（最多 3 次，由降级链保证）
const CN_ONLY_SUBJECTS = ['语文', '历史', '道德与法治', '道法', '地理', '生物'];
function validateVariant(v, subject) {
  const errs = [];
  const c = (v.content || '').trim();
  // ① 最小长度：题干低于 15 字视为残缺
  if (!c || c.length < 15) errs.push('题干过短/残缺');
  // ② 残缺 token（LaTeX 转义事故特征串）
  const bad = c.match(BROKEN_RE);
  if (bad) errs.push('残缺token:' + bad.join(','));
  // ③ 题号碎片：形如 "2.XXX" "（3）XXX" 去掉编号后无实质内容
  const mNum = c.match(/^\s*[（(]?\d{1,2}[.、．)）]\s*/);
  if (mNum && c.slice(mNum[0].length).trim().length < 10) errs.push('疑似题号碎片(只有编号没有题目)');
  // ④ 截断检测：以 ... / … 结尾，或括号明显不配对
  if (/\.\.\.\s*$|…\s*$/.test(c)) errs.push('题干疑似被截断(省略号结尾)');
  const open = (c.match(/[（(【]/g) || []).length, close = (c.match(/[）)】]/g) || []).length;
  if (open !== close) errs.push('括号不配对(疑似截断)');
  // ⑤ 可作答性：不得含"略/见原文/同上"类残缺指代
  if (/材料略|内容略|（略）|\(略\)|见原文|见上图原文|同上题|同上一题/.test(c)) errs.push('含"略/见原文/同上"，不可独立作答');
  // ⑥ 语言一致性：中文学科题干不得混入孤立英文片段（3 个及以上连续英文单词）
  if (CN_ONLY_SUBJECTS.includes(subject) && /[A-Za-z]{2,}(?:\s+[A-Za-z]{2,}){2,}/.test(c)) errs.push('中文学科题干混入英文片段');
  // ⑦ 学科一致性：英语学科题干必须含英文内容（词汇默写/翻译类指令性题干除外，如"根据中文提示写出英文…"）
  if (subject === '英语' && !/[A-Za-z]{3,}/.test(c) && !/英文|英语|翻译|写出|默写|单词|短语/.test(c)) errs.push('英语学科题干不含英文');
  // ⑧ 选择题选项齐全：答案为 A-D 时题干必须含四个选项标记
  if (/^[A-D]$/.test(v.answerKey || '')) {
    const hasAll = ['A', 'B', 'C', 'D'].every(L => new RegExp('[\\s（(．.。,，]?' + L + '[.、．)）\\s]').test(c) || c.includes(L + '.') || c.includes(L + '．'));
    if (!hasAll) errs.push('选择题选项不齐全');
  }
  // ⑨ 图一致性：题干出现图引用词时必须有有效图形；图中顶点字母必须出现在题干中
  const hasRef = FIG_REF_RE.test(c);
  if (hasRef && !validFigure(v.figure)) errs.push('有"如图"但无有效图形');
  if (validFigure(v.figure) && figLabels(v.figure).length) {
    const missing = figLabels(v.figure).filter(l => !c.includes(l));
    if (missing.length) errs.push('图字母与题干不一致:' + missing.join(','));
  }
  return errs;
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
- quad: 同 triangle，vertices 四个顶点
- circle: {"type":"circle","center":[150,120],"r":70,"points":[{"label":"A","deg":30}],"centerLabel":"O","segments":[["O","A"]]}
- coord: {"type":"coord","xLabel":"x","yLabel":"y","plots":[{"kind":"line","points":[[x1,y1],[x2,y2]],"label":"l"}或{"kind":"parabola","vertex":[h,k],"a":1,"label":"y=...","xRange":[a,b]}或{"kind":"points","points":[[x,y],...]}]}
- numberline: {"type":"numberline","min":-3,"max":5,"points":[{"v":2,"label":"A"}]}
- circuit: {"type":"circuit","wires":[[x1,y1,x2,y2],...],"components":[{"kind":"battery|switch|resistor|bulb|ammeter|voltmeter","x":0,"y":0,"dir":"h|v","label":"R₁=10Ω"}]}
- force: {"type":"force","body":{"x":150,"y":120},"forces":[{"deg":0,"label":"F=5N","len":70}],"bodyLabel":"小车"}
- light: {"type":"light","elements":[{"kind":"mirror|lens|normal","x":0,"y":0,"dir":"v|h","label":""}],"rays":[{"points":[[x,y],...],"arrow":true,"label":"入射光线"}]}
- lever: {"type":"lever","elements":[{"kind":"beam|fulcrum|weight|pulley|incline","x":0,"y":0,"w":0,"h":0,"label":""}],"notes":[{"x":0,"y":0,"text":"F"}]}
- stats: {"type":"stats","chart":"bar|line|pie","data":[{"label":"一月","v":12}],"title":"","unit":""}
- timeline: {"type":"timeline","events":[{"x":40,"label":"1840","note":"鸦片战争"}]}
- device: {"type":"device","elements":[{"kind":"box|ellipse|flask|tube","x":0,"y":0,"w":60,"h":40,"label":"试管"}],"leaders":[{"from":[x,y],"to":[x,y],"label":"细胞核"}]}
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
      throw new Error('VLM API ' + resp.status + ': ' + t.slice(0, 200));
    }
    const j = await resp.json();
    return String((((j.choices || [])[0] || {}).message || {}).content || '').trim();
  } finally { clearTimeout(timer); }
}

const routes = {
  'POST /api/login': async (req, res, b) => {
    const u = db.users.find(x => x.username === b.username && x.password === b.password);
    if (!u) return send(res, 401, { error: '账号或密码不正确' });
    const token = uid();
    sessions.set(token, u.id); persistSessions();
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
  // L4：豆包 AI 生成题目详细解析（v3 N4：学科结构化答案模板 + 反向验证 + 置信度标注 + 非空/栏目硬校验 + 保存回读）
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
    // 原题是否含图：含图题的变式必须保留图形，不能降级成纯文字题（用户诉求：优选同类带图题）
    const hasFigOrigin = !!(item.hasFigure || (Array.isArray(item.images) && item.images.length));
    // —— 出题 prompt 构造（mode: full=完整要求含图形 / simple=降低图形复杂度 / notext=文字自描述版 / basic=同考点基础题兜底）——
    function buildPrompt(mode, need) {
      const lvNeed = lvSpec.slice(0, need);
      const head = '你是一位初中' + item.subject + '命题老师。请根据下面这道错题，出 ' + need + ' 道考查同一知识点【' + item.knowledgePoint + '】的仿真练习题，供' + (owner.grade || '初中') + '学生巩固使用。\n'
        + '原题（' + item.qtype + '，难度' + item.difficulty + '/5，错因：' + (item.errorCause || '未标注') + '）：' + (item.content || '（见图形描述）') + (item.figureDesc ? '\n原题图形描述：' + item.figureDesc : '') + '\n';
      const rules = [];
      rules.push('难度梯度依次为：' + lvNeed.join('、') + '（基础巩固=同模型换数据/换情境；变式提升=增加一个中间步骤；综合拓展=与相邻知识点小综合）。');
      rules.push('题型与原题一致（' + item.qtype + '），考点一致，但数据或情境必须翻新，不得照搬原题；题目必须完整可作答（选择题含 A/B/C/D 四个选项且只有一个正确项），答案唯一可验证，理科解析须有完整步骤与最终答案。');
      rules.push('学科专项要求：' + subj.extra);
      if (isSci) rules.push('复杂公式用 LaTeX 行内格式 \\( \\)；解析给出完整解题步骤与最终答案，不能只给结果。');
      rules.push('学段匹配' + (owner.grade || '初中') + '考纲，不出超纲考点。');
      if (prevFps.length) rules.push('以下已出过的题不得重复或高度雷同（题干开头）：' + prevFps.join(' ｜ '));
      rules.push('题目必须自包含：学生只看平台上的题干+图形就能作答，不需要任何外部材料；禁止输出残缺单词（如 riangle），禁止输出无法渲染的 LaTeX 命令。');
      if (mode === 'full') rules.push('配图规则：' + FIG_SPEC_DOC + '\n本题科可用图形类型：' + subj.figs + '。'
        + (hasFigOrigin ? '\n【原题含图，必须配图】原题带图形（' + (item.figureDesc || '见原题图片') + '），本题变式必须同样输出 figure 字段，图形要承载与被考查关系同类的结构（如原题是电路图就画电路图、是几何图形就画几何图形），不得改成纯文字叙述题。' : ''));
      if (mode === 'simple') rules.push('配图规则：' + (hasFigOrigin
        ? '【原题含图】只允许简化图形元素，不得取消配图。'
        : '如必须配图，只用最简单示意图（' + subj.figs + '），规格同上但元素尽量少；能用文字说清的就不要配图。') + FIG_SPEC_DOC);
      if (mode === 'notext') rules.push('本轮【禁止配图、禁止在题干出现"如图/下图/图中"等图引用词】：若题目原本需要图形，把图形承载的全部条件用文字完整写出（例：不写"如图，在△ABC中"，而写"在△ABC中，AB=AC，∠A=40°，D 为 BC 中点"），保证脱离图形也能独立作答。');
      if (mode === 'basic') rules.push('本轮只出【同考点基础题】：把复杂题型简化成本考点最基础的考查形式（如实验探究题换成基础选择题），确保一定能出出来。');
      const fmt = '只输出合法 JSON 数组（不要 markdown 代码围栏、不要任何多余解释、字符串内不要出现未转义的换行）：[{"level":"' + lvNeed[0] + '","content":"题干全文（选择题含 A. B. C. D. 选项）","answerKey":"选择题正确选项字母（非选择题填空字符串）","answer":"参考答案与完整解析","echo":"一句话错因回扣：本题与你在原题中的错因（' + (item.errorCause || '未标注') + '）如何对应"' + (mode === 'full' || mode === 'simple' ? ',"figure":图形规格对象（无图则省略该字段）,"textAlt":"配图题必填：脱离图形也能独立作答的文字版题干（无图题省略该字段）"' : '') + '}' + lvNeed.slice(1).map(l => ', {"level":"' + l + '","content":"...","answerKey":"...","answer":"...","echo":"..."}').join('') + ']';
      return head + '命题要求：\n' + rules.map((r, i) => (i + 1) + '. ' + r).join('\n') + '\n' + fmt;
    }
    // —— 单轮生成 + 解析 + 清洗 + 自检 ——
    async function genRound(mode, need) {
      const raw = await callVlmEssay(buildPrompt(mode, need), [], 3600, 45000); // 单轮 45s 超时（v3 提速：并行逐题请求后单题 prompt 更小）
      let arr = parseAiJson(raw);
      if (arr && !Array.isArray(arr) && typeof arr === 'object') { // 数组被对象包裹自动拆包
        const k = Object.keys(arr).find(key => Array.isArray(arr[key]));
        if (k) arr = arr[k];
      }
      if (!Array.isArray(arr) || !arr.length) { console.log('[variants] parse fail, mode=' + mode, String(raw).slice(0, 200)); throw new Error('AI 返回格式异常'); }
      const fps = new Set(item.variantHistory || []);
      const out = [];
      for (const [i, v] of arr.slice(0, need).entries()) {
        // 全字段术语清洗（残缺 token / 英文数学名词 / LaTeX 残留）
        const c = fixMathTerms(String(v.content || '').slice(0, 3000));
        const a = fixMathTerms(String(v.answer || '').slice(0, 2000));
        const e = fixMathTerms(String(v.echo || '').slice(0, 150));
        const ta = fixMathTerms(String(v.textAlt || '').slice(0, 3000));
        const cand = {
          vid: uid(),
          level: String(v.level || lvSpec[i] || '基础巩固').slice(0, 10),
          content: c.text,
          answerKey: String(v.answerKey || '').trim().toUpperCase().slice(0, 4),
          answer: a.text, echo: e.text, textAlt: ta.text,
          figure: validFigure(v.figure) ? v.figure : null,
          badge: mode === 'basic' ? 'AI 生成 · 仿真题（同考点基础题）' : 'AI 生成 · 仿真题',
          createdAt: new Date().toISOString()
        };
        // 出题自检关卡（v3 完整性校验）：术语清洁 + 残缺/截断/语言/学科/可作答性 + 图一致性
        const errs = validateVariant(cand, item.subject);
        if (errs.length) { console.log('[variants] 自检拦截:', errs.join(';'), '|', cand.content.slice(0, 50)); continue; }
        if (fps.has(cand.content.slice(0, 40))) { console.log('[variants] 去重拦截:', cand.content.slice(0, 40)); continue; }
        out.push(cand);
      }
      return out;
    }
    try {
      // —— 四级降级链：full → simple → notext → basic，攒够 count 道为止；部分失败自动补 ——
      // 含图原题：把 notext（强制砍图）排到最后，宁可先试 basic 也优先保住图形
      const chain = hasFigOrigin ? ['full', 'simple', 'basic', 'notext'] : ['full', 'simple', 'notext', 'basic'];
      let vars = [], usedMode = 'full', lastErr = '';
      for (const mode of chain) {
        if (vars.length >= count) break;
        usedMode = mode;
        try {
          const got = await genRound(mode, count - vars.length);
          vars = vars.concat(got);
        } catch (e) {
          lastErr = String(e.message || e);
          if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
          console.log('[variants] 降级链 ' + mode + ' 失败:', lastErr.slice(0, 120));
        }
      }
      if (!vars.length) {
        // 最终兜底：不返回空白，明确告知并保留重试（绝不提示"保存成功"）
        return send(res, 200, { ok: false, error: '这道题暂时没出好（' + (lastErr || '生成失败').slice(0, 80) + '），请点「重试」再来一次；L1-L5 讲解不受影响。', failKind: lastErr.includes('格式') ? 'format' : 'gen' });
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
      send(res, 200, { ok: true, variants: saved, degraded: usedMode !== 'full', degradeNote: notes.join('；'), mode: usedMode });
    } catch (e) {
      if (e.code === 'NO_KEY') return send(res, 200, { ok: false, noKey: true });
      send(res, 200, { ok: false, error: String(e.message || e).slice(0, 300) });
    }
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
  // 用途：重新发布会用本地目录覆盖云端数据，发布前先 backup、发布后 restore，保证线上数据不丢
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
  }
};

// ---------- 服务器 ----------
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    const pathname = u.pathname;
    if (pathname.startsWith('/api/')) {
      const key = req.method + ' ' + pathname;
      const handler = routes[key];
      if (!handler) return send(res, 404, { error: '接口不存在: ' + key });
      if (pathname !== '/api/login') {
        const user = auth(req);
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
}
module.exports = { validateVariant, fixMathTerms, parseAiJson, validFigure };
