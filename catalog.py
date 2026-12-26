"""Indicator definitions shared by collectors, import validation and the client."""

REGIONS = ["US", "EA", "JP", "CN"]
GROUPS = ["经济增长", "物价通胀", "劳动力市场", "货币政策", "长端基准"]
METRICS = {}
SOURCES = {
    "ISM": "https://www.ismworld.org/supply-management-news-and-reports/reports/ism-pmi-reports/",
    "S&P Global": "https://www.spglobal.com/marketintelligence/en/mi/products/pmi.html",
    "旧金山联储": "https://www.frbsf.org/research-and-insights/data-and-indicators/pce-inflation-contributions-from-goods-and-services/",
    "Eurostat": "https://ec.europa.eu/eurostat/databrowser/",
    "ECB": "https://data.ecb.europa.eu/",
    "日本内阁府": "https://www.esri.cao.go.jp/en/sna/sokuhou/sokuhou_top.html",
    "日本银行": "https://www.boj.or.jp/en/statistics/tk/index.htm",
    "日本统计局": "https://www.stat.go.jp/data/cpi/1.html",
    "日本厚生劳动省": "https://www.jil.go.jp/kokunai/statistics/shuyo/0208.html",
    "日本劳工连合": "https://www.jtuc-rengo.or.jp/activity/roudou/shuntou/",
    "日本财务省": "https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/index.htm",
    "BIS · 日本银行": "https://data.bis.org/topics/CBPOL",
    "国家统计局": "https://www.stats.gov.cn/sj/zxfb/",
    "国家统计局 · 东方财富": "https://data.eastmoney.com/cjsj/",
    "全国银行间同业拆借中心 · 东方财富": "https://www.chinamoney.com.cn/chinese/bklpr/",
    "中国货币网": "https://www.chinamoney.com.cn/",
    "中债 · 东方财富": "https://yield.chinabond.com.cn/cbweb-czb-web/czb/moreInfo?locale=zh_CN",
}


def add(code, group, name, source, desc="", freq="M", unit="%", digits=1, mode="auto"):
    region = code.split("_")[0]
    link = SOURCES.get(source)
    if source.startswith("FRED"):
        link = "https://fred.stlouisfed.org/series/" + source.split()[-1]
    METRICS[code] = dict(
        id=code,
        region=region,
        group=group,
        name=name,
        source=source,
        desc=desc or name,
        freq=freq,
        unit=unit,
        digits=digits,
        mode=mode,
        url=link,
    )


for r, label, src, yoy in [
    ("US", "实际 GDP 环比折年率", "FRED · BEA A191RL1Q225SBEA", "FRED · BEA GDPC1"),
    ("EA", "实际 GDP 环比", "Eurostat", "Eurostat"),
    ("JP", "实际 GDP 环比折年率", "日本内阁府", "日本内阁府"),
    ("CN", "实际 GDP 同比", "国家统计局", "国家统计局"),
]:
    add(
        r + "_gdp",
        0,
        label,
        src,
        "单季实际国内生产总值，"
        + ("按不变价格与上年同期比较。" if r == "CN" else "经季节调整。" + label),
        "Q",
    )
    if r != "CN":
        add(
            r + "_yoy",
            0,
            "实际 GDP 同比",
            yoy,
            "与上年同季度相比。美欧采用季调序列，日本采用原始序列。",
            "Q",
        )

for k, n in [
    ("US_ism", "ISM 制造业"),
    ("US_srv", "ISM 服务业"),
    ("EA_comp", "HCOB 综合"),
    ("EA_mfg", "HCOB 制造业"),
    ("CN_mfg", "官方制造业"),
    ("CN_srv", "官方服务业"),
    ("CN_cxm", "财新制造业"),
    ("CN_cxs", "财新服务业"),
    ("CN_rdm", "RatingDog 制造业"),
    ("CN_rds", "RatingDog 服务业"),
]:
    official = "官方" in n
    add(
        k,
        0,
        n + " PMI",
        "国家统计局" if official else "ISM" if k.startswith("US") else "S&P Global",
        ("服务业商务活动指数，不含建筑业。" if k == "CN_srv" else n + "采购经理指数。")
        + "50 为扩张和收缩分界。"
        + ("财新与后续冠名分列。" if k.startswith("CN") and not official else ""),
        unit="点",
        mode="auto" if official else "ended" if "财新" in n else "manual",
    )
add(
    "JP_tankan",
    0,
    "日银短观 · 大型制造业",
    "日本银行",
    "大型制造企业认为景气良好的比例减去认为不佳的比例，实际值。",
    "Q",
    "点",
    0,
)
add(
    "US_pce",
    1,
    "核心 PCE 同比",
    "FRED · BEA PCEPILFE",
    "剔除食品及能源的个人消费支出价格指数，季调后计算同比。",
)
add("US_cpi", 1, "CPI 同比", "FRED · BLS CPIAUCNS", "城市消费者物价指数，未经季调。")
add("US_core", 1, "核心 CPI 同比", "FRED · BLS CPILFENS", "剔除食品和能源，未经季调。")
add(
    "US_super",
    1,
    "超级核心服务同比",
    "旧金山联储",
    "非住房核心 PCE 服务通胀，按图 4 五项同比贡献求和，受四舍五入影响。",
    digits=2,
)
add("EA_cpi", 1, "HICP 同比", "ECB", "欧元区调和消费者物价指数，按当期成员构成。")
add("EA_core", 1, "核心 HICP 同比", "ECB", "剔除能源、食品、酒精和烟草。")
add("JP_core", 1, "全国核心 CPI 同比", "日本统计局", "全国消费价格指数，剔除生鲜食品。")
add(
    "JP_tokyo",
    1,
    "东京核心 CPI 同比",
    "日本统计局",
    "东京都区部，剔除生鲜食品，最新期可能为初值。",
)
add("JP_cpi", 1, "全国 CPI 同比", "日本统计局", "全国消费价格指数，包含全部项目。")
add("CN_cpi", 1, "CPI 同比", "国家统计局 · 东方财富", "全国居民消费价格指数同比。")
add("CN_ppi", 1, "PPI 同比", "国家统计局 · 东方财富", "工业生产者出厂价格指数同比。")
add("CN_core", 1, "核心 CPI 同比", "国家统计局", "剔除食品和能源的居民消费价格同比。")
add(
    "US_jobs",
    2,
    "新增非农就业",
    "FRED · BLS PAYEMS",
    "季调非农就业人数与上月之差。",
    unit="万人",
)
add("US_unemp", 2, "失业率", "FRED · BLS UNRATE", "季调 U-3 失业率。")
add(
    "US_wage",
    2,
    "平均时薪同比",
    "FRED · BLS CES0500000003",
    "私营非农全体雇员平均时薪同比，季调。",
)
add("EA_unemp", 2, "季调失业率", "Eurostat", "15–74 岁失业人口占劳动力的比重，经季调。")
add(
    "EA_wage",
    2,
    "谈判工资同比",
    "ECB",
    "欧元区协商工资总额增速，包含一次性支付。",
    "Q",
    digits=2,
)
add("JP_unemp", 2, "完全失业率", "FRED · OECD LRHUTTTTJPM156S", "经季节调整的失业率。")
add(
    "JP_jobs",
    2,
    "有效求人倍率",
    "日本厚生劳动省",
    "有效招聘人数与求职人数之比，季调。",
    unit="倍",
    digits=2,
)
add(
    "JP_wage",
    2,
    "春斗加薪率",
    "日本劳工连合",
    "年度最终汇总，含定期加薪的平均工资涨幅。",
    "A",
    digits=2,
)
add("CN_unemp", 2, "城镇调查失业率", "国家统计局", "全国城镇调查失业率，当月值。")
add(
    "CN_youth",
    2,
    "16–24 岁青年失业率",
    "国家统计局",
    "不包含在校生的 16–24 岁劳动力城镇调查失业率。",
    mode="manual",
)
for k, n, s in [
    ("US_low", "联邦基金目标下限", "FRED · Fed DFEDTARL"),
    ("US_rate", "联邦基金目标上限", "FRED · Fed DFEDTARU"),
    ("EA_rate", "存款便利利率", "ECB"),
    ("JP_rate", "隔夜拆借目标利率", "BIS · 日本银行"),
    ("CN_rate", "1 年期 LPR", "全国银行间同业拆借中心 · 东方财富"),
    ("CN_lpr5", "5 年期以上 LPR", "全国银行间同业拆借中心 · 东方财富"),
    ("CN_dr1", "DR001", "中国货币网"),
    ("CN_dr7", "DR007", "中国货币网"),
]:
    add(
        k,
        3,
        n,
        s,
        (
            "贷款市场报价利率，并非央行直接设定的政策利率。"
            if "LPR" in n
            else "存款类机构利率债质押回购成交加权利率。"
            if "DR" in n
            else "日本央行无担保隔夜拆借目标，负利率时期为政策余额利率。"
            if k == "JP_rate"
            else "欧洲央行存款便利利率（DFR），按生效日记录。"
            if k == "EA_rate"
            else "美联储联邦基金目标区间。"
        ),
        "M" if "LPR" in n else "D",
        digits=4 if "DR" in n else 2,
        mode="manual" if "DR" in n else "auto",
    )
for k, n, s in [
    ("US_2y", "2 年期美债", "FRED · Treasury DGS2"),
    ("US_10y", "10 年期美债", "FRED · Treasury DGS10"),
    ("EA_10y", "德国 10 年期国债", "ECB"),
    ("EA_it", "意大利 10 年期国债", "ECB"),
    ("JP_10y", "10 年期日债", "日本财务省"),
    ("JP_30y", "30 年期日债", "日本财务省"),
    ("CN_10y", "10 年期国债", "中债 · 东方财富"),
    ("CN_30y", "30 年期国债", "中债 · 东方财富"),
]:
    add(
        k,
        4,
        n + "收益率",
        s,
        n
        + "基准收益率。"
        + (
            "ECB 长期利率收敛指标，约 10 年，月均值。" if s == "ECB" else "交易日数据。"
        ),
        "M" if s == "ECB" else "D",
        digits={"US": 2, "JP": 3, "EA": 3, "CN": 4}[k[:2]],
    )
SPREADS = {"US_spread": ("US_10y", "US_2y"), "EA_spread": ("EA_it", "EA_10y")}
for k, (a, b) in SPREADS.items():
    add(
        k,
        4,
        "美债 10Y − 2Y 利差" if k == "US_spread" else "意德 10Y 利差",
        "本地计算",
        METRICS[a]["name"] + " − " + METRICS[b]["name"] + "，仅取共同观测期。",
        METRICS[a]["freq"],
        "bp",
        1 if k == "EA_spread" else 0,
        "derived",
    )
