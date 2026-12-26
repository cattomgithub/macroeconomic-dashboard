import csv
import gzip
import io
import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import app
import storage
from catalog import METRICS
from sources import providers, nbs_parse, parse_gdp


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
        self.assertEqual(len(data), 58)
        auto = {k for k, v in METRICS.items() if v["mode"] == "auto"}
        self.assertEqual(auto, {k for keys, f in providers() for k in keys})
        with gzip.open(storage.SEED, "rt") as f:
            self.assertEqual(set(json.load(f)["data"]), auto)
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

    def test_manual(self):
        content = "id,period,value,published,source\nUS_ism,2025-08,50.3,2025-09-02,调查\nUS_gdp,2026-Q3,10,,test"

        def upload(commit, text=content):
            return self.http.post(
                "/api/import?commit=" + str(commit), content=text.encode()
            )

        self.assertEqual(upload(False).json()[1]["action"], "保留公开值")
        self.assertFalse(self.http.get("/api/series/US_ism").json()["rows"])
        self.assertEqual(upload(True).status_code, 200)
        storage.init()
        gdp = self.http.get("/api/series/US_gdp").json()
        self.assertEqual(gdp["imports"][0]["value"], 10)
        self.assertEqual(gdp["rows"][-1]["value"], 4.3)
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
        self.assertTrue(data["US_gdp"]["error"])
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
