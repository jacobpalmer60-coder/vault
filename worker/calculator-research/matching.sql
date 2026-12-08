-- Private intent-to-completed-trade linkage, bounded by one queued record per cron.
CREATE TABLE IF NOT EXISTS research_match_queue (
 evaluation_id TEXT PRIMARY KEY REFERENCES evaluations(id) ON DELETE CASCADE,
 state TEXT NOT NULL DEFAULT 'waiting',
 next_at INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 completed_tx_id TEXT,
 completed_at INTEGER,
 checked_rounds TEXT,
 checked_at INTEGER
);
CREATE INDEX IF NOT EXISTS match_due ON research_match_queue(state,next_at);
CREATE TRIGGER IF NOT EXISTS research_queue_add AFTER INSERT ON evaluations
BEGIN
 INSERT OR IGNORE INTO research_match_queue(evaluation_id,next_at)
 VALUES(NEW.id,MAX(NEW.received_at,COALESCE(json_extract(NEW.payload,'$.at'),NEW.received_at)+608400000));
END;
CREATE TRIGGER IF NOT EXISTS research_queue_remove AFTER DELETE ON evaluations
BEGIN DELETE FROM research_match_queue WHERE evaluation_id=OLD.id; END;
INSERT OR IGNORE INTO research_match_queue(evaluation_id,next_at)
SELECT id,MAX(received_at,COALESCE(json_extract(payload,'$.at'),received_at)+608400000) FROM evaluations;
CREATE VIEW IF NOT EXISTS research_match_summary AS
SELECT state,COUNT(*) AS evaluation_records,COUNT(DISTINCT completed_tx_id) AS distinct_completed_trades
FROM research_match_queue GROUP BY state;
