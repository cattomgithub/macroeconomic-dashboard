"""Market observations. Keep official benchmarks distinct from tradable proxies."""

import io
import json
import re
from datetime import date, datetime, timezone
from functools import partial
from urllib.parse import urlsplit

import openpyxl
from lxml import html

WORLD_BANK = "https://www.worldbank.org/en/research/commodity-markets"
STOXX = "https://stoxx.com/index/sx5e/"
TMA = "https://benchmark.tma.org.hk/benchmark/history/usd-cny-spot-rate"
SINA = "https://vip.stock.finance.sina.com.cn/forex/api/jsonp.php/var%20{0}=/NewForexService.getDayKLine?symbol={0}"
FX = {"GL_dxy": "DINIW", "GL_cnh_close": "USDCNH", "GL_gold_spot": "fx_sxauusd"}


def register(add, sources):
    sources.update(
        {
            "世界银行 · Pink Sheet": WORLD_BANK,
            "香港财资市场公会": TMA,
            "波罗的海交易所 · 东方财富": "https://data.eastmoney.com/cjsj/hyzs_list_EMI00107664.html",
            "STOXX": STOXX,
            "中证指数": "https://www.csindex.com.cn/#/indices/family/detail?indexCode=000300",
            "新浪财经 · DINIW": "https://finance.sina.com.cn/money/forex/hq/DINIW.shtml",
            "新浪财经 · USDCNH": "https://finance.sina.com.cn/money/forex/hq/USDCNH.shtml",
            "新浪财经 · XAU/USD": SINA.format(FX["GL_gold_spot"]),
            "ICE · MOVE": "https://markets.ft.com/data/indices/tearsheet/summary?s=MOVE:PSE",
            "ICE Endex": "https://www.ice.com/products/27996665/Dutch-TTF-Gas-Futures/data",
        }
    )
    add(
        "GL_dxy",
        8,
        "美元指数 DXY（参考）",
        "新浪财经 · DINIW",
        "六种货币篮子的美元指数参考行情，取新浪 DINIW 日线收盘栏。报价时点可能与 ICE 官方收盘不同，最新日线可能未收盘。",
        "D",
        "点",
        4,
    )
    add(
        "GL_usdjpy",
        8,
        "美元兑日元 USD/JPY",
        "FRED · Fed DEXJPUS",
        "1 美元折合日元。美联储 H.10 纽约午间汇率，按周更新交易日数据。",
        "D",
        "日元",
        2,
    )
    add(
        "GL_eurusd",
        8,
        "欧元兑美元 EUR/USD",
        "FRED · Fed DEXUSEU",
        "1 欧元折合美元。美联储 H.10 纽约午间汇率，按周更新交易日数据。",
        "D",
        "美元",
        4,
    )
    add(
        "GL_usdcnh",
        8,
        "USD/CNH · 香港定盘",
        "香港财资市场公会",
        "1 美元折合离岸人民币，香港 USD/CNY(HK) 即期定盘价。公开页仅列最近 5 个交易日，刷新时逐步积累。",
        "D",
        "元",
        4,
    )
    add(
        "GL_cnh_close",
        8,
        "美元兑离岸人民币 USD/CNH",
        "新浪财经 · USDCNH",
        "1 美元折合离岸人民币，取新浪日线收盘栏。报价时点与香港定盘不同，最新日线可能未收盘。",
        "D",
        "元",
        5,
    )
    add(
        "GL_gold_spot",
        8,
        "现货黄金 XAU/USD（参考）",
        "新浪财经 · XAU/USD",
        "每金衡盎司美元参考价，取新浪日线收盘栏，最新日线可能未收盘。铜金比另用世界银行月均价。",
        "D",
        "美元/盎司",
        2,
    )
    for code, name, symbol, location in [
        ("GL_brent", "布伦特原油现货", "DCOILBRENTEU", "欧洲"),
        ("GL_wti", "WTI 原油现货", "DCOILWTICO", "美国库欣"),
    ]:
        add(
            code,
            8,
            name,
            f"FRED · EIA {symbol}",
            location + "现货价，按交易日记录，发布有时滞。",
            "D",
            "美元/桶",
            2,
        )
    add(
        "GL_copper",
        8,
        "LME 铜价（月均）",
        "世界银行 · Pink Sheet",
        "伦敦金属交易所 A 级铜结算价月均值，每公吨美元价。",
        "M",
        "美元/吨",
        2,
    )
    add(
        "GL_gold",
        8,
        "现货黄金（月均）",
        "世界银行 · Pink Sheet",
        "每金衡盎司美元价，2025 年 6 月起为现货日价月均值，此前为伦敦下午定盘价月均值。",
        "M",
        "美元/盎司",
        2,
    )
    add(
        "GL_bdi",
        8,
        "波罗的海干散货指数 BDI",
        "波罗的海交易所 · 东方财富",
        "干散货海运费综合指数，按交易日记录。东方财富转发，可能延迟。",
        "D",
        "点",
        0,
    )
    add(
        "GL_vix",
        8,
        "美股波动率指数 VIX",
        "FRED · Cboe VIXCLS",
        "标普 500 指数期权隐含的未来 30 天年化波动率，收盘点位。",
        "D",
        "点",
        2,
    )
    add(
        "GL_move",
        8,
        "美债波动率指数 MOVE",
        "ICE · MOVE",
        "ICE BofA MOVE，衡量美国国债期权隐含波动率。按授权数据导入收盘点位。",
        "D",
        "点",
        2,
        "manual",
    )
    add(
        "GL_sp500",
        8,
        "标普 500 · S&P 500",
        "FRED · S&P DJI SP500",
        "美国标普 500 价格指数，收盘点位，不含股息再投资。",
        "D",
        "点",
        2,
    )
    add(
        "GL_nikkei",
        8,
        "日经 225 · Nikkei 225",
        "FRED · Nikkei NIKKEI225",
        "日经平均股价指数，东京市场收盘点位。",
        "D",
        "点",
        2,
    )
    add(
        "GL_sx5e",
        8,
        "欧元区 EURO STOXX 50",
        "STOXX",
        "欧元计价价格指数 SX5E，交易日收盘点位。",
        "D",
        "点",
        2,
    )
    add(
        "GL_csi300",
        8,
        "沪深 300 · CSI 300",
        "中证指数",
        "中证沪深 300 价格指数（000300），交易日收盘点位。",
        "D",
        "点",
        2,
    )
    add(
        "EA_ttf",
        8,
        "荷兰 TTF 天然气期货",
        "ICE Endex",
        "按授权数据导入 ICE Endex TFM 最近到期月合约的日结算价，每兆瓦时欧元价。换月可能造成跳变。",
        "D",
        "欧元/MWh",
        3,
        "manual",
    )


def metals(start):
    from sources import get

    # Old publication links stay live but their workbooks stop updating.
    links = html.fromstring(get(WORLD_BANK).content).xpath(
        '//a[contains(@href, "/CMO-Historical-Data-Monthly.xlsx")]/@href'
    )
    url = next(
        (
            u
            for u in links
            if u.startswith("https://")
            and urlsplit(u).hostname == "thedocs.worldbank.org"
        ),
        None,
    )
    if not url:
        raise ValueError("世界银行月度商品价格下载地址已变更")
    book = openpyxl.load_workbook(
        io.BytesIO(get(url).content), read_only=True, data_only=True
    )
    try:
        rows = iter(book["Monthly Prices"].values)
        header = next(r for r in rows if "Copper" in r and "Gold" in r)
        units = next(rows)
        copper, gold = header.index("Copper"), header.index("Gold")
        if (units[copper], units[gold]) != ("($/mt)", "($/troy oz)"):
            raise ValueError("世界银行铜金单位已变更")
        out = {"GL_copper": [], "GL_gold": []}
        for row in rows:
            if not re.fullmatch(r"\d{4}M\d{2}", str(row[0])):
                continue
            period = row[0].replace("M", "-")
            if period < start.isoformat()[:7]:
                continue
            for code, i in (("GL_copper", copper), ("GL_gold", gold)):
                if row[i] is not None:
                    if not isinstance(row[i], (int, float)) or row[i] <= 0:
                        raise ValueError("金属价格无效")
                    out[code].append((period, row[i], None, url))
        return out
    finally:
        book.close()


def cnh(start):
    from sources import get

    doc = html.fromstring(get(TMA).content)
    if "USD/CNY(HK) Spot Rate" not in doc.findtext(".//title", ""):
        raise ValueError("离岸人民币定盘价页面已变更")
    dates = doc.xpath('//table/thead/tr[th[1]="Date"]/th[position()>1]/text()')
    rates = doc.xpath('//table/tbody/tr[td[1]="Rate"]/td[position()>1]/text()')
    rows = [
        (datetime.strptime(d, "%d/%m/%Y").date().isoformat(), v, None, TMA)
        for d, v in zip(dates, rates, strict=True)
    ]
    return {"GL_usdcnh": sorted(rows)}


def forex(code, start):
    from sources import get

    symbol = FX[code]
    url = SINA.format(symbol)
    # Decode just the JSON string, never execute the JSONP wrapper.
    match = re.search(r"var " + symbol + r'=\(("[^"]*")\);', get(url).text)
    if not match:
        raise ValueError("外汇日线格式已变更")
    rows = []
    for item in json.loads(match[1]).split("|"):
        day, _, low, high, close, *_ = item.split(",")
        if day < start.isoformat():
            continue
        if not 0 < float(low) <= float(close) <= float(high):
            raise ValueError("参考价超出日内高低范围")
        rows.append((day, float(close), None, url))
    return {code: rows}


def stoxx(start):
    from sources import get

    page = get(STOXX).text
    history = re.search(r"window\.chart_data\s*=\s*(\[.*?\]);", page)
    if not history or "EU0009658145" not in page:
        raise ValueError("EURO STOXX 50 标识或图表已变更")
    rows = []
    for stamp, value in json.loads(history[1]):
        day = datetime.fromtimestamp(stamp / 1000, timezone.utc).date()
        if day >= start and value is not None:
            rows.append((day.isoformat(), value, None, STOXX))
    return {"GL_sx5e": rows}


def csi300(start):
    from sources import get

    url = (
        "https://www.csindex.com.cn/csindex-home/perf/index-perf?indexCode=000300"
        f"&startDate={start:%Y%m%d}&endDate={date.today():%Y%m%d}"
    )
    reply = get(url).json()
    if not reply["success"] or any(r["indexCode"] != "000300" for r in reply["data"]):
        raise ValueError("中证指数代码或接口已变更")
    return {
        "GL_csi300": [
            (
                datetime.strptime(r["tradeDate"], "%Y%m%d").date().isoformat(),
                r["close"],
                None,
                url,
            )
            for r in reply["data"]
            if r["close"] is not None
        ]
    }


def bdi(start):
    from sources import get

    output = []
    for page in range(1, 6):
        url = (
            "https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_INDUSTRY_INDEX"
            "&columns=INDICATOR_ID,REPORT_DATE,INDICATOR_VALUE&sortColumns=REPORT_DATE"
            f"&sortTypes=-1&pageSize=500&pageNumber={page}&filter=(INDICATOR_ID=%22EMI00107664%22)"
        )
        rows = get(url).json()["result"]["data"]
        for row in rows:
            if row["INDICATOR_ID"] != "EMI00107664":
                raise ValueError("东方财富 BDI 指标代码已变更")
            period = row["REPORT_DATE"][:10]
            if period >= start.isoformat() and row["INDICATOR_VALUE"] is not None:
                output.append((period, row["INDICATOR_VALUE"], None, url))
        if len(rows) < 500 or rows[-1]["REPORT_DATE"][:10] <= start.isoformat():
            break
    return {"GL_bdi": sorted(output)}


def providers():
    for code in FX:
        yield [code], partial(forex, code)
    yield ["GL_copper", "GL_gold"], metals
    yield ["GL_usdcnh"], cnh
    yield ["GL_sx5e"], stoxx
    yield ["GL_csi300"], csi300
    yield ["GL_bdi"], bdi
