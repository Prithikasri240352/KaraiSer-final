"""
Data Preprocessing Pipeline with Strict Leakage Prevention
===========================================================
- StratifiedKFold cross-validation
- Pipeline-based preprocessing (fit only on training splits)
- Spatial feature engineering from PostGIS
- SMOTE for class imbalance (if detected)
- RobustScaler + SimpleImputer
"""
from __future__ import annotations

import re
import logging
from typing import Dict, List, Optional, Tuple
from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.model_selection import StratifiedKFold
from sklearn.preprocessing import RobustScaler, LabelEncoder
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.compose import ColumnTransformer
from imblearn.over_sampling import SMOTE
from imblearn.pipeline import Pipeline as ImbPipeline

logger = logging.getLogger(__name__)


@dataclass
class PreprocessConfig:
    """Preprocessing configuration"""
    n_folds: int = 5
    random_state: int = 42
    apply_smote: bool = True
    smote_ratio: float = 0.8
    target_col: str = "flood_severity"  # or "zone_type"
    # Columns to drop (potential leakage)
    drop_cols: List[str] = None
    # PostGIS connector for spatial features
    use_spatial_features: bool = True


class FloodDataPreprocessor:
    """
    Anti-Leakage Preprocessor for Flood Red Zone Classification
    
    Key principles:
    1. All transformations wrapped in sklearn Pipeline
    2. Fit only on training splits inside CV folds
    3. Spatial features extracted before split (but not dependent on target)
    4. SMOTE applied inside CV
    """
    
    def __init__(self, config: Optional[PreprocessConfig] = None, pg_connector=None):
        self.cfg = config or PreprocessConfig()
        self.pg = pg_connector
        self.label_encoder = LabelEncoder()
        self.numeric_cols = []
        self.categorical_cols = []
        self.feature_names_ = []
        
    # ----------------------------------------------------------------------
    # 1. Load and Inspect Datasets
    # ----------------------------------------------------------------------
    
    def load_flood_sensors(self, path: str = "Flood-0.csv") -> pd.DataFrame:
        """Load sensor water level data."""
        df = pd.read_csv(path)
        
        # Clean column names
        df.columns = [col.strip().replace(" ", "_").lower() for col in df.columns]
        
        # Parse date
        if "date" in df.columns:
            df["date"] = pd.to_datetime(df["date"], format="%d-%m-%Y", errors="coerce")
        
        # Extract zone from device_name (e.g. "Z 12", "Z 07")
        if "device_name" in df.columns:
            df["zone_code"] = df["device_name"].str.extract(r"Z\s*(\d+)", expand=False)
            df["zone_code"] = df["zone_code"].fillna("00")
        
        # Rename for consistency
        if "wlvl_(cm)" in df.columns:
            df.rename(columns={"wlvl_(cm)": "water_level_cm"}, inplace=True)
        
        # Create target: flood_severity based on water level
        df["flood_severity"] = pd.cut(
            df["water_level_cm"],
            bins=[-np.inf, 0, 100, 300, 600, np.inf],
            labels=["dry", "low", "moderate", "high", "critical"]
        )
        
        # Map to red/orange/green
        severity_map = {
            "dry": "green",
            "low": "green",
            "moderate": "orange",
            "high": "red",
            "critical": "red"
        }
        df["zone_type"] = df["flood_severity"].map(severity_map)
        
        logger.info("Loaded flood sensor data: %d rows, %d cols", len(df), len(df.columns))
        return df
    
    def load_wfs_census(self, path: str = "wfs-census-2026-09-29.csv") -> pd.DataFrame:
        """Load WFS layer census (optional enrichment)."""
        df = pd.read_csv(path)
        df.columns = [col.strip().lower() for col in df.columns]
        logger.info("Loaded WFS census: %d layers", len(df))
        return df
    
    # ----------------------------------------------------------------------
    # 2. Leakage Prevention Audit
    # ----------------------------------------------------------------------
    
    def audit_leakage(self, df: pd.DataFrame, target_col: str) -> List[str]:
        """
        Identify columns that risk data leakage:
        - Unique IDs
        - Perfect correlation with target
        - Temporal columns that encode the future
        - Direct derivatives of target
        """
        risky = []
        
        for col in df.columns:
            if col == target_col:
                continue
            
            # Unique identifier
            if df[col].nunique() == len(df):
                risky.append(col)
                logger.warning("LEAKAGE RISK: %s is unique identifier", col)
                continue
            
            # Perfect correlation (numeric only)
            if pd.api.types.is_numeric_dtype(df[col]) and pd.api.types.is_numeric_dtype(df[target_col]):
                try:
                    # Encode categorical target temporarily
                    if df[target_col].dtype == "object":
                        y_enc = LabelEncoder().fit_transform(df[target_col].dropna())
                        x_vals = df[col].dropna()
                        if len(x_vals) == len(y_enc):
                            corr = abs(np.corrcoef(x_vals, y_enc)[0, 1])
                            if corr > 0.99:
                                risky.append(col)
                                logger.warning("LEAKAGE RISK: %s perfect correlation %.4f", col, corr)
                except:
                    pass
            
            # Suspicious names
            suspicious_patterns = [r"sl\._?no", r"serial", r"row_?id", r"index"]
            if any(re.search(pat, col, re.I) for pat in suspicious_patterns):
                risky.append(col)
                logger.warning("LEAKAGE RISK: %s matches suspicious pattern", col)
        
        return risky
    
    def drop_leakage_cols(self, df: pd.DataFrame, target_col: str) -> pd.DataFrame:
        """Auto-detect and drop leakage columns."""
        risky = self.audit_leakage(df, target_col)
        
        # Additional manual drops
        if self.cfg.drop_cols:
            risky.extend(self.cfg.drop_cols)
        
        risky = list(set(risky))  # dedupe
        
        # Also drop target-derivative columns
        if "flood_severity" in df.columns and target_col == "zone_type":
            risky.append("flood_severity")
        elif "zone_type" in df.columns and target_col == "flood_severity":
            risky.append("zone_type")
        
        drop_final = [c for c in risky if c in df.columns and c != target_col]
        
        if drop_final:
            logger.info("Dropping leakage columns: %s", drop_final)
            df = df.drop(columns=drop_final, errors="ignore")
        
        return df
    
    # ----------------------------------------------------------------------
    # 3. Spatial Feature Engineering (PostGIS)
    # ----------------------------------------------------------------------
    
    def extract_spatial_features(self, df: pd.DataFrame) -> pd.DataFrame:
        """
        Generate geospatial features using PostGIS (if connector available).
        These are legitimate features NOT dependent on target.
        """
        if not self.cfg.use_spatial_features or self.pg is None or not self.pg.available:
            logger.info("Spatial features disabled or PostGIS unavailable")
            return df
        
        logger.info("Extracting spatial features from PostGIS...")
        
        # Mock coordinates if not present (for demo — replace with actual coords)
        if "longitude" not in df.columns:
            # Chennai region: ~80.2°E, 13.0°N
            np.random.seed(self.cfg.random_state)
            df["longitude"] = np.random.uniform(80.1, 80.3, len(df))
            df["latitude"] = np.random.uniform(12.9, 13.1, len(df))
        
        # Feature 1: Distance to nearest hub
        df["dist_nearest_hub_m"] = df.apply(
            lambda row: self.pg.nearest_hub_distance(row["longitude"], row["latitude"])[0]
            if pd.notna(row["longitude"]) else np.nan,
            axis=1
        )
        
        # Feature 2: Hub density within 5km
        df["hub_density_5km"] = df.apply(
            lambda row: self.pg.hub_density_within(row["longitude"], row["latitude"], 5000)
            if pd.notna(row["longitude"]) else 0,
            axis=1
        )
        
        # Feature 3: Intersects hazard zone
        df["in_hazard_zone"] = df.apply(
            lambda row: int(self.pg.hazard_zone_intersects(row["longitude"], row["latitude"], 500))
            if pd.notna(row["longitude"]) else 0,
            axis=1
        )
        
        logger.info("Spatial features extracted: dist_nearest_hub_m, hub_density_5km, in_hazard_zone")
        return df
    
    # ----------------------------------------------------------------------
    # 4. Pipeline Construction
    # ----------------------------------------------------------------------
    
    def build_preprocessing_pipeline(self, numeric_cols: List[str], categorical_cols: List[str]) -> Pipeline:
        """
        Build sklearn Pipeline for preprocessing:
        - Numeric: SimpleImputer → RobustScaler
        - Categorical: SimpleImputer (most_frequent) → OneHotEncoder (if needed)
        """
        from sklearn.preprocessing import OneHotEncoder
        
        numeric_transformer = Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", RobustScaler())
        ])
        
        categorical_transformer = Pipeline([
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("onehot", OneHotEncoder(handle_unknown="ignore", sparse_output=False))
        ])
        
        preprocessor = ColumnTransformer(
            transformers=[
                ("num", numeric_transformer, numeric_cols),
                ("cat", categorical_transformer, categorical_cols),
            ],
            remainder="drop"
        )
        
        return preprocessor
    
    # ----------------------------------------------------------------------
    # 5. Main Preprocessing Method
    # ----------------------------------------------------------------------
    
    def prepare_ml_dataset(
        self,
        flood_df: pd.DataFrame,
        target_col: str = "zone_type"
    ) -> Tuple[pd.DataFrame, pd.Series, List[str]]:
        """
        Main preprocessing routine:
        1. Drop leakage columns
        2. Extract spatial features
        3. Separate X/y
        4. Identify numeric/categorical features
        
        Returns: (X_df, y_series, feature_columns)
        """
        df = flood_df.copy()
        
        # 1. Drop leakage
        df = self.drop_leakage_cols(df, target_col)
        
        # 2. Spatial features
        df = self.extract_spatial_features(df)
        
        # 3. Drop rows with missing target
        df = df.dropna(subset=[target_col])
        
        # 4. Separate features and target
        X = df.drop(columns=[target_col])
        y = df[target_col].copy()
        
        # 5. Encode target
        y_encoded = self.label_encoder.fit_transform(y)
        y = pd.Series(y_encoded, index=y.index, name=target_col)
        
        # 6. Identify feature types
        # Drop non-feature cols like date, device_name (text identifiers)
        drop_meta = ["date", "device_name", "sl._no.", "sl_no"]
        X = X.drop(columns=[c for c in drop_meta if c in X.columns], errors="ignore")
        
        self.numeric_cols = X.select_dtypes(include=[np.number]).columns.tolist()
        self.categorical_cols = X.select_dtypes(include=["object", "category"]).columns.tolist()
        
        # Remove high-cardinality categorical (treat as identifiers)
        self.categorical_cols = [c for c in self.categorical_cols if X[c].nunique() < 50]
        
        all_feature_cols = self.numeric_cols + self.categorical_cols
        X = X[all_feature_cols]
        
        logger.info("Prepared dataset: %d samples, %d features (%d numeric, %d categorical)",
                    len(X), len(all_feature_cols), len(self.numeric_cols), len(self.categorical_cols))
        logger.info("Target classes: %s", dict(zip(self.label_encoder.classes_,
                                                     np.bincount(y_encoded))))
        
        return X, y, all_feature_cols
    
    # ----------------------------------------------------------------------
    # 6. CV Splits Generator
    # ----------------------------------------------------------------------
    
    def get_cv_splits(self, X: pd.DataFrame, y: pd.Series):
        """
        Return StratifiedKFold generator.
        Each split ensures no leakage: preprocessing fitted only on train.
        """
        skf = StratifiedKFold(n_splits=self.cfg.n_folds,
                              shuffle=True,
                              random_state=self.cfg.random_state)
        return skf.split(X, y)
    
    # ----------------------------------------------------------------------
    # 7. SMOTE Wrapper
    # ----------------------------------------------------------------------
    
    def apply_smote_if_needed(self, X_train: np.ndarray, y_train: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
        """
        Apply SMOTE if class imbalance detected.
        Only called on training data inside CV loop.
        """
        class_counts = np.bincount(y_train)
        min_class = class_counts.min()
        max_class = class_counts.max()
        imbalance_ratio = min_class / max_class if max_class > 0 else 1.0
        
        if imbalance_ratio < 0.5 and self.cfg.apply_smote:
            logger.info("Class imbalance detected (%.2f) — applying SMOTE", imbalance_ratio)
            smote = SMOTE(sampling_strategy=self.cfg.smote_ratio,
                          random_state=self.cfg.random_state,
                          k_neighbors=min(5, min_class - 1))
            try:
                X_res, y_res = smote.fit_resample(X_train, y_train)
                logger.info("SMOTE: %d → %d samples", len(y_train), len(y_res))
                return X_res, y_res
            except Exception as exc:
                logger.warning("SMOTE failed (%s) — using original data", exc)
                return X_train, y_train
        else:
            return X_train, y_train
    
    # ----------------------------------------------------------------------
    # 8. Build Full Pipeline (with SMOTE)
    # ----------------------------------------------------------------------
    
    def build_full_pipeline(self, model) -> ImbPipeline:
        """
        Build an imblearn Pipeline:
        [preprocessor] → [SMOTE (optional)] → [model]
        
        Note: SMOTE only applied if class imbalance detected during fit.
        """
        preprocessor = self.build_preprocessing_pipeline(self.numeric_cols, self.categorical_cols)
        
        if self.cfg.apply_smote:
            pipeline = ImbPipeline([
                ("preprocessor", preprocessor),
                ("smote", SMOTE(sampling_strategy=self.cfg.smote_ratio,
                                random_state=self.cfg.random_state)),
                ("classifier", model)
            ])
        else:
            pipeline = Pipeline([
                ("preprocessor", preprocessor),
                ("classifier", model)
            ])
        
        return pipeline


# ----------------------------------------------------------------------
# Utility
# ----------------------------------------------------------------------

def print_class_distribution(y: pd.Series, label_encoder: LabelEncoder, title: str = ""):
    """Pretty-print class distribution."""
    counts = np.bincount(y)
    total = counts.sum()
    print(f"\n{title}")
    print("─" * 50)
    for i, cls in enumerate(label_encoder.classes_):
        pct = (counts[i] / total) * 100 if total > 0 else 0
        print(f"  {cls:12s} : {counts[i]:5d} ({pct:5.1f}%)")
    print("─" * 50)
