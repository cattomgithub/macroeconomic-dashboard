"""Indicator definitions shared by collectors, import validation and the client."""

import china_metrics
import japan_metrics
import markets

REGIONS = ["US", "EA", "JP", "CN", "GB", "GL"]
GROUPS = [
    "经济增长",
    "物价通胀",
    "劳动力市场",
    "货币政策",
    "长端基准",
    "消费与地产",
    "信用与流动性",
    "国际收支与财政",
    "市场与风险",
]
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
    "中国货币网": "https://www.chinamoney.com.cn/chinese/mkdatapm/",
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

SOURCES.update(
    {
        "密歇根大学": "https://www.sca.isr.umich.edu/tables.html",
        "美国普查局 · FRED": "https://fred.stlouisfed.org/series/RSXFS",
        "ifo 经济研究所": "https://www.ifo.de/en/survey/ifo-business-climate-index-germany",
        "ZEW": "https://ftp.zew.de/pub/zew-docs/div/konjunktur.xlsx",
        "sentix": "https://www.sentix.de/en/economic-index",
        "BIS · 英格兰银行": "https://data.bis.org/topics/CBPOL",
        "英国国家统计局": "https://www.ons.gov.uk/",
    }
)
add(
    "US_retail",
    5,
    "零售销售环比",
    "FRED · Census RSAFS",
    "零售和餐饮服务销售额，季调名义值，与上月比较。",
)
add(
    "US_control",
    5,
    "零售销售环比 · 控制组",
    "美国普查局 · FRED",
    "季调零售额（RSXFS，已扣除餐饮）减汽车及零件（RSMVPD）、加油站（RSGASS）和建材园艺（RSBMGESD），再算环比。",
)
add(
    "US_sentiment",
    5,
    "密歇根大学消费者信心",
    "密歇根大学",
    "消费者调查总指数，1966 年一季度为 100。",
    unit="点",
)
for years in (1, 5):
    add(
        f"US_inflation{years}y",
        1,
        f"密歇根大学 {years}Y 通胀预期",
        "密歇根大学",
        f"消费者调查，未来 {years} 年预期年通胀率中位数。",
    )
add(
    "US_mortgage",
    5,
    "30 年期固定房贷利率",
    "FRED · Freddie Mac MORTGAGE30US",
    "美国 30 年期固定利率抵押贷款周均利率。",
    "W",
    digits=2,
)
add(
    "US_starts",
    5,
    "新屋开工",
    "FRED · Census HOUST",
    "私人住宅新开工套数，季调折年。",
    unit="万套",
)
add(
    "US_claims",
    2,
    "初请失业金人数",
    "FRED · DOL ICSA",
    "季调初请失业保险人数，按周末日期记录。",
    "W",
    "万人",
    2,
)
add(
    "US_openings",
    2,
    "JOLTS 职位空缺",
    "FRED · BLS JTSJOL",
    "全行业季调职位空缺数，月末最后一个工作日。",
    unit="万个",
)
add(
    "US_quits",
    2,
    "JOLTS 离职率",
    "FRED · BLS JTSQUR",
    "全行业主动离职人数占就业人数比率，季调。",
)
add(
    "US_sahm",
    2,
    "萨姆规则 · 实时值",
    "FRED · Sahm SAHMREALTIME",
    "Sahm Rule，失业率三个月均值与过去十二个月三个月均值最低值之差。0.50 个百分点为预警阈值。",
    unit="百分点",
    digits=2,
)
add(
    "US_3m",
    4,
    "3 个月期美债收益率",
    "FRED · Treasury DGS3MO",
    "固定期限 3 个月美债市场收益率。",
    "D",
    digits=2,
)
add(
    "US_hy",
    6,
    "高收益债信用利差 · HY OAS",
    "FRED · ICE BAMLH0A0HYM2",
    "ICE BofA 美国高收益债指数期权调整利差，原值为百分点。",
    "D",
    "bp",
    0,
)
for code, name, source, freq in [
    ("US_fed", "美联储资产负债表总资产", "FRED · Fed WALCL", "W"),
    ("US_tga", "财政部一般账户 · TGA", "FRED · Fed WDTGAL", "W"),
    ("US_rrp", "隔夜逆回购 · ON RRP", "FRED · NY Fed RRPONTSYD", "D"),
]:
    add(
        code,
        6,
        name,
        source,
        "美联储 H.4.1 周三余额。" if freq == "W" else "纽约联储隔夜逆回购每日成交额。",
        freq,
        "十亿美元",
        3,
    )

for country, name in [
    ("de", "德国"),
    ("fr", "法国"),
    ("it", "意大利"),
    ("es", "西班牙"),
]:
    add(
        f"EA_{country}_hicp",
        1,
        name + " HICP 同比",
        "ECB",
        name + "调和消费者物价指数同比，未季调。",
    )
    if country in ("fr", "es"):
        add(
            "EA_" + country,
            4,
            name + " 10 年期国债收益率",
            "ECB",
            "ECB 长期利率收敛指标，约 10 年，月均值。",
            "M",
            digits=3,
        )
add(
    "EA_de_mfg",
    0,
    "德国制造业产出同比",
    "Eurostat",
    "制造业生产量指数（NACE C），经日历调整。",
)
add(
    "EA_de_exports",
    7,
    "德国实际出口同比",
    "Eurostat",
    "货物和服务出口，链式量，经季节和日历调整。",
    "Q",
)
add(
    "EA_fr_balance",
    7,
    "法国政府财政收支占 GDP 比例",
    "Eurostat",
    "一般政府净借出（盈余为正）或净借入（赤字为负）占 GDP 比例。",
    "A",
)
add(
    "EA_ifo",
    0,
    "德国 Ifo 商业景气指数",
    "ifo 经济研究所",
    "德国整体商业景气，季调，2015 年为 100。",
    unit="点",
)
add(
    "EA_zew",
    0,
    "德国 ZEW 经济景气指数",
    "ZEW",
    "德国经济预期，乐观和悲观受访者占比之差。",
    unit="点",
)
add(
    "EA_sentix",
    0,
    "Sentix 投资者信心",
    "sentix",
    "欧元区经济总指数，综合现况和预期。公开页仅提供当月数值，按月刷新积累历史。",
    unit="点",
)
add(
    "GB_rate",
    3,
    "英国央行基准利率",
    "BIS · 英格兰银行",
    "BoE Bank Rate，按 BIS 日度序列记录。",
    "D",
    digits=2,
)
add(
    "GB_core",
    1,
    "英国核心 CPI 同比",
    "英国国家统计局",
    "不含能源、食品、酒精和烟草，ONS DKO8。",
)
add(
    "GB_services",
    1,
    "英国服务通胀同比",
    "英国国家统计局",
    "CPI 服务项目同比，ONS D7NN。",
)
add(
    "GB_unemp",
    2,
    "英国 ILO 失业率",
    "英国国家统计局",
    "16 岁及以上，季调，三个月滚动值按中间月份标记，ONS MGSX。",
)

china_metrics.register(add, SOURCES)
japan_metrics.register(add, SOURCES)
markets.register(add, SOURCES)

SPREADS = {
    "US_spread": ("US_10y", "US_2y", "美债 10Y − 2Y 利差"),
    "US_spread3m": ("US_10y", "US_3m", "美债 10Y − 3M 利差"),
    "EA_spread": ("EA_it", "EA_10y", "意德 10Y 利差 · BTP–Bund"),
    "EA_fr_spread": ("EA_fr", "EA_10y", "法德 10Y 利差"),
    "GL_cn_us": ("CN_10y", "US_10y", "中美 10Y 国债利差"),
    "GL_us_jp": ("US_10y", "JP_10y", "美日 10Y 国债利差"),
}
DERIVED = {}
for k, (a, b, name) in SPREADS.items():
    add(
        k,
        4,
        name,
        "本地计算",
        METRICS[a]["name"] + " − " + METRICS[b]["name"] + "，仅取共同观测期。",
        METRICS[a]["freq"],
        "bp",
        max(METRICS[a]["digits"], METRICS[b]["digits"]) - 2,
        "derived",
    )
    DERIVED[k] = ((a, b), lambda x, y: (x - y) * 100)

add(
    "US_liquidity",
    6,
    "美元净流动性",
    "本地计算",
    "Net Liquidity = 美联储总资产 − 财政部一般账户（TGA）− 隔夜逆回购（ON RRP）。统一为十亿美元，仅取三者均有记录的周三。",
    "W",
    "十亿美元",
    3,
    "derived",
)
DERIVED["US_liquidity"] = (
    ("US_fed", "US_tga", "US_rrp"),
    lambda fed, tga, rrp: fed - tga - rrp,
)
add(
    "CN_m1_m2",
    6,
    "M1 − M2 剪刀差",
    "本地计算",
    "同月 M1 同比增速减 M2 同比增速。2025 年 1 月起 M1 启用新口径，跨期比较需谨慎。",
    "M",
    "百分点",
    1,
    "derived",
)
DERIVED["CN_m1_m2"] = (("CN_m1", "CN_m2"), lambda m1, m2: m1 - m2)
add(
    "GL_copper_gold",
    8,
    "铜金比",
    "本地计算",
    "Copper/Gold Ratio，同月铜价（美元/吨）除以黄金价格（美元/金衡盎司）。",
    "M",
    "盎司/吨",
    3,
    "derived",
)
DERIVED["GL_copper_gold"] = (
    ("GL_copper", "GL_gold"),
    lambda copper, gold: copper / gold if gold > 0 else None,
)
