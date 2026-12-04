# -*- coding: utf-8 -*-
"""把 Markdown 转成适合复制/打印的 Word 文档（保真转换，不改写内容）

用法：python scripts/md2docx.py <输入.md> <输出.docx>

特点：
- 标题用真实 Heading 样式（Word 导航窗格可见）
- 表格用真实 Word 表格（Table Grid）
- 代码块为「单段落 + 软换行 + 底纹 + Consolas」，可整段选中复制
- 引用块左缩进 + 浅粉底
"""
import io, re, sys
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

MD = sys.argv[1] if len(sys.argv) > 1 else r"F:/repos/cuotipu/docs/配置文件填写指南.md"
OUT = sys.argv[2] if len(sys.argv) > 2 else r"F:/repos/cuotipu/docs/配置文件填写指南.docx"

BLUE = RGBColor(0x0B, 0x3A, 0x82)
PINK = RGBColor(0xC9, 0x5F, 0x7D)
GREY = RGBColor(0x33, 0x33, 0x33)
INK2 = RGBColor(0x5E, 0x55, 0x60)

src = io.open(MD, encoding="utf-8").read()
lines = src.split("\n")

doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Cm(21), Cm(29.7)
sec.left_margin = sec.right_margin = Cm(2.1)
sec.top_margin = sec.bottom_margin = Cm(2.0)

normal = doc.styles["Normal"]
normal.font.name = "Microsoft YaHei"
normal.font.size = Pt(10.5)
normal.element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft YaHei")
normal.paragraph_format.line_spacing = 1.45
normal.paragraph_format.space_after = Pt(4)


def set_font(run, name="Microsoft YaHei", size=10.5, bold=False, color=None):
    run.font.name = name
    run.font.size = Pt(size)
    run.bold = bold
    if color is not None:
        run.font.color.rgb = color
    rPr = run._element.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.append(rFonts)
    rFonts.set(qn("w:eastAsia"), name)
    rFonts.set(qn("w:ascii"), name)
    rFonts.set(qn("w:hAnsi"), name)


def shade_par(p, fill):
    pPr = p._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    pPr.append(shd)


def add_inline(p, text, size=10.5, color=None):
    """处理 **加粗** 与 `行内代码`"""
    text = text.replace("\\|", "|")
    parts = re.split(r"(\*\*[^*]+\*\*|`[^`]+`)", text)
    for part in parts:
        if not part:
            continue
        if part.startswith("**") and part.endswith("**") and len(part) > 4:
            set_font(p.add_run(part[2:-2]), size=size, bold=True, color=color)
        elif part.startswith("`") and part.endswith("`") and len(part) > 2:
            r = p.add_run(part[1:-1])
            set_font(r, name="Consolas", size=size - 0.5, color=RGBColor(0xA3, 0x20, 0x5B))
        else:
            set_font(p.add_run(part), size=size, color=color)


def add_heading(text, level):
    p = doc.add_paragraph(style="Heading %d" % level)
    r = p.add_run(text)
    if level == 1:
        set_font(r, size=17, bold=True, color=BLUE)
        p.paragraph_format.space_before = Pt(14)
        p.paragraph_format.space_after = Pt(8)
    elif level == 2:
        set_font(r, size=13, bold=True, color=BLUE)
        p.paragraph_format.space_before = Pt(12)
        p.paragraph_format.space_after = Pt(5)
    else:
        set_font(r, size=11, bold=True, color=GREY)
        p.paragraph_format.space_before = Pt(9)
        p.paragraph_format.space_after = Pt(3)
    return p


def add_code(code_lines):
    p = doc.add_paragraph()
    pf = p.paragraph_format
    pf.left_indent = Cm(0.35)
    pf.space_before = Pt(5)
    pf.space_after = Pt(7)
    pf.line_spacing = 1.0
    shade_par(p, "F4F2F5")
    for i, ln in enumerate(code_lines):
        if i:
            p.add_run().add_break()
        r = p.add_run(ln if ln else " ")
        set_font(r, name="Consolas", size=8.8)
    return p


def add_quote(text):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.6)
    p.paragraph_format.space_before = Pt(4)
    p.paragraph_format.space_after = Pt(6)
    shade_par(p, "FFF7FA")
    add_inline(p, text, size=9.8, color=RGBColor(0x4A, 0x3C, 0x42))


def add_table(head, rows):
    ncol = len(head)
    t = doc.add_table(rows=1, cols=ncol)
    t.style = "Table Grid"
    t.autofit = True
    hdr = t.rows[0].cells
    for i, h in enumerate(head):
        hdr[i].text = ""
        p = hdr[i].paragraphs[0]
        p.paragraph_format.space_after = Pt(1)
        add_inline(p, h.strip("*"), size=9)
        for r in p.runs:
            r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
            r.bold = True
        tcPr = hdr[i]._tc.get_or_add_tcPr()
        shd = OxmlElement("w:shd")
        shd.set(qn("w:val"), "clear")
        shd.set(qn("w:fill"), "0B3A82")
        tcPr.append(shd)
    for row in rows:
        cells = t.add_row().cells
        for i in range(ncol):
            cells[i].text = ""
            p = cells[i].paragraphs[0]
            p.paragraph_format.space_after = Pt(1)
            p.paragraph_format.line_spacing = 1.25
            add_inline(p, row[i] if i < len(row) else "", size=9)
    doc.add_paragraph()


i = 0
n = len(lines)
while i < n:
    ln = lines[i]

    # 代码块
    if ln.strip().startswith("```"):
        i += 1
        buf = []
        while i < n and not lines[i].strip().startswith("```"):
            buf.append(lines[i])
            i += 1
        i += 1
        add_code(buf)
        continue

    # 表格
    if ln.strip().startswith("|") and i + 1 < n and re.match(r"^\s*\|[\s:|-]+\|\s*$", lines[i + 1]):
        head = [c.strip() for c in ln.strip().strip("|").split("|")]
        i += 2
        rows = []
        while i < n and lines[i].strip().startswith("|"):
            rows.append([c.strip() for c in lines[i].strip().strip("|").split("|")])
            i += 1
        add_table(head, rows)
        continue

    # 标题
    m = re.match(r"^(#{1,4})\s+(.*)$", ln)
    if m:
        add_heading(m.group(2).strip(), min(len(m.group(1)), 3))
        i += 1
        continue

    # 分隔线
    if re.match(r"^\s*---+\s*$", ln):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(2)
        p.paragraph_format.space_after = Pt(2)
        i += 1
        continue

    # 引用
    if ln.strip().startswith(">"):
        buf = []
        while i < n and lines[i].strip().startswith(">"):
            buf.append(lines[i].strip()[1:].strip())
            i += 1
        add_quote(" ".join([b for b in buf if b]))
        continue

    # 列表
    m = re.match(r"^(\s*)[-*]\s+(.*)$", ln)
    m2 = re.match(r"^(\s*)\d+\.\s+(.*)$", ln)
    if m or m2:
        style = "List Bullet" if m else "List Number"
        try:
            p = doc.add_paragraph(style=style)
        except KeyError:
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Cm(0.6)
        add_inline(p, (m or m2).group(2))
        i += 1
        continue

    # 空行
    if not ln.strip():
        i += 1
        continue

    # 普通段落
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(4)
    add_inline(p, ln.strip())
    i += 1

doc.save(OUT)
print("OK -> " + OUT)
