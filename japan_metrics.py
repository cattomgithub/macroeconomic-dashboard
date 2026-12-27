"""Japan: BOJ time series, JILPT labour and production tables, MOF releases."""

import csv
import io
import re
from contextlib import closing
from datetime import date
from unicodedata import normalize
from urllib.parse import urljoin

import openpyxl
from lxml import html
from pypdf import PdfReader

BOJ = "https://www.stat-search.boj.or.jp/ssi/mtshtml/"
SPPI = BOJ + "pr02_m_1_en.html"
TANKAN = BOJ + "co_q_1_en.html"
CAPEX = BOJ + "co_fy_1_en.html"
JIL = "https://www.jil.go.jp/kokunai/statistics/shuyo/"
MOF = "https://www.mof.go.jp/policy/"
BOP = (
    MOF
    + "international_policy/reference/balance_of_payments/bp_trend/bpnet/sbp/s-1/6s-1-4.csv"
)
FLOWS = MOF + "international_policy/reference/itn_transactions_in_securities/week.csv"
BUDGET = MOF + "budget/budger_workflow/budget/index.html"


def register(add, sources):
    sources.update(
        {
            "日本银行 · SPPI": SPPI,
            "日本银行 · 短观": TANKAN,
            "日本银行 · 投资计划": CAPEX,
            "厚生劳动省 · JILPT": JIL + "0301.html",
            "经济产业省 · JILPT": JIL + "0102.html",
            "日本财务省 · 国际收支": BOP,
            "日本财务省 · 证券投资": FLOWS,
            "日本财务省 · 预算草案": BUDGET,
        }
    )
    add(
        "JP_cspi",
        1,
        "企业服务价格指数（CSPI）",
        "日本银行 · SPPI",
        "日银现称 SPPI，全部项目，含国际运输，2020 年均值为 100。",
        unit="点",
    )
    add(
        "JP_cspi_yoy",
        1,
        "企业服务价格同比",
        "日本银行 · SPPI",
        "日银 SPPI 全部项目（含国际运输），采用官方公布的同比增速。",
    )
    add(
        "JP_cash",
        2,
        "名义现金工资同比",
        "厚生劳动省 · JILPT",
        "每月勤劳统计，雇用 5 人及以上的单位，人均现金工资总额含奖金。",
    )
    add(
        "JP_real_wage",
        2,
        "实际工资同比",
        "厚生劳动省 · JILPT",
        "每月勤劳统计，5 人及以上单位，现金工资总额按剔除自有住房估算租金的 CPI 折算。",
    )
    add(
        "JP_industrial",
        0,
        "工业产出环比",
        "经济产业省 · JILPT",
        "矿业和制造业生产指数，季调环比。仅取已公布观测值，排除制造业预测。",
    )
    add(
        "JP_nonmfg",
        0,
        "日银短观 · 大型非制造业",
        "日本银行 · 短观",
        "大型非制造企业认为景气良好的比例减去认为不佳的比例，实际值。",
        "Q",
        "点",
        0,
    )
    add(
        "JP_capex",
        0,
        "日银短观 · 资本开支计划同比",
        "日本银行 · 投资计划",
        "按调查季度列示当年 4 月起财年全规模、全行业固定投资计划同比。含购地，不含软件和研发。",
        "Q",
    )
    for code, name in [("current", "经常账户差额"), ("income", "初次收入差额")]:
        add(
            "JP_" + code,
            7,
            name,
            "日本财务省 · 国际收支",
            "国际收支表 6s-1-4，未经季调，顺差为正，最新几个月可能修订。",
            "M",
            "亿日元",
            0,
        )
    for code, name in [
        ("equity", "日股及基金份额"),
        ("bonds", "中长期日债"),
        ("bills", "短期日债"),
    ]:
        add(
            "JP_foreign_" + code,
            7,
            "外资净买入" + name,
            "日本财务省 · 证券投资",
            "指定报告机构统计的非居民对日证券投资，含非政府发行人。以周六记周末，负值为净卖出。",
            "W",
            "亿日元",
            0,
        )
    for code, name, desc in [
        ("interest", "债务付息预算", "仅利息支出，不含本金偿还。"),
        ("deficit", "预算赤字", "公债金减去用于偿还债务本金的相当额，正值表示赤字。"),
    ]:
        add(
            "JP_" + code,
            7,
            "下一财年" + name,
            "日本财务省 · 预算草案",
            "按政府草案首次公布年份列示次年 4 月起的一般会计预算，含草案修订。" + desc,
            "A",
            "万亿日元",
            2,
        )


def _boj(url, codes):
    from sources import get

    rows = [
        [t.text_content().strip() for t in tr.xpath("./th|./td")]
        for tr in html.fromstring(get(url).content).xpath("//tr")
    ]
    # Lookup by BOJ series ID to exclude forecasts and similarly named subsets.
    header = next((r for r in rows if r and r[0] == "Series code"), [])
    if not set(codes).issubset(header):
        raise ValueError("日银时序代码变更，请核对统计口径")
    indices = [header.index(code) for code in codes]
    for row in rows:
        if row and re.fullmatch(r"\d{4}(?:/\d{2})?", row[0]):
            yield row[0], [row[i] for i in indices]


def service_prices(start):
    codes = ["PR02'PRCS20_5200000000", "PR02'PRCS20_5200000000%"]
    out = {"JP_cspi": [], "JP_cspi_yoy": []}
    for period, values in _boj(SPPI, codes):
        for key, value in zip(out, values):
            if value not in ("ND", ""):
                out[key].append((period.replace("/", "-"), value, None, SPPI))
    return out


def business_conditions(start):
    codes = ["CO'TK99F1000601GCQ01000", "CO'TK99F2000601GCQ01000"]
    out = {"JP_tankan": [], "JP_nonmfg": []}
    for period, values in _boj(TANKAN, codes):
        year, month = period.split("/")
        for key, value in zip(out, values):
            if value not in ("ND", ""):
                out[key].append((f"{year}-Q{int(month) // 3}", value, None, TANKAN))
    return out


def investment(start):
    # The four survey rounds for a given FY, not the next March/June estimate and actual.
    codes = [f"CO'TK99G0000109CFY{n}0000" for n in (5, 4, 3, 2)]
    return {
        "JP_capex": [
            (f"{year}-Q{quarter}", value, None, CAPEX)
            for year, values in _boj(CAPEX, codes)
            for quarter, value in enumerate(values, 1)
            if value not in ("ND", "")
        ]
    }


def _jil(table, fields):
    from sources import get

    url = JIL + "documents/" + table + ".xlsx"
    with closing(
        openpyxl.load_workbook(
            io.BytesIO(get(url).content), data_only=True, read_only=True
        )
    ) as book:
        rows = list(book.worksheets[0].values)
    if table == "0301":
        if (
            rows[1][2] != "現金給与総額"
            or "実質賃金" not in str(rows[1][5])
            or "①" not in str(rows[1][5])
            or rows[3][3] != rows[3][5]
            or rows[3][3] != "前年比"
        ):
            raise ValueError("日本工资表的实际工资或同比列已变更")
    elif (
        rows[2][2] != "生産"
        or not any(row[2] == "季節調整値" for row in rows)
        or not any(str(row[3]).startswith("前月比") for row in rows)
    ):
        raise ValueError("日本工业生产表的季调环比列已变更")
    out = {k: [] for k in fields}
    year = None
    for row in rows:
        month = re.fullmatch(r"(\d{1,2})月", str(row[1]))
        if not month:
            continue
        if row[0]:
            year = int(str(row[0]).removesuffix("年"))
        # METI also prints forecasts below the observed series without an index level.
        if year and isinstance(row[2], (int, float)):
            for k, col in fields.items():
                if isinstance(row[col], (int, float)):
                    out[k].append((f"{year}-{int(month[1]):02d}", row[col], None, url))
    return out


def _csv(url):
    from sources import get

    return list(csv.reader(io.StringIO(get(url).content.decode("cp932"))))


def balance(start):
    rows = _csv(BOP)
    if not (
        any("Current account" in r[4] for r in rows[:35])
        and any("Primary income" in r[10] for r in rows[:35])
        and any("億円" in r[0] for r in rows[:35])
    ):
        raise ValueError("日本国际收支表头或单位变更")
    out = {"JP_current": [], "JP_income": []}
    year = None
    for row in rows:
        month = re.fullmatch(r"(\d{1,2})月(?:\(P\))?", row[1])
        if not month:
            continue
        if row[2]:
            year = int(row[2])
        if year and year >= start.year:
            for k, col in zip(out, (4, 10)):
                out[k].append(
                    (
                        f"{year}-{int(month[1]):02d}",
                        int(row[col].replace(",", "")),
                        None,
                        BOP,
                    )
                )
    return out


def capital_flows(start):
    rows = _csv(FLOWS)
    cols = [14, 17, 21]
    if not (
        "Liabilities" in rows[8][12]
        and "億円" in rows[3][19]
        and all(rows[13][i] == "Net" for i in cols)
        and all(
            rows[11][i - 2].strip().startswith(s)
            for i, s in zip(cols, ("Equity", "Long-term", "Short-term"))
        )
    ):
        raise ValueError("日本外资周报表头或单位变更")
    out = {"JP_foreign_equity": [], "JP_foreign_bonds": [], "JP_foreign_bills": []}
    for r in rows:
        match = re.fullmatch(
            r"(\d{4})．\d+．\d+～\s*(?:(\d{4})．)?(\d+)．(\d+)", r[0].strip()
        )
        if not match:
            continue
        end = date(int(match[2] or match[1]), int(match[3]), int(match[4]))
        if end >= start:
            for k, i in zip(out, cols):
                out[k].append(
                    (end.isoformat(), int(r[i].replace(",", "")), None, FLOWS)
                )
    return out


def _frame(text, fy):
    # MOF's amounts are rounded to 100 million yen. Use the draft column,
    # not the preceding year's initial appropriation or the change column.
    compact = re.sub(r"\s+", "", normalize("NFKC", text))
    if f"令和{fy - 2018}年度予算フレーム" not in compact or "単位:億円" not in compact:
        raise ValueError("日本预算表所属年度或单位不符")

    def draft(label):
        match = re.search(label + r"\d{2,3},\d{3}(\d{2,3},\d{3})", compact)
        if not match:
            raise ValueError("日本预算草案表格结构已变更")
        return int(match[1].replace(",", ""))

    interest = draft("うち利払費")
    bonds = draft(r"公債金\(歳出と税収等との差額\)")
    redemption = draft(r"債務償還費相当分\(交付国債分を除く\)")
    return interest / 10000, (bonds - redemption) / 10000


def budget(start):
    from sources import get

    index = html.fromstring(get(BUDGET).content.decode("utf-8"))
    out = {"JP_interest": [], "JP_deficit": []}
    for href in reversed(index.xpath('//a[contains(., "年度予算")]/@href')):
        page = urljoin(BUDGET, href)
        if not page.startswith(BUDGET.removesuffix("index.html")):
            continue
        m = re.search(r"/fy(\d{4})/(?:index|fy\d{4})\.html$", page)
        if not m or int(m[1]) <= start.year:
            continue
        fy = int(m[1])
        document = html.fromstring(get(page).content.decode("utf-8"))
        headings = document.xpath('//h3[contains(., "政府案閣議決定")]')
        if not headings:
            continue  # a budget request can be published before cabinet approval
        # The FY2024 frame was revised in January, after the December draft.
        approvals = [
            date(int(year) + 2018, int(month), int(day))
            for year, month, day in re.findall(
                r"閣議決定（令和(\d+)年(\d+)月(\d+)日", headings[0].text_content()
            )
        ]
        if not approvals or approvals[0].year != fy - 1:
            raise ValueError("日本预算草案公布年份与下一财年不符")
        draft = urljoin(
            page, document.xpath('//a[contains(., "年度予算政府案")]/@href')[0]
        )
        links = html.fromstring(get(draft).content.decode("utf-8"))
        url = urljoin(
            draft, links.xpath('//a[contains(., "年度予算フレーム")]/@href')[0]
        )
        pdf = PdfReader(io.BytesIO(get(url).content))
        for key, value in zip(out, _frame(pdf.pages[0].extract_text(), fy)):
            out[key].append((str(fy - 1), value, approvals[-1].isoformat(), url))
    return out


def shunto(start):
    from catalog import SOURCES
    from sources import get

    # Annual observations are keyed to January 1. Do not request a retired
    # archive year when the five-year window starts later in that year.
    first = start.year + int(start > date(start.year, 1, 1))
    today = date.today()
    last = today.year if today.month >= 7 else today.year - 1
    out = []
    for year in range(first, last + 1):
        url = SOURCES["日本劳工连合"] + f"{year}/yokyu_kaito/kaito/press_no7.pdf"
        content = get(url).content
        if not content.startswith(b"%PDF-"):
            raise ValueError(f"{year} 年春斗最终汇总未发布或原链接失效")
        page = PdfReader(io.BytesIO(content)).pages[0]
        text = re.sub(r"\s+", "", page.extract_text())
        pub = re.search(r"(\d{4})年(\d+)月(\d+)日", text)
        number = re.search(r"平均賃金方式で回答.{1,75}?円・([\d.]+)[%％]", text)
        if not (pub and number and "最終" in text and int(pub[1]) == year):
            raise ValueError(f"未识别 {year} 年春斗最终汇总表")
        out.append(
            (str(year), number[1], date(*map(int, pub.groups())).isoformat(), url)
        )
    return {"JP_wage": out}


def providers():
    yield ["JP_wage"], shunto
    yield ["JP_cspi", "JP_cspi_yoy"], service_prices
    yield ["JP_tankan", "JP_nonmfg"], business_conditions
    yield ["JP_capex"], investment
    yield (
        ["JP_cash", "JP_real_wage"],
        lambda start: _jil("0301", {"JP_cash": 3, "JP_real_wage": 5}),
    )
    yield ["JP_industrial"], lambda start: _jil("0102", {"JP_industrial": 3})
    yield ["JP_current", "JP_income"], balance
    yield ["JP_foreign_equity", "JP_foreign_bonds", "JP_foreign_bills"], capital_flows
    yield ["JP_interest", "JP_deficit"], budget
