import csv
import gzip
import io
import json
import tempfile
import time
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import app
import sources
import storage
from catalog import DERIVED, METRICS
from sources import nbs_parse, parse_gdp, providers


class AppTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        p = patch.object(storage, "DB", str(Path(temp.name) / "test.sqlite"))
        p.start()
        self.addCleanup(p.stop)
        storage.init()
        self.http = TestClient(app.app, headers={"X-Macro": "local"})
        self.addCleanup(self.http.close)

    def test_snapshot(self):
        data = self.http.get("/api/dashboard").json()["metrics"]
        self.assertEqual(len(data), 152)
        auto = {k for k, v in METRICS.items() if v["mode"] == "auto"}
        configured = [k for keys, _ in providers() for k in keys]
        self.assertCountEqual(auto, configured)
        self.assertEqual(len(auto), 131)
        self.assertEqual(
            set(DERIVED), {k for k, v in METRICS.items() if v["mode"] == "derived"}
        )
        with gzip.open(storage.SEED, "rt") as f:
            snapshot = json.load(f)
            self.assertEqual(set(snapshot["checked"]), auto)
            seed = snapshot["data"]
            self.assertEqual(set(seed), auto)
            for k, rows in seed.items():
                self.assertEqual(len(rows), len({r[0] for r in rows}), k)
        for k in auto:
            self.assertTrue(data[k]["rows"], k)
            self.assertTrue(data[k]["url"])
        for k, v in [
            ("US_gdp", 4.3),
            ("CN_gdp", 4.5),
            ("JP_gdp", -0.8),
            ("EA_gdp", 0.4),
        ]:
            self.assertEqual(data[k]["rows"][-1][:2], ["2026-Q3", v])
        self.assertEqual(data["EA_spread"]["rows"][-1][:2], ["2026-11", 120.4])
        self.assertEqual(data["CN_30y"]["rows"][-1][1], 1.9613)
        self.assertEqual(data["JP_wage"]["rows"][-1][1], 5.01)

    def test_derivations_and_units(self):
        data = storage.dashboard()
        for k, expected in {
            "US_liquidity": ("2026-12-16", 6749.679 - 924.399 - 9.871),
            "US_spread3m": ("2026-12-22", 57),
            "EA_fr_spread": ("2026-11", 151.7),
            "CN_m1_m2": ("2026-11", -2.9),
            "GL_copper_gold": ("2026-11", 13109 / 3821),
            "GL_us_jp": ("2026-12-22", 226.6),
            "GL_cn_us": ("2026-12-22", -349.93),
            "US_hy": ("2026-12-23", 355),
            "US_control": (
                "2026-11",
                100
                * (
                    (654679 - 137693 - 64667 - 44345)
                    / (655392 - 137724 - 68261 - 44399)
                    - 1
                ),
            ),
        }.items():
            by_period = {r[0]: r[1] for r in data[k]["rows"]}
            self.assertAlmostEqual(by_period[expected[0]], expected[1], places=6, msg=k)
        for k in DERIVED:
            inputs = data[k]["inputs"]
            common = set.intersection(
                *({r[0] for r in data[key]["rows"]} for key in inputs)
            )
            self.assertEqual([r[0] for r in data[k]["rows"]], sorted(common), k)

    def test_weekly_and_missing_dates(self):
        with storage.connect() as db:
            storage.save(
                db, "US_fed", [("2001-01-03", 100), ("2001-01-10", 90)], storage.now()
            )
            storage.save(
                db, "US_tga", [("2001-01-03", 9), ("2001-01-10", 8)], storage.now()
            )
            storage.save(
                db,
                "US_rrp",
                [("2001-01-03", 1, None, "手动"), ("2001-01-09", 3, None, "手动")],
                storage.now(),
                True,
            )
            first = storage.records(db, "US_liquidity")[:2]
            self.assertEqual(first[0], ["2001-01-03", 90, 1])
            self.assertGreater(first[1][0], "2001-01-10")
        for line in (
            "US_fed,2001-01-04,12",
            "US_claims,2025-08,12",
            "US_liquidity,2001-01-03,1",
            "GL_gold,2024-11,0",
        ):
            with self.assertRaises(ValueError):
                app.parse_csv("id,period,value\n" + line)
        template = self.http.get("/api/export?template=true").text
        self.assertIn("US_claims", template)
        self.assertNotIn("US_liquidity", template)
        for code in DERIVED:
            self.assertNotIn(code, template)
        csvrows = csv.DictReader(
            io.StringIO(
                self.http.get("/api/export?ids=US_liquidity").text.lstrip("\ufeff")
            )
        )
        last = list(csvrows)[-1]
        self.assertEqual(last["frequency"], "W")
        self.assertEqual(last["url"], "")
        self.assertIn("RRPONTSYD", last["source"])

    def test_upgrade_and_freshness(self):
        with storage.connect() as db:
            db.execute("DELETE FROM obs WHERE id='US_claims'")
            storage.save(db, "US_jobs", [("2026-11", 20)], storage.now())
            with self.assertRaises(ValueError):
                storage.save(
                    db, "US_jobs", [("2026-11", 30), ("2026-11", 31)], storage.now()
                )
        storage.init()
        data = storage.dashboard()
        self.assertTrue(data["US_claims"]["rows"])
        self.assertEqual(data["US_jobs"]["rows"][-1][1], 20)
        today = date(2026, 12, 27)
        self.assertTrue(
            storage.freshness("CN_repo7", data["CN_repo7"]["rows"], today)["stale"]
        )
        self.assertFalse(
            storage.freshness("US_liquidity", data["US_liquidity"]["rows"], today)[
                "stale"
            ]
        )
        self.assertFalse(
            storage.freshness("GB_unemp", [["2026-09", 4.7]], today)["stale"]
        )
        self.assertIsNone(storage.freshness("GL_move", [], today))

    def test_refresh_unquoted_and_stale_sources(self):
        def quotes(start):
            return {"CN_repo7": [], "CN_repo_on": [("2026-12-25", 1.25)]}

        def old(start):
            return {"CN_m1": [("2026-08", 0)]}

        with patch.object(
            app,
            "providers",
            return_value=[(["CN_repo7", "CN_repo_on"], quotes), (["CN_m1"], old)],
        ):
            app.start_refresh("CN")
            while app.job["running"]:
                time.sleep(0.01)
        self.assertEqual(app.job["unquoted"], ["CN_repo7"])
        self.assertEqual(app.job["done"], 3)
        data = storage.dashboard()
        self.assertFalse(data["CN_repo7"]["error"])
        self.assertEqual(data["CN_repo7"]["rows"][-1][0], "2026-10-30")
        self.assertIn("早于缓存", data["CN_m1_m2"]["error"])
        self.assertEqual(data["CN_m1_m2"]["rows"][-1][1], -2.9)

    def test_cross_market_refresh_includes_inputs(self):
        seen = []

        def capture(keys, fn):
            seen.extend(keys)
            return {k: [] for k in keys}

        with patch.object(app, "collect", side_effect=capture):
            app.start_refresh("GL")
            while app.job["running"]:
                time.sleep(0.01)
        self.assertTrue({"CN_10y", "JP_10y", "US_10y", "GL_dxy"}.issubset(seen))
        self.assertNotIn("JP_30y", seen)
        self.assertNotIn("US_rate", seen)

    def test_source_transforms(self):
        def fake_csv(url):
            symbol = url.split("=")[-1]
            return type(
                "Response",
                (),
                {"content": f"observation_date,{symbol}\n2025-02-05,10500\n".encode()},
            )

        with patch.object(sources, "get", fake_csv):
            for key, expected in [
                ("US_fed", 10.5),
                ("US_tga", 10.5),
                ("US_claims", 1.05),
                ("US_rrp", 10500),
            ]:
                self.assertEqual(
                    sources.fred(key, date(2025, 1, 1))[key][0][1], expected
                )
        with patch.object(sources, "get") as get:
            get.return_value.content = b"Month,YYYY,PX_MD,PX5_MD\nMarch,2026,3.5,3.2\n"
            self.assertEqual(
                sources.michigan("table.csv", {"five": "PX5_MD"})["five"][0][:2],
                ("2026-03", "3.2"),
            )
        with self.assertRaises(ValueError):
            parse_gdp("url", "<html>temporarily unavailable</html>")

    def test_manual(self):
        content = "id,period,value,published,source\nUS_ism,2025-08,50.3,2025-09-02,调查\nUS_gdp,2026-Q3,10,,test"

        def upload(commit, text=content):
            return self.http.post(
                "/api/import?commit=" + str(commit), content=text.encode()
            )

        preview = upload(False).json()
        self.assertEqual(preview[1]["action"], "新增")
        self.assertIsNone(preview[1]["previous"])
        self.assertEqual(preview[1]["public"], 4.3)
        self.assertIsNone(preview[0]["public"])
        self.assertFalse(self.http.get("/api/series/US_ism").json()["rows"])
        self.assertEqual(upload(True).status_code, 200)
        storage.init()
        gdp = self.http.get("/api/series/US_gdp").json()
        self.assertEqual(gdp["imports"][0]["value"], 10)
        self.assertEqual(gdp["rows"][-1]["value"], 4.3)
        self.assertEqual(upload(False).json()[1]["action"], "无变化")
        updated = upload(False, content.replace(",10,,", ",0,,")).json()[1]
        self.assertEqual(updated["action"], "更新")
        self.assertEqual(updated["previous"], 10)
        self.assertEqual(updated["public"], 4.3)
        self.assertEqual(updated["value"], 0)
        self.assertEqual(
            upload(False, content.replace("test", "另一来源")).json()[1]["action"],
            "更新",
        )
        upload(True)
        upload(True, content.replace("50.3", "51.3"))
        out = self.http.get("/api/series/US_ism").json()
        self.assertEqual(len(out["history"]), 1)
        self.assertEqual(out["history"][0]["value"], 50.3)
        self.assertEqual(out["rows"][0]["value"], 51.3)
        for bad in [
            "US_srv,2024-Q1,42",
            "US_srv,2024-01,NaN",
            "US_srv,2024-01,102",
            "US_spread,2024-01-02,1",
            "US_srv,2024-01,31,,=1",
            "US_ism,2025-08,42",
        ]:
            self.assertEqual(upload(True, content + "\n" + bad).status_code, 400)
        self.assertEqual(
            self.http.get("/api/series/US_ism").json()["rows"][0]["value"], 51.3
        )

    def test_import_refuses_stale_preview_atomically(self):
        def post(csv_text, commit=False, etag=None):
            return self.http.post(
                "/api/import",
                params={"commit": commit},
                headers={"If-Match": etag} if etag else {},
                content=csv_text.encode(),
            )

        original = "id,period,value,source,published\nUS_ism,2025-08,0,调查,2025-09-01"
        self.assertEqual(post(original, True).status_code, 200)
        batch = original + "\nUS_srv,2025-08,50,调查,2025-09-01"
        preview = post(batch)
        self.assertEqual(preview.json()[0]["action"], "无变化")
        edited = original.replace("调查,2025-09-01", "修订,2025-09-02")
        self.assertEqual(post(edited, True).status_code, 200)
        stale = post(batch, True, preview.headers["ETag"])
        self.assertEqual(stale.status_code, 412)
        self.assertIn("重新选择文件", stale.json()["detail"])
        self.assertFalse(self.http.get("/api/series/US_srv").json()["imports"])
        current = self.http.get("/api/series/US_ism").json()["imports"][0]
        self.assertEqual(current["source"], "修订")
        fresh = post(batch)
        first = fresh.json()[0]
        self.assertEqual(first["previous_source"], "修订")
        self.assertEqual(first["previous_published"], "2025-09-02")
        self.assertEqual(first["previous"], 0)
        self.assertEqual(post(batch, True, fresh.headers["ETag"]).status_code, 200)
        self.assertEqual(post(batch).json()[1]["action"], "无变化")

    def test_detail_exports(self):
        def export(section, after=""):
            response = self.http.get(
                "/api/export",
                params={"ids": "US_gdp", "after": after, "section": section},
            )
            self.assertEqual(response.status_code, 200)
            return list(csv.DictReader(io.StringIO(response.text.lstrip("\ufeff"))))

        with storage.connect() as db:
            storage.save(
                db, "US_gdp", [("2019-Q1", 0), ("2026-Q3", 1.2)], storage.now(), True
            )
            storage.save(
                db, "US_gdp", [("2019-Q1", 2), ("2026-Q3", 0)], storage.now(), True
            )
        for section, value, manual in [
            ("rows", 4.3, "0"),
            ("imports", 0, "1"),
            ("history", 1.2, "1"),
        ]:
            with self.subTest(section=section):
                rows = export(section, "2026-07-01")
                self.assertEqual(len(rows), 1)
                self.assertEqual(rows[0]["period"], "2026-Q3")
                self.assertEqual(float(rows[0]["value"]), value)
                self.assertEqual(rows[0]["manual"], manual)
                self.assertEqual(rows[0]["id"], "US_gdp")
                self.assertIn("2019-Q1", {r["period"] for r in export(section)})

        empty = self.http.get("/api/export?ids=US_ism&section=history")
        self.assertEqual(empty.status_code, 204)
        self.assertNotIn("content-disposition", empty.headers)
        self.assertEqual(self.http.get("/api/export?section=typo").status_code, 400)
        template = self.http.get("/api/export?template=true&ids=US_ism,US_liquidity")
        records = list(csv.DictReader(io.StringIO(template.text.lstrip("\ufeff"))))
        self.assertEqual([r["id"] for r in records], ["US_ism"])

    def test_import_error_messages(self):
        for row, message in [
            ("US_ism,2025-01,43%", "请填写数字"),
            ("US_ism,2025-13,40", "统计期无效"),
            ("US_ism,2025-01,40,2025-01-32", "发布日期无效"),
        ]:
            with self.subTest(row=row):
                response = self.http.post(
                    "/api/import",
                    content=("id,period,value,published\n" + row).encode(),
                )
                self.assertEqual(response.status_code, 400)
                self.assertIn("第 2 行", response.json()["detail"])
                self.assertIn(message, response.json()["detail"])

    def test_spread_and_export(self):
        with storage.connect() as db:
            storage.save(
                db, "US_2y", [("2000-01-01", 3.5), ("2000-01-02", 4)], storage.now()
            )
            storage.save(db, "US_10y", [("2000-01-02", 3.7)], storage.now())
            self.assertEqual(
                storage.records(db, "US_spread")[0], ["2000-01-02", -30, 0]
            )
        records = list(
            csv.DictReader(
                io.StringIO(
                    self.http.get(
                        "/api/export?ids=US_spread&after=2026-12-01"
                    ).text.lstrip("\ufeff")
                )
            )
        )
        self.assertTrue(records)
        self.assertTrue(
            all(r["id"] == "US_spread" and r["period"] >= "2026-12-01" for r in records)
        )
        self.assertNotIn("US_spread", self.http.get("/api/export?template=true").text)
        self.assertEqual(TestClient(app.app).post("/api/refresh").status_code, 403)

    def test_partial_refresh(self):
        def failed(d):
            raise TimeoutError("offline")

        def changed(d):
            return {"EA_gdp": [("2026-Q3", 0.3)]}

        with patch.object(
            app,
            "providers",
            return_value=[
                (["US_gdp"], failed),
                (["EA_gdp"], changed),
                (["JP_gdp"], failed),
            ],
        ):
            for _ in range(2):
                self.http.post("/api/refresh?region=EA")
                while app.job["running"]:
                    time.sleep(0.01)
                self.assertEqual(app.job["total"], 1)
            self.http.post("/api/refresh?region=US")
            while app.job["running"]:
                time.sleep(0.01)
        data = storage.dashboard()
        self.assertIn("请求超时", data["US_gdp"]["error"])
        self.assertNotIn("TimeoutError", data["US_gdp"]["error"])
        self.assertIn("检查网络", app.refresh_error(ConnectionError("offline")))
        self.assertIn("数据格式异常", app.refresh_error(ValueError("bad parser")))
        self.assertEqual(data["US_gdp"]["rows"][-1][1], 4.3)
        self.assertEqual(data["EA_gdp"]["rows"][-1][1], 0.3)
        self.assertFalse(data["JP_gdp"]["error"])
        self.assertEqual(len(self.http.get("/api/series/EA_gdp").json()["history"]), 1)

    def test_release_parsers(self):
        s = "<table><tr><td>同比增长速度</td></tr><tr><td>2026</td><td>5</td><td>3</td><td>4.5</td><td></td></tr></table>"
        self.assertEqual(parse_gdp("url", s)["CN_gdp"][-1][:2], ("2026-Q3", "4.5"))
        release = "2026年11月中国采购经理指数运行情况，非制造业指数为50.6%，服务业商务活动指数为49.7%"
        self.assertEqual(
            list(nbs_parse("/t20261130_1.html", release))[0][1][:2], ("2026-11", "49.7")
        )


if __name__ == "__main__":
    unittest.main()
