PRAGMA foreign_keys=ON;
BEGIN;
CREATE TABLE IF NOT EXISTS plan (
  id TEXT PRIMARY KEY NOT NULL,
  width INTEGER NOT NULL CHECK(width BETWEEN 1 AND 1600),
  height INTEGER NOT NULL CHECK(height BETWEEN 1 AND 1600)
);
CREATE TABLE IF NOT EXISTS revision (
  plan_id TEXT NOT NULL REFERENCES plan(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK(version>=1),
  reviewed INTEGER NOT NULL DEFAULT 0 CHECK(reviewed IN (0,1)),
  PRIMARY KEY(plan_id,version)
);
CREATE TABLE IF NOT EXISTS segment (
  plan_id TEXT NOT NULL, version INTEGER NOT NULL, seq INTEGER NOT NULL CHECK(seq>=0),
  kind TEXT NOT NULL CHECK(kind IN ('wall','door','window')),
  swing INTEGER CHECK(swing IS NULL OR (kind='door' AND swing IN (-1,1))),
  x1 INTEGER NOT NULL CHECK(x1>=0), y1 INTEGER NOT NULL CHECK(y1>=0),
  x2 INTEGER NOT NULL CHECK(x2>=0), y2 INTEGER NOT NULL CHECK(y2>=0),
  CHECK(x1<>x2 OR y1<>y2),
  PRIMARY KEY(plan_id,version,seq),
  FOREIGN KEY(plan_id,version) REFERENCES revision(plan_id,version) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS label (
  plan_id TEXT NOT NULL, version INTEGER NOT NULL, seq INTEGER NOT NULL CHECK(seq>=0),
  text TEXT NOT NULL CHECK(length(trim(text)) BETWEEN 1 AND 32),
  x INTEGER NOT NULL CHECK(x>=0), y INTEGER NOT NULL CHECK(y>=0),
  PRIMARY KEY(plan_id,version,seq),
  FOREIGN KEY(plan_id,version) REFERENCES revision(plan_id,version) ON DELETE CASCADE
);
PRAGMA user_version=1;
COMMIT;
