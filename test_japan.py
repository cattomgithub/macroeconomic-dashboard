"""Offline regression cases for the Japanese source formats."""

import io
import unittest
from datetime import date
from unittest.mock import patch

import openpyxl

import japan_metrics as jp


class JapanTests(unittest.TestCase):
    @patch("sources.get")
    def test_shunto_ignores_out_of_window_archive_and_rejects_html(self, get):
        get.return_value.content = b"<!doctype html><title>404</title>"
        with self.assertRaisesRegex(ValueError, "2022 年春斗"):
            jp.shunto(date(2021, 12, 1))
        self.assertEqual(get.call_count, 1)
        self.assertIn("/2022/", get.call_args.args[0])

    @patch("sources.get")
    def test_tankan_excludes_forecast_and_missing_actual(self, get):
        get.return_value.content = b"""
            <table>
              <tr><th>Series code</th><td>CO'TK99F1000601GCQ11000</td>
                <td>CO'TK99F2000601GCQ01000</td><td>CO'TK99F1000601GCQ01000</td></tr>
              <tr><th>2026/12</th><td>21</td><td>36</td><td>27</td></tr>
              <tr><th>2027/03</th><td>23</td><td>ND</td><td>ND</td></tr>
            </table>"""
        result = jp.business_conditions(date(2026, 1, 1))
        self.assertEqual(result["JP_tankan"], [("2026-Q4", "27", None, jp.TANKAN)])
        self.assertEqual(result["JP_nonmfg"][0][1], "36")
        with self.assertRaisesRegex(ValueError, "代码变更"):
            jp.service_prices(date(2026, 1, 1))

    @patch("sources.get")
    def test_production_ignores_forward_estimates(self, get):
        book = openpyxl.Workbook()
        table = book.active
        table["C3"] = "生産"
        table["C4"] = "季節調整値"
        table["D5"] = "前月比 ％"
        table.append(["2026年", "9月", 103.9, 2.0])
        table.append([None, "10月", 102.4, -1.4])
        table.append([None, "11月", None, 3.9])
        buf = io.BytesIO()
        book.save(buf)
        get.return_value.content = buf.getvalue()
        rows = jp._jil("0102", {"JP_industrial": 3})["JP_industrial"]
        self.assertEqual([r[:2] for r in rows], [("2026-09", 2), ("2026-10", -1.4)])

    @patch("japan_metrics._csv")
    def test_weekly_liabilities_use_week_end_across_years(self, read):
        rows = [[""] * 23 for _ in range(15)]
        rows[3][19] = "単位： 億円"
        rows[8][12] = "2. Portfolio Investment Liabilities"
        rows[14][0] = "2025．12．28～2026．1．3"
        for i, name, value in [
            (14, "Equity", "-1,500"),
            (17, "Long-term", "121"),
            (21, "Short-term", "0"),
        ]:
            rows[11][i - 2] = name
            rows[13][i] = "Net"
            rows[14][i] = value
        read.return_value = rows
        out = jp.capital_flows(date(2026, 1, 1))
        self.assertEqual(out["JP_foreign_equity"][0][:2], ("2026-01-03", -1500))
        self.assertEqual(out["JP_foreign_bonds"][0][1], 121)
        self.assertEqual(out["JP_foreign_bills"][0][1], 0)
        rows[8][12] = "Portfolio Investment Assets"
        with self.assertRaisesRegex(ValueError, "表头"):
            jp.capital_flows(date(2026, 1, 1))

    @patch("japan_metrics._csv")
    def test_monthly_balance_includes_preliminary_months(self, read):
        rows = [[""] * 11 for _ in range(3)]
        rows[0][0], rows[0][4], rows[0][10] = (
            "単位：億円",
            "Current account",
            "(b)Primary income",
        )
        rows[1][1], rows[1][2], rows[1][4], rows[1][10] = "1月", "2026", "-31", "2,400"
        rows[2][1], rows[2][4], rows[2][10] = "2月(P)", "0", "3,412"
        read.return_value = rows
        out = jp.balance(date(2026, 1, 1))
        self.assertEqual(
            [r[:2] for r in out["JP_current"]], [("2026-01", -31), ("2026-02", 0)]
        )
        self.assertEqual(out["JP_income"][-1][:2], ("2026-02", 3412))

    @patch("sources.get")
    def test_investment_surveys_exclude_final_actual_and_unpublished_round(self, get):
        get.return_value.content = b"""
            <table>
              <tr><th>Series code</th><td>CO'TK99G0000109CFY50000</td>
                <td>CO'TK99G0000109CFY40000</td><td>CO'TK99G0000109CFY30000</td>
                <td>CO'TK99G0000109CFY20000</td><td>CO'TK99G0000109CFY00000</td></tr>
              <tr><th>2026</th><td>1.3</td><td>6.8</td><td>7.6</td><td>ND</td><td>9.4</td></tr>
            </table>"""
        out = jp.investment(date(2026, 1, 1))
        self.assertEqual(
            [row[:2] for row in out["JP_capex"]],
            [("2026-Q1", "1.3"), ("2026-Q2", "6.8"), ("2026-Q3", "7.6")],
        )

    def test_budget_excludes_principal_and_uses_correct_year(self):
        frame = """
            令和９年度予算フレーム （単位：億円）
            うち利払費 130,371 159,014 28,642
            公債金（歳出と税収等との差額） 295,840 395,120 99,280
            債務償還費相当分（交付国債分を除く） 178,898 183,934 5,036
        """
        self.assertEqual(jp._frame(frame, 2027), (15.9014, 21.1186))
        with self.assertRaisesRegex(ValueError, "年度"):
            jp._frame(frame, 2026)
