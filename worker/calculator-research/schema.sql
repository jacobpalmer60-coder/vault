CREATE TABLE IF NOT EXISTS evaluations (
  id TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS evaluations_owner ON evaluations(owner_hash);
CREATE INDEX IF NOT EXISTS evaluations_received ON evaluations(received_at);
CREATE TABLE IF NOT EXISTS capacity (
  id INTEGER PRIMARY KEY CHECK(id=1),
  bytes INTEGER NOT NULL DEFAULT 0,
  records INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO capacity(id) VALUES(1);
CREATE TRIGGER IF NOT EXISTS evaluation_capacity BEFORE INSERT ON evaluations
WHEN NOT EXISTS (SELECT 1 FROM evaluations WHERE id=NEW.id)
 AND EXISTS (SELECT 1 FROM capacity WHERE id=1 AND (bytes+length(NEW.payload)>250000000 OR records>=100000))
BEGIN SELECT RAISE(ABORT,'research capacity reached'); END;
CREATE TRIGGER IF NOT EXISTS evaluation_add AFTER INSERT ON evaluations
BEGIN UPDATE capacity SET bytes=bytes+length(NEW.payload), records=records+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS evaluation_remove AFTER DELETE ON evaluations
BEGIN UPDATE capacity SET bytes=bytes-length(OLD.payload), records=records-1 WHERE id=1; END;
-- Deletion receipts allow private research exports to honor a subsequent erase.
CREATE TABLE IF NOT EXISTS erasures (owner_hash TEXT PRIMARY KEY, erased_at INTEGER NOT NULL);
