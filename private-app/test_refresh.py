import sqlite3
import unittest
from pathlib import Path
from refresh import refresh

class PrivateRefresh(unittest.TestCase):
    def setUp(self):
        self.conn=sqlite3.connect(":memory:")
        self.conn.row_factory=sqlite3.Row
        self.conn.executescript(Path(__file__).with_name("schema.sql").read_text())
        for id,number in [("one","XX123"),("two","XX456")]:
            self.db("INSERT INTO flights(id,trip,origin,destination,departure,flight_number,active,created_at) VALUES(?,?,?,?,?,?,1,?)",(id,"Demo","AAA","BBB","2030-07-01",number,"2030-01-01"))
        self.calls=0
    def db(self,q,params=()):
        c=self.conn.execute(q,params)
        return {"results":[dict(r) for r in c.fetchall()],"meta":{"changes":max(c.rowcount,0)}}
    def fake(self,leg,key):
        self.calls+=1
        return {"best_flights":[{"price":100,"flights":[{"airline":"Demo","flight_number":"XX 123","departure_airport":{"id":"AAA","time":"2030-07-01 10:00"},"arrival_airport":{"id":"BBB","time":"2030-07-01 12:00"}}]}]}
    def test_grouped_search_exact_matching_and_idempotence(self):
        r=refresh(self.db,self.fake,lambda:6,"2030-01-02T06:17:00+00:00")
        self.assertEqual((r["searches"],r["ok"],r["not_returned"]),(1,1,1))
        r=refresh(self.db,self.fake,lambda:6,"2030-01-02T07:00:00+00:00")
        self.assertEqual(self.calls,1)
        self.assertEqual(self.db("SELECT COUNT(*) AS n FROM observations")["results"][0]["n"],2)
    def test_budget(self):
        r=refresh(self.db,self.fake,lambda:0,"2030-01-02T06:17:00+00:00")
        self.assertEqual(self.calls,0);self.assertEqual(r["budget"],2)
    def test_errors_not_prices(self):
        r=refresh(self.db,lambda *_:{"error":"unavailable"},lambda:5,"2030-01-02T06:17:00+00:00")
        self.assertEqual(r["error"],2)
        self.assertTrue(all(o["price"] is None for o in self.db("SELECT price FROM observations")["results"]))
    def test_archived_flight_not_checked(self):
        self.db("UPDATE flights SET active=0 WHERE id='two'")
        r=refresh(self.db,self.fake,lambda:6,"2030-01-02T06:17:00+00:00")
        self.assertEqual(r["not_returned"],0)
    def test_suspicious_is_review(self):
        def expensive(*args):
            res=self.fake(*args);res["best_flights"][0]["price"]=9951;return res
        r=refresh(self.db,expensive,lambda:6,"2030-01-02T06:17:00+00:00")
        self.assertEqual(r["review"],1)
if __name__=="__main__":unittest.main()
