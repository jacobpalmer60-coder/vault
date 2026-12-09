-- Free-tier guard: count only newly accepted research evaluations, UTC day.
-- Duplicate submissions remain idempotent; erasure remains unrestricted.
-- 2,000 records/day leaves headroom for indexes, matching, and other D1 databases.
CREATE TABLE IF NOT EXISTS research_daily_budget (
 day TEXT PRIMARY KEY,
 accepted INTEGER NOT NULL DEFAULT 0 CHECK(accepted>=0)
);
INSERT OR IGNORE INTO research_daily_budget(day,accepted)
SELECT date(received_at/1000,'unixepoch'),COUNT(*) FROM evaluations
WHERE received_at>=CAST(strftime('%s','now','start of day') AS INTEGER)*1000
GROUP BY date(received_at/1000,'unixepoch');
CREATE TRIGGER IF NOT EXISTS research_daily_guard BEFORE INSERT ON evaluations
WHEN NOT EXISTS(SELECT 1 FROM evaluations WHERE id=NEW.id)
 AND COALESCE((SELECT accepted FROM research_daily_budget
 WHERE day=date(NEW.received_at/1000,'unixepoch')),0)>=2000
BEGIN SELECT RAISE(ABORT,'research daily allowance reached'); END;
CREATE TRIGGER IF NOT EXISTS research_daily_count AFTER INSERT ON evaluations
BEGIN
 INSERT INTO research_daily_budget(day,accepted)
 VALUES(date(NEW.received_at/1000,'unixepoch'),1)
 ON CONFLICT(day) DO UPDATE SET accepted=accepted+1;
END;
