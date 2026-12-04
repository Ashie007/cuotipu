# -*- coding: utf-8 -*-
"""把 Git操作手册.md 转成排版精美的 A4 PDF（Edge headless 打印）"""
import io, os, re, sys, subprocess, html as H

# 用法：python scripts/md2pdf.py <输入.md> <输出.pdf> [封面副标题]
MD = sys.argv[1] if len(sys.argv) > 1 else r"F:/repos/cuotipu/docs/Git操作手册.md"
OUT_PDF = sys.argv[2] if len(sys.argv) > 2 else r"F:/repos/cuotipu/docs/Git操作手册.pdf"
SUBTITLE = sys.argv[3] if len(sys.argv) > 3 else "图解版 · 操作存档"
OUT_HTML = OUT_PDF.rsplit(".", 1)[0] + "_print.html"
# Windows 下 Edge 只接受绝对路径，统一转换
MD, OUT_PDF, OUT_HTML = os.path.abspath(MD), os.path.abspath(OUT_PDF), os.path.abspath(OUT_HTML)
EDGE = r"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"

src = io.open(MD, encoding="utf-8").read()

# ---------- 行内格式 ----------
def inline(s):
    s = H.escape(s)
    s = re.sub(r"`([^`]+)`", r'<code class="ic">\1</code>', s)
    s = re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", s)
    s = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r'<a href="\2">\1</a>', s)
    s = re.sub(r"(?<![\w/])(https?://[^\s<）)]+)", r'<span class="url">\1</span>', s)
    return s

# ---------- Mermaid 图（替换为 HTML 绘制） ----------
FIG_FLOW5 = """
<div class="fig">
  <div class="fig-t">图 4-1　日常改代码：五步闭环</div>
  <div class="flow">
    <div class="node n-start">开始</div>
    <div class="arw">↓</div>
    <div class="node n-step"><b>① 拉最新</b><span>cd /f/repos/cuotipu　→　git pull</span></div>
    <div class="arw">↓</div>
    <div class="node n-step"><b>② 改代码</b><span>在部署目录 ③ 改，或直接在仓库 ① 改</span></div>
    <div class="arw">↓</div>
    <div class="node n-step"><b>③ 同步到仓库</b><span>把改动文件复制到 F:\\repos\\cuotipu（最容易漏）</span></div>
    <div class="arw">↓</div>
    <div class="node n-step"><b>④ 本地自测</b><span>node server.js　→　浏览器 localhost:8899</span></div>
    <div class="arw">↓</div>
    <div class="node n-judge">测试通过？</div>
    <div class="arw">↓ 是</div>
    <div class="node n-step"><b>⑤ 提交推送</b><span>git add -A　→　git commit -m "说明"　→　git push</span></div>
    <div class="arw">↓</div>
    <div class="node n-judge">要发版？</div>
    <div class="arw">↓ 是</div>
    <div class="node n-tag"><b>打标签</b><span>git tag v3.1.0　→　git push origin --tags　→　通知 WB 发布</span></div>
    <div class="arw">↓</div>
    <div class="node n-end">结束</div>
  </div>
  <div class="fig-note">「否」分支：测试不通过 → 回到第 ② 步继续改。</div>
</div>
"""

FIG_RELEASE = """
<div class="fig">
  <div class="fig-t">图 5-1　发一个新版本：四步</div>
  <div class="flow-h">
    <div class="hbox"><b>① 代码已提交</b><span>git push</span></div>
    <div class="harw">→</div>
    <div class="hbox"><b>② 打标签</b><span>git tag v3.1.0</span></div>
    <div class="harw">→</div>
    <div class="hbox"><b>③ 推标签</b><span>git push origin --tags</span></div>
    <div class="harw">→</div>
    <div class="hbox"><b>④ 补记录</b><span>VERSIONS.md 加一行</span></div>
  </div>
  <div class="fig-note">标签是「快照」：打上那一刻的代码被永久固定，之后随便改都不影响它。</div>
</div>
"""

FIG_ROLLBACK = """
<div class="fig">
  <div class="fig-t">图 6-1　回退：先问自己要干什么，再选命令</div>
  <div class="tree">
    <div class="qbox">我想干什么？</div>
    <div class="branches">
      <div class="br"><div class="bh">只看一眼旧版本</div><code>git switch --detach v3.0.0</code><div class="bn">看完 <code>git switch -</code> 回来</div><div class="safe">安全</div></div>
      <div class="br"><div class="bh">只恢复某一个文件</div><code>git checkout v3.0.0 -- public/app.js</code><div class="bn">只动这一个文件</div><div class="safe">安全</div></div>
      <div class="br"><div class="bh">确认退回，丢掉之后改动</div><code>git reset --hard v3.0.0</code><div class="bn">不可恢复，慎用</div><div class="danger">高危</div></div>
      <div class="br"><div class="bh">已 push，要撤销远程</div><code>git revert &lt;提交号&gt;</code><div class="bn">生成反向提交</div><div class="safe">安全</div></div>
    </div>
  </div>
</div>
"""

MERMAID_FIGS = [FIG_FLOW5, FIG_RELEASE, FIG_ROLLBACK]

# ---------- 解析 Markdown ----------
lines = src.split("\n")
out = []
i = 0
mermaid_idx = 0
in_cover = True
first_h1 = True

def close_list(stack):
    while stack:
        out.append("</%s>" % stack.pop())

list_stack = []
para_buf = []

def flush_para():
    global para_buf
    if para_buf:
        out.append('<p>%s</p>' % inline(" ".join(para_buf)))
        para_buf = []

while i < len(lines):
    ln = lines[i]

    # 代码块
    if ln.strip().startswith("```"):
        flush_para(); close_list(list_stack)
        lang = ln.strip()[3:].strip()
        i += 1
        buf = []
        while i < len(lines) and not lines[i].strip().startswith("```"):
            buf.append(lines[i]); i += 1
        i += 1
        if lang == "mermaid":
            if mermaid_idx < len(MERMAID_FIGS):
                out.append(MERMAID_FIGS[mermaid_idx])
            mermaid_idx += 1
        else:
            out.append('<pre class="code">%s</pre>' % H.escape("\n".join(buf)))
        continue

    # 表格
    if ln.strip().startswith("|") and i + 1 < len(lines) and re.match(r"^\s*\|[\s:|-]+\|\s*$", lines[i + 1]):
        flush_para(); close_list(list_stack)
        head = [c.strip() for c in ln.strip().strip("|").split("|")]
        i += 2
        rows = []
        while i < len(lines) and lines[i].strip().startswith("|"):
            rows.append([c.strip() for c in lines[i].strip().strip("|").split("|")])
            i += 1
        t = ['<table class="tb"><thead><tr>']
        for h in head:
            t.append("<th>%s</th>" % inline(h))
        t.append("</tr></thead><tbody>")
        for r in rows:
            t.append("<tr>")
            for k, c in enumerate(r):
                cls = ' class="c0"' if k == 0 else ""
                t.append("<td%s>%s</td>" % (cls, inline(c)))
            t.append("</tr>")
        t.append("</tbody></table>")
        out.append("".join(t))
        continue

    # 标题
    m = re.match(r"^(#{1,4})\s+(.*)$", ln)
    if m:
        flush_para(); close_list(list_stack)
        lv = len(m.group(1)); txt = m.group(2).strip()
        if lv == 1:
            if first_h1:
                out.append('<div class="cover">')
                out.append('<div class="cv-brand">APG · 桃花岛</div>')
                out.append('<h1 class="cv-title">%s</h1>' % inline(txt))
                out.append('<div class="cv-sub">%s</div>' % SUBTITLE)
                first_h1 = False
                in_cover = True
            else:
                out.append('<h1 class="sec">%s</h1>' % inline(txt))
        elif lv == 2:
            if in_cover:
                out.append("</div>")  # 关闭封面
                in_cover = False
            out.append('<h2>%s</h2>' % inline(txt))
        else:
            out.append('<h3>%s</h3>' % inline(txt))
        i += 1
        continue

    # 分割线
    if re.match(r"^\s*---+\s*$", ln):
        flush_para(); close_list(list_stack)
        out.append('<hr class="sep">')
        i += 1
        continue

    # 引用
    if ln.strip().startswith(">"):
        flush_para(); close_list(list_stack)
        buf = []
        while i < len(lines) and lines[i].strip().startswith(">"):
            buf.append(lines[i].strip()[1:].strip()); i += 1
        out.append('<blockquote>%s</blockquote>' % "<br>".join(inline(x) for x in buf if x))
        continue

    # 列表
    m = re.match(r"^(\s*)[-*]\s+(.*)$", ln)
    m2 = re.match(r"^(\s*)\d+\.\s+(.*)$", ln)
    if m or m2:
        flush_para()
        tag = "ul" if m else "ol"
        if not list_stack:
            out.append("<%s>" % tag); list_stack.append(tag)
        out.append("<li>%s</li>" % inline((m or m2).group(2)))
        i += 1
        continue
    else:
        if list_stack and not ln.strip():
            close_list(list_stack)

    # 空行
    if not ln.strip():
        flush_para()
        i += 1
        continue

    # 普通段落
    para_buf.append(ln.strip())
    i += 1

flush_para(); close_list(list_stack)
if in_cover:
    out.append("</div>")

body = "\n".join(out)

# 封面底部信息
body = body.replace("</div>\n<h2>一、一页速查</h2>", """
<div class="cv-meta">
  <div class="cvm-row"><span>项目</span><b>桃花岛 · 逍遥「错题铺」</b></div>
  <div class="cvm-row"><span>仓库</span><b>github.com/Ashie007/cuotipu</b></div>
  <div class="cvm-row"><span>代码版本</span><b>v3.0.0</b></div>
  <div class="cvm-row"><span>文档版本</span><b>v1.0</b></div>
  <div class="cvm-row"><span>更新日期</span><b>2026-12-04</b></div>
  <div class="cvm-row"><span>密级</span><b>内部资料</b></div>
</div>
</div>
<h2>一、一页速查</h2>""")

CSS = """
@page { size: A4; margin: 16mm 15mm 15mm 15mm; }
* { box-sizing: border-box; }
body {
  font-family: "Microsoft YaHei", "微软雅黑", "DengXian", "等线", sans-serif;
  font-size: 10.2pt; line-height: 1.72; color: #222; margin: 0;
  -webkit-print-color-adjust: exact; print-color-adjust: exact;
}
/* ---------- 封面 ---------- */
.cover { page-break-after: always; padding-top: 46mm; text-align: center; }
.cv-brand { font-size: 11pt; letter-spacing: 3px; color: #B0879A; margin-bottom: 10mm; }
.cv-title { font-size: 30pt; color: #0B3A82; margin: 0 0 6mm; letter-spacing: 1px; border: none; padding: 0; }
.cv-sub { font-size: 13pt; color: #C95F7D; letter-spacing: 2px; }
.cv-meta { margin: 30mm auto 0; width: 108mm; border-top: 1.6pt solid #0B3A82; padding-top: 5mm; }
.cvm-row { display: flex; justify-content: space-between; font-size: 9.6pt; padding: 2.2mm 0;
  border-bottom: .4pt solid #E6E2E4; color: #555; }
.cvm-row b { color: #222; font-weight: 600; }
/* ---------- 标题 ---------- */
h1.sec { font-size: 17pt; color: #0B3A82; margin: 0 0 5mm; padding-bottom: 2.4mm;
  border-bottom: 1.6pt solid #0B3A82; page-break-before: always; page-break-after: avoid; }
h1.sec:first-of-type { page-break-before: auto; }
h2 { font-size: 12.4pt; color: #0B3A82; margin: 7mm 0 2.6mm; padding-left: 2.6mm;
  border-left: 3.2pt solid #C95F7D; page-break-after: avoid; }
h3 { font-size: 10.8pt; color: #333; margin: 5mm 0 2mm; page-break-after: avoid; }
p { margin: 1.6mm 0; text-align: justify; }
ul, ol { margin: 1.6mm 0 1.6mm 5mm; padding-left: 4mm; }
li { margin: .9mm 0; }
b { color: #111; }
a, .url { color: #1B5FA8; text-decoration: none; word-break: break-all; }
code.ic { background: #F1EFF2; color: #A3205B; padding: .3mm 1.1mm; border-radius: 1mm;
  font-family: Consolas, "Courier New", monospace; font-size: 9.2pt; }
hr.sep { border: none; border-top: .6pt dashed #D8CFD3; margin: 6mm 0; }
blockquote { margin: 2.4mm 0; padding: 2.4mm 3.6mm; background: #FFF7FA;
  border-left: 3pt solid #C95F7D; color: #4A3C42; font-size: 9.8pt; }
/* ---------- 表格 ---------- */
table.tb { width: 100%; border-collapse: collapse; margin: 2.6mm 0 4mm; font-size: 9.1pt;
  page-break-inside: auto; }
table.tb th { background: #0B3A82; color: #fff; font-weight: 600; text-align: left;
  padding: 1.9mm 2.2mm; border: .4pt solid #0B3A82; font-size: 9.1pt; }
table.tb td { padding: 1.7mm 2.2mm; border: .4pt solid #DCD6D9; vertical-align: top; line-height: 1.55; }
table.tb tbody tr:nth-child(even) { background: #F7F5F8; }
table.tb tr { page-break-inside: avoid; }
table.tb td.c0 { font-weight: 600; color: #0B3A82; }
/* ---------- 代码 / ASCII 图 ---------- */
pre.code { background: #F6F4F7; border: .5pt solid #DDD6DA; border-left: 2.6pt solid #B0879A;
  border-radius: 1.2mm; padding: 3mm 3.4mm; font-family: Consolas, "Courier New", monospace;
  font-size: 7.6pt; line-height: 1.45; white-space: pre; overflow: hidden;
  page-break-inside: avoid; color: #2B2B2B; }
/* ---------- 图 ---------- */
.fig { margin: 4mm 0 5mm; page-break-inside: avoid; }
.fig-t { font-size: 9.4pt; color: #6B5A62; text-align: center; margin-bottom: 2.6mm; font-weight: 600; }
.fig-note { font-size: 8.8pt; color: #7A6A72; text-align: center; margin-top: 2mm; }
.flow { display: flex; flex-direction: column; align-items: center; }
.node { border-radius: 2mm; padding: 2.2mm 4mm; text-align: center; font-size: 9.2pt;
  border: .8pt solid #C9BFD3; background: #F7F5FA; min-width: 100mm; }
.node b { display: block; font-size: 9.6pt; color: #0B3A82; margin-bottom: .6mm; }
.node span { font-size: 8.4pt; color: #5E5560; }
.n-start, .n-end { background: #0B3A82; color: #fff; border-color: #0B3A82; min-width: 40mm;
  font-weight: 600; font-size: 9pt; padding: 1.6mm 6mm; }
.n-judge { background: #FFF3E6; border-color: #E0A458; color: #8A5A12; font-weight: 600;
  min-width: 44mm; padding: 1.8mm 5mm; }
.n-tag { background: #EAF6EF; border-color: #5FA97C; }
.arw { color: #B0879A; font-size: 11pt; line-height: 1; margin: .6mm 0; }
.flow-h { display: flex; align-items: stretch; justify-content: center; gap: 1.6mm; }
.hbox { flex: 1; border: .8pt solid #C9BFD3; border-radius: 2mm; background: #F7F5FA;
  padding: 2.6mm 2mm; text-align: center; }
.hbox b { display: block; font-size: 9pt; color: #0B3A82; margin-bottom: .8mm; }
.hbox span { font-size: 8.2pt; color: #5E5560; }
.harw { align-self: center; color: #C95F7D; font-size: 13pt; }
.tree { display: flex; flex-direction: column; align-items: center; }
.qbox { background: #0B3A82; color: #fff; border-radius: 2mm; padding: 1.8mm 8mm;
  font-weight: 600; font-size: 9.4pt; margin-bottom: 3.6mm; }
.branches { display: grid; grid-template-columns: 1fr 1fr; gap: 2.6mm; width: 100%; }
.br { border: .8pt solid #D5CBD8; border-radius: 2mm; padding: 2.6mm 3mm; background: #FCFBFC;
  page-break-inside: avoid; }
.bh { font-size: 9.2pt; font-weight: 600; color: #0B3A82; margin-bottom: 1.4mm; }
.br code { display: block; background: #F1EFF2; color: #A3205B; padding: 1mm 1.6mm;
  border-radius: 1mm; font-family: Consolas, monospace; font-size: 8.2pt; margin-bottom: 1.2mm; }
.bn { font-size: 8.2pt; color: #6B5A62; }
.safe, .danger { display: inline-block; margin-top: 1.4mm; font-size: 7.8pt; padding: .5mm 2mm;
  border-radius: 1mm; }
.safe { background: #E7F5EC; color: #1E7A46; }
.danger { background: #FDECEC; color: #A11212; }
"""

html = """<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>错题铺 · Git 操作手册（图解版）</title>
<style>%s</style></head><body>
%s
</body></html>""" % (CSS, body)

io.open(OUT_HTML, "w", encoding="utf-8").write(html)

# ---------- 打印 PDF ----------
# Windows 下 Edge 的 --print-to-pdf 对中文路径不稳定：统一先输出到 ASCII 临时文件，再改名
_out_dir = os.path.dirname(OUT_PDF) or "."
TMP_PDF = os.path.join(_out_dir, "_print_tmp.pdf")
if os.path.exists(TMP_PDF):
    os.remove(TMP_PDF)

args = [EDGE, "--headless=new", "--disable-gpu", "--no-sandbox",
        "--no-pdf-header-footer",
        "--print-to-pdf=" + TMP_PDF,
        "file:///" + OUT_HTML.replace("\\", "/")]
r = subprocess.run(args, capture_output=True, timeout=120)
print("edge returncode:", r.returncode)
if r.stderr:
    print("stderr:", r.stderr.decode("utf-8", "ignore")[:400])

if os.path.exists(TMP_PDF):
    if os.path.exists(OUT_PDF):
        os.remove(OUT_PDF)
    os.replace(TMP_PDF, OUT_PDF)
print("PDF exists:", os.path.exists(OUT_PDF), os.path.getsize(OUT_PDF) if os.path.exists(OUT_PDF) else 0)
