/* =====================================================
   桃花岛 · 逍遥「错题铺」 前端 SPA
   ===================================================== */
'use strict';

// ---------- 常量 ----------
const SUBJECTS = ['语文','数学','英语','物理','化学'];  // 2026-12-03 聚焦：只保留主科，删生物/地理/历史/道法
const SUB_ICON = {'语文':'📖','数学':'📐','英语':'🔤','物理':'⚡','化学':'🧪','生物':'🌿','地理':'🌍','历史':'📜','道法':'⚖️'};
const SCIENCE = ['数学','物理','化学']; // 理科重逻辑步骤；文科重规范角度
const QTYPES = ['选择题','填空题','计算题','解答题','实验题','阅读题','作文题','材料分析题'];
const ERROR_CAUSES = [
  {v:'概念不清', falseErr:false}, {v:'审题失误', falseErr:true}, {v:'计算失误', falseErr:true},
  {v:'思路方法错误', falseErr:false}, {v:'答题不规范', falseErr:false}, {v:'知识遗忘', falseErr:false},
  {v:'时间不足', falseErr:true}, {v:'粗心大意', falseErr:true}
];
// 知识点树（9科，可持续扩展）
const KP_TREE = {
  '语文': {'基础知识':['字音字形','成语运用','病句修改','古诗文默写'], '阅读':['文言文阅读','现代文阅读','古诗鉴赏','名著阅读'], '写作':['记叙文写作','议论文写作','材料作文']},
  '数学': {'数与代数':['实数运算','整式与因式分解','一元二次方程','不等式与不等式组','分式'], '函数':['一次函数','反比例函数','二次函数','函数图象与性质'], '图形与几何':['全等三角形','相似三角形','勾股定理','圆的性质','四边形'], '统计与概率':['数据分析','概率初步']},
  '英语': {'词汇语法':['时态语态','从句','非谓语动词','词汇辨析','固定搭配'], '能力题型':['完形填空','阅读理解','语法填空','书面表达','听说训练']},
  '物理': {'力学':['运动和力','压强浮力','简单机械','功和机械能'], '电学':['电路分析','欧姆定律','电功率','电与磁'], '声光热':['声现象','光现象','透镜成像','物态变化','内能与热机']},
  '化学': {'基本概念':['物质构成','化学用语','质量守恒定律'], '元素化合物':['空气与氧气','水与溶液','碳和碳的氧化物','金属与金属材料','酸碱盐'], '实验与计算':['气体制取','实验探究','化学计算']},
  '生物': {'生物与细胞':['细胞结构','生物体的结构层次'], '生命活动':['光合作用','呼吸作用','人体消化呼吸循环','神经与激素调节'], '遗传进化':['遗传与变异','生物进化','生态系统']},
  '地理': {'自然地理':['地球与地图','气候与天气','地形与河流'], '人文地理':['人口与城市','农业与工业','交通运输'], '区域地理':['中国地理','世界地理','乡土地理']},
  '历史': {'中国古代史':['秦汉时期','隋唐时期','宋元时期','明清时期'], '中国近现代史':['列强侵华','近代化探索','新民主主义革命','社会主义建设'], '世界史':['古代文明','资本主义发展','两次世界大战','冷战与世界格局']},
  '道法': {'成长与道德':['青春成长','友谊与师长','文明与规则'], '法治':['法律常识','权利与义务','宪法精神'], '国情与责任':['国家利益','文化自信','责任担当','时事政治']}
};
const ALL_KP = sub => Object.entries(KP_TREE[sub]||{}).flatMap(([g,ks]) => ks.map(k => ({group:g, name:k})));
const BADGES = [
  {id:'first', icon:'🌱', name:'初露锋芒', desc:'录入第一道错题', cond: s => s.total >= 1},
  {id:'kill5', icon:'🗡️', name:'五连绝世', desc:'累计消灭 5 道错题', cond: s => s.killed >= 5},
  {id:'kill20', icon:'⚔️', name:'二十连斩', desc:'累计消灭 20 道错题', cond: s => s.killed >= 20},
  {id:'week', icon:'🔥', name:'七日不断', desc:'连续打卡 7 天', cond: s => s.streak >= 7},
  {id:'p100', icon:'💰', name:'小富翁', desc:'积分达到 100', cond: s => s.points >= 100},
  {id:'all9', icon:'🏝️', name:'九科俱全', desc:'9 个学科都有错题', cond: s => s.subjects >= 9},
  {id:'feynman', icon:'🎤', name:'小讲师', desc:'费曼复述得分 ≥ 80', cond: s => s.feynmanBest >= 80}
];

// ---------- 状态 ----------
const S = {
  token: localStorage.getItem('tp_token') || '',
  user: JSON.parse(localStorage.getItem('tp_user') || 'null'),
  tab: 'home',
  data: { questions: [], goals: [], checkins: [], points: 0, pointsLog: [] },
  // 录入流程
  pendingImages: [],   // {name, dataUrl}
  drafts: [],          // 待保存题目草稿
  // 筛选
  filter: { subject: '', status: '', kw: '', dateRange: '', dateFrom: '', dateTo: '' },
  coachKid: 'u1',
  users: [],                                       // 全部账号（/api/users），供归属学生选择与学生名展示
  addKid: localStorage.getItem('tp_add_kid') || 'u1',   // 录入页「归属学生」默认值（记住上次选择）
  bankKid: localStorage.getItem('tp_bank_kid') || 'all', // 错题铺学生视图（admin）：all=全部学生
  learnKid: localStorage.getItem('tp_learn_kid') || 'all', // 学习修炼学生视图（admin，v3 N1）
  anaKid: localStorage.getItem('tp_ana_kid') || 'all',   // 分析洞察学生视图（admin，v3 N1）
  bankManage: false,     // 错题铺多选管理模式（v3 N5）
  bankSel: new Set(),    // 多选已勾选的题目 id
  essayKid: localStorage.getItem('tp_essay_kid') || 'u1', // 作文评审学生视图（admin）
  essayStd: localStorage.getItem('tp_essay_std') || 'sz', // 评分标准：sz=深圳卷 ty=通用50 gk=高考60
  essayTab: 'grade',
  essays: [],            // 当前学生的作文列表
  essayDraft: { images: [], examType: '中考' }, // 作文上传草稿
  feynmanBest: JSON.parse(localStorage.getItem('tp_feynman') || '{}'),
  lab: null   // 2026.10.05 v2.3 中学生模拟实验（PhET 工具箱），由 lab.js 的 labInitState() 初始化
};
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = iso => { const d = String(iso || '').slice(0, 10); if (!d || d.length < 10) return ''; const p = d.split('-'); return p[0].slice(2) + '-' + p[1] + '-' + (+p[2]); };

// =====================================================
// v3 N1：学生昵称统一（数据库内部仍用账号 ID/原名，展示层全部用 通通/遥遥）
// =====================================================
const NICK = { '阿遥': '遥遥', '阿通': '通通' };
const nick = name => NICK[name] || name;
const nickOf = u => (u ? nick(u.name) : '');

// =====================================================
// v3 N2 核心：统一内容渲染管线（题干/解析/答案/一题多解/举一反三/费曼反馈全部复用）
// 安全链路：原文 → HTML 转义(esc) → 轻量 LaTeX→HTML 转换 → 换行/<b> 处理
// 纯本地 HTML+CSS 渲染，零外部依赖（不再依赖 MathJax CDN），渲染失败自动降级为纯文本，绝不空白
// =====================================================
function latexHtml(s) { // 输入已 esc
  const SYM = { times: '×', div: '÷', pm: '±', mp: '∓', cdot: '·', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', infty: '∞', pi: 'π',
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', rho: 'ρ', sigma: 'σ', phi: 'φ', omega: 'ω',
    Omega: 'Ω', Delta: 'Δ', Sigma: 'Σ', Pi: 'Π', angle: '∠', triangle: '△', perp: '⊥', parallel: '∥', cong: '≌', sim: '∽', circ: '°', degree: '°',
    because: '∵', therefore: '∴', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', propto: '∝', quad: ' ', qquad: '  ', ',': ' ', ';': ' ', '!': '' };
  const grab = (str, i) => {
    if (str[i] === '{') { let d = 0; for (let j = i; j < str.length; j++) { if (str[j] === '{') d++; else if (str[j] === '}') { d--; if (!d) return [str.slice(i + 1, j), j + 1]; } } return [str.slice(i + 1), str.length]; }
    return [str[i] || '', i + 1];
  };
  function conv(t) {
    let out = '';
    for (let i = 0; i < t.length;) {
      const ch = t[i];
      if (ch === '\\') {
        const m = t.slice(i + 1).match(/^[A-Za-z]+/);
        if (m) {
          const cmd = m[0], ni = i + 1 + cmd.length;
          if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
            const g1 = grab(t, ni), g2 = grab(t, g1[1]);
            out += '<span class="mfrac"><span class="mnum">' + conv(g1[0]) + '</span><span class="mden">' + conv(g2[0]) + '</span></span>';
            i = g2[1]; continue;
          }
          if (cmd === 'sqrt') {
            let ni2 = ni;
            if (t[ni2] === '[') { const e = t.indexOf(']', ni2); ni2 = e > 0 ? e + 1 : ni2; } // \sqrt[3]{x} 简化为 √
            const g1 = grab(t, ni2);
            out += '<span class="msqrt">√<span class="msq">' + conv(g1[0]) + '</span></span>';
            i = g1[1]; continue;
          }
          if (cmd === 'text' || cmd === 'mathrm' || cmd === 'mathbf' || cmd === 'rm' || cmd === 'operatorname') {
            const g1 = grab(t, ni); out += conv(g1[0]); i = g1[1]; continue;
          }
          if (cmd === 'overline' || cmd === 'underline' || cmd === 'widehat') {
            const g1 = grab(t, ni); out += '<span style="text-decoration:overline">' + conv(g1[0]) + '</span>'; i = g1[1]; continue;
          }
          if (cmd === 'left' || cmd === 'right') { i = ni; continue; } // 伸缩定界符：去命令保留括号本身
          if (SYM[cmd] !== undefined) { out += SYM[cmd]; i = ni; continue; }
          out += cmd; i = ni; continue; // 未知命令：去反斜杠保留可读文本
        }
        i++; continue; // 裸反斜杠丢弃
      }
      if (ch === '^' || ch === '_') {
        const g = grab(t, i + 1);
        out += (ch === '^' ? '<sup>' : '<sub>') + conv(g[0]) + (ch === '^' ? '</sup>' : '</sub>');
        i = g[1]; continue;
      }
      if (ch === '{' || ch === '}') { i++; continue; } // 分组括号不输出
      out += ch; i++;
    }
    return out;
  }
  return conv(s);
}
function richText(raw) {
  if (raw === null || raw === undefined) return '';
  try {
    const s = String(raw);
    const parts = [];
    const re = /\\\(([\s\S]+?)\\\)|\$\$([^$]+)\$\$|\$([^$\n]+)\$/g;
    let last = 0, m;
    while ((m = re.exec(s))) {
      if (m.index > last) parts.push({ math: 0, s: s.slice(last, m.index) });
      parts.push({ math: 1, s: m[1] ?? m[2] ?? m[3] ?? '' });
      last = re.lastIndex;
    }
    if (last < s.length) parts.push({ math: 0, s: s.slice(last) });
    return parts.map(p => p.math
      ? '<span class="math">' + latexHtml(esc(p.s)) + '</span>'
      : esc(p.s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')).join('');
  } catch (e) { // 兜底：渲染异常时降级为纯文本，绝不空白
    return esc(String(raw)).replace(/\n/g, '<br>');
  }
}

function toast(msg, type, action) {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (action ? ` <a href="javascript:void(0)" style="color:#fff;text-decoration:underline;font-weight:700;margin-left:8px" id="toast-act">${esc(action.label)}</a>` : '');
  t.className = 'toast show' + (type ? ' ' + type : '');
  if (action) { const a = $('#toast-act'); if (a) a.onclick = () => { t.className = 'toast'; action.fn(); }; }
  clearTimeout(t._t); t._t = setTimeout(() => t.className = 'toast', action ? 8000 : 2600); // 带撤销按钮的提示停留 8 秒
}

// ---------- API ----------
async function api(path, method, body) {
  const res = await fetch(path, {
    method: method || 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Token': S.token },
    body: body ? JSON.stringify(body) : undefined
  });
  if (res.status === 401) { logout(false); throw new Error('登录已过期，请重新登录'); }
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || ('请求失败 ' + res.status)); }
  return res.json();
}
async function loadData(userId) {
  const d = await api('/api/data' + (userId ? '?userId=' + userId : ''));
  S.data = d; return d;
}
// 学生账号工具
const students = () => (S.users || []).filter(u => u.role === 'student');
const userName = uid => { const u = (S.users || []).find(x => x.id === uid); return u ? nick(u.name) : uid; };
async function ensureUsers() { if (!S.users || !S.users.length) { try { S.users = await api('/api/users'); } catch (e) {} } return S.users; }
// 错题铺数据加载：孩子=自己的错题簿；家长=按 bankKid 视图（all=合并全部账号，含错挂到家长名下的历史题）
async function loadBankData() {
  if (S.user.role !== 'admin') return loadData();
  await ensureUsers();
  if (S.bankKid !== 'all') return loadData(S.bankKid);
  const all = await Promise.all((S.users || []).map(u => api('/api/data?userId=' + u.id).catch(() => null)));
  const ok = all.filter(Boolean);
  S.data = {
    user: { id: 'all', name: '全部学生', role: 'admin', grade: '', school: '' },
    questions: ok.flatMap(d => d.questions),
    goals: ok.flatMap(d => d.goals || []),
    checkins: ok.flatMap(d => d.checkins || []),
    points: ok.reduce((s, d) => s + (d.points || 0), 0),
    pointsLog: ok.flatMap(d => d.pointsLog || [])
  };
  return S.data;
}
// 操作后按当前上下文刷新：家长在错题铺时保持学生视图，避免刷新后题卡“消失”
function reloadContext() { return (S.user && S.user.role === 'admin' && S.tab === 'bank') ? loadBankData() : loadData(); }

// =====================================================
// v3 N1：学生切换器（学习修炼 / 分析洞察共用）+ 按学生范围加载数据
// =====================================================
// 切换器：admin 显示「通通｜遥遥｜全部」三段按钮；孩子端不显示（只能看自己）
function kidSwitcherHtml(cur, action) {
  if (!S.user || S.user.role !== 'admin') return '';
  const kids = students();
  const btn = (v, label, color) => `<button class="ksw ${cur === v ? 'on' : ''}" style="${cur === v ? 'background:' + color : ''}" onclick="${action}('${v}')">${label}</button>`;
  return `<div class="kid-switch2 no-print">` +
    kids.map((k, i) => btn(k.id, (i === 0 ? '🌸 ' : '🏝️ ') + nickOf(k), i === 0 ? '#e0708a' : '#4a7dbd')).join('') +
    btn('all', '👨‍👧‍👦 全部', '#8a5fbf') + `</div>`;
}
// 按学生范围加载：孩子=自己；admin 单学生=该生；admin 全部=合并两个孩子（含练习记录，供分析洞察）
async function loadKidScope(sel) {
  if (!S.user || S.user.role !== 'admin') { await loadData(); return S.data; }
  await ensureUsers();
  if (sel && sel !== 'all') { await loadData(sel); return S.data; }
  const kids = students();
  const all = await Promise.all(kids.map(u => api('/api/data?userId=' + u.id).catch(() => null)));
  const ok = all.filter(Boolean);
  S.data = {
    user: { id: 'all', name: '全部学生', role: 'admin', grade: '', school: '' },
    questions: ok.flatMap(d => d.questions),
    goals: ok.flatMap(d => d.goals || []),
    checkins: ok.flatMap(d => d.checkins || []),
    practice: ok.flatMap(d => d.practice || []),
    points: ok.reduce((s, d) => s + (d.points || 0), 0),
    pointsLog: ok.flatMap(d => d.pointsLog || [])
  };
  return S.data;
}
// 当前范围名称（图表标题用）：'通通' / '遥遥' / '全部'
function scopeName(sel) {
  if (S.user.role !== 'admin') return nick(S.user.name);
  if (!sel || sel === 'all') return '全部';
  const u = (S.users || []).find(x => x.id === sel);
  return u ? nick(u.name) : '';
}
// 按当前范围过滤题目池（admin 全部模式=全部；单学生模式=该生；孩子=自己）
function scopeFilter(qs, sel) {
  if (S.user.role !== 'admin' || !sel || sel === 'all') return qs;
  return qs.filter(q => q.userId === sel);
}

// ---------- 工具：知识点自动打标 ----------
function autoTag(content, subject) {
  const c = (content || '').toLowerCase();
  let best = null, bestLen = 0;
  for (const sub of [subject, ...SUBJECTS.filter(s => s !== subject)]) {
    for (const kp of ALL_KP(sub)) {
      if (c.includes(kp.name.toLowerCase()) && kp.name.length > bestLen) { best = kp; bestLen = kp.name.length; }
      // 关键词模糊匹配
      const kw = { '方程': '一元二次方程', '函数': '二次函数', '相似': '相似三角形', '全等': '全等三角形', '圆': '圆的性质',
        '浮力': '压强浮力', '电路': '电路分析', '欧姆': '欧姆定律', '光合': '光合作用', '酸碱': '酸碱盐', '作文': '材料作文',
        '阅读': '阅读理解', '完形': '完形填空', '时态': '时态语态', '文言文': '文言文阅读', '气候': '气候与天气', '战争': '两次世界大战' }[kp.name.slice(0,2)];
      if (kw && c.includes(kp.name.slice(0, 2)) && !best) best = kp;
    }
  }
  return best ? best.name : '';
}
const masteryColor = m => m < 40 ? '#e0506e' : m < 60 ? '#e08a3c' : m < 80 ? '#d9b441' : m < 90 ? '#7bc08a' : '#3d9e6a';
const heatColor = m => m === null ? '#c9bcc1' : m < 60 ? '#e0506e' : m < 80 ? '#e0b23c' : '#4caf7d';

function kpMastery(questions, subject) {
  // {kpName: avgMastery|null}
  const map = {};
  ALL_KP(subject).forEach(k => map[k.name] = null);
  const groups = {};
  questions.filter(q => q.subject === subject).forEach(q => {
    (groups[q.knowledgePoint] = groups[q.knowledgePoint] || []).push(q.mastery);
  });
  Object.entries(groups).forEach(([k, arr]) => { map[k] = Math.round(arr.reduce((a, b) => a + b, 0) / arr.length); });
  return map;
}
function calcStreak(checkins) {
  const set = new Set(checkins);
  let streak = 0; const d = new Date();
  if (!set.has(d.toISOString().slice(0, 10))) d.setDate(d.getDate() - 1); // 今天还没打卡则从昨天算
  while (set.has(d.toISOString().slice(0, 10))) { streak++; d.setDate(d.getDate() - 1); }
  return streak;
}
function weekKilled(qs) {
  const wk = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
  return qs.filter(q => q.status === 'mastered' && (q.history || []).some(h => h.result === 'right' && h.date >= wk)).length;
}

// =====================================================
// 视图：登录
// =====================================================
function viewLogin() {
  $('#app').innerHTML = `
  <div class="login-wrap"><div class="login-card">
    <div class="login-blossom">🌸🏝️🌸</div>
    <div class="login-title">桃花岛 · 逍遥「错题铺」</div>
    <div class="login-sub">错题入铺 · 分层修炼 · 逍遥提分</div>
    <input id="lg-user" placeholder="账号" autocomplete="username">
    <div class="pw-wrap">
      <input id="lg-pass" type="password" placeholder="密码" autocomplete="current-password">
      <button type="button" class="pw-eye" id="lg-eye" title="按住查看密码" aria-label="按住查看密码">👁</button>
    </div>
    <button class="btn-login" onclick="doLogin()">登 岛</button>
    <div class="login-accounts">
      <b>🔑 三个账户</b><br>
      🧒 <b>ayao</b> — 遥遥 · 初二 · 深圳宝安外国语学校<br>
      🧑 <b>atong</b> — 通通 · 初三 · 深圳宝安中学<br>
      👨‍👩‍👦 <b>sier</b> — 思迩（家长 / 教练 · 管理员）
    </div>
  </div></div>`;
  $('#lg-pass').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });

  // 密码眼睛：按住（鼠标/触摸）显示明文，松开恢复密文
  const eye = $('#lg-eye'), pass = $('#lg-pass');
  const eyeShow = () => { pass.type = 'text'; eye.classList.add('is-active'); };
  const eyeHide = () => { pass.type = 'password'; eye.classList.remove('is-active'); };
  eye.addEventListener('pointerdown', e => { e.preventDefault(); eye.setPointerCapture?.(e.pointerId); eyeShow(); });
  eye.addEventListener('pointerup', eyeHide);
  eye.addEventListener('pointercancel', eyeHide);
  eye.addEventListener('lostpointercapture', eyeHide);
  eye.addEventListener('pointerleave', e => { if (e.buttons === 0) eyeHide(); });
  // 键盘可达性：空格/回车按住显示（keydown 重复触发无妨）
  eye.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); eyeShow(); } });
  eye.addEventListener('keyup', eyeHide);
  eye.addEventListener('blur', eyeHide);
  window.addEventListener('blur', eyeHide);
}
async function doLogin() {
  try {
    const r = await api('/api/login', 'POST', { username: $('#lg-user').value.trim(), password: $('#lg-pass').value });
    S.token = r.token; S.user = r.user;
    localStorage.setItem('tp_token', r.token); localStorage.setItem('tp_user', JSON.stringify(r.user));
    toast('欢迎回到桃花岛，' + r.user.name + '！', 'ok');
    await enterApp();
  } catch (e) { toast(e.message, 'err'); }
}
function logout(callApi = true) {
  if (callApi && S.token) api('/api/logout', 'POST').catch(() => {});
  S.token = ''; S.user = null;
  localStorage.removeItem('tp_token'); localStorage.removeItem('tp_user');
  viewLogin();
}

// =====================================================
// 主框架
// =====================================================
const NAVS = [
  { id: 'home',     ic: '🏠', t: '首页 · 今日修炼' },
  { id: 'add',      ic: '📸', t: '录入错题' },
  { id: 'essay',    ic: '✍️', t: '作文评审 · 语文' },
  { id: 'bank',     ic: '📚', t: '错题铺' },
  { id: 'analysis', ic: '📊', t: '分析洞察' },
  { id: 'learn',    ic: '🎯', t: '学习修炼' },
  { id: 'lab',      ic: '🔬', t: '中学生模拟实验' },   // 2026.10.05 v2.3 PhET 工具箱（与错题完全解绑）
  { id: 'stats',    ic: '🏅', t: '统计成就' },
  { id: 'coach',    ic: '🧭', t: '教练室', admin: true },
  { id: 'archive',  ic: '🗂️', t: '试卷资料库', admin: true }
];
// WorkBuddy 交流入口 —— 直达 WorkBuddy 网页版在线对话框（改地址只需改这一处）
// v4.0：改为 www.workbuddy.cn/app（网页版对话入口），用微信扫码登录即可在浏览器里直接用 WorkBuddy 对话。
const WORKBUDDY_CHAT_URL = 'https://www.workbuddy.cn/app';
async function enterApp() {
  await ensureUsers();
  await loadData();
  renderShell(); go('home');
}
function renderShell() {
  const isAdmin = S.user.role === 'admin';
  $('#app').innerHTML = `
  <div class="layout">
    <div class="sidebar">
      <div class="brand"><div class="b1">🌸 桃花岛</div><div class="b2">逍遥「错题铺」</div></div>
      ${NAVS.filter(n => !n.admin || isAdmin).map(n =>
        `<button class="nav-item" data-tab="${n.id}" onclick="go('${n.id}')"><span class="ic">${n.ic}</span><span class="t">${n.t}</span></button>`).join('')}
      <a class="nav-item" style="text-decoration:none" href="${WORKBUDDY_CHAT_URL}" target="_blank" rel="noopener" title="微信扫码登录，直接在浏览器里用 WorkBuddy 对话"><span class="ic">💬</span><span class="t">WorkBuddy 交流</span></a>
      <div class="side-user">
        <b>${esc(nick(S.user.name))}</b> ${S.user.role === 'admin' ? '· 家长(管理员)' : ''}<br>
        ${esc(S.user.grade)} ${esc(S.user.school)}
        <button class="btn-logout" onclick="logout()">退出登录</button>
      </div>
    </div>
    <div class="main${S.tab === 'lab' ? ' wide' : ''}" id="main"></div>
  </div>`;
  if (typeof labInitState === 'function' && !S.lab) S.lab = labInitState();
}
async function go(tab, arg) {
  S.tab = tab;
  // v5.0：离开 Refresh 时清掉 body 标记类，避免影响其它栏目的移动端内边距
  if (document.body && tab !== 'refresh') document.body.classList.remove('rf-page');
  if (typeof labInitState === 'function') {
    if (!S.lab) S.lab = labInitState();
    if (tab === 'lab') { const m = $('#main'); if (m) m.classList.add('wide'); }
    else { const m = $('#main'); if (m) m.classList.remove('wide'); }
  }
  $$('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.tab === tab));
  const fn = { home: viewHome, add: viewAdd, essay: viewEssay, bank: viewBank, analysis: viewAnalysis, learn: viewLearn, stats: viewStats, coach: viewCoach, archive: viewArchive, lab: viewLab }[tab];
  if (fn) await fn(arg);
}

// =====================================================
// 首页：今日复习队列 + 概览
// =====================================================
async function viewHome() {
  if (S.user.role === 'admin') return go('coach');
  const qs = S.data.questions;
  const due = qs.filter(q => q.status === 'active' && q.nextReview <= today())
    .sort((a, b) => a.nextReview < b.nextReview ? -1 : 1).slice(0, 5);
  const streak = calcStreak(S.data.checkins);
  const killed = qs.filter(q => q.status === 'mastered').length;
  const stubborn = qs.filter(q => q.wrongCount >= 3 && q.status === 'active').length;
  const checkedToday = S.data.checkins.includes(today());
  $('#main').innerHTML = `
    <div class="page-title">今日修炼 · ${esc(nick(S.user.name))}</div>
    <div class="page-sub">${today()} ｜ ${esc(S.user.grade)} · ${esc(S.user.school)} ${checkedToday ? '｜ ✅ 今日已打卡' : ''}</div>
    <div class="grid4">
      <div class="stat-card"><div class="num">🔥 ${streak}</div><div class="lbl">连续打卡天数</div></div>
      <div class="stat-card"><div class="num">⚔️ ${killed}</div><div class="lbl">已消灭错题</div></div>
      <div class="stat-card"><div class="num">💰 ${S.data.points}</div><div class="lbl">积分（1分=1元）</div></div>
      <div class="stat-card"><div class="num" style="color:${stubborn ? 'var(--red)' : 'var(--peach-d)'}">🧱 ${stubborn}</div><div class="lbl">顽固错题(错≥3次)</div></div>
    </div>
    <div class="card" style="margin-top:16px">
      <h3>📋 今日复习队列（就是这 ${due.length} 道题）</h3>
      ${due.length ? due.map((q, i) => qCardHtml(q, i + 1)).join('') :
        `<div class="empty"><span class="ei">🎉</span>今日没有到期复习题！去 <b>录入错题</b> 或到 <b>学习修炼</b> 主动刷题吧</div>`}
    </div>
    <div class="grid2">
      <div class="card"><h3>🧱 顽固错题专项</h3>
        ${stubborn ? qs.filter(q => q.wrongCount >= 3 && q.status === 'active').slice(0, 3).map(q => qCardHtml(q)).join('') :
        '<div class="empty"><span class="ei">😌</span>没有顽固错题，保持住！</div>'}</div>
      <div class="card"><h3>🗺️ 知识地图预警（掌握度&lt;60% 标红）</h3>${heatMiniHtml(qs)}</div>
    </div>
    ${labEntryHtml()}
    ${workbuddyEntryHtml()}`;
}
// 首页「刷新」入口卡片（2026.10.08 新增一级栏目；v5.0 改为每天 09:00 一批、四栏各 4 条）
function refreshEntryHtml() {
  return `<div class="lab-entry rf-entry" onclick="go('refresh')">
    <div class="le-ic">🛰️</div>
    <div class="le-txt">
      <b>刷新 · 今日份的热闹</b>
      <span>每天早上 9 点更新一批：4 个栏目 × 各 4 条 = 16 条，条条都是挑过的</span>
    </div>
    <div class="le-go">翻牌看看 →</div>
  </div>`;
}
// 首页「WorkBuddy 交流」入口卡片（微信扫码登录后在浏览器里直接对话）
function workbuddyEntryHtml() {
  return `<div class="lab-entry wb-entry">
    <div class="le-ic">💬</div>
    <div class="le-txt">
      <b>WorkBuddy 交流</b>
      <span>点一下就打开 WorkBuddy 网页版对话框 · 微信扫码登录即可用 · 复杂的活儿交给它干</span>
    </div>
    <a class="le-go" style="text-decoration:none" href="${WORKBUDDY_CHAT_URL}" target="_blank" rel="noopener">打开对话 →</a>
  </div>`;
}
// 首页「中学生模拟实验」入口卡片（v2.3新增 · B1：三个账号均可见）
function labEntryHtml() {
  return `<div class="lab-entry" onclick="go('lab')">
    <div class="le-ic">🔬</div>
    <div class="le-txt">
      <b>中学生模拟实验 · 逍遥实验室</b>
      <span>按年级和知识点组织的中文仿真实验工具箱 · 学到相关知识点时进去玩一玩</span>
    </div>
    <div class="le-go">进入 →</div>
  </div>`;
}
function heatMiniHtml(qs) {
  let red = [];
  SUBJECTS.forEach(sub => {
    const map = kpMastery(qs, sub);
    Object.entries(map).forEach(([kp, m]) => { if (m !== null && m < 60) red.push({ sub, kp, m }); });
  });
  red.sort((a, b) => a.m - b.m);
  if (!red.length) return '<div class="empty"><span class="ei">🌿</span>全岛一片绿，暂无红色预警</div>';
  return red.slice(0, 8).map(r => `<div class="bar-row"><span class="bl">${SUB_ICON[r.sub]}${r.kp}</span>
    <div class="bar-track"><div class="bar-fill" style="width:${r.m}%"></div></div><span class="bv" style="color:var(--red)">${r.m}%</span></div>`).join('') +
    `<div style="text-align:right;margin-top:8px"><button class="btn ghost sm" onclick="go('learn','heat')">查看完整知识热图 →</button></div>`;
}

// ---------- 错题卡 ----------
function qCardHtml(q, idx) {
  const mCol = masteryColor(q.mastery);
  return `<div class="q-card ${q.status} ${q.wrongCount >= 3 && q.status === 'active' ? 'stubborn' : ''}" onclick="openQuestion('${q.id}')">
    <div class="q-head">
      <div>${idx ? `<b style="color:var(--peach-d)">${idx}. </b>` : ''}
        ${S.user && S.user.role === 'admin' && ((S.tab === 'bank' && S.bankKid === 'all') || (S.tab === 'learn' && S.learnKid === 'all')) ? `<span class="tag gold">👤 ${esc(userName(q.userId))}</span>` : ''}
        <span class="tag blue">${SUB_ICON[q.subject] || ''}${esc(q.subject)}</span>
        <span class="tag">${esc(q.qtype)}</span>
        <span class="tag grey">${esc(q.knowledgePoint)}</span>
        ${q.hasFigure ? '<span class="tag gold">🖼️ 含图题</span>' : ''}
        ${q.isFalse ? '<span class="tag green">假错</span>' : '<span class="tag red">真错</span>'}
      </div>
      <span class="tag ${q.status === 'mastered' ? 'green' : ''}">${q.status === 'mastered' ? '✅ 已消灭' : '错 ' + q.wrongCount + ' 次'}</span>
      ${(S.user && (S.user.role === 'admin' || q.userId === S.user.id)) ? `<button class="btn ghost sm no-print" style="margin-right:6px" title="直接让 AI 出 3 道同考点练习题" onclick="event.stopPropagation();genVariantsFromCard('${q.id}')">🤖 直接出题</button>` : ''}
      ${(S.user && (S.user.role === 'admin' || q.userId === S.user.id)) ? `<button class="q-del no-print" title="删除这道错题（进回收站）" onclick="event.stopPropagation();delQuestion('${q.id}',true)">🗑️</button>` : ''}
    </div>
    <div class="q-content">${esc(q.content).slice(0, 160)}${q.content.length > 160 ? '…' : ''}${q.createdAt ? `<span class="q-date">（${fmtDate(q.createdAt)}）</span>` : ''}</div>
    ${q.figureImg ? `<div style="margin-top:6px"><img src="${q.figureImg}" class="zoomable" title="点击放大看配图" style="max-width:190px;max-height:150px;border-radius:8px;border:1px solid var(--line);cursor:zoom-in" onclick="event.stopPropagation();openLightbox([findQ('${q.id}').figureImg],0)"></div>` : ''}
    <div class="q-meta">
      <span class="tag grey">难度 ${'⭐'.repeat(q.difficulty)}</span>
      ${q.errorCause ? `<span class="tag red">${esc(q.errorCause)}</span>` : ''}
      ${q.exam ? `<span class="tag">📄 ${esc(q.exam)}</span>` : ''}
      <span style="margin-left:auto;font-size:11.5px;color:var(--ink-2)">掌握度
        <span class="mastery-bar"><i style="width:${q.mastery}%;background:${mCol}"></i></span> ${q.mastery}%</span>
    </div></div>`;
}

// =====================================================
// 图片工具（2026-12-03 新增）：文件读取压缩、按角度旋转、统一存为 JPEG dataURL
// =====================================================
// 把 File 压到长边 <= maxSide 的 JPEG dataURL，避免原图几 MB 撑爆 data.json
function fileToCompressedDataUrl(file, maxSide, quality) {
  maxSide = maxSide || 1400; quality = quality || 0.82;
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('图片读取失败'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片解析失败'));
      img.onload = () => {
        const sc = Math.min(1, maxSide / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL('image/jpeg', quality));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
// 按角度（可含任意角度）+ 水平翻转，重新绘制成新 dataURL（用于「保存旋转」）
function rotateDataUrl(dataUrl, deg, flip) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('图片解析失败'));
    img.onload = () => {
      const rad = (deg || 0) * Math.PI / 180;
      const sin = Math.abs(Math.sin(rad)), cos = Math.abs(Math.cos(rad));
      const w = img.width, h = img.height;
      const nw = Math.round(w * cos + h * sin), nh = Math.round(w * sin + h * cos);
      const cv = document.createElement('canvas');
      cv.width = nw; cv.height = nh;
      const ctx = cv.getContext('2d');
      ctx.translate(nw / 2, nh / 2);
      ctx.rotate(rad);
      if (flip) ctx.scale(-1, 1);
      ctx.drawImage(img, -w / 2, -h / 2);
      resolve(cv.toDataURL('image/jpeg', 0.9));
    };
    img.src = dataUrl;
  });
}

// =====================================================
// 录入模块
// =====================================================
async function viewAdd() {
  const isAdmin = S.user.role === 'admin';
  const kids = students();
  $('#main').innerHTML = `
    <div class="page-title">录入错题</div>
    <div class="page-sub">整页拍照自动切题 ｜ 手动框选 ｜ 批量导入 ｜ 语音录入 ｜ 手动补充 —— 识别不准可一键修正</div>
    <div class="card">
      <h3>📸 拍照 / 相册 / PDF 导入</h3>
      <div class="upload-zone" onclick="$('#file-img').click()">
        <div class="uz-ic">📷🌸</div>
        <p><b>点击选择照片</b>（支持相册多选批量导入）<br>试卷/作业整页拍照后，可「自动切题」或「手动框选」一道道录入</p>
      </div>
      <input id="file-img" type="file" accept="image/*" multiple style="display:none" onchange="onImagesPicked(this)">
      <div class="add-actions">
        <button class="btn ghost" onclick="$('#file-pdf').click()">📄 导入 PDF</button>
        <input id="file-pdf" type="file" accept="application/pdf" multiple style="display:none" onchange="onPdfPicked(this)">
        <button class="btn ghost" onclick="$('#file-office').click()">📝 导入 Word/PPT/Excel</button>
        <input id="file-office" type="file" accept=".docx,.pptx,.xlsx,.doc,.ppt,.xls" multiple style="display:none" onchange="onOfficePicked(this)">
        <button class="btn ghost" id="btn-voice" onclick="voiceEntry()">🎤 语音录入题目</button>
        <button class="btn ghost" onclick="addManualDraft()">✍️ 手动添加题目</button>
      </div>
      <div id="thumbs" class="thumb-row"></div>
    </div>
    <div class="card" id="draft-area">
      <h3>📝 待入铺题目（<span id="draft-count">0</span>）— 确认无误后一键入铺</h3>
      ${isAdmin && kids.length ? `
      <div class="row" style="align-items:center;gap:8px;background:var(--peach-xl,#fdf1f3);border:1px solid var(--line);border-radius:10px;padding:8px 12px;margin-bottom:10px">
        <b style="font-size:13.5px">👧👦 归属学生：</b>
        <select id="add-kid" onchange="S.addKid=this.value;localStorage.setItem('tp_add_kid',this.value);const h=$('#add-kid-hint');if(h)h.textContent='本批题目将归入「'+this.options[this.selectedIndex].text+'」的错题簿'">${kids.map(k => `<option value="${k.id}" ${k.id === S.addKid ? 'selected' : ''}>${esc(nick(k.name))}${k.grade ? ' · ' + esc(k.grade) : ''}</option>`).join('')}</select>
        <span id="add-kid-hint" style="font-size:12.5px;color:var(--ink-2)">本批题目将归入「${esc(userName(S.addKid))}」的错题簿</span>
      </div>` : ''}
      <div id="draft-list"></div>
      <div style="text-align:right;margin-top:10px">
        <button class="btn grey" onclick="S.drafts=[];renderDrafts()">清空</button>
        <button class="btn" onclick="saveDrafts()">🌸 全部入铺保存</button>
      </div>
    </div>`;
  renderThumbs(); renderDrafts();
  api('/api/vlm-status').then(st => {
    if (!st.configured) {
      const z = document.querySelector('.upload-zone');
      if (z) z.insertAdjacentHTML('afterend', '<div class="think-timer" style="margin-top:10px">🤖 AI 识别未配置WorkBuddy AI Key（火山方舟） —— 平台仍可正常使用（切题/框选/手动录入），配置 Key 后自动识别题目文字（方法见操作手册 FAQ）</div>');
    }
  }).catch(() => {});
}

// --- 图片选取 ---
function onImagesPicked(input) {
  const files = Array.from(input.files || []);
  if (!files.length) return;
  let done = 0;
  files.forEach(f => {
    const r = new FileReader();
    r.onload = () => {
      // 压缩到最长边 1400px，控制数据体积
      const img = new Image();
      img.onload = () => {
        const sc = Math.min(1, 1400 / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = img.width * sc; cv.height = img.height * sc;
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        S.pendingImages.push({ name: f.name, dataUrl: cv.toDataURL('image/jpeg', 0.82), bytes: f.size });
        archiveFile(f).catch(() => {}); // 2026-12-04：拍照也归档到资料库
        if (++done === files.length) { renderThumbs(); toast('已读取 ' + files.length + ' 张照片，可逐张切题', 'ok'); }
      };
      img.src = r.result;
    };
    r.readAsDataURL(f);
  });
  input.value = '';
}
// =====================================================
// Word / PPT / Excel 导入（2026-12-04 新增）
// 思路：Office 文件无法像 PDF 那样渲染成图再框选，改为「提取文字 → 按题号拆成多道草稿」，
//      同时把原文件归档到试卷资料库（预览时直接显示提取的文本）。
// 依赖库均放在 public/vendor/ 本地，不依赖外网 CDN。
// =====================================================
const _officeLib = {};
function loadOfficeLib(name) {
  const MAP = {
    mammoth: { src: 'vendor/mammoth.browser.min.js', test: () => window.mammoth },
    xlsx: { src: 'vendor/xlsx.full.min.js', test: () => window.XLSX },
    jszip: { src: 'vendor/jszip.min.js', test: () => window.JSZip }
  };
  const cfg = MAP[name];
  if (!cfg) return Promise.resolve(false);
  if (cfg.test()) return Promise.resolve(true);
  if (_officeLib[name]) return _officeLib[name];
  _officeLib[name] = new Promise(resolve => {
    const s = document.createElement('script');
    s.src = cfg.src;
    s.onload = () => resolve(!!cfg.test());
    s.onerror = () => { _officeLib[name] = null; resolve(false); };
    document.head.appendChild(s);
    setTimeout(() => resolve(!!cfg.test()), 25000);
  });
  return _officeLib[name];
}
const OFFICE_EXT = ['docx', 'pptx', 'xlsx'];
const officeExt = name => (String(name || '').split('.').pop() || '').toLowerCase();

async function extractDocxText(file) {
  if (!await loadOfficeLib('mammoth')) throw new Error('Word 解析组件加载失败');
  const r = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return String(r.value || '');
}
async function extractXlsxText(file) {
  if (!await loadOfficeLib('xlsx')) throw new Error('Excel 解析组件加载失败');
  const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const parts = [];
  (wb.SheetNames || []).forEach(n => {
    const csv = window.XLSX.utils.sheet_to_csv(wb.Sheets[n]);
    if (csv && csv.trim()) parts.push('【工作表：' + n + '】\n' + csv);
  });
  return parts.join('\n\n');
}
async function extractPptxText(file) {
  if (!await loadOfficeLib('jszip')) throw new Error('PPT 解析组件加载失败');
  const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
  const slides = Object.keys(zip.files)
    .filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => (+(a.match(/\d+/) || [0])[0]) - (+(b.match(/\d+/) || [0])[0]));
  const out = [];
  for (const n of slides) {
    const xml = await zip.file(n).async('string');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const ts = Array.from(doc.getElementsByTagName('a:t')).map(e => e.textContent || '').filter(x => x.trim());
    if (ts.length) out.push('【第 ' + (+(n.match(/\d+/) || [0])[0]) + ' 页】\n' + ts.join(''));
  }
  return out.join('\n\n');
}
async function extractOfficeText(file, ext) {
  ext = ext || officeExt(file.name);
  if (ext === 'docx') return extractDocxText(file);
  if (ext === 'xlsx') return extractXlsxText(file);
  if (ext === 'pptx') return extractPptxText(file);
  return '';
}

// 按题号把整份文本拆成多道题：识别行首的 1. / 1、/ 第1题 / （1）
function splitIntoQuestions(text) {
  const raw = String(text || '').replace(/\r/g, '');
  const lines = raw.split('\n');
  // 支持四种题号写法：1. / 1、 / 1） / 第1题 / (1)
  const RE = /^\s*(?:第\s*\d{1,3}\s*[题小]|[(（]\s*\d{1,2}\s*[)）]|\d{1,3}\s*[.、．)）])\s*\S/;
  const groups = [];
  let cur = [];
  for (const ln of lines) {
    if (RE.test(ln)) {
      if (cur.join('\n').trim()) groups.push(cur.join('\n').trim());
      cur = [ln];
    } else {
      if (cur.length) cur.push(ln);
      else if (ln.trim()) cur = [ln];
    }
  }
  if (cur.join('\n').trim()) groups.push(cur.join('\n').trim());
  const nice = groups.filter(g => g.replace(/\s/g, '').length >= 6);
  if (!nice.length) return [raw.trim()].filter(Boolean);
  // 若切得太碎（某段极短），合并回前一段
  const merged = [];
  nice.forEach(g => {
    if (merged.length && g.replace(/\s/g, '').length < 10) merged[merged.length - 1] += '\n' + g;
    else merged.push(g);
  });
  return merged;
}

async function onOfficePicked(input) {
  const files = Array.from(input.files || []); input.value = '';
  if (!files.length) return;
  for (const f of files) {
    const ext = officeExt(f.name);
    if (!OFFICE_EXT.includes(ext)) {
      toast('《' + f.name + '》是旧版 Office 格式，请在 Office 里「另存为」.' + ext + 'x 后再上传', 'err');
      archiveFile(f).catch(() => {});
      continue;
    }
    try {
      toast('正在解析《' + f.name + '》…');
      const text = await extractOfficeText(f, ext);
      archiveFile(f, { text }).catch(() => {});   // 归档（带提取文本，供资料库预览）
      if (!text.trim()) {
        toast('《' + f.name + '》里没读到文字（可能是扫描图或纯图片排版），请改用截图上传', 'err');
        continue;
      }
      const parts = splitIntoQuestions(text);
      const examName = f.name.replace(/\.[^.]+$/, '');
      parts.forEach(p => pushDraft({ content: p.slice(0, 5000), source: '文档导入', exam: examName }));
      renderDrafts();
      toast('《' + f.name + '》已拆成 ' + parts.length + ' 道题，请逐题校对后入铺', 'ok');
    } catch (e) {
      toast('《' + f.name + '》解析失败：' + (e.message || e) + '（可改用截图上传）', 'err');
      archiveFile(f).catch(() => {});
    }
  }
}

// --- PDF 导入：pdf.js 把每页渲染成图片，走统一切题/框选流程 ---
let _pdfjsLoading = null;
function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(true);
  if (_pdfjsLoading) return _pdfjsLoading;
  _pdfjsLoading = new Promise(resolve => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
    s.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
      resolve(true);
    };
    s.onerror = () => { _pdfjsLoading = null; resolve(false); };
    document.head.appendChild(s);
    setTimeout(() => resolve(!!window.pdfjsLib), 15000); // 超时兜底
  });
  return _pdfjsLoading;
}
async function onPdfPicked(input) {
  const files = Array.from(input.files || []);
  input.value = '';
  if (!files.length) return;
  toast('正在加载 PDF 解析组件…');
  const ok = await loadPdfJs();
  if (!ok) {
    files.forEach(f => pushDraft({ content: '【PDF 导入】《' + f.name + '》\nPDF 解析组件加载失败（网络受限），请把页面截图后走拍照切题流程，或在此手动补录题目。', source: 'PDF', exam: f.name.replace(/\.pdf$/i, '') }));
    toast('PDF 解析组件加载失败，已生成占位题目', 'err');
    return;
  }
  for (const f of files) {
    archivePdf(f).catch(() => {}); // 2026-12-03：PDF 自动归档到资料库
    try {
      const buf = await f.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
      const n = Math.min(pdf.numPages, 10);
      for (let p = 1; p <= n; p++) {
        const page = await pdf.getPage(p);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(2.2, 1400 / base.width);
        const vp = page.getViewport({ scale });
        const cv = document.createElement('canvas');
        cv.width = vp.width; cv.height = vp.height;
        await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
        S.pendingImages.push({ name: f.name + ' 第' + p + '页', dataUrl: cv.toDataURL('image/jpeg', 0.82), bytes: f.size });
      }
      renderThumbs();
      toast(pdf.numPages > 10 ? '《' + f.name + '》共 ' + pdf.numPages + ' 页，已导入前 10 页' : '《' + f.name + '》已转为 ' + n + ' 页图片，点「切题/框选」逐题录入', pdf.numPages > 10 ? 'err' : 'ok');
    } catch (e) {
      pushDraft({ content: '【PDF 导入】《' + f.name + '》解析失败（文件可能加密或损坏）。请截图后走拍照切题流程，或在此手动补录题目。', source: 'PDF', exam: f.name.replace(/\.pdf$/i, '') });
      toast('《' + f.name + '》解析失败：' + (e && e.message), 'err');
    }
  }
}
function renderThumbs() {
  const el = $('#thumbs'); if (!el) return;
  el.innerHTML = S.pendingImages.map((p, i) => `
    <div class="thumb"><img src="${p.dataUrl}" title="点击放大核验" onclick="openLightbox(S.pendingImages.map(p=>p.dataUrl),${i},{onDelete:lbDelPending,onReplace:lbRepPending,onRestore:lbResPending})">
      ${p._used ? '<span class="t-used">已切 ✓</span>' : ''}
      <button class="t-del" onclick="if(confirm('确认删除这张图片？')){S.pendingImages.splice(${i},1);renderThumbs()}">×</button>
      <div class="t-ft" onclick="openCrop(${i})">✂️ 切题/框选</div>
      <div class="t-ft" style="background:#eef4fd;color:#3b6bb5" onclick="quickSingle(${i})">整页=1题</div>
    </div>`).join('');
}
// Lightbox 原位操作回调（错题录入）：删除/替换/撤销，已填字段不受影响
window.lbDelPending = i => { S.pendingImages.splice(i, 1); renderThumbs(); return S.pendingImages.map(p => p.dataUrl); };
window.lbRepPending = (i, url) => { if (S.pendingImages[i]) { S.pendingImages[i].dataUrl = url; renderThumbs(); } };
window.lbResPending = (i, src) => { S.pendingImages.splice(Math.min(i, S.pendingImages.length), 0, { name: '恢复的图片', dataUrl: src }); renderThumbs(); };

// --- 整页=1题 ---
function quickSingle(i) {
  const p = S.pendingImages[i];
  const d = pushDraft({ content: '', images: [p.dataUrl], source: '拍照', hasFigure: true, _recog: 'doing' });
  if (S.pendingImages[i]) S.pendingImages[i]._used = true; renderThumbs();
  toast('已生成 1 道题，WorkBuddy AI 识别中…', 'ok');
  aiRecognize(p.dataUrl).then(r => {
    const dd = S.drafts.find(x => x._id === d._id);
    if (dd) { applyOcrResult(dd, r); renderDrafts(); }
  });
}

// --- AI 识别（WorkBuddy AI VLM，服务端中转，Key 在 vlm_config.json） ---
async function aiRecognize(dataUrl) {
  try {
    const r = await api('/api/ocr', 'POST', { image: dataUrl });
    if (r.ok && r.text) return { status: 'ok', text: r.text };
    if (r.noKey) return { status: 'nokey' };
    if (r.unreadable) return { status: 'unreadable' };
    return { status: 'error', message: r.error || '识别失败' };
  } catch (e) { return { status: 'error', message: e.message }; }
}
function applyOcrResult(d, r) {
  if (r.status === 'ok') {
    let text = r.text;
    const m = text.match(/【含图[：:](.+?)】/);
    if (m) { d.hasFigure = true; d.figureDesc = m[1].trim(); text = text.replace(/\n?【含图[：:].+?】/, '').trim(); }
    d.content = text; d._recog = 'wait'; d._conf = 'WorkBuddy AI';
  } else if (r.status === 'nokey') {
    d._recog = 'fail';
    toast('未配置WorkBuddy AI Key（火山方舟），无法自动识别，请手动录入（配置方法见操作手册 FAQ）', 'err');
  } else if (r.status === 'unreadable') {
    d._recog = 'fail';
    toast('这张图实在识别不了（过于模糊/潦草），请手动补录或重新拍摄', 'err');
  } else {
    d._recog = 'fail';
    toast('识别出错：' + (r.message || '未知原因') + '，可点「AI识别」重试', 'err');
  }
}
window.rerunOcr = async id => {
  const d = S.drafts.find(x => x._id === id);
  if (!d || !d.images.length) return toast('该题没有图片可识别', 'err');
  if (d._recog === 'doing') return;
  d._recog = 'doing'; renderDrafts();
  const r = await aiRecognize(d.images[0]);
  applyOcrResult(d, r); renderDrafts();
};

// --- 切题编辑器（支持滚轮/双指缩放、拖拽平移、适应窗口/100%；框选按原图坐标映射，导出为原始渲染分辨率） ---
let _cropAbort = null; // 每次打开切题都重建监听器，避免旧监听器累积
function openCrop(i) {
  const p = S.pendingImages[i];
  if (_cropAbort) _cropAbort.abort();
  _cropAbort = new AbortController();
  const sig = { signal: _cropAbort.signal };
  openModal(`
    <button class="modal-close" onclick="closeModal()">×</button>
    <h2>✂️ 切题 —— ${esc(p.name)}</h2>
    <div style="font-size:12.5px;color:var(--ink-2);margin-bottom:10px">
      点「自动切题」按题目数量均分整页；或直接在图片上 <b>按住拖动</b> 手动框选题目区域。每个框 = 一道错题。<br>
      🔍 <b>鼠标滚轮直接缩放</b>（以光标为中心；手机双指捏合）；放大后<b>按住右键拖动</b>即可移动画布（或切「✋ 平移」用左键拖、Shift+滚轮上下滚）；切出的图始终按原图分辨率截取，放大框选一样清晰。
    </div>
    <div class="no-print" style="margin-bottom:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <button class="btn sm" onclick="autoSplit(2)">自动切 2 题</button>
      <button class="btn sm" onclick="autoSplit(3)">自动切 3 题</button>
      <button class="btn sm" onclick="autoSplit(4)">自动切 4 题</button>
      <button class="btn ghost sm" onclick="clearBoxes()">清除所有框</button>
      <span style="border-left:1px solid var(--line);height:20px"></span>
      <button class="btn ghost sm" id="crop-mode" onclick="toggleCropMode()">✋ 平移</button>
      <button class="btn ghost sm" onclick="cropZoom(1/1.25)">➖</button>
      <b id="crop-zoom-lbl" style="min-width:48px;text-align:center;font-size:13px">100%</b>
      <button class="btn ghost sm" onclick="cropZoom(1.25)">➕</button>
      <button class="btn ghost sm" onclick="cropFit()">适应窗口</button>
      <button class="btn ghost sm" onclick="cropActual()">实际尺寸 100%</button>
      <span style="border-left:1px solid var(--line);height:20px"></span>
      <button class="btn green sm" onclick="finishCrop(${i})">✅ 生成题目</button>
    </div>
    <div class="crop-view" id="crop-view"><div class="crop-stage" id="crop-stage"><img src="${p.dataUrl}" id="crop-img" draggable="false"></div></div>`);
  const view = $('#crop-view'), stage = $('#crop-stage'), img = $('#crop-img');
  const finishBtn = () => { const b = $('.modal .btn.green'); if (b) b.textContent = '✅ 生成 ' + $$('.crop-box').length + ' 道题'; };
  // ---------- 视图变换（缩放/平移） ----------
  const V = { z: 1, fit: 1, mode: 'draw' }; // mode: draw=框选 pan=平移；缩放走真实尺寸+滚动容器
  const applyV = () => {
    stage.style.width = Math.round(img.naturalWidth * V.z) + 'px';
    stage.style.height = Math.round(img.naturalHeight * V.z) + 'px';
    $('#crop-zoom-lbl').textContent = Math.round(V.z * 100) + '%';
  };
  const clampZ = z => Math.min(10, Math.max(0.05, z));
  // 以视口内某点 (px,py) 为锚点缩放：缩放前后锚点下的图内容不动（基于滚动位置换算）
  function zoomAt(px, py, nz) {
    nz = clampZ(nz);
    const sx = (view.scrollLeft + px) / V.z, sy = (view.scrollTop + py) / V.z;
    V.z = nz;
    applyV();
    view.scrollLeft = sx * nz - px;
    view.scrollTop = sy * nz - py;
  }
  const viewCenter = () => { const r = view.getBoundingClientRect(); return [r.width / 2, r.height / 2]; };
  window.cropZoom = f => { const [cx, cy] = viewCenter(); zoomAt(cx, cy, V.z * f); };
  window.cropFit = () => {
    const r = view.getBoundingClientRect();
    V.fit = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight);
    V.z = V.fit;
    applyV();
    view.scrollLeft = 0; view.scrollTop = 0;
  };
  window.cropActual = () => { const [cx, cy] = viewCenter(); zoomAt(cx, cy, 1); };
  window.toggleCropMode = () => {
    V.mode = V.mode === 'draw' ? 'pan' : 'draw';
    const b = $('#crop-mode');
    b.textContent = V.mode === 'draw' ? '✋ 平移' : '✂️ 框选';
    b.classList.toggle('on', V.mode === 'pan');
    view.classList.toggle('panning', V.mode === 'pan');
  };
  const initView = () => { window.cropFit(); };
  if (img.complete && img.naturalWidth) initView(); else img.onload = initView;
  // 滚轮直接缩放（2026-12-04）：以光标位置为锚点，滚上放大、滚下缩小；Shift+滚轮改为上下滚动
  view.addEventListener('wheel', e => {
    if (e.shiftKey) return;                 // Shift+滚轮：交给滚动容器上下移动
    e.preventDefault();                      // 阻止页面整体缩放/滚动
    const r = view.getBoundingClientRect();
    const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015));
    zoomAt(e.clientX - r.left, e.clientY - r.top, V.z * f);
  }, Object.assign({ passive: false }, sig));
  // 右键菜单屏蔽：右键在画布上用于拖动平移
  view.addEventListener('contextmenu', e => e.preventDefault(), sig);
  // ---------- 框选 / 平移 / 双指捏合 ----------
  const ptrs = new Map(); // 进行中的触点
  let panStart = null, pinch = null, start = null, drawing = null;
  const stagePct = e => { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * 100, y: (e.clientY - r.top) / r.height * 100 }; };
  view.addEventListener('pointerdown', e => {
    view.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) { // 双指：取消框选，进入捏合
      if (drawing) { drawing.remove(); drawing = null; start = null; }
      const [a, b] = [...ptrs.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: V.z };
      return;
    }
    if (V.mode === 'pan' || e.button === 1 || e.button === 2) { panStart = { x: e.clientX, y: e.clientY, sl: view.scrollLeft, st: view.scrollTop }; view.classList.add('panning'); e.preventDefault(); return; }
    if (e.target.closest('.crop-box')) return;
    start = stagePct(e);
    drawing = document.createElement('div'); drawing.className = 'crop-box';
    drawing.style.cssText = `left:${start.x}%;top:${start.y}%;width:0;height:0`;
    stage.appendChild(drawing);
    e.preventDefault();
  }, sig);
  view.addEventListener('pointermove', e => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      const r = view.getBoundingClientRect();
      zoomAt(cx - r.left, cy - r.top, pinch.z * d / (pinch.d || 1));
      pinch.z = V.z;
      return;
    }
    if (panStart) { view.scrollLeft = panStart.sl - (e.clientX - panStart.x); view.scrollTop = panStart.st - (e.clientY - panStart.y); return; }
    if (!start || !drawing) return;
    const cur = stagePct(e);
    drawing.style.left = Math.min(start.x, cur.x) + '%'; drawing.style.top = Math.min(start.y, cur.y) + '%';
    drawing.style.width = Math.abs(cur.x - start.x) + '%'; drawing.style.height = Math.abs(cur.y - start.y) + '%';
  }, sig);
  const endPtr = e => {
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (panStart && !ptrs.size) { panStart = null; view.classList.remove('panning'); }
    if (!start || !drawing) return;
    if (ptrs.size) return; // 还有触点按住，不结算
    const w = parseFloat(drawing.style.width), h = parseFloat(drawing.style.height);
    if (w < 2 || h < 1.5) { drawing.remove(); } else {
      window._boxes.push({ l: parseFloat(drawing.style.left), t: parseFloat(drawing.style.top), w, h });
      const idx = window._boxes.length - 1;
      drawing.innerHTML = `<span class="cb-n">题${idx + 1}</span><button class="cb-del">×</button>`;
      drawing.querySelector('.cb-del').onclick = ev => { ev.stopPropagation(); window._boxes.splice(idx, 1); drawing.remove(); renum(); finishBtn(); };
    }
    start = null; drawing = null; finishBtn();
  };
  view.addEventListener('pointerup', endPtr, sig);
  view.addEventListener('pointercancel', endPtr, sig);
  // ---------- 框管理 ----------
  window._boxes = [];
  window.autoSplit = n => {
    clearBoxes();
    const h = 100 / n;
    for (let k = 0; k < n; k++) addBox(3, k * h + 1, 94, h - 2);
    finishBtn();
  };
  window.clearBoxes = () => { window._boxes = []; $$('.crop-box').forEach(b => b.remove()); finishBtn(); };
  function addBox(l, t, w, h) {
    const idx = window._boxes.length;
    window._boxes.push({ l, t, w, h });
    const d = document.createElement('div');
    d.className = 'crop-box';
    d.style.cssText = `left:${l}%;top:${t}%;width:${w}%;height:${h}%`;
    d.innerHTML = `<span class="cb-n">题${idx + 1}</span><button class="cb-del">×</button>`;
    d.querySelector('.cb-del').onclick = ev => { ev.stopPropagation(); window._boxes.splice(idx, 1); d.remove(); renum(); finishBtn(); };
    stage.appendChild(d);
  }
  function renum() { $$('.crop-box').forEach((b, k) => b.querySelector('.cb-n').textContent = '题' + (k + 1)); }
  window.finishCrop = imgIdx => {
    const boxes = window._boxes;
    if (!boxes.length) return toast('请先框选或用「自动切题」', 'err');
    // 框坐标是原图的百分比 → 始终按原图（PDF 原始渲染）分辨率截取，与屏幕缩放无关
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
    boxes.forEach((b, k) => {
      cv.width = Math.max(1, Math.round(b.w / 100 * img.naturalWidth)); cv.height = Math.max(1, Math.round(b.h / 100 * img.naturalHeight));
      ctx.drawImage(img, b.l / 100 * img.naturalWidth, b.t / 100 * img.naturalHeight, cv.width, cv.height, 0, 0, cv.width, cv.height);
      const dataUrl = cv.toDataURL('image/jpeg', 0.82);
      const d = pushDraft({ content: '', images: [dataUrl], source: '拍照切题', hasFigure: true, _recog: 'doing' });
      aiRecognize(dataUrl).then(r => {
        const dd = S.drafts.find(x => x._id === d._id);
        if (dd) { applyOcrResult(dd, r); renderDrafts(); }
      });
    });
    if (S.pendingImages[imgIdx]) S.pendingImages[imgIdx]._used = true; // 2026-12-03：切完不删页，可再次切题，仅手动删除
    closeConfirmed(); renderThumbs();
    toast('已切出 ' + boxes.length + ' 道题，WorkBuddy AI 逐题识别中…（本页已保留，可再次切题或手动删除）', 'ok');
  };
}

// --- 语音录制（麦克风 → WAV 16k 单声道，上传WorkBuddy AI 转文字） ---
// 说明：浏览器 SpeechRecognition 走 Google 服务，国内环境不可用（service-not-allowed），
// 因此统一改为「本地录音 → WorkBuddy AI 全模态模型转写」，手机/电脑/微信浏览器均可用。
const VoiceRec = {
  ctx: null, stream: null, proc: null, chunks: [], active: false,
  async start() {
    if (this.active) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('当前浏览器不支持录音，请改用 Chrome / Edge / 手机自带浏览器');
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.proc = this.ctx.createScriptProcessor(4096, 1, 1);
    this.chunks = [];
    this.proc.onaudioprocess = e => this.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    src.connect(this.proc); this.proc.connect(this.ctx.destination);
    this.active = true;
  },
  async stop() {
    if (!this.active) return null;
    this.active = false;
    const rate = this.ctx.sampleRate;
    try { this.proc.disconnect(); } catch (e) {}
    try { this.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    try { await this.ctx.close(); } catch (e) {}
    let n = 0; this.chunks.forEach(c => n += c.length);
    const all = new Float32Array(n); let off = 0;
    this.chunks.forEach(c => { all.set(c, off); off += c.length; });
    this.chunks = [];
    return this._wavB64(this._down(all, rate, 16000), 16000);
  },
  _down(buf, from, to) {
    if (from === to) return buf;
    const ratio = from / to, len = Math.floor(buf.length / ratio), out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const s = i * ratio, i0 = Math.floor(s), i1 = Math.min(i0 + 1, buf.length - 1), f = s - i0;
      out[i] = buf[i0] * (1 - f) + buf[i1] * f;
    }
    return out;
  },
  _wavB64(samples, rate) {
    const n = samples.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    const wStr = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    wStr(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); wStr(8, 'WAVE'); wStr(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    wStr(36, 'data'); v.setUint32(40, n * 2, true);
    const bytes = new Uint8Array(buf, 44);
    for (let i = 0; i < n; i++) {
      const s = Math.max(-1, Math.min(1, samples[i])), x = s < 0 ? s * 0x8000 : s * 0x7FFF;
      bytes[i * 2] = x & 0xff; bytes[i * 2 + 1] = (x >> 8) & 0xff;
    }
    const u8 = new Uint8Array(buf); let bin = '';
    for (let i = 0; i < u8.length; i += 8192) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
    return btoa(bin);
  }
};
// 统一调 WorkBuddy AI 转写；返回文字，失败抛错（含友好提示）
async function asrTranscribe() {
  const b64 = await VoiceRec.stop();
  if (!b64) throw new Error('没有录到声音，请重试');
  const r = await api('/api/asr', 'POST', { audio: b64 });
  if (r.ok && r.text) return r.text;
  if (r.noKey) throw new Error('AI 识别未配置，请家长到教练室检查');
  if (r.unreadable) throw new Error('没听清，请靠近麦克风大声一点重试');
  throw new Error(r.error || '识别失败，请重试');
}

// --- 语音录入 ---
async function voiceEntry() {
  const btn = $('#btn-voice');
  if (VoiceRec.active) {
    btn.classList.remove('rec'); btn.textContent = '⏳ 识别中…';
    try {
      const text = await asrTranscribe();
      pushDraft({ content: text, source: '语音' });
      toast('语音已转为文字，请核对修正', 'ok');
    } catch (e) { toast(e.message, 'err'); }
    btn.textContent = '🎤 语音录入题目';
    return;
  }
  try {
    await VoiceRec.start();
    btn.classList.add('rec'); btn.textContent = '🎤 正在聆听…点击停止';
    toast('请朗读题目内容，读完点「停止」');
  } catch (e) {
    toast(e.name === 'NotAllowedError' ? '麦克风权限被拒绝：请在浏览器地址栏左侧小锁图标里允许麦克风' : (e.message || '录音失败'), 'err');
  }
}

// --- 草稿 ---
function pushDraft(extra) {
  const d = Object.assign({
    _id: Math.random().toString(36).slice(2, 9),
    subject: '数学', qtype: '解答题', content: '', answer: '', knowledgePoint: '',
    errorCause: '', difficulty: 3, hasFigure: false, figureDesc: '', images: [],
    source: '手动', exam: '', points: 5, _recog: 'none', _conf: ''
  }, extra);
  S.drafts.push(d);
  renderDrafts();
  return d;
}
function addManualDraft() { pushDraft({}); $('#draft-area').scrollIntoView({ behavior: 'smooth' }); }
function renderDrafts() {
  const el = $('#draft-list'); if (!el) return;
  $('#draft-count').textContent = S.drafts.length;
  el.innerHTML = S.drafts.map((d, i) => `
    <div class="draft" data-did="${d._id}">
      <div class="draft-head"><b>第 ${i + 1} 题 · ${esc(d.source)}</b>
        <span>
          ${d._recog === 'doing' ? '<span class="recog-status recog-wait">⏳ WorkBuddy AI 识别中…</span>' : ''}
          ${d._recog === 'wait' ? `<span class="recog-status recog-wait">⚠️ 识别待确认 ${d._conf || ''} · 点文本框一键修正</span>` : ''}
          ${d._recog === 'fail' ? '<span class="recog-status recog-fail">❌ 无法识别，请手动补录</span>' : ''}
          ${d._recog === 'ok' ? '<span class="recog-status recog-ok">✅ 已确认</span>' : ''}
          ${d.images.length && d._recog !== 'doing' ? `<button class="btn ghost sm" onclick="rerunOcr('${d._id}')">🤖 AI识别</button>` : ''}
          <button class="btn grey sm" onclick="delDraft('${d._id}')">删除</button>
        </span></div>
      ${d.images.length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">${d.images.map((im, ii) => `<img src="${im}" class="zoomable" title="点击放大 / 旋转核验（第 ${ii + 1} 张）" style="max-width:110px;max-height:110px;border-radius:8px;border:1px solid var(--line);display:block" onclick="openLightbox((S.drafts.find(x=>x._id==='${d._id}')||{}).images,${ii})">`).join('')}</div>` : ''}
      <textarea placeholder="题目内容（识别错了直接点这里改）" oninput="draftField('${d._id}','content',this.value);draftConfirm('${d._id}')">${esc(d.content)}</textarea>
      <div class="row">
        <select onchange="draftField('${d._id}','subject',this.value);draftField('${d._id}','knowledgePoint','');renderDrafts()">${SUBJECTS.map(s => `<option ${s === d.subject ? 'selected' : ''}>${s}</option>`).join('')}</select>
        <select onchange="draftField('${d._id}','qtype',this.value)">${QTYPES.map(s => `<option ${s === d.qtype ? 'selected' : ''}>${s}</option>`).join('')}</select>
        <select onchange="draftField('${d._id}','knowledgePoint',this.value)"><option value="">知识点(可自动)</option>${ALL_KP(d.subject).map(k => `<option ${k.name === d.knowledgePoint ? 'selected' : ''}>${k.name}</option>`).join('')}</select>
        <select onchange="draftField('${d._id}','errorCause',this.value)"><option value="">错因(入铺后归因)</option>${ERROR_CAUSES.map(c => `<option ${c.v === d.errorCause ? 'selected' : ''}>${c.v}</option>`).join('')}</select>
        <label style="font-size:12.5px;color:var(--ink-2)">难度 <input type="number" min="1" max="5" value="${d.difficulty}" style="width:44px" onchange="draftField('${d._id}','difficulty',+this.value)"></label>
        <label style="font-size:12.5px;color:var(--ink-2)">分值 <input type="number" min="1" max="100" value="${d.points}" style="width:52px" onchange="draftField('${d._id}','points',+this.value)"></label>
        <label style="font-size:12.5px;color:var(--ink-2)">上传日期 <b>${fmtDate(today())}</b></label>
        <input type="text" placeholder="来源试卷(如:9月月考)" value="${esc(d.exam)}" style="width:150px" onchange="draftField('${d._id}','exam',this.value)">
      </div>
      <div class="row">
        <label style="font-size:12.5px;color:var(--ink-2)"><input type="checkbox" ${d.hasFigure ? 'checked' : ''} onchange="draftField('${d._id}','hasFigure',this.checked)"> 🖼️ 含图形题</label>
        ${d.hasFigure ? `<input type="text" placeholder="图形文字描述(如:抛物线开口向上,交x轴于A、B两点)" value="${esc(d.figureDesc)}" style="flex:1;min-width:260px" onchange="draftField('${d._id}','figureDesc',this.value)">
        <button class="btn ghost sm" onclick="attachImg('${d._id}')">${d.figureImg ? '换一张图' : '补图'}</button>` : ''}
      </div>
      ${d.figureImg ? `<div style="margin-top:8px;padding:8px;border:1px dashed var(--peach-d);border-radius:10px;background:#fffafc">
        <div style="font-size:12px;color:var(--ink-2);margin-bottom:6px">📷 <b>题目配图</b>（会显示在题目下方，打印与出题时一并带上）</div>
        <div style="position:relative;display:inline-block">
          <img src="${d.figureImg}" title="点击放大 / 旋转 / 翻转" style="max-width:190px;max-height:190px;border-radius:8px;border:1px solid var(--line);display:block;cursor:zoom-in" onclick="openLightbox([(S.drafts.find(x=>x._id==='${d._id}')||{}).figureImg],0,{onRotate:(i,u)=>lbRotDraftFigure('${d._id}',u)})">
          <button class="q-del no-print" style="position:absolute;top:-8px;right:-8px" title="移除配图" onclick="event.stopPropagation();delDraftFigure('${d._id}')">✕</button>
        </div>
      </div>` : ''}
    </div>`).join('');
}
window.draftField = (id, k, v) => { const d = S.drafts.find(x => x._id === id); if (d) d[k] = v; };
window.draftConfirm = id => { const d = S.drafts.find(x => x._id === id); if (d && d._recog !== 'none') { d._recog = 'ok'; const el = document.querySelector(`[data-did="${id}"] .recog-status`); if (el) { el.className = 'recog-status recog-ok'; el.textContent = '✅ 已确认'; } } };
window.delDraft = id => { S.drafts = S.drafts.filter(d => d._id !== id); renderDrafts(); };
// 2026-12-03 修复：原实现「补图」把图片 push 进 d.images 后既不重绘也不落库，草稿卡又只渲染
//   images[0]，用户点完「补图」看到 toast 却找不到图 —— 这就是"补图后图片无法找到"的根因。
//   现改为：压缩后写入独立的 d.figureImg（题目配图，与试卷照片 images 分离），并立即重绘卡片。
window.attachImg = id => {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', 'environment');
  inp.onchange = async () => {
    const f = inp.files && inp.files[0]; if (!f) return;
    try {
      toast('正在处理图片…', 'ok');
      const url = await fileToCompressedDataUrl(f, 1400, 0.82);
      const d = S.drafts.find(x => x._id === id);
      if (!d) return;
      d.figureImg = url;
      renderDrafts();
      toast('配图已添加，可在题目下方预览；点图可放大/旋转', 'ok');
    } catch (e) { toast('补图失败：' + e.message, 'err'); }
  };
  inp.click();
};
// 移除草稿配图
window.delDraftFigure = id => {
  const d = S.drafts.find(x => x._id === id);
  if (!d) return;
  d.figureImg = '';
  renderDrafts();
  toast('已移除配图', 'ok');
};
// 配图旋转回调（lightbox 内保存后写回草稿）
window.lbRotDraftFigure = (id, newUrl) => {
  const d = S.drafts.find(x => x._id === id);
  if (!d) return;
  d.figureImg = newUrl;
  renderDrafts();
  toast('旋转已保存到配图', 'ok');
};
async function saveDrafts() {
  if (!S.drafts.length) return toast('没有待保存的题目', 'err');
  const empty = S.drafts.filter(d => !d.content.trim() && !d.images.length);
  if (empty.length) return toast('有 ' + empty.length + ' 道题既无文字也无图片，AI 识别不了它哦，请补录内容', 'err');
  const items = S.drafts.map(d => {
    const kp = d.knowledgePoint || autoTag(d.content, d.subject) || '未标注';
    const cause = ERROR_CAUSES.find(c => c.v === d.errorCause);
    return { subject: d.subject, qtype: d.qtype, content: d.content, answer: d.answer, knowledgePoint: kp,
      errorCause: d.errorCause, isFalse: cause ? cause.falseErr : false, difficulty: d.difficulty,
      hasFigure: d.hasFigure || !!d.figureImg, figureDesc: d.figureDesc, figureImg: d.figureImg || '',
      images: d.images, source: d.source, exam: d.exam, points: d.points };
  });
  const payloadMB = JSON.stringify(items).length / 1048576;
  if (payloadMB > 10) return toast('本次图片总量约 ' + payloadMB.toFixed(1) + 'MB，超过单次上限，请分两批入铺', 'err');
  try {
    const isAdmin = S.user.role === 'admin';
    const body = { items };
    if (isAdmin) body.userId = S.addKid; // 家长录入：指定归属学生
    const r = await api('/api/questions', 'POST', body);
    S.drafts = [];
    if (isAdmin) await loadBankData(); else await loadData();
    renderDrafts();
    toast('🌸 成功入铺 ' + r.count + ' 道错题，已归入「' + (r.ownerName || userName(r.userId) || '本人') + '」的错题簿！今日已打卡', 'ok');
  } catch (e) { toast(e.message, 'err'); }
}

// =====================================================
// 作文评审（语文）：拍照誊写 → AI评分(双轨) → 精修/升格润色 → 同风格范文 → 档案追踪
// =====================================================
const ESSAY_STDS = {
  sz: { name: '中考·深圳卷', full: '45+3', localFull: 45, writeFull: 3, base: 600,
    dims: [['内容立意', 40], ['语言表达', 30], ['思路结构', 18], ['文面书写', 12]],
    bands: [[90, '一类文(41-45分)'], [80, '二类文(36-40分)'], [70, '三类文(32-35分)'], [30, '四类文(14-31分)'], [0, '五类文(≤13分)']] },
  ty: { name: '中考·通用', full: '50', localFull: 50, writeFull: 0, base: 600,
    dims: [['内容', 40], ['语言', 32], ['结构', 20], ['文面', 8]],
    bands: [[88, '一类文(50-44分)'], [70, '二类文(43-35分)'], [52, '三类文(34-26分)'], [32, '四类文(25-16分)'], [0, '五类文(15-0分)']] },
  gk: { name: '高考', full: '60', localFull: 60, writeFull: 0, base: 800,
    dims: [['内容', 34], ['表达', 33], ['发展特征', 33]],
    bands: [[90, '一类文(60-54分)'], [75, '二类文(53-45分)'], [55, '三类文(44-33分)'], [35, '四类文(32-21分)'], [0, '五类文(≤20分)']] }
};
const essayStd = es => ESSAY_STDS[es.std] || ESSAY_STDS.sz;
const essayBand = (std, score) => { const b = (ESSAY_STDS[std] || ESSAY_STDS.sz).bands.find(x => score >= x[0]); return b ? b[1] : ''; };
const essayWordCount = s => (s || '').replace(/[\s\p{P}\p{S}]/gu, '').length;
// 双轨显示：百分制 → 本地考卷折算分（深圳：总分÷100×45，文面书写维度另按 3 分制单列）
function essayLocal(es) {
  const std = essayStd(es);
  const main = Math.round(es.score / 100 * std.localFull * 2) / 2;
  if (std.writeFull) {
    const wd = ((es.review || {}).dims || []).find(d => d.name === '文面书写');
    const w = Math.round((wd ? wd.score / 12 : es.score / 100) * std.writeFull * 2) / 2;
    return '≈ ' + main + '/' + std.localFull + ' ＋ 书写 ' + w + '/' + std.writeFull;
  }
  return '≈ ' + main + '/' + std.localFull;
}
async function viewEssay() {
  await ensureUsers();
  const isAdmin = S.user.role === 'admin';
  const kids = students();
  if (isAdmin && !kids.find(k => k.id === S.essayKid)) S.essayKid = kids[0] ? kids[0].id : S.user.id;
  const targetId = isAdmin ? S.essayKid : S.user.id;
  S.essays = await api('/api/essays?userId=' + targetId).catch(() => []);
  S.essayPlans = await api('/api/essay/plans?userId=' + targetId).catch(() => []);
  S.essayDraft = { images: [], examType: '中考' };
  const std = S.essayStd;
  $('#main').innerHTML = `
    <div class="page-title">作文评审 · 语文</div>
    <div class="page-sub">拍照誊写 → AI 评分（百分制 + 本地折算双轨）→ 修改润色（精修 / 升格）→ 同风格背诵范文 ｜ 评审报告自动入档，可看趋势</div>
    ${isAdmin ? `<div class="kid-switch no-print">${kids.map(u =>
      `<button class="${u.id === S.essayKid ? 'on' : ''}" onclick="S.essayKid='${u.id}';localStorage.setItem('tp_essay_kid','${u.id}');viewEssay()">${esc(nick(u.name))} · ${esc(u.grade)}</button>`).join('')}</div>` : ''}
    <div class="card no-print" style="border:1.6px dashed var(--peach-d);background:#fffbfd">
      <h3 style="margin-top:0">🪶 写作前引导 <span style="font-weight:400;font-size:12px;color:var(--ink-2)">（不知道怎么写？先让 AI 陪你把思路理清，再动笔）</span></h3>
      <div style="font-size:12.5px;color:var(--ink-2);margin-bottom:10px">题目 / 要求 → AI 给<span style="color:var(--peach-d)">疑问 · 立意 · 素材 · 结构</span> → 在线写或线下写 → 写完送评审</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <button class="btn" onclick="openEssayPlan()">🧭 开始理思路</button>
        ${(S.essayPlans || []).length ? `<button class="btn ghost sm" onclick="openEssayPlan('${(S.essayPlans || [])[0].id}')">↩️ 继续上次：《${esc(((S.essayPlans || [])[0].title) || '未命名')}》</button>` : ''}
        <span style="font-size:12px;color:var(--ink-2)">${(S.essayPlans || []).length ? '已有 ' + S.essayPlans.length + ' 份引导方案' : '还没有引导方案'}</span>
      </div>
    </div>
    <div class="card no-print"><h3>📸 上传作文</h3>
      <div class="row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px">
        <input id="essay-title" placeholder="作文题目（未写标题将按评分标准扣 2 分）" style="flex:1;min-width:220px;padding:8px 10px;border:1px solid var(--line);border-radius:8px">
        <select id="essay-std" style="padding:8px 10px;border:1px solid var(--line);border-radius:8px" onchange="S.essayStd=this.value;localStorage.setItem('tp_essay_std',this.value)">
          <option value="sz" ${std === 'sz' ? 'selected' : ''}>中考·深圳卷（45+3分制）</option>
          <option value="ty" ${std === 'ty' ? 'selected' : ''}>中考·通用（50分制）</option>
          <option value="gk" ${std === 'gk' ? 'selected' : ''}>高考（60分制·拔高）</option>
        </select>
        <button class="btn ghost sm" onclick="$('#essay-file').click()">📷 拍照 / 选图（可多张）</button>
        <input id="essay-file" type="file" accept="image/*" multiple style="display:none" onchange="essayImagesPicked(this)">
        <button class="btn ghost sm" onclick="$('#essay-pdf').click()">📄 上传 PDF</button>
        <input id="essay-pdf" type="file" accept="application/pdf" style="display:none" onchange="essayPdfPicked(this)">
      </div>
      <div id="essay-thumbs" class="thumb-row"></div>
      <textarea id="essay-text" placeholder="作文正文：拍照后 AI 自动誊写到此处，也可直接粘贴；提交前请校对错字（错字会影响评分）" style="width:100%;min-height:150px;border:1px solid var(--line);border-radius:8px;padding:10px;resize:vertical" oninput="$('#essay-wc').textContent=essayWordCount(this.value)"></textarea>
      <div style="display:flex;gap:10px;align-items:center;margin-top:8px;flex-wrap:wrap">
        <span style="font-size:12.5px;color:var(--ink-2)">字数（不含标点）：<b id="essay-wc">0</b> 字</span>
        <span id="essay-conf-hint" style="font-size:12.5px;color:var(--gold)"></span>
        <span style="flex:1"></span>
        <button class="btn ghost sm" onclick="if(!S.essayDraft.images.length)return toast('还没有上传手稿照片','err');openLightbox(S.essayDraft.images.map(p=>p.dataUrl),0,{onDelete:lbDelEssay,onReplace:lbRepEssay,onRestore:lbResEssay})">🔍 查看原图对照</button>
        <button class="btn ghost sm" id="essay-ocr-btn" onclick="essayOcrAll()">🤖 重新誊写手稿</button>
        <button class="btn" onclick="saveEssay()">🌸 保存并进入评审</button>
      </div>
    </div>
    <div class="card"><h3>🗂️ 作文档案（${S.essays.length} 篇）</h3>
      ${essayChartsHtml(S.essays)}
      <div id="essay-list">${essayListHtml(S.essays)}</div>
    </div>`;
}
function essayChartsHtml(essays) {
  const reviewed = essays.filter(e => e.score !== null && e.score !== undefined);
  if (!reviewed.length) return '<div class="empty"><span class="ei">✍️</span>还没有评审记录，上传第一篇作文吧</div>';
  const trend = reviewed.slice().sort((a, b) => a.createdAt > b.createdAt ? 1 : -1).slice(-12);
  const W = 460, H = 130, P = 28;
  const xs = i => P + i * (W - 2 * P) / Math.max(1, trend.length - 1);
  const ys = s => H - P - (s / 100) * (H - 2 * P);
  const trendSvg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:470px">
    ${[90, 75, 60].map(s => `<line x1="${P}" y1="${ys(s)}" x2="${W - P}" y2="${ys(s)}" stroke="#f0dde3" stroke-dasharray="3"/><text x="2" y="${ys(s) + 4}" font-size="9" fill="#a89aa0">${s}</text>`).join('')}
    <line x1="${P}" y1="${H - P}" x2="${W - P}" y2="${H - P}" stroke="#e5dde0"/><line x1="${P}" y1="${P}" x2="${P}" y2="${H - P}" stroke="#e5dde0"/>
    <polyline points="${trend.map((e, i) => xs(i) + ',' + ys(e.score)).join(' ')}" fill="none" stroke="#c95f7d" stroke-width="2"/>
    ${trend.map((e, i) => `<circle cx="${xs(i)}" cy="${ys(e.score)}" r="3.5" fill="#e8879f"><title>${(e.createdAt || '').slice(0, 10)} · ${e.score}分</title></circle>`).join('')}
  </svg>`;
  // 雷达图：同一评分标准下最近 5 篇的维度均分
  const lastStd = (reviewed[0] || {}).std || 'sz';
  const std = ESSAY_STDS[lastStd] || ESSAY_STDS.sz;
  const same = reviewed.filter(e => e.std === lastStd && (e.review || {}).dims).slice(0, 5);
  let radar = '';
  if (same.length) {
    const dimAvgs = std.dims.map((d, di) => {
      const arr = same.map(e => { const dd = e.review.dims[di]; return dd ? dd.score / d[1] : null; }).filter(x => x !== null);
      return { name: d[0], pct: arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0 };
    });
    radar = radarSvg(dimAvgs) + `<div style="font-size:11.5px;color:var(--ink-2);text-align:center">维度雷达（${std.name}·近 ${same.length} 篇均分）</div>`;
  }
  return `<div style="display:flex;gap:18px;flex-wrap:wrap;align-items:flex-start;margin-bottom:10px">
    <div><div style="font-size:12px;color:var(--ink-2);margin-bottom:4px">📈 得分趋势（百分制）</div>${trendSvg}</div>
    <div>${radar}</div></div>`;
}
function radarSvg(dimAvgs) {
  const n = dimAvgs.length, R = 62, C = 95;
  const pt = (i, r) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
  const ring = f => dimAvgs.map((d, i) => pt(i, R * f).map(x => x.toFixed(1)).join(',')).join(' ');
  return `<svg viewBox="0 0 190 190" style="width:190px">
    ${[0.25, 0.5, 0.75, 1].map(f => `<polygon points="${ring(f)}" fill="none" stroke="#f0dde3"/>`).join('')}
    ${dimAvgs.map((d, i) => { const [x, y] = pt(i, R); const [lx, ly] = pt(i, R + 15); return `<line x1="${C}" y1="${C}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#f0dde3"/><text x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" font-size="10" fill="#7a6a70" text-anchor="middle">${d.name}</text>`; }).join('')}
    <polygon points="${dimAvgs.map((d, i) => pt(i, R * d.pct).map(x => x.toFixed(1)).join(',')).join(' ')}" fill="rgba(232,135,159,.35)" stroke="#c95f7d" stroke-width="1.5"/>
  </svg>`;
}
function essayListHtml(essays) {
  if (!essays.length) return '';
  return `<div style="font-size:12px;color:var(--ink-2);margin:4px 0 8px">勾选两篇可并排对比；点标题进入评审报告。</div>` +
    essays.map(e => `<div class="report-line" style="align-items:center">
      <span style="display:flex;align-items:center;gap:8px;flex:1;min-width:0">
        <input type="checkbox" class="es-cmp" value="${e.id}">
        <a href="javascript:void(0)" onclick="openEssay('${e.id}')" style="color:var(--peach-d);font-weight:600;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(e.title || '无题作文')}</a>
        <span class="tag grey">${(e.createdAt || '').slice(0, 10)}</span><span class="tag">${essayStd(e).name}</span>
      </span>
      <span style="white-space:nowrap">${e.score !== null && e.score !== undefined
        ? `<b style="color:${e.score >= 90 ? 'var(--green)' : e.score >= 75 ? 'var(--blue)' : e.score >= 60 ? 'var(--gold)' : 'var(--red)'}">${e.score} 分</b> <span class="tag gold">${essayBand(e.std, e.score)}</span>`
        : '<span class="tag">未评审</span>'}</span>
    </div>`).join('') +
    `<div style="text-align:right;margin-top:8px"><button class="btn ghost sm" onclick="compareEssays()">🆚 对比选中的两篇</button></div>`;
}
window.compareEssays = () => {
  const ids = $$('.es-cmp').filter(c => c.checked).map(c => c.value);
  if (ids.length !== 2) return toast('请勾选正好两篇作文进行对比', 'err');
  const [a, b] = ids.map(id => S.essays.find(e => e.id === id));
  const col = e => `<div style="flex:1;min-width:260px">
    <h3 style="color:var(--peach-d);font-size:15px">${esc(e.title || '无题作文')}</h3>
    <div style="margin:4px 0 8px">${e.score !== null ? `<b style="font-size:20px;color:var(--peach-d)">${e.score} 分</b> <span class="tag gold">${essayBand(e.std, e.score)}</span><br><span style="font-size:12px;color:var(--ink-2)">${essayLocal(e)} ｜ ${(e.createdAt || '').slice(0, 10)}</span>` : '<span class="tag">未评审</span>'}</div>
    ${e.review && e.review.summary ? `<div class="insight" style="font-size:12.5px">💬 ${esc(e.review.summary)}</div>` : ''}
    <div class="q-content" style="font-size:13px;max-height:300px;overflow-y:auto">${esc(e.text).replace(/\n/g, '<br>')}</div></div>`;
  openModal(`<button class="modal-close" onclick="closeModal()">×</button><h2>🆚 两篇作文对比</h2>
    <div style="display:flex;gap:16px;flex-wrap:wrap">${col(a)}${col(b)}</div>`);
};
// --- 作文图片上传 + AI 誊写 ---
function renderEssayThumbs() {
  const el = $('#essay-thumbs'); if (!el) return;
  el.innerHTML = S.essayDraft.images.map((p, i) => `
    <div class="thumb"><img src="${p.dataUrl}" title="点击放大核验" onclick="openLightbox(S.essayDraft.images.map(p=>p.dataUrl),${i},{onDelete:lbDelEssay,onReplace:lbRepEssay,onRestore:lbResEssay})">
      <button class="t-del" onclick="if(confirm('确认删除这张手稿照片？')){S.essayDraft.images.splice(${i},1);renderEssayThumbs()}">×</button>
      <div class="t-ft">手稿 ${i + 1}</div>
    </div>`).join('');
}
// Lightbox 原位操作回调（作文手稿）
window.lbDelEssay = i => { S.essayDraft.images.splice(i, 1); renderEssayThumbs(); return S.essayDraft.images.map(p => p.dataUrl); };
window.lbRepEssay = (i, url) => { if (S.essayDraft.images[i]) { S.essayDraft.images[i].dataUrl = url; renderEssayThumbs(); } };
window.lbResEssay = (i, src) => { S.essayDraft.images.splice(Math.min(i, S.essayDraft.images.length), 0, { name: '恢复的手稿', dataUrl: src }); renderEssayThumbs(); };
function essayImagesPicked(input) {
  const files = Array.from(input.files || []); input.value = '';
  if (!files.length) return;
  const room = 4 - S.essayDraft.images.length;
  if (room <= 0) return toast('手稿最多 4 张', 'err');
  let done = 0; const todo = files.slice(0, room);
  todo.forEach(f => {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const sc = Math.min(1, 1400 / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = img.width * sc; cv.height = img.height * sc;
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        S.essayDraft.images.push({ name: f.name, dataUrl: cv.toDataURL('image/jpeg', 0.82) });
        archiveFile(f).catch(() => {}); // 2026-12-04：作文手稿也归档
        if (++done === todo.length) { renderEssayThumbs(); essayOcrAll(); }
      };
      img.src = r.result;
    };
    r.readAsDataURL(f);
  });
}
// 2026-12-03 新增：作文支持上传 PDF（渲染成图片后走同一套誊写流程）
async function essayPdfPicked(input) {
  const files = Array.from(input.files || []); input.value = '';
  if (!files.length) return;
  toast('正在解析 PDF…');
  const ok = await loadPdfJs();
  if (!ok) return toast('PDF 解析组件加载失败（网络受限），请改用拍照上传', 'err');
  for (const f of files) {
    archivePdf(f).catch(() => {}); // 2026-12-03：PDF 自动归档到资料库
    try {
      const buf = await f.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
      const n = Math.min(pdf.numPages, 4);
      for (let p = 1; p <= n; p++) {
        if (S.essayDraft.images.length >= 4) break;
        const page = await pdf.getPage(p);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(2.2, 1600 / base.width);
        const vp = page.getViewport({ scale });
        const cv = document.createElement('canvas');
        cv.width = vp.width; cv.height = vp.height;
        await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
        S.essayDraft.images.push({ name: f.name + ' 第' + p + '页', dataUrl: cv.toDataURL('image/jpeg', 0.82) });
      }
      renderEssayThumbs();
      essayOcrAll();
      toast('《' + f.name + '》已导入 ' + n + ' 页手稿，正在誊写…', 'ok');
    } catch (e) { toast('《' + f.name + '》解析失败：' + (e && e.message), 'err'); }
  }
}
window.essayOcrAll = async () => {
  const imgs = S.essayDraft.images;
  if (!imgs.length) return toast('请先上传作文手稿照片', 'err');
  const btn = $('#essay-ocr-btn'), ta = $('#essay-text');
  if (btn) btn.disabled = true;
  let lowConf = false, added = 0;
  ta.value = '';
  for (let i = 0; i < imgs.length; i++) {
    if (btn) btn.textContent = '🤖 誊写中… ' + (i + 1) + '/' + imgs.length;
    try {
      const r = await api('/api/essay/ocr', 'POST', { image: imgs[i].dataUrl });
      if (r.ok && r.text) { if (r.conf === '低') lowConf = true; ta.value += (ta.value ? '\n\n' : '') + r.text; added++; }
      else if (r.noKey) { toast('未配置WorkBuddy AI Key，请家长在教练室配置', 'err'); break; }
      else if (r.unreadable) toast('第 ' + (i + 1) + ' 页无法辨认，建议重拍', 'err');
      else toast('第 ' + (i + 1) + ' 页识别出错：' + (r.error || '') + '，可点「重新誊写」重试', 'err');
    } catch (e) { toast('誊写失败：' + e.message + '，可点「重新誊写」重试', 'err'); break; }
  }
  // 自动带标题：标题栏为空且正文首行像标题（短、无句读）则提为标题
  const titleInp = $('#essay-title');
  if (titleInp && !titleInp.value.trim() && ta.value.trim()) {
    const lines = ta.value.trim().split('\n');
    const first = (lines[0] || '').trim();
    if (first && first.length <= 30 && !/[。，！？；]/.test(first)) { titleInp.value = first; ta.value = lines.slice(1).join('\n').trim(); }
  }
  $('#essay-wc').textContent = essayWordCount(ta.value);
  const hint = $('#essay-conf-hint');
  if (hint) hint.textContent = lowConf ? '⚠️ 部分页面识别置信度低，建议重拍或仔细校对' : (added ? '✅ 誊写完成，请校对后保存' : '');
  if (btn) { btn.disabled = false; btn.textContent = '🤖 重新誊写手稿'; }
  if (added) toast('誊写完成，请校对正文与标题后保存', 'ok');
};
window.saveEssay = async () => {
  const title = $('#essay-title').value.trim();
  const text = $('#essay-text').value.trim();
  const std = $('#essay-std').value;
  if (!text) return toast('请先誊写手稿或粘贴作文正文', 'err');
  if (essayWordCount(text) < 50) return toast('正文太短，不像一篇作文哦', 'err');
  if (!title && !confirm('未写标题，按评分标准将扣 2 分。确认无标题保存？')) return;
  const body = { title, text, std, images: S.essayDraft.images.map(x => x.dataUrl) };
  if (S.user.role === 'admin') body.userId = S.essayKid;
  try {
    const r = await api('/api/essays', 'POST', body);
    S.essayDraft = { images: [], examType: '中考' };
    await viewEssay();
    toast('作文已入档，点「🚀 一键评审」开始', 'ok');
    openEssay(r.id);
  } catch (e) { toast(e.message, 'err'); }
};
// --- 作文详情：三 Tab 评审报告 ---
function openEssay(id, tab) {
  const es = S.essays.find(e => e.id === id); if (!es) return;
  S.essayTab = tab || S.essayTab || 'grade';
  const t = S.essayTab;
  const isAdmin = S.user.role === 'admin';
  const std = essayStd(es);
  const graded = es.score !== null && es.score !== undefined;
  openModal(`
    <button class="modal-close" onclick="closeModal()">×</button>
    <h2>✍️ ${esc(es.title || '无题作文')}</h2>
    <div class="q-meta" style="margin-bottom:8px">
      <span class="tag blue">📖 语文·作文</span><span class="tag">${std.name}（${std.full}分制）</span>
      <span class="tag grey">👤 ${esc(userName(es.userId))}</span><span class="tag grey">${(es.createdAt || '').slice(0, 10)}</span>
      <span class="tag grey">${es.wordCount || essayWordCount(es.text)} 字</span>
      ${graded ? `<span class="tag gold">${es.score} 分 · ${essayBand(es.std, es.score)} · 本地 ${essayLocal(es)}</span>` : '<span class="tag">未评审</span>'}
    </div>
    ${(es.images || []).length ? `<details style="margin-bottom:8px"><summary style="font-size:12.5px;color:var(--ink-2);cursor:pointer">📷 查看手稿照片（${es.images.length} 张）</summary>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">${es.images.map((im, i) => `<img src="${im}" class="zoomable" title="点击放大核验" style="max-width:160px;border-radius:8px;border:1px solid var(--line)" onclick="openLightbox((S.essays.find(e=>e.id==='${es.id}')||{}).images,${i})">`).join('')}</div></details>` : ''}
    <details style="margin-bottom:8px"><summary style="font-size:12.5px;color:var(--ink-2);cursor:pointer">📄 查看 / 编辑作文正文</summary>
      <div class="q-content" style="margin-top:6px;background:var(--peach-xl);border-radius:8px;padding:10px">${esc(es.text).replace(/\n/g, '<br>')}</div>
      <div style="text-align:right;margin-top:6px" class="no-print"><button class="btn ghost sm" onclick="editEssayText('${es.id}')">✏️ 编辑正文</button></div></details>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0" class="no-print">
      <button class="btn" id="es-run-btn" onclick="runEssayAll('${es.id}')">🚀 一键评审（评分+润色+范文）</button>
      ${(es.review || es.polishFine || es.polishUp || es.modelEssay) ? `<button class="btn ghost" onclick="printEssay('${es.id}')">🖨️ 打印 / 导出PDF</button>` : ''}
      <button class="btn grey" style="margin-left:auto" onclick="delEssay('${es.id}')">🗑️ 删除</button>
    </div>
    <div class="es-tabs">
      ${[['grade', '📊 评分与评阅'], ['polish', '✨ 修改润色'], ['model', '📝 背诵范文']].map(([k, n]) =>
        `<button class="es-tab ${t === k ? 'on' : ''}" onclick="openEssay('${es.id}','${k}')">${n}</button>`).join('')}
    </div>
    <div id="es-tab-body" style="padding-top:10px">${t === 'grade' ? essayGradeTab(es) : t === 'polish' ? essayPolishTab(es) : essayModelTab(es)}</div>
    ${isAdmin ? `
    <div style="margin-top:12px;border-top:1px dashed var(--line);padding-top:10px" class="no-print">
      <b style="font-size:13.5px;color:var(--peach-d)">🧭 教练批注（仅家长可写，孩子端可见）</b>
      <textarea id="coach-note" style="width:100%;min-height:60px;margin-top:6px;border:1px solid var(--line);border-radius:8px;padding:8px">${esc(es.coachNote || '')}</textarea>
      <div style="text-align:right;margin-top:6px"><button class="btn sm" onclick="saveCoachNote('${es.id}')">保存批注</button></div>
    </div>` : (es.coachNote ? `<div class="insight" style="margin-top:12px">🧭 <b>教练批注：</b>${esc(es.coachNote)}</div>` : '')}`);
}
function essayGradeTab(es) {
  const r = es.review;
  if (!r) return `<div class="empty"><span class="ei">📊</span>还没有评分。点下方按钮，AI 按${essayStd(es).name}标准评阅（百分制 + 本地折算）<br><br>
    <button class="btn" onclick="gradeEssay('${es.id}',this)">🤖 开始 AI 评分</button></div>`;
  const std = essayStd(es);
  const dimMax = {}; std.dims.forEach(d => dimMax[d[0]] = d[1]);
  const dimBand = d => { const p = d.score / (dimMax[d.name] || 20); return p >= 0.9 ? '一类' : p >= 0.75 ? '二类' : p >= 0.6 ? '三类' : '四类'; };
  const col = es.score >= 90 ? 'var(--green)' : es.score >= 75 ? 'var(--blue)' : es.score >= 60 ? 'var(--gold)' : 'var(--red)';
  return `
  <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin:6px 0 12px">
    <div class="score-ring" style="border:4px solid ${col};color:${col};margin:4px">${es.score}<span style="font-size:11px">分</span></div>
    <div style="flex:1;min-width:240px">
      <div><span class="tag gold">${essayBand(es.std, es.score)}</span> <span class="tag blue">本地折算 ${essayLocal(es)}</span></div>
      <div style="font-size:13.5px;margin-top:6px;line-height:1.8">💬 <b>总评：</b>${esc(r.summary || '')}</div>
    </div>
  </div>
  <h4 style="color:var(--peach-d);margin:10px 0 6px">分项评分表</h4>
  <table class="tb"><tr><th>维度</th><th>得分</th><th>满分</th><th>档位</th><th>扣分原因</th></tr>
  ${(r.dims || []).map(d => `<tr><td>${esc(d.name)}</td><td><b>${d.score}</b></td><td>${dimMax[d.name] || '—'}</td><td>${dimBand(d)}</td><td style="font-size:12.5px">${esc(d.reason || '')}</td></tr>`).join('')}</table>
  ${(r.penalties || []).length ? `<h4 style="color:var(--peach-d);margin:12px 0 6px">扣分明细（已计入总分）</h4>
  <table class="tb"><tr><th>扣分项</th><th>扣分</th><th>核算依据</th></tr>
  ${r.penalties.map(p => `<tr><td>${esc(p.item)}</td><td style="color:var(--red)">-${p.points}</td><td style="font-size:12.5px">${esc(p.note || '')}</td></tr>`).join('')}</table>` : ''}
  <div class="insight" style="margin-top:12px">🎯 <b>审题判断：${esc((r.shenti || {}).verdict || '—')}</b> —— ${esc((r.shenti || {}).reason || '')}</div>
  <h4 style="color:var(--peach-d);margin:12px 0 6px">👍 亮点（引原文）</h4>
  ${(r.strengths || []).map((s, i) => `<div class="report-line"><span>${['①', '②', '③'][i] || '·'} 「${esc(s.quote)}」—— ${esc(s.why)}</span></div>`).join('')}
  <h4 style="color:var(--peach-d);margin:12px 0 6px">⚠️ 问题（定位到段落 / 句子）</h4>
  ${(r.problems || []).map((p, i) => `<div class="report-line"><span>${i + 1}. <span class="tag red">${esc(p.type)}</span> ${esc(p.loc)}：${esc(p.desc)}</span></div>`).join('')}
  <h4 style="color:var(--peach-d);margin:12px 0 6px">🛠️ 可执行改进清单</h4>
  ${(r.improvements || []).map((m, i) => `<div class="report-line"><span>${['①', '②', '③', '④', '⑤'][i] || '·'} ${esc(m)}</span></div>`).join('')}
  ${(r.typos || []).length ? `<h4 style="color:var(--peach-d);margin:12px 0 6px">✏️ 错别字与病句清单</h4>
  <table class="tb"><tr><th>位置</th><th>原文</th><th>修改为</th><th>类型</th></tr>
  ${r.typos.map(t => `<tr><td>${esc(t.loc)}</td><td>${esc(t.original)}</td><td style="color:var(--green)">${esc(t.fixed)}</td><td>${esc(t.type)}</td></tr>`).join('')}</table>`
    : '<div style="font-size:12.5px;color:var(--ink-2);margin-top:8px">✅ 未发现明显错别字 / 病句</div>'}
  <div style="text-align:right;margin-top:10px" class="no-print"><button class="btn ghost sm" onclick="gradeEssay('${es.id}',this)">🔄 重新评分</button></div>`;
}
function diffHtml(p) {
  let html = esc(p.text);
  (p.changes || []).forEach(c => {
    const n = esc(c.new || '');
    if (n && html.includes(n)) html = html.replace(n, '<del>' + esc(c.old || '') + '</del><ins>' + n + '</ins>');
  });
  return html.replace(/\n/g, '<br>');
}
function polishBlock(es, mode) {
  const p = mode === 'up' ? es.polishUp : es.polishFine;
  const label = mode === 'up' ? '🚀 升格版（一类文水平）' : '✂️ 精修版（最小改动）';
  if (!p) return `<div class="card" style="background:var(--peach-xl);margin-bottom:12px"><b>${label}</b>
    <div style="font-size:12.5px;color:var(--ink-2);margin:6px 0 10px">${mode === 'up' ? '在原文基础上提升立意深度、结构张力与语言文采，保留真实素材与第一人称' : '保留原意、原素材与语言风格，只改语病、衔接、冗余与点题句'}</div>
    <button class="btn sm" onclick="polishEssay('${es.id}','${mode}',this)">✨ 生成${mode === 'up' ? '升格版' : '精修版'}</button></div>`;
  return `<div class="card" style="background:var(--peach-xl);margin-bottom:12px">
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>${label}</b>
      ${p.estScore !== null && p.estScore !== undefined ? `<span class="tag gold">预估 ${p.estScore} 分${es.score !== null && p.estScore > es.score ? '（+' + (p.estScore - es.score) + '）' : ''}</span>` : ''}
      <span class="tag grey">字数 ${es.wordCount || '—'} → ${p.wordCount || '—'}</span>
      <span style="flex:1"></span>
      <label style="font-size:12.5px"><input type="checkbox" onchange="const t=$('#pd-text-${mode}');t.style.display=this.checked?'none':'block'"> 只看改动</label>
      <button class="btn ghost sm no-print" onclick="polishEssay('${es.id}','${mode}',this)">🔄 重新生成</button>
    </div>
    <div class="q-content" id="pd-text-${mode}" style="margin-top:8px">${diffHtml(p)}</div>
    <div style="font-size:12.5px;color:var(--ink-2);margin-top:6px">💡 ${esc(p.note || '')}（<del>删除线</del>=原文，<ins>绿底</ins>=改后）</div>
    <table class="tb" style="margin-top:8px"><tr><th>原文</th><th>改后</th><th>为什么改</th><th>维度</th></tr>
    ${(p.changes || []).map(c => `<tr><td><del>${esc(c.old)}</del></td><td><ins>${esc(c.new)}</ins></td><td style="font-size:12.5px">${esc(c.reason)}</td><td>${esc(c.dim)}</td></tr>`).join('')}</table>
  </div>`;
}
function essayPolishTab(es) {
  return `<div style="font-size:12.5px;color:var(--ink-2);margin-bottom:8px">两版并列：精修版求稳、升格版冲高；改动处删除线 + 绿底对照，附改动理由与预估提分。硬约束：不虚构经历、不做成人化改写。</div>`
    + polishBlock(es, 'fine') + polishBlock(es, 'up')
    + revisionBlock(es);
}

// =====================================================
// 多轮改稿（2026-12-04 新增）：作者提修改意见 → 生成第 N 稿 → 可反复 → 定稿下载背诵
// =====================================================
function revisionBlock(es) {
  const revs = es.revisions || [];
  const list = revs.map(r => `
    <div class="report-line" style="align-items:flex-start;gap:10px">
      <span style="flex:1;min-width:0">
        <b style="color:var(--peach-d)">第 ${r.n} 稿</b>
        ${r.isFinal ? '<span class="tag green">✅ 已定稿</span>' : ''}
        ${r.estScore != null ? `<span class="tag gold">预估 ${r.estScore} 分</span>` : ''}
        <span class="tag grey">${r.wordCount || ''} 字</span>
        <span class="tag grey">${(r.at || '').slice(5, 16).replace('T', ' ')}</span>
        <div style="font-size:12px;color:var(--ink-2);margin-top:3px">你的要求：${esc(r.instruction || '')}</div>
        ${r.note ? `<div style="font-size:12px;color:var(--ink-2)">本轮改动：${esc(r.note)}</div>` : ''}
      </span>
      <span style="white-space:nowrap;display:flex;gap:6px" class="no-print">
        <button class="btn ghost sm" onclick="viewRevision('${es.id}','${r.rid}')">👁 看全文</button>
        <button class="btn ghost sm" onclick="downloadRevision('${es.id}','${r.rid}')">⬇️ 下载</button>
        ${r.isFinal ? '' : `<button class="btn ghost sm" onclick="finalizeRev('${es.id}','${r.rid}')">✅ 定稿</button>`}
      </span>
    </div>`).join('');

  return `
  <div class="card" style="border:2px solid var(--peach-d);margin-top:16px">
    <b style="font-size:14px">📝 第 3 步 · 提出你的修改要求</b>
    <span style="font-size:12px;color:var(--ink-2)">（按你的意见改，改到满意为止）</span>
    <div style="font-size:12.5px;color:var(--ink-2);margin:6px 0 8px">只改你说的地方，不动你的语言风格和真实素材。不满意就继续提，可反复迭代。</div>
    <textarea id="rev-ins" placeholder="例如：结尾太仓促，加一段我站在门口时的心理描写；第三段的比喻换成跟雨有关的；开头铺垫太长，压到两句话…" style="width:100%;min-height:76px;border:1px solid var(--line);border-radius:8px;padding:9px;resize:vertical"></textarea>
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:8px">
      <label style="font-size:12.5px">基于
        <select id="rev-base" style="padding:5px 8px;border:1px solid var(--line);border-radius:7px">
          <option value="">当前正文（原稿）</option>
          ${revs.map(r => `<option value="${r.n}">第 ${r.n} 稿</option>`).join('')}
        </select>
      </label>
      <button class="btn" id="rev-go" onclick="genRevision('${es.id}')">✨ 生成第 ${revs.length + 1} 稿</button>
      ${revs.length ? `<span style="font-size:12px;color:var(--ink-2)">已改 ${revs.length} 轮</span>` : ''}
    </div>
    ${revs.length ? `<div style="margin-top:12px;border-top:1px dashed var(--line);padding-top:8px">${list}</div>` : ''}
  </div>`;
}

window.genRevision = async (id) => {
  const ta = $('#rev-ins');
  const ins = (ta && ta.value || '').trim();
  if (!ins) return toast('请先写下你的修改要求', 'err');
  const es = S.essays.find(e => e.id === id); if (!es) return;
  const baseN = $('#rev-base') ? $('#rev-base').value : '';
  let baseText = es.text || '';
  if (baseN) {
    const r = (es.revisions || []).find(x => String(x.n) === String(baseN));
    if (r && r.text) baseText = r.text;
  }
  const btn = $('#rev-go'); if (btn) { btn.disabled = true; btn.textContent = '✍️ 正在按你的要求改…'; }
  try {
    const r = await api('/api/essay/revision', 'POST', { id, instruction: ins, baseText });
    if (r.noKey) { toast('未配置WorkBuddy AI Key，请家长在教练室配置', 'err'); throw new Error('nokey'); }
    if (!r.ok) throw new Error(r.error || '改稿失败');
    es.revisions = es.revisions || [];
    es.revisions.push(r.revision);
    toast('第 ' + r.revision.n + ' 稿已生成', 'ok');
    openEssay(id, 'polish');
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = '✨ 重新生成'; }
    if (e.message !== 'nokey') toast('改稿失败：' + e.message, 'err');
  }
};

window.viewRevision = (id, rid) => {
  const es = S.essays.find(e => e.id === id); if (!es) return;
  const r = (es.revisions || []).find(x => x.rid === rid); if (!r) return;
  const chg = (r.changes || []).map(c => `<tr><td><del>${esc(c.old)}</del></td><td><ins>${esc(c.new)}</ins></td><td style="font-size:12.5px">${esc(c.reason)}</td></tr>`).join('');
  openModal(`
    <button class="modal-close" onclick="closeModal()">×</button>
    <h2>第 ${r.n} 稿 ${r.isFinal ? '· ✅ 已定稿' : ''}</h2>
    <div class="q-meta" style="margin-bottom:8px">
      ${r.estScore != null ? `<span class="tag gold">预估 ${r.estScore} 分</span>` : ''}
      <span class="tag grey">${r.wordCount || ''} 字</span>
      <span class="tag blue">你的要求：${esc(r.instruction || '')}</span>
    </div>
    <div class="q-content" style="background:var(--peach-xl);border-radius:8px;padding:12px;line-height:1.95">${esc(r.text).replace(/\n/g, '<br>')}</div>
    ${chg ? `<h4 style="color:var(--peach-d);margin:12px 0 6px">改动对照</h4><table class="tb"><tr><th>原文</th><th>改后</th><th>对应你的要求</th></tr>${chg}</table>` : ''}
    ${(r.todo || []).length ? `<div class="insight" style="margin-top:10px">💡 <b>还想再改？可以动这里：</b><br>${r.todo.map((t, i) => (i + 1) + '. ' + esc(t)).join('<br>')}</div>` : ''}
    <div class="modal-foot">
      <button class="btn ghost" onclick="downloadRevision('${id}','${rid}')">⬇️ 下载这一稿</button>
      ${r.isFinal ? '' : `<button class="btn" onclick="finalizeRev('${id}','${rid}')">✅ 定为最终稿</button>`}
    </div>`);
};

window.finalizeRev = async (id, rid) => {
  try {
    await api('/api/essay/finalize', 'POST', { id, rid });
    const es = S.essays.find(e => e.id === id);
    if (es) { (es.revisions || []).forEach(r => { r.isFinal = (r.rid === rid); }); es.finalRid = rid; }
    toast('已定为最终稿，可下载打印背诵', 'ok');
    openEssay(id, 'polish');
  } catch (e) { toast('定稿失败：' + e.message, 'err'); }
};

window.downloadRevision = (id, rid) => {
  const es = S.essays.find(e => e.id === id); if (!es) return;
  const r = (es.revisions || []).find(x => x.rid === rid); if (!r) return;
  const head = (es.title || '无题作文') + '（第 ' + r.n + ' 稿' + (r.isFinal ? '·定稿' : '') + '）\n' + '='.repeat(28) + '\n\n';
  const blob = new Blob(['\ufeff' + head + r.text], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (es.title || '作文') + '_第' + r.n + '稿.txt';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast('已下载，可打印后背诵', 'ok');
};

// =====================================================
// 写作前引导（2026-12-04 新增）
// =====================================================
window.openEssayPlan = async (pid) => {
  let plan = null;
  if (pid) plan = (S.essayPlans || []).find(p => p.id === pid);
  if (plan && plan.guide) return renderPlanStep2(plan);
  openModal(`
    <button class="modal-close" onclick="closeModal()">×</button>
    <h2>🪶 写作前引导 · 第 1 步</h2>
    <div style="font-size:12.5px;color:var(--ink-2);margin-bottom:10px">把老师给的题目和要求填进来（可只填题目）。AI 只帮你理思路，<b>不会替你写作文</b>。</div>
    <div class="form-row"><label>作文题目</label>
      <input id="plan-title" placeholder="如：那一刻，我长大了" value="${esc(plan ? plan.title : '')}" style="width:100%;padding:9px;border:1px solid var(--line);border-radius:8px"></div>
    <div class="form-row" style="margin-top:8px"><label>作文要求（可粘贴老师原话，或拍照后誊写）</label>
      <textarea id="plan-req" placeholder="如：以『那一刻，我长大了』为题，写一篇不少于600字的记叙文，要求有细节描写和心理活动…" style="width:100%;min-height:110px;border:1px solid var(--line);border-radius:8px;padding:9px">${esc(plan ? plan.requirement : '')}</textarea></div>
    <div style="display:flex;gap:8px;align-items:center;margin-top:8px">
      <label style="font-size:12.5px">评分标准
        <select id="plan-std" style="padding:5px 8px;border:1px solid var(--line);border-radius:7px">
          <option value="sz" ${S.essayStd === 'sz' ? 'selected' : ''}>中考·深圳卷（45+3）</option>
          <option value="ty" ${S.essayStd === 'ty' ? 'selected' : ''}>中考·通用（50）</option>
          <option value="gk" ${S.essayStd === 'gk' ? 'selected' : ''}>高考（60）</option>
        </select>
      </label>
      <span style="flex:1"></span>
      <button class="btn" id="plan-go" onclick="genEssayPlan()">🧭 给我思路</button>
    </div>`);
};

window.genEssayPlan = async () => {
  const title = ($('#plan-title') || {}).value || '';
  const req = ($('#plan-req') || {}).value || '';
  const std = ($('#plan-std') || {}).value || 'sz';
  if (!title.trim() && !req.trim()) return toast('请至少填写题目或作文要求', 'err');
  const btn = $('#plan-go'); if (btn) { btn.disabled = true; btn.textContent = '🤔 正在想…（约 20-40 秒）'; }
  try {
    const r = await api('/api/essay/plan', 'POST', { title: title.trim(), requirement: req.trim(), std });
    if (r.noKey) { toast('未配置WorkBuddy AI Key，请家长在教练室配置', 'err'); throw new Error('nokey'); }
    if (!r.ok) throw new Error(r.error || '生成失败');
    S.essayPlans = S.essayPlans || [];
    S.essayPlans.unshift(r.plan);
    renderPlanStep2(r.plan);
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = '🧭 给我思路'; }
    if (e.message !== 'nokey') toast('生成失败：' + e.message, 'err');
  }
};

function renderPlanStep2(plan) {
  const g = plan.guide || {};
  const sec = (icon, title, body) => body ? `<div style="margin-bottom:12px"><div style="font-weight:700;color:var(--peach-d);font-size:13px;margin-bottom:5px">${icon} ${title}</div>${body}</div>` : '';
  const qs = (g.questions || []).map((q, i) => `<div style="font-size:13px;line-height:1.9;padding-left:2px">${i + 1}. ${esc(q)}</div>`).join('');
  const ang = (g.angles || []).map(a => `<div style="font-size:12.8px;line-height:1.8;padding:4px 0"><b>${esc(a.name || '')}</b>　${esc(a.desc || '')}${a.fit ? `<span style="color:var(--ink-2)">（${esc(a.fit)}）</span>` : ''}</div>`).join('');
  const mat = (g.materials || []).map(m => `<div style="font-size:12.8px;line-height:1.8;padding:4px 0">· <b>${esc(m.scene || '')}</b>${m.from ? `　<span style="color:var(--ink-2)">来源：${esc(m.from)}</span>` : ''}${m.use ? `　<span style="color:var(--ink-2)">用在哪：${esc(m.use)}</span>` : ''}</div>`).join('');
  const out = (g.outline || []).map(o => `<div style="font-size:12.8px;line-height:1.8;padding:3px 0">· <b>${esc(o.part || '')}</b>${o.idea ? `：${esc(o.idea)}` : ''}${o.words ? `　<span style="color:var(--ink-2)">约 ${esc(String(o.words))} 字</span>` : ''}</div>`).join('');
  const traps = (g.traps || []).map((t, i) => `<div style="font-size:12.5px;line-height:1.8;color:#A33">⚠ ${esc(t)}</div>`).join('');
  const opens = (g.openings || []).map(o => `<div style="font-size:12.8px;line-height:1.8;padding-left:2px">· ${esc(o)}</div>`).join('');

  openModal(`
    <button class="modal-close" onclick="closeModal()">×</button>
    <h2>🪶 ${esc(plan.title || '写作引导')}</h2>
    <div class="q-meta" style="margin-bottom:10px">
      <span class="tag blue">第 2 步 · 思路已就绪</span>
      <span class="tag grey">${esc((plan.requirement || '').slice(0, 40))}${(plan.requirement || '').length > 40 ? '…' : ''}</span>
    </div>
    <div style="max-height:46vh;overflow:auto;padding-right:6px">
      ${sec('❓', '先想清楚这几问', qs)}
      ${sec('🎯', '可以写的三个立意', ang)}
      ${sec('🧺', '素材去哪找（不编造，从你的真实经历里挑）', mat)}
      ${sec('🏗️', '结构这样搭', out)}
      ${sec('💡', '可以化用的开头', opens)}
      ${sec('⚠️', '最容易写偏的地方', traps)}
    </div>
    <div style="border-top:1px dashed var(--line);margin-top:12px;padding-top:10px">
      <div style="font-weight:700;color:var(--peach-d);font-size:13px;margin-bottom:6px">✍️ 第 3 步 · 现在写（也可线下写，写完再来送评审）</div>
      <textarea id="plan-draft" placeholder="在这里写正文（会自动保存草稿）…" style="width:100%;min-height:160px;border:1px solid var(--line);border-radius:8px;padding:9px;resize:vertical">${esc(plan.draftText || '')}</textarea>
      <div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap">
        <span style="font-size:12px;color:var(--ink-2)">字数 <b id="plan-wc">${essayWordCount(plan.draftText || '')}</b>（不含标点）</span>
        <span style="flex:1"></span>
        <button class="btn ghost sm" onclick="planSaveDraft('${plan.id}')">💾 保存草稿</button>
        <button class="btn" onclick="planToEssay('${plan.id}')">🌸 完成，送评审</button>
      </div>
    </div>`, plan.id);
  const ta = $('#plan-draft');
  if (ta) ta.oninput = () => { const w = $('#plan-wc'); if (w) w.textContent = essayWordCount(ta.value); };
}

window.planSaveDraft = async (pid) => {
  const ta = $('#plan-draft'); if (!ta) return;
  try {
    await api('/api/essay/plans?id=' + encodeURIComponent(pid), 'PUT', { draftText: ta.value, status: 'writing' });
    const p = (S.essayPlans || []).find(x => x.id === pid);
    if (p) { p.draftText = ta.value; p.status = 'writing'; }
    toast('草稿已保存', 'ok');
  } catch (e) { toast('保存失败：' + e.message + '（可直接点「完成，送评审」）', 'err'); }
};

window.planToEssay = async (pid) => {
  const ta = $('#plan-draft'); if (!ta) return;
  const text = ta.value.trim();
  if (text.length < 50) return toast('正文还不够 50 字，再写一点吧', 'err');
  const plan = (S.essayPlans || []).find(x => x.id === pid) || {};
  try {
    const r = await api('/api/essays', 'POST', {
      title: plan.title || '无题作文', text, std: plan.std || S.essayStd,
      userId: S.user.role === 'admin' ? S.essayKid : undefined
    });
    await api('/api/essay/plans?id=' + encodeURIComponent(pid), 'PUT', { status: 'done', draftText: text }).catch(() => {});
    closeModal();
    toast('已送评审，正在打开…', 'ok');
    await viewEssay();
    openEssay(r.id);
  } catch (e) { toast('提交失败：' + e.message, 'err'); }
};
function essayModelTab(es) {
  const m = es.modelEssay;
  if (!m) return `<div class="empty"><span class="ei">📝</span>还没有范文。AI 将按原作题材与风格写一篇「够得着、背得下」的一类文<br><br>
    <button class="btn" onclick="modelEssayGen('${es.id}',this)">🤖 生成同风格范文</button></div>`;
  let body = esc(m.text);
  (m.memorable || []).forEach(x => { const xe = esc(x.slice(0, 60)); if (xe && body.includes(xe)) body = body.replace(xe, '<mark>' + xe + '</mark>'); });
  return `
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px">
      <b style="font-size:15px">📝 范文《${esc(m.title || '无题')}》</b><span class="tag gold">一类文水平 · 同风格</span>
      <span style="flex:1"></span>
      <button class="btn ghost sm no-print" onclick="speakEssay('${es.id}',this)">🔊 朗读范文</button>
      <button class="btn ghost sm no-print" onclick="modelEssayGen('${es.id}',this)">🔄 重新生成</button>
    </div>
    <div class="card" style="background:var(--peach-xl)"><div class="q-content">${body.replace(/\n/g, '<br>')}</div>
      <div style="font-size:12px;color:var(--ink-2);margin-top:6px">🟡 高亮段落 = 最值得背诵的段落（共 ${(m.memorable || []).length} 段）</div></div>
    <h4 style="color:var(--peach-d);margin:12px 0 6px">🧱 结构提纲</h4>
    ${(m.outline || []).map(o => `<div class="report-line"><span>${esc(o)}</span></div>`).join('')}
    <h4 style="color:var(--peach-d);margin:12px 0 6px">✨ 好词好句摘录</h4>
    <div style="display:flex;flex-wrap:wrap;gap:6px">${(m.phrases || []).map(p => `<span class="tag">${esc(p)}</span>`).join('')}</div>
    <h4 style="color:var(--peach-d);margin:12px 0 6px">🌱 仿写建议</h4>
    ${(m.imitate || []).map((s, i) => `<div class="report-line"><span>${['①', '②', '③'][i] || '·'} ${esc(s)}</span></div>`).join('')}
    <div class="insight" style="margin-top:12px">📅 <b>3 天背诵计划：</b>${esc(m.plan || '')}</div>`;
}
// --- 作文 AI 调用（silent 模式供一键全流程串行调用） ---
async function _essayApi(path, body) {
  const r = await api(path, 'POST', body);
  if (r.noKey) throw new Error('未配置WorkBuddy AI Key，请家长在教练室配置');
  if (!r.ok) throw new Error(r.error || '生成失败，请重试');
  return r;
}
window.gradeEssay = async (id, btn, silent) => {
  if (btn) { btn.disabled = true; btn.textContent = '🤖 评分中（约 20 秒）…'; }
  try {
    const r = await _essayApi('/api/essay/grade', { id });
    const es = S.essays.find(e => e.id === id); if (es) { es.score = r.score; es.review = r.review; }
    if (!silent) { openEssay(id, 'grade'); toast('评分完成：' + r.score + ' 分', 'ok'); }
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = '🔄 重新评分'; }
    if (silent) throw e; else toast(e.message + '（可点重试）', 'err');
  }
};
window.polishEssay = async (id, mode, btn, silent) => {
  if (btn) { btn.disabled = true; btn.textContent = mode === 'up' ? '🤖 升格版生成中…' : '🤖 精修版生成中…'; }
  try {
    const r = await _essayApi('/api/essay/polish', { id, mode });
    const es = S.essays.find(e => e.id === id);
    if (es) { if (r.mode === 'up') es.polishUp = r.polish; else es.polishFine = r.polish; }
    if (!silent) { openEssay(id, 'polish'); toast('润色稿已生成', 'ok'); }
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = '🔄 重新生成'; }
    if (silent) throw e; else toast(e.message + '（可点重试）', 'err');
  }
};
window.modelEssayGen = async (id, btn, silent) => {
  if (btn) { btn.disabled = true; btn.textContent = '🤖 范文生成中…'; }
  try {
    const r = await _essayApi('/api/essay/model', { id });
    const es = S.essays.find(e => e.id === id); if (es) es.modelEssay = r.modelEssay;
    if (!silent) { openEssay(id, 'model'); toast('范文已生成，建议按 3 天计划背诵', 'ok'); }
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = '🔄 重新生成'; }
    if (silent) throw e; else toast(e.message + '（可点重试）', 'err');
  }
};
window.runEssayAll = async id => {
  const btn = $('#es-run-btn');
  if (btn) btn.disabled = true;
  const steps = [
    ['📊 评分中…（1/4）', () => gradeEssay(id, null, true)],
    ['✨ 精修版…（2/4）', () => polishEssay(id, 'fine', null, true)],
    ['🚀 升格版…（3/4）', () => polishEssay(id, 'up', null, true)],
    ['📝 范文…（4/4）', () => modelEssayGen(id, null, true)]
  ];
  const fails = [];
  for (const [label, fn] of steps) {
    if (btn) btn.textContent = '🤖 ' + label;
    try { await fn(); } catch (e) { fails.push(label.replace(/….*$/, '') + '：' + e.message); }
  }
  if (btn) { btn.disabled = false; btn.textContent = '🚀 一键评审（评分+润色+范文）'; }
  openEssay(id, S.essayTab || 'grade');
  if (fails.length) toast('部分步骤失败：' + fails.join('；') + '，可到对应 Tab 点重试', 'err');
  else toast('评审完成！评分 / 润色 / 范文三个 Tab 已全部生成', 'ok');
};
window.editEssayText = id => {
  const es = S.essays.find(e => e.id === id); if (!es) return;
  openModal(`<button class="modal-close" onclick="closeModal()">×</button>
    <h2>✏️ 编辑作文正文</h2>
    <input id="ee-title" data-draft="ee-title" value="${esc(es.title || '')}" placeholder="作文题目" style="width:100%;padding:8px 10px;border:1px solid var(--line);border-radius:8px;margin-bottom:8px">
    <textarea id="ee-text" data-draft="ee-text" style="width:100%;min-height:260px;border:1px solid var(--line);border-radius:8px;padding:10px">${esc(es.text)}</textarea>
    <div style="font-size:12px;color:var(--ink-2);margin-top:6px">修改正文后，已生成的评分/润色不会自动更新，请按需重新生成。</div>
    <div style="text-align:right;margin-top:10px"><button class="btn" onclick="saveEssayText('${es.id}')">保存</button></div>`, es.id);
};
window.saveEssayText = async id => {
  const title = $('#ee-title').value.trim(), text = $('#ee-text').value.trim();
  if (essayWordCount(text) < 50) return toast('正文太短', 'err');
  const r = await api('/api/essays?id=' + id, 'PUT', { title, text });
  const es = S.essays.find(e => e.id === id); if (es) { es.title = title; es.text = text; es.wordCount = r.wordCount; }
  clearDrafts(id);
  openEssay(id, S.essayTab || 'grade');
  toast('已保存', 'ok');
};
window.saveCoachNote = async id => {
  const note = $('#coach-note').value.trim();
  await api('/api/essays?id=' + id, 'PUT', { coachNote: note });
  const es = S.essays.find(e => e.id === id); if (es) es.coachNote = note;
  toast('教练批注已保存，孩子端可见', 'ok');
};
window.delEssay = async id => {
  if (!confirm('确定删除这篇作文及其评审报告？')) return;
  await api('/api/essays?id=' + id, 'DELETE');
  closeConfirmed(); viewEssay(); toast('已删除');
};
window.speakEssay = (id, btn) => {
  const es = S.essays.find(e => e.id === id);
  if (es && es.modelEssay) speakText('范文，' + (es.modelEssay.title || '') + '。' + es.modelEssay.text, btn);
};
// --- 打印 / 导出 PDF（浏览器打印对话框可另存为 PDF） ---
window.printEssay = id => {
  const es = S.essays.find(e => e.id === id); if (!es) return;
  const std = essayStd(es);
  const graded = es.score !== null && es.score !== undefined;
  const r = es.review || {};
  const dimMax = {}; std.dims.forEach(d => dimMax[d[0]] = d[1]);
  const sec = (t, inner) => inner ? `<h3 style="margin:16px 0 6px;color:#c95f7d">${t}</h3>${inner}` : '';
  printHtml('🌸 作文评审报告 · ' + (es.title || '无题作文'), `
    <div class="p-sub">${esc(userName(es.userId))} ｜ ${std.name}（${std.full}分制）｜ ${(es.createdAt || '').slice(0, 10)} ｜ ${es.wordCount || essayWordCount(es.text)} 字 ｜ 桃花岛 · 逍遥错题铺</div>
    ${graded ? `<div class="report-line"><span>📊 百分制总分</span><b style="font-size:17px;color:#c95f7d">${es.score} 分 ｜ ${essayBand(es.std, es.score)} ｜ 本地折算 ${essayLocal(es)}</b></div>
    <div class="report-line"><span>💬 总评</span><span style="text-align:right;max-width:70%">${esc(r.summary || '')}</span></div>` : ''}
    ${sec('分项评分表', (r.dims || []).length ? `<table class="tb"><tr><th>维度</th><th>得分</th><th>满分</th><th>扣分原因</th></tr>${r.dims.map(d => `<tr><td>${esc(d.name)}</td><td>${d.score}</td><td>${dimMax[d.name] || '—'}</td><td>${esc(d.reason || '')}</td></tr>`).join('')}</table>` : '')}
    ${sec('扣分明细', (r.penalties || []).length ? `<table class="tb"><tr><th>扣分项</th><th>扣分</th><th>依据</th></tr>${r.penalties.map(p => `<tr><td>${esc(p.item)}</td><td>-${p.points}</td><td>${esc(p.note || '')}</td></tr>`).join('')}</table>` : '')}
    ${r.shenti ? `<div class="insight">🎯 <b>审题判断：${esc(r.shenti.verdict || '')}</b> —— ${esc(r.shenti.reason || '')}</div>` : ''}
    ${sec('👍 亮点', (r.strengths || []).map((s, i) => `<div class="report-line"><span>${['①', '②', '③'][i] || '·'} 「${esc(s.quote)}」—— ${esc(s.why)}</span></div>`).join(''))}
    ${sec('⚠️ 问题', (r.problems || []).map((p, i) => `<div class="report-line"><span>${i + 1}. [${esc(p.type)}] ${esc(p.loc)}：${esc(p.desc)}</span></div>`).join(''))}
    ${sec('🛠️ 可执行改进清单', (r.improvements || []).map((m, i) => `<div class="report-line"><span>${['①', '②', '③', '④', '⑤'][i] || '·'} ${esc(m)}</span></div>`).join(''))}
    ${sec('✏️ 错别字与病句', (r.typos || []).length ? `<table class="tb"><tr><th>位置</th><th>原文</th><th>修改为</th><th>类型</th></tr>${r.typos.map(t => `<tr><td>${esc(t.loc)}</td><td>${esc(t.original)}</td><td>${esc(t.fixed)}</td><td>${esc(t.type)}</td></tr>`).join('')}</table>` : '')}
    ${es.polishFine ? sec('✂️ 精修版（预估 ' + (es.polishFine.estScore || '—') + ' 分）', `<div class="pq">${diffHtml(es.polishFine)}</div><div class="insight">💡 ${esc(es.polishFine.note || '')}</div>`) : ''}
    ${es.polishUp ? sec('🚀 升格版（预估 ' + (es.polishUp.estScore || '—') + ' 分）', `<div class="pq">${diffHtml(es.polishUp)}</div><div class="insight">💡 ${esc(es.polishUp.note || '')}</div>`) : ''}
    ${es.modelEssay ? sec('📝 背诵范文《' + esc(es.modelEssay.title || '') + '》', `<div class="pq">${esc(es.modelEssay.text).replace(/\n/g, '<br>')}</div>
      <h4 style="margin:10px 0 4px">🧱 结构提纲</h4>${(es.modelEssay.outline || []).map(o => `<div class="report-line"><span>${esc(o)}</span></div>`).join('')}
      <h4 style="margin:10px 0 4px">✨ 好词好句</h4><div>${(es.modelEssay.phrases || []).map(p => `<span class="tag">${esc(p)}</span>`).join(' ')}</div>
      <h4 style="margin:10px 0 4px">🌱 仿写建议</h4>${(es.modelEssay.imitate || []).map(s => `<div class="report-line"><span>${esc(s)}</span></div>`).join('')}
      <div class="insight">📅 <b>3 天背诵计划：</b>${esc(es.modelEssay.plan || '')}</div>`) : ''}
    ${es.coachNote ? `<div class="insight">🧭 <b>教练批注：</b>${esc(es.coachNote)}</div>` : ''}`);
};

// =====================================================
// 错题铺（列表）
// =====================================================
async function viewBank() {
  await ensureUsers();
  await loadBankData(); // 每次进入强制从服务端刷新，避免旧快照导致“刚录的题看不到”
  const f = S.filter;
  const isAdmin = S.user.role === 'admin';
  const kids = students();
  $('#main').innerHTML = `
    <div class="page-title">错题铺</div>
    <div class="page-sub">共 ${S.data.questions.length} 道 ｜ 已消灭 ${S.data.questions.filter(q => q.status === 'mastered').length} 道 ｜ 点击题目查看错因归因与举一反三练习</div>
    <div class="filter-bar no-print">
      ${isAdmin ? `<select title="选择要查看的学生错题簿" onchange="S.bankKid=this.value;localStorage.setItem('tp_bank_kid',this.value);viewBank()">
        <option value="all" ${S.bankKid === 'all' ? 'selected' : ''}>👨‍👧‍👦 全部学生</option>
        ${kids.map(k => `<option value="${k.id}" ${S.bankKid === k.id ? 'selected' : ''}>${esc(nick(k.name))} 的错题簿</option>`).join('')}
      </select>` : ''}
      <select onchange="S.filter.subject=this.value;viewBank()"><option value="">全部学科</option>${SUBJECTS.map(s => `<option ${f.subject === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <select onchange="S.filter.status=this.value;viewBank()">
        <option value="">全部状态</option><option value="active" ${f.status === 'active' ? 'selected' : ''}>在修</option>
        <option value="mastered" ${f.status === 'mastered' ? 'selected' : ''}>已消灭</option>
        <option value="stubborn" ${f.status === 'stubborn' ? 'selected' : ''}>顽固(错≥3)</option>
        <option value="figure" ${f.status === 'figure' ? 'selected' : ''}>含图题</option>
      </select>
      <select title="按上传日期筛选" onchange="S.filter.dateRange=this.value;if(this.value!=='custom'){S.filter.dateFrom='';S.filter.dateTo='';}viewBank()">
        <option value="" ${f.dateRange === '' ? 'selected' : ''}>📅 全部日期</option>
        <option value="today" ${f.dateRange === 'today' ? 'selected' : ''}>今天</option>
        <option value="7" ${f.dateRange === '7' ? 'selected' : ''}>近 7 天</option>
        <option value="30" ${f.dateRange === '30' ? 'selected' : ''}>近 30 天</option>
        <option value="month" ${f.dateRange === 'month' ? 'selected' : ''}>本月</option>
        <option value="custom" ${f.dateRange === 'custom' ? 'selected' : ''}>自定义</option>
      </select>
      ${f.dateRange === 'custom' ? `<input type="date" value="${f.dateFrom}" onchange="S.filter.dateFrom=this.value;viewBank()"><input type="date" value="${f.dateTo}" onchange="S.filter.dateTo=this.value;viewBank()">` : ''}
      <input placeholder="🔍 搜索题目/知识点" value="${esc(f.kw)}" oninput="S.filter.kw=this.value;renderBankList()">
      <button class="btn ghost sm" onclick="printBank()">🖨️ 打印出题本</button>
      <button class="btn ghost sm" onclick="printBankWord()">📝 下载Word</button>
      <button class="btn ghost sm" onclick="toggleBankManage()">☑️ 管理</button>
      <button class="btn ghost sm" onclick="viewTrash()">🗑️ 回收站</button>
    </div>
    <div id="bank-list"></div>
    <div id="bank-manage-bar"></div>`;
  renderBankList();
}
window.toggleBankManage = () => { S.bankManage = !S.bankManage; S.bankSel = new Set(); renderBankList(); };
// 只重渲染列表区（搜索输入时避免输入框被重建丢失焦点）
function renderBankList() {
  const f = S.filter;
  let qs = S.data.questions.slice().sort((a, b) => b.createdAt > a.createdAt ? 1 : -1);
  if (f.subject) qs = qs.filter(q => q.subject === f.subject);
  if (f.status === 'active') qs = qs.filter(q => q.status === 'active');
  if (f.status === 'mastered') qs = qs.filter(q => q.status === 'mastered');
  if (f.status === 'stubborn') qs = qs.filter(q => q.wrongCount >= 3 && q.status === 'active');
  if (f.status === 'figure') qs = qs.filter(q => q.hasFigure);
  // 按上传日期筛选
  if (f.dateRange) {
    const dd = q => String(q.createdAt || '').slice(0, 10);
    const now = new Date(today() + 'T00:00:00').getTime(), DAY = 86400000;
    const gap = q => Math.round((now - new Date(dd(q) + 'T00:00:00').getTime()) / DAY);
    if (f.dateRange === 'today') qs = qs.filter(q => dd(q) === today());
    else if (f.dateRange === '7') qs = qs.filter(q => { const g = gap(q); return g >= 0 && g <= 6; });
    else if (f.dateRange === '30') qs = qs.filter(q => { const g = gap(q); return g >= 0 && g <= 29; });
    else if (f.dateRange === 'month') qs = qs.filter(q => dd(q).slice(0, 7) === today().slice(0, 7));
    else if (f.dateRange === 'custom') qs = qs.filter(q => { const d = dd(q); return (!f.dateFrom || d >= f.dateFrom) && (!f.dateTo || d <= f.dateTo); });
  }
  if (f.kw) qs = qs.filter(q => (q.content + q.knowledgePoint).includes(f.kw));
  S._bankView = qs; // 当前筛选结果（管理模式「全选」只作用于可见范围，避免误删另一孩子/他科的题）
  if (!qs.length) {
    $('#bank-list').innerHTML = `<div class="empty"><span class="ei">🍃</span>没有符合条件的错题
      <div style="margin-top:10px"><button class="btn sm" onclick="go('add')">📸 去录入错题</button></div></div>`;
  } else if (S.bankManage) {
    // 管理模式：卡片加勾选框，点击卡片不再打开详情
    $('#bank-list').innerHTML = qs.map(q => {
      const canDel = S.user.role === 'admin' || q.userId === S.user.id;
      return `<label class="q-card man" style="display:flex;gap:10px;align-items:flex-start;cursor:pointer">
        <input type="checkbox" class="bk-sel" value="${q.id}" ${S.bankSel.has(q.id) ? 'checked' : ''} ${canDel ? '' : 'disabled'} onchange="bankSelToggle('${q.id}',this.checked)" style="margin-top:14px;width:17px;height:17px;flex:none">
        <div style="flex:1;min-width:0;pointer-events:none">${qCardHtml(q)}</div></label>`;
    }).join('');
  } else {
    $('#bank-list').innerHTML = qs.map(q => qCardHtml(q)).join('');
  }
  renderManageBar();
}
window.bankSelToggle = (id, on) => { if (on) S.bankSel.add(id); else S.bankSel.delete(id); renderManageBar(); };
function renderManageBar() {
  const bar = $('#bank-manage-bar'); if (!bar) return;
  if (!S.bankManage) { bar.innerHTML = ''; return; }
  const view = S._bankView || [];
  const selInView = view.filter(q => S.bankSel.has(q.id));
  bar.innerHTML = `<div class="manage-bar no-print">
    <span>已选 <b>${selInView.length}</b> 道</span>
    <button class="btn ghost sm" onclick="bankSelAll(true)">全选（当前列表 ${view.length} 道）</button>
    <button class="btn ghost sm" onclick="bankSelAll(false)">清空选择</button>
    <button class="btn sm" style="background:linear-gradient(135deg,#e0708a,#c2305a)" onclick="confirmBatchDel()">🗑️ 删除所选</button>
    <button class="btn grey sm" onclick="toggleBankManage()">退出管理</button>
  </div>`;
}
window.bankSelAll = on => {
  (S._bankView || []).forEach(q => { if (S.user.role === 'admin' || q.userId === S.user.id) { if (on) S.bankSel.add(q.id); else S.bankSel.delete(q.id); } });
  renderBankList();
};

// =====================================================
// 题目详情：L1-L5 分层讲解 + 费曼 + 举一反三 + 复习
// =====================================================
function findQ(id) { return S.data.questions.find(q => q.id === id); }
function openQuestion(id) {
  const q = findQ(id); if (!q) return;
  const isSci = SCIENCE.includes(q.subject);
  openModal(`
    <button class="modal-close" onclick="closeModal()">×</button>
    <h2>${SUB_ICON[q.subject] || ''} ${esc(q.subject)} · ${esc(q.knowledgePoint)}</h2>
    <div class="q-meta" style="margin-bottom:10px">
      <span class="tag blue">${esc(q.qtype)}</span><span class="tag grey">难度 ${'⭐'.repeat(q.difficulty)}</span>
      ${q.isFalse ? '<span class="tag green">假错(可避免)</span>' : '<span class="tag red">真错(能力缺口)</span>'}
      ${q.errorCause ? `<span class="tag red">错因:${esc(q.errorCause)}</span>` : ''}
      <span class="tag ${q.status === 'mastered' ? 'green' : 'gold'}">${q.status === 'mastered' ? '✅ 已消灭' : '在修 · 掌握度 ' + q.mastery + '%'}</span>
      <span class="tag grey">已错 ${q.wrongCount} 次</span>
    </div>
    <div class="card" style="background:var(--peach-xl);margin-bottom:10px">
      <div class="q-content">${richText(q.content) || '<i style="color:var(--ink-2)">（无文字，见下图/图形描述）</i>'}</div>
      ${q.createdAt ? `<div style="margin-top:4px;font-size:12px;color:var(--ink-2)">📅 上传日期：${fmtDate(q.createdAt)}</div>` : ''}
      ${!q.content.trim() && (q.images || []).length ? `<div style="margin-top:8px"><button class="btn sm" onclick="reOcr('${q.id}',this)">🤖 AI 识别图片补全文字</button></div>` : ''}
      ${q.figureImg ? `<div style="margin-top:10px;text-align:center"><img src="${q.figureImg}" class="zoomable" title="点击放大 / 旋转 / 翻转" style="max-width:100%;max-height:420px;border-radius:8px;border:1px solid var(--line);cursor:zoom-in" onclick="openLightbox([findQ('${q.id}').figureImg],0)"></div>` : ''}
      ${q.hasFigure && q.figureDesc ? `<div style="font-size:13px;color:var(--ink-2);border-top:1px dashed var(--line);padding-top:8px;margin-top:6px">🖼️ <b>图形描述：</b>${richText(q.figureDesc)}</div>` : ''}
      ${(q.images || []).map((im, i) => `<img src="${im}" class="zoomable" title="点击放大核验" style="max-width:100%;border-radius:8px;border:1px solid var(--line);margin-top:8px" onclick="openLightbox(findQ('${q.id}').images,${i})">`).join('')}
    </div>
    ${!q.errorCause ? `<div class="think-timer">🧭 <b>先做错因归因</b>（引导选择）：这道题为什么错？
      <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${ERROR_CAUSES.map(c =>
        `<button class="btn ghost sm" onclick="setCause('${q.id}','${c.v}')">${c.v}${c.falseErr ? '(假错)' : ''}</button>`).join('')}</div></div>` : ''}
    <h3 style="margin:14px 0 6px;color:var(--peach-d)">🔁 举一反三（同考点仿真题 · 附详尽答案供自查）</h3>
    <div id="variants">${variantsHtml(q)}</div>
    <div class="no-print" style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap;border-top:1px solid var(--line);padding-top:14px">
      <button class="btn green" onclick="reviewQ('${q.id}','right')">✅ 这次做对了</button>
      <button class="btn" style="background:linear-gradient(135deg,#e0708a,#c2305a)" onclick="reviewQ('${q.id}','wrong')">❌ 还是错了</button>
      <button class="btn ghost" onclick="editQuestion('${q.id}')">✏️ 编辑</button>
      <button class="btn grey" onclick="delQuestion('${q.id}')">🗑️ 删除</button>
    </div>
    <div class="modal-foot"><button class="btn grey" onclick="closeModal()">✕ 关闭</button></div>`, q.id);
}
// --- 学科化 L1-L5 分层讲解（9 科各自定制 L1 提示 / L2 追问 / L3 步骤 / L4 多解工具箱） ---
const SUBJ_LAYER = {
  '数学': {
    l1: kp => `这道题考查【${kp}】。先别动笔——回忆相关的<b>定义、定理、公式</b>；题目条件里哪个是「题眼」（关键词、隐含等量关系、特殊图形）？`,
    l2: c => `追问自己三个问题：<br>① 已知条件能推出哪些中间结论？<br>② 所求与已知之间缺哪一环（需要设元？作辅助线？分类讨论？）<br>③ 上次错在「${c}」，这次要在哪一步特别检查？`,
    l3: kp => `关键步骤（对照补全）：<br>第一步：把文字条件<b>翻译成数学语言</b>（设未知数 / 画图标数 / 列关系式）<br>第二步：调用【${kp}】的核心定理或公式逐步求解<br>第三步：<b>检验</b>——解是否在取值范围内？代回原式成立吗？实际意义合理吗？`,
    multi: `① <b>通法（保底）</b>：定义、公式直接求解，步骤写完整<br>② <b>巧法（抢时间）</b>：特殊值代入、数形结合、整体思想、排除法——选填题优先想这条<br>③ <b>验证法</b>：结果代回条件，或换一条思路再算一遍，两条路答案一致才算真掌握`
  },
  '物理': {
    l1: kp => `这道题考查【${kp}】。先在脑子里<b>还原物理情景</b>：研究对象是谁？经历了什么过程（匀速/加速/浮沉/串并联）？`,
    l2: c => `追问自己三个问题：<br>① 该用哪个<b>物理规律或公式</b>？它的适用条件满足吗？<br>② 已知量、待求量各是什么？单位统一成国际单位了吗？<br>③ 上次错在「${c}」，这次在哪一步设防？`,
    l3: kp => `关键步骤（对照补全）：<br>第一步：<b>画情景图 / 受力图 / 电路图</b>，标注全部已知量（带单位）<br>第二步：选【${kp}】对应公式，先变形再代数据<br>第三步：检验——<b>单位</b>对不对？数量级合理吗？方向、正负号对不对？`,
    multi: `① <b>公式法</b>：基本公式逐步推导，过程分拿满<br>② <b>守恒法 / 比例法</b>：能量守恒、电荷守恒、串并联比例——常能一步出答案<br>③ <b>图像法 / 估算法</b>：用图象斜率面积或数量级估算，交叉验证结果`
  },
  '化学': {
    l1: kp => `这道题考查【${kp}】。先想清楚<b>反应或过程的本质</b>：什么物质参加？生成什么？条件是什么？`,
    l2: c => `追问自己三个问题：<br>① 化学方程式写对、<b>配平</b>了吗？条件标注了吗？<br>② 计算用哪个关系（质量守恒 / 化学计量数比 / 溶质质量分数）？<br>③ 上次错在「${c}」，这次在哪一步设防？`,
    l3: kp => `关键步骤（对照补全）：<br>第一步：写出并<b>配平</b>化学方程式，标状态符号（↑↓）<br>第二步：找已知量与待求量的<b>计量关系</b>，列比例式<br>第三步：检验——原子守恒吗？单位换算（g↔mol）对吗？结论符合实验事实吗？`,
    multi: `① <b>关系式法</b>：按方程式计量数列比例——规范稳妥<br>② <b>守恒法</b>：质量守恒、元素守恒、电荷守恒——跳过中间步骤直达答案<br>③ <b>极值法 / 差量法</b>：混合物、反应程度类问题的提速利器`
  },
  '生物': {
    l1: kp => `这道题考查【${kp}】。先回忆相关<b>核心概念的定义和关键词</b>——生物题常在概念边界上设坑。`,
    l2: c => `追问自己三个问题：<br>① 题目考的是概念的<b>内涵</b>还是<b>外延</b>（适用范围）？<br>② 各选项/各空之间的区别点在哪个词上？<br>③ 上次错在「${c}」，这次在哪一步设防？`,
    l3: kp => `关键步骤（对照补全）：<br>第一步：圈出题干<b>限定词</b>（主要/直接/根本/不正确的是）<br>第二步：用【${kp}】的概念逐一比对，<b>拿不准的画过程图/结构图</b><br>第三步：用<b>生物学术语</b>规范书写，不写口语`,
    multi: `① <b>概念正推法</b>：从定义出发逐项判断<br>② <b>排除法</b>：先干掉明显违背概念的选项，缩小包围圈<br>③ <b>图解法</b>：把生理过程/结构关系画成简图，关系一目了然`
  },
  '语文': {
    l1: kp => `这道题考查【${kp}】。先看清题目<b>问的角度</b>（内容概括？手法赏析？人物形象？情感主旨？），明确分值暗示要答几个要点。`,
    l2: c => `追问自己三个问题：<br>① 这个题型有<b>固定答题格式</b>吗（手法+分析+效果）？<br>② 文本中哪些<b>原词原句</b>是必须用的依据？<br>③ 上次因「${c}」丢分，这次格式上怎么补？`,
    l3: kp => `关键步骤（对照补全）：<br>第一步：回原文<b>定位区间</b>，圈画关键词句<br>第二步：按「观点/手法 + 文本依据 + 效果分析」<b>三段式</b>组织<br>第三步：<b>分点作答</b>（①②③），检查术语准确、书写工整`,
    multi: `① <b>内容角度</b>：写了什么、概括层意<br>② <b>手法角度</b>：修辞/描写/表现手法 + 表达效果<br>③ <b>结构角度</b>：铺垫、照应、线索、承上启下<br>④ <b>情感主旨角度</b>：作者情感、文章中心——多角度取交集就是满分答案`
  },
  '英语': {
    l1: kp => `这道题考查【${kp}】。先判断题型突破口：<b>语法规则</b>（时态/固定搭配）还是<b>语境逻辑</b>（上下文意思）？`,
    l2: c => `追问自己三个问题：<br>① 空格/选项前后有什么<b>信号词</b>（时间状语、连词、介词）？<br>② 考点对应的规则是什么？有例外吗？<br>③ 上次错在「${c}」，这次在哪一步设防？`,
    l3: kp => `关键步骤（对照补全）：<br>第一步：<b>读全句/全段</b>，划信号词，绝不只看空格前后两个词<br>第二步：套用【${kp}】规则，代入验证<b>语义通顺 + 语法正确</b>双达标<br>第三步：检查时态、单复数、词性、大小写`,
    multi: `① <b>规则法</b>：按语法规则直接锁定<br>② <b>语境法</b>：翻译全句，按中文逻辑验证语义<br>③ <b>排除法</b>：逐项代入朗读，语感+规则双重排除`
  },
  '历史': {
    l1: kp => `这道题考查【${kp}】。先做<b>时空定位</b>：什么时间、什么地点、涉及哪些人物/政权？定位准了答案范围就圈定了。`,
    l2: c => `追问自己三个问题：<br>① 材料/题干的<b>关键词</b>对应教材哪个事件或制度？<br>② 问的是原因、经过、影响中的哪一层？<br>③ 上次错在「${c}」，这次在哪一步设防？`,
    l3: kp => `关键步骤（对照补全）：<br>第一步：时空定位 + 圈画材料关键词<br>第二步：<b>史论结合</b>：观点（教材结论）+ 史实（材料/所学证据）<br>第三步：影响类按「政治/经济/文化」或「国内/国际」<b>分角度</b>作答`,
    multi: `① <b>政治角度</b>：制度、政权、政策<br>② <b>经济角度</b>：生产力、贸易、赋税<br>③ <b>思想文化角度</b>：思想解放、科技、教育——多角度组织就是材料题高分骨架`
  },
  '地理': {
    l1: kp => `这道题考查【${kp}】。先判读<b>图表信息</b>：位置（经纬度/海陆）、图例、数据变化趋势——地理答案多半藏在图里。`,
    l2: c => `追问自己三个问题：<br>① 该区域的<b>自然特征</b>（地形/气候/水文）是什么？<br>② 自然条件如何影响<b>人文活动</b>（农业/工业/城市）？<br>③ 上次错在「${c}」，这次在哪一步设防？`,
    l3: kp => `关键步骤（对照补全）：<br>第一步：读图——定位、读数、看趋势，把图的信息<b>转成文字</b><br>第二步：用【${kp}】的原理建立<b>因果链</b>（因为…所以…）<br>第三步：按角度分点作答，术语规范（如"雨热同期""交通便利"）`,
    multi: `① <b>自然角度</b>：地形、气候、水源、土壤、资源<br>② <b>人文角度</b>：交通、市场、劳动力、政策、技术<br>③ <b>因果逆推法</b>：从结论反推必备条件，检验答题是否完整`
  },
  '道法': {
    l1: kp => `这道题考查【${kp}】。先判断材料<b>对接教材哪个观点</b>——道法题 = 材料 + 教材观点 + 规范表述。`,
    l2: c => `追问自己三个问题：<br>① 材料中的主体是谁（国家/社会/公民/青少年）？<br>② 对应的教材<b>核心观点句</b>是哪几句？<br>③ 上次错在「${c}」，这次在哪一步设防？`,
    l3: kp => `关键步骤（对照补全）：<br>第一步：读材料圈关键词，<b>对接教材观点</b>（写原句或规范改写）<br>第二步：按「观点 + 材料分析」逐点展开<br>第三步：检查<b>角度是否齐全</b>（国家/社会/个人），表述用学科术语`,
    multi: `① <b>国家角度</b>：法律、制度、政策、发展战略<br>② <b>社会角度</b>：公平正义、舆论、规则<br>③ <b>个人角度</b>：权利义务、责任、实际行动——"是什么→为什么→怎么做"三段递进`
  }
};
function lvlHtml(q, l) {
  const SL = SUBJ_LAYER[q.subject] || SUBJ_LAYER['数学'];
  const titles = { 1: '💡 L1 提示（只想方向）', 2: '❓ L2 追问（引导自问）', 3: '🔑 L3 关键步骤', 4: '📖 L4 完整解析 · 一题多解', 5: '🛡️ L5 巩固防线' };
  let body;
  if (l === 4) {
    if (q.answer) {
      const meta = q.answerMeta || {};
      const confTag = q.answerLocked
        ? '<span class="tag green">🔒 已人工确认</span>'
        : meta.confidence ? `<span class="tag ${meta.confidence === '高' ? 'green' : meta.confidence === '中' ? 'gold' : 'red'}">置信度：${meta.confidence}</span>` : '';
      const openTip = (meta.open || meta.confidence === '低')
        ? `<div style="font-size:12px;color:var(--gold);background:#fdf6e7;border-radius:7px;padding:6px 10px;margin:6px 0">💡 ${meta.open ? '本题为开放性作答，参考答案供参考，建议以老师讲解为准。' : 'AI 对本题答案把握度较低，请家长复核后使用。'}</div>` : '';
      const flagTip = q.answerFlag ? `<div style="font-size:12px;color:var(--red);margin:4px 0">🚩 已由 ${esc(q.answerFlag.by)} 标记「答案有误/解析不清」，等待家长复核。</div>` : '';
      body = `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:6px"><b>📖 参考答案与解析：</b>${confTag}${meta.verified ? '<span class="tag grey">✓ 已过代入验算</span>' : ''}${meta.manual ? `<span class="tag grey">${esc(meta.by || '')}人工修订</span>` : ''}</div>
        ${openTip}${flagTip}
        <div class="ans-body">${richText(q.answer)}</div>
        <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap" class="no-print">
          <button class="btn ghost sm" onclick="flagAnswer('${q.id}')">🚩 答案有误/解析不清</button>
          <button class="btn ghost sm" onclick="editQuestion('${q.id}')">✏️ 编辑答案</button>
          ${q.answerLocked
            ? `<button class="btn ghost sm" onclick="genAnswer('${q.id}',this,true)">🔓 解锁并重新生成</button>`
            : `<button class="btn ghost sm" onclick="genAnswer('${q.id}',this)">🔄 重新生成</button>`}
        </div>`;
    } else {
      body = `<div style="font-size:13.5px;margin-bottom:8px">本题还没有详细解析。点下方按钮，<b>WorkBuddy AI 现场生成规范解答</b>（按学科模板结构化：${SCIENCE.includes(q.subject) ? '分步解析 + 定理公式 + 易错提醒 + 替代解法，并自动代入验算' : '分点作答 + 采分点 + 原文依据 + 答题思路'}），生成后自动存入本题，以后随时可看：</div>
        <button class="btn sm" onclick="genAnswer('${q.id}',this)">🤖 AI 生成详细解析</button>`;
    }
    body += `<div style="margin-top:10px;border-top:1px dashed var(--line);padding-top:8px;font-size:13.5px;line-height:1.9">🔀 <b>一题多解 · 思路工具箱（${esc(q.subject)}）：</b><br>${SL.multi}</div>`;
  } else if (l === 5) {
    body = `巩固两件套：<br>① <b>24 小时内</b>把这道题<b>重做一遍</b>（不看答案）<br>② 完成下方「举一反三」变式题，对照答案自查<br>📅 系统已按掌握度自动安排下次复习时间：<b>${q.nextReview}</b>`;
  } else {
    body = SL['l' + l](q.knowledgePoint, q.errorCause || '思路');
  }
  const gated = l > 1; // L2-L5 先思考 10 秒再看讲解
  return `<div class="lvl-block"><button class="lvl-head" onclick="toggleLvl(this)"><span>${titles[l]}</span><span class="lv-arrow">▸</span></button>
    <div class="lvl-body" style="display:none">${gated ? thinkTimerHtml() : ''}<div class="lvl-content" ${gated ? 'style="display:none"' : ''}>${body}</div></div></div>`;
}
function thinkTimerHtml() {
  return `<div class="think-timer">⏳ <b>先自己思考 10 秒</b>，带着你的想法再看讲解 → <button class="btn gold sm" onclick="startThink(this)">开始 10 秒</button> <a href="javascript:void(0)" style="font-size:12px;color:var(--ink-2);margin-left:6px" onclick="revealLvl(this,true)">等不及，直接看</a></div>`;
}
window.startThink = btn => {
  btn.disabled = true; let s = 10;
  const timer = btn.parentElement;
  const tick = setInterval(() => {
    s--; btn.textContent = '思考中… ' + s + 's';
    if (s <= 0) { clearInterval(tick); revealLvl(timer, false); }
  }, 1000);
};
window.revealLvl = (el, skip) => {
  const timer = el.classList && el.classList.contains('think-timer') ? el : el.parentElement;
  const content = timer.parentElement.querySelector('.lvl-content');
  timer.innerHTML = (skip ? '💡 ' : '✅ 思考完毕！') + '对照下面的讲解，<b>和你想法不一样的部分才是收获</b>。';
  if (content) content.style.display = 'block';
};
window.toggleLvl = btn => {
  const body = btn.nextElementSibling;
  const open = body.style.display !== 'none';
  body.style.display = open ? 'none' : 'block';
  btn.querySelector('.lv-arrow').textContent = open ? '▸' : '▾';
};
// L4：WorkBuddy AI 生成详细解析（v3：响应直回答案立即渲染，不再整页刷新；支持解锁强制重生成）
window.genAnswer = async (id, btn, force) => {
  if (force && !confirm('该题答案已被人工确认锁定。解除锁定并让 AI 重新生成？人工修订内容将存入历史版本。')) return;
  const oldTxt = btn.textContent;
  btn.disabled = true;
  const t0 = Date.now();
  const tick = setInterval(() => { btn.textContent = '🤖 AI 解析生成+校验中… ' + Math.round((Date.now() - t0) / 1000) + 's'; }, 1000);
  try {
    const body = { id };
    if (force) body.force = true;
    const r = await api('/api/explain', 'POST', body);
    clearInterval(tick);
    if (r.noKey) { btn.disabled = false; btn.textContent = oldTxt; return toast('未配置WorkBuddy AI Key，请家长在教练室配置', 'err'); }
    if (r.locked) { btn.disabled = false; btn.textContent = oldTxt; return toast(r.error, 'err'); }
    if (!r.ok || !r.answer) throw new Error(r.error || '生成失败');
    // 直接用响应内容更新本地并立即重渲染（N2 硬要求：生成后内容必须显示，不能只提示"已保存"）
    const q = findQ(id);
    if (q) { q.answer = r.answer; q.answerMeta = r.meta; q.answerLocked = false; delete q.answerFlag; }
    openQuestion(id);
    // 展开 L4 层让用户直接看到答案
    const lvls = $$('.lvl-block');
    if (lvls[3]) { const b = lvls[3].querySelector('.lvl-body'); if (b) b.style.display = 'block'; const tm = lvls[3].querySelector('.think-timer'); if (tm) revealLvl(tm, true); }
    toast('解析已生成并显示（' + Math.round((Date.now() - t0) / 1000) + ' 秒，含正确性校验）', 'ok');
  } catch (e) {
    clearInterval(tick);
    btn.disabled = false; btn.textContent = oldTxt;
    toast('生成失败：' + e.message + '，请重试', 'err');
  }
};
// N4 人工纠偏：标记「答案有误/解析不清」→ 进入家长复核队列
window.flagAnswer = async id => {
  const note = prompt('请简单说明问题（如：答案错误/步骤缺失/看不懂），可直接确定跳过：') || '';
  const q = findQ(id);
  try {
    await api('/api/questions?id=' + id, 'PUT', { answerFlag: { note } });
    if (q) q.answerFlag = { by: nick(S.user.name), at: new Date().toISOString(), note };
    openQuestion(id);
    toast('已提交复核，家长（思迩）会在教练室看到这道题', 'ok');
  } catch (e) { toast(e.message, 'err'); }
};
window.setCause = async (id, cause) => {
  const c = ERROR_CAUSES.find(x => x.v === cause);
  await api('/api/questions?id=' + id, 'PUT', { errorCause: cause, isFalse: c.falseErr });
  await loadData(); openQuestion(id);
  toast(c.falseErr ? '已标记为「假错」——下次细心就能拿分！' : '已归因为「真错」——列入重点修炼', 'ok');
};
// 已保存题目：照片重识别补全文字（内容为空且有图时出现入口）
window.reOcr = async (id, btn) => {
  const q = findQ(id);
  btn.disabled = true; btn.textContent = '🤖 识别中（约 5 秒）…';
  try {
    const r = await api('/api/ocr', 'POST', { image: q.images[0] });
    if (r.noKey) { btn.disabled = false; btn.textContent = '🤖 AI 识别图片补全文字'; return toast('未配置WorkBuddy AI Key，请家长在教练室配置', 'err'); }
    if (!r.ok || !r.text) throw new Error(r.unreadable ? '图片太模糊无法识别，请手动补录' : (r.error || '识别失败'));
    let text = r.text, hasFigure = q.hasFigure, figureDesc = q.figureDesc || '';
    const m = text.match(/【含图[：:](.+?)】/);
    if (m) { hasFigure = true; figureDesc = m[1].trim(); text = text.replace(/\n?【含图[：:].+?】/, '').trim(); }
    await api('/api/questions?id=' + id, 'PUT', { content: text, hasFigure, figureDesc });
    await reloadContext(); openQuestion(id);
    toast('已识别补全题目文字', 'ok');
  } catch (e) {
    btn.disabled = false; btn.textContent = '🤖 AI 识别图片补全文字';
    toast(e.message, 'err');
  }
};
window.reviewQ = async (id, result) => {
  try {
    const r = await api('/api/review', 'POST', { id, result });
    await loadData();
    if (r.mastered) toast('🎉 彻底消灭这道错题！+5 积分（=5 元）', 'ok');
    else toast(result === 'right' ? '掌握度提升至 ' + r.mastery + '%，继续巩固！' : '已记录，系统会加密安排复习，别灰心 💪', result === 'right' ? 'ok' : 'err');
    closeConfirmed(); go(S.tab);
  } catch (e) { toast(e.message, 'err'); }
};
// v3 N5：删除错题（二次确认弹窗含题目摘要 → 软删除进回收站 → Toast 可撤销）
function delSummaryHtml(q) {
  return `<div style="background:var(--peach-xl);border-radius:8px;padding:8px 12px;margin:6px 0;font-size:12.5px">
    <b>${SUB_ICON[q.subject] || ''}${esc(q.subject)}</b> ｜ ${esc(q.knowledgePoint)} ｜ 入库 ${(q.createdAt || '').slice(0, 10)}
    ${S.user.role === 'admin' ? ` ｜ 归属：${esc(userName(q.userId))}` : ''}<br>
    <span style="color:var(--ink-2)">${esc((q.content || '').slice(0, 30))}${(q.content || '').length > 30 ? '…' : ''}</span></div>`;
}
window.delQuestion = (id, fromCard) => {
  const q = findQ(id); if (!q) return;
  openModal(`
    <button class="modal-close" onclick="closeModal()">×</button>
    <h2>🗑️ 删除这道错题？</h2>
    ${delSummaryHtml(q)}
    <div style="font-size:12.5px;color:var(--ink-2);margin:8px 0">删除后进入<b>回收站（保留 30 天，可随时恢复）</b>；该题的讲解记录、举一反三记录将随题一并移入回收站（练习/费曼的历史统计数据保留）。</div>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px">
      <button class="btn grey" onclick="closeModal();${fromCard ? '' : `openQuestion('${q.id}')`}">取消</button>
      <button class="btn" style="background:linear-gradient(135deg,#e0708a,#c2305a)" onclick="doDelete(['${q.id}'],true)">确认删除</button>
    </div>`);
};
window.confirmBatchDel = () => {
  const ids = (S._bankView || []).filter(q => S.bankSel.has(q.id)).map(q => q.id);
  if (!ids.length) return toast('请先勾选要删除的错题', 'err');
  const items = (S._bankView || []).filter(q => S.bankSel.has(q.id));
  openModal(`
    <button class="modal-close" onclick="closeModal()">×</button>
    <h2>🗑️ 批量删除 ${ids.length} 道错题？</h2>
    ${items.slice(0, 3).map(delSummaryHtml).join('')}
    ${items.length > 3 ? `<details><summary style="font-size:12.5px;color:var(--ink-2);cursor:pointer">查看全部 ${items.length} 道</summary>${items.slice(3).map(delSummaryHtml).join('')}</details>` : ''}
    <div style="font-size:12.5px;color:var(--ink-2);margin:8px 0">删除后进入<b>回收站（保留 30 天，可随时恢复）</b>；各题的讲解记录、举一反三记录将随题一并移入回收站（练习/费曼的历史统计数据保留）。</div>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px">
      <button class="btn grey" onclick="closeModal()">取消</button>
      <button class="btn" style="background:linear-gradient(135deg,#e0708a,#c2305a)" onclick="doDelete(${JSON.stringify(ids)},false)">确认删除 ${ids.length} 道</button>
    </div>`);
};
window.doDelete = async (ids, fromModal) => {
  try {
    let done = 0;
    if (ids.length === 1) {
      await api('/api/questions?id=' + ids[0], 'DELETE');
      done = 1;
    } else {
      const r = await api('/api/questions/batch-delete', 'POST', { ids });
      done = r.done || 0;
      if (r.denied) toast(r.denied + ' 道因权限或归属不符未删除', 'err');
    }
    closeConfirmed();
    S.bankManage = false; S.bankSel = new Set();
    await reloadContext();
    if (S.tab === 'bank') viewBank(); else go(S.tab);
    // 撤销：5-10 秒内可从回收站一键恢复
    toast('已删除 ' + done + ' 道（已进入回收站）', 'ok', done ? {
      label: '撤销',
      fn: async () => {
        for (const id of ids) { try { await api('/api/trash/restore', 'POST', { id }); } catch (e) {} }
        await reloadContext();
        if (S.tab === 'bank') viewBank(); else go(S.tab);
        toast('已恢复 ' + ids.length + ' 道错题', 'ok');
      }
    } : undefined);
  } catch (e) { toast('删除失败：' + e.message, 'err'); }
};
// 回收站视图：删除的错题保留 30 天，可恢复 / 彻底删除 / 清空
window.viewTrash = async () => {
  let list = [];
  try { list = await api('/api/trash'); } catch (e) { return toast(e.message, 'err'); }
  const isAdmin = S.user.role === 'admin';
  openModal(`
    <button class="modal-close" onclick="closeModal()">×</button>
    <h2>🗑️ 回收站（保留 30 天）</h2>
    ${list.length ? `
      <div style="font-size:12.5px;color:var(--ink-2);margin-bottom:8px">共 ${list.length} 道 ｜ 到期自动清理 ｜ ${isAdmin ? '家长可恢复/彻底删除任一孩子的错题' : '只能管理自己的错题'}</div>
      <div style="max-height:55vh;overflow-y:auto">${list.map(t => `
        <div style="border:1px solid var(--line);border-radius:9px;padding:9px 12px;margin-bottom:8px">
          <div style="font-size:13px"><b>${SUB_ICON[t.subject] || ''}${esc(t.subject)}</b> ｜ ${esc(t.knowledgePoint)}
            ${isAdmin ? `<span class="tag gold">👤 ${esc(nick(t.ownerName))}</span>` : ''}
            <span class="tag grey">剩 ${t.leftDays} 天</span></div>
          <div style="font-size:12px;color:var(--ink-2);margin:4px 0">${esc(t.content || '（无文字题）')}${(t.content || '').length >= 80 ? '…' : ''}</div>
          <div style="font-size:11.5px;color:var(--ink-2)">删除于 ${(t.deletedAt || '').slice(0, 16).replace('T', ' ')}${t.deletedBy ? ' · 操作人：' + esc(nick(t.deletedBy)) : ''}</div>
          <div style="display:flex;gap:8px;margin-top:6px">
            <button class="btn green sm" onclick="trashRestore('${t.id}')">♻️ 恢复</button>
            <button class="btn grey sm" onclick="trashPurge('${t.id}')">彻底删除</button>
          </div>
        </div>`).join('')}</div>
      <div style="text-align:right;margin-top:8px"><button class="btn grey sm" onclick="trashEmpty()">🧹 清空回收站</button></div>`
    : '<div class="empty"><span class="ei">🌿</span>回收站是空的，删除的错题会在这里保留 30 天</div>'}
  `);
};
window.trashRestore = async id => {
  try {
    await api('/api/trash/restore', 'POST', { id });
    await reloadContext();
    closeConfirmed(); viewTrash();
    if (S.tab === 'bank') viewBank();
    toast('已恢复到错题铺', 'ok');
  } catch (e) { toast(e.message, 'err'); }
};
window.trashPurge = async id => {
  if (!confirm('彻底删除后无法恢复，确定？')) return;
  try {
    await api('/api/trash?id=' + id, 'DELETE');
    closeConfirmed(); viewTrash();
    toast('已彻底删除', 'ok');
  } catch (e) { toast(e.message, 'err'); }
};
window.trashEmpty = async () => {
  if (!confirm('清空回收站？所有已删错题将无法恢复！')) return;
  try {
    const r = await api('/api/trash/empty', 'POST', {});
    closeConfirmed();
    toast('已清空回收站（' + (r.removed || 0) + ' 道）', 'ok');
  } catch (e) { toast(e.message, 'err'); }
};
window.editQuestion = id => {
  const q = findQ(id); if (!q) return;
  openModal(`
    <button class="modal-close" onclick="closeModal()">×</button>
    <h2>✏️ 编辑错题</h2>
    <div class="draft"><textarea id="eq-content" data-draft="eq-content">${esc(q.content)}</textarea>
    <textarea id="eq-answer" data-draft="eq-answer" placeholder="参考解析/标准答案（L4 用）" style="margin-top:8px">${esc(q.answer || '')}</textarea>
    ${q.answerLocked ? `<div style="font-size:12px;color:var(--green);margin-top:4px">🔒 当前答案已人工确认锁定，AI 不会覆盖。修改保存后仍为「已确认」状态。</div>` : ''}
    ${(q.answerHistory || []).length ? `<details style="margin-top:6px"><summary style="font-size:12px;color:var(--ink-2);cursor:pointer">📜 答案历史版本（${q.answerHistory.length}）</summary>
      ${q.answerHistory.slice().reverse().map(h => `<div style="font-size:11.5px;color:var(--ink-2);border-left:2px solid var(--line);padding:4px 8px;margin-top:4px">[${esc(h.at ? h.at.slice(0, 16).replace('T', ' ') : '历史')}] ${esc(h.by || '')}：${esc((h.answer || '').slice(0, 80))}${(h.answer || '').length > 80 ? '…' : ''}</div>`).join('')}</details>` : ''}
    <div class="row">
      <select id="eq-subject" data-draft="eq-subject">${SUBJECTS.map(s => `<option ${s === q.subject ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <select id="eq-qtype" data-draft="eq-qtype">${QTYPES.map(s => `<option ${s === q.qtype ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <select id="eq-kp" data-draft="eq-kp">${ALL_KP(q.subject).map(k => `<option ${k.name === q.knowledgePoint ? 'selected' : ''}>${k.name}</option>`).join('')}<option ${q.knowledgePoint === '未标注' ? 'selected' : ''}>未标注</option></select>
      <select id="eq-cause" data-draft="eq-cause"><option value="">错因</option>${ERROR_CAUSES.map(c => `<option ${c.v === q.errorCause ? 'selected' : ''}>${c.v}</option>`).join('')}</select>
      <label style="font-size:12.5px">难度 <input id="eq-diff" data-draft="eq-diff" type="number" min="1" max="5" value="${q.difficulty}" style="width:44px"></label>
      <input id="eq-exam" data-draft="eq-exam" type="text" placeholder="来源试卷" value="${esc(q.exam)}" style="width:140px">
    </div>
    <div class="row"><label style="font-size:12.5px"><input id="eq-fig" data-draft="eq-fig" type="checkbox" ${q.hasFigure ? 'checked' : ''}> 含图</label>
      <input id="eq-figdesc" data-draft="eq-figdesc" type="text" placeholder="图形描述" value="${esc(q.figureDesc)}" style="flex:1;min-width:240px"></div>
    ${S.user.role === 'admin' ? `<div class="row" style="align-items:center;gap:8px"><b style="font-size:12.5px">👧👦 归属学生：</b>
      <select id="eq-owner">${(S.users || []).map(u => `<option value="${u.id}" ${u.id === q.userId ? 'selected' : ''}>${esc(nick(u.name))}${u.role === 'admin' ? '（家长）' : ''}</option>`).join('')}</select>
      <span style="font-size:12px;color:var(--ink-2)">改派后题目进入所选学生的错题簿</span></div>` : ''}
    <div style="text-align:right;margin-top:10px"><button class="btn" onclick="saveEdit('${q.id}')">保存</button></div></div>`, q.id);
};
window.saveEdit = async id => {
  const cause = $('#eq-cause').value, c = ERROR_CAUSES.find(x => x.v === cause);
  const body = {
    content: $('#eq-content').value, answer: $('#eq-answer').value, subject: $('#eq-subject').value,
    qtype: $('#eq-qtype').value, knowledgePoint: $('#eq-kp').value, errorCause: cause,
    isFalse: c ? c.falseErr : false, difficulty: +$('#eq-diff').value, exam: $('#eq-exam').value,
    hasFigure: $('#eq-fig').checked, figureDesc: $('#eq-figdesc').value
  };
  const ownerSel = $('#eq-owner');
  if (ownerSel) body.userId = ownerSel.value; // 家长改派归属学生
  await api('/api/questions?id=' + id, 'PUT', body);
  clearDrafts(id);
  await reloadContext(); closeConfirmed(); openQuestion(id); toast('已保存', 'ok');
};

// --- 费曼语音输入（本地录音 → WorkBuddy AI → 文本框） ---
window.feynmanVoice = async btn => {
  if (VoiceRec.active) {
    btn.textContent = '⏳ 识别中…';
    try {
      const text = await asrTranscribe();
      const ta = $('#feynman-text');
      ta.value += (ta.value && !/[。！？\s]$/.test(ta.value) ? '，' : '') + text;
      toast('语音已转为文字，可继续讲或点「AI 评判」', 'ok');
    } catch (e) { toast(e.message, 'err'); }
    btn.textContent = '🎤 语音输入';
    return;
  }
  try {
    await VoiceRec.start();
    btn.textContent = '⏹ 停止录入';
    toast('开始聆听…讲完点「停止录入」', 'ok');
  } catch (e) {
    toast(e.name === 'NotAllowedError' ? '麦克风权限被拒绝：请在浏览器地址栏左侧小锁图标里允许麦克风' : (e.message || '录音失败'), 'err');
  }
};
// --- AI 评判意见语音朗读（speechSynthesis TTS） ---
window.speakText = (text, btn) => {
  if (!window.speechSynthesis) return toast('当前浏览器不支持语音播放', 'err');
  if (speechSynthesis.speaking) { speechSynthesis.cancel(); if (btn) btn.textContent = '🔊 朗读评判'; return; }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN'; u.rate = 1.05;
  if (btn) { u.onend = u.onerror = () => { btn.textContent = '🔊 朗读评判'; }; btn.textContent = '⏹ 停止朗读'; }
  speechSynthesis.speak(u);
};
// --- 费曼评判（v2.2 BUG-2：服务端 AI 解法正确性判定；解法与标准答案不同不扣分） ---
window.feynmanJudge = async (id, appeal) => {
  const q = findQ(id);
  const text = ($('#feynman-text').value || '').trim();
  if (text.length < 10) return toast('讲解太短啦，至少讲两三句话（可用语音输入）', 'err');
  const box = $('#feynman-result');
  box.innerHTML = '<div style="font-size:13px;color:var(--ink-2);padding:8px">🤖 AI 评判中（解法识别 → 逐步判定 → 结论等价性验证）…</div>';
  try {
    const body = { id, text };
    if (appeal) { body.appeal = true; body.appealNote = S._appealNote || ''; }
    const r = await api('/api/feynman/judge', 'POST', body);
    if (r.noKey) { box.innerHTML = ''; return toast('未配置WorkBuddy AI Key，请家长在教练室配置', 'err'); }
    if (!r.ok) throw new Error(r.error || '评判失败');
    if (r.unclear) { box.innerHTML = `<div class="insight">🎤 ${esc(r.message)}</div>`; return; }
    S.feynmanBest[S.user.id] = Math.max(S.feynmanBest[S.user.id] || 0, r.score);
    localStorage.setItem('tp_feynman', JSON.stringify(S.feynmanBest));
    clearDrafts(id); renderFeynmanResult(q, r);
  } catch (e) {
    box.innerHTML = `<div style="font-size:12.5px;color:var(--red);padding:6px">评判失败：${esc(e.message)} <a href="javascript:void(0)" onclick="feynmanJudge('${id}')">重试</a></div>`;
  }
};
const FEY_VERDICT = { correct: ['✅ 讲解正确', 'green'], partial: ['🟡 部分正确', 'gold'], wrong: ['❌ 结论错误', 'red'] };
const FEY_DIMS = [['conclusion', '结论正确性', 40], ['steps', '关键步骤', 30], ['logic', '逻辑连贯', 15], ['expression', '表达清晰', 10], ['terms', '术语规范', 5]];
function renderFeynmanResult(q, r) {
  const col = r.score >= 85 ? 'var(--green)' : r.score >= 60 ? 'var(--gold)' : 'var(--red)';
  const vd = FEY_VERDICT[r.verdict] || ['', 'grey'];
  const spoken = `AI 评判：${r.score} 分，${vd[0]}。${r.suggestion || ''}`;
  $('#feynman-result').innerHTML = `
    <div style="display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap;margin-top:10px">
      <div class="score-ring" style="border:4px solid ${col};color:${col};margin:0">${r.score}</div>
      <div style="flex:1;min-width:240px;font-size:13px;line-height:1.9">
        <span class="tag ${vd[1]}" style="font-size:13px">${vd[0]}</span>
        ${r.method ? `<span class="tag blue">识别解法：${esc(r.method)}</span>` : ''}
        ${r.appealed ? '<span class="tag gold">经复核改判</span>' : ''}
        ${r.score >= 85 && r.verdict === 'correct' ? '<div style="color:var(--green);margin-top:2px">🎉 解法自洽、结论正确——不管和标准答案是不是一条路，讲对了就是讲对了！</div>' : ''}
        <div style="margin-top:6px;display:flex;gap:8px;flex-wrap:wrap">${FEY_DIMS.map(([k, name, full]) => {
          const v = Math.max(0, Math.min(full, +((r.dims || {})[k]) || 0));
          return `<span style="font-size:11.5px;color:var(--ink-2)">${name} <b style="color:${v >= full * 0.7 ? 'var(--green)' : v >= full * 0.4 ? 'var(--gold)' : 'var(--red)'}">${v}</b>/${full}</span>`;
        }).join('')}</div>
      </div>
    </div>
    ${(r.stepFeedback || []).length ? `<div style="margin-top:8px;border-top:1px dashed var(--line);padding-top:8px"><b style="font-size:13px">📋 逐步判定：</b><div style="font-size:12.5px;line-height:1.9;margin-top:4px">${r.stepFeedback.map(s => `${s.ok ? '✅' : '❌'} <b>${esc(s.step)}</b>：${esc(s.note)}`).join('<br>')}</div></div>` : ''}
    ${(r.strengths || []).length ? `<div style="margin-top:6px;font-size:12.5px">🌟 <b>亮点：</b>${r.strengths.map(esc).join('；')}</div>` : ''}
    ${r.correctIdea ? `<div class="insight" style="margin-top:8px;font-size:12.5px">🧭 <b>正确思路：</b>${esc(r.correctIdea)}</div>` : ''}
    ${r.suggestion ? `<div style="margin-top:6px;font-size:12.5px;color:var(--ink-2)">💬 ${esc(r.suggestion)}</div>` : ''}
    <details style="margin-top:8px"><summary style="font-size:12px;color:var(--ink-2);cursor:pointer">🎤 识别到的讲解文本（有误可在上方文本框修改后重新评判）</summary>
      <div style="font-size:12px;color:var(--ink-2);background:var(--peach-xl);border-radius:8px;padding:8px;margin-top:4px">${esc(r.transcript || '')}</div></details>
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap" class="no-print">
      <button class="btn ghost sm" onclick='speakText(${JSON.stringify(spoken).replace(/'/g, "&#39;")},this)'>🔊 朗读评判</button>
      ${!r.appealed ? `<button class="btn ghost sm" onclick="feynmanAppeal('${q.id}')">🙋 我讲的是对的 · 申诉复核</button>` : ''}
      ${(r.solutionLibrary || []).length ? `<button class="btn ghost sm" onclick="this.nextElementSibling.style.display=this.nextElementSibling.style.display==='none'?'block':'none'">📚 本题的 ${r.solutionLibrary.length} 种解法</button>
      <div style="display:none;width:100%;font-size:12.5px;background:var(--peach-xl);border-radius:8px;padding:8px;margin-top:4px">${r.solutionLibrary.map((s, i) => `<b>解法${i + 1}·${esc(s.name)}</b>：${richText(s.outline)}`).join('<br>')}</div>` : ''}
    </div>`;
  if (r.score >= 80) toast(r.score >= 85 ? '🎉 讲得漂亮！「小讲师」徽章进度 +1' : '讲得不错！', 'ok');
}
window.feynmanAppeal = id => {
  const note = prompt('申诉复核：可以补充说明你的解法哪里是对的（也可以直接留空，AI 会用更严格的"解法正确性判定"重新审一遍）：', '');
  if (note === null) return;
  S._appealNote = note;
  feynmanJudge(id, true);
};

// --- 举一反三：平台内直接出题作答（AI 仿真保底 + 作答判定 + 练习闭环，绝不给裸链接） ---
function practiceStats(q) {
  const logs = (S.data.practice || []).filter(p => p.kp === q.knowledgePoint);
  let streak = 0;
  for (let i = logs.length - 1; i >= 0; i--) { if (logs[i].correct) streak++; else break; }
  const correct = logs.filter(p => p.correct).length;
  return { total: logs.length, correct, rate: logs.length ? Math.round(correct / logs.length * 100) : 0, streak };
}
function variantsHtml(q) {
  // 铺内同考点错题（v3 N3 质量把关）：只展示内容完整的真实错题（≥15字、非题号碎片、已标注考点），附来源标注
  const intact = x => {
    const c = (x.content || '').trim();
    if (c.length < 15) return false;
    const mNum = c.match(/^\s*[（(]?\d{1,2}[.、．)）]\s*/);
    if (mNum && c.slice(mNum[0].length).trim().length < 10) return false; // 题号碎片
    if (/\.\.\.\s*$|…\s*$/.test(c)) return false; // 截断
    return true;
  };
  const same = q.knowledgePoint === '未标注' ? [] :
    S.data.questions.filter(x => x.id !== q.id && x.knowledgePoint === q.knowledgePoint && x.subject === q.subject && intact(x)).slice(0, 3);
  const pr = practiceStats(q);
  const srcLabel = x => (x.exam ? '📄 ' + x.exam : (x.source && x.source !== '手动' ? x.source : '铺内录入')) + ' · ' + (x.createdAt || '').slice(0, 10);
  return `
    ${same.length ? `<div style="font-size:13px;margin-bottom:6px"><b>🎯 铺内同考点错题 ${same.length} 道：</b></div>` +
      same.map(x => `<div class="q-card" onclick="closeConfirmed();openQuestion('${x.id}')" style="margin-bottom:8px"><div class="q-content">${richText((x.content || '').slice(0, 120))}${(x.content || '').length > 120 ? '…' : ''}</div>
        <div class="q-meta"><span class="tag grey">${esc(x.qtype)}</span><span class="tag grey">${esc(srcLabel(x))}</span><span class="tag ${x.status === 'mastered' ? 'green' : 'gold'}">${x.status === 'mastered' ? '已消灭' : '掌握度' + x.mastery + '%'}</span></div></div>`).join('') : ''}
    <div style="margin-top:10px;border-top:1px dashed var(--line);padding-top:10px">
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px">
        <b style="font-size:13.5px">🤖 举一反三 · 同考点仿真题（含详尽答案 · 自查自练）</b>
        ${pr.total ? `<span id="var-stats" class="tag ${pr.streak >= 3 ? 'green' : 'grey'}">本考点已练 ${pr.total} 题 · 正确率 ${pr.rate}% · 连对 ${pr.streak}${pr.streak >= 3 ? ' 🎉已过关' : ''}</span>` : '<span id="var-stats"></span>'}
      </div>
      <div style="font-size:12px;color:var(--ink-2);margin-bottom:8px">练习题由 AI 按本题考点现场生成（基础巩固 → 变式提升 → 综合拓展），按原题题型出题、原题含图则必含图，附答案、解析、题目来源与正确度，可打印后自行作答、对照答案自查。</div>
      <div id="variant-list">${(q.variants || []).length ? variantListHtml(q) : ''}</div>
      ${(q.variants || []).length ? `
      <div style="margin-top:8px;display:flex;gap:8px" class="no-print">
        <button class="btn sm" onclick="genVariants('${q.id}',3,this)">🔄 换一批（3 道）</button>
        <button class="btn ghost sm" onclick="genVariants('${q.id}',1,this)">➕ 再来一题</button>
        ${(VAR_BATCH[q.id] || []).filter(Boolean).length ? `<button class="btn sm" onclick="downloadVariantPdf('${q.id}')">📄 汇总下载 PDF（本次 ${(VAR_BATCH[q.id] || []).filter(Boolean).length} 道 · 可打印作答）</button>` : ''}
      </div>` : `
      <div class="var-empty no-print">
        <div style="font-size:13px;color:var(--ink-2);margin-bottom:10px">还没有练习题。让 AI 现场出 <b>3 道</b>：基础巩固 → 变式提升 → 综合拓展 各 1 道，逐题生成、出好一道显示一道。</div>
        <button class="btn lg" onclick="genVariants('${q.id}',3,this)">🤖 让 AI 现场出 3 道练习题</button>
      </div>`}
    </div>`;
}
const LV_COLOR = { '基础巩固': 'green', '变式提升': 'gold', '综合拓展': 'red' };

// =====================================================
// 统一图形渲染器（v2.2 BUG-1/3：结构化图形规格 → 前端 SVG，全学科复用同一套）
// 画布 300×240，y 向下；坐标类图形自动定标。渲染失败返回 '' 走降级
// =====================================================
// v3.3 通用标签避让：围绕锚点的 8 方位 × 3 档半径候选位，避开障碍（线段 seg / 矩形 box / 已放置标签），
// 全部碰撞时引线外置到画布上/下边缘。obstacles 元素：{seg:[x1,y1,x2,y2]} 或 {x1,y1,x2,y2}
function estTextW(t, size) {
  let w = 0;
  for (const ch of String(t)) w += (/[⺀-鿿豈-﫿＀-￯°Ωμ₀₁₂₃₄₅₆₇₈₉]/.test(ch) ? 1 : 0.55) * size;
  return Math.max(w, 8) * 1.12;
}
function splitLabel(t) {
  t = String(t || '');
  if (t.length <= 8) return [t];
  for (const sep of ['=', '（', '(']) { const i = t.indexOf(sep); if (i >= 3) return [t.slice(0, i), t.slice(i)]; }
  if (t.length > 14) return [t.slice(0, 13) + '…'];
  const mid = Math.ceil(t.length / 2); return [t.slice(0, mid), t.slice(mid)];
}
function boxHit(a, b) { return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1; }
function segBoxHit(seg, box) {
  const inB = (x, y) => x >= box.x1 && x <= box.x2 && y >= box.y1 && y <= box.y2;
  if (inB(seg[0], seg[1]) || inB(seg[2], seg[3])) return true;
  for (let i = 1; i < 10; i++) { const x = seg[0] + (seg[2] - seg[0]) * i / 10, y = seg[1] + (seg[3] - seg[1]) * i / 10; if (inB(x, y)) return true; }
  return false;
}
function placeLabel(text, cx, cy, obstacles) {
  const lines = splitLabel(text);
  const size = lines.length > 1 ? 9.5 : 11;
  const w = Math.max.apply(null, lines.map(l => estTextW(l, size)));
  const h = lines.length * (size + 2.5);
  const mk = (x, y) => ({ x1: x - w / 2 - 2, y1: y - h / 2 - 1, x2: x + w / 2 + 2, y2: y + h / 2 + 1 });
  const dirs = [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  const radii = [20, 26, 32];
  let best = null;
  for (const r of radii) for (const d of dirs) {
    const x = cx + d[0] * r, y = cy + d[1] * r * 0.85;
    const box = mk(x, y);
    let score = r * 0.1;
    if (box.x1 < 4 || box.x2 > 296 || box.y1 < 8 || box.y2 > 232) score += 50;
    for (const ob of obstacles) { if (ob.seg ? segBoxHit(ob.seg, box) : boxHit(box, ob)) score += 100; }
    if (!best || score < best.score) best = { x, y, score, w, h, lines, size };
  }
  if (best.score >= 100) { // 全部碰撞 → 引线外置到最近水平边缘，并避开已放标签
    const ey = cy < 120 ? 16 : 224;
    let ex = Math.min(Math.max(cx, 8 + w / 2), 292 - w / 2);
    const box = mk(ex, ey); let tries = 0;
    while (obstacles.some(ob => !ob.seg && boxHit(box, ob)) && tries++ < 8) {
      ex += (tries % 2 ? 1 : -1) * Math.ceil(tries / 2) * 22;
      ex = Math.min(Math.max(ex, 8 + w / 2), 292 - w / 2);
      const nb = mk(ex, ey); box.x1 = nb.x1; box.x2 = nb.x2; box.y1 = nb.y1; box.y2 = nb.y2;
    }
    return { x: ex, y: ey, w, h, lines, size, leader: [cx, cy] };
  }
  return best;
}
let _figUid = 0;
function figSvg(fig, scale) {
  try {
    const inner = figInner(fig);
    if (!inner) return '';
    const uid = 'f' + (++_figUid);
    return `<svg viewBox="0 0 300 240" style="width:${Math.round(320 * (scale || 1))}px;max-width:100%;background:#fff;border:1px solid var(--line);border-radius:8px" xmlns="http://www.w3.org/2000/svg">`
      + `<defs><marker id="ar-${uid}" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#444"/></marker></defs>`
      + inner.replace(/MARKER/g, `url(#ar-${uid})`) + '</svg>';
  } catch (e) { console.warn('figSvg render fail', e); return ''; }
}
function figInner(fig) {
  if (!fig || !fig.type) return '';
  const T = (x, y, s, o) => `<text x="${x}" y="${y}" font-size="${(o && o.size) || 12}" text-anchor="${(o && o.anchor) || 'middle'}" fill="${(o && o.fill) || '#333'}"${o && o.bold ? ' font-weight="700"' : ''}>${esc(String(s))}</text>`;
  const L = (x1, y1, x2, y2, o) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${(o && o.stroke) || '#444'}" stroke-width="${(o && o.w) || 1.4}"${o && o.dash ? ' stroke-dasharray="5 4"' : ''}${o && o.arrow ? ' marker-end="MARKER"' : ''}/>`;
  const C = (x, y, r, o) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${(o && o.fill) || 'none'}" stroke="${(o && o.stroke) || '#444'}" stroke-width="${(o && o.w) || 1.4}"/>`;
  const DOT = (x, y) => `<circle cx="${x}" cy="${y}" r="2.6" fill="#333"/>`;
  const num = v => typeof v === 'number' && isFinite(v);
  const pt = p => Array.isArray(p) && num(p[0]) && num(p[1]);
  const inBox = p => pt(p) && p[0] > -60 && p[0] < 360 && p[1] > -60 && p[1] < 300;

  if (['triangle', 'quad', 'polygon'].includes(fig.type)) {
    const V = fig.vertices || {}; const names = Object.keys(V).filter(k => pt(V[k]));
    if (names.length < 3) return '';
    let s = '';
    const cx = names.reduce((a, k) => a + V[k][0], 0) / names.length, cy = names.reduce((a, k) => a + V[k][1], 0) / names.length;
    const P = Object.assign({}, V);
    (fig.points_on || []).forEach(d => {
      const a = P[d.on && d.on[0]], b = P[d.on && d.on[1]];
      if (pt(a) && pt(b) && d.name) {
        const t = d.pos === 'mid' || d.pos === undefined ? 0.5 : (+d.pos || 0.5);
        P[d.name] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      }
    });
    (fig.segments || []).forEach(sg => { const a = P[sg[0]], b = P[sg[1]]; if (inBox(a) && inBox(b)) s += L(a[0], a[1], b[0], b[1], { w: 1.8 }); });
    (fig.aux_segments || []).forEach(sg => { const a = P[sg[0]], b = P[sg[1]]; if (inBox(a) && inBox(b)) s += L(a[0], a[1], b[0], b[1], { dash: 1 }); });
    (fig.equal_marks || []).forEach(m => (m.sides || []).forEach(sg => {
      const a = P[sg[0]], b = P[sg[1]]; if (!inBox(a) || !inBox(b)) return;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len * 5, ny = dx / len * 5, n = m.count || 1;
      for (let i = 0; i < n; i++) { const off = (i - (n - 1) / 2) * 5; s += L(mx + dx / len * off - nx, my + dy / len * off - ny, mx + dx / len * off + nx, my + dy / len * off + ny, { w: 1.6 }); }
    }));
    (fig.right_angle || []).forEach(v => {
      const p = P[v]; if (!pt(p)) return;
      const nb = (fig.segments || []).filter(sg => sg[0] === v || sg[1] === v).map(sg => P[sg[sg[0] === v ? 1 : 0]]).filter(pt);
      if (nb.length < 2) return;
      const u1 = norm(nb[0][0] - p[0], nb[0][1] - p[1]), u2 = norm(nb[1][0] - p[0], nb[1][1] - p[1]), r = 12;
      s += `<path d="M${p[0] + u1[0] * r},${p[1] + u1[1] * r} L${p[0] + u1[0] * r + u2[0] * r},${p[1] + u1[1] * r + u2[1] * r} L${p[0] + u2[0] * r},${p[1] + u2[1] * r}" fill="none" stroke="#444" stroke-width="1.2"/>`;
    });
    Object.entries(fig.angle_values || {}).forEach(([v, val]) => {
      const p = P[v]; if (!pt(p)) return;
      const nb = (fig.segments || []).filter(sg => sg[0] === v || sg[1] === v).map(sg => P[sg[sg[0] === v ? 1 : 0]]).filter(pt);
      if (nb.length < 2) return;
      const a1 = Math.atan2(nb[0][1] - p[1], nb[0][0] - p[0]), a2 = Math.atan2(nb[1][1] - p[1], nb[1][0] - p[0]), r = 22;
      s += `<path d="M${p[0] + Math.cos(a1) * r},${p[1] + Math.sin(a1) * r} A${r},${r} 0 0 ${a2 > a1 ? 1 : 0} ${p[0] + Math.cos(a2) * r},${p[1] + Math.sin(a2) * r}" fill="none" stroke="#c2305a" stroke-width="1.2"/>`;
      const am = (a1 + a2) / 2; s += T(p[0] + Math.cos(am) * (r + 13), p[1] + Math.sin(am) * (r + 13) + 4, val + '°', { size: 11, fill: '#c2305a' });
    });
    // v3.3 编号角（∠1/∠3 等）：角弧 + 弧内红字编号，带 value 时弧外补度数
    (fig.angle_nums || []).forEach(an => {
      const p = P[an.at]; if (!pt(p)) return;
      const nb = (fig.segments || []).filter(sg => sg[0] === an.at || sg[1] === an.at).map(sg => P[sg[sg[0] === an.at ? 1 : 0]]).filter(pt);
      if (nb.length < 2) return;
      const a1 = Math.atan2(nb[0][1] - p[1], nb[0][0] - p[0]), a2 = Math.atan2(nb[1][1] - p[1], nb[1][0] - p[0]), r = 20;
      s += `<path d="M${p[0] + Math.cos(a1) * r},${p[1] + Math.sin(a1) * r} A${r},${r} 0 0 ${a2 > a1 ? 1 : 0} ${p[0] + Math.cos(a2) * r},${p[1] + Math.sin(a2) * r}" fill="none" stroke="#c2305a" stroke-width="1.2"/>`;
      const am = (a1 + a2) / 2;
      s += T(p[0] + Math.cos(am) * (r + 12), p[1] + Math.sin(am) * (r + 12) + 4, '∠' + an.num, { size: 11, fill: '#c2305a', bold: 1 });
      if (an.value != null && an.value !== '') s += T(p[0] + Math.cos(am) * (r + 27), p[1] + Math.sin(am) * (r + 27) + 4, an.value + '°', { size: 10, fill: '#c2305a' });
    });
    Object.keys(P).forEach(k => {
      if (!inBox(P[k])) return;
      if ((fig.points_on || []).some(d => d.name === k)) s += DOT(P[k][0], P[k][1]);
      const dx = P[k][0] - cx, dy = P[k][1] - cy, l = Math.hypot(dx, dy) || 1;
      s += T(P[k][0] + dx / l * 14, P[k][1] + dy / l * 14 + 4, (fig.labels || {})[k] || k, { bold: 1 });
    });
    return s;
  }
  if (fig.type === 'circle') {
    const c = fig.center; if (!pt(c)) return '';
    const r = +fig.r || 70; let s = C(c[0], c[1], r, { w: 1.8 }) + DOT(c[0], c[1]);
    if (fig.centerLabel) s += T(c[0], c[1] - 8, fig.centerLabel, { bold: 1 });
    const P = { O: c };
    (fig.points || []).forEach(p => { const rad = (p.deg || 0) * Math.PI / 180; P[p.label] = [c[0] + r * Math.cos(rad), c[1] - r * Math.sin(rad)]; });
    (fig.segments || []).forEach(sg => { const a = P[sg[0]], b = P[sg[1]]; if (pt(a) && pt(b)) s += L(a[0], a[1], b[0], b[1], { w: 1.6 }); });
    (fig.points || []).forEach(p => { const q = P[p.label]; if (q) { s += DOT(q[0], q[1]); const rad = (p.deg || 0) * Math.PI / 180; s += T(c[0] + (r + 16) * Math.cos(rad), c[1] - (r + 16) * Math.sin(rad) + 4, p.label, { bold: 1 }); } });
    return s;
  }
  if (fig.type === 'coord') {
    const plots = (fig.plots || []).filter(p => p && p.kind); if (!plots.length) return '';
    let xs = [], ys = [];
    plots.forEach(p => {
      if (p.kind === 'parabola' && pt(p.vertex)) { const xr = p.xRange || [p.vertex[0] - 4, p.vertex[0] + 4]; xs.push(xr[0], xr[1], p.vertex[0]); ys.push(p.vertex[1], p.vertex[1] + (p.a || 1) * 9); }
      (p.points || []).filter(pt).forEach(q => { xs.push(q[0]); ys.push(q[1]); });
    });
    if (!xs.length) return '';
    let x0 = Math.min(...xs, 0) - 1, x1 = Math.max(...xs, 0) + 1, y0 = Math.min(...ys, 0) - 1, y1 = Math.max(...ys, 0) + 1;
    if (x1 - x0 < 4) { x0 -= 2; x1 += 2; } if (y1 - y0 < 4) { y0 -= 2; y1 += 2; }
    const mx = v => 25 + (v - x0) / (x1 - x0) * 255, my = v => 215 - (v - y0) / (y1 - y0) * 195;
    let s = L(mx(x0), my(0), mx(x1), my(0), { arrow: 1 }) + L(mx(0), my(y0), mx(0), my(y1), { arrow: 1 });
    for (let i = Math.ceil(x0); i <= Math.floor(x1); i++) if (i) s += L(mx(i), my(0) - 3, mx(i), my(0) + 3, { w: 1 });
    for (let i = Math.ceil(y0); i <= Math.floor(y1); i++) if (i) s += L(mx(0) - 3, my(i), mx(0) + 3, my(i), { w: 1 });
    s += T(mx(x1) - 2, my(0) + 14, fig.xLabel || 'x', { size: 11 }) + T(mx(0) + 12, my(y1) + 8, fig.yLabel || 'y', { size: 11 }) + T(mx(0) - 10, my(0) + 13, 'O', { size: 10 });
    plots.forEach(p => {
      if (p.kind === 'line' && (p.points || []).filter(pt).length >= 2) {
        const q = p.points.filter(pt); s += L(mx(q[0][0]), my(q[0][1]), mx(q[1][0]), my(q[1][1]), { w: 1.8, stroke: '#3b6bb5' });
        if (p.label) s += T(mx(q[1][0]) + 8, my(q[1][1]) - 4, p.label, { size: 11, anchor: 'start', fill: '#3b6bb5' });
      } else if (p.kind === 'parabola' && pt(p.vertex)) {
        const a = p.a || 1, xr = p.xRange || [p.vertex[0] - 4, p.vertex[0] + 4]; let d = '', started = false;
        for (let x = xr[0]; x <= xr[1]; x += (xr[1] - xr[0]) / 60) { const y = a * (x - p.vertex[0]) ** 2 + p.vertex[1]; if (y < y0 - 1 || y > y1 + 1) { started = false; continue; } d += (started ? 'L' : 'M') + mx(x).toFixed(1) + ',' + my(y).toFixed(1) + ' '; started = true; }
        s += `<path d="${d}" fill="none" stroke="#3b6bb5" stroke-width="1.8"/>`;
        if (p.label) s += T(mx(p.vertex[0]) + 10, my(p.vertex[1]) + (a > 0 ? 16 : -8), p.label, { size: 11, anchor: 'start', fill: '#3b6bb5' });
      } else if (p.kind === 'points') (p.points || []).filter(pt).forEach((q, i) => { s += DOT(mx(q[0]), my(q[1])); s += T(mx(q[0]) + 9, my(q[1]) - 5, (p.labels || [])[i] || '', { size: 11, anchor: 'start' }); });
    });
    return s;
  }
  if (fig.type === 'numberline') {
    const mn = +fig.min || 0, mxv = +fig.max || 10; if (mxv <= mn) return '';
    const y = 120, px = v => 25 + (v - mn) / (mxv - mn) * 250;
    let s = L(px(mn), y, px(mxv), y, { arrow: 1 });
    for (let v = Math.ceil(mn); v <= Math.floor(mxv); v++) { s += L(px(v), y - 4, px(v), y + 4, { w: 1.2 }) + T(px(v), y + 18, v, { size: 10 }); }
    (fig.points || []).forEach(p => { if (typeof p.v !== 'number') return; s += DOT(px(p.v), y) + T(px(p.v), y - 12, p.label || p.v, { bold: 1, fill: '#c2305a' }); });
    (fig.ranges || []).forEach(r => { s += `<line x1="${px(r.from)}" y1="${y}" x2="${px(r.to)}" y2="${y}" stroke="#c2305a" stroke-width="4"/>`; });
    return s;
  }
  if (fig.type === 'circuit') {
    let s = '';
    const wires = (fig.wires || []).filter(w => w.length === 4 && w.every(num));
    wires.forEach(w => { s += L(w[0], w[1], w[2], w[3], { w: 1.8 }); });
    // v3.3 障碍收集：导线线段 + 元件包围盒（按种类/方向/节数估算）+ 已放置标签，标签统一走 placeLabel 避让
    const obstacles = wires.map(w => ({ seg: w }));
    const comps = (fig.components || []).filter(cp => num(cp.x) && num(cp.y));
    const halfL = cp => cp.kind === 'battery' ? (((cp.cells === 2 || cp.cells === 3) ? cp.cells : 1) * 10 + 14) : 20;
    comps.forEach(cp => {
      const hl = halfL(cp), v = cp.dir === 'v';
      obstacles.push(v ? { x1: cp.x - 14, y1: cp.y - hl, x2: cp.x + 14, y2: cp.y + hl } : { x1: cp.x - hl, y1: cp.y - 13, x2: cp.x + hl, y2: cp.y + 13 });
    });
    const putLabel = (text, x, y, fill) => {
      if (!text) return '';
      const pl = placeLabel(text, x, y, obstacles);
      obstacles.push({ x1: pl.x - pl.w / 2 - 2, y1: pl.y - pl.h / 2 - 1, x2: pl.x + pl.w / 2 + 2, y2: pl.y + pl.h / 2 + 1 });
      return (pl.leader ? L(pl.leader[0], pl.leader[1], pl.x, pl.y, { w: 0.8, stroke: '#9db4c8' }) : '')
        + pl.lines.map((ln, i) => T(pl.x, pl.y + (i - (pl.lines.length - 1) / 2) * (pl.size + 2.5) + 3.5, ln, { size: pl.size, fill: fill || '#1F4E79' })).join('');
    };
    comps.forEach(cp => {
      const v = cp.dir === 'v', g = (inner) => `<g transform="translate(${cp.x},${cp.y})${v ? ' rotate(90)' : ''}">${inner}</g>`;
      if (cp.kind === 'battery') {
        const cells = (cp.cells === 2 || cp.cells === 3) ? cp.cells : 1;
        let plates = '';
        for (let i = 0; i < cells; i++) { const ox = -(cells * 10) + 10 + i * 20; plates += L(ox - 5, -10, ox - 5, 10, { w: 3 }) + L(ox + 5, -4, ox + 5, 4, { w: 1.4 }); }
        const ext = cells * 10 + 4;
        s += g(L(-ext - 8, 0, -ext, 0, { w: 1.8 }) + L(ext, 0, ext + 8, 0, { w: 1.8 }) + plates);
      }
      else if (cp.kind === 'resistor') s += g(L(-18, 0, -9, 0, { w: 1.8 }) + `<rect x="-9" y="-6" width="18" height="12" fill="#fff" stroke="#444" stroke-width="1.6"/>` + L(9, 0, 18, 0, { w: 1.8 }));
      else if (cp.kind === 'bulb') s += g(L(-16, 0, -9, 0, { w: 1.8 }) + C(0, 0, 9, { w: 1.6 }) + L(-6, -6, 6, 6, { w: 1.2 }) + L(-6, 6, 6, -6, { w: 1.2 }) + L(9, 0, 16, 0, { w: 1.8 }));
      else if (cp.kind === 'ammeter' || cp.kind === 'voltmeter') s += g(L(-16, 0, -10, 0, { w: 1.8 }) + C(0, 0, 10, { w: 1.6 }) + T(0, 4, cp.kind === 'ammeter' ? 'A' : 'V', { bold: 1, size: 12 }) + L(10, 0, 16, 0, { w: 1.8 }));
      else if (cp.kind === 'switch') s += g(L(-16, 0, -6, 0, { w: 1.8 }) + DOT(-6, 0) + DOT(6, 0) + L(-6, 0, 6, -10, { w: 1.6 }) + L(6, 0, 16, 0, { w: 1.8 }));
      else s += g(C(0, 0, 5, { fill: '#999' }));
      s += putLabel(cp.label, cp.x, cp.y);
    });
    (fig.notes || []).forEach(n => { if (num(n.x) && num(n.y)) s += putLabel(String(n.text || '').slice(0, 14), n.x, n.y, '#555'); });
    return s;
  }
  if (fig.type === 'force') {
    const b = fig.body || { x: 150, y: 120 }; if (!pt([b.x, b.y])) return '';
    let s = `<rect x="${b.x - 26}" y="${b.y - 16}" width="52" height="32" rx="4" fill="#fdf3e3" stroke="#444" stroke-width="1.5"/>`;
    if (fig.bodyLabel) s += T(b.x, b.y + 4, fig.bodyLabel, { size: 11 });
    // v3.3 力标签走 placeLabel 避让（障碍：物体矩形 + 各力线段 + 已放标签）
    const fObs = [{ x1: b.x - 28, y1: b.y - 18, x2: b.x + 28, y2: b.y + 18 }];
    (fig.forces || []).forEach(f => {
      const rad = -(+f.deg || 0) * Math.PI / 180, len = +f.len || 60;
      const ex = b.x + Math.cos(rad) * len, ey = b.y + Math.sin(rad) * len;
      s += L(b.x, b.y, ex, ey, { w: 2, stroke: '#c2305a', arrow: 1 });
      fObs.push({ seg: [b.x, b.y, ex, ey] });
      if (f.label) {
        const pl = placeLabel(f.label, ex + Math.cos(rad) * 10, ey + Math.sin(rad) * 10, fObs);
        fObs.push({ x1: pl.x - pl.w / 2 - 2, y1: pl.y - pl.h / 2 - 1, x2: pl.x + pl.w / 2 + 2, y2: pl.y + pl.h / 2 + 1 });
        s += pl.lines.map((ln, i) => T(pl.x, pl.y + (i - (pl.lines.length - 1) / 2) * (pl.size + 2.5) + 3.5, ln, { size: pl.size, fill: '#c2305a', bold: 1 })).join('');
      }
    });
    return s;
  }
  if (fig.type === 'light') {
    let s = '';
    // v3.3 先渲染本体并收集障碍（镜面/法线线段、透镜盒、光线线段），标签最后统一走 placeLabel
    const lObs = [], lLabels = [];
    (fig.elements || []).forEach(el => {
      const v = el.dir !== 'h', x = el.x || 150, y = el.y || 120, h = 60;
      if (el.kind === 'mirror') { s += v ? L(x, y - h, x, y + h, { w: 3 }) : L(x - h, y, x + h, y, { w: 3 }); for (let i = -4; i <= 4; i++) s += v ? L(x, y + i * 13, x + 8, y + i * 13 + 7, { w: 1 }) : L(x + i * 13, y, x + i * 13 + 7, y + 8, { w: 1 }); lObs.push({ seg: v ? [x, y - h, x, y + h] : [x - h, y, x + h, y] }); }
      else if (el.kind === 'lens') { s += `<ellipse cx="${x}" cy="${y}" rx="${v ? 6 : 40}" ry="${v ? 40 : 6}" fill="#e8f1fd" stroke="#3b6bb5" stroke-width="1.6"/>`; lObs.push({ x1: x - (v ? 9 : 42), y1: y - (v ? 42 : 9), x2: x + (v ? 9 : 42), y2: y + (v ? 42 : 9) }); }
      else if (el.kind === 'normal') { s += v ? L(x - 70, y, x + 70, y, { dash: 1 }) : L(x, y - 70, x, y + 70, { dash: 1 }); lObs.push({ seg: v ? [x - 70, y, x + 70, y] : [x, y - 70, x, y + 70] }); }
      if (el.label) lLabels.push({ text: el.label, x, y, fill: '#333' });
    });
    (fig.rays || []).forEach(r => {
      const pts = (r.points || []).filter(pt); if (pts.length < 2) return;
      for (let i = 0; i < pts.length - 1; i++) { s += L(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], { w: 1.8, stroke: r.color || '#d98a00', arrow: r.arrow && i === pts.length - 2 ? 1 : 0 }); lObs.push({ seg: [pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]] }); }
      if (r.label) lLabels.push({ text: r.label, x: pts[0][0] + 6, y: pts[0][1] - 6, fill: r.color || '#d98a00' });
    });
    lLabels.forEach(lb => {
      const pl = placeLabel(lb.text, lb.x, lb.y, lObs);
      lObs.push({ x1: pl.x - pl.w / 2 - 2, y1: pl.y - pl.h / 2 - 1, x2: pl.x + pl.w / 2 + 2, y2: pl.y + pl.h / 2 + 1 });
      s += pl.lines.map((ln, i) => T(pl.x, pl.y + (i - (pl.lines.length - 1) / 2) * (pl.size + 2.5) + 3.5, ln, { size: Math.min(pl.size, 10.5), fill: lb.fill })).join('');
    });
    return s;
  }
  if (fig.type === 'lever' || fig.type === 'device') {
    let s = '';
    (fig.elements || []).forEach(el => {
      const x = el.x || 0, y = el.y || 0, w = el.w || 60, h = el.h || 30;
      if (el.kind === 'beam') s += `<rect x="${x - w / 2}" y="${y - 4}" width="${w}" height="8" fill="#d9c39a" stroke="#444"/>`;
      else if (el.kind === 'fulcrum') s += `<path d="M${x - 14},${y + 18} L${x},${y - 8} L${x + 14},${y + 18} z" fill="#bbb" stroke="#444"/>`;
      else if (el.kind === 'weight') s += `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" fill="#fdf3e3" stroke="#444"/>` + T(x, y + 4, el.label || '', { size: 11 });
      else if (el.kind === 'pulley') s += C(x, y, 14, { w: 1.6 }) + DOT(x, y);
      else if (el.kind === 'incline') s += `<path d="M${x - w / 2},${y + h / 2} L${x + w / 2},${y + h / 2} L${x + w / 2},${y - h / 2} z" fill="#f2ead9" stroke="#444"/>`;
      else if (el.kind === 'ellipse') s += `<ellipse cx="${x}" cy="${y}" rx="${w / 2}" ry="${h / 2}" fill="#eef7ee" stroke="#444" stroke-width="1.4"/>` + T(x, y + 4, el.label || '', { size: 11 });
      else if (el.kind === 'flask') s += `<path d="M${x - 8},${y - h / 2} L${x - 8},${y - h / 6} L${x - w / 2},${y + h / 2} L${x + w / 2},${y + h / 2} L${x + 8},${y - h / 6} L${x + 8},${y - h / 2} z" fill="#e8f1fd" stroke="#444" stroke-width="1.4"/>` + T(x, y + h / 2 + 14, el.label || '', { size: 10 });
      else if (el.kind === 'tube') s += `<rect x="${x - 7}" y="${y - h / 2}" width="14" height="${h}" rx="6" fill="#e8f1fd" stroke="#444" stroke-width="1.4"/>` + T(x, y + h / 2 + 14, el.label || '', { size: 10 });
      else s += `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="4" fill="#f6f1e7" stroke="#444" stroke-width="1.4"/>` + T(x, y + 4, el.label || '', { size: 11 });
      if (['beam', 'fulcrum', 'pulley', 'incline'].includes(el.kind) && el.label) s += T(x, y - (el.kind === 'incline' ? h / 2 + 8 : 14), el.label, { size: 10 });
    });
    (fig.leaders || []).forEach(ld => { if (pt(ld.from) && pt(ld.to)) { s += L(ld.from[0], ld.from[1], ld.to[0], ld.to[1], { w: 1 }); s += T(ld.to[0] + 4, ld.to[1] + 4, ld.label || '', { size: 10, anchor: 'start', fill: '#1F4E79' }); } });
    (fig.notes || []).forEach(n => { if (num(n.x) && num(n.y)) s += T(n.x, n.y, n.text || '', { size: 11, bold: 1 }); });
    return s;
  }
  if (fig.type === 'stats') {
    const data = (fig.data || []).filter(d => d && typeof d.v === 'number'); if (!data.length) return '';
    let s = T(150, 16, fig.title || '', { bold: 1, size: 12 });
    if (fig.chart === 'pie') {
      const tot = data.reduce((a, d) => a + d.v, 0) || 1; let a0 = -Math.PI / 2;
      const cols = ['#f4a259', '#5b8e7d', '#bc4b51', '#3b6bb5', '#8e7cc3', '#d9a441'];
      data.forEach((d, i) => {
        const a1 = a0 + d.v / tot * Math.PI * 2;
        s += `<path d="M150,120 L${150 + 70 * Math.cos(a0)},${120 + 70 * Math.sin(a0)} A70,70 0 ${a1 - a0 > Math.PI ? 1 : 0},1 ${150 + 70 * Math.cos(a1)},${120 + 70 * Math.sin(a1)} z" fill="${cols[i % 6]}" stroke="#fff"/>`;
        const am = (a0 + a1) / 2; s += T(150 + 92 * Math.cos(am), 120 + 92 * Math.sin(am) + 4, d.label + ' ' + d.v + (fig.unit || ''), { size: 10 });
        a0 = a1;
      });
      return s;
    }
    const maxV = Math.max(...data.map(d => d.v)) || 1, bw = Math.min(40, 220 / data.length - 8);
    s += L(35, 200, 275, 200, { arrow: 1 }) + L(35, 200, 35, 25, { arrow: 1 });
    data.forEach((d, i) => {
      const x = 50 + i * (220 / data.length) + (220 / data.length - bw) / 2, h = d.v / maxV * 160;
      if (fig.chart === 'line') { /* handled below */ }
      else { s += `<rect x="${x}" y="${200 - h}" width="${bw}" height="${h}" fill="#f4a259" stroke="#c98038"/>` + T(x + bw / 2, 196 - h, d.v, { size: 10 }) + T(x + bw / 2, 214, d.label, { size: 10 }); }
    });
    if (fig.chart === 'line') {
      let dAttr = '';
      data.forEach((d, i) => { const x = 50 + i * (220 / Math.max(1, data.length - 1 || 1)), y = 200 - d.v / maxV * 160; dAttr += (i ? 'L' : 'M') + x + ',' + y + ' '; s += DOT(x, y) + T(x, y - 8, d.v, { size: 10 }) + T(x, 214, d.label, { size: 10 }); });
      s += `<path d="${dAttr}" fill="none" stroke="#3b6bb5" stroke-width="1.8"/>`;
    }
    if (fig.unit) s += T(270, 40, '单位:' + fig.unit, { size: 9, anchor: 'end', fill: '#888' });
    return s;
  }
  if (fig.type === 'timeline') {
    const evs = (fig.events || []).filter(e => num(e.x)); if (!evs.length) return '';
    let s = L(20, 120, 285, 120, { arrow: 1, w: 2 });
    evs.forEach((e, i) => {
      const up = i % 2 === 0;
      s += DOT(e.x, 120) + L(e.x, 120, e.x, up ? 84 : 156, { w: 1 });
      s += T(e.x, up ? 76 : 170, e.label || '', { bold: 1, size: 11, fill: '#1F4E79' });
      if (e.note) s += T(e.x, up ? 62 : 184, e.note, { size: 10, fill: '#555' });
    });
    return s;
  }
  return '';
}
function norm(x, y) { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; }
// v5.0：题干图引用词识别（与后端 server.js FIG_REF_RE 保持一致）——用于判断"有如图却无图"的高危状态
const FIG_REF_RE = /(如图|下图|上图|图中|如图所示|见图|读图|识图|右图|左图)/;
// 题目卡片里的图形块
// v5.0 关键修复：原实现在SVG 渲染失败时用 setTimeout **静默** 调用 useTextAlt 偷偷把题干换成文字版，
//   用户完全无感，只觉得"图怎么不见了" —— 这是"平台里不显示图"的直接观感原因。
//   现改为：永不偷换题干。三种状态显式呈现（有图 / 有图但渲染失败 / 无图但有文字版），并提供补图入口。
function figureBlock(v) {
  const hasAlt = !!(v.textAlt && String(v.textAlt).trim());
  const altBtn = hasAlt ? `<a href="javascript:void(0)" onclick="useTextAlt('${v.vid}')">改用文字版题干</a>` : '';
  const regenBtn = `<a href="javascript:void(0)" onclick="regenFigure('${v.vid}')">为这道题重新生成配图</a>`;
  const refWord = FIG_REF_RE.test(v.content || '');
  const warn = Array.isArray(v.figWarn) && v.figWarn.length
    ? `<div style="margin-top:8px;padding:5px 9px;background:#fff7e6;border:1px solid #f0c36d;border-radius:6px;font-size:12px;color:#9a6a00;line-height:1.6">⚠ 图形可能有误（${esc(String(v.figWarn[0]))}），请结合题干文字判断 ｜ ${altBtn ? altBtn + ' ｜ ' : ''}${regenBtn}</div>`
    : '';
  const svg = v.figure ? figSvg(v.figure) : '';
  if (svg) return warn + `<div style="margin-top:${warn ? 4 : 8}px;cursor:zoom-in" title="点击放大图形" onclick="maxFigure('${v.vid}')">${svg}</div>`;
  // ① 有 figure 但渲染失败 → 题干保持原样（绝不偷换），明确告知 + 补图按钮
  if (v.figure) return warn + `<div style="margin-top:8px;padding:6px 10px;background:#fff4f4;border:1px solid #e8a0a0;border-radius:6px;font-size:12px;color:#a33;line-height:1.7">⚠️ 图形无法渲染（图形数据异常），<b>题干保持原样未改动</b>。${altBtn ? altBtn + ' ｜ ' : ''}${regenBtn}</div>`;
  // ② 无 figure 但有 textAlt → 告知可补图
  if (hasAlt) return warn + `<div style="margin-top:8px;padding:5px 9px;background:#eef4fd;border:1px solid #b8cdea;border-radius:6px;font-size:12px;color:#3b6bb5">🖼 本题暂无配图（可先按文字版作答）｜ ${regenBtn}</div>`;
  // ③ 无 figure 无 textAlt，但题干提到「如图」→ 红色警示（这才是真问题）
  if (refWord) return `<div style="margin-top:8px;padding:6px 10px;background:#fff4f4;border:1px solid #e8a0a0;border-radius:6px;font-size:12px;color:#a33;line-height:1.7">⚠️ 题干提到"如图"但既无图形也无文字版说明，建议重新生成配图 ｜ ${regenBtn}</div>`;
  return warn;
}
window.maxFigure = vid => {
  const v = findVar(vid); if (!v || !v.figure) return;
  const svg = figSvg(v.figure, 1.9);
  if (svg) openModal(`<button class="modal-close" onclick="closeModal()">×</button><h2>🔍 图形放大</h2><div style="text-align:center">${svg}</div>`);
};
window.retryFigure = vid => {
  const el = $('#vfig-' + vid); const v = findVar(vid); if (!el || !v) return;
  el.innerHTML = figureBlock(v);
  if (!figSvg(v.figure || {})) toast('图形数据仍无法渲染，可点上方「为这道题重新生成配图」让 AI 重出一份', 'err');
};
// v5.0 新增：为单道题重新生成配图（调 POST /api/variants/figure，只重出图不重出题）
window.regenFigure = async vid => {
  const v = findVar(vid); if (!v) return;
  let qid = '';
  for (const q of (S.data.questions || [])) if ((q.variants || []).some(x => x.vid === vid)) { qid = q.id; break; }
  if (!qid) return toast('找不到这道题所属的错题', 'err');
  const el = $('#vfig-' + vid);
  const old = el ? el.innerHTML : '';
  if (el) el.innerHTML = '<div style="font-size:12.5px;color:var(--ink-2)">🎨 正在为这道题重新生成配图…（约 10-40 秒）</div>';
  try {
    const r = await api('/api/variants/figure', 'POST', { id: qid, vid, force: true });
    if (r.noKey) { if (el) el.innerHTML = old; return toast('未配置WorkBuddy AI Key，请家长在教练室配置', 'err'); }
    if (!r.ok) {
      if (el) el.innerHTML = old;
      const wait = r.failKind === 'limit' ? `（约 ${Math.ceil((r.retryAfterMs || 60000) / 1000)} 秒后可再试）` : '';
      return toast('配图生成失败：' + (r.error || '未知错误') + wait, 'err');
    }
    if (r.figure) v.figure = r.figure;
    if (r.textAlt) v.textAlt = r.textAlt;
    v.figWarn = r.figWarn || [];
    if (el) el.innerHTML = figureBlock(v);
    toast(r.skipped ? '这道题已有有效图形，未重复生成' : '已为这道题重新生成配图', 'ok');
  } catch (e) { if (el) el.innerHTML = old; toast('配图生成失败：' + e.message, 'err'); }
};
// v5.0：切换文字版题干前先存原题干，并提供「切回原题干」——原实现不可逆，且是静默调用
window.useTextAlt = (vid, quiet) => {
  const v = findVar(vid); if (!v || !v.textAlt) return;
  if (v.__origContent === undefined) v.__origContent = v.content;
  const body = $('#vc-' + vid + ' .v-body');
  if (body) { body.innerHTML = esc(v.textAlt).replace(/\n/g, '<br>'); if (!quiet) toast('已切换为文字版题干', 'ok'); }
  const fe = $('#vfig-' + vid);
  if (fe) fe.innerHTML = figureBlock(v) + `<div style="margin-top:6px;font-size:11.5px;color:var(--ink-2)">当前显示文字版题干 ｜ <a href="javascript:void(0)" onclick="restoreVariantContent('${vid}')">切回原题干</a></div>`;
};
window.restoreVariantContent = vid => {
  const v = findVar(vid); if (!v || v.__origContent === undefined) return;
  const body = $('#vc-' + vid + ' .v-body');
  if (body) body.innerHTML = richText(v.__origContent);
  const fe = $('#vfig-' + vid); if (fe) fe.innerHTML = figureBlock(v);
  toast('已切回原题干', 'ok');
};
function findVar(vid) {
  for (const q of (S.data.questions || [])) { const v = (q.variants || []).find(x => x.vid === vid); if (v) return v; }
  return null;
}

// =====================================================
// 全局图片放大预览 Lightbox（v2.2 BUG-4：所有已上传图片缩略图统一接入）
// 能力：高清原图、滚轮/双指缩放、拖动平移、多图切换+计数、ESC/✕/遮罩关闭、
//       原位「删除重传 / 替换」（删除前确认 + 可撤销）、加载失败重试、移动端适配
// =====================================================
let LB = null; // { imgs, idx, scale, tx, ty, rot, fine, flip, onDelete, onReplace, onRestore, onRotate, lastDeleted }
function lbEnsure() {
  let ov = $('#lb-overlay');
  if (ov) return ov;
  ov = document.createElement('div');
  ov.id = 'lb-overlay';
  ov.innerHTML = `
    <div class="lb-top">
      <span id="lb-count" class="lb-count"></span>
      <span class="lb-acts">
        <button class="lb-btn" id="lb-zoom-out" title="缩小">➖</button>
        <button class="lb-btn" id="lb-zoom-reset" title="还原 1:1">1:1</button>
        <button class="lb-btn" id="lb-zoom-in" title="放大">➕</button>
        <button class="lb-btn" id="lb-rot-l" title="向左转 90°">↺ 90°</button>
        <button class="lb-btn" id="lb-rot-r" title="向右转 90°">↻ 90°</button>
        <button class="lb-btn" id="lb-flip" title="水平翻转">⇋ 翻转</button>
        <button class="lb-btn" id="lb-save-rot" title="把当前角度保存到这张图">💾 保存角度</button>
        <button class="lb-btn danger" id="lb-replace" title="替换这张">🔁 替换</button>
        <button class="lb-btn danger" id="lb-del" title="删除重传">🗑️ 删除重传</button>
        <button class="lb-btn" id="lb-close" title="关闭 (ESC)">✕</button>
      </span>
    </div>
    <div class="lb-angle" id="lb-angle">
      <span style="font-size:12px;opacity:.85">角度微调</span>
      <input type="range" id="lb-fine" min="-180" max="180" step="1" value="0">
      <span id="lb-fine-val" style="font-size:12px;width:44px;text-align:right">0°</span>
      <button class="lb-btn" id="lb-rot-reset" title="角度归零">重置</button>
    </div>
    <div class="lb-stage" id="lb-stage"><div class="lb-loading" id="lb-loading">加载中…</div><img id="lb-img" draggable="false"></div>
    <button class="lb-nav prev" id="lb-prev">‹</button>
    <button class="lb-nav next" id="lb-next">›</button>
    <div class="lb-undo" id="lb-undo" style="display:none">已删除 1 张 <button class="lb-btn" id="lb-undo-btn">↩️ 撤销</button></div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', e => { if (e.target === ov || e.target.id === 'lb-stage') closeLightbox(); });
  $('#lb-close').onclick = closeLightbox;
  $('#lb-prev').onclick = e => { e.stopPropagation(); lbNav(-1); };
  $('#lb-next').onclick = e => { e.stopPropagation(); lbNav(1); };
  $('#lb-zoom-in').onclick = e => { e.stopPropagation(); lbZoom(0.3); };
  $('#lb-zoom-out').onclick = e => { e.stopPropagation(); lbZoom(-0.3); };
  $('#lb-zoom-reset').onclick = e => { e.stopPropagation(); if (LB) { LB.scale = 1; LB.tx = 0; LB.ty = 0; lbApply(); } };
  $('#lb-del').onclick = e => { e.stopPropagation(); lbDelete(); };
  $('#lb-replace').onclick = e => { e.stopPropagation(); lbReplace(); };
  $('#lb-undo-btn').onclick = e => { e.stopPropagation(); lbUndo(); };
  $('#lb-rot-l').onclick = e => { e.stopPropagation(); lbRotate(-90); };
  $('#lb-rot-r').onclick = e => { e.stopPropagation(); lbRotate(90); };
  $('#lb-flip').onclick = e => { e.stopPropagation(); if (LB) { LB.flip = !LB.flip; lbApply(); } };
  $('#lb-rot-reset').onclick = e => { e.stopPropagation(); if (LB) { LB.rot = 0; LB.fine = 0; LB.flip = false; const f = $('#lb-fine'); if (f) f.value = 0; const v = $('#lb-fine-val'); if (v) v.textContent = '0°'; lbApply(); } };
  $('#lb-save-rot').onclick = e => { e.stopPropagation(); lbSaveRotate(); };
  const _fine = $('#lb-fine');
  if (_fine) _fine.oninput = () => {
    if (!LB) return;
    LB.fine = +_fine.value;
    const v = $('#lb-fine-val'); if (v) v.textContent = _fine.value + '°';
    lbApply();
  };
  document.addEventListener('keydown', e => {
    if (!LB) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') lbNav(-1);
    if (e.key === 'ArrowRight') lbNav(1);
  });
  // 滚轮缩放 + 拖动平移
  const stage = () => $('#lb-stage');
  ov.addEventListener('wheel', e => { if (!LB) return; e.preventDefault(); lbZoom(e.deltaY < 0 ? 0.15 : -0.15); }, { passive: false });
  let drag = null;
  ov.addEventListener('mousedown', e => { if (!LB || e.target.id !== 'lb-img') return; drag = { x: e.clientX - LB.tx, y: e.clientY - LB.ty }; });
  window.addEventListener('mousemove', e => { if (drag && LB) { LB.tx = e.clientX - drag.x; LB.ty = e.clientY - drag.y; lbApply(); } });
  window.addEventListener('mouseup', () => { drag = null; });
  // 触屏：单指平移 / 双指捏合缩放
  let t0 = null, pinch0 = null;
  ov.addEventListener('touchstart', e => {
    if (!LB) return;
    if (e.touches.length === 1) t0 = { x: e.touches[0].clientX - LB.tx, y: e.touches[0].clientY - LB.ty };
    if (e.touches.length === 2) { const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); pinch0 = { d, s: LB.scale }; }
  }, { passive: true });
  ov.addEventListener('touchmove', e => {
    if (!LB) return;
    if (e.touches.length === 1 && t0 && LB.scale > 1) { LB.tx = e.touches[0].clientX - t0.x; LB.ty = e.touches[0].clientY - t0.y; lbApply(); }
    if (e.touches.length === 2 && pinch0) { const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); LB.scale = Math.min(6, Math.max(0.5, pinch0.s * d / pinch0.d)); lbApply(); }
    e.preventDefault();
  }, { passive: false });
  ov.addEventListener('touchend', () => { t0 = null; pinch0 = null; });
  return ov;
}
function lbZoom(d) { if (!LB) return; LB.scale = Math.min(6, Math.max(0.5, LB.scale + d)); lbApply(); }
// 2026-12-03 新增：题目照片常被斜拍/竖拍，原有查看器只能缩放拖动、无法转正 —— 补旋转与翻转
function lbRotate(d) {
  if (!LB) return;
  LB.rot = ((LB.rot || 0) + d) % 360;
  lbApply();
}
function lbApply() {
  const img = $('#lb-img'); if (!img || !LB) return;
  const deg = (LB.rot || 0) + (LB.fine || 0);
  img.style.transform = `translate(${LB.tx}px,${LB.ty}px) scale(${LB.scale}) rotate(${deg}deg)` + (LB.flip ? ' scaleX(-1)' : '');
  img.style.cursor = LB.scale > 1 ? 'grab' : 'zoom-in';
  const sv = $('#lb-fine-val'); if (sv) sv.textContent = String(LB.fine || 0) + '°';
}
// 把当前旋转/翻转结果烧进图片本身（仅当调用方提供 onRotate 时才允许保存）
async function lbSaveRotate() {
  if (!LB) return;
  if (typeof LB.onRotate !== 'function') return toast('当前场景只做预览，不支持保存角度', 'err');
  const deg = (LB.rot || 0) + (LB.fine || 0);
  if (!deg && !LB.flip) return toast('当前没有需要保存的角度', 'err');
  try {
    const url = await rotateDataUrl(LB.imgs[LB.idx], deg, LB.flip);
    LB.onRotate(LB.idx, url);
    LB.imgs[LB.idx] = url;
    LB.rot = 0; LB.fine = 0; LB.flip = false;
    const f = $('#lb-fine'); if (f) f.value = 0;
    lbShow();
    toast('已保存旋转角度', 'ok');
  } catch (e) { toast('保存失败：' + e.message, 'err'); }
}
function lbShow() {
  if (!LB) return;
  const img = $('#lb-img'), loading = $('#lb-loading'), n = LB.imgs.length;
  $('#lb-count').textContent = n > 1 ? `第 ${LB.idx + 1} / ${n} 张` : '共 1 张';
  $('#lb-prev').style.display = n > 1 ? 'flex' : 'none';
  $('#lb-next').style.display = n > 1 ? 'flex' : 'none';
  const editable = typeof LB.onDelete === 'function';
  $('#lb-del').style.display = editable ? '' : 'none';
  $('#lb-replace').style.display = typeof LB.onReplace === 'function' ? '' : 'none';
  loading.style.display = ''; loading.textContent = '加载中…';
  img.style.opacity = 0;
  img.onload = () => { loading.style.display = 'none'; img.style.opacity = 1; };
  img.onerror = () => { loading.style.display = ''; loading.innerHTML = '⚠️ 图片加载失败，<a href="javascript:void(0)" onclick="lbShow()" style="color:#fff;text-decoration:underline">点击重试</a>'; };
  img.src = LB.imgs[LB.idx];
  LB.scale = 1; LB.tx = 0; LB.ty = 0; LB.rot = 0; LB.fine = 0; LB.flip = false;
  const _f = $('#lb-fine'); if (_f) _f.value = 0;
  lbApply();
}
function lbNav(d) { if (!LB || LB.imgs.length < 2) return; LB.idx = (LB.idx + d + LB.imgs.length) % LB.imgs.length; lbShow(); }
function lbDelete() {
  if (!LB || typeof LB.onDelete !== 'function') return;
  if (!confirm('确认删除这张图片并重传吗？（可在删除后点「撤销」恢复）')) return;
  LB.lastDeleted = { idx: LB.idx, src: LB.imgs[LB.idx] };
  const newImgs = LB.onDelete(LB.idx);
  LB.imgs = Array.isArray(newImgs) ? newImgs : LB.imgs.filter((_, i) => i !== LB.idx);
  $('#lb-undo').style.display = '';
  if (!LB.imgs.length) { closeLightbox(); return; }
  LB.idx = Math.min(LB.idx, LB.imgs.length - 1);
  lbShow();
}
function lbUndo() {
  if (!LB || !LB.lastDeleted) return;
  const { idx, src } = LB.lastDeleted; LB.lastDeleted = null;
  if (typeof LB.onRestore === 'function') LB.onRestore(idx, src);
  LB.imgs.splice(Math.min(idx, LB.imgs.length), 0, src);
  LB.idx = Math.min(idx, LB.imgs.length - 1);
  $('#lb-undo').style.display = 'none';
  lbShow();
}
function lbReplace() {
  if (!LB || typeof LB.onReplace !== 'function') return;
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', 'environment');
  inp.onchange = () => {
    const f = inp.files && inp.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const sc = Math.min(1, 1400 / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = img.width * sc; cv.height = img.height * sc;
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        const url = cv.toDataURL('image/jpeg', 0.82);
        LB.onReplace(LB.idx, url);
        LB.imgs[LB.idx] = url;
        lbShow(); toast('已替换图片', 'ok');
      };
      img.src = r.result;
    };
    r.readAsDataURL(f);
  };
  inp.click();
}
window.openLightbox = (imgs, idx, opts) => {
  const list = (imgs || []).filter(Boolean);
  if (!list.length) return toast('没有可预览的图片', 'err');
  lbEnsure();
  LB = { imgs: list.slice(), idx: Math.min(idx || 0, list.length - 1), scale: 1, tx: 0, ty: 0, rot: 0, fine: 0, flip: false, onDelete: opts && opts.onDelete, onReplace: opts && opts.onReplace, onRestore: opts && opts.onRestore, onRotate: opts && opts.onRotate, lastDeleted: null };
  const _sg = $('#lb-save-rot'); if (_sg) _sg.style.display = (opts && typeof opts.onRotate === 'function') ? '' : 'none';
  $('#lb-undo').style.display = 'none';
  $('#lb-overlay').style.display = 'flex';
  document.body.style.overflow = 'hidden';
  lbShow();
  // 首次使用引导提示（只出现一次）
  if (!localStorage.getItem('tp_lb_hint')) { localStorage.setItem('tp_lb_hint', '1'); setTimeout(() => toast('💡 滚轮/双指可缩放，拖动查看细节，ESC 关闭', 'ok'), 300); }
};
window.closeLightbox = () => {
  const ov = $('#lb-overlay'); if (ov) ov.style.display = 'none';
  document.body.style.overflow = '';
  LB = null;
};
window.lbShow = lbShow;

// 单道变式题卡片（v3：渲染统一走 richText 管线——HTML 转义 + 本地 LaTeX 转换，绝不空白）
// v3.1：选择题选项内容完整性前端校验（与服务端 validateVariant ⑧b 同构）——四个选项标记须齐全
function choiceOptionsIncomplete(c) {
  c = c || '';
  for (const L of ['A', 'B', 'C', 'D']) {
    if (!new RegExp('(?:^|[\\s（(．。,)）>，,])' + L + '[.、．)）]').test(c)) return true;
  }
  return false;
}
function variantCardHtml(q, v) {
  const optWarn = v.answerKey && choiceOptionsIncomplete(v.content)
    ? '<span class="tag red">⚠️ 选项内容缺失，建议点「换一批」重出</span>' : '';
  // v5.0：验算未通过但保留的题（答案已清空走 AI 判定兜底）——必须显著提示，否则学生拿到错答案
  const verifyWarn = v.verifyWarn
    ? `<span class="tag red" title="${esc(v.verifyWarn)}">⚠️ 答案待复核，请对照原题自查</span>` : '';
  return `
    <div class="var-card" style="cursor:default" id="vc-${v.vid}">
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:6px">
        <span class="tag ${LV_COLOR[v.level] || 'grey'}">🎚️ ${esc(v.level)}</span>
        <span class="tag grey">考点：${esc(q.knowledgePoint)}</span>
        <span class="tag blue">${esc(v.badge || 'AI 生成 · 仿真题')}</span>
        ${optWarn}
        ${verifyWarn}
      </div>
      <div class="v-body" style="font-size:13.5px;line-height:1.9;color:var(--ink)">${richText(v.content)}</div>
      <div class="v-fig" id="vfig-${v.vid}">${figureBlock(v)}</div>
      <div style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--line);font-size:13px;line-height:1.9">
        ✅ <b>答案：</b>${v.answerKey ? '<b>' + esc(v.answerKey) + '</b>。' : (v.exactAnswer ? '<b>' + esc(v.exactAnswer) + '</b>。' : '（见解析）')}
        ${v.answer ? `<div style="margin-top:2px"><b>解析：</b>${richText(v.answer)}</div>` : ''}
        ${v.echo ? `<div style="margin-top:4px;color:var(--peach-d)">🔗 <b>错因回扣：</b>${esc(v.echo)}</div>` : ''}
        ${v.source ? `<div style="margin-top:4px;color:var(--ink-2)">📚 <b>题目来源：</b>${esc(v.source)}</div>` : ''}
        ${v.accuracy ? `<div style="color:var(--ink-2)">🎯 <b>正确度：</b>${esc(v.accuracy)}</div>` : ''}
        <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap" class="no-print">
          <button class="btn ghost sm" onclick="addVariant('${q.id}','${v.vid}')">📥 加入错题铺</button>
          <button class="btn ghost sm" onclick="delVariant('${q.id}','${v.vid}')">🗑️ 删除这条</button>
        </div>
      </div>
    </div>`;
}
function variantListHtml(q) {
  return (q.variants || []).map(v => variantCardHtml(q, v)).join('');
}
window.pickOption = (vid, L) => {
  $$(`.va-opt[data-v="${vid}"]`).forEach(b => b.classList.toggle('on', b.dataset.l === L && !b.classList.contains('on')));
};
window.toggleVarAns = vid => {
  const a = $('#va-ans-' + vid);
  if (a) a.style.display = a.style.display === 'none' ? 'block' : 'none';
};
window.submitVariant = async (qid, vid, isChoice) => {
  let ua;
  if (isChoice) {
    const sel = $(`.va-opt[data-v="${vid}"].on`);
    if (!sel) return toast('请先选择一个选项', 'err');
    ua = sel.dataset.l;
  } else {
    ua = (($('#va-in-' + vid) || {}).value || '').trim();
    if (!ua) return toast('请先写下你的答案', 'err');
  }
  const box = $('#va-judge-' + vid);
  box.innerHTML = '<span style="font-size:12.5px;color:var(--ink-2)">🤖 判定中…</span>';
  try {
    const r = await api('/api/variants/judge', 'POST', { id: qid, vid, userAnswer: ua });
    if (r.noKey) { box.innerHTML = ''; return toast('未配置WorkBuddy AI Key，请家长在教练室配置', 'err'); }
    if (!r.ok) throw new Error(r.error || '判定失败');
    box.innerHTML = `<span class="tag ${r.correct ? 'green' : 'red'}" style="font-size:13px">${r.correct ? '✅ 回答正确' : '❌ 答错了'}</span> <span style="font-size:12.5px">${esc(r.comment || '')}</span>`;
    $('#va-ans-' + vid).style.display = 'block';
    const q = findQ(qid);
    const pr = await api('/api/practice', 'POST', { qid, vid, correct: r.correct });
    (S.data.practice = S.data.practice || []).push({ kp: q.knowledgePoint, correct: r.correct, vid });
    refreshVarStats(qid);
    if (r.correct && pr.passed) toast('🎉 连续答对 3 道，「' + q.knowledgePoint + '」考点过关！', 'ok');
    else if (!r.correct) toast('答错了，对照解析后可点「📥 加入错题铺」', 'err');
  } catch (e) {
    box.innerHTML = `<span style="font-size:12.5px;color:var(--red)">判定失败：${esc(e.message)} <a href="javascript:void(0)" onclick="submitVariant('${qid}','${vid}',${isChoice})">重试</a></span>`;
  }
};
function refreshVarStats(qid) {
  const st = $('#var-stats'); if (!st) return;
  const q = findQ(qid); if (!q) return;
  const p = practiceStats(q);
  st.className = 'tag ' + (p.streak >= 3 ? 'green' : 'grey');
  st.textContent = `本考点已练 ${p.total} 题 · 正确率 ${p.rate}% · 连对 ${p.streak}${p.streak >= 3 ? ' 🎉已过关' : ''}`;
}
window.addVariant = async (qid, vid) => {
  const q = findQ(qid); const v = (q.variants || []).find(x => x.vid === vid); if (!v) return;
  await api('/api/questions', 'POST', {
    subject: q.subject, qtype: q.qtype, content: '【举一反三·' + v.level + '】' + v.content,
    answer: ((v.answerKey || v.exactAnswer) ? (v.answerKey || v.exactAnswer) + '。' : '') + v.answer,
    knowledgePoint: q.knowledgePoint, errorCause: q.errorCause, difficulty: q.difficulty,
    source: '举一反三', exam: q.exam, points: q.points, userId: q.userId
  });
  await reloadContext();
  toast('已入铺！它会出现在复习队列', 'ok');
};
window.markVariantOk = async (qid, vid) => {
  const q = findQ(qid);
  const pr = await api('/api/practice', 'POST', { qid, vid, correct: true });
  (S.data.practice = S.data.practice || []).push({ kp: q.knowledgePoint, correct: true, vid });
  refreshVarStats(qid);
  toast(pr.passed ? '🎉 连续答对 3 道，「' + q.knowledgePoint + '」考点过关！' : '已标记掌握（连对 ' + pr.streak + ' 道，满 3 道过关）', 'ok');
};
// v2.4：删除单条练习题（历史出错题目的清理入口，仅删这一条，不影响其他题目与讲解记录）
window.delVariant = async (qid, vid) => {
  if (!confirm('确认删除这条练习题吗？删除后不可恢复；该题的讲解记录与其他练习题不受影响。')) return;
  try {
    const r = await api('/api/variants/delete', 'POST', { id: qid, vid });
    if (!r.ok) throw new Error(r.error || '删除失败');
    const q = findQ(qid);
    if (q) q.variants = (q.variants || []).filter(x => x.vid !== vid);
    const el = document.getElementById('vc-' + vid);
    if (el) el.remove();
    refreshVarStats(qid);
    toast('已删除这条练习题', 'ok');
  } catch (e) { toast('删除失败：' + e.message, 'err'); }
};
// v3 N2 提速：3 道题并行请求、逐题生成逐题显示（首题可见时间 ≈ 单题耗时），每题独立降级链与失败重试
const VAR_LEVELS = ['基础巩固', '变式提升', '综合拓展'];
window.genVariants = async (qid, count, btn) => {
  const q = findQ(qid); if (!q) return;
  if (btn) { btn.disabled = true; }
  const existing = (q.variants || []).length;
  // count=1：单题追加（级别自动轮转）；count=3：并行出 基础巩固/变式提升/综合拓展 各一道
  const levels = count === 1 ? [VAR_LEVELS[existing % 3]] : VAR_LEVELS.slice(0, 3);
  const list = $('#variant-list');
  if (count === 1) {
    // 单题：临时骨架 → 完成后替换
    const sk = document.createElement('div');
    sk.className = 'var-card var-skel';
    sk.innerHTML = skelHtml(1, 1, levels[0]);
    if (list) list.appendChild(sk);
    const t0 = Date.now();
    try {
      const r = await variantPostWithRetry(qid, levels[0], sk);
      if (r.noKey) { sk.remove(); if (btn) btn.disabled = false; return toast('未配置WorkBuddy AI Key，请家长在教练室配置', 'err'); }      if (!r.ok || !r.variants || !r.variants.length) throw new Error(r.error || '生成失败');
      q.variants = (q.variants || []).concat(r.variants);
      sk.outerHTML = variantCardHtml(q, r.variants[0]);
      toast('已生成 1 道' + levels[0] + '题（' + Math.round((Date.now() - t0) / 1000) + ' 秒）', 'ok');
    } catch (e) {
      sk.innerHTML = `<div style="font-size:12.5px;color:var(--red)">这道题生成失败：${esc(e.message)} <a href="javascript:void(0)" onclick="this.closest('.var-card').remove();genVariants('${qid}',1)">重试</a></div>`;
    }
    if (btn) btn.disabled = false;
    return;
  }
  // 3 题并行：先铺 3 张骨架卡（显示逐题状态与已用时间），每道题就绪即替换
  if (btn) btn.textContent = '🤖 AI 并行出题中…';
  // v5.0 修复：原先此处漏解构 total → L totoast 引用未定义变量抛 ReferenceError（toast 不显示、按钮永久卡死）
  const { okCnt, total, vids, failed } = await runVariantParallel(qid, levels, { containerSel: '#variant-list', slotPrefix: 'vsk-' });
  if (vids && vids.length) VAR_BATCH[qid] = vids;   // v4.0：记住本次批次
  // 批次完成：重建整个区块（恢复按钮区/空态），保留已生成的题
  $('#variants').innerHTML = variantsHtml(findQ(qid));
  if (btn) { btn.disabled = false; btn.textContent = '🔄 换一批（3 道）'; }
  if (okCnt === 3) toast('已生成 3/3 道仿真题（共 ' + total + ' 秒），做完点「提交作答」', 'ok');
  else if (okCnt > 0) toast('已生成 ' + okCnt + '/3 道（第 ' + (failed || []).map(i => i + 1).join('、') + ' 题自动补齐 3 轮仍失败，可单独重试），共 ' + total + ' 秒', 'ok');
  else toast('3 道题均生成失败，请点「重试」再来一次', 'err');
};
// v3.1：3 题并行生成公共函数（详情页 genVariants 与错题卡直达出题 genVariantsFromCard 共用）
// v5.0：3 轮自动补齐（退避 0 / 20s / 45s，第3 轮串行），失败槽位不再只显示错误文案等用户手点
// opts: containerSel 容器选择器 / slotPrefix 骨架卡 id 前缀
async function runVariantParallel(qid, levels, opts) {
  const o = opts || {};
  const container = o.containerSel ? $(o.containerSel) : null;
  const prefix = o.slotPrefix || 'vsk-';
  if (container) container.innerHTML = levels.map((lv, i) => `<div class="var-card var-skel" id="${prefix}${i}">${skelHtml(i + 1, 3, lv, prefix)}</div>`).join('');
  const t0 = Date.now();
  const tick = setInterval(() => {
    const s = Math.round((Date.now() - t0) / 1000);
    levels.forEach((lv, i) => { const el = document.getElementById(prefix + i + '-t'); if (el) el.textContent = '已用 ' + s + ' 秒'; });
  }, 1000);
  // v5.0 修复 N2：原代码在 Promise.all 内 vids.push(...) 按"谁先返回谁先入"，
  // 导致 PDF 里三题顺序随机、与「基础巩固/变式提升/综合拓展」标签脱钩。改为按槽位固定索引。
  const slotVid = new Array(levels.length).fill(null);
  const MAX_ROUND = 3;
  const sleep = ms => new Promise(ok => setTimeout(ok, ms));
  for (let round = 0; round < MAX_ROUND; round++) {
    const pending = slotVid.map((v, i) => v ? -1 : i).filter(i => i >= 0);
    if (!pending.length) break;
    // 退避矩阵：轮0 错峰 5s 并行 / 轮1 退避 20s 并行 / 轮2 退避 45s **串行**（避免二次并发打满 TPM）
    const stag = [0, 20000, 45000][round];
    const par = round === 2 ? 1 : pending.length;
    for (let s = 0; s < pending.length; s += par) {
      const group = pending.slice(s, s + par);
      await Promise.all(group.map(async i => {
        const slot = document.getElementById(prefix + i);
        if (round > 0) {
          if (slot) slot.innerHTML = skelHtml(i + 1, 3, levels[i], prefix);
          await sleep(stag + i * 5000);
          if (slot) slot.insertAdjacentHTML('beforeend', `<div style="font-size:12px;color:#9a6a00;margin-top:4px">🔁 第 ${round + 1}/${MAX_ROUND} 次自动补齐中…</div>`);
        } else {
          await sleep(i * 5000);   // 错峰发起，避免同时打满 AI 通道每分钟 token 配额触发 429
        }
        try {
          const r = await variantPostWithRetry(qid, levels[i], slot);
          if (r.noKey) throw new Error('NO_KEY');
          if (!r.ok || !r.variants || !r.variants.length) throw new Error(r.error || '生成失败');
          const qq = findQ(qid);
          qq.variants = (qq.variants || []).concat(r.variants);
          slotVid[i] = r.variants[0].vid;
          if (slot) slot.outerHTML = variantCardHtml(qq, r.variants[0]);
        } catch (e) {
          const msg = e.message === 'NO_KEY' ? '未配置WorkBuddy AI Key，请家长在教练室配置' : e.message;
          if (slot) slot.innerHTML = `<div style="font-size:12.5px;color:var(--red)">第 ${i + 1}/3 题（${levels[i]}）自动补齐 ${MAX_ROUND} 轮仍失败：${esc(msg)} <a href="javascript:void(0)" onclick="retryVariant('${qid}',${i},'${levels[i]}','${prefix}')">单独重试这道题</a></div>`;
        }
      }));
    }
  }
  clearInterval(tick);
  const vids = slotVid.filter(Boolean);
  const failed = levels.map((lv, i) => i).filter(i => !slotVid[i]);
  return { okCnt: vids.length, total: Math.round((Date.now() - t0) / 1000), vids, failed };
}
// v4.0：记录「本次生成」的 3 道题（qid → vids[]），供汇总导出 Word 精确取题，不与历史练习题串
let VAR_BATCH = {};
// v3.1：错题卡直达出题——不进详情页、不走 L1-L5/费曼，浮窗内直接生成 3 道练习题（随时可做）
window.genVariantsFromCard = async qid => {
  const q = findQ(qid); if (!q) return;
  openModal(`<button class="modal-close" onclick="closeModal()">×</button>
    <h2>🤖 举一反三 · 直接出题</h2>
    <div style="font-size:12.5px;color:var(--ink-2);margin-bottom:8px">${SUB_ICON[q.subject] || ''} ${esc(q.subject)} · 考点【${esc(q.knowledgePoint)}】｜ 出题与举一反三相互独立，任何时候都可以直接出题。</div>
    <div id="cv-zone">${VAR_LEVELS.map((lv, i) => `<div class="var-card var-skel" id="cvs-${i}">${skelHtml(i + 1, 3, lv, 'cvs-')}</div>`).join('')}</div>
    <div id="cv-tools" style="display:none;margin-top:12px;text-align:right;border-top:1px dashed var(--line);padding-top:10px">
      <button class="btn" id="cv-pdf-btn" onclick="downloadVariantPdf('${qid}')">📄 汇总下载 PDF（本次 3 道 · 可打印作答）</button>
    </div>
    <div class="modal-foot"><button class="btn grey" onclick="closeModal()">✕ 关闭</button></div>`, 'card|' + qid);
  const { okCnt, total, vids, failed } = await runVariantParallel(qid, VAR_LEVELS.slice(0, 3), { containerSel: '#cv-zone', slotPrefix: 'cvs-' });
  if (vids && vids.length) VAR_BATCH[qid] = vids;   // v4.0：记住本次批次
  const tools = $('#cv-tools');
  if (tools && okCnt) tools.style.display = 'block';
  // v5.0：按钮文案与实际题数保持一致（不再硬编码"3道"却只导出 2 道）
  const pb = $('#cv-pdf-btn');
  if (pb && okCnt && okCnt !== 3) pb.textContent = '📄 汇总下载 PDF（本次 ' + okCnt + ' 道 · 可打印作答）';
  if (okCnt === 3) toast('已生成 3/3 道练习题（共 ' + total + ' 秒），可直接作答或汇总下载 PDF', 'ok');
  else if (okCnt > 0) toast('已生成 ' + okCnt + '/3 道（第 ' + (failed || []).map(i => i + 1).join('、') + ' 题自动补齐 3 轮仍失败，可单独重试），共 ' + total + ' 秒', 'ok');
  else toast('3 道题均生成失败，请关闭后重新出题', 'err');
};
// v4.2：把「本次生成」的 3 道练习题汇总导出为【单页 A4 PDF】——只含题干+配图（不含答案/解析/错因回扣），
// 每题下方留空白作答区，打印后可直接做题。取题：优先 VAR_BATCH 本批次 vid，无记录回落最近 3 条。
const JSPDF_CDNS = [
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://unpkg.com/jspdf@2.5.1/dist/jspdf.umd.min.js'
];
const H2C_CDNS = [
  'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  'https://unpkg.com/html2canvas@1.4.1/dist/html2canvas.min.js'
];
function loadCdnGlobal(list, globalName, localPath) {
  return new Promise((res, rej) => {
    if (window[globalName]) return res(window[globalName]);
    // v5.0：本地 vendor 排最前（国内 CDN 极不可靠，原实现无超时 → 点按钮后永久无响应）
    const chain = localPath ? [localPath].concat(list) : list.slice();
    const t0 = Date.now(), budget = 20000;
    let i = 0, done = false;
    const fin = (fn, arg) => { if (done) return; done = true; fn(arg); };
    const fail = m => fin(rej, new Error(m + '（已尝试 ' + chain.length + ' 个源）:' + globalName));
    const next = () => {
      if (done) return;
      if (Date.now() - t0 > budget) return fail('CDN 加载超时');
      if (i >= chain.length) return fail('CDN 全部加载失败');
      const s = document.createElement('script');
      const to = setTimeout(() => { s.onload = s.onerror = null; s.remove(); next(); }, 8000);  // 单源 8s 上限
      s.onload = () => { clearTimeout(to); window[globalName] ? fin(res, window[globalName]) : next(); };
      s.onerror = () => { clearTimeout(to); s.remove(); next(); };
      s.src = chain[i++]; s.async = true;
      document.head.appendChild(s);
    };
    next();
  });
}
// v5.0 新增：PDF/打印前的"渲染就绪"等待
//   原实现 appendChild 后立刻调 html2canvas，<img> 未解码 → 图片空白；中文字体未就绪 → 块高测量不准
async function svgsDecoded(root) {
  // ① 字体就绪（否则中文宽度测量错误 → 分页高度不准）；保险 2s 上限，不无限等
  const fonts = (document.fonts && document.fonts.ready) ? document.fonts.ready : null;
  if (fonts) await Promise.race([fonts, new Promise(r => setTimeout(r, 2000))]);
  // ② 内联 SVG：强制 layout，确保 marker/path/label 全部解析
  Array.prototype.forEach.call(root.querySelectorAll('svg'), s => { try { s.getBoundingClientRect(); } catch (e) {} });
  // ③ <img>：逐个 load + decode（覆盖 base64 dataURL 题图）
  const imgs = Array.prototype.slice.call(root.querySelectorAll('img'));
  await Promise.all(imgs.map(img => {
    if (img.complete && img.naturalWidth) return img.decode ? img.decode().catch(() => {}) : Promise.resolve();
    return new Promise(res => {
      img.addEventListener('load', () => { if (img.decode) img.decode().catch(() => {}); res(); }, { once: true });
      img.addEventListener('error', res, { once: true });
    });
  }));
  // ④ 两帧，确保布局稳定
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
}
// v5.0：把「本次生成」的练习题汇总导出为【多页自适应 PDF】——只含题干+配图（不含答案/解析/错因回扣），
//   每题下方留空白作答区，打印后可直接做题。
//   ★ 关键修复：原实现固定 height:1123px + 每题 flex:1 + overflow:hidden，题目与图被**静默裁切**
//     （这是"下载的 PDF 有时只有两道题"的唯一直接原因）。现改为块级自适应分页。
window.downloadVariantPdf = async qid => {
  const q = findQ(qid);
  const all = q ? (q.variants || []) : [];
  const batchIds = (VAR_BATCH[qid] || []).filter(Boolean);
  let vs = batchIds.length ? batchIds.map(vid => all.find(v => v.vid === vid)).filter(Boolean) : [];
  let fellBack = false;
  if (!vs.length) { vs = all.slice(-3); fellBack = true; }   // 仅在完全无批次记录时回落
  if (!vs.length) return toast('还没有可导出的练习题', 'err');
  const title = q.subject + '·' + q.knowledgePoint + ' 举一反三练习（' + vs.length + '道）';
  const PAGE_W = 210, PAGE_H = 297, MARGIN = 13;
  const CW = PAGE_W - MARGIN * 2, CH = PAGE_H - MARGIN * 2, SCALE = 2;
  // 离屏流容器：按内容自然高度延展（不设固定 height、不用 flex:1、不用 overflow:hidden）
  const flow = document.createElement('div');
  flow.id = 'vp-flow';
  flow.style.cssText = 'position:fixed;left:-9999px;top:0;width:794px;background:#fff;font-family:"Microsoft YaHei","PingFang SC",sans-serif;color:#222';
  const head = document.createElement('div');
  head.className = 'vp-item';
  head.style.cssText = 'width:794px;box-sizing:border-box;padding:20px 26px 8px;background:#fff';
  head.innerHTML = `<div style="border-bottom:2px solid #c95f7d;padding-bottom:10px">
      <div style="text-align:center;font-size:17px;font-weight:700">${esc(title)}</div>
      <div style="font-size:12px;color:#666;margin-top:6px;text-align:right">姓名：＿＿＿＿＿＿　日期：＿＿＿＿＿＿</div></div>`;
  flow.appendChild(head);
  // 每个 .vp-item = 一道题 = 一个分页块（绝不 flex:1 / overflow:hidden；作答区固定高使块高可预测）
  vs.forEach((v, i) => {
    const it = document.createElement('div');
    it.className = 'vp-item'; it.dataset.vid = v.vid;
    it.style.cssText = 'width:794px;box-sizing:border-box;padding:14px 26px;border-bottom:1px dashed #ccc;background:#fff';
    it.innerHTML = `
      <div style="display:flex;gap:14px;align-items:flex-start">
        <div style="flex:1;font-size:13px;line-height:1.85"><b>${i + 1}.【${esc(v.level)}】</b>${richText(v.content)}</div>
        ${v.figure ? `<div style="flex:0 0 auto">${figSvg(v.figure, 0.62)}</div>` : ''}
      </div>
      <div style="height:${i === vs.length - 1 ? 96 : 78}px;margin-top:10px;border:1px dashed #bbb;border-radius:6px;position:relative">
        <span style="position:absolute;top:4px;left:8px;font-size:10px;color:#bbb">作答区</span></div>`;
    flow.appendChild(it);
  });
  document.body.appendChild(flow);
  try {
    toast('正在生成 PDF…（多页自适应）', 'ok');
    await loadCdnGlobal(H2C_CDNS, 'html2canvas', '/vendor/html2canvas.min.js');
    await loadCdnGlobal(JSPDF_CDNS, 'jspdf', '/vendor/jspdf.umd.min.js');
    await svgsDecoded(flow);
    // 逐块栅格化
    const rendered = [];
    for (const el of Array.prototype.slice.call(flow.children)) {
      const cs = getComputedStyle(el);
      const c = await html2canvas(el, { scale: SCALE, backgroundColor: '#ffffff', logging: false });
      rendered.push({ c, mt: (parseFloat(cs.marginTop) || 0) * SCALE, mb: (parseFloat(cs.marginBottom) || 0) * SCALE });
    }
    // 贪心装箱分页：hMm <= CH 则整块放入，放不下就newPage() 后整块开始 —— 绝不把一道题从中间切开
    const pdf = new jspdf.jsPDF('p', 'mm', 'a4');
    let yMm = 0, prevMbMm = 0;
    const newPage = () => { pdf.addPage(); yMm = 0; prevMbMm = 0; };
    for (const it of rendered) {
      const ppm = it.c.width / CW, hMm = it.c.height / ppm;
      if (hMm <= CH) {
        const gapMm = yMm > 0 ? Math.max(prevMbMm, it.mt / ppm) : 0;
        if (yMm > 0 && yMm + gapMm + hMm > CH) { newPage(); }
        yMm += (yMm > 0) ? gapMm : 0;
        pdf.addImage(it.c.toDataURL('image/jpeg', 0.92), 'JPEG', MARGIN, MARGIN + yMm, CW, hMm);
        yMm += hMm; prevMbMm = it.mb / ppm;
      } else {
        // 超高块（单题 > 整页）：新起一页后按页切片
        if (yMm > 0) newPage();
        let off = 0;
        while (off < it.c.height) {
          const takePx = Math.min(Math.floor((CH - yMm) * ppm), it.c.height - off);
          const pc = document.createElement('canvas');
          pc.width = it.c.width; pc.height = takePx;
          const cx = pc.getContext('2d');
          cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, pc.width, pc.height);
          cx.drawImage(it.c, 0, off, it.c.width, takePx, 0, 0, it.c.width, takePx);
          pdf.addImage(pc.toDataURL('image/jpeg', 0.92), 'JPEG', MARGIN, MARGIN + yMm, CW, takePx / ppm);
          yMm += takePx / ppm; off += takePx;
          if (off < it.c.height) newPage();
        }
        prevMbMm = it.mb / ppm;
      }
    }
    const pages = pdf.getNumberOfPages();
    pdf.setFontSize(9); pdf.setTextColor(160, 160, 160);
    for (let p = 1; p <= pages; p++) { pdf.setPage(p); pdf.text(p + ' / ' + pages, PAGE_W / 2, PAGE_H - 7, { align: 'center' }); }
    pdf.save((String(title).replace(/[\\/:*?"<>|]/g, '').trim() || '举一反三练习') + '.pdf');
    const extra = fellBack ? '（未找到本次批次，已导出最近 ' + vs.length + ' 道历史练习题）'
      : vs.length < 3 ? '（本次只成功生成 ' + vs.length + ' 道，已全部导出）' : '';
    toast('PDF 已开始下载（' + pages + ' 页' + extra + '，可直接打印作答）', 'ok');
  } catch (e) {
    console.warn('downloadVariantPdf fail', e);
    toast('PDF 生成失败（' + (e.message || '组件加载异常') + '），已改用打印版：在打印对话框选「另存为 PDF」', 'err');
    printHtml(title, vs.map((v, i) => `<div class="pq"><span class="pn">${i + 1}.【${esc(v.level)}】</span>${richText(v.content)}${v.figure ? '<br>' + figSvg(v.figure, 0.9) : ''}<br><br></div>`).join(''));
  } finally {
    flow.remove();
  }
};
window.retryVariant = async (qid, slotIdx, lv, prefix) => {
  prefix = prefix || 'vsk-';
  const q = findQ(qid); if (!q) return;
  const slot = document.getElementById(prefix + slotIdx);
  if (slot) slot.innerHTML = skelHtml(slotIdx + 1, 3, lv, prefix);
  try {
    const r = await variantPostWithRetry(qid, lv, slot);
    if (r.noKey) throw new Error('未配置WorkBuddy AI Key，请家长在教练室配置');
    if (!r.ok || !r.variants || !r.variants.length) throw new Error(r.error || '生成失败');
    q.variants = (q.variants || []).concat(r.variants);
    // v5.0：改为按槽位定位写入（原push 会打乱难度梯度顺序，与 runVariantParallel 的槽位映射不一致）
    if (r.variants[0] && r.variants[0].vid) {
      const b = VAR_BATCH[qid] || (VAR_BATCH[qid] = []);
      b[slotIdx] = r.variants[0].vid;
      Object.keys(b).forEach(k => { if (!b[k]) delete b[k]; });   // 清空洞并保序
      const pb = $('#cv-pdf-btn'); if (pb) pb.textContent = '📄 汇总下载 PDF（本次 ' + b.filter(Boolean).length + ' 道 · 可打印作答）';
    }
    if (slot) slot.outerHTML = variantCardHtml(q, r.variants[0]);
  } catch (e) {
    if (slot) slot.innerHTML = `<div style="font-size:12.5px;color:var(--red)">重试仍失败：${esc(e.message)} <a href="javascript:void(0)" onclick="retryVariant('${qid}',${slotIdx},'${lv}','${prefix}')">再试一次</a></div>`;
  }
};
function skelHtml(i, n, lv, prefix) {
  prefix = prefix || 'vsk-';
  return `<div style="display:flex;align-items:center;gap:10px">
    <div class="skel-spin"></div>
    <div style="font-size:13px;color:var(--ink-2)">🤖 AI 正在出第 ${i}/${n} 道题（${lv}）…<span id="${prefix}${i - 1}-t" style="margin-left:8px"></span></div>
  </div>`;
}
// v3.2 自愈：AI 通道限流时自动等一会儿再重试一次（额度恢复后无需手动反复点「重试」）
// el：可选的骨架卡元素，用于展示"限流中，N 秒后自动重试"。
async function variantPostWithRetry(qid, level, el) {
  let r = await api('/api/variants', 'POST', { id: qid, count: 1, level });
  if (!r.ok && r.failKind === 'limit') {
    const wait = Math.min(30000, r.retryAfterMs || 20000);
    if (el) el.innerHTML = `<div style="font-size:12.5px;color:var(--ink-2)">⏳ AI 通道限流中，约 ${Math.round(wait / 1000)} 秒后自动重试…</div>`;
    await new Promise(ok => setTimeout(ok, wait));
    r = await api('/api/variants', 'POST', { id: qid, count: 1, level });
  }
  return r;
}

// =====================================================
// 分析模块（v3 N1：学生切换 + 双孩子对比 + 图表标题带学生名 + 空数据友好提示）
// =====================================================
window.switchAnaKid = v => { S.anaKid = v; localStorage.setItem('tp_ana_kid', v); viewAnalysis(); };
// 近 8 周错题录入趋势：返回 [[周标签, count], ...]
function weeklyTrend(qs) {
  const day = 864e5, now = Date.now();
  const wkStart = d => { const t = new Date(d); const w = (t.getDay() + 6) % 7; return new Date(t.getFullYear(), t.getMonth(), t.getDate() - w).getTime(); };
  const cur = wkStart(now);
  const buckets = Array.from({ length: 8 }, (_, i) => ({ start: cur - (7 - i) * 7 * day, n: 0 }));
  qs.forEach(q => {
    const t = new Date(q.createdAt || 0).getTime(); if (!t) return;
    const ws = wkStart(t);
    const b = buckets.find(x => x.start === ws);
    if (b) b.n++;
  });
  return buckets.map((b, i) => [i === 7 ? '本周' : new Date(b.start).toISOString().slice(5, 10), b.n]);
}
// 折线图（单/双系列纯 SVG）：series = [{name, color, data:[..]}]，labels 为 x 轴标签
function lineChartSvg(labels, series) {
  const W = 460, H = 150, P = 30;
  const max = Math.max(2, ...series.flatMap(s => s.data));
  const xs = i => P + i * (W - 2 * P) / Math.max(1, labels.length - 1);
  const ys = v => H - P - (v / max) * (H - 2 * P);
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:480px">
    ${[0, 0.5, 1].map(f => `<line x1="${P}" y1="${ys(max * f)}" x2="${W - P}" y2="${ys(max * f)}" stroke="#f0dde3" stroke-dasharray="3"/><text x="2" y="${ys(max * f) + 4}" font-size="9" fill="#a89aa0">${Math.round(max * f)}</text>`).join('')}
    ${labels.map((l, i) => `<text x="${xs(i)}" y="${H - P + 14}" font-size="9" fill="#a89aa0" text-anchor="middle">${esc(l)}</text>`).join('')}
    ${series.map(s => `<polyline points="${s.data.map((v, i) => xs(i) + ',' + ys(v)).join(' ')}" fill="none" stroke="${s.color}" stroke-width="2"/>
      ${s.data.map((v, i) => `<circle cx="${xs(i)}" cy="${ys(v)}" r="3" fill="${s.color}"><title>${esc(s.name)} ${labels[i]}：${v}</title></circle>`).join('')}`).join('')}
  </svg>
  <div style="display:flex;gap:14px;font-size:11.5px;color:var(--ink-2)">${series.map(s => `<span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${s.color};margin-right:4px"></i>${esc(s.name)}</span>`).join('')}</div>`;
}
// 双孩子分组条形图：rows = [[label, v1, v2]]
function barChart2(rows, n1, n2) {
  const max = Math.max(1, ...rows.flatMap(r => [r[1], r[2]]));
  return `<div style="display:flex;gap:14px;font-size:11.5px;margin-bottom:8px;color:var(--ink-2)">
      <span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#e0708a;margin-right:4px"></i>${esc(n1)}</span>
      <span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#4a7dbd;margin-right:4px"></i>${esc(n2)}</span></div>` +
    rows.map(([k, a, b]) => `<div class="bar-row"><span class="bl">${esc(k)}</span>
      <div style="flex:1;display:flex;flex-direction:column;gap:3px">
        <div class="bar-track" style="height:9px"><div style="height:100%;width:${a / max * 100}%;background:#e0708a;border-radius:4px"></div></div>
        <div class="bar-track" style="height:9px;background:#eef2f9"><div style="height:100%;width:${b / max * 100}%;background:#4a7dbd;border-radius:4px"></div></div>
      </div><span class="bv">${a} / ${b}</span></div>`).join('');
}
// 学科掌握度雷达（复用作文模块 radarSvg；学科 <3 个时降级条形图）
function masteryRadarHtml(qs, name) {
  const subs = SUBJECTS.filter(s => qs.some(q => q.subject === s));
  const dims = subs.map(s => {
    const arr = qs.filter(q => q.subject === s).map(q => q.mastery || 0);
    return { name: s, pct: arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) / 100 : 0 };
  }).filter(d => d.pct > 0);
  if (!dims.length) return `<div class="empty"><span class="ei">📭</span>${esc(name)}暂无掌握度数据</div>`;
  if (dims.length >= 3) return radarSvg(dims) + `<div style="font-size:11.5px;color:var(--ink-2);text-align:center">${esc(name)} · 学科掌握度雷达</div>`;
  return `<div style="font-size:11.5px;color:var(--ink-2);margin-bottom:4px">${esc(name)} · 学科掌握度</div>` + dims.map(d =>
    `<div class="bar-row"><span class="bl">${esc(d.name)}</span><div class="bar-track"><div class="bar-fill" style="width:${d.pct * 100}%"></div></div><span class="bv">${Math.round(d.pct * 100)}%</span></div>`).join('');
}
// 核心指标（正确率 / 复习完成率 / 举一反三使用率 / 费曼最好成绩）
function anaMetricsHtml(qs, practice, feynLogs, name) {
  const pr = practice || [];
  const prRate = pr.length ? Math.round(pr.filter(p => p.correct).length / pr.length * 100) : null;
  const wkAgo = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
  const dueN = qs.filter(q => q.status === 'active' && q.nextReview <= today()).length;
  const reviewed = qs.filter(q => (q.history || []).slice(1).some(h => h.date >= wkAgo)).length;
  const reviewRate = qs.length ? Math.round(reviewed / qs.length * 100) : null;
  const varRate = qs.length ? Math.round(qs.filter(q => (q.variants || []).length).length / qs.length * 100) : 0;
  const feyBest = (feynLogs || []).reduce((m, r) => Math.max(m, r.revised ? (r.revisedScore ?? r.score) : r.score), 0);
  const card = (icon, val, lbl) => `<div class="stat-card"><div class="num">${icon} ${val}</div><div class="lbl">${lbl}</div></div>`;
  return `<div class="grid4">
    ${card('🎯', prRate === null ? '—' : prRate + '%', name + ' · 练习正确率')}
    ${card('📋', reviewRate === null ? '—' : reviewRate + '%', '本周复习覆盖率')}
    ${card('🔁', varRate + '%', '举一反三覆盖率')}
    ${card('🎤', feyBest || '—', '费曼最好成绩')}
  </div>`;
}
// 费曼得分趋势（近 10 次）
function feynTrendHtml(logs, name, color) {
  const data = (logs || []).slice(-10).map(r => r.revised ? (r.revisedScore ?? r.score) : r.score);
  if (!data.length) return `<div class="empty"><span class="ei">🎤</span>${esc(name)}暂无费曼讲解记录</div>`;
  return lineChartSvg(data.map((_, i) => '#' + (i + 1)), [{ name: name + ' · 费曼得分', color, data }]);
}
async function viewAnalysis() {
  const isAdmin = S.user.role === 'admin';
  await loadKidScope(isAdmin ? S.anaKid : undefined);
  const sel = isAdmin ? S.anaKid : '';
  const scName = scopeName(sel);
  const qsAll = S.data.questions;
  const qs = scopeFilter(qsAll, sel);
  const exams = [...new Set(qs.map(q => q.exam).filter(Boolean))];
  const examSel = S._examSel || '';
  const pool = examSel ? qs.filter(q => q.exam === examSel) : qs;
  // 费曼记录（admin 按学生取；全部模式两个孩子都取）
  let feynLogs = [], feynByKid = {};
  try {
    if (isAdmin && sel === 'all') {
      const kids = students();
      const rs = await Promise.all(kids.map(k => api('/api/feynman/log?userId=' + k.id).catch(() => [])));
      kids.forEach((k, i) => feynByKid[k.id] = rs[i] || []);
      feynLogs = kids.flatMap(k => feynByKid[k.id]);
    } else {
      feynLogs = await api('/api/feynman/log' + (isAdmin && sel ? '?userId=' + sel : '')).catch(() => []);
    }
  } catch (e) {}
  const prac = S.data.practice || [];
  // 趋势与对比数据
  const trend = weeklyTrend(pool);
  const subjDist = groupCount(pool, 'subject');
  const causeDist = groupCount(pool.filter(q => q.errorCause), 'errorCause');
  let compareHtml = '';
  if (isAdmin && sel === 'all') {
    const kids = students();
    if (kids.length >= 2) {
      const [k1, k2] = kids;
      const p1 = qsAll.filter(q => q.userId === k1.id), p2 = qsAll.filter(q => q.userId === k2.id);
      const allSubs = [...new Set([...p1, ...p2].map(q => q.subject))];
      const subjRows = allSubs.map(s => [s, p1.filter(q => q.subject === s).length, p2.filter(q => q.subject === s).length]);
      const t1 = weeklyTrend(p1).map(x => x[1]), t2 = weeklyTrend(p2).map(x => x[1]);
      compareHtml = `
      <div class="card"><h3>👨‍👧‍👦 双孩子对比 · 核心指标</h3>
        <table class="tb"><tr><th>指标</th><th>🌸 ${esc(nickOf(k1))}</th><th>🏝️ ${esc(nickOf(k2))}</th></tr>
          ${(() => {
            const avg = a => (a.length ? Math.round(a.reduce((s, q) => s + q.mastery, 0) / a.length) : 0) + '%';
            const pr1 = prac.filter(p => p.userId === k1.id), pr2 = prac.filter(p => p.userId === k2.id);
            const rate = a => a.length ? Math.round(a.filter(x => x.correct).length / a.length * 100) + '%' : '—';
            const fey = id => (feynByKid[id] || []).reduce((m, r) => Math.max(m, r.revised ? (r.revisedScore ?? r.score) : r.score), 0) || '—';
            const rows = [
              ['错题总数', p1.length, p2.length],
              ['已消灭', p1.filter(q => q.status === 'mastered').length, p2.filter(q => q.status === 'mastered').length],
              ['平均掌握度', avg(p1), avg(p2)],
              ['练习正确率', rate(pr1), rate(pr2)],
              ['费曼最好成绩', fey(k1.id), fey(k2.id)]
            ];
            return rows.map(r => `<tr><td>${r[0]}</td><td><b>${r[1]}</b></td><td><b>${r[2]}</b></td></tr>`).join('');
          })()}
        </table></div>
      <div class="grid2">
        <div class="card"><h3>📚 学科分布对比（${esc(nickOf(k1))} vs ${esc(nickOf(k2))}）</h3>
          ${subjRows.length ? barChart2(subjRows, nickOf(k1), nickOf(k2)) : '<div class="empty"><span class="ei">📭</span>暂无学科数据</div>'}</div>
        <div class="card"><h3>📈 错题趋势对比（近 8 周录入）</h3>
          ${lineChartSvg(weeklyTrend(p1).map(x => x[0]), [{ name: nickOf(k1), color: '#e0708a', data: t1 }, { name: nickOf(k2), color: '#4a7dbd', data: t2 }])}</div>
      </div>
      <div class="grid2">
        <div class="card"><h3>🎯 ${esc(nickOf(k1))} · 学科掌握度</h3>${masteryRadarHtml(p1, nickOf(k1))}</div>
        <div class="card"><h3>🎯 ${esc(nickOf(k2))} · 学科掌握度</h3>${masteryRadarHtml(p2, nickOf(k2))}</div>
      </div>`;
    }
  }
  $('#main').innerHTML = `
    <div class="page-title">分析洞察${isAdmin ? ' · ' + scName : ''}</div>
    <div class="page-sub">错题趋势 ｜ 学科/知识点分布 ｜ 掌握度雷达 ｜ 提分性价比 ｜ 真错假错甄别${isAdmin && sel === 'all' ? ' ｜ 双孩子对比' : ''}</div>
    ${kidSwitcherHtml(sel, 'switchAnaKid')}
    ${!qsAll.length ? `<div class="empty" style="margin-top:14px"><span class="ei">📭</span>${scName}暂无错题记录，先去「录入错题」积累数据吧</div>` : `
    ${anaMetricsHtml(pool, prac, feynLogs, scName)}
    ${compareHtml}
    <div class="card"><h3>📄 分析范围（${scName}）</h3>
      <div class="filter-bar" style="margin:0">
        <select onchange="S._examSel=this.value;viewAnalysis()">
          <option value="">全部错题（${qs.length} 道）</option>
          ${exams.map(e => `<option value="${esc(e)}" ${examSel === e ? 'selected' : ''}>📄 ${esc(e)}（${qs.filter(q => q.exam === e).length} 道）</option>`).join('')}
        </select>
        <span style="font-size:12.5px;color:var(--ink-2)">录入时填写「来源试卷」即可按整卷分析失分结构</span>
      </div></div>
    ${pool.length ? `
    <div class="grid2">
      <div class="card"><h3>📈 ${scName} · 错题趋势（近 8 周录入）</h3>${lineChartSvg(trend.map(x => x[0]), [{ name: scName + ' · 录入错题数', color: '#c95f7d', data: trend.map(x => x[1]) }])}</div>
      <div class="card"><h3>🎯 ${scName} · 学科掌握度雷达</h3>${masteryRadarHtml(pool, scName)}</div>
    </div>
    <div class="grid3">
      <div class="card"><h3>① ${scName} · 按题型失分</h3>${barChart(groupCount(pool, 'qtype'))}</div>
      <div class="card"><h3>② ${scName} · 按难度失分</h3>${barChart(groupCount(pool, 'difficulty', d => '⭐'.repeat(d)))}</div>
      <div class="card"><h3>③ ${scName} · 按知识点失分</h3>${barChart(groupCount(pool, 'knowledgePoint'))}</div>
    </div>
    <div class="grid2">
      <div class="card"><h3>🔍 ${scName} · 真错 vs 假错</h3>${trueFalseHtml(pool)}</div>
      <div class="card"><h3>🧩 ${scName} · 错因类型分布</h3>${causeDist.length ? barChart(causeDist) : '<div class="empty"><span class="ei">🧭</span>还没有错因归因记录（打开题目选「错因」即自动统计）</div>'}</div>
    </div>
    <div class="grid2">
      <div class="card"><h3>💎 ${scName} · 提分性价比 TOP</h3>${roiHtml(pool)}</div>
      <div class="card"><h3>🎤 ${scName} · 费曼讲解得分趋势</h3>${feynTrendHtml(feynLogs, scName, '#8a5fbf')}</div>
    </div>` : `<div class="empty"><span class="ei">📭</span>${scName}在该范围暂无错题记录</div>`}`}`;
}
function groupCount(pool, key, fmt) {
  const m = {};
  pool.forEach(q => { const k = key === 'difficulty' ? q.difficulty : (q[key] || '未标注'); m[k] = (m[k] || 0) + 1; });
  return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => [fmt ? fmt(k) : k, v]);
}
function barChart(rows) {
  const max = Math.max(...rows.map(r => r[1]), 1);
  return rows.map(([k, v]) => `<div class="bar-row"><span class="bl">${esc(k)}</span>
    <div class="bar-track"><div class="bar-fill" style="width:${v / max * 100}%"></div></div><span class="bv">${v}题</span></div>`).join('');
}
function trueFalseHtml(pool) {
  const t = pool.filter(q => !q.isFalse), f = pool.filter(q => q.isFalse);
  const total = pool.length || 1;
  return `
    <div class="bar-row"><span class="bl">真错（能力缺口）</span><div class="bar-track"><div class="bar-fill" style="width:${t.length / total * 100}%"></div></div><span class="bv">${t.length}题</span></div>
    <div class="bar-row"><span class="bl">假错（粗心/可避免）</span><div class="bar-track"><div class="bar-fill green" style="width:${f.length / total * 100}%"></div></div><span class="bv">${f.length}题</span></div>
    <div class="insight" style="margin-top:12px">💡 ${f.length > t.length ?
      '假错比真错还多！<b>最快提分点</b>：不是学新知识，而是建立「检查清单」——审题圈关键词、计算回代检验、答题后重读一遍。这部分分数是「白捡」的。' :
      '真错为主，说明存在真实的知识漏洞。优先按右侧「提分性价比」顺序，逐个知识点攻破，别平均用力。'}</div>`;
}
function roiHtml(pool) {
  // 性价比 = 失分潜力 × (1-掌握度) / 预计投入(难度)
  const rows = pool.filter(q => q.status === 'active').map(q => {
    const potential = q.points * (100 - q.mastery) / 100;
    const effort = q.difficulty * (q.isFalse ? 0.4 : 1); // 假错投入低
    return { q, roi: potential / effort, potential };
  }).sort((a, b) => b.roi - a.roi).slice(0, 6);
  if (!rows.length) return '<div class="empty"><span class="ei">🎉</span>没有待修错题</div>';
  const max = rows[0].roi || 1;
  return rows.map(r => `<div class="bar-row" style="cursor:pointer" onclick="openQuestion('${r.q.id}')">
    <span class="bl">${SUB_ICON[r.q.subject]}${esc(r.q.knowledgePoint)}</span>
    <div class="bar-track"><div class="bar-fill gold" style="width:${r.roi / max * 100}%"></div></div>
    <span class="bv">${r.potential.toFixed(1)}分</span></div>`).join('') +
    '<div style="font-size:12px;color:var(--ink-2);margin-top:8px">性价比 = 可挽回分值 ÷ 预计投入（假错、低难度、高分值排前面）</div>';
}

// =====================================================
// 学习模块
// =====================================================
// v3 N1：学习修炼学生切换（admin 记住上次选择，切换不跳页不丢筛选）
window.switchLearnKid = v => { S.learnKid = v; localStorage.setItem('tp_learn_kid', v); viewLearn(); };
async function viewLearn(section) {
  const isAdmin = S.user.role === 'admin';
  await loadKidScope(isAdmin ? S.learnKid : undefined); // 切换即时生效：按所选学生加载数据，不跳回首页
  const qsAll = S.data.questions;
  const qs = scopeFilter(qsAll, isAdmin ? S.learnKid : undefined);
  const sel = isAdmin ? S.learnKid : '';
  const scName = scopeName(sel);
  // 学科/状态组合筛选（记忆在 S.filter）
  const f = S.filter;
  const fqs = qs.filter(q => (!f.subject || q.subject === f.subject)
    && (f.status !== 'active' || q.status === 'active') && (f.status !== 'mastered' || q.status === 'mastered'));
  const due = fqs.filter(q => q.status === 'active' && q.nextReview <= today()).sort((a, b) => a.nextReview < b.nextReview ? -1 : 1);
  const stubborn = fqs.filter(q => q.wrongCount >= 3 && q.status === 'active');
  // 小计卡片：错题总数 / 本周新增 / 待复习 / 已掌握（admin 全部模式按孩子各出一张，一眼看清差异）
  const wkAgo = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
  const kidCard = (name, color, pool) => {
    const wkNew = pool.filter(q => (q.createdAt || '').slice(0, 10) >= wkAgo).length;
    const dueN = pool.filter(q => q.status === 'active' && q.nextReview <= today()).length;
    const killed = pool.filter(q => q.status === 'mastered').length;
    return `<div class="kid-sum" style="border-top:3px solid ${color}"><b>${name}</b>
      <div class="kid-sum-grid"><span>📚 错题 <b>${pool.length}</b></span><span>🆕 本周 +${wkNew}</span><span>📋 待复习 <b>${dueN}</b></span><span>✅ 已消灭 <b>${killed}</b></span></div></div>`;
  };
  let sumCards = '';
  if (isAdmin) {
    if (sel === 'all') {
      const kids = students();
      sumCards = `<div class="grid2">${kids.map((k, i) => kidCard(nickOf(k), i === 0 ? '#e0708a' : '#4a7dbd', qsAll.filter(q => q.userId === k.id))).join('')}</div>`;
    } else {
      sumCards = kidCard(scName, '#e0708a', qs);
    }
  }
  $('#main').innerHTML = `
    <div class="page-title">学习修炼${isAdmin ? ' · ' + scName : ''}</div>
    <div class="page-sub">今日复习队列 ｜ 顽固错题专项 ｜ 考前一键组卷 ｜ 知识地图热图</div>
    ${kidSwitcherHtml(sel, 'switchLearnKid')}
    ${sumCards}
    ${isAdmin ? `<div class="filter-bar no-print" style="margin-top:8px">
      <select onchange="S.filter.subject=this.value;viewLearn()"><option value="">全部学科</option>${SUBJECTS.map(s => `<option ${f.subject === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <select onchange="S.filter.status=this.value;viewLearn()"><option value="">全部状态</option><option value="active" ${f.status === 'active' ? 'selected' : ''}>在修</option><option value="mastered" ${f.status === 'mastered' ? 'selected' : ''}>已消灭</option></select>
    </div>` : ''}
    ${!qs.length ? `<div class="empty" style="margin-top:14px"><span class="ei">🍃</span>${scName}暂无错题记录，去「录入错题」开始积累吧</div>` : `
    <div class="card"><h3>🗺️ ${scName === '全部' ? '' : scName + ' · '}知识地图热图（一眼看红区）</h3>
      <div class="heat-legend">掌握度：<span class="sw" style="background:#e0506e"></span>&lt;60% 危险
        <span class="sw" style="background:#e0b23c"></span>60-80% 巩固
        <span class="sw" style="background:#4caf7d"></span>&gt;80% 安全
        <span class="sw" style="background:#c9bcc1"></span>无数据</div>
      ${SUBJECTS.map(sub => {
        const map = kpMastery(fqs, sub);
        const has = Object.values(map).some(v => v !== null);
        if (!has) return '';
        return `<div style="margin-bottom:14px"><b style="font-size:13.5px">${SUB_ICON[sub]} ${sub}</b>
          <div class="heat-grid" style="margin-top:6px">${Object.entries(map).map(([kp, m]) =>
            `<div class="heat-cell" style="background:${heatColor(m)}" title="${kp}">${kp}<b>${m === null ? '—' : m + '%'}</b></div>`).join('')}</div></div>`;
      }).join('') || '<div class="empty"><span class="ei">🗺️</span>' + scName + '在该筛选下暂无数据</div>'}
    </div>
    <div class="grid2">
      <div class="card"><h3>📋 今日复习队列（${due.length}）</h3>
        ${due.length ? due.map((q, i) => qCardHtml(q, i + 1)).join('') : '<div class="empty"><span class="ei">🎉</span>今日队列清空！</div>'}</div>
      <div class="card"><h3>🧱 顽固错题专项（错 ≥3 次 · ${stubborn.length}）</h3>
        ${stubborn.length ? stubborn.map(q => qCardHtml(q)).join('') : '<div class="empty"><span class="ei">😌</span>没有顽固错题</div>'}
        ${stubborn.length ? '<div class="insight">🧱 顽固错题 = 思维定式区。建议家长陪同一对一走一遍 L1-L5，并必须用「费曼模式」讲出来才算过。</div>' : ''}</div>
    </div>
    <div class="card no-print"><h3>📝 考前一键组卷（掌握度 &lt;60% 自动成卷）</h3>
      <div class="filter-bar" style="margin:0">
        <select id="exam-subject"><option value="">全部学科</option>${SUBJECTS.map(s => `<option>${s}</option>`).join('')}</select>
        <input id="exam-title" placeholder="试卷标题（如：一模前冲刺卷）" style="width:200px">
        <button class="btn" onclick="makeExam()">🖨️ 生成模拟卷</button>
      </div>
      <div style="font-size:12.5px;color:var(--ink-2)">组卷逻辑：优先抽取掌握度&lt;60% 的在修错题，按难度 1→5 排序，红区知识点优先。</div>
    </div>`}`;
  if (section === 'heat') $('#main').querySelector('.card').scrollIntoView();
}
window.makeExam = () => {
  const sub = $('#exam-subject').value;
  const title = $('#exam-title').value.trim() || '考前冲刺模拟卷';
  let pool = S.data.questions.filter(q => q.status === 'active' && q.mastery < 60);
  if (sub) pool = pool.filter(q => q.subject === sub);
  pool.sort((a, b) => a.difficulty - b.difficulty || a.mastery - b.mastery);
  if (!pool.length) return toast('没有掌握度<60% 的错题，无法组卷（好事！）', 'err');
  printHtml(`🌸 桃花岛 · ${esc(title)}`, `
    <div class="p-sub">${esc(nick(S.user.name))} ｜ ${esc(S.user.grade)} ${esc(S.user.school)} ｜ ${sub || '全科'} ｜ ${today()} ｜ 共 ${pool.length} 题 ｜ 命题依据：掌握度&lt;60% 错题</div>
    ${pool.map((q, i) => `<div class="pq"><span class="pn">${i + 1}.【${q.subject}·${q.knowledgePoint}·${'⭐'.repeat(q.difficulty)}·${q.points}分】</span><br>
      ${esc(q.content)}${q.hasFigure && q.figureDesc ? `<br><i>（图：${esc(q.figureDesc)}）</i>` : ''}
      ${(q.images || []).map(im => `<img src="${im}" style="max-width:320px;display:block;margin:6px 0">`).join('')}
      <br><br><br></div>`).join('')}
    <div style="text-align:center;color:#999;font-size:12px;margin-top:30px">—— 桃花岛 · 逍遥错题铺 组卷 ｜ 做完记得回铺里标记对错 ——</div>`);
};

// =====================================================
// 统计模块
// =====================================================
async function viewStats() {
  const qs = S.data.questions;
  const streak = calcStreak(S.data.checkins);
  const wk = weekKilled(qs);
  const killed = qs.filter(q => q.status === 'mastered').length;
  const stat = { total: qs.length, killed, streak, points: S.data.points,
    subjects: new Set(qs.map(q => q.subject)).size, feynmanBest: S.feynmanBest[S.user.id] || 0 };
  const recent14 = Array.from({ length: 14 }, (_, i) => { const d = new Date(Date.now() - (13 - i) * 864e5).toISOString().slice(0, 10); return d; });
  $('#main').innerHTML = `
    <div class="page-title">统计成就</div>
    <div class="page-sub">连续打卡 ｜ 本周消灭 ｜ 积分徽章（消灭 1 题 = 5 积分 = 线下 5 元）｜ 学习报告</div>
    <div class="grid4">
      <div class="stat-card"><div class="num">🔥 ${streak}</div><div class="lbl">连续打卡天数</div></div>
      <div class="stat-card"><div class="num">⚔️ ${wk}</div><div class="lbl">本周消灭错题</div></div>
      <div class="stat-card"><div class="num">💰 ${S.data.points}</div><div class="lbl">积分（= ¥${S.data.points} 奖励）</div></div>
      <div class="stat-card"><div class="num">📚 ${qs.length}</div><div class="lbl">铺内错题总数</div></div>
    </div>
    <div class="card"><h3>📅 近 14 天打卡</h3>
      <div class="streak-days">${recent14.map(d => `<div class="streak-day ${S.data.checkins.includes(d) ? 'on' : ''}" title="${d}">${d.slice(5)}</div>`).join('')}</div>
      <div style="font-size:12.5px;color:var(--ink-2)">录入、复习、评判任意学习动作即自动打卡</div></div>
    <div class="card"><h3>🏅 成就徽章</h3>
      ${BADGES.map(b => `<div class="badge ${b.cond(stat) ? '' : 'locked'}" title="${b.desc}"><span class="bi">${b.icon}</span><span class="bn">${b.name}</span><span style="font-size:10px;color:var(--ink-2)">${b.desc}</span></div>`).join('')}
    </div>
    <div class="card"><h3>💰 积分明细（最近）</h3>
      ${S.data.pointsLog.length ? S.data.pointsLog.slice(0, 10).map(p =>
        `<div class="report-line"><span>${esc(p.reason)}</span><b style="color:var(--gold)">+${p.delta}</b><span style="color:var(--ink-2);font-size:12px">${p.date}</span></div>`).join('')
      : '<div class="empty"><span class="ei">💰</span>还没有积分，去消灭一道错题吧！消灭 1 题 +5 分</div>'}</div>
    <div class="card no-print"><h3>📑 生成学习报告</h3>
      <div class="filter-bar" style="margin:0">
        <select id="rp-sub"><option value="">全部学科</option>${SUBJECTS.map(s => `<option>${s}</option>`).join('')}</select>
        <input type="date" id="rp-from" value="${new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)}">
        <span style="color:var(--ink-2)">至</span><input type="date" id="rp-to" value="${today()}">
        <button class="btn" onclick="makeReport()">生成报告</button>
      </div></div>`;
}
window.makeReport = () => {
  const sub = $('#rp-sub').value, from = $('#rp-from').value, to = $('#rp-to').value;
  let qs = S.data.questions.filter(q => q.createdAt.slice(0, 10) >= from && q.createdAt.slice(0, 10) <= to);
  if (sub) qs = qs.filter(q => q.subject === sub);
  const killed = qs.filter(q => q.status === 'mastered').length;
  const avgM = qs.length ? Math.round(qs.reduce((s, q) => s + q.mastery, 0) / qs.length) : 0;
  const causes = groupCount(qs.filter(q => q.errorCause), 'errorCause');
  const kpMap = {};
  qs.forEach(q => { (kpMap[q.knowledgePoint] = kpMap[q.knowledgePoint] || []).push(q.mastery); });
  const weak = Object.entries(kpMap).map(([k, a]) => [k, Math.round(a.reduce((x, y) => x + y) / a.length)]).sort((a, b) => a[1] - b[1]).slice(0, 3);
  printHtml(`🌸 ${esc(nick(S.user.name))} 学习报告`, `
    <div class="p-sub">${esc(S.user.grade)} ${esc(S.user.school)} ｜ ${sub || '全部学科'} ｜ ${from} ~ ${to} ｜ 桃花岛 · 逍遥错题铺</div>
    <div class="report-line"><span>📝 期间录入错题</span><b>${qs.length} 道</b></div>
    <div class="report-line"><span>⚔️ 已消灭</span><b style="color:#3d9e6a">${killed} 道（消灭率 ${qs.length ? Math.round(killed / qs.length * 100) : 0}%）</b></div>
    <div class="report-line"><span>📊 平均掌握度</span><b>${avgM}%</b></div>
    <div class="report-line"><span>🔥 当前连续打卡</span><b>${calcStreak(S.data.checkins)} 天</b></div>
    <div class="report-line"><span>💰 累计积分</span><b style="color:#cf9a2e">${S.data.points} 分</b></div>
    <h3 style="margin:18px 0 8px">错因分布</h3>${causes.length ? barChart(causes) : '<p>暂无归因数据</p>'}
    <h3 style="margin:18px 0 8px">Top3 薄弱知识点</h3>
    ${weak.length ? weak.map((w, i) => `<div class="report-line"><span>${['🥇', '🥈', '🥉'][i]} ${esc(w[0])}</span><b style="color:#c2305a">掌握度 ${w[1]}%</b></div>`).join('') : '<p>暂无数据</p>'}
    <h3 style="margin:18px 0 8px">教练建议</h3>
    <div class="insight">💡 ${weak.length ? `优先攻克「${weak[0][0]}」（当前最薄弱）；` : ''}保持每日 15-30 分钟复习节奏，假错题目用检查清单规避，真错题目务必走完 L1-L5 + 费曼讲解闭环。</div>`);
};

// =====================================================
// 教练模块（家长）
// =====================================================
// =====================================================
// 试卷资料库（2026-12-03 新增）：上传的 PDF 自动归档，含日期与删除键
// =====================================================
// 2026-12-04：通用归档 —— 图片 / PDF / Word / PPT / Excel 全部收；
// Office 文件在归档时顺带提取文本（预览时直接显示，不用等下载）
async function archiveFile(file, opts) {
  opts = opts || {};
  try {
    if (file.size > 10 * 1048576) { console.warn('[archive] 文件过大，跳过归档:', file.name); return; }
    const ext = officeExt(file.name);
    let kind = 'file';
    if (/^image\//.test(file.type || '') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tif', 'tiff'].includes(ext)) kind = 'image';
    else if (ext === 'pdf') kind = 'pdf';
    else if (ext === 'docx' || ext === 'doc') kind = 'doc';
    else if (ext === 'pptx' || ext === 'ppt') kind = 'ppt';
    else if (ext === 'xlsx' || ext === 'xls') kind = 'xls';
    let text = opts.text || '';
    if (!text && OFFICE_EXT.includes(ext)) { try { text = await extractOfficeText(file, ext); } catch (e) { } }
    const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
    const r = await api('/api/archive', 'POST', { name: file.name, dataUrl, kind, text: String(text || '').slice(0, 20000) });
    if (r.ok) console.log('[archive] 已归档 ' + file.name);
  } catch (e) { console.warn('[archive] 归档失败:', e && e.message); }
}
function archivePdf(file) { return archiveFile(file); }
async function viewArchive() {
  if (S.user.role !== 'admin') return;
  let items = [];
  try { const d = await api('/api/archive'); items = d.items || []; } catch (e) { items = []; }
  const KIND_META = { pdf: { ic: '📄', n: 'PDF', cls: 'blue' }, image: { ic: '🖼', n: '图片', cls: 'gold' }, doc: { ic: '📝', n: 'Word', cls: 'green' }, ppt: { ic: '📽', n: 'PPT', cls: 'purple' }, xls: { ic: '📊', n: 'Excel', cls: 'grey' }, file: { ic: '📎', n: '文件', cls: 'grey' } };
  const cnt = {};
  items.forEach(p => { const k = p.kind || 'pdf'; cnt[k] = (cnt[k] || 0) + 1; });
  $('#main').innerHTML = `
    <div class="page-title">🗂️ 试卷资料库</div>
    <div class="page-sub">上传的图片 / PDF / Word / PPT / Excel 都会自动归档（含日期与删除键）；点「打开查看」直接预览，无需先下载。</div>
    <div style="display:flex;gap:10px;align-items:center;margin:10px 0;flex-wrap:wrap">
      ${Object.keys(cnt).map(k => { const m = KIND_META[k] || KIND_META.file; return `<span class="tag ${m.cls}">${m.ic} ${m.n} ${cnt[k]}</span>`; }).join('') || '<span class="tag grey">暂无资料</span>'}
      <span class="tag grey">共 ${items.length} 份</span>
      <span style="flex:1"></span>
      <input id="arc-kw" placeholder="🔍 按文件名筛选" oninput="renderArchiveList()" style="padding:7px 10px;border:1px solid var(--line);border-radius:8px;font-size:13px">
    </div>
    <div id="arc-list"></div>`;
  S._arcItems = items;
  renderArchiveList();
}
function renderArchiveList() {
  const el = $('#arc-list'); if (!el) return;
  const kw = (($('#arc-kw') || {}).value || '').trim();
  let items = S._arcItems || [];
  if (kw) items = items.filter(p => (p.name || '').includes(kw));
  if (!items.length) {
    el.innerHTML = `<div class="empty"><span class="ei">🗂️</span>${kw ? '没有匹配的文件' : '还没有归档的资料'}<br><span style="font-size:12px;color:var(--ink-2)">在「录入错题」拍照/导入 PDF，或在「作文评审」上传图片/PDF 后，会自动出现在这里</span></div>`;
    return;
  }
  const KM = { pdf: { ic: '📄', n: 'PDF', cls: 'blue' }, image: { ic: '🖼', n: '图片', cls: 'gold' }, doc: { ic: '📝', n: 'Word', cls: 'green' }, ppt: { ic: '📽', n: 'PPT', cls: 'purple' }, xls: { ic: '📊', n: 'Excel', cls: 'grey' }, file: { ic: '📎', n: '文件', cls: 'grey' } };
  el.innerHTML = items.map(p => {
    const meta = KM[p.kind || 'pdf'] || KM.file;
    return `<div class="report-line" style="align-items:center">
      <span style="display:flex;align-items:center;gap:10px;flex:1;min-width:0;cursor:pointer" onclick="openArchive('${p.id}')" title="点击直接查看">
        <span style="font-size:20px">${meta.ic}</span>
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600">${esc(p.name)}</span>
        <span class="tag ${meta.cls}">${meta.n}</span>
        <span class="tag grey">📅 ${esc(p.date)}</span>
        <span class="tag">${(p.size / 1048576).toFixed(2)} MB</span>
      </span>
      <span style="white-space:nowrap;display:flex;gap:8px">
        <button class="btn ghost sm" onclick="openArchive('${p.id}')">👁 打开查看</button>
        <button class="btn ghost sm" onclick="downloadArchive('${p.id}')">⬇️ 下载</button>
        <button class="btn grey sm" onclick="delArchive('${p.id}')">🗑️ 删除</button>
      </span>
    </div>`;
  }).join('');
}
// 直接预览：图片内联显示，PDF 用浏览器内置阅读器（iframe 走文件流，支持 ?token=）
window.openArchive = async id => {
  let d = null;
  try { d = await api('/api/archive?id=' + encodeURIComponent(id)); } catch (e) { return toast('打开失败：' + e.message, 'err'); }
  if (!d || !d.dataUrl) return toast('未找到该文件', 'err');
  const kd = d.kind || 'pdf';
  if (kd === 'doc' || kd === 'ppt' || kd === 'xls' || kd === 'file') return window.openArchiveOffice(id);
  const isImg = kd === 'image';
  if (isImg) {
    S._arcViewImg = d.dataUrl;
    openModal(`
      <button class="modal-close" onclick="closeModal()">×</button>
      <h2>🖼 ${esc(d.name)}</h2>
      <div style="text-align:center;background:#f7f5f8;border-radius:10px;padding:10px">
        <img src="${d.dataUrl}" class="zoomable" title="点击放大 / 旋转" style="max-width:100%;max-height:68vh;border-radius:8px;cursor:zoom-in" onclick="openLightbox([S._arcViewImg],0,{})">
      </div>
      <div class="modal-foot"><button class="btn ghost" onclick="downloadArchive('${id}')">⬇️ 下载原图</button></div>`);
  } else {
    const src = '/api/archive/file?id=' + encodeURIComponent(id) + '&token=' + encodeURIComponent(S.token);
    openModal(`
      <button class="modal-close" onclick="closeModal()">×</button>
      <h2>📄 ${esc(d.name)}</h2>
      <iframe src="${src}" style="width:100%;height:70vh;border:1px solid var(--line);border-radius:8px;background:#fff"></iframe>
      <div class="modal-foot">
        <button class="btn ghost" onclick="downloadArchive('${id}')">⬇️ 下载</button>
        <button class="btn grey" onclick="closeModal()">关闭</button>
      </div>`);
  }
};

// Office 文件预览：显示归档时提取的文本（无需下载）
window.openArchiveOffice = async (id) => {
  let d = null;
  try { d = await api('/api/archive?id=' + encodeURIComponent(id)); } catch (e) { return toast('打开失败：' + e.message, 'err'); }
  if (!d) return toast('未找到该文件', 'err');
  const KM = { doc: '📝 Word', ppt: '📽 PPT', xls: '📊 Excel', file: '📎 文件' };
  const label = KM[d.kind] || '📎 文件';
  openModal(`
    <button class="modal-close" onclick="closeModal()">×</button>
    <h2>${label}　${esc(d.name)}</h2>
    ${d.text
      ? `<div style="font-size:12.5px;color:var(--ink-2);margin-bottom:8px">以下是从文件里提取的文字（原版式请下载后用 Office / WPS 打开）</div>
         <pre style="max-height:64vh;overflow:auto;background:#f7f5f8;border:1px solid var(--line);border-radius:8px;padding:12px;font-family:Consolas,'Microsoft YaHei',monospace;font-size:12.5px;line-height:1.75;white-space:pre-wrap;word-break:break-all">${esc(d.text)}</pre>`
      : `<div class="empty"><span class="ei">📎</span>这个文件没有可预览的文字（可能是纯图片排版）<br><span style="font-size:12px;color:var(--ink-2)">请下载后用 Office / WPS 打开</span></div>`}
    <div class="modal-foot">
      <button class="btn ghost" onclick="downloadArchive('${id}')">⬇️ 下载原文件</button>
      <button class="btn grey" onclick="closeModal()">关闭</button>
    </div>`);
};
window.downloadArchive = async id => {
  try {
    const d = await api('/api/archive?id=' + encodeURIComponent(id));
    if (!d.dataUrl) return toast('未找到该文件', 'err');
    const a = document.createElement('a');
    a.href = d.dataUrl; a.download = d.name || '试卷.pdf';
    document.body.appendChild(a); a.click(); a.remove();
  } catch (e) { toast('下载失败：' + e.message, 'err'); }
};
window.delArchive = async id => {
  if (!confirm('确认删除这份归档 PDF？此操作不可恢复。')) return;
  try { await api('/api/archive?id=' + encodeURIComponent(id), 'DELETE'); toast('已删除', 'ok'); viewArchive(); }
  catch (e) { toast('删除失败：' + e.message, 'err'); }
};

async function viewCoach(kidId) {
  if (S.user.role !== 'admin') return go('home');
  if (kidId) S.coachKid = kidId;
  const users = (await api('/api/users')).filter(u => u.role === 'student');
  const kid = users.find(u => u.id === S.coachKid) || users[0];
  S.coachKid = kid.id;
  const d = await loadData(kid.id);
  const qs = d.questions;
  // 周报数据（统计口径：新录入=近7天按 createdAt 入库的题；复习人次=近7天发生的复习动作，不含录入时的首条错记；消灭=近7天答对且掌握度≥90%）
  const wkAgo = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
  const wkReviews = qs.reduce((s, q) => s + (q.history || []).slice(1).filter(h => h.date >= wkAgo).length, 0);
  const wkKilled = weekKilled(qs);
  const wkNew = qs.filter(q => q.createdAt.slice(0, 10) >= wkAgo).length;
  // Top3 薄弱点：按「知识点」实时聚合，错题数量优先、累计错误次数次之，取前 3（录入新题立即参与计算）
  const kpMap = {};
  qs.filter(q => q.status === 'active').forEach(q => {
    const k = q.subject + '|' + q.knowledgePoint;
    kpMap[k] = kpMap[k] || { n: 0, wrong: 0 };
    kpMap[k].n++; kpMap[k].wrong += (q.wrongCount || 1);
  });
  const weak = Object.entries(kpMap).map(([k, v]) => ({ k, n: v.n, wrong: v.wrong }))
    .sort((a, b) => b.n - a.n || b.wrong - a.wrong).slice(0, 3);
  // 各科错题列表：按录入日期倒序分组，日期内按学科归类，一眼看清"哪天错了哪些题、哪科最多"
  const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const byDate = {};
  qs.forEach(q => { const dt = (q.createdAt || '').slice(0, 10); (byDate[dt] = byDate[dt] || []).push(q); });
  const dateListHtml = Object.keys(byDate).sort().reverse().map(dt => {
    const list = byDate[dt].slice().sort((a, b) => a.createdAt < b.createdAt ? -1 : 1);
    const subs = {};
    list.forEach(q => { (subs[q.subject] = subs[q.subject] || []).push(q); });
    let seq = 0;
    const subBlocks = Object.keys(subs).sort((a, b) => SUBJECTS.indexOf(a) - SUBJECTS.indexOf(b)).map(sub => `
      <div style="font-size:12.5px;color:var(--peach-d);font-weight:600;margin:6px 0 2px">${SUB_ICON[sub] || ''}${esc(sub)}（${subs[sub].length} 道）</div>
      ${subs[sub].map(q => `<div class="dg-q" onclick="openQuestion('${q.id}')" title="点击查看题目详情">
        <b style="color:var(--peach-d)">${++seq}.</b> ${esc(q.qtype)} ｜ ${esc(q.knowledgePoint)} ｜ 难度 ${'⭐'.repeat(q.difficulty)} ｜ ${q.points || 5} 分
        <span style="color:var(--ink-2)">${esc((q.content || '').slice(0, 22))}${(q.content || '').length > 22 ? '…' : ''}</span>
      </div>`).join('')}`).join('');
    return `<div style="border:1px solid var(--line);border-radius:10px;padding:8px 12px;margin-bottom:8px">
      <div style="font-weight:700;font-size:13.5px">📅 ${dt} ${WD[new Date(dt + 'T00:00:00').getDay()]} · 共 ${list.length} 道</div>
      ${subBlocks}</div>`;
  }).join('');
  const insight = weeklyInsight(nick(kid.name), { wkNew, wkReviews, wkKilled, weak, qs });
  // 举一反三练习统计（B4：家长端查看练习量 / 正确率 / 未过关考点）
  const prLogs = d.practice || [];
  const prCorrect = prLogs.filter(p => p.correct).length;
  const prKp = {};
  prLogs.forEach(p => { const k = p.subject + '|' + p.kp; prKp[k] = prKp[k] || { n: 0, c: 0 }; prKp[k].n++; if (p.correct) prKp[k].c++; });
  const prWeak = Object.entries(prKp).map(([k, v]) => ({ k, n: v.n, rate: Math.round(v.c / v.n * 100) }))
    .filter(x => x.n >= 2).sort((a, b) => a.rate - b.rate).slice(0, 5);
  $('#main').innerHTML = `
    <div class="page-title">教练室</div>
    <div class="page-sub">双娃档案完全隔离 ｜ 周报洞察 ｜ 各科错题列表 ｜ 数据导出</div>
    ${labEntryHtml()}
    <div class="kid-switch no-print">${users.map(u =>
      `<button class="${u.id === kid.id ? 'on' : ''}" onclick="viewCoach('${u.id}')">${nick(u.name)} · ${u.grade}</button>`).join('')}</div>
    <div class="card"><h3>📮 本周战报 —— ${esc(nick(kid.name))}（${esc(kid.school)}）</h3>
      <div class="insight">💬 <b>一句话洞察：</b>${insight}</div>
      <div class="grid3">
        <div class="stat-card"><div class="num">${wkNew}</div><div class="lbl">本周新录入</div></div>
        <div class="stat-card"><div class="num">${wkReviews}</div><div class="lbl">本周复习人次</div></div>
        <div class="stat-card"><div class="num">${wkKilled}</div><div class="lbl">本周消灭</div></div>
      </div>
      <div style="font-size:11.5px;color:var(--ink-2);margin-top:6px">统计口径（近 7 天滚动）：新录入=入库题目数；复习人次=复习动作次数（不含录入时的首条错记）；消灭=答对后掌握度≥90% 的题数。数据实时取自错题库，录入/复习后刷新即更新。</div>
      <h3 style="margin:16px 0 8px">🎯 Top3 薄弱点（按知识点聚合 · 错题数量排序）</h3>
      ${weak.length ? weak.map((w, i) => { const [sub, kp] = w.k.split('|'); return `
        <div class="bar-row"><span class="bl">${['🥇', '🥈', '🥉'][i]} ${SUB_ICON[sub]}${esc(kp)}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.round(w.n / weak[0].n * 100)}%"></div></div>
        <span class="bv" style="color:var(--red)">${w.n} 道·错 ${w.wrong} 次</span></div>`; }).join('')
      : '<div class="empty"><span class="ei">🌿</span>暂无薄弱点数据</div>'}
    </div>
    <div class="grid2">
      <div class="card no-print"><h3>📚 各科错题列表 —— ${esc(nick(kid.name))}</h3>
        <div style="font-size:12px;color:var(--ink-2);margin-bottom:8px">按录入日期倒序分组，日期内按学科归类；点任意一行可看题目详情。</div>
        <div style="max-height:430px;overflow-y:auto">${dateListHtml || '<div class="empty"><span class="ei">🍃</span>还没有错题，先去录入吧</div>'}</div>
      </div>
      <div class="card no-print"><h3>📤 数据导出</h3>
        <div style="display:flex;flex-direction:column;gap:9px">
          <button class="btn ghost" onclick="openPrintPicker('${kid.id}')">🖨️ 打印错题本（${esc(nick(kid.name))} · 可选日期与题目）</button>
          <button class="btn ghost" onclick="printKidAnalysis('${kid.id}')">🖨️ 打印分析报告</button>
          <button class="btn ghost" onclick="window.open('/api/export?userId=${kid.id}')">⬇️ 下载 JSON 数据备份</button>
        </div>
        <div style="font-size:12px;color:var(--ink-2);margin-top:10px">打印版可直接装订成「出题本」给孩子重做；JSON 备份可用于迁移或导入私有大模型分析。</div>
      </div>
      <div class="card no-print"><h3>🔁 举一反三练习 —— ${esc(nick(kid.name))}</h3>
        ${prLogs.length ? `
        <div class="grid2" style="margin-bottom:10px">
          <div class="stat-card"><div class="num">${prLogs.length}</div><div class="lbl">累计练习（题）</div></div>
          <div class="stat-card"><div class="num" style="color:${prLogs.length && prCorrect / prLogs.length >= 0.7 ? 'var(--green)' : 'var(--gold)'}">${prLogs.length ? Math.round(prCorrect / prLogs.length * 100) : 0}%</div><div class="lbl">总正确率</div></div>
        </div>
        <b style="font-size:13px">未过关考点（练 ≥2 题，按正确率升序）：</b>
        ${prWeak.length ? prWeak.map(w => { const [sub, kp] = w.k.split('|'); return `
          <div class="bar-row"><span class="bl">${SUB_ICON[sub] || ''}${esc(kp)}</span>
          <div class="bar-track"><div class="bar-fill ${w.rate >= 80 ? 'green' : ''}" style="width:${w.rate}%"></div></div>
          <span class="bv" style="color:${w.rate < 60 ? 'var(--red)' : 'var(--ink)'}">${w.rate}%（${w.n}题）</span></div>`; }).join('')
          : '<div style="font-size:12.5px;color:var(--ink-2)">各考点练习量还不足（≥2 题才统计），继续保持</div>'}
        ` : '<div class="empty"><span class="ei">🔁</span>还没有举一反三练习记录。孩子做题后点「生成练习题」作答，这里自动汇总。</div>'}
      </div>
      <div class="card no-print"><h3>🎤 费曼讲解复核 —— ${esc(nick(kid.name))}</h3>
        <div style="font-size:12px;color:var(--ink-2);margin-bottom:8px">低分（&lt;80）讲解记录可人工复核改分；「经复核改判」的记录会计入误判统计。</div>
        <div id="feynman-low-${kid.id}"><div style="font-size:12.5px;color:var(--ink-2)">读取中…</div></div>
      </div>
      <div class="card no-print"><h3>🚩 答案复核队列（两个孩子）</h3>
        <div style="font-size:12px;color:var(--ink-2);margin-bottom:8px">被标记「答案有误/解析不清」或 AI 置信度为「低」的题目汇总在此；人工编辑答案后即「已确认」锁定，AI 不再覆盖。</div>
        <div id="answer-queue"><div style="font-size:12.5px;color:var(--ink-2)">读取中…</div></div>
      </div>
    </div>
    <div class="card no-print"><h3>🤖 AI 识别配置（WorkBuddy AI · 火山方舟通道）</h3>
      <div id="vlm-status-line" style="font-size:13px;margin-bottom:8px">读取中…</div>
      <div class="row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <input id="vlm-key" type="password" placeholder="粘贴 API Key（sk-...）" style="flex:1;min-width:240px;padding:8px 10px;border:1px solid var(--line);border-radius:8px">
        <input id="vlm-model" placeholder="模型（默认 doubao-seed-2-0-lite-260428）" style="flex:1;min-width:240px;padding:8px 10px;border:1px solid var(--line);border-radius:8px">
        <button class="btn sm" onclick="saveVlmCfg()">保存</button>
      </div>
      <div style="font-size:12px;color:var(--ink-2);margin-top:8px">Key 保存在服务端、保存立即生效（无需重启/重新发布）。获取方式：火山方舟控制台 console.volcengine.com/ark → API Key 管理。</div>
    </div>
    <div class="card no-print"><h3>🔒 修改管理员密码（仅 sier 本人）</h3>
      <div class="row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <input id="pw-old" type="password" placeholder="当前密码" style="flex:1;min-width:160px;padding:8px 10px;border:1px solid var(--line);border-radius:8px" autocomplete="current-password">
        <input id="pw-new" type="password" placeholder="新密码（至少 6 位）" style="flex:1;min-width:160px;padding:8px 10px;border:1px solid var(--line);border-radius:8px" autocomplete="new-password">
        <input id="pw-new2" type="password" placeholder="再输一遍新密码" style="flex:1;min-width:160px;padding:8px 10px;border:1px solid var(--line);border-radius:8px" autocomplete="new-password">
        <button class="btn sm" onclick="changePwd()">修改</button>
      </div>
      <div style="font-size:12px;color:var(--ink-2);margin-top:8px">修改后下次登录生效（当前已登录状态不受影响）。两个孩子的账号密码固定不可改：遥遥 ayao / 654321，通通 atong / 123456。</div>
    </div>
    <div class="card"><h3>👨‍👦‍👦 双娃对比一览（数据完全隔离，此处仅汇总对比）</h3>
      <table class="tb"><tr><th>孩子</th><th>错题总数</th><th>已消灭</th><th>消灭率</th><th>连续打卡</th><th>积分</th><th>顽固错题</th></tr>
      ${await Promise.all(users.map(async u => {
        const dd = await loadData(u.id);
        const k = dd.questions.filter(q => q.status === 'mastered').length;
        return `<tr><td><b>${esc(nick(u.name))}</b>（${esc(u.grade)}）</td><td>${dd.questions.length}</td><td>${k}</td>
          <td>${dd.questions.length ? Math.round(k / dd.questions.length * 100) : 0}%</td>
          <td>${calcStreak(dd.checkins)} 天</td><td>${dd.points}</td>
          <td>${dd.questions.filter(q => q.wrongCount >= 3 && q.status === 'active').length}</td></tr>`;
      })).then(rows => rows.join(''))}
      </table></div>`;
  api('/api/vlm-status').then(st => {
    const el = $('#vlm-status-line');
    if (el) el.innerHTML = st.configured
      ? '✅ 已配置 · 模型 <b>' + esc(st.model) + '</b> · Key ' + esc(st.keyPreview)
      : '⚠️ 未配置 API Key —— AI 识别停用中，录入仍可手动/框选使用';
  }).catch(() => {});
  loadFeynmanLow(kid.id);
  loadAnswerQueue();
  await loadData(kid.id); // 恢复当前查看的 kid 数据
}
// --- N4 家长复核队列：被标记「答案有误」或低置信度的题（跨两个孩子汇总） ---
async function loadAnswerQueue() {
  const box = $('#answer-queue'); if (!box) return;
  try {
    const kids = students();
    const all = await Promise.all(kids.map(k => api('/api/data?userId=' + k.id).catch(() => null)));
    const flagged = [];
    all.forEach((d, i) => (d ? d.questions : []).forEach(q => {
      if (q.answerFlag || ((q.answerMeta || {}).confidence === '低' && !q.answerLocked)) flagged.push({ q, kid: kids[i] });
    }));
    if (!flagged.length) { box.innerHTML = '<div class="empty"><span class="ei">✅</span>复核队列清空——没有被标记的答案，也没有低置信度答案</div>'; return; }
    box.innerHTML = flagged.map(({ q, kid }) => `
      <div style="border:1px solid var(--line);border-radius:9px;padding:9px 11px;margin-bottom:8px;font-size:12.5px">
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <span class="tag blue">${SUB_ICON[q.subject] || ''}${esc(q.subject)}</span><span class="tag grey">${esc(q.knowledgePoint)}</span>
          <span class="tag gold">👤 ${esc(nickOf(kid))}</span>
          ${q.answerFlag ? `<span class="tag red">🚩 ${esc(q.answerFlag.by)} 标记${q.answerFlag.note ? '：' + esc(q.answerFlag.note) : ''}</span>` : ''}
          ${(q.answerMeta || {}).confidence === '低' && !q.answerFlag ? '<span class="tag red">置信度低</span>' : ''}
        </div>
        <div style="color:var(--ink-2);margin:5px 0">${esc((q.content || '').slice(0, 50))}${(q.content || '').length > 50 ? '…' : ''}</div>
        <div style="display:flex;gap:6px">
          <button class="btn ghost sm" onclick="openAnswerReview('${q.id}','${kid.id}')">👀 查看/编辑答案</button>
          ${q.answerFlag ? `<button class="btn ghost sm" onclick="clearAnswerFlag('${q.id}','${kid.id}')">✔️ 标记已处理</button>` : ''}
        </div>
      </div>`).join('');
  } catch (e) { box.innerHTML = '<div style="font-size:12.5px;color:var(--red)">读取失败：' + esc(e.message) + '</div>'; }
}
window.openAnswerReview = async (qid, kidId) => { await loadData(kidId); openQuestion(qid); };
window.clearAnswerFlag = async (qid, kidId) => {
  try {
    await api('/api/questions?id=' + qid, 'PUT', { clearFlag: true });
    toast('已标记处理', 'ok');
    loadAnswerQueue();
  } catch (e) { toast(e.message, 'err'); }
};
// --- 教练室：费曼低分讲解复核 + 人工改分 + 误判统计（v2.2 BUG-2） ---
async function loadFeynmanLow(kidId) {
  const box = $('#feynman-low-' + kidId); if (!box) return;
  try {
    const [low, all] = await Promise.all([
      api('/api/feynman/log?low=1&userId=' + kidId),
      api('/api/feynman/log?userId=' + kidId)
    ]);
    const revisedCnt = (all || []).filter(r => r.revised).length;
    const eff = r => r.revised ? (r.revisedScore ?? r.score) : r.score;
    box.innerHTML = `
      ${all.length ? `<div style="font-size:12.5px;margin-bottom:8px">累计讲解 <b>${all.length}</b> 次 ｜ 误判复核改判 <b style="color:${revisedCnt ? 'var(--gold)' : 'var(--green)'}">${revisedCnt}</b> 次</div>` : ''}
      ${low.length ? low.slice(0, 8).map(r => `
        <div style="border:1px solid var(--line);border-radius:9px;padding:9px 11px;margin-bottom:8px;font-size:12.5px">
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <span class="tag ${eff(r) >= 80 ? 'green' : eff(r) >= 60 ? 'gold' : 'red'}">${eff(r)} 分${r.revised ? '（原 ' + r.score + '，已改判）' : ''}</span>
            <span class="tag grey">${SUB_ICON[r.subject] || ''}${esc(r.kp || '')}</span>
            ${r.method ? `<span class="tag blue">${esc(r.method)}</span>` : ''}
            <span style="color:var(--ink-2);font-size:11.5px">${(r.at || '').slice(0, 10)}</span>
          </div>
          <div style="color:var(--ink-2);margin:5px 0;max-height:54px;overflow:hidden">🎤 「${esc((r.transcript || '').slice(0, 90))}…」</div>
          <div style="display:flex;gap:6px;align-items:center">
            <input type="number" min="0" max="100" placeholder="改分" id="fey-re-${r.id}" style="width:74px;padding:5px 8px;border:1px solid var(--line);border-radius:7px">
            <button class="btn ghost sm" onclick="feynmanRescore('${r.id}','${kidId}')">✏️ 人工改分</button>
          </div>
        </div>`).join('')
      : '<div class="empty"><span class="ei">🎤</span>没有低分讲解记录——孩子讲题都过关了，或还没用过费曼模式</div>'}`;
  } catch (e) { box.innerHTML = '<div style="font-size:12.5px;color:var(--red)">读取失败：' + esc(e.message) + '</div>'; }
}
window.feynmanRescore = async (recId, kidId) => {
  const v = +($('#fey-re-' + recId) || {}).value;
  if (!(v >= 0 && v <= 100)) return toast('请输入 0-100 的分数', 'err');
  await api('/api/feynman/log?id=' + recId, 'PUT', { score: v, verdict: v >= 80 ? 'correct' : v >= 50 ? 'partial' : 'wrong' });
  toast('已改分并标注「经复核改判」', 'ok');
  loadFeynmanLow(kidId);
};
window.changePwd = async () => {
  const oldP = $('#pw-old').value, newP = $('#pw-new').value, newP2 = $('#pw-new2').value;
  if (!oldP || !newP) return toast('请填写当前密码和新密码', 'err');
  if (newP !== newP2) return toast('两次输入的新密码不一致', 'err');
  try {
    await api('/api/passwd', 'POST', { oldPassword: oldP, newPassword: newP });
    $('#pw-old').value = ''; $('#pw-new').value = ''; $('#pw-new2').value = '';
    toast('密码已修改，下次登录请用新密码', 'ok');
  } catch (e) { toast(e.message, 'err'); }
};
window.saveVlmCfg = async () => {
  const b = {};
  const k = $('#vlm-key').value.trim(), m = $('#vlm-model').value.trim();
  if (k) b.apiKey = k;
  if (m) b.model = m;
  if (!k && !m) return toast('请至少填写一项', 'err');
  try {
    await api('/api/vlm-config', 'POST', b);
    toast('AI 识别配置已保存，立即生效', 'ok');
    viewCoach(S.coachKid);
  } catch (e) { toast(e.message, 'err'); }
};
function weeklyInsight(name, { wkNew, wkReviews, wkKilled, weak, qs }) {
  if (!qs.length) return name + ' 的错题铺还是空的，本周先陪他录入第一份试卷的错题，迈出第一步。';
  if (wkKilled >= 5) return name + ' 本周状态火热🔥，消灭了 ' + wkKilled + ' 道错题！注意保持节奏，' + (weak[0] ? '下一步主攻「' + weak[0].k.split('|')[1] + '」。' : '可向全科推进。');
  if (wkReviews === 0 && wkNew === 0) return name + ' 本周完全没有碰错题铺 ⚠️。建议约定每天晚饭后 15 分钟「岛上打卡」，家长陪同第一周。';
  if (wkNew > 0 && wkReviews === 0) return name + ' 本周录了 ' + wkNew + ' 道新错题但一道都没复习——录入不复习等于白录，今晚先把队列里到期的题刷掉。';
  if (weak[0] && weak[0].n >= 3) return name + ' 的「' + weak[0].k.split('|')[1] + '」已积了 ' + weak[0].n + ' 道在修错题（累计错 ' + weak[0].wrong + ' 次），是最集中的短板，建议周末安排一次专项突破（L1-L5 + 费曼讲解）。';
  return name + ' 本周稳步前进（复习 ' + wkReviews + ' 次 / 消灭 ' + wkKilled + ' 道），' + (weak[0] ? '重点关注「' + weak[0].k.split('|')[1] + '」。' : '继续保持！');
}
// （目标设定 UI 已按需求 4.3 移除，改为「各科错题列表」；后端 /api/goals 接口与历史数据保留，如需恢复可直接加回入口）
// 打印/导出错题本：先弹学科筛选（单选/多选/全选），按学科分组排版；「全部学生」视图再按学生分组
// mode：'print'=生成打印版（含 PDF 下载）；'word'=直接生成 Word 文档下载（v3.1）
// =====================================================
// 打印 / 导出错题本（2026-12-03 重写）
//  原实现的唯一筛选维度是「学科」，导致只能整本打印、无法只打某天或某几道题。
//  现改为三段式：① 选时间范围（全部/近7天/近30天/本月/自定义/今天/昨天）
//                ② 选学科（可多选）③ 逐题勾选 → 生成打印版或 Word
// =====================================================
let PP = null;

function ppDay(offset) {
  const d = new Date(); d.setDate(d.getDate() - (offset || 0));
  return d.toISOString().slice(0, 10);
}
function ppFiltered() {
  if (!PP) return [];
  const now = new Date(today() + 'T00:00:00').getTime();
  const DAY = 86400000;
  return PP.all.filter(q => {
    if (PP.subs.length && !PP.subs.includes(q.subject)) return false;
    const d = String(q.createdAt || '').slice(0, 10);
    if (PP.range === 'all') return true;
    if (!d) return false;
    const gap = Math.round((now - new Date(d + 'T00:00:00').getTime()) / DAY);
    if (PP.range === '7') return gap >= 0 && gap <= 6;
    if (PP.range === '30') return gap >= 0 && gap <= 29;
    if (PP.range === 'month') return d.slice(0, 7) === today().slice(0, 7);
    if (PP.range === 'custom') {
      if (PP.from && d < PP.from) return false;
      if (PP.to && d > PP.to) return false;
      return true;
    }
    return true;
  });
}
function ppRangeText() {
  if (!PP) return '';
  if (PP.range === 'all') return '全部时间';
  if (PP.range === '7') return '近 7 天';
  if (PP.range === '30') return '近 30 天';
  if (PP.range === 'month') return '本月';
  if (PP.range === 'custom') {
    if (PP.from && PP.to && PP.from === PP.to) return PP.from;
    return (PP.from || '最早') + ' 至 ' + (PP.to || '今天');
  }
  return '';
}

window.openPrintPicker = async (targetId, mode) => {
  mode = mode || 'print';
  const tid = String(targetId || 'all');
  let qs = [], u = null;
  try {
    if (tid === 'all') qs = (S.data.questions || []).slice();
    else { const d = await loadData(tid); qs = (d.questions || []).slice(); u = d.user; }
  } catch (e) { return toast('读取错题失败：' + e.message, 'err'); }
  if (!qs.length) return toast('还没有错题可以' + (mode === 'word' ? '导出' : '打印'), 'err');
  const present = SUBJECTS.filter(s => qs.some(q => q.subject === s));
  PP = { tid, mode, user: u, range: '30', from: '', to: '', all: qs, subs: present.slice(), sel: new Set() };
  // 近 30 天若一道题都没有，自动退化为「全部」，避免一打开就是空列表
  PP.sel = new Set();
  if (!ppFiltered().length) { PP.range = 'all'; }
  PP.sel = new Set(ppFiltered().map(q => q.id));
  openModal(`
    <button class="modal-close" onclick="closeModal()">×</button>
    <h2>${mode === 'word' ? '📝 导出错题本 Word' : '🖨️ 打印错题本'} —— 选范围、挑题目</h2>
    <div style="font-size:12.5px;color:var(--ink-2);margin-bottom:10px">先选时间范围与学科，再在下面<b>逐题勾选</b>要${mode === 'word' ? '导出' : '打印'}的题（默认全选）。生成后可直接打印或另存为 PDF。</div>
    <div class="pp-bar">
      <label style="font-size:13px">时间范围
        <select id="pp-range" onchange="ppSetRange(this.value)">
          <option value="all">全部</option>
          <option value="7">近 7 天</option>
          <option value="30">近 30 天</option>
          <option value="month">本月</option>
          <option value="custom">自定义区间</option>
        </select>
      </label>
      <span id="pp-custom" style="display:none;font-size:13px">
        <input type="date" id="pp-from" onchange="ppSetDate()"> 至 <input type="date" id="pp-to" onchange="ppSetDate()">
      </span>
      <button class="btn ghost sm" onclick="ppQuick(0)">今天</button>
      <button class="btn ghost sm" onclick="ppQuick(1)">昨天</button>
    </div>
    <div id="pp-subs" style="display:flex;flex-wrap:wrap;gap:12px;margin:8px 0"></div>
    <div class="pp-tools">
      <label style="font-size:13px"><input type="checkbox" id="pp-allck" onchange="ppToggleAll(this.checked)"> 全选当前列表</label>
      <button class="btn ghost sm" onclick="ppReverse()">反选</button>
      <span id="pp-cnt" style="font-size:12.5px;color:var(--ink-2)"></span>
      <span style="margin-left:auto;font-size:12px;color:var(--ink-2)">当前范围共 <b id="pp-total">0</b> 题</span>
    </div>
    <div id="pp-list" class="pp-list"></div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
      <button class="btn ghost" onclick="closeModal()">取消</button>
      <button class="btn" onclick="ppGenerate()">${mode === 'word' ? '📝 生成 Word 文档' : '🖨️ 生成打印版'}</button>
    </div>`);
  $('#pp-range').value = PP.range;
  ppRender();
};

window.ppSetRange = v => {
  if (!PP) return;
  PP.range = v;
  const c = $('#pp-custom');
  if (c) c.style.display = v === 'custom' ? '' : 'none';
  if (v === 'custom') {
    if (!$('#pp-from').value) { $('#pp-from').value = PP.from || ppDay(30); PP.from = $('#pp-from').value; }
    if (!$('#pp-to').value) { $('#pp-to').value = PP.to || today(); PP.to = $('#pp-to').value; }
  }
  PP.sel = new Set(ppFiltered().map(q => q.id));
  ppRender();
};
window.ppSetDate = () => {
  if (!PP) return;
  PP.from = $('#pp-from').value; PP.to = $('#pp-to').value;
  PP.sel = new Set(ppFiltered().map(q => q.id));
  ppRender();
};
window.ppQuick = d => {
  if (!PP) return;
  const day = ppDay(d);
  PP.range = 'custom'; PP.from = day; PP.to = day;
  $('#pp-range').value = 'custom';
  $('#pp-custom').style.display = '';
  $('#pp-from').value = day; $('#pp-to').value = day;
  PP.sel = new Set(ppFiltered().map(q => q.id));
  ppRender();
};
function ppSubToggle(s, on) {
  if (!PP) return;
  if (on) { if (!PP.subs.includes(s)) PP.subs.push(s); }
  else PP.subs = PP.subs.filter(x => x !== s);
  PP.sel = new Set(ppFiltered().map(q => q.id));
  ppRender();
}
window.ppToggleAll = on => {
  if (!PP) return;
  const list = ppFiltered();
  if (on) list.forEach(q => PP.sel.add(q.id));
  else list.forEach(q => PP.sel.delete(q.id));
  ppRender(true);
};
window.ppReverse = () => {
  if (!PP) return;
  ppFiltered().forEach(q => { if (PP.sel.has(q.id)) PP.sel.delete(q.id); else PP.sel.add(q.id); });
  ppRender(true);
};
window.ppPick = (id, on) => {
  if (!PP) return;
  if (on) PP.sel.add(id); else PP.sel.delete(id);
  ppRender(true);
};
function ppRender(keepScroll) {
  if (!PP) return;
  const listEl = $('#pp-list'); if (!listEl) return;
  const sc = keepScroll ? listEl.scrollTop : 0;
  // 学科
  const sd = $('#pp-subs');
  if (sd) sd.innerHTML = SUBJECTS.map(s => {
    const n = PP.all.filter(q => q.subject === s).length;
    if (!n) return '';
    return `<label style="font-size:13px"><input type="checkbox" ${PP.subs.includes(s) ? 'checked' : ''} onchange="ppSubToggle('${s}',this.checked)"> ${SUB_ICON[s] || ''}${s}<span style="color:var(--ink-2);font-size:11.5px"> ${n}</span></label>`;
  }).join('');
  const list = ppFiltered();
  const LIMIT = 400;
  const shown = list.slice(0, LIMIT);
  listEl.innerHTML = shown.length ? shown.map(q => {
    const d = String(q.createdAt || '').slice(5, 10).replace('-', '/');
    const on = PP.sel.has(q.id);
    const txt = String(q.content || '').replace(/\s+/g, ' ').slice(0, 46);
    return `<label class="pp-item${on ? ' on' : ''}">
      <input type="checkbox" ${on ? 'checked' : ''} onchange="ppPick('${q.id}',this.checked)">
      <span class="pp-d">${d}</span>
      <span class="pp-s">${SUB_ICON[q.subject] || ''}${esc(q.subject)}</span>
      <span class="pp-t">${esc(txt)}${String(q.content || '').length > 46 ? '…' : ''}${q.figureImg ? ' <b style="color:#c95f7d">🖼️</b>' : ''}</span>
      <span class="pp-m">${esc(q.knowledgePoint || '')}</span>
    </label>`;
  }).join('') : '<div style="padding:18px;text-align:center;color:var(--ink-2);font-size:13px">这个范围内没有错题，换个时间范围试试</div>';
  if (list.length > LIMIT) listEl.innerHTML += `<div style="padding:8px;font-size:12px;color:#a33;text-align:center">仅显示前 ${LIMIT} 条，请缩小时间范围</div>`;
  const cnt = $('#pp-cnt'); if (cnt) cnt.textContent = '已勾选 ' + PP.sel.size + ' 题';
  const tot = $('#pp-total'); if (tot) tot.textContent = list.length;
  const ck = $('#pp-allck');
  if (ck) ck.checked = list.length > 0 && list.every(q => PP.sel.has(q.id));
  listEl.scrollTop = sc;
}
window.ppGenerate = () => {
  if (!PP) return;
  const picked = PP.all.filter(q => PP.sel.has(q.id));
  if (!picked.length) return toast('请至少勾选一道题', 'err');
  const mode = PP.mode, tid = PP.tid;
  const rng = ppRangeText();
  const subs = SUBJECTS.filter(s => picked.some(q => q.subject === s));
  closeConfirmed();
  const stamp = today() + (rng && rng !== '全部时间' ? ' · 范围 ' + rng : '');
  let title, body;
  if (tid === 'all') {
    title = '🌸 全部学生的错题本';
    body = `<div class="p-sub">${stamp} ｜ 共 ${picked.length} 题（${subs.join('、')}）｜ 桃花岛 · 逍遥错题铺</div>` + ppMergedSections(picked);
  } else {
    const u = PP.user || {};
    title = `🌸 ${esc(u.name || '')} 的错题本`;
    body = `<div class="p-sub">${esc(u.grade || '')} ${esc(u.school || '')} ｜ ${stamp} ｜ 共 ${picked.length} 题（${subs.join('、')}）｜ 桃花岛 · 逍遥错题铺</div>` + subjectSections(picked);
  }
  if (mode === 'word') return downloadWord(title, body);
  printHtml(title, body);
};
// 按学生分组（「全部学生」视图用），保持与科目分组一致
function ppMergedSections(picked) {
  const kids = students();
  return kids.map(k => {
    const kqs = picked.filter(q => q.userId === k.id);
    if (!kqs.length) return '';
    return `<h2 style="margin:16px 0 6px">👤 ${esc(nick(k.name))}（${esc(k.grade)}）· ${kqs.length} 道</h2>` + subjectSections(kqs);
  }).join('');
}
function subjectSections(qs) {
  return SUBJECTS.filter(s => qs.some(q => q.subject === s)).map(s => {
    const list = qs.filter(q => q.subject === s).sort((a, b) => a.createdAt < b.createdAt ? -1 : 1);
    return `<h3 style="margin:18px 0 8px;border-bottom:2px solid #c95f7d;padding-bottom:4px">${SUB_ICON[s] || ''} ${s}（${list.length} 道）</h3>` +
      list.map((q, i) => `<div class="pq"><span class="pn">${i + 1}.【${esc(q.qtype)}·${esc(q.knowledgePoint)}·${'⭐'.repeat(q.difficulty)}·${q.points || 5}分】</span>
      ${q.status === 'mastered' ? '✅' : ''}<br>${esc(q.content)}
      ${q.figureImg ? `<div style="margin:6px 0"><img src="${q.figureImg}" style="max-width:300px;max-height:260px;display:block;border-radius:4px"></div>` : ''}
      ${q.hasFigure && q.figureDesc ? `<br><i>（图：${esc(q.figureDesc)}）</i>` : ''}
      ${(q.images || []).map(im => `<img src="${im}" style="max-width:300px;display:block;margin:6px 0">`).join('')}
      ${q.answer ? `<br><b>解析：</b>${esc(q.answer)}` : ''}<br>
      <small style="color:#999">错因：${esc(q.errorCause || '未归因')} ｜ 已错 ${q.wrongCount} 次 ｜ 掌握度 ${q.mastery}%</small></div>`).join('');
  }).join('');
}
function printMergedBank(subs, mode) {
  mode = mode || 'print';
  const qs = (S.data.questions || []).filter(q => subs.includes(q.subject));
  if (!qs.length) return toast('所选学科暂时没有错题', 'err');
  const kids = students();
  const title = '🌸 全部学生的错题本';
  const body = `
    <div class="p-sub">${today()} ｜ 共 ${qs.length} 题（${subs.join('、')}）｜ 桃花岛 · 逍遥错题铺</div>
    ${kids.map(k => {
      const kqs = qs.filter(q => q.userId === k.id);
      if (!kqs.length) return '';
      return `<h2 style="margin:16px 0 6px">👤 ${esc(nick(k.name))}（${esc(k.grade)}）· ${kqs.length} 道</h2>` + subjectSections(kqs);
    }).join('')}`;
  if (mode === 'word') return downloadWord(title, body);
  printHtml(title, body);
}
window.printKidBank = async kidId => { openPrintPicker(kidId); };
window.printKidAnalysis = async kidId => {
  const d = await loadData(kidId);
  const qs = d.questions;
  const causes = groupCount(qs.filter(q => q.errorCause), 'errorCause');
  const kpMap = {};
  qs.forEach(q => { (kpMap[q.subject + '·' + q.knowledgePoint] = kpMap[q.subject + '·' + q.knowledgePoint] || []).push(q.mastery); });
  const weak = Object.entries(kpMap).map(([k, a]) => [k, Math.round(a.reduce((x, y) => x + y) / a.length)]).sort((a, b) => a[1] - b[1]);
  printHtml(`🌸 ${esc(d.user.name)} 错题分析报告`, `
    <div class="p-sub">${esc(d.user.grade)} ${esc(d.user.school)} ｜ ${today()} ｜ 桃花岛 · 逍遥错题铺</div>
    <div class="report-line"><span>错题总数</span><b>${qs.length}</b></div>
    <div class="report-line"><span>已消灭 / 消灭率</span><b>${qs.filter(q => q.status === 'mastered').length} / ${qs.length ? Math.round(qs.filter(q => q.status === 'mastered').length / qs.length * 100) : 0}%</b></div>
    <div class="report-line"><span>真错 / 假错</span><b>${qs.filter(q => !q.isFalse).length} / ${qs.filter(q => q.isFalse).length}</b></div>
    <h3 style="margin:16px 0 8px">错因分布</h3>${causes.length ? barChart(causes) : '<p>暂无</p>'}
    <h3 style="margin:16px 0 8px">知识点掌握度排行（由弱到强）</h3>
    ${weak.map(w => `<div class="bar-row"><span class="bl">${esc(w[0])}</span><div class="bar-track"><div class="bar-fill" style="width:${w[1]}%"></div></div><span class="bv">${w[1]}%</span></div>`).join('') || '<p>暂无</p>'}`);
};

// =====================================================
// 通用：模态 / 打印
// =====================================================
// v3.1 浮窗保护：点遮罩不关闭；关闭前确认未保存改动；表单草稿自动保存（localStorage）
let MODAL_SNAPSHOT = null;
function draftKey(scope, field) { return 'tp_draft|' + scope + '|' + field; }
function setupDraftAutosave(scope) {
  scope = String(scope || '');
  if (!scope) { MODAL_SNAPSHOT = null; return; }
  const root = $('#modal-root');
  const els = [...root.querySelectorAll('[data-draft]')];
  els.forEach(el => {
    const key = draftKey(scope, el.dataset.draft);
    const saved = localStorage.getItem(key);
    if (saved !== null) {                       // 重新打开同一浮窗时自动恢复草稿
      if (el.type === 'checkbox') el.checked = saved === '1';
      else el.value = saved;
    }
    const save = () => {
      const v = el.type === 'checkbox' ? (el.checked ? '1' : '0') : el.value;
      if (v) localStorage.setItem(key, v); else localStorage.removeItem(key);
    };
    el.addEventListener('input', save);
    el.addEventListener('change', save);
  });
  MODAL_SNAPSHOT = els.map(el => el.type === 'checkbox' ? el.checked : el.value);
}
function modalChanged() {
  if (!MODAL_SNAPSHOT) return false;
  const root = $('#modal-root'); if (!root) return false;
  const els = [...root.querySelectorAll('[data-draft]')];
  if (els.length !== MODAL_SNAPSHOT.length) return true;
  return els.some((el, i) => (el.type === 'checkbox' ? el.checked : el.value) !== MODAL_SNAPSHOT[i]);
}
function clearDrafts(scope) {
  const p = 'tp_draft|' + scope + '|';
  Object.keys(localStorage).filter(k => k.startsWith(p)).forEach(k => localStorage.removeItem(k));
}
window.clearDrafts = clearDrafts;
function openModal(html, draftScope) {
  $('#modal-root').innerHTML = '<div class="modal-mask"><div class="modal">' + html + '</div></div>';
  setupDraftAutosave(draftScope);
}
function doCloseModal() { MODAL_SNAPSHOT = null; $('#modal-root').innerHTML = ''; }
// 用户主动关闭（× 按钮/取消按钮）：有未保存改动先确认（草稿已自动暂存，重开可恢复）
window.closeModal = () => {
  if (MODAL_SNAPSHOT && modalChanged()) {
    if (!confirm('浮窗里有未保存的修改（已自动暂存草稿，重新打开可恢复）。确定要关闭吗？')) return;
  }
  doCloseModal();
};
// 程序化静默关闭（保存/删除/恢复成功后自动关，不弹确认）
window.closeConfirmed = () => { doCloseModal(); };
// v3.1：打印/导出统一样式（printHtml 弹窗与 Word 导出共用同一套 CSS）
const PRINT_CSS = `body{font-family:"Microsoft YaHei",serif;max-width:760px;margin:24px auto;padding:0 18px;color:#333;line-height:1.8}
h2{text-align:center;font-size:21px;margin-bottom:4px}.p-sub{text-align:center;font-size:12px;color:#888;margin-bottom:22px}
.pq{margin:16px 0;font-size:14px;page-break-inside:avoid}.pn{font-weight:700;color:#c95f7d}
.report-line{display:flex;justify-content:space-between;padding:8px 4px;border-bottom:1px dashed #e5c9d2;font-size:14px}
.bar-row{display:flex;align-items:center;gap:9px;margin:7px 0;font-size:12.5px}.bl{width:150px;text-align:right;color:#777}
.bar-track{flex:1;background:#f6ecef;border-radius:5px;height:15px;overflow:hidden}
.bar-fill{height:100%;background:linear-gradient(90deg,#e8879f,#c95f7d)}
.insight{background:#fdf6e7;border-left:4px solid #d9a441;padding:12px 16px;border-radius:8px}
table.tb{width:100%;border-collapse:collapse;font-size:12.5px;margin:6px 0}
.tb th{background:#fdf1f4;color:#c95f7d;padding:6px 8px;text-align:left}
.tb td{padding:6px 8px;border-bottom:1px solid #f0dde3;vertical-align:top}
del{color:#c2305a;background:#fdeef1;text-decoration:line-through}
ins{color:#2e8b5e;background:#ecf8f1;text-decoration:none}
mark{background:#fdf0c8;padding:0 2px}
.tag{display:inline-block;padding:1px 8px;border-radius:12px;font-size:11px;background:#fdf1f4;color:#c95f7d;border:1px solid #f0dde3;margin:1px}`;
// ---------- v3.1 统一 Word 下载器（html-docx-js，CDN 三级回退；生成真实可编辑 .docx） ----------
const HTML_DOCX_CDNS = [
  'https://cdn.jsdelivr.net/npm/html-docx-js@0.3.1/dist/html-docx.js',
  'https://cdnjs.cloudflare.com/ajax/libs/html-docx-js/0.3.1/html-docx.min.js',
  'https://unpkg.com/html-docx-js@0.3.1/dist/html-docx.js'
];
function loadHtmlDocx() {
  return new Promise((res, rej) => {
    if (window.htmlDocx) return res(window.htmlDocx);
    let i = 0;
    const next = () => {
      if (i >= HTML_DOCX_CDNS.length) return rej(new Error('CDN 加载失败'));
      const s = document.createElement('script');
      s.src = HTML_DOCX_CDNS[i++];
      s.onload = () => window.htmlDocx ? res(window.htmlDocx) : next();
      s.onerror = next;
      document.head.appendChild(s);
    };
    next();
  });
}
// 组装完整 HTML 文档（html-docx-js 要求 html/head/body 完整结构 + 内联样式）
function docxHtml(title, bodyHtml) {
  return '<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" '
    + 'xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8">'
    + '<title>' + title + '</title><style>' + PRINT_CSS + '</style></head>'
    + '<body><h2>' + title + '</h2>' + bodyHtml + '</body></html>';
}
async function downloadWord(title, bodyHtml) {
  try {
    toast('正在生成 Word 文档…', 'ok');
    const hd = await loadHtmlDocx();
    const blob = hd.asBlob(docxHtml(title, bodyHtml)); // application/vnd.openxmlformats-officedocument.wordprocessingml.document
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (String(title).replace(/[\\/:*?"<>|]/g, '').trim() || '桃花岛导出') + '.docx';
    document.body.appendChild(a); a.click(); a.remove();
    toast('Word 文档已开始下载（可用 Word/WPS 直接编辑）', 'ok');
  } catch (e) {
    toast('Word 组件加载失败（网络异常）。可行替代：点「🖨️ 打印」→ 目标打印机选「另存为 PDF」', 'err');
  }
}
window.downloadWord = downloadWord;
function printHtml(title, body) {
  const w = window.open('', '_blank');
  if (!w) return toast('浏览器拦截了弹出窗口，请允许弹窗后重试', 'err');
  w.document.write(`<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>${title}</title>
    <style>${PRINT_CSS}
    @media print{button{display:none}}</style></head><body><h2>${title}</h2>${body}
    <div id="p-actions" style="text-align:center;margin:24px"><button onclick="window.print()" style="padding:10px 30px;font-size:15px;background:#c95f7d;color:#fff;border:none;border-radius:8px;cursor:pointer">🖨️ 打印</button>
    <button id="btn-pdf" onclick="downloadPdf()" style="padding:10px 30px;font-size:15px;background:#4a7dbd;color:#fff;border:none;border-radius:8px;cursor:pointer;margin-left:12px">📄 下载PDF</button>
    <button id="btn-docx" onclick="downloadWordFromPrint()" style="padding:10px 30px;font-size:15px;background:#3d9e6a;color:#fff;border:none;border-radius:8px;cursor:pointer;margin-left:12px">📝 下载Word</button></div>
    <script>
    function collectBody(){ var s=''; for (var i=0;i<document.body.children.length;i++){ var el=document.body.children[i];
      if (el.id==='p-actions'||el.tagName==='SCRIPT') continue; s += el.outerHTML; } return s; }
    function downloadWordFromPrint(){
      try {
        if (window.opener && window.opener.downloadWord) { window.opener.downloadWord(document.title, collectBody()); return; }
      } catch(e) {}
      alert('当前窗口无法调用导出组件（弹窗被浏览器隔离）。可行替代：点「🖨️ 打印」→ 目标打印机选「另存为 PDF」，或复制内容到 Word。');
    }
    <\/script>
    <script>window.__pdfFb = function(u){ var s = document.createElement('script'); s.src = u; document.head.appendChild(s); };<\/script>
    <script src="https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js" onerror="__pdfFb('https://unpkg.com/html2canvas@1.4.1/dist/html2canvas.min.js')"></script>
    <script src="https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js" onerror="__pdfFb('https://unpkg.com/jspdf@2.5.1/dist/jspdf.umd.min.js')"></script>
    <script>
    function downloadPdf(){
      var btn = document.getElementById('btn-pdf');
      if (!window.html2canvas || !window.jspdf) { alert('PDF 组件未加载成功（网络异常），请改用「打印」→ 目标打印机选择「另存为 PDF」。'); return; }
      btn.disabled = true;
      var actions = document.getElementById('p-actions');
      actions.style.display = 'none';
      // 与打印版一致的 A4 排版：13mm 页边距，按块打包分页，块不跨页切断（超高块除外），页脚加页码
      var PAGE_W = 210, PAGE_H = 297, MARGIN = 13;
      var CW = PAGE_W - MARGIN * 2, CH = PAGE_H - MARGIN * 2;
      var SCALE = 2;
      var els = [];
      for (var i = 0; i < document.body.children.length; i++) {
        var el0 = document.body.children[i];
        if (el0.id === 'p-actions' || el0.tagName === 'SCRIPT') continue;
        els.push(el0);
      }
      var rendered = [], idx = 0;
      var fail = function(e){
        actions.style.display = '';
        alert('PDF 生成失败：' + (e && e.message ? e.message : e) + '，可改用「打印」→「另存为 PDF」。');
        btn.textContent = '📄 下载PDF'; btn.disabled = false;
      };
      var finish = function(){
        actions.style.display = '';
        try {
          var jsPDF = window.jspdf.jsPDF;
          var pdf = new jsPDF('p', 'mm', 'a4');
          var yMm = 0, prevMbMm = 0;
          var newPage = function(){ pdf.addPage(); yMm = 0; prevMbMm = 0; };
          for (var k = 0; k < rendered.length; k++) {
            var it = rendered[k];
            var ppm = it.c.width / CW; // 画布像素/mm（内容宽度铺满 A4 内容区）
            var hMm = it.c.height / ppm;
            if (hMm <= CH) {
              var gapMm = yMm > 0 ? Math.max(prevMbMm, it.mt / ppm) : 0;
              if (yMm > 0 && yMm + gapMm + hMm > CH) { newPage(); gapMm = 0; }
              yMm += gapMm;
              pdf.addImage(it.c.toDataURL('image/jpeg', 0.92), 'JPEG', MARGIN, MARGIN + yMm, CW, hMm);
              yMm += hMm;
              prevMbMm = it.mb / ppm;
            } else {
              // 比一整页还高的大块：新起一页后按页切片（与打印对长块的分页一致）
              if (yMm > 0) newPage();
              var off = 0;
              while (off < it.c.height) {
                var takePx = Math.min(Math.floor((CH - yMm) * ppm), it.c.height - off);
                var pc = document.createElement('canvas');
                pc.width = it.c.width; pc.height = takePx;
                var cx = pc.getContext('2d');
                cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, pc.width, pc.height);
                cx.drawImage(it.c, 0, off, it.c.width, takePx, 0, 0, it.c.width, takePx);
                pdf.addImage(pc.toDataURL('image/jpeg', 0.92), 'JPEG', MARGIN, MARGIN + yMm, CW, takePx / ppm);
                yMm += takePx / ppm;
                off += takePx;
                if (off < it.c.height) newPage();
              }
              prevMbMm = it.mb / ppm;
            }
          }
          var total = pdf.getNumberOfPages();
          pdf.setFontSize(9); pdf.setTextColor(160, 160, 160);
          for (var p = 1; p <= total; p++) { pdf.setPage(p); pdf.text(p + ' / ' + total, PAGE_W / 2, PAGE_H - 7, { align: 'center' }); }
          var name = document.title.replace(/[\\\\/:*?"<>|]/g, '').replace(/^\\s+|\\s+$/g, '') || '错题铺报告';
          pdf.save(name + '.pdf');
          btn.textContent = '📄 下载PDF'; btn.disabled = false;
        } catch (e) { fail(e); }
      };
      var renderNext = function(){
        if (idx >= els.length) { finish(); return; }
        var el = els[idx++];
        btn.textContent = '⏳ 正在生成 PDF… ' + idx + '/' + els.length;
        var cs = window.getComputedStyle(el);
        var mt = parseFloat(cs.marginTop) || 0, mb = parseFloat(cs.marginBottom) || 0;
        html2canvas(el, { scale: SCALE, backgroundColor: '#ffffff', logging: false }).then(function(c){
          rendered.push({ c: c, mt: mt * SCALE, mb: mb * SCALE });
          renderNext();
        }).catch(fail);
      };
      renderNext();
    }
    </script>
    </body></html>`);
  w.document.close();
}
window.printBank = () => {
  // 统一走学科筛选弹窗：孩子=自己的错题簿；家长=错题铺当前学生视图（单个学生 / 全部学生）
  const target = S.user.role === 'admin' ? S.bankKid : S.user.id;
  openPrintPicker(target);
};
// v3.1：错题本 Word 文档下载（与打印错题本同一学科筛选流程，产出可编辑 .docx）
window.printBankWord = () => {
  const target = S.user.role === 'admin' ? S.bankKid : S.user.id;
  openPrintPicker(target, 'word');
};

// ---------- 启动 ----------
(async function init() {
  // 本地调试深链：/?autologin=账号&tab=页面&q=题目ID（仅 localhost 可用，方便截图/演示）
  const qp = new URLSearchParams(location.search);
  const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (isLocal && qp.get('autologin')) {
    try {
      const r = await api('/api/login', 'POST', { username: qp.get('autologin'), password: ({ ayao: '654321', atong: '123456', sier: '824502' })[qp.get('autologin')] || '123456' });
      S.token = r.token; S.user = r.user;
      localStorage.setItem('tp_token', r.token); localStorage.setItem('tp_user', JSON.stringify(r.user));
      await loadData(); renderShell();
      await go(qp.get('tab') || (r.user.role === 'admin' ? 'coach' : 'home'));
      if (qp.get('q')) openQuestion(qp.get('q'));
      if (qp.get('essay')) { await viewEssay(); const _es = S.essays.find(e => e.id === qp.get('essay')); if (_es) openEssay(_es.id, qp.get('etab') || 'grade'); }
      if (qp.get('lbtest')) setTimeout(() => { // Lightbox 冒烟测试（仅本地）：两张画布图验证切换/缩放/计数
        const mk = (txt, bg) => { const cv = document.createElement('canvas'); cv.width = 420; cv.height = 300; const c = cv.getContext('2d'); c.fillStyle = bg; c.fillRect(0, 0, 420, 300); c.fillStyle = '#333'; c.font = '22px sans-serif'; c.fillText(txt, 110, 150); return cv.toDataURL('image/png'); };
        openLightbox([mk('Lightbox 测试图 ①', '#fdf3e3'), mk('Lightbox 测试图 ②', '#e8f1fd')], 0, {});
      }, 600);
      return;
    } catch (e) { /* 落回登录页 */ }
  }
  if (S.token && S.user) {
    try { await loadData(); renderShell(); go(S.user.role === 'admin' ? 'coach' : 'home'); return; }
    catch (e) { /* token 失效 */ }
  }
  viewLogin();
})();

// =====================================================
// 刷新（Refresh）· 每日资讯卡片 v2.0
// 范围硬约束：不做积分/等级/收集/掉落/连击/赛季/排行/分享/视频；
// 用户侧已读与反馈状态只存 localStorage，不落库、不影响错题模块。
// =====================================================
const RCAT = {
  boss: { name: '今日 Boss', ic: '🌍', cls: 'rf-boss' },
  ai:   { name: 'AI 前线',   ic: '🤖', cls: 'rf-ai' },
  tech: { name: '硬核装备库', ic: '🚀', cls: 'rf-tech' },
  fun:  { name: '沙雕补给箱', ic: '🎁', cls: 'rf-fun' }
};
const RF_READ_KEY = 'tp_refresh_read';       // 按 cycle_key 分桶（如 "2026-10-09-d1"），每天换新桶
let RF_DATA = null;        // 最近一次 /api/refresh/today 的载荷
let RF_POLL = null;

function rfReadMap() { try { return JSON.parse(localStorage.getItem(RF_READ_KEY) || '{}') || {}; } catch (e) { return {}; } }
// 桶键用 cycle_key；旧数据（publish_date / -c## 格式）回落兼容
function rfReadSet(bucket) {
  const m = rfReadMap();
  const legacy = String(bucket).split('-d')[0].split('-c')[0];
  return new Set(Array.isArray(m[bucket]) ? m[bucket] : (Array.isArray(m[legacy]) ? m[legacy] : []));
}
function rfMarkRead(bucket, id) {
  const m = rfReadMap();
  const arr = Array.isArray(m[bucket]) ? m[bucket].slice() : [];
  if (!arr.includes(id)) arr.push(id);
  m[bucket] = arr;
  Object.keys(m).sort().slice(0, -30).forEach(k => delete m[k]);   // 只留最近 30 个内容日
  try { localStorage.setItem(RF_READ_KEY, JSON.stringify(m)); } catch (e) {}
}
function rfStopPoll() { if (RF_POLL) { clearTimeout(RF_POLL); RF_POLL = null; } }
function rfTags(t) { return t ? t.replace(/[[\]]/g, '') : ''; }
function rfPlain(s) { return String(s == null ? '' : s).replace(/<[^>]*>/g, ''); }
function rfCopy(text, label) {
  const done = ok => toast(ok ? (label || '已复制') : '复制失败，请长按选中', ok ? 'ok' : 'err');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => done(true)).catch(() => fallback());
  } else fallback();
  function fallback() {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove(); done(ok);
  }
}

// ---------- 主视图 ----------
async function viewRefresh() {
  rfStopPoll();
  // v5.0：给 body 加标记类，供移动端 CSS 精准收紧内边距（等价于 :has()，兼容老 Safari）
  if (document.body) document.body.classList.add('rf-page');
  $('#main').innerHTML = `
    <div class="page-title">🛰️ 刷新 · 今日份的热闹</div>
    <div class="rf-hint">🌅 每天早上 9 点自动更新一次，条条都是挑过的<span id="rf-next"></span></div>
    <div class="page-sub" id="rf-sub">正在读取今日内容…</div>
    <div id="rf-body"><div class="rf-loading"><span class="skel-spin"></span> 正在翻今天的牌…</div></div>`;
  await rfLoad(true, 0);
}
async function rfLoad(allowTrigger, tries) {
  let d;
  try { d = await api('/api/refresh/today'); }
  catch (e) {
    $('#rf-sub').textContent = '读取失败（不影响其它栏目）';
    $('#rf-body').innerHTML = `<div class="rf-empty">😶 内容暂时读不到：${esc(e.message)} <a href="javascript:void(0)" onclick="viewRefresh()">重试</a></div>`;
    return;
  }
  RF_DATA = d;
  const cards = d.cards || [];
  if (!cards.length) {
    if (allowTrigger) api('/api/refresh/trigger-daily', 'POST', {}).catch(() => {});
    const t = tries || 0;
    $('#rf-sub').textContent = d.publish_date + ' ｜ 正在准备今天的内容…';
    // v5.0：刷新动效改「翻牌」，不是转圈loading
    $('#rf-body').innerHTML = `<div class="rf-loading">
      <div class="rf-deal">
        <div class="rf-deal-card c1">🗞️</div><div class="rf-deal-card c2">🌏</div><div class="rf-deal-card c3">🤖</div>
      </div>
      <div>正在翻今天的牌…</div>
      <div style="font-size:12.5px;color:var(--ink-2);margin-top:8px">第一次通常要等十几秒到一分钟${t > 6 ? '（还在抓，稍等一下）' : ''}</div></div>`;
    if (t < 22) {
      rfStopPoll();
      RF_POLL = setTimeout(() => { if (S.tab === 'refresh') rfLoad(false, t + 1); }, 4000);
    } else {
      $('#rf-body').innerHTML = `<div class="rf-empty">今天的内容还没到位 😴 <a href="javascript:void(0)" onclick="viewRefresh()">再试一次</a></div>`;
    }
    return;
  }
  rfStopPoll();
  rfRender(d);
  const tu = tries || 0;
  if ((d.upgrading || d.upgradable > 0) && tu < 16) {
    RF_POLL = setTimeout(() => { if (S.tab === 'refresh') rfLoad(false, tu + 1); }, 8000);
  }
}
function rfRender(d) {
  const cards = d.cards || [];
  const bucket = d.cycle_key || d.publish_date;
  const read = rfReadSet(bucket);
  const readCnt = cards.filter(c => read.has(c.id)).length;
  const total = cards.length;
  const allDone = total > 0 && readCnt >= total;
  const staleCnt = d.stale_cnt || cards.filter(c => c.stale).length;
  const staleNote = d.is_stale ? ` ｜ <span style="color:var(--peach-d)">这是 ${esc(d.content_date || '')} 的内容（今天那批还没刷出来）</span>` : '';
  const genNote = d.generating ? ' ｜ <span style="color:var(--ink-2)">正在准备今天的内容…</span>' : '';
  const upNote = (!d.generating && d.upgrading) ? ' ｜ <span style="color:var(--ink-2)">正在把素材卡升级为 AI 版…</span>' : '';
  $('#rf-sub').innerHTML = `${esc(d.content_date || d.publish_date)} ｜ 今天已看 ${readCnt} / ${total}${staleCnt ? ` ｜ <span style="color:#c98a2e">${staleCnt} 条暂无更新</span>` : ''}${staleNote}${genNote}${upNote}`;
  const nx = document.getElementById('rf-next');
  if (nx && d.next_update_at) {
    const t = new Date(d.next_update_at);
    nx.textContent = ' ｜ 下次更新明天 ' + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0');
  }

  const ah = d.ai_health || {};
  const hCls = ah.ok ? 'ok' : (ah.kind === 'nokey' ? 'err' : (ah.kind === 'limit' ? 'warn' : 'err'));
  const hTxt = ah.ok ? '🟢 AI 通道正常'
    : ah.kind === 'nokey' ? '🔴 未配置 AI Key（请家长在教练室配置）'
      : ah.kind === 'limit' ? '🟡 AI 通道限流中，额度恢复后会自动升级'
        : '🔴 AI 通道暂时异常，将自动重试';
  const health = `<div class="rf-health ${hCls}"><span>${hTxt}</span>${d.upgradable ? `<span>· 待升级 ${d.upgradable} 张</span>` : ''}</div>`;

  // v5.0：栏目顺序按后端 categories 下发（不再依赖前端硬编码顺序）
  const catKeys = (d.categories && d.categories.length ? d.categories.map(c => c.key) : ['boss', 'ai', 'tech', 'fun']);
  const groups = catKeys.map(k => ({ k, list: cards.filter(c => c.category === k) })).filter(g => g.list.length);
  $('#rf-body').innerHTML = `
    ${allDone ? `<div class="rf-clear">🎉 今天的 ${total} 张全部看完，明天早上 9 点再见！</div>` : ''}
    ${health}
    <div class="rf-prog"><div class="rf-prog-fill" style="width:${total ? Math.round(readCnt / total * 100) : 0}%"></div></div>
    ${groups.map(g => `
      <div class="rf-sec ${(RCAT[g.k] || {}).cls || ''}">
        <div class="rf-sec-h"><b>${RCAT[g.k].ic} ${esc(RCAT[g.k].name)}</b><span>${g.list.length} 条</span></div>
        <div class="rf-grid">${g.list.map((c, i) => rfCardHtml(c, read.has(c.id), i)).join('')}</div>
      </div>`).join('')}
    ${d.degraded ? `<div class="rf-note">说明：今天部分卡片是「素材卡」（AI 改写通道暂不可用），文字为信源原文摘要。${d.upgradable ? ' 通道恢复后会自动升级为 AI 改写版；也可以点下面的按钮立刻重试。' : ''}</div>` : ''}
    <div class="rf-foot">
      <span>每天 09:00 自动更新一批 · 今天共 ${total} 条 · 内容每天${staleCnt ? '有' : ''} 少量更新</span>
      <span style="display:flex;gap:8px">
        ${d.upgradable ? `<button class="btn ghost sm rf-btn" onclick="rfUpgrade()">🔄 立即重试 AI 改写</button>` : ''}
      </span>
    </div>`;
  // v5.0：卡片入场动效（错落延迟 + 渐入上浮）
  if (window.requestAnimationFrame) {
    const els = document.querySelectorAll('#rf-body .rf-card');
    els.forEach((el, i) => { el.style.animationDelay = Math.min(i * 45, 500) + 'ms'; el.classList.add('rf-in'); });
  }
}
// v3.2：手动触发就地升级（额度恢复后把素材卡刷回 AI 改写版），随后重载视图
window.rfUpgrade = async () => {
  try {
    const r = await api('/api/refresh/upgrade', 'POST', { force: true });
    if (r.skipped) {
      const why = r.reason === 'nothing_to_upgrade' ? '今天没有需要升级的素材卡'
        : r.reason === 'cooldown' ? '刚好在冷却时间内，稍等一两分钟再试'
          : r.reason === 'daily_cap' ? '今日自动升级次数已用满，明天会继续'
            : (r.reason === 'busy' ? '正在处理中，请稍候' : r.reason || '暂无需升级');
      return toast('暂未升级：' + why, 'ok');
    }
    toast('正在重试 AI 改写（' + (r.targets || 0) + ' 张），请稍候…', 'ok');
    setTimeout(() => { if (S.tab === 'refresh') rfLoad(false, 0); }, 8000);
  } catch (e) { toast('重试失败：' + e.message, 'err'); }
};
function rfCardHtml(c, isRead, idx) {
  const meta = RCAT[c.category] || { name: c.category, ic: '📌' };
  const sum = rfPlain(c.summary || '');
  const ej = c.extra_json || {};
  const cover = c.cover_url
    ? `<div class="rf-cover img"><img src="${esc(c.cover_url)}" alt="" loading="lazy" referrerpolicy="no-referrer"
        onerror="this.parentNode.classList.remove('img');this.parentNode.textContent='${meta.ic}'"></div>`
    : `<div class="rf-cover">${meta.ic}</div>`;
  // v5.0：卡片角标提示特殊类型（Boss 聚合卡 / 英语可复制 / 谜语 /暂无更新）
  const badge = c.stale ? '<span class="rf-flag stale">今日暂无更新</span>'
    : ej.briefs ? '<span class="rf-flag hot">10 条快讯</span>'
      : ej.copyable ? '<span class="rf-flag copy">📋 可复制</span>'
        : ej.riddle ? '<span class="rf-flag think">🧠 猜一猜</span>' : '';
  // v5.0：错落式排布——按序号给偶数张轻微旋转/下移，打破四平八稳的网格感
  const tilt = (idx != null && idx % 2 === 1) ? ' rf-tilt-b' : (idx != null && idx % 3 === 2 ? ' rf-tilt-c' : '');
  return `<div class="rf-card${isRead ? ' read' : ''}${tilt}" onclick="rfOpenCard('${c.id}')">
    ${cover}
    <div class="rf-cbody">
      <div class="rf-title">${esc(c.title || '')}</div>
      <div class="rf-sum">${esc(sum.slice(0, 80))}${sum.length > 80 ? '…' : ''}</div>
      <div class="rf-meta">
        ${c.type_label ? `<span class="rf-type">${esc(c.type_label)}</span>` : ''}
        ${badge}
        ${isRead ? '<span class="tag green">✅ 已看</span>' : ''}
      </div>
      <div class="rf-src">${c.source_name ? '📎 ' + esc(rfTags(c.source_name)) : ''}</div>
    </div>
  </div>`;
}

// ---------- 浮窗：按类型渲染专属内容 ----------
function rfExtraHtml(c) {
  const ej = c.extra_json || {};
  const box = (inner, cls) => inner ? `<div class="rfx ${cls || ''}">${inner}</div>` : '';
  let h = '';
  // Boss 聚合卡：10 条快讯，国际/国内分区，每条独立链接（需求 4.1）
  if (Array.isArray(ej.briefs) && ej.briefs.length) {
    const grp = (g, ic, label) => {
      const list = ej.briefs.filter(b => b.g === g);
      if (!list.length) return '';
      return `<div class="rfx-brief-g"><div class="rfx-brief-h">${ic} ${label}（${list.length} 条）</div>`
        + list.map(b => `<div class="rfx-brief">
            <div class="rfx-brief-t">${esc(b.text || '')}</div>
            <div class="rfx-brief-m">${b.source_name ? '📎 ' + esc(b.source_name) : ''}${b.domain ? ' · ' + ({ material: '新材料', bio: '生物医药', ai: 'AI' }[b.domain] || '') : ''}</div>
            ${b.source_url ? `<a class="rfx-link" href="${esc(b.source_url)}" target="_blank" rel="noopener">阅读原文 →</a>` : ''}
          </div>`).join('') + '</div>';
    };
    h += `<div class="rfx-briefs">${grp('intl', '🌍', '国际')}${grp('dom', '🏮', '国内')}</div>`;
  }
  // 英语短句：逐句 + 一键复制（需求 4.4）
  if (Array.isArray(ej.items) && ej.items.length) {
    h += box(ej.items.map((it, i) => `<div class="rfx-en">
        <div class="rfx-en-t"><b>${esc(it.en || '')}</b><span>${esc(it.zh || '')}</span></div>
        ${it.scene ? `<div class="rfx-en-s">📍 ${esc(it.scene)}</div>` : ''}
        <button class="rfx-copy" onclick="rfCopy(${JSON.stringify(String(it.en || '')).replace(/"/g, '&quot;')},'句子已复制，去写作文里用吧')">📋 复制这句</button>
      </div>`).join(''), 'rfx-en-wrap');
  }
  // 谜语：谜底默认折叠，点击展开（需求 4.4）
  if (ej.riddle || ej.answer) {
    h += box(`<div class="rfx-riddle">
        <button class="rfx-fold" onclick="this.parentNode.classList.toggle('open');this.querySelector('span').textContent=this.parentNode.classList.contains('open')?'收起谜底 👀':'点我看谜底 👀'"><span>点我看谜底 👀</span></button>
        <div class="rfx-ans">${esc(ej.answer || '')}</div>
        ${ej.hint ? `<div class="rfx-hint">💡${esc(ej.hint)}</div>` : ''}
      </div>`, 'rfx-riddle-wrap');
  }
  // 未来预测：必须 1/3/5/10 年四维度（需求 4.2）
  if (Array.isArray(ej.predictions) && ej.predictions.length) {
    h += box(ej.predictions.map(p => `<div class="rfx-pred">
        <div class="rfx-pred-y">${esc(p.y || '')}</div>
        <div class="rfx-pred-b"><b>${esc(p.what || '')}</b>${p.why ? `<div>依据：${esc(p.why)}</div>` : ''}${p.to_student ? `<div class="rfx-pred-s">对你：${esc(p.to_student)}</div>` : ''}</div>
      </div>`).join(''), 'rfx-pred-wrap');
  }
  // 步骤类（AI学习方法 / WorkBuddy技巧 / 方法论 / OPC闭环）
  if (Array.isArray(ej.steps) && ej.steps.length) {
    h += box(`<div class="rfx-steps">${ej.steps.map((s, i) => `<div class="rfx-step"><span>${i + 1}</span>${esc(String(s))}</div>`).join('')}</div>`, '');
  }
  if (Array.isArray(ej.loop) && ej.loop.length) {
    h += box(`<div class="rfx-loop">${ej.loop.map((s, i) => `<div class="rfx-step"><span>${i + 1}</span>${esc(String(s))}</div>`).join('')}</div>`, '');
  }
  // 提示语（AI可直接复制的提示词 / 加餐技巧 / 落地做法 / 识别动作）
  if (ej.prompt) h += box(`<div class="rfx-k">📋 可直接复制的提示词</div><div class="rfx-prompt">${esc(ej.prompt)}</div><button class="rfx-copy" onclick="rfCopy(${JSON.stringify(String(ej.prompt)).replace(/"/g, '&quot;')},'提示词已复制')">📋 复制提示词</button>`, '');
  if (ej.tip) h += box(`<div class="rfx-tip">✨ ${esc(ej.tip)}</div>`, '');
  if (ej.use_it) h += box(`<div class="rfx-useit">🎯 对我有什么用：${esc(ej.use_it)}</div>`, '');
  if (ej.myth_busted) h += box(`<div class="rfx-myth">❌ 常见误解：${esc(ej.myth_busted)}</div>`, '');
  if (ej.scene) h += box(`<div class="rfx-scene">🎬 场景：${esc(ej.scene)}</div>`, '');
  if (ej.check) h += box(`<div class="rfx-check">🔍 下次怎么识别：${esc(ej.check)}</div>`, '');
  if (ej.why) h += box(`<div class="rfx-why">💡 为什么值得去：${esc(ej.why)}</div>`, '');
  if (ej.place) h += box(`<div class="rfx-place">📍 ${esc(ej.place)}${ej.country ? '（' + esc(ej.country) + '）' : ''}</div>`, '');
  if (ej.scale) h += box(`<div class="rfx-k">📏 数量级</div><div>${esc(ej.scale)}</div>`, '');
  if (ej.analogy) h += box(`<div class="rfx-ana">🧊打个比方：${esc(ej.analogy)}</div>`, '');
  if (ej.case) h += box(`<div class="rfx-case">📁 真实案例：${esc(ej.case)}</div>`, '');
  if (ej.why_it_works) h += box(`<div class="rfx-whyit">🔬 为什么有效：${esc(ej.why_it_works)}</div>`, '');
  if (ej.subject) h += box(`<div class="rfx-sub">📚 适用学科：${esc(ej.subject)}</div>`, '');
  // AI 前线历史「可玩」入口
  if (ej.playable) h += box(`<b>🕹️ ${esc(ej.playable.label || '试试这个')}</b><div style="margin-top:6px">${esc(ej.playable.hint || '')}</div>${ej.playable.url ? `<div style="margin-top:8px"><a href="${esc(ej.playable.url)}" target="_blank" rel="noopener">打开 →</a></div>` : ''}`, '');
  return h;
}
// ---------- 卡片浮窗 ----------
window.rfOpenCard = id => {
  const d = RF_DATA; if (!d) return;
  const c = (d.cards || []).find(x => x.id === id); if (!c) return;
  const bucket = d.cycle_key || d.publish_date;
  rfMarkRead(bucket, id);          // 打开即自动记已读
  rfRepaint();
  const meta = RCAT[c.category] || { name: c.category, ic: '📌' };
  const ej = c.extra_json || {};
  openModal(`
    <button class="modal-close" onclick="closeModal()">×</button>
    ${c.cover_url ? `<img class="rfm-hero" src="${esc(c.cover_url)}" alt="" referrerpolicy="no-referrer"
        onerror="this.style.display='none'">` : ''}
    <div class="rfm-head">
      <span class="tag blue">${meta.ic} ${esc(meta.name)}</span>
      ${c.type_label ? `<span class="rf-type">${esc(c.type_label)}</span>` : ''}
      ${c.source_name ? `<span class="tag grey">📎 ${esc(rfTags(c.source_name))}</span>` : ''}
      <span class="tag">${esc(c.publish_date || '')}</span>
      ${c.stale ? '<span class="tag" style="background:#fff3e0;color:#c98a2e">今日暂无更新</span>' : ''}
    </div>
    <h2 class="rfm-title">${esc(c.title || '')}</h2>
    ${c.stale && c.stale_note ? `<div class="rfm-stale">${esc(c.stale_note)}</div>` : ''}
    <div class="rfm-sum">${esc(rfPlain(c.summary || '')).replace(/\n/g, '<br/>')}</div>
    ${rfExtraHtml(c)}
    ${c.relation_line ? `<div class="rfm-rel">👉 ${esc(rfPlain(c.relation_line))}</div>` : ''}
    <div class="rfm-actions">
      ${c.source_url
    ? `<a class="btn cta rf-btn" href="${esc(c.source_url)}" target="_blank" rel="noopener">📖 阅读原文 →</a>`
    : (Array.isArray(ej.briefs) && ej.briefs.length
      ? `<span class="rfm-tip">🔗 上面 10 条快讯各有自己的原文链接，点对应那条就能跳转</span>`
      : '')}
    </div>
    <div class="modal-foot"><button class="btn grey rf-btn" onclick="closeModal()">✕ 关闭</button></div>`);
};
window.rfRepaint = () => { if (RF_DATA && S.tab === 'refresh') rfRender(RF_DATA); };
