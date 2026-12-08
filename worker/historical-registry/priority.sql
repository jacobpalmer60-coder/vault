-- Estimates for owner planning only; never an authoritative completion marker.
CREATE VIEW IF NOT EXISTS registry_repair_candidates AS
SELECT plan_tag,season,league_key,state,full_pull,retry_after,attempts,
 CASE WHEN full_pull=1 THEN 44 ELSE
 ((fields >> 0) & 1)+((fields >> 1) & 1)+((fields >> 2) & 1)+((fields>>5)&1)+((fields>>6)&1)
 +CASE WHEN (fields&24)>0 THEN 1 ELSE 0 END
 +CASE WHEN (fields&16)>0 THEN 1 ELSE 0 END
 +((tx_mask >> 0) & 1)+((tx_mask >> 1) & 1)+((tx_mask >> 2) & 1)+((tx_mask >> 3) & 1)+((tx_mask >> 4) & 1)+((tx_mask >> 5) & 1)+((tx_mask >> 6) & 1)+((tx_mask >> 7) & 1)+((tx_mask >> 8) & 1)+((tx_mask >> 9) & 1)+((tx_mask >> 10) & 1)+((tx_mask >> 11) & 1)+((tx_mask >> 12) & 1)+((tx_mask >> 13) & 1)+((tx_mask >> 14) & 1)+((tx_mask >> 15) & 1)+((tx_mask >> 16) & 1)+((tx_mask >> 17) & 1)+((matchup_mask >> 0) & 1)+((matchup_mask >> 1) & 1)+((matchup_mask >> 2) & 1)+((matchup_mask >> 3) & 1)+((matchup_mask >> 4) & 1)+((matchup_mask >> 5) & 1)+((matchup_mask >> 6) & 1)+((matchup_mask >> 7) & 1)+((matchup_mask >> 8) & 1)+((matchup_mask >> 9) & 1)+((matchup_mask >> 10) & 1)+((matchup_mask >> 11) & 1)+((matchup_mask >> 12) & 1)+((matchup_mask >> 13) & 1)+((matchup_mask >> 14) & 1)+((matchup_mask >> 15) & 1)+((matchup_mask >> 16) & 1)
 END AS estimated_calls
FROM repair_registry
WHERE state IN ('planned','deferred');
