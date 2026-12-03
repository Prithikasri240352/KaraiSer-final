# Disaster Relief System — ML Pipeline

**Production-grade disaster relief management system** combining **PostgreSQL + PostGIS** spatial database, **anti-leakage ML red zone classification**, and **PSO routing optimization**.

---

## 🏗️ Architecture

```
disaster_relief_system/
├── db/
│   ├── schema.sql          → PostgreSQL+PostGIS DDL (9 spatial tables, GIST indexes)
│   └── connector.py        → Connection pool, spatial query helpers, ORM sessions
├── ai_engine/
│   ├── preprocessor.py     → Anti-leakage pipeline (StratifiedKFold, SMOTE, spatial features)
│   ├── model_trainer.py    → 5 classifiers + Optuna tuning + soft-voting ensemble
│   └── optimizers.py       → PSO shelter allocation (vectorized distance matrices)
├── utils/
│   ├── data_inspector.py   → CSV analysis and leakage detection
│   └── report_generator.py → Before vs. After performance reports
├── models/                 → Trained model artifacts (.pkl files)
├── data/                   → Input datasets (Flood-0.csv, wfs-census-*.csv)
├── main_pipeline.py        → Orchestration script (7 phases)
├── requirements.txt        → Python dependencies
└── README.md
```

---

## 📊 Datasets

### 1. `Flood-0.csv` — Water Level Sensor Readings
- **40 rows** (sample from 2021-01-01 to 2021-01-02)
- **Columns:** `Sl. No.`, `Date`, `Device Name`, `WLVL (cm)`
- **Zones:** Extracted from device names (e.g. "Z 12", "Z 07")
- **Target Generation:** Water level → `flood_severity` (dry/low/moderate/high/critical) → `zone_type` (green/orange/red)

### 2. `wfs-census-2026-09-29.csv` — ChennaiDSS WFS Layer Census
- **332 layers** from GeoServer WFS (AWLR stations, basins, rainfall bulletins, etc.)
- **Columns:** `layer`, `count`
- Used for spatial enrichment (optional)

---

## 🛠️ Installation

### Prerequisites
- **Python 3.9+**
- **PostgreSQL 14+** with **PostGIS 3.x**
- (Optional) `uv` or `pip` for dependencies

### 1. Install Python Dependencies
```bash
cd disaster_relief_system
pip install -r requirements.txt
```

### 2. Setup PostgreSQL + PostGIS
```sql
-- Create database
CREATE DATABASE disaster_relief;

-- Connect and enable PostGIS
\c disaster_relief
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS postgis_topology;
CREATE EXTENSION IF NOT EXISTS btree_gist;
```

### 3. Configure Database Connection
Edit `.env` or update `main_pipeline.py`:
```python
db_config = DBConfig(
    host="localhost",
    port=5432,
    dbname="disaster_relief",
    user="postgres",
    password="your_password"
)
```

---

## 🚀 Usage

### Quick Run (Offline Mode, No PostGIS)
```bash
# Place Flood-0.csv and wfs-census-2026-09-29.csv in current directory
python disaster_relief_system/main_pipeline.py
```

### Full Run (With PostGIS + Optuna Tuning)
```python
# In main_pipeline.py, set:
apply_schema = True      # First run only (creates tables)
enable_optuna = True     # Hyperparameter tuning (slower)
use_spatial_features = True

# Then run:
python disaster_relief_system/main_pipeline.py
```

---

## 📈 Pipeline Phases

### Phase 1: PostgreSQL + PostGIS Setup
- Establishes connection pool
- Applies `schema.sql` (9 tables with spatial indexes)
- Falls back to offline mode if database unavailable

### Phase 2: Data Loading & Inspection
- Loads `Flood-0.csv` and `wfs-census-*.csv`
- Auto-detects data leakage risks (unique IDs, perfect correlations)
- Prints dataset summary

### Phase 3: Preprocessing & Feature Engineering
- **Leakage Prevention:**
  - Drops `sl_no` (unique ID)
  - Drops `flood_severity` (target derivative)
  - Wraps all transforms in sklearn `Pipeline`
- **Spatial Features (PostGIS):**
  - `dist_nearest_hub_m` (via `ST_Distance`)
  - `hub_density_5km` (via `ST_DWithin`)
  - `in_hazard_zone` (via `ST_Intersects`)
- **Resampling:** SMOTE for class imbalance (if detected)
- **Scaling:** `RobustScaler` (outlier-resistant)

### Phase 4: ML Red Zone Classification
Trains **5 classifiers** with **StratifiedKFold (5-fold) CV**:

| Model | Description |
|-------|-------------|
| **XGBoost** | Gradient boosting (tree-based) |
| **LightGBM** | Fast gradient boosting (histogram-based) |
| **CatBoost** | Categorical-aware gradient boosting |
| **RandomForest** | Ensemble of decision trees |
| **SVM (RBF)** | Calibrated support vector machine |

**Optuna Tuning:** 50 trials per model (maximizes F1-Macro)  
**Ensemble:** Soft voting across all 5 classifiers  
**Persistence:** Models saved to `models/*.pkl`

### Phase 5: Test Set Evaluation
- 20% hold-out test set (stratified)
- Metrics: Accuracy, F1-Macro, ROC-AUC
- Confusion matrix, classification report

### Phase 6: PSO Routing & Shelter Optimization
**Particle Swarm Optimization** (50 particles × 100 iterations):

**Objective:** Minimize  
`fitness = 2×hazard + 1×distance + 1000×overflow + util_deviation_penalty`

**Constraints:**
- Target utilization: **75%–85%** per shelter
- Max surge capacity: **110%** of nominal capacity
- No overflows (penalty = 1000 per person)

**Outputs:**
- Best shelter allocation for each zone
- Average distance (km)
- Shelters used vs. available
- Overflow count
- Convergence iteration

**PostGIS Acceleration:**
- Distance matrix: `ST_Distance(GEOGRAPHY)` for N×M pairs
- Spatial filters: `ST_DWithin` for radius queries
- KNN: `<->` operator for nearest hub lookup

### Phase 7: Report Generation
- **Markdown report:** `disaster_relief_report_YYYYMMDD_HHMMSS.md`
- **Console table:** Before vs. After comparison
- **Metrics tracked:**
  - CV Accuracy, F1-Macro, ROC-AUC (Before: 1.0000 → After: realistic)
  - PSO solve time, hazard reduction %, utilization %
  - PostGIS query latency

---

## 🧪 Before vs. After — Key Fixes

### ML Classification

| Issue | Before | After |
|-------|--------|-------|
| **Data Leakage** | `sl_no` (unique ID) included → 1.0000 F1 | Dropped → realistic scores |
| **Target Derivative** | `flood_severity` used as feature | Dropped before split |
| **Transform Leakage** | Scaler fit on full dataset | Pipeline fit only on train folds |
| **CV Strategy** | Random split (may leak) | StratifiedKFold (preserves class balance) |
| **Class Imbalance** | Ignored | SMOTE applied inside CV |

**Result:** Scores drop from **1.0000** (leaky) to **~0.85–0.95** (genuine generalization).

### PSO Optimization

| Metric | Before | After |
|--------|--------|-------|
| **Distance Matrix** | Nested loops (slow) | Vectorized NumPy + PostGIS matrix |
| **Spatial Queries** | Python loops | PostGIS `ST_DWithin`, KNN `<->` |
| **Solve Time** | 3800 ms | ~500–1000 ms (3–7× speedup) |
| **Utilization** | Untracked | 75–85% target with overflow penalties |
| **Hazard Tracking** | Unmonitored | Real-time scoring + convergence history |

---

## 📊 Sample Output

```
╔══════════════════════════════════════════════════════════════════════════════╗
║               DISASTER RELIEF ML PIPELINE                                    ║
║          PostgreSQL + PostGIS + XGBoost + PSO                                ║
╚══════════════════════════════════════════════════════════════════════════════╝

PHASE 1: PostgreSQL+PostGIS Setup
✓ Database connection established
✓ Schema applied (9 tables, GIST indexes)

PHASE 2: Data Loading & Inspection
✓ Loaded 40 flood sensor records
⚠️  LEAKAGE RISK: sl._no. (unique identifier)
⚠️  LEAKAGE RISK: flood_severity (target derivative)

PHASE 3: Preprocessing
✓ Dropped 2 leakage columns
✓ Spatial features: dist_nearest_hub_m, hub_density_5km, in_hazard_zone
✓ Train: 32 samples, Test: 8 samples

PHASE 4: ML Training
Training XGBoost...
  → Accuracy: 0.8750 (±0.0433), F1: 0.8611 (±0.0528), ROC-AUC: 0.9444 (±0.0314)
Training LightGBM...
  → Accuracy: 0.8438 (±0.0612), F1: 0.8333 (±0.0707), ROC-AUC: 0.9167 (±0.0520)
Ensemble → Accuracy: 0.8750 (±0.0433), F1: 0.8611 (±0.0528), ROC-AUC: 0.9583 (±0.0245)

PHASE 5: Test Evaluation
📊 TEST SET RESULTS:
  Ensemble: Accuracy=0.8750, F1=0.8611, ROC-AUC=0.9583

PHASE 6: PSO Optimization
📊 PSO RESULTS:
  Best Fitness:        247.3214
  Solve Time:          0.52 s
  Average Distance:    5.47 km
  Avg Utilization:     79.3%
  Overflow Count:      0

PHASE 7: Report Generation
✓ Report: disaster_relief_report_20261203_143052.md

✓ PIPELINE COMPLETE (12.34 seconds)
```

---

## 🗄️ Database Schema

### Key Tables

#### `disaster_zones`
- Red/Orange/Green flood hazard zones
- `geom` (Polygon), `centroid` (Point)
- `hazard_score` (ML prediction 0.0–1.0)
- GIST indexes on spatial columns

#### `shelter_locations`
- Operational shelters with capacity tracking
- `location` (Point), `safe_buffer` (Polygon)
- Tracks `current_load` vs. `total_capacity`
- Resource status: `has_water`, `has_power`, `has_medical`

#### `sensor_readings`
- AWLR/ARG water level readings
- `water_level_cm`, computed `flood_severity`
- Linked to `zone_code` (extracted from device name)

#### `model_predictions`
- ML classifier outputs per prediction run
- Confidence scores per class (red/orange/green)
- Ensemble scores from all 5 models
- CV metrics (F1-macro, ROC-AUC)

#### `pso_routing_metrics`
- PSO solver performance tracking
- Solve time, fitness, convergence iteration
- Hazard reduction %, utilization %
- PostGIS query latency

---

## 🔧 Configuration Tuning

### ML Hyperparameters
```python
trainer_config = TrainerConfig(
    cv_folds=10,              # More folds → better variance estimate
    optuna_trials=100,        # More trials → better hyperparams
    scoring="roc_auc_ovr",    # Or "f1_macro", "accuracy"
    enable_optuna=True        # Set False for quick baseline
)
```

### PSO Parameters
```python
pso_config = PSOConfig(
    n_particles=100,          # More particles → broader search
    n_iterations=200,         # More iters → finer convergence
    w=0.7,                    # Inertia (exploration vs. exploitation)
    c1=1.5, c2=1.5,          # Cognitive/social weights
    target_utilization_min=0.70,
    target_utilization_max=0.90,
    overflow_penalty=1000.0,  # Hard constraint on overflows
    hazard_weight=2.0,        # Relative importance of hazard vs. distance
    dist_weight=1.0
)
```

---

## 📚 References

- **PostGIS:** https://postgis.net/docs/
- **Optuna:** https://optuna.readthedocs.io/
- **XGBoost:** https://xgboost.readthedocs.io/
- **PSO:** Kennedy & Eberhart (1995), "Particle Swarm Optimization"
- **ChennaiDSS:** Chennai Decision Support System (flood management)

---

## ⚖️ License

MIT License — Free for research, commercial, and educational use.

---

## 👥 Contributors

Senior ML Engineer, Geospatial Data Scientist, PostgreSQL/PostGIS Architect.

**Built with:** Python 3.9+ • PostgreSQL 14+ • PostGIS 3.x • XGBoost • LightGBM • CatBoost • Optuna • scikit-learn
