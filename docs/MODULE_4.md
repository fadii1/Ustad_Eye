# Module 4: AI Dropout Risk Prediction

## What runs now

A deterministic rule-based baseline. It is not a trained model and has no accuracy metrics. The UI, API and database all say so.

Inputs (only records on or before the analysis date):
- Attendance in the last 15 days, previous 15-day comparison and current absence streak.
- Quiz/test percentages in the last 60 days, trend per 30 days and count of scores below 40%.
- Fee records in the last 6 months: overdue months, consecutive unpaid months and outstanding balance ratio.

Outputs:
- Low, Medium or High risk plus a 0–1 score.
- `ok` or `limited` data sufficiency. Missing indicators are called out and are not treated as good news.
- Plain-language factors such as "Attendance fell from 91% to 68%" or "3 fee month(s) are overdue".
- Stored feature values so a result can be audited later.

## How it is made honest

- `ml_models` stores model type, training source, sample counts, metrics and artifact path.
- A database check prevents baseline rows from having accuracy metrics.
- A database check prevents synthetic scikit-learn rows from ever being active.
- `risk_predictions` is append-only for users; only the backend service role writes it.
- `latest_risk_predictions` and `student_risk_overview` are security-invoker views, so RLS still applies.
- The UI shows "Not enough data" for a low baseline result with limited records instead of presenting it as a confident Low Risk.
- The training pipeline requires at least 300 snapshots and 30 dropout outcomes by default, uses a time-based holdout and stores real held-out metrics. Its output is never activated automatically.
- Synthetic data exists only to test the training pipeline. It is marked `trained_on=synthetic`, labeled "PIPELINE TEST ONLY", and rejected by the production engine loader.

## API

- `GET /api/v1/risk/model`
- `GET /api/v1/risk/summary`
- `GET /api/v1/risk/students` with search, class, status and risk filters
- `GET /api/v1/risk/students/{id}` for latest result and history
- `POST /api/v1/risk/students/{id}/recalculate`
- `POST /api/v1/risk/recalculate` for every active student visible to the caller

## Background recalculation

From the backend folder:

```powershell
python -m app.jobs.recalculate_risk
```

This uses the same engine and service-role write path, scoped per school.

## Main files

- `ml/ustaad_ml/features.py`: leakage-safe feature windows shared by training and serving
- `ml/ustaad_ml/baseline.py`: weights, thresholds, severe signals and explanations
- `ml/ustaad_ml/train.py`: data gates, time split, calibrated candidates and model card
- `ml/ustaad_ml/trained.py` / `engine.py`: real-model loading and synthetic rejection
- `supabase/migrations/20261209000004_risk.sql`: registry, predictions and security
- `backend/app/services/risk.py`: data collection, recalculation and scoped reads
- `frontend/src/pages/risk/`, `frontend/src/components/risk/`

## Testing

- Feature tests cover time windows, late/excused rules, absence streaks, academic trend, fee status as of a date and missing indicators.
- Baseline tests cover deterministic output, thresholds, severe signals, missing data and explanation text.
- Training tests prove the data gate rejects small datasets and that synthetic models are labeled and refused by production inference.
- Database/RLS tests cover model honesty constraints, prediction write restrictions, school/class isolation and latest-prediction views.
- API and UI tests cover recalculation, history, filters, limited-data display and the absence of accuracy claims.
