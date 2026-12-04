/* =====================================================
   🔬 中学生模拟实验 · 网站使用指南
   ------------------------------------------------------------
   3.2 给同学的指南（8 项全文实现）——ayao / atong / sier 可见
   3.3 给家长的指南（6 项全文实现）——仅 sier（role=admin）可见
   首次进入模块时右侧默认展示本指南（可关闭，关闭后服务端记住状态）
   ===================================================== */
'use strict';

function labGuideHtml() {
  const isAdmin = S.user.role === 'admin';
  const tab = isAdmin ? (S.lab.guideTab || 'kid') : 'kid';
  return '<div class="lab-guide">'
    + '<div class="lab-guide-head">'
    + '<div><div class="page-title" style="margin-bottom:2px">❓ 网站使用指南</div>'
    + '<div class="page-sub" style="margin-bottom:0">第一次来先看这里 · 随时可从左侧「❓ 网站使用指南」再打开</div></div>'
    + '<button class="btn sm" onclick="labCloseGuide()">我知道了，开始探索 →</button>'
    + '</div>'
    + (isAdmin
      ? '<div class="lab-guide-tabs">'
      + '<button class="' + (tab === 'kid' ? 'on' : '') + '" onclick="labGuideTab(\'kid\')">给同学的</button>'
      + '<button class="' + (tab === 'parent' ? 'on' : '') + '" onclick="labGuideTab(\'parent\')">给家长的</button>'
      + '</div>' : '')
    + (tab === 'parent' && isAdmin ? labGuideParent() : labGuideKid())
    + '</div>';
}

function labGuideTab(t) { S.lab.guideTab = t; viewLab(); }

// ---------- 3.2 给同学的指南（8 项） ----------
function labGuideKid() {
  return ''
  + '<div class="lab-guide-body">'

  // ① 这是什么？
  + '<div class="gitem"><div class="gi-h">① 这是什么？</div><div class="gi-b">'
  + '<p>这里是一个「<b>虚拟实验室</b>」，里面的实验来自一个叫 <b>PhET</b> 的免费教育网站（美国科罗拉多大学做的，全球用了 18 亿次）。</p>'
  + '<p>不用买器材、不用怕弄坏、不用收拾——<b>想怎么玩就怎么玩</b>。</p>'
  + '</div></div>'

  // ② 怎么找实验？
  + '<div class="gitem"><div class="gi-h">② 怎么找实验？</div><div class="gi-b">'
  + '<div class="gi-rows">'
  + '<div class="gi-row"><span>📚 左边<b>「按学科」</b></span><span>物理、化学、数学、生物、地球与空间</span></div>'
  + '<div class="gi-row"><span>📖 左边<b>「按年级」</b></span><span>找到你正在学的那一章（按教材章节顺序排的）</span></div>'
  + '<div class="gi-row"><span>🔍 上面<b>搜索框</b></span><span>直接搜名字，中文英文都行</span></div>'
  + '<div class="gi-row"><span>🌐 最下面<b>「前往 PhET 全站」</b></span><span>找不到时用这个，那里是全部仿真</span></div>'
  + '</div>'
  + '<p class="gi-p">找不到？点最下面<span class="gi-hl">「前往 PhET 全站」</span>，那里有全部 173 个。</p>'
  + '</div></div>'

  // ③ 仿真界面长什么样？
  + '<div class="gitem"><div class="gi-h">③ 仿真界面长什么样？</div><div class="gi-b">'
  + '<p>每个实验一般分三块：</p>'
  + '<div class="gi-zones">'
  + '<div class="gz gz1"><b>中间大片区域 = 实验区</b><br>拖东西、按按钮、看现象</div>'
  + '<div class="gz gz2"><b>右边或下边 = 控制区</b><br>滑块、开关、选项（调参数就在这）</div>'
  + '<div class="gz gz3"><b>右下角 ⟲ = 重置</b><br>玩乱了点它，一键恢复原样</div>'
  + '</div>'
  + '</div></div>'

  // ④ 通用的玩法
  + '<div class="gitem"><div class="gi-h">④ 通用的玩法（几乎每个实验都适用）</div><div class="gi-b">'
  + '<div class="gi-ops">'
  + '<div class="gio"><span class="gio-ic">🖐</span><b>拖</b><br>用鼠标把元件、物体拖来拖去</div>'
  + '<div class="gio"><span class="gio-ic">↔</span><b>拉滑块</b><br>左右拖动改变数值（电压、温度、浓度…）</div>'
  + '<div class="gio"><span class="gio-ic">☑</span><b>开关</b><br>勾选「显示数值」「显示图表」，能看到数字和曲线</div>'
  + '<div class="gio"><span class="gio-ic">📑</span><b>换页</b><br>有些实验底部有多个标签页（入门/进阶/实验），点着切换</div>'
  + '<div class="gio"><span class="gio-ic">⟲</span><b>重置</b><br>右下角 ⟲ 按钮，随时重来</div>'
  + '</div>'
  + '</div></div>'

  // ⑤ 最重要的玩法
  + '<div class="gitem gitem-hl"><div class="gi-h">⑤ 最重要的玩法：改一个数，看会怎样</div><div class="gi-b">'
  + '<p><b>别只是看着玩。</b>试试：</p>'
  + '<div class="gi-tries">'
  + '<div class="gi-try">把电阻调大 → 灯泡变暗了吗？</div>'
  + '<div class="gi-try">把温度调高 → 分子跑快了吗？</div>'
  + '</div>'
  + '<p class="gi-p"><b>先猜，再动手验证</b>——猜对了有成就感，猜错了印象更深。</p>'
  + '</div></div>'

  // ⑥ 想保存你的发现？
  + '<div class="gitem"><div class="gi-h">⑥ 想保存你的发现？</div><div class="gi-b">'
  + '<p>用电脑的截图工具把画面截下来，可以发给爸妈看。</p>'
  + '<div class="gi-keys">'
  + '<span class="gi-key">Windows<b>Win + Shift + S</b></span>'
  + '<span class="gi-key">Mac<b>Cmd + Shift + 4</b></span>'
  + '</div>'
  + '</div></div>'

  // ⑦ 出问题了怎么办？
  + '<div class="gitem"><div class="gi-h">⑦ 出问题了怎么办？</div><div class="gi-b">'
  + '<table class="gi-table">'
  + '<tr><th>情况</th><th>办法</th></tr>'
  + '<tr><td>一直转圈 / 打不开</td><td>检查网络；刷新页面；或用新窗口打开</td></tr>'
  + '<tr><td>字太小 / 画面挤</td><td>换电脑浏览器，或把窗口放大</td></tr>'
  + '<tr><td>提示「需在新窗口运行」</td><td>点提示里的链接，会新开一个标签页</td></tr>'
  + '<tr><td>想玩的这里没有</td><td>去<span class="gi-hl">「前往 PhET 全站」</span>找</td></tr>'
  + '</table>'
  + '</div></div>'

  // ⑧ 一句提醒
  + '<div class="gitem gitem-end"><div class="gi-h">⑧ 一句提醒</div><div class="gi-b">'
  + '<p class="gi-remind">这里的实验<b>随便玩、随便错</b>，不会因为玩坏而被记录或批评。<b>放心大胆试。</b></p>'
  + '</div></div>'

  + '</div>'
  + '<div class="lab-guide-foot">仿真内容版权归 PhET Interactive Simulations, University of Colorado Boulder，采用 '
  + '<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC-BY-4.0</a> 授权。本平台仅做链接与嵌入，未修改内容。<br>'
  + '想玩的这里没有？<a href="' + LAB_SITE + '" target="_blank" rel="noopener">🌐 前往 PhET 全站</a> ｜ 想离线玩？<a href="' + LAB_OFFLINE + '" target="_blank" rel="noopener">📥 下载离线包</a></div>';
}

// ---------- 3.3 给家长的指南（6 项，仅 sier 可见） ----------
function labGuideParent() {
  return ''
  + '<div class="lab-guide-body">'

  // ① 这个模块是什么
  + '<div class="gitem"><div class="gi-h">① 这个模块是什么</div><div class="gi-b">'
  + '<p>给两个孩子的<b>自由探索工具区</b>，不绑定错题、不留作业、不判分。目的是让抽象概念变直观。</p>'
  + '</div></div>'

  // ② 它解决什么问题
  + '<div class="gitem"><div class="gi-h">② 它解决什么问题</div><div class="gi-b">'
  + '<p>初中物理化学不少内容是「看不见的」——<b>电流怎么流、分子怎么动、pH 怎么变</b>。课本和板书讲不清，孩子容易靠死记。</p>'
  + '<p>PhET 把这些过程<b>可视化</b>，孩子自己拖一拖就能建立直觉。</p>'
  + '</div></div>'

  // ③ 怎么陪玩
  + '<div class="gitem gitem-hl"><div class="gi-h">③ 怎么陪玩（建议）</div><div class="gi-b">'
  + '<div class="gi-plays">'
  + '<div class="gi-play"><span class="gp-ic">❓</span><div><b>别直接给答案，用提问引导</b><br>「你猜把电阻调大会怎样？」「先猜再试」</div></div>'
  + '<div class="gi-play"><span class="gp-ic">🎓</span><div><b>让孩子当老师</b><br>请他讲给你听，讲得出来才是真懂</div></div>'
  + '<div class="gi-play"><span class="gp-ic">🔗</span><div><b>联系课堂</b><br>问一句「这个你们课上讲到哪了」，把仿真和进度对上</div></div>'
  + '<div class="gi-play"><span class="gp-ic">⏳</span><div><b>别催进度</b><br>这是玩的地方，不是任务</div></div>'
  + '</div>'
  + '</div></div>'

  // ④ 能看到孩子玩了什么吗？
  + '<div class="gitem"><div class="gi-h">④ 能看到孩子玩了什么吗？</div><div class="gi-b">'
  + '<div class="gi-yesno">'
  + '<div class="gi-yn yes"><b>✅ 能看到</b>收藏了哪些、最近打开过哪些（平台本地记录，点左侧「👦👧 两个孩子的记录」查看）。</div>'
  + '<div class="gi-yn no"><b>❌ 看不到</b>他在仿真里的具体操作——PhET 免费版不提供这类数据，需要 PhET-iO 付费授权才有。</div>'
  + '</div>'
  + '<p class="gi-p">所以想了解孩子学到了什么，<b>直接聊比看数据有效</b>。</p>'
  + '</div></div>'

  // ⑤ 常见问题
  + '<div class="gitem"><div class="gi-h">⑤ 常见问题</div><div class="gi-b">'
  + '<table class="gi-table">'
  + '<tr><th>问题</th><th>说明</th></tr>'
  + '<tr><td>打不开</td><td>多为网络问题，PhET 是境外站点，加载可能偏慢，属正常</td></tr>'
  + '<tr><td>想离线用</td><td>PhET 支持下载离线包，断网也能玩（<a href="' + LAB_OFFLINE + '" target="_blank" rel="noopener">官网 Offline Access 页</a>获取）</td></tr>'
  + '<tr><td>想加新实验</td><td>管理员可在左侧「🛠 维护仿真列表」自行添加</td></tr>'
  + '</table>'
  + '</div></div>'

  // ⑥ 版权
  + '<div class="gitem gitem-end"><div class="gi-h">⑥ 版权</div><div class="gi-b">'
  + '<p>仿真内容版权归 <b>PhET Interactive Simulations</b>（University of Colorado Boulder），采用 <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC-BY-4.0</a> 授权。</p>'
  + '<p>我们仅做<b>链接与嵌入</b>，未修改内容、未二次分发仿真本体。所有链接均指向 PhET 官方域名。</p>'
  + '</div></div>'

  + '</div>'
  + '<div class="lab-guide-foot">家长视角额外说明：本模块使用 <b>PhET 免费版</b>（无账号体系、不回传数据）。若未来需要采集学生在仿真内的操作数据，需评估 <b>PhET-iO 商用授权</b>（付费），本版未采购。</div>';
}

// ---------- 家长视图：两个孩子的记录 ----------
function labKidsHtml() {
  const kids = (S.lab.mine && S.lab.mine.kids) || [];
  const L = S.lab;
  let html = '<div class="lab-list"><div class="lab-list-head"><div>'
    + '<div class="page-title" style="margin-bottom:2px">👦👧 两个孩子的记录</div>'
    + '<div class="page-sub" style="margin-bottom:0">平台本地记录（收藏 / 最近打开）· 数据彼此隔离，孩子之间互不可见</div></div>'
    + '<div class="lab-list-badge">ℹ️ 仅本地行为记录，无仿真内操作数据</div></div>';
  if (!kids.length) { html += '<div class="empty"><span class="ei">👦</span>暂无学生账号</div></div>'; return html; }
  html += '<div class="lab-kids">';
  kids.forEach(k => {
    const sel = L.labKid === k.id;
    html += '<div class="lab-kid' + (sel ? ' on' : '') + '">'
      + '<div class="lk-head"><b>' + labEsc(k.name) + '</b><span class="tag grey">' + labEsc(k.grade) + '</span>'
      + '<span class="tag red">⭐ ' + k.favCount + '</span><span class="tag blue">🕐 ' + k.recentCount + '</span></div>'
      + '<div class="lk-recent">' + labEsc(k.lastOpen) + '</div>'
      + '<div class="lk-ops"><button class="btn ghost sm" onclick="labViewKid(\'' + k.id + '\')">' + (sel ? '✅ 正在查看' : '查看收藏与记录') + '</button></div>'
      + '</div>';
  });
  html += '</div><div class="lab-note">'
    + 'ℹ️ <b>数据说明</b>：这里只显示「收藏了哪些仿真」「最近打开过哪些仿真」两类本地记录。'
    + '<b>看不到</b>孩子在仿真里的具体操作——PhET 免费版不提供这类数据（需 PhET-iO 付费授权）。想了解孩子学到了什么，直接聊比看数据有效。</div></div>';
  return html;
}
function labViewKid(kidId) {
  S.lab.labKid = kidId;
  localStorage.setItem('tp_lab_kid', kidId);
  S.lab.loaded = false;
  viewLab();
}

// ---------- 家长视图：维护仿真列表 ----------
function labAdminHtml() {
  const L = S.lab;
  const pending = L.sims.filter(s => s.status !== 'ok');
  const okList = L.sims.filter(s => s.status === 'ok');
  let html = '<div class="lab-list"><div class="lab-list-head"><div>'
    + '<div class="page-title" style="margin-bottom:2px">🛠 维护仿真列表</div>'
    + '<div class="page-sub" style="margin-bottom:0">映射表独立存于 data.phet.json · 全部 URL 于 2026.10.05 逐条实测（HTTP 200 + 中文界面 + 允许嵌入）</div></div>'
    + '<div class="lab-list-badge">共 ' + L.sims.length + ' 条 ｜ 可用 ' + okList.length + ' ｜ 待修正 ' + pending.length + '</div></div>';

  // 添加表单
  html += '<div class="card lab-addcard"><h3>➕ 添加仿真（仅链接与嵌入，不二次分发本体）</h3>'
    + '<div class="lab-addrow">'
    + '<input id="la-slug" placeholder="slug（小写字母/数字/连字符，如 my-solar-system）">'
    + '<input id="la-cn" placeholder="中文名">'
    + '<input id="la-en" placeholder="英文名（可选）">'
    + '</div>'
    + '<div class="lab-addrow">'
    + '<select id="la-subject">' + LAB_SUBJECTS.map(x => '<option value="' + x.v + '">' + x.v + '</option>').join('') + '</select>'
    + '<select id="la-grades"><option value="初二">初二</option><option value="初三">初三</option><option value="初二,初三">初二+初三</option></select>'
    + '<input id="la-chapter" placeholder="章节（可选，如 第六章 原子结构）">'
    + '</div>'
    + '<div class="lab-addrow"><input id="la-desc" placeholder="一句话说明（孩子能懂的话）"><button class="btn" onclick="labAdminAdd()">添加</button></div>'
    + '<div class="lab-admin-tip">校验规则：仅允许 phet.colorado.edu 官方域名、URL 必须以 _zh_CN.html 结尾（中文优先）。添加后请自行访问确认可用，不可用则标记「待修正」。</div>'
    + '</div>';

  // 待修正
  if (pending.length) {
    html += '<div class="card"><h3>⚠️ 待修正 / 已隐藏（前端不展示）</h3>'
      + pending.map(s => labAdminRowHtml(s)).join('') + '</div>';
  }
  // 可用清单
  html += '<div class="card"><h3>✅ 可用仿真（' + okList.length + '）</h3>'
    + '<div class="lab-admin-grid">' + okList.map(s => labAdminRowHtml(s)).join('') + '</div></div>';
  html += '</div>';
  return html;
}
function labAdminRowHtml(s) {
  return '<div class="la-row' + (s.status !== 'ok' ? ' off' : '') + '">'
    + '<div class="la-info"><b>' + labEsc(s.cn) + '</b><span class="la-en">' + labEsc(s.en || s.slug) + '</span>'
    + '<span class="la-tags">' + labEsc(s.subject) + ' ｜ ' + (s.grades || []).map(labEsc).join('/') + ' ｜ ' + labEsc(s.chapter || '未分章') + '</span></div>'
    + '<div class="la-url"><a href="' + labEsc(s.url) + '" target="_blank" rel="noopener">' + labEsc(s.url) + '</a></div>'
    + '<div class="la-ops">'
    + '<button class="btn ghost sm" onclick="labAdminHide(\'' + s.slug + '\',' + (s.status === 'hidden' ? 'false' : 'true') + ')">' + (s.status === 'hidden' ? '取消隐藏' : '隐藏') + '</button>'
    + '<button class="btn ghost sm" onclick="labAdminPending(\'' + s.slug + '\')">标待修正</button>'
    + '<button class="btn ghost sm" onclick="labAdminReset(\'' + s.slug + '\')">恢复可用</button>'
    + '</div></div>';
}
async function labAdminAdd() {
  const slug = ($('#la-slug').value || '').trim();
  const cn = ($('#la-cn').value || '').trim();
  const en = ($('#la-en').value || '').trim();
  const desc = ($('#la-desc').value || '').trim();
  const subject = $('#la-subject').value;
  const chapter = ($('#la-chapter').value || '').trim();
  const grades = $('#la-grades').value.split(',');
  if (!slug) return toast('请填写 slug', 'err');
  try {
    await api('/api/lab/sim-add', 'POST', { slug: slug, cn: cn, en: en, desc: desc, subject: subject, grades: grades, chapter: chapter });
    toast('已添加「' + (cn || slug) + '」，请点上面的链接确认可访问', 'ok');
    S.lab.loaded = false; await labLoad(true); viewLab();
  } catch (e) { toast(e.message, 'err'); }
}
async function labAdminHide(slug, hide) {
  try {
    await api('/api/lab/sim-update', 'POST', { slug: slug, status: hide ? 'hidden' : 'ok' });
    toast(hide ? '已隐藏（前端不再展示）' : '已恢复展示', 'ok');
    S.lab.loaded = false; await labLoad(true); viewLab();
  } catch (e) { toast(e.message, 'err'); }
}
async function labAdminPending(slug) {
  try {
    await api('/api/lab/sim-update', 'POST', { slug: slug, status: 'pending' });
    toast('已标记「待修正」，前端不再展示死链', 'ok');
    S.lab.loaded = false; await labLoad(true); viewLab();
  } catch (e) { toast(e.message, 'err'); }
}
async function labAdminReset(slug) {
  try {
    await api('/api/lab/sim-update', 'POST', { slug: slug, status: 'ok' });
    toast('已恢复为可用', 'ok');
    S.lab.loaded = false; await labLoad(true); viewLab();
  } catch (e) { toast(e.message, 'err'); }
}