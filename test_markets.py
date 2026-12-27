"""Offline checks for source identities, quote fields and measurement units."""

import io
import unittest
from datetime import date
from unittest.mock import patch

import httpx
import openpyxl

import markets

START = date(2025, 1, 1)


class MarketTests(unittest.TestCase):
    @patch("sources.get")
    def test_monthly_metals_look_up_current_file_and_validate_units(self, get):
        url = "https://thedocs.worldbank.org/en/doc/current/CMO-Historical-Data-Monthly.xlsx"
        links = httpx.Response(200, text=f'<a href="{url}">Monthly prices</a>')
        book = openpyxl.Workbook()
        sheet = book.active
        sheet.title = "Monthly Prices"
        sheet.append(["Date", "Gold", "Silver", "Copper"])
        sheet.append([None, "($/troy oz)", "($/troy oz)", "($/mt)"])
        sheet.append(["2024M12", 2650, 30, 8900])
        sheet.append(["2025M01", 2710, 31, 9000])
        sheet.append(["2025M02", None, 32, 9100])

        def load_sheet():
            content = io.BytesIO()
            book.save(content)
            get.side_effect = [links, httpx.Response(200, content=content.getvalue())]
            return markets.metals(START)

        result = load_sheet()
        self.assertEqual(get.call_args.args, (url,))
        self.assertEqual(result["GL_gold"], [("2025-01", 2710, None, url)])
        self.assertEqual(
            [v[:2] for v in result["GL_copper"]], [("2025-01", 9000), ("2025-02", 9100)]
        )
        sheet["D2"] = "($/lb)"
        with self.assertRaisesRegex(ValueError, "单位"):
            load_sheet()

    @patch("sources.get")
    def test_forex_close_not_high_or_last_field(self, get):
        get.return_value.text = (
            'var DINIW=("2024-12-31,101,99,102,100,|2025-01-02,105,103,109,104.35");'
        )
        self.assertEqual(
            markets.forex("GL_dxy", START)["GL_dxy"][0][:2], ("2025-01-02", 104.35)
        )
        with self.assertRaisesRegex(ValueError, "格式"):
            markets.forex("GL_cnh_close", START)
        get.return_value.text = 'var DINIW=("2025-01-02,105,103,109,110");'
        with self.assertRaisesRegex(ValueError, "高低"):
            markets.forex("GL_dxy", START)

    @patch("sources.get")
    def test_hk_fixing_pairs_dates_and_rates(self, get):
        page = b"""<title>USD/CNY(HK) Spot Rate - TMA</title>
            <table><thead><tr><th>Date</th><th>02/04/2025</th><th>01/04/2025</th></tr></thead>
            <tbody><tr><td>Rate</td><td>7.21</td><td>7.20</td></tr></tbody></table>"""
        get.return_value.content = page
        self.assertEqual(
            [v[:2] for v in markets.cnh(START)["GL_usdcnh"]],
            [("2025-04-01", "7.20"), ("2025-04-02", "7.21")],
        )
        get.return_value.content = page.replace(b"<td>7.21</td>", b"")
        with self.assertRaises(ValueError):
            markets.cnh(START)

    @patch("sources.get")
    def test_stoxx_uses_utc_daily_history(self, get):
        get.return_value.text = """EU0009658145
            window.chart_data_one_day = [[1735689600000,123]];
            window.chart_data = [[1735603200000,200],[1735689600000,201],[1735776000000,null]];"""
        self.assertEqual(
            markets.stoxx(START)["GL_sx5e"], [("2025-01-01", 201, None, markets.STOXX)]
        )
        get.return_value.text = get.return_value.text.replace("EU0009658145", "")
        with self.assertRaisesRegex(ValueError, "标识"):
            markets.stoxx(START)

    @patch("sources.get")
    def test_csi300_and_shipping_check_identifiers(self, get):
        row = {"indexCode": "000300", "tradeDate": "20250205", "close": 3700}
        get.return_value.json.return_value = {"success": True, "data": [row]}
        self.assertEqual(
            markets.csi300(START)["GL_csi300"][0][:2], ("2025-02-05", 3700)
        )
        row["indexCode"] = "000001"
        with self.assertRaisesRegex(ValueError, "代码"):
            markets.csi300(START)
        row = {
            "INDICATOR_ID": "EMI00107664",
            "REPORT_DATE": "2025-01-01 00:00:00",
            "INDICATOR_VALUE": 1000,
        }
        get.return_value.json.return_value = {"result": {"data": [row]}}
        self.assertEqual(markets.bdi(START)["GL_bdi"][0][:2], ("2025-01-01", 1000))
        row["INDICATOR_ID"] = "EMI00107665"
        with self.assertRaisesRegex(ValueError, "代码"):
            markets.bdi(START)
