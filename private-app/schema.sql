CREATE TABLE IF NOT EXISTS flights (
  id TEXT PRIMARY KEY,
  trip TEXT NOT NULL,
  origin TEXT NOT NULL,
  destination TEXT NOT NULL,
  departure TEXT NOT NULL,
  flight_number TEXT NOT NULL,
  target INTEGER,
  bag_fee INTEGER,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL,
  UNIQUE(origin,destination,departure,flight_number)
);
CREATE INDEX IF NOT EXISTS active_flights ON flights(active,departure);
CREATE TABLE IF NOT EXISTS observations (
  flight_id TEXT NOT NULL REFERENCES flights(id),
  checked_at TEXT NOT NULL,
  day TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ok','review','not_returned','error','budget')),
  price INTEGER,
  detail TEXT,
  PRIMARY KEY(flight_id,day)
);
CREATE TABLE IF NOT EXISTS search_claims (
  search_key TEXT NOT NULL,
  day TEXT NOT NULL,
  PRIMARY KEY(search_key,day)
);

CREATE TABLE IF NOT EXISTS search_cache (
 search_key TEXT NOT NULL, day TEXT NOT NULL, checked_at TEXT NOT NULL, status TEXT NOT NULL,
 results TEXT NOT NULL, rate REAL, rate_at TEXT, PRIMARY KEY(search_key,day)
);
CREATE TABLE IF NOT EXISTS fx_rates (
 day TEXT PRIMARY KEY, rate REAL, checked_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS search_mutex (
 id INTEGER PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS flight_metadata (
 flight_id TEXT PRIMARY KEY REFERENCES flights(id), airline TEXT, depart TEXT, arrive TEXT,
 duration INTEGER, stops INTEGER, segments TEXT
);
CREATE TABLE IF NOT EXISTS observation_fx (
 flight_id TEXT NOT NULL REFERENCES flights(id), day TEXT NOT NULL,
 rate REAL NOT NULL, rate_at TEXT, PRIMARY KEY(flight_id,day)
);

CREATE TABLE IF NOT EXISTS trip_pairs (
 id TEXT PRIMARY KEY, trip TEXT NOT NULL, outbound_id TEXT NOT NULL REFERENCES flights(id),
 inbound_id TEXT NOT NULL REFERENCES flights(id), created_at TEXT NOT NULL,
 UNIQUE(trip,outbound_id,inbound_id)
);
CREATE TABLE IF NOT EXISTS report_access (
 id INTEGER PRIMARY KEY CHECK(id=1), token_hash TEXT NOT NULL, created_at TEXT NOT NULL
);
