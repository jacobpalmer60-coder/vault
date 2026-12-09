-- Explicitly consented, matched trade follow-up. No public endpoint.
-- Observational snapshots start AFTER matching, not at trade execution.
CREATE TABLE IF NOT EXISTS research_outcome_queue(
 evaluation_id TEXT PRIMARY KEY REFERENCES evaluations(id) ON DELETE CASCADE,
 state TEXT NOT NULL DEFAULT 'waiting' CHECK(state IN ('waiting','complete','partial','unavailable')),
 phase INTEGER NOT NULL DEFAULT 0 CHECK(phase BETWEEN 0 AND 3),
 next_at INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 baseline_at INTEGER
);
CREATE INDEX IF NOT EXISTS research_outcome_due ON research_outcome_queue(state,next_at);
CREATE TABLE IF NOT EXISTS research_outcome_observations(
 evaluation_id TEXT NOT NULL REFERENCES evaluations(id) ON DELETE CASCADE,
 phase INTEGER NOT NULL CHECK(phase BETWEEN 0 AND 3),
 observed_at INTEGER NOT NULL,
 payload TEXT NOT NULL,
 PRIMARY KEY(evaluation_id,phase)
);
CREATE TRIGGER IF NOT EXISTS research_outcome_add AFTER UPDATE OF state ON research_match_queue
WHEN NEW.state='matched' AND OLD.state<>'matched' AND NEW.completed_at IS NOT NULL
BEGIN
 INSERT OR IGNORE INTO research_outcome_queue(evaluation_id,next_at)
 SELECT id,NEW.checked_at FROM evaluations
 WHERE id=NEW.evaluation_id AND json_extract(payload,'$.outcomeConsent')=1;
END;
CREATE TRIGGER IF NOT EXISTS research_outcome_remove AFTER DELETE ON evaluations
BEGIN
 DELETE FROM research_outcome_observations WHERE evaluation_id=OLD.id;
 DELETE FROM research_outcome_queue WHERE evaluation_id=OLD.id;
END;
CREATE VIEW IF NOT EXISTS research_outcome_summary AS
SELECT state,COUNT(*) AS evaluations FROM research_outcome_queue GROUP BY state;
