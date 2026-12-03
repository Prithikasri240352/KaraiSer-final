"""
Disaster Relief System - Main Pipeline
======================================
Orchestrates:
1. PostgreSQL+PostGIS database setup
2. Data loading and preprocessing
3. ML red zone classification training
4. PSO routing and shelter optimization
5. Results persistence and reporting
"""
import logging
import sys
import time
from pathlib import Path
from typing import Dict, Optional

import numpy as np
import pandas as pd

# Local imports
from db.connector import PostGISConnector, DBConfig, get_connector
from ai_engine.preprocessor import FloodDataPreprocessor, PreprocessConfig, print_class_distribution
from ai_engine.model_trainer import ModelTrainer, TrainerConfig
from ai_engine.optimizers import ShelterAllocationPSO, PSOConfig
from utils.data_inspector import DatasetInspector
from utils.report_generator import ReportGenerator

# Configure logging
import io
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler('disaster_relief_pipeline.log', encoding='utf-8'),
        logging.StreamHandler(io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace'))
    ]
)
logger = logging.getLogger(__name__)


class DisasterReliefPipeline:
    """
    End-to-end ML pipeline for disaster relief system.
    """
    
    def __init__(
        self,
        db_config: Optional[DBConfig] = None,
        prep_config: Optional[PreprocessConfig] = None,
        trainer_config: Optional[TrainerConfig] = None,
        pso_config: Optional[PSOConfig] = None
    ):
        self.db_cfg = db_config or DBConfig()
        self.prep_cfg = prep_config or PreprocessConfig()
        self.trainer_cfg = trainer_config or TrainerConfig()
        self.pso_cfg = pso_config or PSOConfig()
        
        # Components
        self.pg: Optional[PostGISConnector] = None
        self.preprocessor: Optional[FloodDataPreprocessor] = None
        self.trainer: Optional[ModelTrainer] = None
        self.pso: Optional[ShelterAllocationPSO] = None
        
        # Data
        self.flood_df: Optional[pd.DataFrame] = None
        self.wfs_df: Optional[pd.DataFrame] = None
        self.X_train = None
        self.X_test = None
        self.y_train = None
        self.y_test = None
        
        # Results
        self.cv_scores = {}
        self.test_scores = {}
        self.pso_metrics = {}
        
    # ----------------------------------------------------------------------
    # Phase 1: Database Setup
    # ----------------------------------------------------------------------
    
    def setup_database(self, apply_schema: bool = True) -> bool:
        """
        Initialize PostgreSQL+PostGIS connection and apply schema.
        Returns True if successful (or if running in offline mode).
        """
        logger.info("=" * 80)
        logger.info("PHASE 1: PostgreSQL+PostGIS Setup")
        logger.info("=" * 80)
        
        try:
            self.pg = get_connector(self.db_cfg)
            
            if not self.pg.available:
                logger.warning("PostgreSQL not available — running in OFFLINE mode")
                logger.warning("Spatial features and PostGIS optimizations will be disabled")
                return True  # Continue in offline mode
            
            if apply_schema:
                schema_path = Path(__file__).parent / "db" / "schema.sql"
                if schema_path.exists():
                    success = self.pg.apply_schema(str(schema_path))
                    if success:
                        logger.info("✓ Database schema applied successfully")
                    else:
                        logger.warning("Schema apply failed — using existing schema")
                else:
                    logger.warning("Schema file not found: %s", schema_path)
            
            logger.info("✓ Database connection established")
            return True
            
        except Exception as exc:
            logger.error("Database setup failed: %s", exc)
            logger.info("Continuing in OFFLINE mode without PostGIS")
            self.pg = None
            return True
    
    # ----------------------------------------------------------------------
    # Phase 2: Data Loading & Inspection
    # ----------------------------------------------------------------------
    
    def load_and_inspect_data(self) -> bool:
        """Load CSV datasets and perform inspection."""
        logger.info("\n" + "=" * 80)
        logger.info("PHASE 2: Data Loading & Inspection")
        logger.info("=" * 80)
        
        inspector = DatasetInspector()
        
        # Load flood sensor data
        flood_path = Path("Flood-0.csv")
        if not flood_path.exists():
            logger.error("Flood-0.csv not found in current directory")
            return False
        
        # Inspect raw data first
        info, raw_df = inspector.inspect_csv(str(flood_path))
        inspector.print_report(info, raw_df)
        
        # Then load and preprocess
        self.preprocessor = FloodDataPreprocessor(self.prep_cfg, self.pg)
        self.flood_df = self.preprocessor.load_flood_sensors(str(flood_path))
        
        # Load WFS census (optional)
        wfs_path = Path("wfs-census-2026-09-29.csv")
        if wfs_path.exists():
            self.wfs_df = self.preprocessor.load_wfs_census(str(wfs_path))
        
        logger.info("✓ Data loaded: %d flood sensor records", len(self.flood_df))
        return True
    
    # ----------------------------------------------------------------------
    # Phase 3: Preprocessing & Feature Engineering
    # ----------------------------------------------------------------------
    
    def preprocess_data(self) -> bool:
        """Preprocess data with leakage prevention and spatial features."""
        logger.info("\n" + "=" * 80)
        logger.info("PHASE 3: Preprocessing & Feature Engineering")
        logger.info("=" * 80)
        
        # Prepare ML dataset
        X, y, feature_cols = self.preprocessor.prepare_ml_dataset(
            self.flood_df,
            target_col="zone_type"
        )
        
        # Train/test split (hold out 20% for final test)
        from sklearn.model_selection import train_test_split
        self.X_train, self.X_test, self.y_train, self.y_test = train_test_split(
            X, y,
            test_size=0.2,
            stratify=y,
            random_state=self.prep_cfg.random_state
        )
        
        logger.info("✓ Train set: %d samples", len(self.X_train))
        logger.info("✓ Test set:  %d samples", len(self.X_test))
        
        print_class_distribution(
            self.y_train,
            self.preprocessor.label_encoder,
            "Training Set Class Distribution"
        )
        
        return True
    
    # ----------------------------------------------------------------------
    # Phase 4: ML Model Training
    # ----------------------------------------------------------------------
    
    def train_models(self, enable_optuna: bool = True) -> bool:
        """Train all ML models with cross-validation."""
        logger.info("\n" + "=" * 80)
        logger.info("PHASE 4: ML Red Zone Classification Training")
        logger.info("=" * 80)
        
        self.trainer = ModelTrainer(self.trainer_cfg)
        
        # Build preprocessing pipeline
        pipeline = self.preprocessor.build_preprocessing_pipeline(
            self.preprocessor.numeric_cols,
            self.preprocessor.categorical_cols
        )
        
        # Transform train data
        X_train_transformed = pipeline.fit_transform(self.X_train)
        
        # Apply SMOTE if needed
        X_train_res, y_train_res = self.preprocessor.apply_smote_if_needed(
            X_train_transformed,
            self.y_train.values
        )
        
        # Train all models
        self.cv_scores = self.trainer.train_all(
            X_train_res,
            y_train_res,
            enable_tuning=enable_optuna
        )
        
        # Build ensemble
        self.trainer.build_ensemble(X_train_res, y_train_res)
        
        # Save models
        self.trainer.save_models(version="v1")
        
        logger.info("✓ Model training complete")
        return True
    
    # ----------------------------------------------------------------------
    # Phase 5: Test Set Evaluation
    # ----------------------------------------------------------------------
    
    def evaluate_models(self) -> bool:
        """Evaluate trained models on held-out test set."""
        logger.info("\n" + "=" * 80)
        logger.info("PHASE 5: Test Set Evaluation")
        logger.info("=" * 80)
        
        # Transform test data
        pipeline = self.preprocessor.build_preprocessing_pipeline(
            self.preprocessor.numeric_cols,
            self.preprocessor.categorical_cols
        )
        pipeline.fit(self.X_train)
        X_test_transformed = pipeline.transform(self.X_test)
        
        # Evaluate
        self.test_scores = self.trainer.evaluate_on_test(
            X_test_transformed,
            self.y_test.values,
            self.preprocessor.label_encoder
        )
        
        # Print results
        logger.info("\n📊 TEST SET RESULTS:")
        logger.info("─" * 80)
        for model_name, scores in self.test_scores.items():
            if "classification_report" in scores:
                logger.info(f"\n{model_name}:")
                logger.info(f"  Accuracy:  {scores['test_accuracy']:.4f}")
                logger.info(f"  F1-Macro:  {scores['test_f1_macro']:.4f}")
                logger.info(f"  ROC-AUC:   {scores['test_roc_auc']:.4f}")
        logger.info("─" * 80)
        
        return True
    
    # ----------------------------------------------------------------------
    # Phase 6: PSO Routing & Shelter Optimization
    # ----------------------------------------------------------------------
    
    def run_pso_optimization(self) -> bool:
        """Run PSO shelter allocation optimization."""
        logger.info("\n" + "=" * 80)
        logger.info("PHASE 6: PSO Routing & Shelter Optimization")
        logger.info("=" * 80)
        
        # Generate synthetic zones and shelters (for demo)
        zones = self._generate_demo_zones(n=30)
        shelters = self._generate_demo_shelters(n=10)
        
        # Initialize PSO
        self.pso = ShelterAllocationPSO(self.pso_cfg, self.pg)
        self.pso.load_zones(zones)
        self.pso.load_shelters(shelters)
        
        # Optimize
        self.pso_metrics = self.pso.optimize()
        
        # Get allocations
        allocations = self.pso.get_allocations()
        
        logger.info("\n📊 PSO OPTIMIZATION RESULTS:")
        logger.info("─" * 80)
        logger.info("Best Fitness:         %.4f", self.pso_metrics["best_fitness"])
        logger.info("Solve Time:           %.2f s", self.pso_metrics["solve_time_s"])
        logger.info("Average Distance:     %.2f km", self.pso_metrics["avg_dist_km"])
        logger.info("Shelters Used:        %d / %d", self.pso_metrics["shelters_used"], len(shelters))
        logger.info("Average Utilization:  %.1f%%", self.pso_metrics["avg_utilization"] * 100)
        logger.info("Overflow Count:       %d", self.pso_metrics["overflow_count"])
        logger.info("─" * 80)
        
        # Persist to database
        if self.pg and self.pg.available:
            self.pg.save_pso_metrics({
                "run_id": self.pso_metrics["run_id"],
                "compute_ms": self.pso_metrics["compute_time_ms"],
                "solve_s": self.pso_metrics["solve_time_s"],
                "max_hazard": self.pso_metrics["total_hazard"],
                "avg_dist": self.pso_metrics["avg_dist_km"],
                "fitness": self.pso_metrics["best_fitness"],
                "n_part": self.pso_metrics["n_particles"],
                "n_iter": self.pso_metrics["n_iterations"],
                "conv_iter": self.pso_metrics["convergence_iter"],
                "shelters": self.pso_metrics["shelters_used"],
                "total": sum(z["population"] for z in zones),
                "util_pct": self.pso_metrics["avg_utilization"] * 100,
                "overflow": self.pso_metrics["overflow_count"],
                "b_hazard": 0.0,
                "a_hazard": self.pso_metrics["total_hazard"],
                "pg_ms": self.pso_metrics.get("compute_time_ms", 0.0)
            })
            logger.info("✓ PSO metrics persisted to database")
        
        return True
    
    def _generate_demo_zones(self, n: int = 30) -> list:
        """Generate synthetic disaster zones for demo."""
        np.random.seed(self.pso_cfg.random_state)
        zones = []
        for i in range(n):
            zones.append({
                "zone_code": f"Z{i+1:02d}",
                "population": np.random.randint(100, 2000),
                "hazard_score": np.random.uniform(0.1, 0.9),
                "lon": np.random.uniform(80.1, 80.3),
                "lat": np.random.uniform(12.9, 13.1)
            })
        return zones
    
    def _generate_demo_shelters(self, n: int = 10) -> list:
        """Generate synthetic shelters for demo."""
        np.random.seed(self.pso_cfg.random_state + 1)
        shelters = []
        for i in range(n):
            shelters.append({
                "shelter_code": f"S{i+1:02d}",
                "capacity": np.random.randint(1500, 5000),
                "lon": np.random.uniform(80.1, 80.3),
                "lat": np.random.uniform(12.9, 13.1)
            })
        return shelters
    
    # ----------------------------------------------------------------------
    # Phase 7: Report Generation
    # ----------------------------------------------------------------------
    
    def generate_report(self) -> bool:
        """Generate comprehensive Before vs After report."""
        logger.info("\n" + "=" * 80)
        logger.info("PHASE 7: Report Generation")
        logger.info("=" * 80)
        
        generator = ReportGenerator()
        
        # Compile all results
        report_data = {
            "cv_scores": self.cv_scores,
            "test_scores": self.test_scores,
            "pso_metrics": self.pso_metrics,
            "config": {
                "cv_folds": self.prep_cfg.n_folds,
                "smote_enabled": self.prep_cfg.apply_smote,
                "spatial_features": self.prep_cfg.use_spatial_features,
                "optuna_trials": self.trainer_cfg.optuna_trials,
                "pso_particles": self.pso_cfg.n_particles,
                "pso_iterations": self.pso_cfg.n_iterations,
            }
        }
        
        # Generate markdown report
        report_path = generator.generate_report(report_data)
        
        logger.info("✓ Report generated: %s", report_path)
        
        # Print summary table
        generator.print_summary_table(report_data)
        
        return True
    
    # ----------------------------------------------------------------------
    # Main Execution
    # ----------------------------------------------------------------------
    
    def run(self, apply_schema: bool = False, enable_optuna: bool = False) -> bool:
        """
        Execute full pipeline.
        
        Args:
            apply_schema: If True, apply PostgreSQL schema (destructive!)
            enable_optuna: If True, run Optuna hyperparameter tuning
        """
        pipeline_start = time.time()
        
        try:
            # Phase 1: Database
            if not self.setup_database(apply_schema=apply_schema):
                logger.error("Database setup failed")
                return False
            
            # Phase 2: Data Loading
            if not self.load_and_inspect_data():
                logger.error("Data loading failed")
                return False
            
            # Phase 3: Preprocessing
            if not self.preprocess_data():
                logger.error("Preprocessing failed")
                return False
            
            # Phase 4: Training
            if not self.train_models(enable_optuna=enable_optuna):
                logger.error("Model training failed")
                return False
            
            # Phase 5: Evaluation
            if not self.evaluate_models():
                logger.error("Model evaluation failed")
                return False
            
            # Phase 6: PSO
            if not self.run_pso_optimization():
                logger.error("PSO optimization failed")
                return False
            
            # Phase 7: Report
            if not self.generate_report():
                logger.error("Report generation failed")
                return False
            
            pipeline_time = time.time() - pipeline_start
            
            logger.info("\n" + "=" * 80)
            logger.info("✓ PIPELINE COMPLETE")
            logger.info("=" * 80)
            logger.info("Total execution time: %.2f seconds", pipeline_time)
            
            return True
            
        except Exception as exc:
            logger.error("Pipeline failed: %s", exc, exc_info=True)
            return False
        
        finally:
            if self.pg:
                self.pg.close()


def main():
    """Main entry point."""
    logger.info("=" * 80)
    logger.info("   DISASTER RELIEF ML PIPELINE")
    logger.info("   PostgreSQL + PostGIS + XGBoost + PSO")
    logger.info("=" * 80)
    
    # Configuration
    db_config = DBConfig(
        host="localhost",
        port=5432,
        dbname="disaster_relief",
        user="postgres",
        password="postgres"
    )
    
    prep_config = PreprocessConfig(
        n_folds=5,
        random_state=42,
        apply_smote=True,
        use_spatial_features=False  # Disable if no PostGIS
    )
    
    trainer_config = TrainerConfig(
        cv_folds=5,
        optuna_trials=20,  # Reduced for faster demo
        enable_optuna=False  # Set True for hyperparameter tuning
    )
    
    pso_config = PSOConfig(
        n_particles=30,
        n_iterations=50,  # Reduced for faster demo
        target_utilization_min=0.75,
        target_utilization_max=0.85
    )
    
    # Run pipeline
    pipeline = DisasterReliefPipeline(
        db_config=db_config,
        prep_config=prep_config,
        trainer_config=trainer_config,
        pso_config=pso_config
    )
    
    success = pipeline.run(
        apply_schema=False,  # Set True to rebuild database
        enable_optuna=False  # Set True for hyperparameter tuning
    )
    
    sys.exit(0 if success else 1)


if __name__ == "__main__":
    main()
