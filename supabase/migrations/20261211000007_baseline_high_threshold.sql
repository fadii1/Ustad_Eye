-- Baseline risk: High now starts at 0.80 (was 0.65) so borderline students show as Medium.
-- Severe signals (attendance below 60%, 5 absences in a row, average below 40%,
-- 3 overdue fee months) still force High. Keeps the registry in step with the code.
update public.ml_models
set config = jsonb_set(config, '{level_thresholds,high}', '0.80'::jsonb)
where model_type = 'baseline_rules' and trained_on = 'none';
