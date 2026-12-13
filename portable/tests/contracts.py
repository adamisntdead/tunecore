"""Validate the wire result and exercise the native SQLite data boundary."""
import json
import sqlite3
import sys
from pathlib import Path
from jsonschema import Draft202012Validator
from tools.schema import schema, target

assert json.loads(target.read_text()) == schema
Draft202012Validator.check_schema(schema)
validator = Draft202012Validator(schema)
for path in sys.argv[1:]:
    validator.validate(json.loads(Path(path).read_bytes()))
db = sqlite3.connect(":memory:")
db.executescript(Path("contracts/storage.sql").read_text())
assert db.execute("PRAGMA user_version").fetchone()[0] == 1
with db:
    db.execute("INSERT INTO recording(id,created_ms,title,status) VALUES('r',0,'Test','ready')")
    db.execute("INSERT INTO analysis VALUES ('r','a','0.9.0',1,NULL,0,'{}')")
    db.execute("INSERT INTO decisions(recording_id,run_id) VALUES('r','a')")
    update = "UPDATE recording SET revision=revision+1 WHERE id=? AND revision=?"
    assert db.execute(update, ('r',0)).rowcount == 1
    assert db.execute(update, ('r',0)).rowcount == 0
    db.execute("DELETE FROM recording WHERE id='r'")
    for table in ("recording", "analysis", "decisions"):
        assert not db.execute("SELECT * FROM "+table).fetchall()
db.close()
