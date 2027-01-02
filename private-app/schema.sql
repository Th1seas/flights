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
