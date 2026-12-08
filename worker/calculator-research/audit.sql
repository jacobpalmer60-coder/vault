-- Private, bounded audit views. No public data access and no extra storage.
CREATE VIEW IF NOT EXISTS research_side_audit AS
SELECT e.id AS evaluation_id, e.received_at, json_extract(e.payload,'$.at') AS evaluated_at,
       json_extract(e.payload,'$.engine') AS engine, json_extract(e.payload,'$.priceModel') AS price_model,
       json_extract(e.payload,'$.auditVersion') AS audit_version, CAST(s.key AS INTEGER) AS side,
       json_extract(s.value,'$.grade.model') AS model,
       json_extract(s.value,'$.grade.mode') AS mode,
       json_extract(s.value,'$.grade.score') AS score,
       json_extract(s.value,'$.grade.pricePct') AS price_pct,
       json_extract(s.value,'$.grade.rosterCredit') AS roster_credit,
       json_extract(s.value,'$.grade.timelineCredit') AS timeline_credit,
       json_extract(s.value,'$.grade.decision') AS decision,
       json_extract(s.value,'$.grade.assetPartial') AS partial,
       CASE WHEN json_type(s.value,'$.grade.provisional.profile')='object'
          AND json_type(s.value,'$.grade.provisional.current') IN ('real','integer')
          AND json_type(s.value,'$.grade.provisional.baseline') IN ('real','integer')
          AND json_type(s.value,'$.grade.provisional.remaining') IN ('real','integer')
          THEN 1 ELSE 0 END AS decision_inputs_present
FROM evaluations e, json_each(e.payload,'$.sides') s;
-- Owner runs filtered aggregate on a recent window; avoid frequent full scans.
-- Price-only baseline is a three-way direction, not a replacement grade.
CREATE VIEW IF NOT EXISTS research_comparison AS
SELECT *, CASE WHEN price_pct IS NULL THEN NULL WHEN price_pct>=14 THEN 1 WHEN price_pct<=-14 THEN -1 ELSE 0 END AS price_only_direction,
       CASE WHEN score IS NULL THEN NULL WHEN score>=6 THEN 1 WHEN score<=-6 THEN -1 ELSE 0 END AS strategic_direction
FROM research_side_audit;
