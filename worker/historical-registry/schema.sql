-- Private coverage mirror. Collection truth remains GitHub's sealed plan/checkpoints.
CREATE TABLE IF NOT EXISTS coverage_seasons(
 season INTEGER PRIMARY KEY, generated TEXT NOT NULL, payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS archive_assets(
 asset_id TEXT PRIMARY KEY, release_tag TEXT NOT NULL, name TEXT NOT NULL,
 bytes INTEGER NOT NULL, updated_at TEXT NOT NULL, season INTEGER,
 kind TEXT NOT NULL, digest TEXT, seen_order INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS archive_by_season ON archive_assets(season,kind);
CREATE TABLE IF NOT EXISTS repair_registry(
 plan_tag TEXT NOT NULL, season INTEGER NOT NULL, league_key TEXT NOT NULL,
 state TEXT NOT NULL, fields INTEGER NOT NULL, tx_mask INTEGER NOT NULL,
 matchup_mask INTEGER NOT NULL, full_pull INTEGER NOT NULL, retry_after INTEGER,
 attempts INTEGER NOT NULL DEFAULT 0, source_order INTEGER NOT NULL,
 source_run TEXT NOT NULL, archive_asset TEXT, updated_at TEXT NOT NULL,
 PRIMARY KEY(plan_tag,season,league_key)
);
CREATE INDEX IF NOT EXISTS registry_queue ON repair_registry(plan_tag,state,season,retry_after);
CREATE TABLE IF NOT EXISTS registry_cursor(
 plan_tag TEXT PRIMARY KEY, cursor TEXT NOT NULL, source_order INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS write_budget(
 day TEXT PRIMARY KEY, rows_reserved INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS registry_runs(
 run_id TEXT PRIMARY KEY, rows_reserved INTEGER NOT NULL, day TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS registry_meta(
 name TEXT PRIMARY KEY, value TEXT NOT NULL
);
CREATE VIEW IF NOT EXISTS registry_coverage AS
 SELECT plan_tag,season,state,COUNT(*) AS leagues FROM repair_registry GROUP BY plan_tag,season,state;
CREATE VIEW IF NOT EXISTS archive_inventory AS
 SELECT kind,season,COUNT(*) AS assets,SUM(bytes) AS bytes FROM archive_assets WHERE active=1 GROUP BY kind,season;
CREATE TABLE IF NOT EXISTS registry_batches(
 batch_id TEXT PRIMARY KEY, run_id TEXT NOT NULL, day TEXT NOT NULL, row_count INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS registry_budget_guard BEFORE INSERT ON registry_batches
WHEN NOT EXISTS(SELECT 1 FROM registry_batches WHERE batch_id=NEW.batch_id)
 AND (NEW.row_count<1 OR NEW.row_count>200 OR
 COALESCE((SELECT rows_reserved FROM write_budget WHERE day=NEW.day),0)+NEW.row_count>15000 OR
 COALESCE((SELECT rows_reserved FROM registry_runs WHERE run_id=NEW.run_id),0)+NEW.row_count>2500)
BEGIN SELECT RAISE(ABORT,'registry write allowance reached'); END;
CREATE TRIGGER IF NOT EXISTS registry_budget_reserve AFTER INSERT ON registry_batches
BEGIN
 INSERT INTO write_budget(day,rows_reserved) VALUES(NEW.day,NEW.row_count)
 ON CONFLICT(day) DO UPDATE SET rows_reserved=rows_reserved+excluded.rows_reserved;
 INSERT INTO registry_runs(run_id,rows_reserved,day) VALUES(NEW.run_id,NEW.row_count,NEW.day)
 ON CONFLICT(run_id) DO UPDATE SET rows_reserved=rows_reserved+excluded.rows_reserved;
END;
