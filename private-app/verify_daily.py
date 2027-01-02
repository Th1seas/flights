"""Test the scoped daily transport without any SerpApi calls or visible flights."""
import uuid
from refresh import d1
key = "__flightwatch_connection_test__|" + uuid.uuid4().hex
day = "2000-01-01"
try:
    d1("INSERT INTO search_claims(search_key,day) VALUES (?,?)", (key,day))
    check = d1("SELECT 1 FROM search_claims WHERE search_key=? AND day=?", (key, day))
    if len(check["results"]) != 1:
        raise RuntimeError("D1 read-back verification failed.")
finally:
    d1("DELETE FROM search_claims WHERE search_key=? AND day=?", (key,day))
if d1("SELECT 1 FROM search_claims WHERE search_key=? AND day=?", (key,day))["results"]:
    raise RuntimeError("Temporary test record could not be removed.")
print("Scoped D1 read and write verified; no SerpApi requests made.")
