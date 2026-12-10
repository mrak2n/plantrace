"""Idempotent v1 bootstrap. A future version must migrate explicitly."""
import sqlite3
import sys
from pathlib import Path

db = sqlite3.connect(sys.argv[1] if len(sys.argv)>1 else ":memory:")
assert db.execute("pragma user_version").fetchone()[0] in (0,1)
sql = Path(__file__).with_name("schema.sql").read_text()
db.executescript(sql)
db.executescript(sql)
assert db.execute("pragma integrity_check").fetchone()==("ok",)
db.execute("savepoint probe")
db.execute("insert into plan values ('test',720,500)")
db.execute("insert into revision values ('test',1,0)")
db.execute("insert into segment values ('test',1,0,'wall',NULL,10,10,40,50)")
for bad in ["insert into label values ('missing',1,0,'x',10,10)",
            "insert into segment values ('test',1,1,'wall',NULL,1,1,1,1)"]:
    try:
        db.execute(bad)
    except sqlite3.IntegrityError:
        continue
    raise AssertionError(bad)
db.execute("delete from plan where id='test'")
assert db.execute("select count(*) from segment where plan_id='test'").fetchone()[0]==0
db.execute("rollback to probe")
db.rollback()
db.close()
print("SQLite v1 OK, including repeated bootstrap, constraints and cascade")
