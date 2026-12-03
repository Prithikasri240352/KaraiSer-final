"""
PostgreSQL + PostGIS Connector
Provides synchronous + async connection pools, spatial query helpers,
and SQLAlchemy ORM session management.
"""
from __future__ import annotations

import os
import time
import logging
from contextlib import contextmanager
from dataclasses import dataclass, field
from typing import Any, Dict, Generator, List, Optional, Tuple

import psycopg2
import psycopg2.extras
import psycopg2.pool
from sqlalchemy import create_engine, text, event
from sqlalchemy.orm import sessionmaker, Session
from sqlalchemy.pool import QueuePool
from geoalchemy2 import Geometry  # noqa: F401 — registers PostGIS types

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

@dataclass
class DBConfig:
    host:     str = field(default_factory=lambda: os.getenv("PG_HOST", "localhost"))
    port:     int = field(default_factory=lambda: int(os.getenv("PG_PORT", 5432)))
    dbname:   str = field(default_factory=lambda: os.getenv("PG_DB",   "disaster_relief"))
    user:     str = field(default_factory=lambda: os.getenv("PG_USER", "postgres"))
    password: str = field(default_factory=lambda: os.getenv("PG_PASS", "postgres"))
    pool_min: int = 2
    pool_max: int = 10

    @property
    def dsn(self) -> str:
        return (f"postgresql://{self.user}:{self.password}"
                f"@{self.host}:{self.port}/{self.dbname}")

    @property
    def psycopg2_params(self) -> dict:
        return dict(host=self.host, port=self.port, dbname=self.dbname,
                    user=self.user, password=self.password)


# ---------------------------------------------------------------------------
# Connection Manager
# ---------------------------------------------------------------------------

class PostGISConnector:
    """
    Thin wrapper around psycopg2 + SQLAlchemy providing:
    - psycopg2 connection pool for raw/fast spatial queries
    - SQLAlchemy engine + session for ORM operations
    - Helper methods for PostGIS spatial queries
    """

    def __init__(self, config: Optional[DBConfig] = None):
        self.cfg = config or DBConfig()
        self._pool: Optional[psycopg2.pool.ThreadedConnectionPool] = None
        self._engine = None
        self._SessionFactory = None
        self._available = False  # True only after successful connect

    # ------------------------------------------------------------------
    # Initialisation
    # ------------------------------------------------------------------

    def connect(self) -> bool:
        """Establish connection pool and SQLAlchemy engine."""
        try:
            # psycopg2 pool
            self._pool = psycopg2.pool.ThreadedConnectionPool(
                self.cfg.pool_min,
                self.cfg.pool_max,
                **self.cfg.psycopg2_params
            )

            # SQLAlchemy engine
            self._engine = create_engine(
                self.cfg.dsn,
                poolclass=QueuePool,
                pool_size=self.cfg.pool_min,
                max_overflow=self.cfg.pool_max - self.cfg.pool_min,
                echo=False,
            )

            @event.listens_for(self._engine, "connect")
            def on_connect(dbapi_conn, _):
                """Register hstore + uuid types on every new connection."""
                psycopg2.extras.register_uuid(dbapi_conn)

            self._SessionFactory = sessionmaker(bind=self._engine)
            self._available = True
            logger.info("PostGIS connection pool established: %s", self.cfg.dsn)
            return True

        except Exception as exc:
            logger.warning("PostGIS not available (%s) — running in offline mode.", exc)
            self._available = False
            return False

    @property
    def available(self) -> bool:
        return self._available

    def close(self):
        if self._pool:
            self._pool.closeall()
        if self._engine:
            self._engine.dispose()
        self._available = False

    # ------------------------------------------------------------------
    # psycopg2 raw access
    # ------------------------------------------------------------------

    @contextmanager
    def raw_conn(self) -> Generator:
        """Context manager for raw psycopg2 connection (auto-commit + return)."""
        if not self._available:
            raise RuntimeError("PostGIS not available")
        conn = self._pool.getconn()
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            self._pool.putconn(conn)

    @contextmanager
    def cursor(self, cursor_factory=psycopg2.extras.RealDictCursor):
        """Context manager returning a dict-cursor."""
        with self.raw_conn() as conn:
            with conn.cursor(cursor_factory=cursor_factory) as cur:
                yield cur

    # ------------------------------------------------------------------
    # SQLAlchemy ORM session
    # ------------------------------------------------------------------

    @contextmanager
    def session(self) -> Generator[Session, None, None]:
        if not self._available:
            raise RuntimeError("PostGIS not available")
        s: Session = self._SessionFactory()
        try:
            yield s
            s.commit()
        except Exception:
            s.rollback()
            raise
        finally:
            s.close()

    # ------------------------------------------------------------------
    # Spatial Query Helpers
    # ------------------------------------------------------------------

    def shelters_within_radius(
        self,
        lon: float,
        lat: float,
        radius_m: float = 5000
    ) -> Tuple[List[Dict], float]:
        """
        Return shelters within radius_m of (lon, lat).
        Uses PostGIS ST_DWithin on GEOGRAPHY for metre-accurate distance.
        Returns (rows, query_latency_ms)
        """
        if not self._available:
            return [], 0.0

        sql = """
            SELECT
                id, shelter_code, shelter_name,
                ST_X(location::geometry)              AS lon,
                ST_Y(location::geometry)              AS lat,
                total_capacity, current_load,
                total_capacity - current_load         AS available,
                ST_Distance(
                    location,
                    ST_SetSRID(ST_Point(%s, %s), 4326)::geography
                )                                     AS dist_m
            FROM shelter_locations
            WHERE is_operational = TRUE
              AND ST_DWithin(
                    location,
                    ST_SetSRID(ST_Point(%s, %s), 4326)::geography,
                    %s
                  )
            ORDER BY dist_m ASC;
        """
        t0 = time.perf_counter()
        with self.cursor() as cur:
            cur.execute(sql, (lon, lat, lon, lat, radius_m))
            rows = [dict(r) for r in cur.fetchall()]
        latency_ms = (time.perf_counter() - t0) * 1000
        return rows, latency_ms

    def nearest_hub_distance(self, lon: float, lat: float) -> Tuple[float, float]:
        """
        KNN: distance in metres to nearest active hub.
        Uses <-> (KNN index scan) for speed.
        Returns (dist_m, latency_ms).
        """
        if not self._available:
            return 999_999.0, 0.0

        sql = """
            SELECT ST_Distance(
                       location,
                       ST_SetSRID(ST_Point(%s, %s), 4326)::geography
                   ) AS dist_m
            FROM distribution_hubs
            WHERE is_active = TRUE
            ORDER BY location <-> ST_SetSRID(ST_Point(%s, %s), 4326)::geography
            LIMIT 1;
        """
        t0 = time.perf_counter()
        with self.cursor() as cur:
            cur.execute(sql, (lon, lat, lon, lat))
            row = cur.fetchone()
        latency_ms = (time.perf_counter() - t0) * 1000
        return (float(row["dist_m"]) if row else 999_999.0), latency_ms

    def hub_density_within(self, lon: float, lat: float, radius_m: float = 5000) -> int:
        """Count active hubs within radius_m (for geospatial feature engineering)."""
        if not self._available:
            return 0
        sql = """
            SELECT COUNT(*)::INT AS cnt
            FROM distribution_hubs
            WHERE is_active = TRUE
              AND ST_DWithin(location,
                             ST_SetSRID(ST_Point(%s, %s), 4326)::geography,
                             %s);
        """
        with self.cursor() as cur:
            cur.execute(sql, (lon, lat, radius_m))
            return cur.fetchone()["cnt"]

    def hazard_zone_intersects(self, lon: float, lat: float, radius_m: float = 500) -> bool:
        """Check if point (with radius) intersects any red hazard zone."""
        if not self._available:
            return False
        sql = """
            SELECT EXISTS (
                SELECT 1 FROM disaster_zones
                WHERE zone_type = 'red'
                  AND ST_DWithin(centroid,
                                 ST_SetSRID(ST_Point(%s, %s), 4326)::geography,
                                 %s)
            ) AS intersects;
        """
        with self.cursor() as cur:
            cur.execute(sql, (lon, lat, radius_m))
            return cur.fetchone()["intersects"]

    def get_distance_matrix_postgis(
        self,
        origins: List[Tuple[float, float]],
        destinations: List[Tuple[float, float]]
    ) -> Tuple[Any, float]:
        """
        Compute N×M distance matrix fully in PostGIS.
        Returns (numpy ndarray shape [N, M], latency_ms).
        """
        import numpy as np
        if not self._available or not origins or not destinations:
            n, m = len(origins), len(destinations)
            return np.full((n, m), 999_999.0), 0.0

        # Build VALUES clause
        origin_vals = ", ".join(
            f"({i}, ST_SetSRID(ST_Point({lon},{lat}),4326)::geography)"
            for i, (lon, lat) in enumerate(origins)
        )
        dest_vals = ", ".join(
            f"({j}, ST_SetSRID(ST_Point({lon},{lat}),4326)::geography)"
            for j, (lon, lat) in enumerate(destinations)
        )
        sql = f"""
            WITH o(oid, ogeom) AS (VALUES {origin_vals}),
                 d(did, dgeom) AS (VALUES {dest_vals})
            SELECT oid, did,
                   ST_Distance(ogeom, dgeom) AS dist_m
            FROM o CROSS JOIN d
            ORDER BY oid, did;
        """
        t0 = time.perf_counter()
        with self.cursor() as cur:
            cur.execute(sql)
            rows = cur.fetchall()
        latency_ms = (time.perf_counter() - t0) * 1000

        mat = np.full((len(origins), len(destinations)), 999_999.0)
        for r in rows:
            mat[r["oid"]][r["did"]] = r["dist_m"]
        return mat, latency_ms

    # ------------------------------------------------------------------
    # Write helpers
    # ------------------------------------------------------------------

    def upsert_sensor_readings(self, records: List[Dict]) -> int:
        """Bulk-insert sensor readings; returns row count inserted."""
        if not self._available or not records:
            return 0
        sql = """
            INSERT INTO sensor_readings
                (reading_date, device_name, zone_code, water_level_cm, location)
            VALUES (%(date)s, %(device)s, %(zone)s, %(wl)s,
                    ST_SetSRID(ST_Point(%(lon)s, %(lat)s), 4326)::geography)
            ON CONFLICT DO NOTHING;
        """
        with self.raw_conn() as conn:
            with conn.cursor() as cur:
                psycopg2.extras.execute_batch(cur, sql, records, page_size=500)
        return len(records)

    def save_prediction(self, record: Dict) -> bool:
        """Persist a single ML prediction row."""
        if not self._available:
            return False
        sql = text("""
            INSERT INTO model_predictions
                (prediction_run, zone_code, location, predicted_class,
                 confidence_red, confidence_orange, confidence_green,
                 xgb_score, lgbm_score, catboost_score, rf_score, svm_score,
                 ensemble_score, cv_f1_macro, cv_roc_auc, cv_accuracy, model_version)
            VALUES
                (:run, :zone, ST_SetSRID(ST_Point(:lon, :lat), 4326)::geography,
                 :cls, :c_red, :c_orange, :c_green,
                 :xgb, :lgbm, :cat, :rf, :svm,
                 :ens, :f1, :auc, :acc, :ver)
        """)
        with self.session() as s:
            s.execute(sql, record)
        return True

    def save_pso_metrics(self, record: Dict) -> bool:
        """Persist PSO run metrics."""
        if not self._available:
            return False
        sql = text("""
            INSERT INTO pso_routing_metrics
                (run_id, compute_time_ms, solve_time_s,
                 actual_max_hazard, avg_optimal_dist_km, best_fitness,
                 n_particles, n_iterations, convergence_iter,
                 shelters_used, total_allocated, avg_utilization_pct,
                 overflow_count, before_hazard, after_hazard, postgis_query_ms)
            VALUES
                (:run_id, :compute_ms, :solve_s,
                 :max_hazard, :avg_dist, :fitness,
                 :n_part, :n_iter, :conv_iter,
                 :shelters, :total, :util_pct,
                 :overflow, :b_hazard, :a_hazard, :pg_ms)
        """)
        with self.session() as s:
            s.execute(sql, record)
        return True

    # ------------------------------------------------------------------
    # Schema bootstrap
    # ------------------------------------------------------------------

    def apply_schema(self, schema_path: str = "db/schema.sql") -> bool:
        """Execute the DDL schema file against the database."""
        if not self._available:
            return False
        try:
            sql_text = open(schema_path).read()
            with self.raw_conn() as conn:
                conn.autocommit = True
                with conn.cursor() as cur:
                    cur.execute(sql_text)
            logger.info("Schema applied from %s", schema_path)
            return True
        except Exception as exc:
            logger.error("Schema apply failed: %s", exc)
            return False


# ---------------------------------------------------------------------------
# Singleton accessor
# ---------------------------------------------------------------------------

_connector: Optional[PostGISConnector] = None


def get_connector(config: Optional[DBConfig] = None) -> PostGISConnector:
    """Return the module-level singleton connector (lazy-init)."""
    global _connector
    if _connector is None or not _connector.available:
        _connector = PostGISConnector(config)
        _connector.connect()
    return _connector
