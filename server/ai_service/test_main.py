import unittest
from datetime import date
from main import ForecastRequest, forecast

class ForecastTests(unittest.TestCase):
    def test_insufficient_history_does_not_invent_forecast(self):
        result = forecast(ForecastRequest(history=[]))
        self.assertEqual(result["status"], "insufficient_data")
        self.assertEqual(result["predictions"], [])

    def test_chronological_model_produces_evaluated_recorded_demand(self):
        rows=[]
        for n in range(14):
            month=(n % 12)+1; year=2025+n//12
            rows.append({"date": date(year,month,15).isoformat(), "bloodGroup":"B+", "region":"Bengaluru", "units":2+n})
        result=forecast(ForecastRequest(history=rows,periodDays=30))
        self.assertEqual(result["status"],"ok")
        self.assertEqual(result["evaluation"]["method"],"chronological holdout; latest 2 bins")
        self.assertGreater(result["predictions"][0]["estimatedDemand"],0)
        self.assertIsNone(result["predictions"][0]["availableRecordedStock"])

    def test_region_filter_only_returns_requested_history(self):
        rows=[]
        for n in range(14):
            month=(n % 12)+1; year=2025+n//12
            for region in ("Bengaluru", "Mysuru"):
                rows.append({"date": date(year,month,15).isoformat(), "bloodGroup":"B+", "region":region, "units":2+n})
        result=forecast(ForecastRequest(history=rows,periodDays=30,region="Bangalore"))
        self.assertEqual(result["status"],"ok")
        self.assertEqual({row["region"] for row in result["predictions"]},{"Bengaluru"})

if __name__ == "__main__": unittest.main()
