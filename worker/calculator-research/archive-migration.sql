ALTER TABLE evaluations ADD COLUMN archive_consent INTEGER NOT NULL DEFAULT 0 CHECK(archive_consent IN (0,1));
CREATE INDEX IF NOT EXISTS evaluations_archive ON evaluations(archive_consent,id);
CREATE TABLE IF NOT EXISTS archive_revision(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL);
INSERT OR IGNORE INTO archive_revision(id,revision) VALUES(1,0);
CREATE TRIGGER IF NOT EXISTS archive_erase_revision_insert AFTER INSERT ON erasures
BEGIN UPDATE archive_revision SET revision=revision+1 WHERE id=1; END;
CREATE TRIGGER IF NOT EXISTS archive_erase_revision_update AFTER UPDATE ON erasures
BEGIN UPDATE archive_revision SET revision=revision+1 WHERE id=1; END;
