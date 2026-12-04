// ============================================================================
// 桃花岛 · 「刷新」（Refresh）栏目 —— 后端模块（v2.0 精简版）
// ----------------------------------------------------------------------------
// 设计约束（与需求文档一致，禁止越界）：
//   1. 极致轻量：零新增依赖（只用 node 内置 http/fs/path），不引入消息队列/缓存/搜索引擎。
//   2. 用户侧状态一律存前端 localStorage —— 本模块不新增任何用户行为数据表。
//   3. 仅两张表：db.refreshCard（当日卡片）/ db.refreshArchive（归档卡片，保留 30 天）。
//      db.refreshMeta 仅为任务幂等状态（非用户数据）。
//   4. 不做：金币流向、天才图鉴、连击 Combo、掉落、赛季、积分/等级/排行/收集/分享/视频。
//   5. 与错题模块完全解耦：本模块不读错题、不写错题、失败不阻断主流程。
// 对外接口（由 server.js 挂载）：ensureDaily / forceRun / viewToday / viewArchive / status
// ============================================================================

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const SOURCES_FILE = path.join(ROOT, 'refresh_sources.yaml');
const FUN_POOL_FILE = path.join(ROOT, 'refresh_fun_pool.json');
const PLAY_POOL_FILE = path.join(ROOT, 'refresh_play_pool.json');
const OFFLINE_PACK_FILE = path.join(ROOT, 'refresh_offline_pack.json');

// ---------------- v5.0「每栏目 4 条 + 每天 09:00 一次」参数 ----------------
// 需求：从「内容多但质量差」转向「内容少但条条能打」
const PER_CAT = 4;                    // v5.0：每栏目 4 条（四个栏目 = 16 条），从 6 条降下来
const TOTAL = PER_CAT * 4;            // 全局 16 条
const MIN_TOTAL = TOTAL;
const MAX_TOTAL = TOTAL;
const CYCLE_MS = 24 * 3600e3;         // v5.0：每天一轮（09:00 触发，见 DAILY_HOUR）
const DAILY_HOUR = 9;                 // v5.0：每天 09:00（Asia/Shanghai）触发
const DAILY_MINUTE = 0;
const MIN_CYCLE_GAP_MS = 60 * 60e3;   // v5.0：两轮最小间隔 1 小时（防抖动；跨日天然>1h）
const DEDUP_DAYS = 7;                 // v5.0：同一事件/知识点最近 7 天不得重复
const AI_CALLS_PER_CYCLE_MAX = 60;    // v5.0：单轮 AI 调用上限（每天一轮，额度放宽）
const AI_CALLS_PER_DAY_MAX = 200;     // v5.0：单日 AI 总量上限
const ARCHIVE_KEEP_DAYS = 30;
const MAX_RETRY_DAILY = 3;            // v5.0：失败重试上限 3 次（需求 2.3）
// ---------------- v3.2 「通道自愈」参数 ----------------
const AI_PROBE_OK_TTL_MS = 60e3;      // 通道健康时探测结果缓存 60s
const AI_PROBE_FAIL_TTL_MS = 300e3;   // 通道异常时缓存 300s（避免探测风暴）
const UPGRADE_COOLDOWN_MS = 5 * 60e3; // 正常冷却：两次「升级尝试」之间至少 5 分钟
const UPGRADE_LIMIT_BACKOFF_MS = [5, 15, 30, 60].map(x => x * 60e3); // 限流态递增退避
const UPGRADE_MAX_PER_DAY = 12;
const UPGRADE_BATCH_MAX = 8;
const STALE_TTL_MS = 10 * 60e3;       // lastStatus='running' 残留超过 10 分钟即判定为中断
// ---------------- v5.0 栏目结构：每栏目 4 个「内容类型槽位」----------------
// type 顺序 = 卡片展示顺序（需求 4 明确规定每栏目的第1/2/3/4 条内容与顺序，不可打乱）
//   mode: 'fetch'=只能抓取 / 'ai'=纯本地池或合成 / 'mix'=优先抓取、抓不到走池
//   hints: 关键词打分表（标题+摘要前160字命中几个词就几分）
//   synth: 纯合成槽（不占抓取候选）；pack: 打包 N 条成 1 张；series: 跨日接续
//   season: 季节性轮换；star: 硬性优先保证；alt: 隔日交替（宏观/微观）
//   domain: 领域标记（供聚合卡做指定领域配额筛选）
const CATS = [
  { key: 'boss', name: '今日 Boss',   ic: '🌍', quota: PER_CAT, desc: '当天世界上真正重要的事', types: [
    // 第1条：聚合卡「今日 10 条快讯」（5 国际 + 5 国内，内含新材料/生物医药/AI 各1）
    { k: 'brief',   label: '今日 10 条快讯', mode: 'ai', synth: true, pack: 10, star: true, hints: [] },
    // 第2-4条（v5.0 新增，需求 4.1 阻塞项已由用户确认）：
    { k: 'intl',    label: '国际深读', mode: 'fetch', hints: ['国际', '联合国', '白宫', '欧洲', '美国', '俄罗斯', '乌克兰', '中东', '全球', '峰会', '外交', '停火', '欧盟', '北约', '访华', '会见', '外国', '海外', '日本', '韩国', '印度', '德国', '法国', '英国', '以色列', '伊朗', '加沙', '朝鲜', '巴西', '非洲', '东南亚', '关税', '制裁', '总统', '总理'] },
    { k: 'dom',     label: '国内深读', mode: 'fetch', hints: ['我国', '中国', '全国', '国务院', '发改委', '出台', '政策', '民生', '省市', '部委', '住房', '教育', '发布', '实施', '通知', '部署', '会议', '试点', '印发', '新规', '改革', '医保', '养老', '就业', '经济增长'] },
    { k: 'number',  label: '数字冲击', mode: 'fetch', hints: ['万亿', '亿元', '亿美元', '纪录', '刷新', '最长', '最大', '首个', '最多', '最少', '突破', '倍', '%', '同比增长', '环比', '创下', '达到', '超过', '总量', '规模', '位列', '排名第', '亿', '万人次', 'population'] }
  ]},
  { key: 'ai',   name: 'AI 前线',     ic: '🤖', quota: PER_CAT, desc: 'AI 圈发生了什么 + 今天能玩什么', types: [
    // v5.0：按需求 4.2 固定 4 条与顺序
    { k: 'ai_learn', label: 'AI 赋能中学生学习', mode: 'ai', synth: true, star: true, hints: ['错题', '作文', '背单词', '解题', '学习', '笔记', '刷题', '复习', '错题本', '解题思路'] },
    { k: 'ai_opc',   label: '一人公司（OPC）创业', mode: 'ai', synth: true, series: true, hints: ['一人公司', 'OPC', '创业', '商业闭环', '个人', '副业', '变现'] },
    { k: 'ai_wb',    label: 'WorkBuddy 使用技巧', mode: 'ai', synth: true, series: true, neverRepeat: true, hints: ['WorkBuddy', '技巧', '操作', '步骤'] },
    { k: 'ai_future', label: '未来世界 AI 预测', mode: 'ai', synth: true, hints: ['预测', '未来', '一年后', '三年后', '五年后', '十年后'] }
  ]},
  { key: 'tech', name: '硬核装备库',  ic: '🚀', quota: PER_CAT, desc: '真家伙，硬科技', types: [
    // v5.0：按需求 4.3 固定 4 条与顺序
    { k: 'cosmos', label: '极宏观 / 极微观', mode: 'fetch', alt: true, hints: ['宇宙', '天体', '星系', '黑洞', '星云', '行星', '恒星', '宇宙学', '引力波', '望远镜', '空间站', '探测器', '太阳系'] },
    { k: 'brain',  label: '脑科学科普',       mode: 'ai', synth: true, hints: ['记忆', '注意力', '睡眠', '情绪', '大脑', '神经', '多巴胺', '认知', '学习效率'] },
    { k: 'think',  label: '思维训练',         mode: 'ai', synth: true, hints: ['认知偏差', '逻辑谬误', '人性', '洞察', '决策', '思维', '陷阱'] },
    { k: 'method', label: '方法论',           mode: 'ai', synth: true, hints: ['策略', '方法', '技巧', '步骤', '复盘', '规划', '效率'] }
  ]},
  { key: 'fun',  name: '沙雕补给箱',  ic: '🎁', quota: PER_CAT, desc: '冷知识与趣味', types: [
    // v5.0：按需求 4.4 固定 4 条与顺序
    { k: 'fun_en',label: '3 句英语口语',mode: 'ai', synth: true, star: true, hints: ['英语', '口语', '短语'] },
    { k: 'fun_joke',  label: '笑话 / 幽默', mode: 'ai', synth: true, hints: ['笑话', '幽默', '搞笑'] },
    { k: 'fun_riddle', label: '猜谜语',     mode: 'ai', synth: true, riddle: true, hints: [] },
    { k: 'fun_spot',  label: '值得一去的景点', mode: 'ai', synth: true, hints: ['景点', '旅行', '风景', '古城', '世界遗产'] }
  ]}
];
const CAT_KEYS = CATS.map(c => c.key);
const TYPE_KEYS = {}; CATS.forEach(c => { TYPE_KEYS[c.key] = c.types.map(t => t.k); });
// 文案禁词（需求文档第 1 节硬约束）：出现即视为不合格
const BANNED = ['必读', '积累', '考点', '任务', '打卡', '同学们', '应该', '必须', '值得学习'];
const BANNED_FIX = [[/同学们/g, '大家'], [/值得学习/g, '挺有意思'], [/必读/g, '看点'], [/积累/g, '攒'], [/考点/g, '重点'], [/打卡/g, '来一趟'], [/任务/g, '活儿'], [/应该/g, '得'], [/必须/g, '得'], [/应该/g, '得']];

// ---------------------------------------------------------------- 配置读取
// 极简 YAML 子集解析器（仅支持本文件用到的结构：顶层 section / 列表项 / k: v），避免引入依赖
function parseYamlSubset(text) {
  const out = { config: {}, sources: [] };
  let section = null, cur = null;
  String(text || '').split(/\r?\n/).forEach(raw => {
    const line = raw.replace(/\t/g, '  ');
    const t = line.trim();
    if (!t || t.startsWith('#')) return;
    const indent = line.match(/^\s*/)[0].length;
    if (indent === 0) {                       // 顶层 section
      const m = t.match(/^([A-Za-z_][\w]*)\s*:\s*(.*)$/);
      if (m) { section = m[1]; if (m[2]) out[section] = coerce(m[2]); cur = null; }
      return;
    }
    if (!section) return;
    if (/^-\s*/.test(t)) {                    // 新的列表项
      cur = {};
      if (Array.isArray(out[section])) out[section].push(cur); else out[section] = [cur];
      const rest = t.replace(/^-\s*/, '');
      const m = rest.match(/^([A-Za-z_][\w]*)\s*:\s*(.*)$/);
      if (m) cur[m[1]] = coerce(m[2]);
      return;
    }
    const m = t.match(/^([A-Za-z_][\w]*)\s*:\s*(.*)$/);   // 列表项内的 k: v 或 config 的 k: v
    if (!m) return;
    if (cur) cur[m[1]] = coerce(m[2]);
    else { if (!out[section] || typeof out[section] !== 'object' || Array.isArray(out[section])) out[section] = {}; out[section][m[1]] = coerce(m[2]); }
  });
  return out;
}
function coerce(v) {
  const s = String(v).trim().replace(/\s+#.*$/, '').replace(/^["']|["']$/g, '');
  if (/^(true|false)$/i.test(s)) return /^true$/i.test(s);
  if (/^-?\d+$/.test(s)) return parseInt(s, 10);
  if (/^-?\d*\.\d+$/.test(s)) return parseFloat(s);
  if (s === '' || s === 'null' || s === '~') return '';
  return s;
}
function loadJson(file, fallback) {
  try { const o = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(o) ? o : (o.items || fallback); }
  catch (e) { return fallback; }
}
function cfg() {
  let y = { config: {}, sources: [] };
  try { y = parseYamlSubset(fs.readFileSync(SOURCES_FILE, 'utf8')); } catch (e) { /* 用默认 */ }
  const c = y.config || {};
  return {
    archiveEnabled: !!c.archive_enabled,
    archivedKeepDays: Number(c.archive_keep_days) || ARCHIVE_KEEP_DAYS,
    maxRetryPerItem: Number(c.max_retry_per_item) || 2,
    fetchTimeoutMs: Number(c.fetch_timeout_ms) || 10000,
    aiTimeoutMs: Number(c.ai_timeout_ms) || 25000,
    perSourceLimit: Number(c.per_source_limit) || 20,
    // v4.0 周期与 token 闸（可用 yaml 覆盖）
    cycleMinGapMs: (Number(c.cycle_min_gap_min) || (MIN_CYCLE_GAP_MS / 60e3)) * 60e3,
    aiCallsPerCycleMax: Number(c.ai_calls_per_cycle) || AI_CALLS_PER_CYCLE_MAX,
    aiCallsPerDayMax: Number(c.ai_calls_per_day) || AI_CALLS_PER_DAY_MAX,
    sources: (Array.isArray(y.sources) ? y.sources : [])
      .filter(s => s && s.url && s.enabled !== false)
      .map(s => ({ name: s.name || '', url: s.url, category: s.category || '', type: s.type || '', weight: Number(s.weight) || 1 }))
  };
}

// ---------------------------------------------------------------- 基础工具
const pad2 = n => String(n).padStart(2, '0');
// 以北京时间为准的日期（避免 UTC 跨日导致 publish_date 错位）
function todayStr() { const d = new Date(Date.now() + 8 * 3600e3); return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()); }
function hash(str) { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0; return h.toString(36); }
function dayIndex(dateStr) { return Math.floor(new Date(dateStr + 'T00:00:00Z').getTime() / 864e5); }
// v5.0 周期：每天一轮，09:00（Asia/Shanghai）为分界
//   09:00 前仍算「前一天的内容」→ 内容日 = 前一天；09:00 起进入当天
//   这样 08:00 打开页面看到的是昨天那批（不会看到空），09:00 后自动变当天。
function slotOf(tsMs) { const d = new Date((tsMs || Date.now()) + 8 * 3600e3); return (d.getUTCHours() < DAILY_HOUR || (d.getUTCHours() === DAILY_HOUR && d.getUTCMinutes() < DAILY_MINUTE)) ? 0 : 1; }
// 内容日：09:00 为分界。slotOf 返回 0（尚未到 09:00）时内容日取昨天。
function contentDateOf(tsMs) {
  const d = new Date((tsMs || Date.now()) + 8 * 3600e3);
  const s = d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  if (slotOf(tsMs) === 0) { const y = new Date(d.getTime() - 864e5); return y.getUTCFullYear() + '-' + pad2(y.getUTCMonth() + 1) + '-' + pad2(y.getUTCDate()); }
  return s;
}
// 距下一个 09:00 还有多少毫秒（前端展示"下次更新"用）
function msToNextDaily(tsMs) {
  const now = tsMs || Date.now();
  const d = new Date(now + 8 * 3600e3);
  const mins = d.getUTCHours() * 60 + d.getUTCMinutes();
  const target = DAILY_HOUR * 60 + DAILY_MINUTE;
  let delta = (target - mins) * 60e3 - d.getUTCSeconds() * 1000 - d.getUTCMilliseconds();
  if (delta <= 0) delta += 864e5;
  return delta;
}
// v5.0 周期键：内容日 + 批次序号（每天 1 轮，故固定后缀 d1）
function cycleKeyOf(dateStr, slot) { return dateStr + '-d1'; }
function clip(s, n) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
function decodeEnt(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(parseInt(d, 10)));
}
function stripTags(s) {
  let t = String(s || '');
  t = t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');     // 先脱 CDATA 外衣，否则 <![CDATA[...]]> 会被标签正则整段吃掉
  t = decodeEnt(t);                                       // 再解实体：部分源把 HTML 转义进 CDATA（&lt;p&gt;），必须解码后才能去标签
  t = t.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
  t = t.replace(/<[^>]+>/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}
function hasBanned(s) { return BANNED.some(w => String(s || '').includes(w)); }
function fixBanned(s) { let t = String(s || ''); BANNED_FIX.forEach(([re, to]) => { t = t.replace(re, to); }); return t; }
// 清掉信源正文常见的样板话术（降级为素材卡时直接引用原文，这些前缀对少年读者是纯噪音）
function cleanBoilerplate(s) {
  let t = String(s || '');
  t = t.replace(/^\s*【[^】]{0,24}】\s*/, '');
  t = t.replace(/^\s*(IT之家|快科技|TechWeb|新浪科技|澎湃新闻|界面新闻|中国新闻网|中新网|中新社|新华网|人民网|央视新闻|参考消息|环球网|少数派|量子位)\s*[（(]?[^，。；]{0,18}[）)]?\s*[，,：:、]?\s*/, '');
  t = t.replace(/^[^，。；]{0,14}?\d{1,2}\s*[-月]\s*\d{1,2}\s*日(消息|电|讯)\s*[，,：:]?\s*/, '');
  t = t.replace(/^[^，。；]{0,10}?\d{1,2}\s*月\s*\d{1,2}\s*日\s*[，,：:]?\s*/, '');
  t = t.replace(/[（(]\s*(IT之家|快科技|新浪科技)\s*注\s*[:：][^）)]*[）)]\s*/g, ' ');
  t = t.replace(/(查看全文|阅读全文|点击查看|本文来自|责任编辑[:：][^\s]{0,20})\s*$/g, '');
  t = t.replace(/^\s*(IT之家|少数派|量子位|科技媒体)\s*[，,：:]?\s*/, '');
  return t.replace(/\s{2,}/g, ' ').trim();
}
function normTitle(s) { return String(s || '').replace(/[\s\p{P}\p{S}]/gu, '').toLowerCase(); }
function bigrams(s) { const a = []; for (let i = 0; i < s.length - 1; i++) a.push(s.slice(i, i + 2)); return a; }
function jaccard(a, b) {
  const A = new Set(bigrams(a)), B = new Set(bigrams(b));
  if (!A.size || !B.size) return 0;
  let inter = 0; A.forEach(x => { if (B.has(x)) inter++; });
  return inter / (A.size + B.size - inter);
}

// ---------------------------------------------------------------- 抓取
async function fetchWithTimeout(url, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) RefreshBot/2.0', 'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' }
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } finally { clearTimeout(timer); }
}
// ---- v4.0 图片提取（必须在 stripTags 之前用原始 block 抽，否则 <img> 已被抹掉）----
function attrOf(tag, name) { const m = String(tag || '').match(new RegExp(name + '\\s*=\\s*["\']([^"\']+)["\']', 'i')); return m ? m[1] : ''; }
function isImageUrl(u, type) {
  if (!u || /^(data:|javascript:)/i.test(u)) return false;
  // type 可能是 MIME（image/jpeg）也可能是 medium 的裸值（image）——两种都接受
  if (type && !/^image(\/|$)/i.test(type)) return false;
  return /\.(jpe?g|png|webp|gif|avif)(\?|#|$)/i.test(u) || /^https?:\/\//i.test(u);
}
// 优先级：enclosure → media:content → media:thumbnail → itunes:image → 正文首个 <img src>
function pickImage(block) {
  let m = String(block || '').match(/<enclosure\b[^>]*>/i);
  if (m) { const u = attrOf(m[0], 'url'); if (isImageUrl(u, attrOf(m[0], 'type'))) return u; }
  m = String(block || '').match(/<media:content\b[^>]*>/i);
  if (m) { const u = attrOf(m[0], 'url'); if (isImageUrl(u, attrOf(m[0], 'medium') || attrOf(m[0], 'type'))) return u; }
  m = String(block || '').match(/<media:thumbnail\b[^>]*>/i);
  if (m) { const u = attrOf(m[0], 'url'); if (isImageUrl(u)) return u; }
  m = String(block || '').match(/<itunes:image\b[^>]*>/i);
  if (m) { const u = attrOf(m[0], 'href'); if (isImageUrl(u)) return u; }
  m = String(block || '').match(/<img\b[^>]*>/i);
  if (m) { const u = attrOf(m[0], 'src') || attrOf(m[0], 'data-src'); if (isImageUrl(u)) return u; }
  return '';
}
// 协议相对 / 相对路径归一
function absImg(u, base) {
  if (!u) return '';
  if (/^\/\//.test(u)) return 'https:' + u;
  if (/^https?:\/\//i.test(u)) return u;
  try { return new URL(u, base || 'https://x/').href; } catch (e) { return ''; }
}
// RSS 2.0 / Atom 通用解析（正则实现，避免引入 xml 依赖）
function parseFeed(xml, limit) {
  const items = [];
  const blocks = String(xml || '').match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) || [];
  for (const b of blocks.slice(0, limit)) {
    const pick = re => { const m = b.match(re); return m ? m[1] : ''; };
    const title = stripTags(pick(/<title[^>]*>([\s\S]*?)<\/title>/i));
    let link = stripTags(pick(/<link[^>]*>([\s\S]*?)<\/link>/i));
    if (!link) { const m = b.match(/<link[^>]*href=["']([^"']+)["']/i); link = m ? m[1] : ''; }
    const img = absImg(pickImage(b), link);                     // v4.0：正文抽图（原始块，先于 stripTags）
    const desc = stripTags(pick(/<(?:description|summary|content)[^>]*>([\s\S]*?)<\/(?:description|summary|content)>/i));
    const pub = pick(/<(?:pubDate|published|updated|dc:date)[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated|dc:date)>/i);
    const ts = pub ? new Date(stripTags(pub)).getTime() : 0;
    if (title) items.push({ title, link, desc, img, ts: Number.isFinite(ts) ? ts : 0 });
  }
  return items;
}

// ---------------------------------------------------------------- 打分与归类
const AI_RE = /(人工智能|大模型|模型|AI|A\.I\.|算法|算力|芯片|智能体|agent|机器人|神经网络|深度学习|GPT|生成式|多模态|提示词|AIGC|大语言)/i;
const TECH_RE = /(航天|火箭|卫星|空间站|探测器|发射|登月|火星|手机|电脑|平板|耳机|显卡|处理器|芯片|电池|新能源|自动驾驶|机器人|无人机|发布会|新品|上市|开源|操作系统|5G|6G|量子|超导|材料|实验)/i;
const HEAT_RE = /(首次|首个|第一次|突破|纪录|最(大|快|强|新|高|小)|发布|上线|成功|完成|研发|实现|发射|刷新|超越|登顶|获得|宣布|创下|全球|世界)/g;
const KID_BAD_RE = /(同比|环比|财报|营收|净利|股权|增持|减持|IPO|招股|董事会|议案|公告|监管|罚|诉讼|GDP|CPI|PMI|货币政策|加息|流动性)/g;

function heatScore(text) {
  const hits = (String(text).match(HEAT_RE) || []).length;
  return Math.min(1, hits / 4);
}
function kidScore(title) {
  const t = String(title || '');
  let s = 0.6;
  if (t.length <= 18) s += 0.25; else if (t.length <= 28) s += 0.1; else s -= 0.15;
  const bad = (t.match(KID_BAD_RE) || []).length; s -= Math.min(0.4, bad * 0.2);
  if (/[0-9]{2,}/.test(t)) s -= 0.05;                       // 密集数字对少年可读性略减分
  if (/[《》“”]/.test(t)) s -= 0.05;
  return Math.max(0, Math.min(1, s));
}
function scoreItem(it, now) {
  const ageH = it.ts ? (now - it.ts) / 3600e3 : 36;
  const recency = Math.max(0, 1 - ageH / 72);               // 72 小时内线性衰减
  return 0.4 * recency + 0.3 * heatScore(it.title + ' ' + it.desc) + 0.3 * kidScore(it.title);
}
function assignCat(it, srcCat) {
  const t = it.title + ' ' + it.desc.slice(0, 120);
  if (AI_RE.test(t)) return 'ai';
  // v4.0：AI 源（爱范儿/少数派等综合科技媒体）里**不含 AI 关键词**的文章不再硬塞进「AI 前线」，
  //       改归「硬核装备库」——避免把「罗马史」「纪录片片单」这类内容标成 AI 大事件。
  if (srcCat === 'ai') return 'tech';
  if (srcCat === 'fun') return 'fun';
  if (TECH_RE.test(t)) return 'tech';
  return srcCat && CAT_KEYS.includes(srcCat) ? srcCat : 'boss';
}

// ---------------------------------------------------------------- v4.0 内容类型槽位（类型优先、尽量凑满 6 条）
function typeText(it) { return String(it.title || '') + ' ' + String(it.desc || '').slice(0, 160); }
// 单个候选对某类型的匹配得分（命中 hints 计数），0 = 不匹配
function scoreType(it, t) {
  const text = typeText(it);
  let s = 0;
  for (const h of (t.hints || [])) if (h && text.includes(h)) s++;
  return s;
}
// 把候选分到栏目内最匹配的类型；一个关键词都不命中 → 返回 ''（「无类型」）
// v4.0 修订：**不再回落**到「栏目第一个可抓取类型」——那会把「充电宝发布」标成「航天/发射」这类误导标签。
//          无类型候选仍可被槽位借位补满（此时不显示类型标签），只是不参与「类型精确命中」。
function assignType(it, cat, types) {
  const list = types || (CATS.find(c => c.key === cat) || CATS[0]).types;
  let best = '', bestScore = 0;
  for (const t of list) { const s = scoreType(it, t); if (s > bestScore) { bestScore = s; best = t.k; } }
  return best;
}
// 槽位填充：返回与 cat.types 等长的数组，元素为 {type, it, exact?/borrowed?} 或 {type, synth:true} 或 null
//   Pass 1：synth 槽标记为本地池合成；其余槽只接受「类型精确命中」的候选（it.type === t.k）
//   Pass 2：空槽用本栏目剩余候选补位 —— 补位卡的类型标签跟随**它自己的类型**（无类型则不显示标签），
//           避免出现「充电宝新闻」被标成「航天/发射」这类误导性标签
//   usedKey：全局共享 Set —— 同一条素材绝不跨栏目复用
function fillSlots(cat, pool, usedKey) {
  const slots = new Array(cat.types.length).fill(null);
  const taken = new Set();
  cat.types.forEach((t, i) => {
    if (t.synth) { slots[i] = { type: t.k, synth: true }; return; }
    for (const it of pool) {
      if (taken.has(it.nt) || usedKey.has(it.nt)) continue;
      if (it.type !== t.k) continue;
      slots[i] = { type: t.k, it, exact: true }; taken.add(it.nt); usedKey.add(it.nt); break;
    }
  });
  const leftover = pool.filter(it => !taken.has(it.nt) && !usedKey.has(it.nt));
  const usedTypes = new Set(slots.filter(s => s && s.it).map(s => s.type));
  for (let i = 0; i < slots.length; i++) {
    if (slots[i]) continue;
    const t = cat.types[i];
    if (t.synth || t.pack) continue;   // v4.0：合成/打包槽保留给 0 token 兜底，不占用抓取候选
    if (!leftover.length) break;
    // 优先挑「自身类型还没在本栏目出现过」的候选，让标签尽量互补而不是全空
    let k = leftover.findIndex(x => x.type && !usedTypes.has(x.type));
    if (k < 0) k = 0;
    const it = leftover.splice(k, 1)[0];
    const own = cat.types.find(x => x.k === it.type);
    slots[i] = { type: t.k, it, borrowed: true, ownLabel: own ? (own.label || '') : '' };
    if (it.type) usedTypes.add(it.type);
    taken.add(it.nt); usedKey.add(it.nt);
  }
  return slots;
}
// 一句话快讯打包：取 3 条标题 ≤20 字的候选合成 1 张卡（0 token）；不足 3 条返回 null
function packBrief(items) {
  const pick = (items || []).filter(x => x && x.title && x.title.length <= 20).slice(0, 3);
  if (pick.length < 3) return null;
  return {
    title: '今天的三条快讯，一分钟扫完',
    summary: pick.map((x, i) => '①②③'[i] + ' ' + clip(x.title, 20)).join('\n'),
    relation_line: '都是正在发生的事，扫一眼混个脸熟就行。',
    source_name: '快讯打包',
    source_url: pick[0].link || ''
  };
}

// ---------------------------------------------------------------- AI 改写
// it：素材；cat：栏目 key；type：栏目内内容类型（v4.0，可空）；seriesCtx：连续剧新闻的前情（可空）
function buildRewritePrompt(it, cat, type, seriesCtx) {
  const typeLine = type ? ('本条内容类型：【' + (type.label || type.k || '') + '】——行文要贴合这个类型，但不要在正文里报出类型名。') : '';
  const seriesLine = (type && type.series && seriesCtx && seriesCtx.title)
    ? ('这是一条连续追踪的新闻。此前一期讲的是：「' + String(seriesCtx.title).slice(0, 40) + '」。本期要接着讲新进展，开头可用「昨天说到…」承接；结尾必须写一句「明天继续」。')
    : ((type && type.series) ? '这是一条还在发酵、明天还会有新进展的新闻，结尾必须写一句「明天继续」。' : '');
  return [
    '角色：你是一名给初中生讲世界的编辑，语气像游戏社区里很会整活的老玩家。',
    '',
    '输入：以下新闻素材',
    '标题：' + it.title,
    '摘要：' + clip(it.desc || '（无摘要，仅标题）', 600),
    '来源：' + (it.sourceName || ''),
    '链接：' + (it.link || ''),
    '',
    '输出：严格 JSON，字段见下。',
    '',
    '约束：',
    '1. title ≤ 20 字，口语化，可以带悬念，禁止标题党式夸大',
    '2. summary ≤ 300 字，只讲清三件事：发生了什么 / 为什么重要 / 有意思在哪',
    '3. relation_line 一句话，回答"这跟一个 13 岁的人有什么关系"，要具体，禁止空话',
    '4. 出现专业术语时，必须立刻跟一个生活类比（游戏、运动、校园场景优先）',
    '5. 语气：平等、不居高临下。禁止出现"应该""必须""值得学习""同学们"',
    '6. 事实：只陈述素材中有的信息，禁止推断、补全、编造日期与数字',
    '7. 不确定的信息直接不写，不要用"可能""据说"糊弄',
    '8. 每篇结尾不要总结升华，不要正能量收尾',
    typeLine,
    seriesLine,
    '',
    '输出 JSON（不要输出任何其他文字、不要 markdown 代码块）：',
    '{',
    '  "title": "",',
    '  "summary": "",',
    '  "relation_line": "",',
    '  "category": "' + cat + '",',
    '  "source_name": "' + String(it.sourceName || '').replace(/"/g, '') + '",',
    '  "source_url": "' + String(it.link || '').replace(/"/g, '') + '",',
    '  "extra_json": {},',
    '  "self_check": { "fact_consistent": true, "age_appropriate": true, "no_commercial": true }',
    '}'
  ].filter(Boolean).join('\n');
}
function parseJsonLoose(raw) {
  let s = String(raw || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const i = s.indexOf('{'), j = s.lastIndexOf('}');
  if (i >= 0 && j > i) s = s.slice(i, j + 1);
  try { return JSON.parse(s); } catch (e) { return null; }
}
// 单条素材 → 卡片字段；失败返回 null（由上层决定降级）
function normalizeAiCard(o, it) {
  if (!o || typeof o !== 'object') return null;
  const sc = o.self_check || {};
  if (sc.fact_consistent === false || sc.age_appropriate === false || sc.no_commercial === false) return null;
  let title = clip(fixBanned(o.title), 20);
  let summary = clip(fixBanned(o.summary), 300);
  let relation = clip(fixBanned(o.relation_line), 100);
  if (!title || !summary || !relation) return null;
  if (hasBanned(title) || hasBanned(summary) || hasBanned(relation)) return null;
  return {
    title, summary, relation_line: relation,
    source_name: clip(o.source_name || it.sourceName || '', 30),
    source_url: String(o.source_url || it.link || ''),
    extra_json: (o.extra_json && typeof o.extra_json === 'object') ? o.extra_json : {},
    ai: true
  };
}
// 降级（素材卡模式）：直接用抓取到的原始标题/摘要，不做 AI 改写
function rawCard(it, cat, dateStr) {
  const relPool = {
    boss: ['这条跟你没直接关系，但它决定了你长大的那个世界长什么样。', '看着离得远的事，最后会变成你用的东西、你走的路。'],
    ai: ['你现在用的每个 AI 工具，都会变成将来做事时的默认配置。', '这一条今天用不上，两三年后可能就是你顺手拿起来的基本工具。'],
    tech: ['下一次你换手机、戴新设备时，这一条会变成你选它的理由。', '硬件的进步从来不声不响，只是某天你突然发现旧设备卡了。'],
    fun: ['冷知识不用记，知道就行——下次聊天用得着。', '没什么用，但知道之后你看世界的方式会微微变一点。']
  };
  const pool = relPool[cat] || relPool.fun;
  const body = cleanBoilerplate(fixBanned(it.desc));
  return {
    title: clip(fixBanned(it.title), 20),
    summary: clip(body || '这条今天只有标题，点开原文看看说了什么。', 300),
    relation_line: pool[dayIndex(dateStr) % pool.length],
    source_name: clip(it.sourceName || '', 30),
    source_url: it.link || '',
    cover_url: it.img || '',                                        // v4.0：素材自带图（可能为空）
    // v4.0：原始标题指纹 —— 改写缓存（src_nt → 已改写文案）的索引键，绝不外泄给前端
    src_nt: it.nt || normTitle(it.title || ''),
    // v3.2 自愈：保留原始素材（含完整摘要 600 字），额度恢复后可就地重跑 AI 改写升级为正式卡。
    // _src 是内部字段，viewToday 会剥离后再下发，前端永远看不到。
    extra_json: { _src: { title: String(it.title || ''), desc: clip(cleanBoilerplate(it.desc || ''), 600), link: it.link || '', sourceName: it.sourceName || '' } },
    ai: false
  };
}

// ---------------------------------------------------------------- 选卡
// v4.0 季节判定（北半球，按北京时间）：春季 3-5 / 夏季 6-8 / 秋季 9-11 / 冬季 12-2
function seasonOf(tsMs) {
  const m = new Date((tsMs || Date.now()) + 8 * 3600e3).getUTCMonth() + 1;
  if (m >= 3 && m <= 5) return 'spring';
  if (m >= 6 && m <= 8) return 'summer';
  if (m >= 9 && m <= 11) return 'autumn';
  return 'winter';
}
function buildFromPool(poolFile, cat, dateStr, n, type) {
  let pool = loadJson(poolFile, []);
  if (type) pool = pool.filter(x => !x.type || x.type === type);   // v4.0：按内容类型过滤（无 type 视为通用）
  if (!pool.length) pool = loadJson(poolFile, []).filter(x => !x.type);   // 该类型缺货 → 回落通用条目
  // v4.0：带 season 字段的条目只在对应季节优先出场（换季即换内容，避免夏天推滑雪技巧）
  if (pool.some(x => x.season)) {
    const s = seasonOf();                                              // 无 season 字段视为全年可用
    const pref = pool.filter(x => !x.season || x.season === s);
    if (pref.length) pool = pref;
  }
  if (!pool.length) return [];
  // v5.0：轮换起点按「内容日」推进（v4.0 是按 2 小时槽，一天 12 轮；现在每天 1 轮，故按天推进即可）
  const step = dayIndex(dateStr);
  const start = ((step % pool.length) + pool.length) % pool.length;
  const out = [];
  for (let i = 0; i < Math.min(n, pool.length); i++) out.push(pool[(start + i) % pool.length]);
  return out;
}
function pickFunCards(dateStr, n, type) {
  return buildFromPool(FUN_POOL_FILE, 'fun', dateStr, n, type).map(it => ({
    title: clip(it.title, 20), summary: clip(it.summary, 300), relation_line: clip(it.relation_line, 100),
    source_name: it.source_name || '冷知识补给', source_url: '', extra_json: { image_only: true }, ai: false, mode: 'pool'
  }));
}
function pickPlayable(dateStr) {
  const pool = loadJson(PLAY_POOL_FILE, []);
  if (!pool.length) return null;
  const step = dayIndex(dateStr);
  return pool[((step % pool.length) + pool.length) % pool.length];
}
function pickOffline(dateStr, cat, n, type) {
  let pool = loadJson(OFFLINE_PACK_FILE, []).filter(x => x.category === cat);
  if (type) { const t = pool.filter(x => !x.type || x.type === type); if (t.length) pool = t; }
  if (!pool.length) return [];
  const step = dayIndex(dateStr);
  const start = ((step % pool.length) + pool.length) % pool.length;
  const out = [];
  for (let i = 0; i < Math.min(n, pool.length); i++) out.push(pool[(start + i) % pool.length]);
  return out.map(it => ({
    title: clip(it.title, 20), summary: clip(it.summary, 300), relation_line: clip(it.relation_line, 100),
    source_name: it.source_name || '离线备选', source_url: it.source_url || '', extra_json: {}, ai: false, mode: 'offline'
  }));
}

// ---------------------------------------------------------------- 流水线
// ================= v5.0 各栏目专属内容生成器（需求 4）=================
// 全部走 callAI，一次生成结构化内容；失败则由上层降级保留旧条目。

// ① Boss 第1条：聚合卡「今日 10 条快讯」=5 国际 + 5 国内，内含新材料/生物医药/AI 各1
//   要求：每条 2-3 句（谁/做了什么/意味着什么）+ 独立链接；AI 那条必须说明对人类的具体影响
function buildBriefPrompt(scored, dateStr) {
  const pick = (kw, n) => {
    const re = new RegExp(kw.join('|'), 'i');
    return scored.filter(x => re.test(x.title + ' ' + clip(x.desc || '', 200)))
      .slice(0, n).map(x => ({ t: clip(x.title, 60), d: clip(cleanBoilerplate(x.desc || ''), 200), u: x.link || '', s: x.sourceName || '' }));
  };
  const intl = pick(['国际', '联合国', '美国', '欧洲', '俄罗斯', '日本', '韩国', '中东', '峰会', '总统', '外交', '停火', '欧盟'], 8);
  const dom = pick(['中国', '国内', '我国', '国务院', '政策', '发布', '经济', '会议', '通知', '部署', '试点', '民生'], 8);
  return [
    '你是给初中生讲世界新闻的编辑。今天是 ' + dateStr + '，请写一张「今日 10 条快讯」聚合卡。',
    '',
    '硬性格式要求：',
    '1. 恰好 10 条，分成【国际 5 条】与【国内 5 条】两组，两组都要写满，缺一条即算整轮失败。',
    '2. 每条 2-3 句，必须讲清三件事：谁 / 做了什么 / 意味着什么。不许只写标题。',
    '3. 每条都要有独立的 source_url（原文链接）。若素材里给了链接就用素材的；没给就给一个可访问的权威媒体链接。',
    '4. 其中【必须】包含且各只占1 条：',
    '   · 新材料领域重大技术或产品突破',
    '   · 生物 / 医药领域重大技术或产品突破',
    '   · 全球 AI 领域重大技术或产品突破 —— 这条【必须额外说明它对人类带来的具体影响】（就业/教育/医疗/隐私/创作/伦理等，要具体到人群和场景），只报技术本身算不合格。',
    '   这 3 条可放在国际或国内任一组里，但总数仍是 10 条。',
    '   标了domain 的那条，请在 text 里把该领域的突破写清楚（AI 那条必须说明对人类的具体影响）。',
    '   如果今天实在找不到某个领域的新消息，**不要硬凑、不要编造**，该条就不标 domain，交给系统补。',
    '5. 标题 ≤ 20 字，口语化有画面感，禁止标题党。语气平等、不居高临下，禁止"同学们""应该""必须"。',
    '',
    '可用国际素材：', JSON.stringify(intl, null, 0).slice(0, 4000),
    '可用国内素材：', JSON.stringify(dom, null, 0).slice(0, 4000),
    '',
    '输出严格 JSON（不要 markdown 围栏）：',
    '{',
    '  "title": "今天值得知道的 10 件事",',
    '  "summary": "一句俏皮的总起句",',
    '  "relation_line": "一句话说说这10 条跟一个初中生的关系",',
    '  "briefs": [',
    '    {"g":"intl","text":"2-3 句摘要","source_name":"媒体名","source_url":"https://..."},',
    '    ... 国际 5 条 ...',
    '    {"g":"dom","text":"2-3 句摘要","source_name":"媒体名","source_url":"https://..."},',
    '    ... 国内 5 条 ...',
    '    {"g":"dom","text":"含新材料或生物医药或AI 影响的摘要","source_name":"媒体名","source_url":"https://...","domain":"material|bio|ai"}',
    '  ]',
    '}',
    '（briefs 数组顺序：前 5 条 g=国际，后 5 条 g=国内；domain 字段只在指定领域那一条上写，其余省略）'
  ].join('\n');
}

// ② AI 前线 / 硬核装备库 / 沙雕补给箱 的 synth 槽：按类型出题，附专属 JSON schema
function buildSynthPrompt(typeK, cat, dateStr, usedTitles) {
  const spec = {
    ai_learn: {
      title: 'AI 帮中学生学习的具体用法',
      rules: [
        '给出【一个】AI 辅助学习的**具体可操作用法**，聚焦初中生真实场景：错题整理 / 作文批改与润色 / 背单词 / 解题思路讲解 / 复习计划。',
        '必须是能今天就照着做的操作步骤（3-5 步），禁止泛泛而谈"AI 很厉害"。',
        '要贴合具体学科（例如"物理错题：让 AI 找出我反复错的题型并归类"），不要写通用的万能模板。'
      ],
      shape: '{"title":"","summary":"（3-5 句，讲清怎么用+具体场景+效果）","relation_line":"","steps":["步骤1","步骤2","步骤3"],"subject":"数学|物理|语文|英语|化学|通用","prompt":"可直接复制给 AI 的提示词原文"}'
    },
    ai_opc: {
      title: '一人公司（OPC）创业新范式',
      rules: [
        '讲清"**一个人 + AI** 如何跑通商业闭环"，并配一个真实案例（可匿名化但要具体：做什么、卖给谁、怎么获客）。',
        '必须拆出可复制的环节：选什么需求 → 用 AI 把哪一步压缩成本 → 怎么拿到第一单 → 怎么复购/规模化。',
        '是系列连载，讲清这一期的主题，不要与近期内容重复。'
      ],
      shape: '{"title":"","summary":"（3-4 句，讲清闭环与案例）","relation_line":"","loop":["选需求","AI压缩的环节","拿第一单","规模化"],"case":"一句话真实案例"}'
    },
    ai_wb: {
      title: 'WorkBuddy 使用技巧',
      rules: [
        '必须给【具体操作步骤】（3-5 步），让读者能立刻照做。',
        '主题围绕学习场景：错题录入、举一反三出题、作文评审与 L1-L5 讲解、背单词、分析报告导出。',
        '这是系列内容，永不重复：不要重复讲已经讲过的用法。',
        '（已用过的主题，务必避开）：' + (usedTitles.size ? Array.from(usedTitles).slice(0, 12).join(' | ') : '（暂无）')
      ],
      shape: '{"title":"","summary":"（3-4 句）","relation_line":"","steps":["步骤1","步骤2"],"tip":"一句话加餐技巧"}'
    },
    ai_future: {
      title: '未来世界 AI 预测',
      rules: [
        '**必须同时包含四个时间维度，缺一不可**：1 年后 / 3 年后 / 5 年后 / 10 年后。',
        '每个维度都要给具体推测（有依据、可争论），不是套话。',
        '每个维度都要说清"会变的是什么 + 为什么 + 对学生意味着什么"。'
      ],
      shape: '{"title":"","summary":"（2-3 句总起）","relation_line":"","predictions":[{"y":"1年后","what":"","why":"","to_student":""},{"y":"3年后",...},{"y":"5年后",...},{"y":"10年后",...}]}'
    },
    brain: {
      title: '脑科学科普',
      rules: [
        '主题在：记忆、注意力、睡眠、情绪机制里挑一个。',
        '**必须给出"对我有什么用"的落地结论**（例：为什么熬夜背书记不住 / 怎么用番茄钟更有效）。',
        '避免伪科学，不要编造实验数字。'
      ],
      shape: '{"title":"","summary":"（3-4 句：机制 + 结论）","relation_line":"","use_it":"落地做法（具体可执行）","myth_busted":"一个常见误解"}'
    },
    think: {
      title: '思维训练',
      rules: [
        '方向：认知偏差 / 逻辑谬误 / 人性洞察 / 决策陷阱，任选其一深入一个点。',
        '用一个学生生活里真实会遇到的场景讲清楚（考试、周末安排、社交判断）。',
        '给一个"下次怎么识别"的判断动作，不要只讲道理。'
      ],
      shape: '{"title":"","summary":"（3-4 句）","relation_line":"","scene":"具体场景","check":"识别动作"}'
    },
    method: {
      title: '方法论',
      rules: [
        '含策略/计谋/做事方法，要给**具体场景 + 可执行步骤**。',
        '拒绝空泛道理（如"要努力"）。步骤要能今天就用在学习或生活上。'
      ],
      shape: '{"title":"","summary":"（3-4 句）","relation_line":"","scene":"具体场景","steps":["步骤1","步骤2"],"why_it_works":"为什么有效"}'
    },
    fun_en: {
      title: '3 句英语口语',
      rules: [
        '给**恰好 3 句**初中生用得上的高频地道口语，每句配中文翻译。',
        '优先课堂、考试、日常对话场景里真能用到的，不要生僻词。',
        '每句附一个极短的使用场景提示。'
      ],
      shape: '{"title":"","summary":"（2-3 句引导语）","relation_line":"","items":[{"en":"","zh":"","scene":""},{"en":"","zh":"","scene":""},{"en":"","zh":"","scene":""}]}'
    },
    fun_joke: {
      title: '笑话 / 幽默',
      rules: [
        '干净、无冒犯，适合初中生。不涉及暴力、侮辱、脏话、种族/地域/身体嘲讽。',
        '要有真正的笑点（反转或谐音或自嘲），不是冷场梗。'
      ],
      shape: '{"title":"","summary":"（笑话正文，2-4 句）","relation_line":"（一句话接梗/引导）"}'
    },
    fun_riddle: {
      title: '猜谜语',
      rules: [
        '给一个谜面 + 一个谜底。字谜 / 物谜 / 脑筋急转弯均可。',
        '谜底放在answer 字段里（前端默认折叠、点击展开）。'
      ],
      shape: '{"title":"","summary":"（谜面，1-2 句，不要泄露谜底）","relation_line":"（一句俏皮引导语）","answer":"谜底","hint":"（可选，一句提示）"}'
    },
    fun_spot: {
      title: '值得一去的景点',
      rules: [
        '全球范围（含中国）。给"**为什么值得去**"的具体理由（看什么、感受什么、有什么独特），不要只写"风景很美"。',
        '附一个真实可访问的地点信息（所在国家/城市），便于以后真去。'
      ],
      shape: '{"title":"","summary":"（3-4 句：亮点 + 为什么值得）","relation_line":"（俏皮引导语）","place":"地点名","country":"国家/地区","why":"核心理由"}'
    },
    cosmos: {
      title: '极宏观 / 极微观科普',
      rules: [
        '本轮主题由系统指定：' + (dateStr ? '按隔日交替自动判定' : '') + '——请聚焦"宇宙天体/星系/黑洞"或"纳米/量子/粒子"其中一侧，讲透一个具体点。',
        '要有画面感（"如果把太阳换成乒乓球"这类类比），让初中生能想象出尺度。'
      ],
      shape: '{"title":"","summary":"（3-4 句：讲清是什么 + 尺度/数量级 + 为什么震撼）","relation_line":"（俏皮引导语，如"今天的宇宙有点离谱"）","scale":"关键的数量级/尺度对比","analogy":"生活类比"}'
    }
  };
  const s = spec[typeK] || spec.method;
  return [
    '你是给初中生写趣味科普的编辑。今天是 ' + dateStr + '。',
    '本条栏目：【' + cat + '】主题：' + s.title,
    '',
    ...s.rules.map((r, i) => (i + 1) + '. ' + r),
    '',
    '语气：口语化、有梗、有画面感，但**不低幼、不曲解事实**。禁止说教口吻与长段落。',
    '标题 ≤ 20 字，摘要 ≤ 80 字（2-3 句）。relation_line 是一句俏皮的引导语。',
    '',
    '输出严格 JSON（不要 markdown 围栏），字段：', s.shape
  ].join('\n');
}

function createRefresh(deps) {
  const getDb = deps.getDb, save = deps.save, callAI = deps.callAI;
  const log = deps.log || (() => {});
  // busy：全局单锁（run 与 upgrade 互斥，防止并发写坏当日卡）；upgrading：是否正在做 AI 升级
  const state = { running: false, upgrading: false, busy: false, startedAt: 0, lastError: '' };
  // v3.2 自愈运行时：探测缓存（单飞 + TTL）、熔断窗口、后台看守句柄。均为进程内存，进程重启即归零。
  const probeCache = { res: null, at: 0, expire: 0, inflight: null };
  const circuit = { kind: '', until: 0, at: 0 };
  let watchdogTimer = null;

  // 错误归一：优先读 server.js 已分类的 e.kind，缺失时按文案兜底（保持模块解耦，不 require server.js）
  function kindOf(e) {
    if (e && e.kind) return e.kind;
    if (e && e.code === 'NO_KEY') return 'nokey';
    const m = String((e && e.message) || e || '');
    if (/429|SetLimit|RateLimit|TPM|usage limit/i.test(m)) return 'limit';
    if (/\b(401|403)\b|api.?key|unauthorized/i.test(m)) return 'auth';
    if (/abort|超时|timeout/i.test(m)) return 'timeout';
    return 'network';
  }

  // 元状态自愈：① 复位进程中断残留的 lastStatus='running'；② 惰性补齐 v3.2 新字段（无需数据迁移）
  function healMeta(db) {
    const m = db.refreshMeta;
    if (m.lastStatus === 'running' && !state.busy && m.lastAt && (Date.now() - Date.parse(m.lastAt) > STALE_TTL_MS)) {
      m.lastStatus = 'stale';
      m.lastError = m.lastError || '上次刷新被中断（进程重启），等待自动重试';
      log('[refresh] 复位残留的 running 状态 → stale');
      try { save(); } catch (e) {}
    }
    const today = todayStr();
    // ai 默认 ok:true = "尚未探测，先按正常显示"，只有真正记录到失败才会变红（避免首屏误报异常）
    if (!m.ai || typeof m.ai !== 'object') m.ai = { ok: true, kind: '', status: 0, at: 0, err: '' };
    if (typeof m.upgradeAttempts !== 'number') m.upgradeAttempts = 0;
    if (m.upgradeAttemptsDate !== today) { m.upgradeAttemptsDate = today; m.upgradeAttempts = 0; }
    if (typeof m.lastUpgradeAt !== 'string') m.lastUpgradeAt = '';
    // v4.0 周期与 AI 用量计数（惰性补齐，无需迁移）
    if (typeof m.lastCycleKey !== 'string') m.lastCycleKey = '';
    if (typeof m.lastCycleAt !== 'string') m.lastCycleAt = '';
    if (m.aiCallsDate !== today) { m.aiCallsDate = today; m.aiCalls = 0; }
    if (typeof m.aiCalls !== 'number') m.aiCalls = 0;
    return m;
  }

  function ensureShape() {
    const db = getDb();
    if (!Array.isArray(db.refreshCard)) db.refreshCard = [];
    if (!Array.isArray(db.refreshArchive)) db.refreshArchive = [];
    if (!db.refreshMeta || typeof db.refreshMeta !== 'object') db.refreshMeta = { lastDate: '', lastStatus: '', lastAt: '', lastMode: '', lastError: '' };
    healMeta(db);
    return db;
  }

  // 记录 AI 通道健康状态；仅在 ok↔fail 跃迁时写盘（避免每次探测都做 2.6MB 全量写）
  function recordAi(res) {
    const m = ensureShape().refreshMeta;
    const prev = m.ai || {};
    const changed = prev.ok !== res.ok || prev.kind !== res.kind;
    m.ai = { ok: !!res.ok, kind: res.kind || '', status: res.status || 0, at: res.at || Date.now(), err: String(res.err || '').slice(0, 120) };
    circuit.kind = res.kind || ''; circuit.at = res.at || Date.now();
    // ok → 立即解除熔断；limit → 打开 5 分钟窗口（限流期间不再空烧 token）
    circuit.until = res.ok ? 0 : circuit.at + (res.kind === 'limit' ? UPGRADE_LIMIT_BACKOFF_MS[0] : 60e3);
    if (changed) { try { save(true); } catch (e) {} }
  }
  function circuitOpen() { return circuit.until > 0 && Date.now() < circuit.until; }

  // 通道健康探测：极小请求（max_tokens=1）；单飞（inflight 共享）+ TTL 缓存，防止冷启动/轮询探测风暴
  async function probeArk(force) {
    const now = Date.now();
    if (!force && probeCache.res && now < probeCache.expire) return probeCache.res;
    if (probeCache.inflight) return probeCache.inflight;
    if (!callAI) {
      const r = { ok: false, kind: 'nokey', status: 0, at: now, err: 'AI 通道未配置' };
      probeCache.res = r; probeCache.expire = now + AI_PROBE_FAIL_TTL_MS; recordAi(r); return r;
    }
    probeCache.inflight = (async () => {
      let r;
      try {
        await callAI('ping', [], 1, 8000);
        r = { ok: true, kind: 'ok', status: 200, at: Date.now(), err: '' };
      } catch (e) {
        r = { ok: false, kind: kindOf(e), status: (e && e.status) || 0, at: Date.now(), err: String((e && e.message) || e).slice(0, 120) };
      }
      probeCache.res = r; probeCache.at = r.at;
      probeCache.expire = r.at + (r.ok ? AI_PROBE_OK_TTL_MS : AI_PROBE_FAIL_TTL_MS);
      probeCache.inflight = null;
      recordAi(r);
      log('[refresh] AI 通道探测：' + (r.ok ? 'ok' : r.kind));
      return r;
    })();
    return probeCache.inflight;
  }
  // v4.0：id 编入周期（-cNN-）→ 跨周期唯一；前端已读分桶按 cycle_key 与之一一对应
  function cardFrom(o, dateStr, slot, cat, idx) {
    const ck = cycleKeyOf(dateStr, slot);
    return Object.assign({
      id: 'rf-' + dateStr.replace(/-/g, '') + '-d' + slot + '-' + cat + '-' + idx,
      category: cat, publish_date: dateStr, cycle: slot, cycle_key: ck,
      sort_order: idx, cover_url: '',
      status: 1, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      mode: 'ai', degraded: false
    }, o);
  }
  // v4.0 归档限流：同日旧轮次直接丢弃（被本轮取代）；跨日卡转归档（每天只留一个 24 张定格版）
  function archiveSweep(db, dateStr, ck) {
    const olderDay = [], sameDay = [];
    (db.refreshCard || []).forEach(c => {
      if (c.cycle_key === ck) return;
      (c.publish_date < dateStr ? olderDay : sameDay).push(c);
    });
    if (olderDay.length) db.refreshArchive = (db.refreshArchive || []).concat(olderDay);
    db.refreshCard = [];
    const cutoff = Date.now() - (cfg().archivedKeepDays * 864e5);
    const before = (db.refreshArchive || []).length;
    db.refreshArchive = (db.refreshArchive || []).filter(c => new Date(c.publish_date + 'T00:00:00Z').getTime() > cutoff);
    return { archived: olderDay.length, dropped: sameDay.length, pruned: before - db.refreshArchive.length };
  }

  // ---------------- v4.0 改写缓存：归档 + 当日的 AI 卡按 src_nt 建索引 ----------------
  // 同一条新闻只改写一次，跨周期/跨天命中缓存则 0 次 AI 调用。缓存落在 data.json 卡片字段上 → 发布不丢。
  function buildCacheIndex(db) {
    const idx = new Map();
    const all = (db.refreshArchive || []).concat(db.refreshCard || []);
    for (const cc of all) {
      if (!cc || cc.mode !== 'ai' || cc.degraded) continue;
      const nt = cc.src_nt || normTitle(cc.title || '');
      if (!nt || idx.has(nt)) continue;
      idx.set(nt, { title: cc.title, summary: cc.summary, relation_line: cc.relation_line, source_name: cc.source_name, source_url: cc.source_url, cover_url: cc.cover_url || '', at: cc.updated_at || cc.created_at || '' });
    }
    return idx;
  }
  // series 前情：最近一张连续剧新闻卡（跨日接续「昨天讲到…」；本轮卡片尚未写入，扫到的即是上一轮的）
  function findSeriesPrev(db) {
    const all = (db.refreshCard || []).concat(db.refreshArchive || []);
    for (const cc of all) if (cc && cc.type === 'series' && cc.title) return { title: cc.title };
    return null;
  }

  // ================= v5.0 去重与轮换（需求 1.3）=================
  // ① 最近 7 天内的卡片指纹集合（同一事件/同一知识点不得重复出现）
  function recentFingerprints(db, dateStr) {
    const cutoff = dayIndex(dateStr) - DEDUP_DAYS;
    const set = new Set();
    const all = (db.refreshArchive || []).concat(db.refreshCard || []);
    for (const c of all) {
      if (!c) continue;
      const d = dayIndex(c.publish_date || c.updated_at || c.created_at || dateStr);
      if (Number.isFinite(d) && d <= cutoff) continue;      // 超7 天，不参与去重
      const t = normTitle(c.title || '');
      if (t) set.add(t);
      const kp = (c.extra_json && c.extra_json.topic_key) || c.topic_key || '';
      if (kp) set.add('kp:' + String(kp).toLowerCase());
    }
    return set;
  }
  // 候选是否与近 7 天重复（标题归一后比较；命中则丢弃该候选）
  function isDuplicate(fpSet, title, topicKey) {
    const t = normTitle(title || '');
    if (t && fpSet.has(t)) return true;
    if (topicKey && fpSet.has('kp:' + String(topicKey).toLowerCase())) return true;
    return false;
  }
  // ② 「永不重复」系列（WorkBuddy 使用技巧）：返回已用过的标题集合
  function usedSeriesTitles(db, typeKey) {
    const set = new Set();
    const all = (db.refreshArchive || []).concat(db.refreshCard || []);
    for (const c of all) if (c && c.type === typeKey && c.title) set.add(normTitle(c.title));
    return set;
  }
  // ③ 同类主题隔日交替（极宏观 / 极微观）：按内容日奇偶决定本轮主打哪一侧
  function altSide(dateStr) { return (dayIndex(dateStr) % 2 === 0) ? 'macro' : 'micro'; }

  // 抓取 → 类型槽位 → 改写（缓存优先）→ 入库；任何失败都降级而非抛空
  async function run(dateStr, slot) {
    slot = (typeof slot === 'number') ? slot : slotOf(Date.now());
    const c = cfg();
    const db = ensureShape();
    const now = Date.now();
    const meta = db.refreshMeta;
    const ck = cycleKeyOf(dateStr, slot);
    meta.lastDate = dateStr; meta.lastStatus = 'running'; meta.lastAt = new Date().toISOString(); meta.lastError = '';
    save(true);

    // Step 2 抓取
    let raw = [];
    const fetchOne = async s => {
      try {
        const xml = await fetchWithTimeout(s.url, c.fetchTimeoutMs);
        return parseFeed(xml, c.perSourceLimit).map(it => (it.sourceName = s.name, it.srcCat = s.category, it.srcType = s.type, it));
      } catch (e) { log('[refresh] 源失败 ' + s.name + ': ' + e.message); return []; }
    };
    const batches = await Promise.all(c.sources.map(fetchOne));
    batches.forEach(b => { raw = raw.concat(b); });
    log('[refresh] 抓取到候选 ' + raw.length + ' 条 / 源 ' + c.sources.length + ' 个');

    // Step 3 去重 + 打分 + 归类 + 内容类型
    const scored = [];
    raw.forEach(it => {
      const nt = normTitle(it.title);
      if (nt.length < 4) return;
      if (scored.some(x => jaccard(x.nt, nt) > 0.6)) return;
      it.nt = nt; it.cat = assignCat(it, it.srcCat); it.score = scoreItem(it, now);
      it.type = (it.srcType && (CATS.find(cc => cc.key === it.cat) || {}).types || []).some(t => t.k === it.srcType)
        ? it.srcType : assignType(it, it.cat);
      scored.push(it);
    });
    scored.sort((a, b) => b.score - a.score);

    // v4.0 类型槽位填充（类型优先、同 nt 不跨栏目、synth 槽留给本地池）
    const cache = buildCacheIndex(db);
    const chosen = {};
    const usedKey = new Set();
    CATS.forEach(cat => { chosen[cat.key] = fillSlots(cat, scored.filter(it => it.cat === cat.key), usedKey); });
    // 今日 Boss 兜底：Boss 槽全空时用全局最高分顶第一个空槽
    if (!chosen.boss.some(s => s && s.it) && scored.length) {
      const it = scored.find(x => !usedKey.has(x.nt));
      if (it) {
        const i = chosen.boss.findIndex(s => !s || s.synth);
        if (i >= 0) { chosen.boss[i] = { type: chosen.boss[i] ? chosen.boss[i].type : 'dom', it }; usedKey.add(it.nt); }
      }
    }
    log('[refresh] 槽位统计 ' + CATS.map(cat => cat.key + '=' + chosen[cat.key].filter(s => s && (s.it || s.synth)).length + '/' + cat.types.length).join(' '));

    // 组装改写任务
    // v4.0：借位补满的卡不显示槽位类型标签，改显示「它自己的类型」（无类型则留空），避免误导
    const tasks = [];
    const tnorm = (s, t) => (s.borrowed ? { k: t.k, label: s.ownLabel || '' } : t);
    CATS.forEach(cat => chosen[cat.key].forEach((s, i) => {
      if (s && s.it) tasks.push({ cat: cat.key, type: tnorm(s, cat.types[i]), it: s.it });
    }));

    // Step 4/5 改写：缓存命中 0 token；未命中才调 AI（双闸封顶）；通道异常立即 halted
    let aiCalls = 0, cacheHits = 0, halted = false, aiErrKind = '', aiErrMsg = '';
    if (meta.aiCallsDate !== dateStr) { meta.aiCallsDate = dateStr; meta.aiCalls = 0; }
    let dayCalls = Number(meta.aiCalls) || 0;
    const results = [];
    const markType = (o, t) => Object.assign(o, { type: t.k, type_label: t.label || '' });
    const worker = async () => {
      while (tasks.length && !halted) {
        const job = tasks.shift();
        const hit = cache.get(job.it.nt);
        let card = null, err = '';
        if (hit) { card = Object.assign({}, hit, { ai: true }); cacheHits++; }
        else if (callAI && aiCalls < c.aiCallsPerCycleMax && dayCalls < c.aiCallsPerDayMax) {
          aiCalls++; dayCalls++;
          for (let attempt = 0; attempt <= c.maxRetryPerItem && !card; attempt++) {
            try {
              const rawOut = await callAI(buildRewritePrompt(job.it, job.cat, job.type, findSeriesPrev(db)), [], 1400, c.aiTimeoutMs);
              const obj = parseJsonLoose(rawOut);
              card = normalizeAiCard(obj, job.it);
              if (!card && obj) err = '自检未通过或字段不合规';
            } catch (e) {
              err = String(e.message || e).slice(0, 80);
              const k = kindOf(e);
              if (k === 'limit' || k === 'auth' || k === 'nokey') { halted = true; aiErrKind = k; aiErrMsg = err; break; }
            }
          }
        } else if (!callAI) { err = 'AI 通道未配置'; halted = true; aiErrKind = 'nokey'; aiErrMsg = err; }
        if (card) {
          // 命中缓存也重新铸号（id/sort_order 一律由 cardFrom 重算），只搬运文案与图
          results.push(cardFrom(markType(Object.assign(card, {
            degraded: false, mode: 'ai', cover_url: card.cover_url || job.it.img || '', src_nt: job.it.nt
          }), job.type), dateStr, slot, job.cat, 0));
        } else {
          log('[refresh] 降级为素材卡（' + job.cat + '/' + job.type.k + '）：' + err);
          results.push(cardFrom(markType(Object.assign(rawCard(job.it, job.cat, dateStr), { degraded: true, mode: 'raw' }), job.type), dateStr, slot, job.cat, 0));
        }
      }
    };
    await Promise.all([worker(), worker()]);
    meta.aiCalls = dayCalls;
    if (halted) {
      // 通道不可用/额度耗尽：队列里剩下的候选同样只能降级（不调 AI）
      const rest = tasks.splice(0);
      rest.forEach(job => results.push(cardFrom(markType(Object.assign(rawCard(job.it, job.cat, dateStr), { degraded: true, mode: 'raw' }), job.type), dateStr, slot, job.cat, 0)));
      if (rest.length) log('[refresh] 通道' + aiErrKind + '，剩余 ' + rest.length + ' 条直接降级为素材卡');
      recordAi({ ok: false, kind: aiErrKind, status: 0, at: Date.now(), err: aiErrMsg });
    } else if (callAI && results.some(r => r.mode === 'ai')) {
      recordAi({ ok: true, kind: 'ok', status: 200, at: Date.now(), err: '' });
    }

    // ========== v5.0 空槽兜底：按类型生成专属内容（0 token 池 → AI 生成 → 离线包）==========
    // 顺序：① v5.0 专属生成器（Boss 聚合卡 / 各栏目 synth 类型）② 旧本地池 ③ 离线包
    // 若全部失败 → 保留上一版对应条目并标记 stale（需求 1.1「不得用低质内容凑数」）
    const fpSet = recentFingerprints(db, dateStr);          // 近 7 天指纹（需求 1.3）
    const v5Made = {};                                        // 记录已成功生成的类型，避免重复调用
    const staleSlots = [];

    for (const cat of CATS) {
      for (let i = 0; i < cat.types.length; i++) {
        const t = cat.types[i];
        const slotTaken = chosen[cat.key][i] && chosen[cat.key][i].it;
        if (slotTaken) continue;
        if (results.some(r => r.category === cat.key && r.type === t.k)) continue;
        if (v5Made[t.k]) { results.push(v5Made[t.k]); continue; }
        if (dayCalls >= c.aiCallsPerDayMax) { staleSlots.push(cat.key + '/' + t.k); continue; }

        // ---- ① v5.0 专属生成器 ----
        if (t.k === 'brief' || t.synth) {
          const isBrief = t.k === 'brief';
          const used = t.neverRepeat ? usedSeriesTitles(db, t.k) : null;
          const prompt = isBrief ? buildBriefPrompt(scored, dateStr) : buildSynthPrompt(t.k, cat.key, dateStr, used || new Set());
          try {
            dayCalls++; meta.aiCalls = dayCalls;
            const rawOut = await callAI(prompt, [], isBrief ? 3000 : 1600, isBrief ? 45000 : c.aiTimeoutMs);
            const obj = parseJsonLoose(rawOut);
            if (obj && obj.title && obj.summary) {
              const base = {
                title: clip(fixBanned(obj.title), 20),
                summary: clip(fixBanned(obj.summary), isBrief ? 300 : 80),
                relation_line: clip(fixBanned(obj.relation_line || ''), 100) || '今天这条，值得多看一眼。',
                source_name: isBrief ? '今日汇总' : '编辑部',
                source_url: '',
                extra_json: {}, ai: true, mode: 'ai', degraded: false
              };
              if (isBrief) {
                // 聚合卡：拆出 10 条快讯，每条独立链接；校验国际/国内各 5 条
                const bs = Array.isArray(obj.briefs) ? obj.briefs : [];
                const ints = bs.filter(b => b && String(b.g).toLowerCase() === 'intl' && String(b.text || '').trim());
                const doms = bs.filter(b => b && String(b.g).toLowerCase() !== 'intl' && String(b.text || '').trim());
                if (ints.length >= 5 && doms.length >= 5) {
                  base.extra_json.briefs = ints.slice(0, 5).concat(doms.slice(0, 5)).map(b => ({
                    g: String(b.g).toLowerCase() === 'intl' ? 'intl' : 'dom',
                    text: clip(fixBanned(b.text), 120),
                    source_name: clip(fixBanned(b.source_name || '综合'), 20),
                    source_url: String(b.source_url || '').trim(),
                    domain: b.domain || ''
                  }));
                  // v5.0 修正：确保「新材料 / 生物医药 / 全球AI」三个指定领域各至少 1 条。
                  //   原实现只在模型已给出的 10 条里按关键词**标记**（domain），而当某领域当天确实
                  //   没有对应新闻（如生物医药）时就永远补不上——因为模型不允许编造，素材池里没有就是没有。
                  //   现在改为：缺失领域从已抓取素材中按领域关键词定向检索，挑出最相关的一条，
                  //   用 AI 改写成快讯格式补进去；实在找不到（如本地无外网）才退化为标记。
                  //   注：材料/医药两组关键词必须「精确」，早期版本把「芯片」「显卡驱动」也算成新材料，
                  //   导致补出来的是 IT 新闻而非材料突破——故要求出现「突破/研制/研发/首次/量产/合成」等动作词。
                  const DOMAIN_KW = {
                    // 注意：领域词要覆盖"机构名/疾病名/技术名"等真实新闻用语，
                    // 否则像「世界卫生组织发布…路线图」「AI企业完成融资」这类真新闻会被漏掉。
                    material: /(新材料|纳米|复合材料|石墨烯|超导|陶瓷|合金|晶体|碳纤维|纤维|涂层|薄膜|材料|锂电|电池|光伏|半导体)/i,
                    bio: /(生物医药|医药|医疗|新药|疫苗|基因|细胞|临床|肿瘤|抗体|药物|医学|疾控|公共卫生|卫生组织|疾病|疗法|手术|制药)/i,
                    ai: /(人工智能|大模型|AI|AIGC|机器学习|深度学习|智能体|Agent|GPT|算力|神经网络)/i
                  };
                  const DOMAIN_ACTION = /突破|研制|研发|首次|首个|量产|合成|发布|投入|获批|临床|证实|发现|全球|新一代|国产/;
                  const DOMAIN_LABEL = { material: '新材料', bio: '生物医药', ai: 'AI' };
                  for (const d of ['material', 'bio', 'ai']) {
                    if (base.extra_json.briefs.some(b => b.domain === d)) continue;
                    const kwRe = DOMAIN_KW[d];
                    // ① 先看现有 10 条里有没有内容其实属于该领域（只是没标）→ 直接补标
                    const inText = base.extra_json.briefs.find(b => !b.domain && kwRe.test(b.text) && DOMAIN_ACTION.test(b.text));
                    if (inText) { inText.domain = d; continue; }
                    // ② 现有 10 条确实没有 → 从当天抓取素材里定向捞一条
                    //    排序：先要求「领域词 + 突破动作词」同时命中（最像真突破），再退而只看领域词
                    const pool = (scored || []).filter(it => kwRe.test(it.title + ' ' + clip(it.desc || '', 220)));
                    const strong = pool.filter(it => DOMAIN_ACTION.test(it.title + ' ' + clip(it.desc || '', 220)));
                    const cands = (strong.length ? strong : pool).slice(0, 3);
                    if (!cands.length) {
                      log('[refresh] 聚合卡缺「' + DOMAIN_LABEL[d] + '」，当日素材里也无相关内容（不编造）');
                      continue;
                    }
                    // ③ 交给 AI 改写成 2-3 句快讯（含"意味着什么"）；AI 判定不适用则试下一个候选
                    let picked = null;
                    for (const cd of cands) {
                      try {
                        const dp = '你是给初中生写新闻快讯的编辑。请把下面这条素材改写成 2-3 句快讯，必须讲清「谁 / 做了什么 / 意味着什么」。'
                          + '这条将被归入【' + DOMAIN_LABEL[d] + '】领域。'
                          + '**先判断素材是否真的属于该领域的「技术/产品突破」**：如果它只是该领域的一般资讯、'
                          + '与突破无关（例如显卡驱动、办公软件、财报营销等），请只输出 {"text":""} 表示不适用，**绝对不要硬凑**。'
                          + '若适用，禁止编造素材里没有的信息。'
                          + '只输出 JSON：{"text":"","source_name":"","source_url":""}\n'
                          + '标题：' + cd.title + '\n摘要：' + clip(cleanBoilerplate(cd.desc || ''), 500)
                          + '\n来源媒体：' + (cd.sourceName || '') + '\n链接：' + (cd.link || '');
                        dayCalls++; meta.aiCalls = dayCalls;
                        const dw = await callAI(dp, [], 900, c.aiTimeoutMs);
                        const dj = parseJsonLoose(dw) || {};
                        const dt = clip(fixBanned(dj.text || ''), 120);
                        if (dt.length >= 20) { picked = { text: dt, src: dj.source_name || cd.sourceName, url: dj.source_url || cd.link }; break; }
                      } catch (e2) { log('[refresh] 领域补写异常（' + d + '）：' + String(e2.message || e2).slice(0, 50)); }
                    }
                    if (picked) {
                      // 替换掉 10 条里「信息量最低」的一条（摘要最短的），保持总数仍为 10
                      let idx = 0;
                      for (let i = 1; i < base.extra_json.briefs.length; i++) {
                        if (base.extra_json.briefs[i].text.length < base.extra_json.briefs[idx].text.length) idx = i;
                      }
                      base.extra_json.briefs[idx] = {
                        g: base.extra_json.briefs[idx].g,
                        text: picked.text,
                        source_name: clip(fixBanned(picked.src || '综合'), 20),
                        source_url: String(picked.url || '').trim(),
                        domain: d
                      };
                      log('[refresh] 聚合卡补入「' + DOMAIN_LABEL[d] + '」定向快讯：' + picked.text.slice(0, 24));
                    } else {
                      log('[refresh] 聚合卡「' + DOMAIN_LABEL[d] + '」候选均被判定不适用（宁缺毋滥）');
                    }
                  }
                  base.source_name = '今日汇总 · 10 条';
                } else {
                  log('[refresh] Boss 聚合卡国际/国内条数不足（' + ints.length + '/' + doms.length + '），本槽标记保留旧版');
                  staleSlots.push(cat.key + '/' + t.k); continue;
                }
              } else {
                // 普通 synth：把专属字段平铺进 extra_json（前端按类型取用）
                ['steps', 'predictions', 'items', 'loop', 'scene', 'check', 'use_it', 'myth_busted', 'why_it_works', 'analogy', 'scale', 'answer', 'hint', 'place', 'country', 'why', 'case', 'subject', 'prompt', 'tip'].forEach(k => {
                  if (obj[k] !== undefined) base.extra_json[k] = obj[k];
                });
                if (t.k === 'fun_riddle') base.extra_json.riddle = true;
                if (t.k === 'fun_en') base.extra_json.copyable = true;
              }
              const card = cardFrom(markType(Object.assign(base), t), dateStr, slot, cat.key, 0);
              if (!isDuplicate(fpSet, card.title, t.k === 'ai_wb' ? 'wb:' + normTitle(card.title) : '')) {
                results.push(card); v5Made[t.k] = card;
              } else {
                log('[refresh] 生成内容与近 7 天重复，丢弃：' + clip(card.title, 20));
                staleSlots.push(cat.key + '/' + t.k);
              }
              continue;
            }
            log('[refresh] v5.0 生成器返回不合规（' + cat.key + '/' + t.k + '），走本地池兜底');
          } catch (e) {
            log('[refresh] v5.0 生成器异常（' + cat.key + '/' + t.k + '）：' + String(e.message || e).slice(0, 80));
          }
        }

        // ---- ② 旧本地池 / ③ 离线包 ----
        let made = null;
        if (t.synth) { const f = pickFunCards(dateStr, 1, t.k)[0]; if (f) made = f; }
        if (!made && t.k === 'brief') made = packBrief(scored.filter(x => x.cat === cat.key && !usedKey.has(x.nt)));
        if (!made) { const o = pickOffline(dateStr, cat.key, 1, t.k)[0]; if (o) made = o; }
        if (made) {
          const card = cardFrom(markType(Object.assign({ extra_json: {} }, made, { mode: made.mode || (t.synth ? 'pool' : 'offline'), degraded: false }), t), dateStr, slot, cat.key, 0);
          results.push(card); v5Made[t.k] = card;
        } else {
          // 全部来源都凑不出 → 需求 1.1：保留上一版对应条目并标记「暂无更新」
          staleSlots.push(cat.key + '/' + t.k);
        }
      }
    }

    // v5.0：某槽凑不齐时，用上一版该栏同类型条目补位并打stale 标记（绝不拿低质内容凑数、也绝不缺条）
    if (staleSlots.length) {
      const prevAll = (db.refreshArchive || []).concat(db.refreshCard || []);
      for (const key of staleSlots) {
        const [ck_, tk] = key.split('/');
        const prev = prevAll.find(c => c && c.category === ck_ && c.type === tk);
        if (prev) {
          const reuse = Object.assign({}, prev, {
            id: '', cover_url: prev.cover_url || '', stale: true,
            stale_note: '今日暂无更新（这条是上一次的内容）',
            updated_at: new Date().toISOString()
          });
          const card = cardFrom(markType(reuse, CATS.find(x => x.key === ck_).types.find(t => t.k === tk)), dateStr, slot, ck_, 0);
          results.push(card);
          log('[refresh] 保留旧条目并标记 stale：' + key);
        }
      }
    }

    // 排序：栏目顺序 + 类型槽位顺序；编号重排（id 重新铸号，保证本周期内唯一）
    results.sort((a, b) => {
      const d = CAT_KEYS.indexOf(a.category) - CAT_KEYS.indexOf(b.category);
      if (d) return d;
      return (TYPE_KEYS[a.category] || []).indexOf(a.type) - (TYPE_KEYS[b.category] || []).indexOf(b.type);
    });
    const cnt = {};
    const finalCards = results.map((r, i) => {
      cnt[r.category] = (cnt[r.category] || 0) + 1;
      return Object.assign(r, { sort_order: i + 1, id: 'rf-' + dateStr.replace(/-/g, '') + '-d' + slot + '-' + r.category + '-' + cnt[r.category] });
    });

    // AI 前线的「可立刻上手玩的东西」：AI 未给时从玩法池轮换补
    finalCards.forEach(r => {
      if (r.category === 'ai' && !(r.extra_json && r.extra_json.playable)) {
        const p = pickPlayable(dateStr);
        if (p) r.extra_json = Object.assign({}, r.extra_json, { playable: p });
      }
    });

    // Step 6 归档限流（同日旧轮丢弃 / 跨日归档）→ 写入本周期（整体替换，保证幂等）
    const sweep = archiveSweep(db, dateStr, ck);
    db.refreshCard = finalCards.slice();
    const modes = {};
    finalCards.forEach(r => modes[r.mode] = (modes[r.mode] || 0) + 1);
    const mode = Object.keys(modes).sort((a, b) => modes[b] - modes[a])[0] || 'none';
    meta.lastStatus = finalCards.length ? 'ok' : 'stale';
    meta.lastMode = mode;
    meta.lastError = '';
    meta.lastCycleKey = ck;
    meta.lastCycleAt = new Date().toISOString();
    db.refreshMeta.triggeredDates = ((db.refreshMeta.triggeredDates || []).concat(dateStr)).slice(-7);
    save(true);
    log('[refresh] 完成：' + finalCards.length + ' 张（缓存命中 ' + cacheHits + ' / AI 调用 ' + aiCalls + '），mode=' + mode + '，归档 ' + sweep.archived + ' / 丢弃 ' + sweep.dropped + ' / 清理 ' + sweep.pruned);
    return { ok: true, count: finalCards.length, mode, cacheHits, aiCalls };
  }

  // ==================== v3.2 就地升级：把当日「素材卡」重新过一遍 AI 改写 ====================
  // 设计要点（务必遵守）：
  //   ① 只动 publish_date===dateStr 且 mode==='raw' 的卡；pool/offline 卡是正常补位，不算降级，不碰。
  //   ② 绝不调用 cardFrom（会重算 id）——必须保留原 id 与 sort_order，否则前端 localStorage 的已读状态会错乱。
  //   ③ 「先算后写」：所有 AI 结果先收集进 plans，最后一次性 commit + 单次 save(true)；失败卡原样保留（无需回滚）。
  //   ④ 旧卡没有 _src（升级前生成的素材卡）→ 用卡片自身字段回填素材，照样就地升级，永不整天重跑。
  function srcOf(card) {
    if (card.extra_json && card.extra_json._src) return card.extra_json._src;
    return { title: card.title || '', desc: card.summary || '', link: card.source_url || '', sourceName: card.source_name || '' };
  }
  async function upgradeCards(dateStr) {
    const db = ensureShape(); const c = cfg();
    const targets = db.refreshCard
      .filter(x => x.publish_date === dateStr && x.status === 1 && x.mode === 'raw')
      .slice(0, UPGRADE_BATCH_MAX);
    if (!targets.length) return { ok: false, reason: 'no_target', upgraded: 0 };
    const plans = []; let limit = false, lastKind = '';
    const queue = targets.slice();
    const worker = async () => {
      while (queue.length && !limit) {
        const card = queue.shift();
        const src = srcOf(card);
        for (let attempt = 0; attempt <= c.maxRetryPerItem; attempt++) {
          try {
            const rawOut = await callAI(buildRewritePrompt(src, card.category), [], 1400, c.aiTimeoutMs);
            const nk = normalizeAiCard(parseJsonLoose(rawOut), { title: src.title, link: src.link, sourceName: src.sourceName });
            if (nk) { plans.push({ id: card.id, nk }); break; }
          } catch (e) {
            lastKind = kindOf(e);
            if (lastKind === 'limit' || lastKind === 'auth' || lastKind === 'nokey') {
              limit = true;
              recordAi({ ok: false, kind: lastKind, status: (e && e.status) || 0, at: Date.now(), err: String((e && e.message) || e).slice(0, 120) });
              break;
            }
          }
        }
      }
    };
    await Promise.all([worker(), worker()]);
    if (todayStr() !== dateStr) return { ok: false, reason: 'date_rolled', upgraded: 0 };   // 跨日：放弃写入
    let upgraded = 0;
    plans.forEach(p => {
      const card = db.refreshCard.find(x => x.id === p.id && x.publish_date === dateStr && x.mode === 'raw');
      if (!card) return;
      const ej = Object.assign({}, card.extra_json || {}, p.nk.extra_json || {});
      delete ej._src;                                        // _src 用完即弃，绝不下发前端
      card.title = p.nk.title; card.summary = p.nk.summary; card.relation_line = p.nk.relation_line;
      card.source_name = p.nk.source_name; card.source_url = p.nk.source_url;
      card.extra_json = ej;
      card.mode = 'ai'; card.degraded = false;
      card.updated_at = new Date().toISOString();
      upgraded++;
    });
    if (upgraded) {
      const modes = {}; db.refreshCard.forEach(x => modes[x.mode] = (modes[x.mode] || 0) + 1);
      db.refreshMeta.lastMode = Object.keys(modes).sort((a, b) => modes[b] - modes[a])[0] || db.refreshMeta.lastMode;
      save(true);
      log('[refresh] 就地升级完成：' + upgraded + '/' + targets.length + ' 张 → AI 改写版');
    } else {
      log('[refresh] 就地升级：本次 0 张成功（' + (lastKind || 'ai 未通过自检') + '）');
    }
    return { ok: upgraded > 0, upgraded, lastKind };
  }

  // 冷却时长：限流态用递增退避（5/15/30/60 分钟），正常 5 分钟
  function upgradeCooldown(m) {
    if (m.ai && m.ai.ok === false && m.ai.kind === 'limit') {
      const i = Math.min(Math.max((m.upgradeAttempts || 1) - 1, 0), UPGRADE_LIMIT_BACKOFF_MS.length - 1);
      return UPGRADE_LIMIT_BACKOFF_MS[i];
    }
    return UPGRADE_COOLDOWN_MS;
  }
  // 手动/自动升级入口：锁 + 熔断 + 冷却 + 日上限 四重闸
  function upgradeDaily(opts) {
    const dateStr = (opts && opts.date) || todayStr();
    const force = !!(opts && opts.force);
    const db = ensureShape(); const m = healMeta(db);
    if (state.busy) return { skipped: true, reason: 'busy', date: dateStr };
    const rawCnt = db.refreshCard.filter(x => x.publish_date === dateStr && x.status === 1 && x.mode === 'raw').length;
    if (!rawCnt) return { skipped: true, reason: 'nothing_to_upgrade', date: dateStr };
    if (!force) {
      if (circuitOpen() && circuit.kind === 'limit') return { skipped: true, reason: 'circuit_open', kind: 'limit', date: dateStr };
      const last = Date.parse(m.lastUpgradeAt || '') || 0;
      const cd = upgradeCooldown(m);
      if (last && Date.now() - last < cd) return { skipped: true, reason: 'cooldown', retryAfterMs: cd - (Date.now() - last), date: dateStr };
      if ((m.upgradeAttempts || 0) >= UPGRADE_MAX_PER_DAY) return { skipped: true, reason: 'daily_cap', date: dateStr };
    }
    state.upgrading = true; state.busy = true;
    m.lastUpgradeAt = new Date().toISOString();
    m.upgradeAttempts = (m.upgradeAttempts || 0) + 1;
    m.upgradeAttemptsDate = dateStr;
    save();
    const p = (async () => {
      const probe = await probeArk(true);
      if (!probe.ok) return { ok: false, upgraded: 0, kind: probe.kind };
      return await upgradeCards(dateStr);
    })()
      .catch(e => { log('[refresh] 升级失败: ' + (e && e.message)); return { ok: false, upgraded: 0, error: String((e && e.message) || e) }; })
      .finally(() => { state.upgrading = false; state.busy = false; try { save(true); } catch (e) {} });
    return { started: true, date: dateStr, targets: rawCnt, upgraded: 0, promise: p };
  }

  // 统一触发器：viewToday（页面轮询）与 watchdog（后台定时）都走这里，四重闸确保不会请求风暴
  function scheduleUpgrade(dateStr, reason) {
    if (state.busy) return;
    const db = ensureShape(); const m = healMeta(db);
    const rawCnt = db.refreshCard.filter(x => x.publish_date === dateStr && x.status === 1 && x.mode === 'raw').length;
    if (!rawCnt) return;
    if (circuitOpen() && circuit.kind === 'limit') return;
    const last = Date.parse(m.lastUpgradeAt || '') || 0;
    if (last && Date.now() - last < upgradeCooldown(m)) return;
    if ((m.upgradeAttempts || 0) >= UPGRADE_MAX_PER_DAY) return;
    const r = upgradeDaily({ date: dateStr });
    if (r.promise) r.promise.catch(() => {});
    if (r.started) log('[refresh] 自动触发 AI 升级（' + reason + '，待升级 ' + rawCnt + ' 张）');
  }

  // v5.0 幂等触发：每天 09:00 一轮，以「内容日」为幂等键（需求 2）
//   · 全局内容：任一账号登录触发后，其余账号当天不再触发（读的是同一个 refreshCard 数组）
//   · 失败重试上限 3 次（需求 2.3），失败保留上一版内容不清空
function ensureCycle(opts) {
    // v5.0：以「内容日」为准（09:00 前算前一天），保证 08:00 打开仍看到昨天那批
    const dateStr = (opts && opts.date) || contentDateOf(Date.now());
    const slot = (opts && typeof opts.slot === 'number') ? opts.slot : slotOf(Date.now());
    const force = !!(opts && opts.force);
    const db = ensureShape();
    const m = healMeta(db);
    const ck = cycleKeyOf(dateStr, slot);
    // 幂等：当日已有卡片 → 全局跳过（所有账号共享，天然不会重复跑）
    const hasCycle = db.refreshCard.some(x => x.cycle_key === ck && x.status === 1);
    if (state.busy) return { skipped: true, reason: 'running', date: dateStr, cycle_key: ck };
    if (!force) {
      if (hasCycle) {
        if (opts && opts.upgrade) return upgradeDaily({ date: dateStr, force: false });
        return { skipped: true, reason: 'already_generated', date: dateStr, cycle_key: ck };
      }
      // v5.0：重试上限 3 次（需求 2.3）。只统计"本内容日"的失败次数
      if (m.retryDate === dateStr && (m.retryCount || 0) >= MAX_RETRY_DAILY) {
        return { skipped: true, reason: 'retry_cap', date: dateStr, cycle_key: ck };
      }
      const lastAt = Date.parse(m.lastCycleAt || '') || 0;
      if (lastAt && Date.now() - lastAt < cfg().cycleMinGapMs) {
        return { skipped: true, reason: 'min_gap', retryAfterMs: cfg().cycleMinGapMs - (Date.now() - lastAt), date: dateStr, cycle_key: ck };
      }
    }
    state.running = true; state.busy = true; state.startedAt = Date.now();
    if (m.retryDate !== dateStr) { m.retryDate = dateStr; m.retryCount = 0; }
    try { save(true); } catch (e) {}
    const p = run(dateStr, slot)
      .then(r => {
        // 成功 → 清零重试计数
        try { const d = ensureShape(); d.refreshMeta.retryDate = dateStr; d.refreshMeta.retryCount = 0; save(true); } catch (e) {}
        return r;
      })
      .catch(e => {
        state.lastError = String(e && e.message || e);
        //失败 → 累计重试次数，并保留上一版内容（绝不清空 refreshCard）
        try {
          const d = ensureShape();
          d.refreshMeta.retryDate = dateStr;
          d.refreshMeta.retryCount = (d.refreshMeta.retryCount || 0) + 1;
          d.refreshMeta.lastStatus = 'stale';
          d.refreshMeta.lastError = state.lastError;
          save(true);
          log('[refresh] 流水线失败（第 ' + d.refreshMeta.retryCount + '/' + MAX_RETRY_DAILY + ' 次，保留上一版内容）: ' + state.lastError);
        } catch (e2) {}
      })
      .finally(() => { state.running = false; state.busy = false; });
    return { started: true, date: dateStr, slot, cycle_key: ck, promise: p };
  }
  const ensureDaily = opts => ensureCycle(opts);   // 兼容旧调用名

  // 去掉内部字段（_src 素材 / src_nt 缓存指纹），避免下发给前端
  function publicCard(c) {
    let out = c;
    if (out.src_nt !== undefined) { out = Object.assign({}, out); delete out.src_nt; }
    if (out.extra_json && out.extra_json._src) {
      if (out === c) out = Object.assign({}, out);
      const ej = Object.assign({}, out.extra_json); delete ej._src;
      out.extra_json = ej;
    }
    return out;
  }
  // GET /api/refresh/today 的载荷
  function viewToday() {
    const dateStr = contentDateOf(Date.now());   // v5.0：内容日（09:00 为界）
    const slot = slotOf(Date.now());
    const ck = cycleKeyOf(dateStr, slot);
    const db = ensureShape();
    const c = cfg();
    const today = db.refreshCard.filter(x => x.cycle_key === ck && x.status === 1).sort((a, b) => a.sort_order - b.sort_order);
    const rawCnt = today.filter(x => x.mode === 'raw').length;
    // 只有「确实记录到失败（带 kind）」才判为异常；未探测过（kind 为空）按正常显示
    const aiRec = db.refreshMeta.ai || {};
    const aiHealth = {
      ok: !(aiRec.ok === false && aiRec.kind),
      kind: aiRec.kind || '', at: aiRec.at || 0, until: circuit.until
    };
    // v5.0：下次更新 = 下一个 09:00
    const nextUpdateAt = Date.now() + msToNextDaily(Date.now());
    // 双保险之一：打开/刷新页面时，若本周期仍有素材卡且额度已恢复 → 自动就地升级（异步，不阻塞本次响应）
    if (rawCnt) scheduleUpgrade(dateStr, 'view');
    if (today.length) {
      return {
        ok: true, publish_date: dateStr, cycle_key: ck, next_update_at: nextUpdateAt, cards: today.map(publicCard), is_stale: false,
        generating: state.running, upgrading: state.upgrading, degraded: rawCnt > 0, upgradable: rawCnt,
        stale_cnt: today.filter(x => x.stale).length,   // v5.0：今日暂无更新的条数
        mode: (db.refreshMeta && db.refreshMeta.lastMode) || 'ai',
        ai_health: aiHealth,
        categories: CATS, archive_enabled: c.archiveEnabled
      };
    }
    // 本周期还没有 → 若已有历史卡片则作为「上一批内容」返回（绝不返回空白界面）
    const past = db.refreshCard.concat(db.refreshArchive).filter(x => x.publish_date < dateStr)
      .sort((a, b) => (a.publish_date < b.publish_date ? 1 : -1));
    const lastDate = past.length ? past[0].publish_date : '';
    if (lastDate) {
      return {
        ok: true, publish_date: dateStr, cycle_key: ck, next_update_at: nextUpdateAt, content_date: lastDate, is_stale: true,
        cards: past.filter(x => x.publish_date === lastDate).sort((a, b) => a.sort_order - b.sort_order).map(publicCard),
        generating: state.running, upgrading: state.upgrading, degraded: false, upgradable: 0, stale_cnt: 0,
        mode: (db.refreshMeta && db.refreshMeta.lastMode) || '', ai_health: aiHealth, categories: CATS, archive_enabled: c.archiveEnabled
      };
    }
    return { ok: true, publish_date: dateStr, cycle_key: ck, next_update_at: nextUpdateAt, cards: [], is_stale: false, generating: state.running, upgrading: state.upgrading, degraded: false, upgradable: 0, stale_cnt: 0, mode: '', ai_health: aiHealth, categories: CATS, archive_enabled: c.archiveEnabled };
  }
  function viewArchive(dateStr) {
    const c = cfg();
    if (!c.archiveEnabled) return { ok: false, disabled: true, error: '历史回看未开启（refresh_sources.yaml: archive_enabled）' };
    const db = ensureShape();
    const all = db.refreshCard.concat(db.refreshArchive);
    if (!dateStr) {
      const dates = Array.from(new Set(all.map(x => x.publish_date))).sort().reverse();
      return { ok: true, dates };
    }
    return { ok: true, date: dateStr, cards: all.filter(x => x.publish_date === dateStr).sort((a, b) => a.sort_order - b.sort_order).map(publicCard) };
  }
  function status() {
    const db = ensureShape();
    const c = cfg();
    const today = todayStr();
    return {
      ok: true, running: state.running, upgrading: state.upgrading, startedAt: state.startedAt,
      meta: db.refreshMeta, ai: db.refreshMeta.ai, today,
      todayCount: db.refreshCard.filter(x => x.publish_date === today).length,
      upgradable: db.refreshCard.filter(x => x.publish_date === today && x.status === 1 && x.mode === 'raw').length,
      archiveCount: (db.refreshArchive || []).length,
      archiveEnabled: c.archiveEnabled, sourceCount: c.sources.length
    };
  }

  // 双保险之二：后台定时看守——即使没人打开页面，额度恢复后也会自动把素材卡升级为 AI 版
  function startWatchdog(opts) {
    const iv = (opts && opts.intervalMs) || 10 * 60e3;
    if (watchdogTimer) clearInterval(watchdogTimer);
    const tick = async () => {
      try {
        const db = ensureShape(); const dateStr = todayStr();
        const rawCnt = db.refreshCard.filter(x => x.publish_date === dateStr && x.status === 1 && x.mode === 'raw').length;
        const unhealthy = db.refreshMeta.ai && db.refreshMeta.ai.ok === false;
        if (!rawCnt && !unhealthy) return;
        const probe = await probeArk(unhealthy && db.refreshMeta.ai.kind === 'limit');
        if (probe.ok && rawCnt) scheduleUpgrade(dateStr, 'watchdog');
      } catch (e) { log('[refresh] watchdog: ' + (e && e.message)); }
    };
    watchdogTimer = setInterval(tick, iv);
    if (watchdogTimer.unref) watchdogTimer.unref();          // 不阻塞进程退出（测试 require 时也不会挂住）
    const first = setTimeout(tick, 30e3);
    if (first.unref) first.unref();
    return { stop: () => { clearInterval(watchdogTimer); clearTimeout(first); } };
  }

  // ---------------- v5.0 每日调度器：每天 09:00（Asia/Shanghai）全量刷新一次 ----------------
//   首选方案= 服务端定时任务，不依赖任何账号登录状态（需求 2.2）
//   判重：以「内容日」为幂等键；当日已成功刷新则不再重复执行（一天仅一次）
  let schedulerTimer = null;
  function startScheduler(opts) {
    const iv = (opts && opts.intervalMs) || 60e3;      // 每分钟 tick 一次，条件满足才起一轮
    if (schedulerTimer) clearInterval(schedulerTimer);
    const tick = async () => {
      try {
        const db = ensureShape(); const m = healMeta(db);
        if (state.busy) return;                                   // 与 run/upgrade 共用全局单锁，天然互斥
        const dateStr = contentDateOf(Date.now());                // 内容日（09:00 为界）
        const slot = slotOf(Date.now());
        // v5.0：只有当天 09:00 之后才允许起轮；09:00 之前沿用昨天那批（不空跑）
        if (slot !== 1) return;
        const ck = cycleKeyOf(dateStr, slot);
        if (db.refreshCard.some(x => x.cycle_key === ck && x.status === 1)) return;  // 当日已刷新
        if (m.lastCycleKey === ck) return;
        // 重试上限 3 次（需求 2.3）
        if (m.retryDate === dateStr && (m.retryCount || 0) >= MAX_RETRY_DAILY) return;
        const r = ensureCycle({ date: dateStr });
        if (r.promise) r.promise.catch(() => {});
        if (r.started) log('[refresh] 每日 09:00 定时刷新启动（' + ck + '）');
      } catch (e) { log('[refresh] scheduler: ' + (e && e.message)); }
    };
    schedulerTimer = setInterval(tick, iv);
    if (schedulerTimer.unref) schedulerTimer.unref();             // 测试 require 时不挂住进程
    // 启动后 30 秒先跑一次（服务重启/部署后若当天还没刷，可尽快补上）
    const kick = setTimeout(() => { tick().catch(() => {}); }, 30e3);
    if (kick.unref) kick.unref();
    return { stop: () => { clearInterval(schedulerTimer); clearTimeout(kick); } };
  }

  return {
    ensureDaily, ensureCycle, viewToday, viewArchive, status, todayStr, contentDateOf, msToNextDaily, CATS, upgradeDaily, startWatchdog, startScheduler,
    aiHealth: () => ({ ok: !circuitOpen(), kind: circuit.kind, until: circuit.until, at: circuit.at }),
    _internals: { parseYamlSubset, parseFeed, pickImage, absImg, assignCat, assignType, scoreType, fillSlots, packBrief, scoreItem, hasBanned, normalizeAiCard, kindOf, healMeta, srcOf, rawCard, upgradeCards, probeArk, circuit, state, slotOf, cycleKeyOf, seasonOf, buildCacheIndex, buildFromPool, pickFunCards, pickOffline, pickPlayable, cardFrom, archiveSweep, publicCard, findSeriesPrev, cfg, normTitle, TYPE_KEYS, buildBriefPrompt, buildSynthPrompt, recentFingerprints, isDuplicate, usedSeriesTitles, altSide, DEDUP_DAYS, MAX_RETRY_DAILY }
  };
}

module.exports = createRefresh;
module.exports.CATS = CATS;
