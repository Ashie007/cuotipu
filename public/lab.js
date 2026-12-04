/* =====================================================
   🔬 中学生模拟实验（PhET 工具箱） v2.3 · 2026.10.05
   ------------------------------------------------------------
   设计边界（v2 关键变更，务必遵守）：
   ① 完全解绑错题——不读取错题、不生成任务、不判对错、不强制回填
   ② 使用 PhET 免费版（无账号、不回传数据）。平台侧只记录本地行为：收藏 / 最近打开
   ③ 不得声称采集学生在 PhET 内的操作数据（免费版拿不到，需 PhET-iO 付费授权）
   ④ CC-BY-4.0 强制署名，每个仿真加载时渲染
   ===================================================== */
'use strict';

const LAB_SITE = 'https://phet.colorado.edu/zh_CN/';
const LAB_OFFLINE = 'https://phet.colorado.edu/zh_CN/offline-access';
const LAB_SUBJECTS = [
  { v: '物理', ic: '⚡' }, { v: '化学', ic: '🧪' }, { v: '数学', ic: '📐' },
  { v: '生物', ic: '🌿' }, { v: '地球与空间', ic: '🌍' }
];
const LAB_LOAD_TIMEOUT = 30000;   // 5.2 加载性能：30s 超时提示

function labInitState() {
  return {
    loaded: false, sims: [], mine: null, stats: {},
    view: 'guide',        // guide | subject | grade | fav | recent | search | stage | kids | admin
    subject: '', grade: '', kw: '', lastList: 'subject',
    active: null,
    loading: false, failed: false, timedOut: false,
    guideOpen: true,
    timeoutTimer: null,
    labKid: localStorage.getItem('tp_lab_kid') || ''
  };
}

// ---------- 加载数据 ----------
async function labLoad(force) {
  if (S.lab.loaded && !force) return;
  const [simsRes, mineRes] = await Promise.all([
    api('/api/lab/sims' + (S.user.role === 'admin' ? '?all=1' : '')),
    api('/api/lab/mine' + (S.lab.labKid ? '?userId=' + S.lab.labKid : ''))
  ]);
  S.lab.sims = simsRes.sims || [];
  S.lab.stats = simsRes.stats || {};
  S.lab.mine = mineRes;
  S.lab.loaded = true;
  // 首次进入：未关闭过指南则自动展示指南（B2 / G3）
  if (mineRes.guideState !== 'closed') { S.lab.view = 'guide'; S.lab.guideOpen = true; }
  else if (S.lab.view === 'guide') S.lab.view = S.user.role === 'admin' ? 'kids' : (S.user.grade === '初三' ? 'grade' : 'grade');
  // 年级默认定位（B4）
  if (S.user.role !== 'admin' && !S.lab.grade) S.lab.grade = S.user.grade === '初三' ? '初三' : '初二';
}

// ---------- 工具 ----------
function labEsc(s) { return esc(String(s == null ? '' : s)); }
function labSimBySlug(slug) { return S.lab.sims.find(s => s.slug === slug); }
function labVisible() { return S.lab.sims.filter(s => s.status === 'ok'); }
function labDefaultGrade() { return S.user.grade === '初三' ? '初三' : '初二'; }

// ---------- 仿真卡片 ----------
function labCardHtml(s) {
  const fav = ((S.lab.mine && S.lab.mine.favs) || []).includes(s.slug);
  return '<div class="lab-card' + (s.status !== 'ok' ? ' dim' : '') + '" onclick="labOpen(\'' + s.slug + '\')">'
    + '<div class="lab-card-top"><b>' + labEsc(s.cn) + '</b>'
    + '<button class="lab-fav' + (fav ? ' on' : '') + '" title="' + (fav ? '取消收藏' : '收藏') + '" onclick="event.stopPropagation();labFav(\'' + s.slug + '\')">' + (fav ? '⭐' : '☆') + '</button></div>'
    + '<div class="lab-card-en">' + labEsc(s.en || s.slug) + '</div>'
    + '<div class="lab-card-desc">' + labEsc(s.desc || '') + '</div>'
    + '<div class="lab-card-tags"><span class="tag blue">' + labEsc(s.subject) + '</span>'
    + (s.grades || []).map(g => '<span class="tag grey">' + labEsc(g) + '</span>').join('')
    + (s.status !== 'ok' ? '<span class="tag red">' + (s.status === 'hidden' ? '已隐藏' : '待修正') + '</span>' : '')
    + (s.embeddable === false ? '<span class="tag gold">需新窗口</span>' : '')
    + '</div></div>';
}

function labFilterSims() {
  const L = S.lab;
  const kw = (L.kw || '').trim().toLowerCase();
  let list = labVisible();
  if (kw) return list.filter(s => (s.cn + ' ' + (s.en || '') + ' ' + s.slug + ' ' + (s.desc || '')).toLowerCase().includes(kw));
  if (L.view === 'fav') { const f = new Set((S.lab.mine.favs || [])); return list.filter(s => f.has(s.slug)); }
  if (L.view === 'recent') return (S.lab.mine.recent || []).map(labSimBySlug).filter(Boolean);
  if (L.view === 'subject' && L.subject) return list.filter(s => s.subject === L.subject);
  if (L.view === 'grade' && L.grade) return list.filter(s => (s.grades || []).includes(L.grade));
  return list;
}

// ---------- 主视图 ----------
async function viewLab() {
  try { await labLoad(); }
  catch (e) {
    $('#main').innerHTML = '<div class="card"><div class="empty"><span class="ei">😵</span>实验室加载失败：' + labEsc(e.message) +
      '<br><button class="btn ghost sm" onclick="labReload()">重试</button></div></div>';
    return;
  }
  const L = S.lab;
  const kids = (L.mine && L.mine.kids) || [];
  const counts = {
    fav: (L.mine.favs || []).length,
    recent: (L.mine.recent || []).length
  };
  let side = '<div class="lab-side no-print">'
    + '<div class="lab-side-title">🔬 中学生模拟实验</div>'
    + '<button class="btn ghost sm lab-back" onclick="go(\'' + (S.user.role === 'admin' ? 'coach' : 'home') + '\')">← 返回错题铺</button>'
    + '<input class="lab-search" id="lab-kw" placeholder="🔍 搜索实验名称（中/英文）" value="' + labEsc(L.kw) + '" oninput="labSearch(this.value)" autocomplete="off">'
    + '<div class="lab-nav">'
    + '<div class="lab-nav-row' + (L.view === 'fav' ? ' on' : '') + '" onclick="labFavView()"><span>📌 我的收藏</span><b>' + counts.fav + '</b></div>'
    + '<div class="lab-nav-row' + (L.view === 'recent' ? ' on' : '') + '" onclick="labRecentView()"><span>🕐 最近玩过</span><b>' + counts.recent + '</b></div>'
    + '<div class="lab-nav-grp">📚 按学科</div>'
    + LAB_SUBJECTS.map(x => '<div class="lab-nav-row' + (L.view === 'subject' && L.subject === x.v ? ' on' : '') + '" onclick="labSubject(\'' + x.v + '\')"><span>' + x.ic + ' ' + x.v + '</span><b>' + labVisible().filter(s => s.subject === x.v).length + '</b></div>').join('')
    + '<div class="lab-nav-grp">📖 按年级/知识点</div>'
    + '<div class="lab-nav-row' + (L.view === 'grade' && L.grade === '初二' ? ' on' : '') + '" onclick="labGrade(\'初二\')"><span>🎒 初二' + (S.user.grade === '初二' ? '（我的年级）' : '') + '</span><b>' + labVisible().filter(s => (s.grades || []).includes('初二')).length + '</b></div>'
    + '<div class="lab-nav-row' + (L.view === 'grade' && L.grade === '初三' ? ' on' : '') + '" onclick="labGrade(\'初三\')"><span>🎒 初三' + (S.user.grade === '初三' ? '（我的年级）' : '') + '</span><b>' + labVisible().filter(s => (s.grades || []).includes('初三')).length + '</b></div>'
    + (S.user.role === 'admin'
      ? '<div class="lab-nav-grp">👨‍👩‍👦 家长视图</div>'
      + '<div class="lab-nav-row' + (L.view === 'kids' ? ' on' : '') + '" onclick="labKidsView()"><span>👦👧 两个孩子的记录</span></div>'
      + '<div class="lab-nav-row' + (L.view === 'admin' ? ' on' : '') + '" onclick="labAdminView()"><span>🛠 维护仿真列表</span>' + (L.stats.pending ? '<b class="warn">' + L.stats.pending + '</b>' : '') + '</div>'
      : '')
    + '<div class="lab-nav-row' + (L.view === 'guide' ? ' on' : '') + '" onclick="labGuideView()"><span>❓ 网站使用指南</span></div>'
    + '<a class="lab-nav-row link" href="' + LAB_SITE + '" target="_blank" rel="noopener"><span>🌐 前往 PhET 全站</span></a>'
    + '</div>'
    + (S.user.role === 'admin' && L.labKid
      ? '<div class="lab-kidhint">当前查看：<b>' + labEsc(((kids.find(k => k.id === L.labKid) || {}).name) || L.labKid) + '</b> 的收藏与记录<br>'
      + '<button class="btn ghost sm" onclick="labClearKid()">切回我自己</button></div>'
      : '')
    + '</div>';

  $('#main').innerHTML = '<div class="lab-wrap">' + side
    + '<div class="lab-main">' + (L.guideOpen ? labGuideHtml() : labStageHtml()) + '</div></div>';
  if (!L.guideOpen) labMountFrame();
}

// ---------- 右侧舞台 ----------
function labStageHtml() {
  const L = S.lab;
  if (L.view === 'guide') return labGuideHtml();
  if (L.active) return labSimStageHtml();
  return labListHtml();
}

function labSimStageHtml() {
  const s = S.lab.active, L = S.lab;
  const fav = (L.mine.favs || []).includes(s.slug);
  return '<div class="lab-stage">'
    + '<div class="lab-stage-bar no-print">'
    + '<button class="btn ghost sm" onclick="labBackToList()">← 返回列表</button>'
    + '<div class="lab-stage-title"><b>' + labEsc(s.cn) + '</b><span class="lab-stage-en">' + labEsc(s.en || '') + '</span></div>'
    + '<button class="btn ghost sm" onclick="labNewWindow(\'' + s.slug + '\')">↗ 新窗口打开</button>'
    + '</div>'
    + '<div class="lab-frame-box">'
    + (L.loading ? labLoadingHtml() : '')
    + (L.failed ? labFailHtml() : '')
    + '<iframe id="lab-frame" class="lab-frame' + (L.failed ? ' hide' : '') + '" src="' + labEsc(s.url) + '" title="' + labEsc(s.cn) + '"'
    + ' allow="fullscreen" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"'
    + ' referrerpolicy="no-referrer-when-downgrade" onload="labFrameLoaded()"></iframe>'
    + '</div>'
    + '<div class="lab-attr no-print">'
    + '<b>' + labEsc(s.cn) + '</b> by PhET Interactive Simulations, University of Colorado Boulder, licensed under '
    + '<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC-BY-4.0</a>'
    + '<span class="lab-attr-url">（<a href="' + labEsc(s.url) + '" target="_blank" rel="noopener">官方直链</a> · 版权归PhET所有）</span>'
    + '</div>'
    + '<div class="lab-stage-meta no-print"><span class="tag blue">' + labEsc(s.subject) + '</span>'
    + (s.grades || []).map(g => '<span class="tag grey">' + labEsc(g) + '</span>').join('')
    + (s.chapter ? '<span class="tag gold">' + labEsc(s.chapter) + '</span>' : '')
    + '<button class="btn ghost sm" onclick="labFav(\'' + s.slug + '\')">' + (fav ? '⭐ 已收藏' : '☆ 收藏') + '</button>'
    + '</div>'
    + '<div class="lab-tip">💡 这里的实验随便玩、随便错，不会被记录或批评。发现值得留的画面，用截图存下来发给爸妈看。</div>'
    + '</div>';
}

function labLoadingHtml() {
  return '<div class="lab-loading"><div class="lab-spinner"></div>'
    + '<b>正在加载「' + labEsc((S.lab.active || {}).cn || '') + '」…</b>'
    + '<div class="lab-loading-sub">仿真文件较大，境外站点首次加载通常需要 10~30 秒，属正常现象</div>'
    + '<div class="lab-loading-tip">超过 ' + (LAB_LOAD_TIMEOUT / 1000) + ' 秒会自动提示切换到新窗口</div></div>';
}

function labFailHtml() {
  const s = S.lab.active || {};
  const why = S.lab.timedOut ? '加载超过 ' + (LAB_LOAD_TIMEOUT / 1000) + ' 秒还没完成' : '该仿真拒绝在页面内运行（嵌入被拦截）';
  return '<div class="lab-fail">'
    + '<div class="lab-fail-ic">' + (S.lab.timedOut ? '⏱️' : '🔗') + '</div>'
    + '<b>' + why + '</b>'
    + '<div class="lab-fail-sub">这不影响使用，换个窗口打开就行。</div>'
    + '<div class="lab-fail-ops">'
    + '<button class="btn" onclick="labNewWindow(\'' + s.slug + '\')">↗ 在新窗口打开</button>'
    + '<button class="btn ghost" onclick="labRetry()">🔄 再试一次（内嵌）</button>'
    + '<a class="btn ghost" href="' + LAB_OFFLINE + '" target="_blank" rel="noopener">📥 下载离线包（断网也能玩）</a>'
    + '</div>'
    + '<div class="lab-fail-tips"><b>小提示</b>：PhET 是美国站点，境内网络偶尔会慢或打不开。如果总失败，可以下载离线包，断网使用。</div>'
    + '</div>';
}

function labListHtml() {
  const L = S.lab;
  const list = labFilterSims();
  let title, sub;
  if (L.kw) { title = '搜索「' + labEsc(L.kw) + '」'; sub = '在 ' + labVisible().length + ' 个仿真中找到 ' + list.length + ' 个'; }
  else if (L.view === 'fav') { title = '📌 我的收藏'; sub = '平台本地记录，只有你自己能看到'; }
  else if (L.view === 'recent') { title = '🕐 最近玩过'; sub = '平台本地记录最近打开的仿真，方便快速回到上次'; }
  else if (L.view === 'subject') { title = '📚 ' + labEsc(L.subject); sub = '按 PhET 官方五大学科分类 · 共 ' + list.length + ' 个'; }
  else if (L.view === 'grade') { title = '🎒 ' + labEsc(L.grade); sub = '按教材章节顺序组织，学到哪就找到哪 · 共 ' + list.length + ' 个'; }
  else if (L.view === 'kids') return labKidsHtml();
  else if (L.view === 'admin') return labAdminHtml();
  else { title = '🧪 推荐实验'; sub = '从这里随便挑一个开始玩'; }

  let bodyHtml;
  if (L.view === 'grade' && !L.kw) {
    const chapters = [];
    list.forEach(s => { const c = s.chapter || '其他'; let g = chapters.find(x => x.c === c); if (!g) chapters.push(g = { c: c, list: [] }); g.list.push(s); });
    bodyHtml = chapters.map(g => '<div class="lab-chapter"><div class="lab-chapter-t">📖 ' + labEsc(g.c) + '</div>'
      + '<div class="lab-grid">' + g.list.map(labCardHtml).join('') + '</div></div>').join('');
  } else {
    bodyHtml = '<div class="lab-grid">' + list.map(labCardHtml).join('') + '</div>';
  }
  if (!list.length) {
    bodyHtml = '<div class="empty"><span class="ei">🔍</span>没有找到相关仿真'
      + '<br><span style="font-size:12.5px">试试换个词，或者点左侧「🌐 前往 PhET 全站」看看全部 ' + (L.stats.ok || 0) + ' 个</span></div>';
  }
  return '<div class="lab-list">'
    + '<div class="lab-list-head"><div><div class="page-title" style="margin-bottom:2px">' + title + '</div>'
    + '<div class="page-sub" style="margin-bottom:0">' + sub + '</div></div>'
    + '<div class="lab-list-badge">🔬 共 ' + (L.stats.ok || 0) + ' 个中文仿真 · 已逐条实测可访问</div></div>'
    + bodyHtml + '</div>';
}

// ---------- iframe 加载与降级 ----------
function labOpen(slug) {
  const s = labSimBySlug(slug);
  if (!s) return toast('该仿真不存在或已下架', 'err');
  if (s.status !== 'ok') return toast('该仿真正在维护中，暂不可用', 'err');
  S.lab.active = s;
  S.lab.loading = true; S.lab.failed = false; S.lab.timedOut = false;
  S.lab.view = 'stage';
  viewLab();
  // 记录最近打开（本地行为；不含任何仿真内操作数据）
  api('/api/lab/recent', 'POST', { slug: slug }).then(r => { if (S.lab.mine) S.lab.mine.recent = r.recent || []; }).catch(() => {});
  labArmTimeout();
}
function labArmTimeout() {
  clearTimeout(S.lab.timeoutTimer);
  S.lab.timeoutTimer = setTimeout(() => {
    if (S.lab.loading) { S.lab.loading = false; S.lab.failed = true; S.lab.timedOut = true; viewLab(); }
  }, LAB_LOAD_TIMEOUT);
}
function labFrameLoaded() {
  clearTimeout(S.lab.timeoutTimer);
  if (S.lab.loading) { S.lab.loading = false; S.lab.failed = false; viewLab(); }
}
function labRetry() {
  if (!S.lab.active) return;
  S.lab.loading = true; S.lab.failed = false; S.lab.timedOut = false;
  viewLab();
  labMountFrame(true);
  labArmTimeout();
}
// 重新挂载 iframe（重试时先置空，避免 src 未变浏览器不刷新）
function labMountFrame(force) {
  const f = $('#lab-frame');
  if (!f) return;
  const s = S.lab.active; if (!s) return;
  if (force) {
    f.src = 'about:blank';
    setTimeout(function () {
      const f2 = $('#lab-frame');
      if (f2) f2.src = s.url + (s.url.indexOf('?') >= 0 ? '&' : '?') + 't=' + Date.now();
    }, 80);
  }
}
function labNewWindow(slug) {
  const s = labSimBySlug(slug) || S.lab.active;
  if (!s) return;
  toast('正在新窗口打开「' + s.cn + '」', 'ok');
  window.open(s.url, '_blank', 'noopener');
}
function labBackToList() {
  clearTimeout(S.lab.timeoutTimer);
  S.lab.active = null; S.lab.loading = false; S.lab.failed = false;
  if (S.lab.view === 'stage') S.lab.view = S.lab.lastList || 'subject';
  viewLab();
}

// ---------- 导航交互 ----------
function labSearch(v) {
  S.lab.kw = v;
  S.lab.view = v ? 'search' : (S.lab.lastList || 'subject');
  S.lab.active = null;
  renderLabListOnly();
}
function labRenderSide() {
  // 只重渲染左侧（保留搜索输入焦点由调用方处理）
  const w = $('.lab-wrap');
  if (!w) return viewLab();
  viewLab();
}
function labSubject(v) { S.lab.kw = ''; S.lab.subject = v; S.lab.view = 'subject'; S.lab.active = null; S.lab.lastList = 'subject'; viewLab(); }
function labGrade(v) { S.lab.kw = ''; S.lab.grade = v; S.lab.view = 'grade'; S.lab.active = null; S.lab.lastList = 'grade'; viewLab(); }
function labFavView() { S.lab.kw = ''; S.lab.view = 'fav'; S.lab.active = null; S.lab.lastList = 'fav'; viewLab(); }
function labRecentView() { S.lab.kw = ''; S.lab.view = 'recent'; S.lab.active = null; S.lab.lastList = 'recent'; viewLab(); }
function labGuideView() { S.lab.kw = ''; S.lab.active = null; S.lab.view = 'guide'; S.lab.guideOpen = true; viewLab(); }
function labKidsView() { S.lab.kw = ''; S.lab.view = 'kids'; S.lab.active = null; viewLab(); }
function labAdminView() { S.lab.kw = ''; S.lab.view = 'admin'; S.lab.active = null; viewLab(); }
function labCloseGuide() {
  S.lab.guideOpen = false; S.lab.view = S.lab.lastList || (S.user.role === 'admin' ? 'kids' : 'grade');
  api('/api/lab/guide', 'POST', { closed: true }).catch(() => {});
  viewLab();
}
function labOpenGuideAgain() {
  S.lab.guideOpen = true; S.lab.view = 'guide';
  api('/api/lab/guide', 'POST', { closed: false }).catch(() => {});
  viewLab();
}
async function labReload() { S.lab.loaded = false; await labLoad(true); viewLab(); }
// 搜索时只重渲染右侧，避免输入框失焦
function renderLabListOnly() {
  const box = $('.lab-main');
  if (!box) return viewLab();
  box.innerHTML = labListHtml();
}
async function labFav(slug) {
  try {
    const cur = (S.lab.mine.favs || []).includes(slug);
    const r = await api('/api/lab/fav', 'POST', { slug: slug, fav: !cur });
    S.lab.mine.favs = r.favs || [];
    toast(cur ? '已取消收藏' : '⭐ 已收藏（只有你自己能看到）', 'ok');
    viewLab();
  } catch (e) { toast(e.message, 'err'); }
}
function labClearKid() { S.lab.labKid = ''; localStorage.removeItem('tp_lab_kid'); S.lab.loaded = false; viewLab(); }