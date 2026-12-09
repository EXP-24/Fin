"""Word (.docx) ingestion: structure, tables, page markers, and end-to-end facts."""

from __future__ import annotations

import re
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

import pytest

from src.extraction import analyze_document
from src.rag.chunking import chunk_markdown
from src.serving.docx_ingest import docx_to_markdown
from src.serving.ingest import detect_kind, ingest_file
from tests.test_extraction import REPORT

NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
STYLES = f"""<?xml version="1.0" encoding="UTF-8"?>
<w:styles {NS}>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/></w:style>
  <w:style w:type="paragraph" w:styleId="u2"><w:name w:val="Tiêu đề 2"/></w:style>
</w:styles>"""


def make_docx(path: Path, body: str, styles: str | None = STYLES) -> Path:
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("[Content_Types].xml", "<Types/>")
        zf.writestr(
            "word/document.xml",
            f'<?xml version="1.0" encoding="UTF-8"?><w:document {NS}><w:body>{body}</w:body></w:document>',
        )
        if styles:
            zf.writestr("word/styles.xml", styles)
    return path


def p(text: str = "", style: str | None = None, extra: str = "", ppr: str = "") -> str:
    pstyle = f'<w:pStyle w:val="{style}"/>' if style else ""
    props = f"<w:pPr>{pstyle}{ppr}</w:pPr>" if (pstyle or ppr) else ""
    run = f'<w:r><w:t xml:space="preserve">{escape(text)}</w:t></w:r>' if text else ""
    return f"<w:p>{props}{extra}{run}</w:p>"


def tc(text: str, props: str = "") -> str:
    return f"<w:tc>{f'<w:tcPr>{props}</w:tcPr>' if props else ''}{p(text)}</w:tc>"


def table(rows: list[list[str]]) -> str:
    return "<w:tbl>" + "".join("<w:tr>" + "".join(tc(c) for c in r) + "</w:tr>" for r in rows) + "</w:tbl>"


def markdown_to_docx_body(md: str) -> str:
    """Render the sample report as Word would: headings, paragraphs, tables, page breaks."""
    out: list[str] = []
    rows: list[list[str]] = []
    for line in md.splitlines() + [""]:
        s = line.strip()
        if s.startswith("|"):
            cells = [c.strip() for c in s.strip("|").split("|")]
            if not all(re.fullmatch(r"-+", c) for c in cells):
                rows.append(cells)
            continue
        if rows:
            out.append(table(rows))
            rows = []
        if not s:
            continue
        if re.match(r"<!--\s*=+\s*page", s):
            out.append('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
        elif s.startswith("#"):
            level = len(s) - len(s.lstrip("#"))
            out.append(p(s.lstrip("# "), style=f"Heading{level}"))
        else:
            out.append(p(s.replace("**", "")))
    return "".join(out)


def test_detect_kind_docx():
    assert detect_kind("BCTC 2023.DOCX") == "docx"
    with pytest.raises(ValueError):
        detect_kind("old.doc")


def test_headings_lists_and_breaks(tmp_path):
    body = (
        p("Báo cáo tài chính", style="Heading1")
        + p("Kết quả kinh doanh", style="u2")  # localized style name
        + p("Mục lục", ppr='<w:outlineLvl w:val="2"/>')
        + p("Doanh thu tăng", ppr='<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>')
        + "<w:p><w:r><w:t>Cột</w:t><w:tab/><w:t>A</w:t><w:br/><w:t>dòng 2</w:t></w:r></w:p>"
    )
    md = docx_to_markdown(make_docx(tmp_path / "a.docx", body))
    assert "# Báo cáo tài chính" in md
    assert "## Kết quả kinh doanh" in md
    assert "### Mục lục" in md
    assert "- Doanh thu tăng" in md
    assert "Cột A dòng 2" in md
    assert "page" not in md  # no breaks recorded -> no page markers


def test_merged_cells_stay_aligned(tmp_path):
    body = (
        "<w:tbl>"
        "<w:tr>" + tc("Chỉ tiêu") + tc("Số liệu", '<w:gridSpan w:val="2"/>') + "</w:tr>"
        "<w:tr>" + tc("") + tc("2023") + tc("2022") + "</w:tr>"
        "<w:tr>" + tc("Doanh thu", '<w:vMerge w:val="restart"/>') + tc("2.400") + tc("2.100") + "</w:tr>"
        "<w:tr>" + tc("ignored", "<w:vMerge/>") + tc("a|b") + tc("1") + "</w:tr>"
        "</w:tbl>"
        + p("Ghi chú đủ dài để tài liệu có nội dung.")
    )
    md = docx_to_markdown(make_docx(tmp_path / "t.docx", body))
    lines = [l for l in md.splitlines() if l.startswith("|")]
    assert lines[0] == "| Chỉ tiêu | Số liệu |  |"
    assert lines[1] == "|---|---|---|"
    assert lines[3] == "| Doanh thu | 2.400 | 2.100 |"
    assert lines[4] == "|  | a\\|b | 1 |"
    assert all(l.count("|") - l.count("\\|") == 4 for l in lines)


def test_rendered_page_breaks_take_precedence(tmp_path):
    # Word writes lastRenderedPageBreak where pages actually broke, including after
    # a manual break; counting both would double the page numbers.
    body = (
        p("Trang một có nội dung")
        + '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
        + '<w:p><w:r><w:lastRenderedPageBreak/><w:t>Trang hai</w:t></w:r></w:p>'
        + '<w:p><w:r><w:t>Cuối trang hai</w:t><w:lastRenderedPageBreak/><w:t> sang trang ba</w:t></w:r></w:p>'
        + p("Trang ba")
    )
    md = docx_to_markdown(make_docx(tmp_path / "r.docx", body))
    assert md.index("page 1") < md.index("Trang một") < md.index("page 2") < md.index("Trang hai")
    assert md.index("sang trang ba") < md.index("page 3") < md.rindex("Trang ba")
    assert "page 4" not in md


def test_rejects_legacy_doc_and_empty(tmp_path):
    legacy = tmp_path / "old.docx"
    legacy.write_bytes(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\0" * 600)
    with pytest.raises(RuntimeError, match="save it as .docx"):
        docx_to_markdown(legacy)
    with pytest.raises(RuntimeError, match="no readable text"):
        docx_to_markdown(make_docx(tmp_path / "e.docx", p("")))


def test_report_in_word_gives_same_facts_as_markdown(tmp_path):
    path = make_docx(tmp_path / "bctc_2023.docx", markdown_to_docx_body(REPORT))
    md, source = ingest_file(path)
    assert source == "docx"

    want = analyze_document(REPORT, 2023, "bctc_2023.md")
    got = analyze_document(md, 2023, "bctc_2023.docx")
    key = lambda f: (f["statement"], f["code"], f["year"], f["value"], f["unit_mult"])  # noqa: E731
    assert want["facts"] and sorted(map(key, got["facts"])) == sorted(map(key, want["facts"]))
    assert got["validation"] == want["validation"]

    # citations: the income statement chunk lands on its own page
    chunks = chunk_markdown(md, doc_id="d", doc_name="bctc_2023.docx", chunk_size=800, overlap=0)
    pages = {c.page for c in chunks if "Doanh thu" in c.text}
    assert pages and None not in pages
