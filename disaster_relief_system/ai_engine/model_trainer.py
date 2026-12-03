"""
ML Model Trainer with Anti-Overfitting & Hyperparameter Tuning
================================================================
- XGBoost, LightGBM, CatBoost, RandomForest, Calibrated SVM
- Optuna hyperparameter optimization
- Cross-validated evaluation (F1-macro, ROC-AUC, Accuracy)
- Soft voting ensemble
- Model persistence with version tracking
"""
from __future__ import annotations

import logging
import time
import pickle
from pathlib import Path
from typing import Dict, List, Optional, Tuple
from dataclasses import dataclass, field

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier, VotingClassifier
from sklearn.svm import SVC
from sklearn.calibration import CalibratedClassifierCV
from sklearn.model_selection import cross_validate
from sklearn.metrics import (
    accuracy_score, f1_score, roc_auc_score,
    classification_report, confusion_matrix
)

# Gradient boosting imports
try:
    import xgboost as xgb
    HAS_XGB = True
except ImportError:
    HAS_XGB = False

try:
    import lightgbm as lgb
    HAS_LGB = True
except ImportError:
    HAS_LGB = False

try:
    import catboost as cb
    HAS_CAT = True
except ImportError:
    HAS_CAT = False

try:
    import optuna
    HAS_OPTUNA = True
    optuna.logging.set_verbosity(optuna.logging.WARNING)
except ImportError:
    HAS_OPTUNA = False

logger = logging.getLogger(__name__)


@dataclass
class TrainerConfig:
    """Model training configuration"""
    cv_folds: int = 5
    random_state: int = 42
    scoring: str = "f1_macro"  # primary metric
    optuna_trials: int = 50
    ensemble_voting: str = "soft"  # soft or hard
    models_dir: str = "models"
    enable_optuna: bool = True


class ModelTrainer:
    """
    Multi-model trainer with hyperparameter optimization and ensembling.
    """
    
    def __init__(self, config: Optional[TrainerConfig] = None):
        self.cfg = config or TrainerConfig()
        Path(self.cfg.models_dir).mkdir(exist_ok=True, parents=True)
        
        self.models: Dict[str, any] = {}
        self.cv_scores: Dict[str, Dict] = {}
        self.best_model_name: str = ""
        self.ensemble_model = None
    
    # ----------------------------------------------------------------------
    # 1. Model Definitions (default hyperparams)
    # ----------------------------------------------------------------------
    
    def get_default_models(self, n_classes: int = 3) -> Dict[str, any]:
        """Return dictionary of baseline models."""
        models = {}
        
        if HAS_XGB:
            models["XGBoost"] = xgb.XGBClassifier(
                n_estimators=200,
                max_depth=6,
                learning_rate=0.05,
                subsample=0.8,
                colsample_bytree=0.8,
                objective="multi:softprob" if n_classes > 2 else "binary:logistic",
                eval_metric="mlogloss" if n_classes > 2 else "logloss",
                random_state=self.cfg.random_state,
                n_jobs=-1,
                verbosity=0
            )
        
        if HAS_LGB:
            models["LightGBM"] = lgb.LGBMClassifier(
                n_estimators=200,
                max_depth=6,
                learning_rate=0.05,
                subsample=0.8,
                colsample_bytree=0.8,
                objective="multiclass" if n_classes > 2 else "binary",
                num_class=n_classes if n_classes > 2 else None,
                random_state=self.cfg.random_state,
                n_jobs=-1,
                verbosity=-1
            )
        
        if HAS_CAT:
            models["CatBoost"] = cb.CatBoostClassifier(
                iterations=200,
                depth=6,
                learning_rate=0.05,
                subsample=0.8,
                random_state=self.cfg.random_state,
                verbose=False,
                thread_count=-1
            )
        
        # Random Forest
        models["RandomForest"] = RandomForestClassifier(
            n_estimators=200,
            max_depth=12,
            min_samples_split=10,
            min_samples_leaf=4,
            max_features="sqrt",
            random_state=self.cfg.random_state,
            n_jobs=-1
        )
        
        # Calibrated SVM (RBF kernel)
        base_svm = SVC(
            kernel="rbf",
            C=1.0,
            gamma="scale",
            probability=False,  # CalibratedClassifierCV handles probabilities
            random_state=self.cfg.random_state
        )
        models["SVM_RBF"] = CalibratedClassifierCV(base_svm, cv=3, method="sigmoid")
        
        logger.info("Loaded %d baseline models: %s", len(models), list(models.keys()))
        return models
    
    # ----------------------------------------------------------------------
    # 2. Optuna Hyperparameter Tuning
    # ----------------------------------------------------------------------
    
    def tune_xgboost(self, X_train, y_train) -> xgb.XGBClassifier:
        """Optuna tuning for XGBoost."""
        if not HAS_OPTUNA or not HAS_XGB:
            return self.get_default_models(len(np.unique(y_train)))["XGBoost"]
        
        def objective(trial):
            params = {
                "n_estimators": trial.suggest_int("n_estimators", 100, 500),
                "max_depth": trial.suggest_int("max_depth", 3, 10),
                "learning_rate": trial.suggest_float("learning_rate", 0.01, 0.3, log=True),
                "subsample": trial.suggest_float("subsample", 0.6, 1.0),
                "colsample_bytree": trial.suggest_float("colsample_bytree", 0.6, 1.0),
                "gamma": trial.suggest_float("gamma", 0.0, 5.0),
                "min_child_weight": trial.suggest_int("min_child_weight", 1, 10),
                "random_state": self.cfg.random_state,
                "n_jobs": -1,
                "verbosity": 0,
            }
            n_cls = len(np.unique(y_train))
            if n_cls > 2:
                params["objective"] = "multi:softprob"
                params["eval_metric"] = "mlogloss"
            else:
                params["objective"] = "binary:logistic"
                params["eval_metric"] = "logloss"
            
            model = xgb.XGBClassifier(**params)
            scores = cross_validate(model, X_train, y_train, cv=3,
                                    scoring=self.cfg.scoring, n_jobs=-1, error_score="raise")
            return scores["test_score"].mean()
        
        study = optuna.create_study(direction="maximize", study_name="XGBoost")
        study.optimize(objective, n_trials=self.cfg.optuna_trials, show_progress_bar=False)
        
        best_params = study.best_params
        best_params["random_state"] = self.cfg.random_state
        best_params["n_jobs"] = -1
        best_params["verbosity"] = 0
        
        n_cls = len(np.unique(y_train))
        if n_cls > 2:
            best_params["objective"] = "multi:softprob"
            best_params["eval_metric"] = "mlogloss"
        else:
            best_params["objective"] = "binary:logistic"
            best_params["eval_metric"] = "logloss"
        
        logger.info("XGBoost best params: %s (score=%.4f)", best_params, study.best_value)
        return xgb.XGBClassifier(**best_params)
    
    def tune_lightgbm(self, X_train, y_train) -> lgb.LGBMClassifier:
        """Optuna tuning for LightGBM."""
        if not HAS_OPTUNA or not HAS_LGB:
            return self.get_default_models(len(np.unique(y_train)))["LightGBM"]
        
        def objective(trial):
            params = {
                "n_estimators": trial.suggest_int("n_estimators", 100, 500),
                "max_depth": trial.suggest_int("max_depth", 3, 10),
                "learning_rate": trial.suggest_float("learning_rate", 0.01, 0.3, log=True),
                "subsample": trial.suggest_float("subsample", 0.6, 1.0),
                "colsample_bytree": trial.suggest_float("colsample_bytree", 0.6, 1.0),
                "num_leaves": trial.suggest_int("num_leaves", 20, 100),
                "min_child_samples": trial.suggest_int("min_child_samples", 5, 50),
                "random_state": self.cfg.random_state,
                "n_jobs": -1,
                "verbosity": -1,
            }
            n_cls = len(np.unique(y_train))
            if n_cls > 2:
                params["objective"] = "multiclass"
                params["num_class"] = n_cls
            else:
                params["objective"] = "binary"
            
            model = lgb.LGBMClassifier(**params)
            scores = cross_validate(model, X_train, y_train, cv=3,
                                    scoring=self.cfg.scoring, n_jobs=-1, error_score="raise")
            return scores["test_score"].mean()
        
        study = optuna.create_study(direction="maximize", study_name="LightGBM")
        study.optimize(objective, n_trials=self.cfg.optuna_trials, show_progress_bar=False)
        
        best_params = study.best_params
        best_params["random_state"] = self.cfg.random_state
        best_params["n_jobs"] = -1
        best_params["verbosity"] = -1
        
        n_cls = len(np.unique(y_train))
        if n_cls > 2:
            best_params["objective"] = "multiclass"
            best_params["num_class"] = n_cls
        else:
            best_params["objective"] = "binary"
        
        logger.info("LightGBM best params: %s (score=%.4f)", best_params, study.best_value)
        return lgb.LGBMClassifier(**best_params)
    
    # ----------------------------------------------------------------------
    # 3. Cross-Validated Training
    # ----------------------------------------------------------------------
    
    def train_and_evaluate(
        self,
        model_name: str,
        model: any,
        X_train: np.ndarray,
        y_train: np.ndarray
    ) -> Dict[str, float]:
        """
        Train model with CV and return metrics.
        """
        logger.info("Training %s...", model_name)
        t0 = time.time()
        
        # Cross-validate
        cv_results = cross_validate(
            model, X_train, y_train,
            cv=self.cfg.cv_folds,
            scoring=["accuracy", "f1_macro", "roc_auc_ovr"],
            n_jobs=-1,
            return_train_score=False,
            error_score="raise"
        )
        
        # Fit on full training set
        model.fit(X_train, y_train)
        
        train_time = time.time() - t0
        
        metrics = {
            "cv_accuracy_mean": cv_results["test_accuracy"].mean(),
            "cv_accuracy_std": cv_results["test_accuracy"].std(),
            "cv_f1_macro_mean": cv_results["test_f1_macro"].mean(),
            "cv_f1_macro_std": cv_results["test_f1_macro"].std(),
            "cv_roc_auc_mean": cv_results["test_roc_auc_ovr"].mean(),
            "cv_roc_auc_std": cv_results["test_roc_auc_ovr"].std(),
            "train_time_s": train_time,
        }
        
        logger.info("%s → Accuracy: %.4f (±%.4f), F1: %.4f (±%.4f), ROC-AUC: %.4f (±%.4f)",
                    model_name,
                    metrics["cv_accuracy_mean"], metrics["cv_accuracy_std"],
                    metrics["cv_f1_macro_mean"], metrics["cv_f1_macro_std"],
                    metrics["cv_roc_auc_mean"], metrics["cv_roc_auc_std"])
        
        return metrics
    
    # ----------------------------------------------------------------------
    # 4. Train All Models
    # ----------------------------------------------------------------------
    
    def train_all(
        self,
        X_train: np.ndarray,
        y_train: np.ndarray,
        enable_tuning: bool = True
    ) -> Dict[str, Dict]:
        """
        Train all available models (with optional Optuna tuning).
        Returns dict of {model_name: metrics}.
        """
        n_classes = len(np.unique(y_train))
        
        # Get baseline models
        self.models = self.get_default_models(n_classes)
        
        # Optuna tuning (if enabled)
        if enable_tuning and self.cfg.enable_optuna and HAS_OPTUNA:
            logger.info("Running Optuna hyperparameter tuning (%d trials)...", self.cfg.optuna_trials)
            if HAS_XGB:
                self.models["XGBoost"] = self.tune_xgboost(X_train, y_train)
            if HAS_LGB:
                self.models["LightGBM"] = self.tune_lightgbm(X_train, y_train)
        
        # Train and evaluate all
        for name, model in self.models.items():
            try:
                metrics = self.train_and_evaluate(name, model, X_train, y_train)
                self.cv_scores[name] = metrics
            except Exception as exc:
                logger.error("Failed to train %s: %s", name, exc)
                self.cv_scores[name] = {"error": str(exc)}
        
        # Identify best model (by primary metric)
        valid_scores = {k: v.get(f"cv_{self.cfg.scoring}_mean", 0)
                        for k, v in self.cv_scores.items() if "error" not in v}
        self.best_model_name = max(valid_scores, key=valid_scores.get) if valid_scores else ""
        
        logger.info("Best single model: %s (%.4f)", self.best_model_name,
                    valid_scores.get(self.best_model_name, 0))
        
        return self.cv_scores
    
    # ----------------------------------------------------------------------
    # 5. Ensemble (Soft Voting)
    # ----------------------------------------------------------------------
    
    def build_ensemble(self, X_train, y_train) -> VotingClassifier:
        """
        Build soft voting ensemble from trained models.
        """
        estimators = [(name, model) for name, model in self.models.items()
                      if name in self.cv_scores and "error" not in self.cv_scores[name]]
        
        if len(estimators) < 2:
            logger.warning("Not enough models for ensemble — returning best single model")
            return self.models.get(self.best_model_name)
        
        ensemble = VotingClassifier(
            estimators=estimators,
            voting=self.cfg.ensemble_voting,
            n_jobs=-1
        )
        
        logger.info("Building ensemble from %d models: %s", len(estimators),
                    [n for n, _ in estimators])
        
        ensemble.fit(X_train, y_train)
        self.ensemble_model = ensemble
        
        # Evaluate ensemble
        metrics = self.train_and_evaluate("Ensemble", ensemble, X_train, y_train)
        self.cv_scores["Ensemble"] = metrics
        
        return ensemble
    
    # ----------------------------------------------------------------------
    # 6. Test Set Evaluation
    # ----------------------------------------------------------------------
    
    def evaluate_on_test(
        self,
        X_test: np.ndarray,
        y_test: np.ndarray,
        label_encoder
    ) -> Dict[str, any]:
        """Final evaluation on held-out test set."""
        results = {}
        
        for name, model in self.models.items():
            if "error" in self.cv_scores.get(name, {}):
                continue
            
            y_pred = model.predict(X_test)
            y_proba = model.predict_proba(X_test) if hasattr(model, "predict_proba") else None
            
            acc = accuracy_score(y_test, y_pred)
            f1 = f1_score(y_test, y_pred, average="macro")
            
            roc_auc = 0.0
            if y_proba is not None:
                try:
                    roc_auc = roc_auc_score(y_test, y_proba, multi_class="ovr", average="macro")
                except:
                    pass
            
            results[name] = {
                "test_accuracy": acc,
                "test_f1_macro": f1,
                "test_roc_auc": roc_auc,
                "classification_report": classification_report(
                    y_test, y_pred,
                    target_names=label_encoder.classes_,
                    zero_division=0
                ),
                "confusion_matrix": confusion_matrix(y_test, y_pred).tolist()
            }
        
        # Ensemble
        if self.ensemble_model:
            y_pred_ens = self.ensemble_model.predict(X_test)
            y_proba_ens = self.ensemble_model.predict_proba(X_test)
            
            results["Ensemble"] = {
                "test_accuracy": accuracy_score(y_test, y_pred_ens),
                "test_f1_macro": f1_score(y_test, y_pred_ens, average="macro"),
                "test_roc_auc": roc_auc_score(y_test, y_proba_ens, multi_class="ovr", average="macro"),
                "classification_report": classification_report(
                    y_test, y_pred_ens,
                    target_names=label_encoder.classes_,
                    zero_division=0
                )
            }
        
        return results
    
    # ----------------------------------------------------------------------
    # 7. Model Persistence
    # ----------------------------------------------------------------------
    
    def save_models(self, version: str = "v1"):
        """Save all trained models to disk."""
        for name, model in self.models.items():
            path = Path(self.cfg.models_dir) / f"{name}_{version}.pkl"
            with open(path, "wb") as f:
                pickle.dump(model, f)
            logger.info("Saved %s to %s", name, path)
        
        if self.ensemble_model:
            path = Path(self.cfg.models_dir) / f"Ensemble_{version}.pkl"
            with open(path, "wb") as f:
                pickle.dump(self.ensemble_model, f)
            logger.info("Saved Ensemble to %s", path)
    
    def load_model(self, name: str, version: str = "v1"):
        """Load a saved model."""
        path = Path(self.cfg.models_dir) / f"{name}_{version}.pkl"
        with open(path, "rb") as f:
            model = pickle.load(f)
        logger.info("Loaded %s from %s", name, path)
        return model
