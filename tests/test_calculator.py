"""Deterministic calculator (src/analysis): correct numbers, honest refusals."""

from __future__ import annotations

import pytest

from src.analysis import format_calculation, try_calculate
from src.extraction import analyze_document
from tests.test_extraction import REPORT


def _analysis(markdown=REPORT, year=2023, name="abc_2023_consolidated.md", doc_id="d1"):
    a = analyze_document(markdown, year, name)
    return {"doc_id": doc_id, "doc_name": name, "scope": a["scope"], "year": a["year"], "facts": a["facts"]}


@pytest.fixture()
def docs():
    return [_analysis()]


def test_difference_in_requested_unit(docs):
    c = try_calculate("Chênh lệch tổng tài sản giữa năm 2023 và năm 2022 là bao nhiêu tỷ đồng?", docs)
    assert c is not None and c.kind == "difference"
    assert c.result == 200_000 * 10**6  # 1.500.000 - 1.300.000 triệu đồng
    text = format_calculation(c)
    assert "200 tỷ đồng" in text and "200.000.000.000 đồng" in text
    assert "trang 6" in text  # provenance of the inputs


def test_growth_rate(docs):
    c = try_calculate("Doanh thu thuần năm 2023 tăng bao nhiêu phần trăm so với năm 2022?", docs)
    assert c is not None and c.kind == "growth"
    assert round(c.result * 100, 2) == 14.29
    assert "+14,29%" in format_calculation(c)


def test_growth_uses_previous_year_when_only_one_given(docs):
    c = try_calculate("Tốc độ tăng trưởng lợi nhuận sau thuế năm 2023 là bao nhiêu?", docs)
    assert c is not None
    assert round(c.result * 100, 2) == round((260 - 188) / 188 * 100, 2)


@pytest.mark.parametrize("q, expected", [
    ("Biên lợi nhuận gộp năm 2023 là bao nhiêu?", 30.0),
    ("ROE năm 2023 là bao nhiêu?", 260 / 700 * 100),
    ("Tỷ lệ nợ phải trả trên tổng tài sản năm 2022?", 760 / 1300 * 100),
])
def test_percent_ratios(docs, q, expected):
    c = try_calculate(q, docs)
    assert c is not None and c.kind == "ratio"
    assert c.rows[0]["value"] * 100 == pytest.approx(expected)


def test_current_ratio_is_in_times(docs):
    c = try_calculate("Khả năng thanh toán hiện hành năm 2023 là bao nhiêu?", docs)
    assert c is not None and c.result_unit == "times"
    assert c.rows[0]["value"] == pytest.approx(820 / 560)
    assert "lần" in format_calculation(c)


def test_every_number_in_the_answer_traces_to_an_input(docs):
    c = try_calculate("Chênh lệch tổng tài sản giữa năm 2023 và năm 2022?", docs)
    cites = c.citations()
    assert cites and all(x["doc_name"] and x["page"] == 6 for x in cites)
    assert all(str(x["score"]) == "1.0" for x in cites)


@pytest.mark.parametrize("q", [
    "Tại sao hàng tồn kho tăng?",                                               # not a calculation
    "Giá trị trung bình của tổng tài sản năm 2023 và 2022 là bao nhiêu?",       # aggregate
    "Chênh lệch tổng tài sản của VNM và HPG năm 2023?",                         # two companies
    "Chênh lệch hàng tồn kho - nguyên vật liệu giữa năm 2023 và năm 2022?",     # sub-item of the line
    "Chênh lệch doanh thu giữa năm 2025 và năm 2024?",                          # periods not in the data
    "Chênh lệch giữa năm 2023 và năm 2022?",                                    # no line item named
    "Chênh lệch tổng tài sản và nợ phải trả giữa năm 2023 và năm 2022?",        # two different items
    "ROE năm 2023 tăng bao nhiêu % so với năm 2022?",                           # growth of a ratio: unsupported
])
def test_refuses_instead_of_guessing(docs, q):
    assert try_calculate(q, docs) is None


def test_asks_when_documents_disagree():
    """Two companies in one session: same year, different values -> never guess, ask which one."""
    from src.analysis import AmbiguousCompany
    other = REPORT.replace("1.500.000", "9.999.000")
    docs = [_analysis(), _analysis(other, name="other_2023_consolidated.md", doc_id="d2")]
    with pytest.raises(AmbiguousCompany):
        try_calculate("Chênh lệch tổng tài sản giữa năm 2023 và năm 2022?", docs)


def test_scope_follows_the_question():
    separate = REPORT.replace("HỢP NHẤT", "RIÊNG").replace("1.500.000", "1.200.000").replace("1.300.000", "1.100.000")
    docs = [
        _analysis(),
        _analysis(separate, name="abc_2023_separate.md", doc_id="d2"),
    ]
    sep = try_calculate("Chênh lệch tổng tài sản của công ty mẹ giữa năm 2023 và năm 2022?", docs)
    con = try_calculate("Chênh lệch tổng tài sản hợp nhất giữa năm 2023 và năm 2022?", docs)
    assert sep is not None and con is not None
    assert sep.result == 100_000 * 10**6 and con.result == 200_000 * 10**6
    default = try_calculate("Chênh lệch tổng tài sản giữa năm 2023 và năm 2022?", docs)
    assert default.result == 200_000 * 10**6  # defaults to consolidated...
    assert any("hợp nhất" in a for a in default.assumptions)  # ...and says so


def test_prior_column_of_next_years_report_fills_a_missing_year():
    docs = [_analysis()]  # the 2023 report also carries 2022 in its prior column
    c = try_calculate("Chênh lệch lợi nhuận trước thuế giữa năm 2023 và năm 2022?", docs)
    assert c is not None and c.result == (325_000 - 235_000) * 10**6


@pytest.mark.parametrize("q", [
    "Doanh thu thuần năm 2023 tăng bao nhiêu phần trăm so với năm 2022?",
    "Chênh lệch tổng tài sản giữa năm 2023 và năm 2022 là bao nhiêu tỷ đồng?",
])
def test_headline_is_its_own_paragraph(docs, q):
    # Markdown joins lines separated by a single newline, which glued the bold
    # headline and the detail sentence into one run-on line.
    lines = format_calculation(try_calculate(q, docs)).split("\n")
    assert lines[0].startswith("**") and lines[0].endswith("**")
    assert lines[1] == "" and lines[2]


# ----------------------------------------------------------- several companies
def _other_company(name="bctc_xyz_2023.md", doc_id="d2"):
    # Same layout, different numbers: revenue 3.000.000 / 2.500.000 (million VND).
    md = REPORT.replace("2.400.000", "3.000.000").replace("2.100.000", "2.500.000")
    return _analysis(md, 2023, name, doc_id)


@pytest.fixture()
def two_companies():
    return [_analysis(name="bctc_abc_2023.md"), _other_company()]


def test_company_of_filename():
    from src.analysis import company_of
    assert company_of("BCTC_hop_nhat_VNM_2023.pdf")[0] == "VNM"
    assert company_of("bctc abc 2023.md")[0] == "ABC"
    assert company_of("Bao cao tai chinh Vinamilk 2023.pdf")[0] == "Vinamilk"
    assert company_of("bao_cao_tai_chinh_hop_nhat_2023.pdf") is None


@pytest.mark.parametrize("q, expected", [
    ("Doanh thu thuần năm 2023 của ABC tăng bao nhiêu phần trăm so với năm 2022?", "+14,29%"),
    ("Doanh thu thuần năm 2023 của xyz tăng bao nhiêu phần trăm so với năm 2022?", "+20%"),
])
def test_named_company_is_used(two_companies, q, expected):
    c = try_calculate(q, two_companies)
    assert c is not None and expected in format_calculation(c)
    assert {i.doc_name for i in c.inputs} == {"bctc_abc_2023.md" if "ABC" in q else "bctc_xyz_2023.md"}


def test_unnamed_company_asks_which_one(two_companies):
    from src.analysis import AmbiguousCompany, format_company_question
    with pytest.raises(AmbiguousCompany) as exc:
        try_calculate("Doanh thu thuần năm 2023 tăng bao nhiêu phần trăm so với năm 2022?", two_companies)
    assert exc.value.companies == ["ABC", "XYZ"]
    assert "**ABC**" in format_company_question(exc.value)


def test_unidentifiable_clash_still_falls_back(docs):
    # Two reports disagree but their filenames name no company: leave it to RAG.
    pair = [_analysis(name="bao_cao_2023.md"), _other_company(name="bao_cao_tai_chinh_2023.md")]
    assert try_calculate("Doanh thu thuần năm 2023 tăng bao nhiêu phần trăm so với năm 2022?", pair) is None


def test_same_company_two_years_is_not_ambiguous():
    # The 2023 report's prior-year column and the 2022 report agree: no question needed.
    docs = [_analysis(name="bctc_abc_2023.md"), _analysis(name="bctc_abc_2022.md", doc_id="d2")]
    c = try_calculate("Doanh thu thuần năm 2023 tăng bao nhiêu phần trăm so với năm 2022?", docs)
    assert c is not None and "+14,29%" in format_calculation(c)
