import unittest
from datetime import date
from unittest.mock import patch

import httpx
from lxml import html

import china_metrics as cn


class ChinaIndicators(unittest.TestCase):
    def test_investment_is_cumulative_and_excludes_old_infrastructure_definition(self):
        article = """
        <title>2026年1—11月份全国固定资产投资基本情况 - 国家统计局</title>
        <p>全国固定资产投资（不含农户）395107亿元，同比下降8.9%。
        制造业投资下降3.7%。基础设施投资（口径详见附注1）同比下降6.0%。
        从环比看，11月份固定资产投资（不含农户）下降0.57%。</p>"""
        url = "/202612/t20261215_123.html"
        data = dict(cn.parse_nbs(url, article))
        self.assertEqual(data["CN_fai"], ("2026-11", -8.9, "2026-12-15", url))
        self.assertEqual(data["CN_fai_mfg"][1], -3.7)
        self.assertEqual(data["CN_fai_infra"][1], -6)
        old = dict(cn.parse_nbs(url, article.replace("2026年", "2025年")))
        self.assertNotIn("CN_fai_infra", old)

    def test_government_bonds_flow_sign_and_missing_month(self):
        table = [
            ("单位：亿元人民币", None),
            ("月份", "社会融资规模增量", "人民币贷款", "企业债券", "政府债券"),
            (2025.01, 100, 10, 200, -2),
            (2025.02, 0, 0, None, None),
        ]
        rows = list(cn.parse_afre(table, 2025, "url"))
        self.assertIn(("CN_tsf_gov", ("2025-01", -2, None, "url")), rows)
        self.assertIn(("CN_tsf", ("2025-02", 0, None, "url")), rows)
        self.assertEqual(len(rows), 5)
        table[-1] = (2025.03, 5, 1, 2, 3)
        with self.assertRaises(ValueError):
            list(cn.parse_afre(table, 2025, "url"))

    def test_stock_uses_growth_not_level_for_january_and_october(self):
        labels = [None]
        units = ["项目"]
        data = ["社会融资规模存量"]
        for m in range(1, 13):
            labels.extend((float(f"2025.{m}"), None))
            units.extend(("存量", "增速（%）"))
            data.extend((400 + m, m if m < 12 else None))
        rows = list(cn.parse_afre([labels, units, data], 2025, "url"))
        self.assertEqual(rows[0][1][:2], ("2025-01", 1))
        self.assertEqual(rows[9][1][:2], ("2025-10", 10))
        self.assertEqual(len(rows), 11)

    def test_cumulative_loan_units_year_reset_and_no_gap_bridging(self):
        tree = html.fromstring("""
        <title>2026年11月金融统计数据报告</title><span id="shijian">2026-12-14 17:00</span>
        <p>前十一个月人民币贷款增加11.64万亿元。住户贷款减少1.8万亿元，其中，短期贷款减少1.64万亿元，
        中长期贷款减少1658亿元；企（事）业单位贷款增加12.8万亿元，中长期贷款增加7.15万亿元。</p>""")
        data = dict(cn.parse_loans(tree, "url"))
        self.assertEqual(data["CN_household_loan"][1], -1658)
        self.assertEqual(data["CN_corporate_loan"][1], 71500)
        changes = cn.loan_changes(
            {
                "CN_household_loan": {
                    "2026-01": (300, None, "a"),
                    "2026-10": (-501, None, "b"),
                    "2026-11": data["CN_household_loan"][1:],
                }
            }
        )
        self.assertEqual(
            [r[:2] for r in changes["CN_household_loan"]],
            [("2026-01", 300), ("2026-11", -1157)],
        )

    @patch("sources.get")
    def test_house_prices_require_70_unique_cities_per_month(self, get):
        data = [
            {
                "CITY": str(i),
                "REPORT_DATE": "2026-07-01",
                "FIRST_COMHOUSE_SEQUENTIAL": 99 + (i % 2),
                "SECOND_HOUSE_SEQUENTIAL": 100 if i else None,
            }
            for i in range(70)
        ]
        get.return_value = httpx.Response(
            200, json={"result": {"data": data, "pages": 1}}
        )
        prices = cn.homes(date(2026, 7, 1))
        self.assertEqual(prices["CN_home_new"][0][:2], ("2026-07", -0.5))
        self.assertEqual(prices["CN_home_used"], [])
        data[-1]["CITY"] = "0"
        get.return_value = httpx.Response(
            200, json={"result": {"data": data, "pages": 1}}
        )
        with self.assertRaises(ValueError):
            cn.homes(date(2026, 7, 1))

    @patch("sources.get")
    def test_customs_usd_unit_negative_balance_and_nulls(self, get):
        rows = [
            {
                "REPORT_DATE": "2026-04-01",
                "EXIT_BASE": 1_000_000,
                "IMPORT_BASE": 1_500_000,
                "EXIT_BASE_SAME": 0,
                "IMPORT_BASE_SAME": None,
            },
            {
                "REPORT_DATE": "2026-03-01",
                "EXIT_BASE": None,
                "IMPORT_BASE": 1,
                "EXIT_BASE_SAME": None,
                "IMPORT_BASE_SAME": 3,
            },
        ]
        get.return_value = httpx.Response(200, json={"result": {"data": rows}})
        data = cn.trade(date(2026, 1, 1))
        self.assertEqual([r[:2] for r in data["CN_trade"]], [("2026-04", -5)])
        self.assertEqual(data["CN_exports"][0][1], 0)
        self.assertEqual(data["CN_imports"][0][1], 3)

    @patch("sources.get")
    def test_dr_uses_weighted_quote_and_preserves_history(self, get):
        quote = {
            "data": {"showDateCN": "2026-12-25 17:00"},
            "records": [
                {
                    "productCode": "DR001",
                    "date": "26-12-25",
                    "weightedRate": "1.2335",
                    "latestRate": "1.2269",
                }
            ],
        }
        get.side_effect = [
            httpx.Response(200, text="2026-12-25,,,,,,,1.2935,1.2945\n"),
            httpx.Response(200, json=quote),
        ]
        data = cn.dr_rates(date(2026, 12, 1))
        self.assertEqual(data["CN_dr1"][0][1], "1.2335")
        self.assertEqual(data["CN_dr7"][0][1], "1.2935")

    def test_repo_tenors_cannot_substitute_each_other(self):
        tree = html.fromstring("""
        <span id="shijian">2026-12-25 09:20:30</span>逆回购操作情况
        <table>
          <tr><td>隔夜</td><td>1.25%</td><td>180亿元</td></tr>
          <tr><td>7天</td><td>0亿元</td><td>0亿元</td></tr>
        </table>""")
        self.assertEqual(
            dict(cn.parse_omo(tree, "url")),
            {"CN_repo_on": ("2026-12-25", 1.25, "2026-12-25", "url")},
        )
