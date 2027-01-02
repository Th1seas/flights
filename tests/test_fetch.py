import copy
import unittest
from fetch import budget_left, classify, update

LEG = {"from":"AAA", "to":"BBB", "date":"2030-06-15", "name":"Test leg"}
NOW = "2030-01-02T06:17+00:00"

def result(price):
    return {"best_flights":[{"price":price,"flights":[{
        "flight_number":"XX 123","airline":"Test Airline",
        "departure_airport":{"id":"AAA","time":"2030-06-15 10:00"},
        "arrival_airport":{"id":"BBB","time":"2030-06-15 12:00"}}]}]}

class Checks(unittest.TestCase):
    def setUp(self):
        self.data = {"legs":{}, "flights":{}}

    def test_budget(self):
        self.assertEqual(budget_left({"plan_monthly_price":0,"this_month_usage":198,"plan_searches_left":52}),2)
        self.assertEqual(budget_left({"plan_monthly_price":0,"this_month_usage":201,"plan_searches_left":49}),0)
        with self.assertRaises(RuntimeError):
            budget_left({"plan_monthly_price":10,"this_month_usage":0,"plan_searches_left":250})

    def test_raw_history_retained_outliers_flagged(self):
        raw = [["2030-01-01",105],["2030-01-02",9951],["2030-01-03",110]]
        good, bad = classify(raw)
        self.assertEqual([p for t,p in good],[105,110])
        self.assertEqual([p for t,p in bad],[9951])
        self.assertEqual(len(raw),3)

    def test_daily_idempotence(self):
        calls=[]
        def get(leg,key):
            calls.append(leg)
            return result(105)
        update(self.data,[LEG],get,1,NOW,"")
        update(self.data,[LEG],get,1,NOW,"")
        self.assertEqual(len(calls),1)
        self.assertEqual(len(next(iter(self.data["flights"].values()))["history"]),1)

    def test_failed_leg_does_not_replace_previous_check(self):
        update(self.data,[LEG],lambda *_:result(100),1,NOW,"")
        old=copy.deepcopy(self.data["flights"])
        _, errors=update(self.data,[LEG],lambda *_:{"error":"quota exhausted"},1,"2030-01-03T06:17+00:00","")
        self.assertTrue(errors)
        self.assertEqual(self.data["legs"][LEG["name"]]["checked"],NOW)
        self.assertEqual(self.data["flights"],old)

    def test_budget_prevents_calls(self):
        _,errors=update(self.data,[LEG],lambda *_:self.fail("API called"),0,NOW,"")
        self.assertTrue(errors)

    def test_duplicate_offer_uses_cheapest(self):
        response=result(200)
        response["other_flights"]=result(120)["best_flights"]
        update(self.data,[LEG],lambda *_:response,1,NOW,"")
        self.assertEqual(next(iter(self.data["flights"].values()))["history"],[[NOW,120]])

    def test_suspicious_fare_kept_but_not_usable(self):
        update(self.data,[LEG],lambda *_:result(9951),1,NOW,"")
        rec=next(iter(self.data["flights"].values()))
        self.assertEqual(len(rec["history"]),1)
        self.assertEqual(rec["usable_history"],[])
        self.assertEqual(rec["review_history"],[[NOW,9951]])

if __name__=="__main__":
    unittest.main()
