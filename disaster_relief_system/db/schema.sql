-- =============================================================================
-- Disaster Relief System - PostgreSQL + PostGIS Schema
-- ChennaiDSS Flood Management Database
-- =============================================================================

-- Enable PostGIS extension
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS postgis_topology;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- =============================================================================
-- DROP EXISTING TABLES (clean slate - for dev/testing)
-- =============================================================================
DROP TABLE IF EXISTS pso_routing_metrics      CASCADE;
DROP TABLE IF EXISTS shelter_allocations      CASCADE;
DROP TABLE IF EXISTS model_predictions        CASCADE;
DROP TABLE IF EXISTS sensor_readings          CASCADE;
DROP TABLE IF EXISTS routing_paths            CASCADE;
DROP TABLE IF EXISTS shelter_locations        CASCADE;
DROP TABLE IF EXISTS distribution_hubs        CASCADE;
DROP TABLE IF EXISTS disaster_zones           CASCADE;
DROP TABLE IF EXISTS wfs_layers               CASCADE;

-- =============================================================================
-- 1. WFS Layer Census (from wfs-census-2026-09-29.csv)
-- =============================================================================
CREATE TABLE wfs_layers (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    layer_name      TEXT        NOT NULL UNIQUE,
    feature_count   INTEGER,
    category        TEXT,       -- e.g. 'hydrology', 'boundary', 'sensor', 'forecast'
    is_active       BOOLEAN     DEFAULT TRUE,
    last_synced     TIMESTAMPTZ DEFAULT NOW(),
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- 2. Disaster Zones  (Red / Orange / Green classification)
-- =============================================================================
CREATE TABLE disaster_zones (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    zone_code       TEXT        NOT NULL UNIQUE,
    zone_name       TEXT        NOT NULL,
    -- PostGIS: GEOGRAPHY stores lon/lat in WGS-84; GIST index enables fast spatial ops
    geom            GEOGRAPHY(Polygon, 4326),
    centroid        GEOGRAPHY(Point, 4326),
    zone_type       TEXT        CHECK (zone_type IN ('red','orange','green','evacuation','buffer')),
    hazard_score    NUMERIC(5,3) DEFAULT 0.0,   -- 0.0 – 1.0 from ML model
    flood_depth_m   NUMERIC(6,2),
    elevation_m     NUMERIC(7,2),
    area_sqkm       NUMERIC(10,4),
    population      INTEGER,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_disaster_zones_geom    ON disaster_zones USING GIST (geom);
CREATE INDEX idx_disaster_zones_centroid ON disaster_zones USING GIST (centroid);
CREATE INDEX idx_disaster_zones_type    ON disaster_zones (zone_type);
CREATE INDEX idx_disaster_zones_hazard  ON disaster_zones (hazard_score DESC);

-- =============================================================================
-- 3. Shelter Locations
-- =============================================================================
CREATE TABLE shelter_locations (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shelter_code    TEXT        NOT NULL UNIQUE,
    shelter_name    TEXT        NOT NULL,
    location        GEOGRAPHY(Point, 4326) NOT NULL,
    -- Safe zone polygon buffer (e.g. 500 m buffer around shelter)
    safe_buffer     GEOGRAPHY(Polygon, 4326),
    ward_zone       TEXT,
    district        TEXT,
    total_capacity  INTEGER     NOT NULL DEFAULT 500,
    current_load    INTEGER     DEFAULT 0,
    is_operational  BOOLEAN     DEFAULT TRUE,
    -- Resource status
    has_water       BOOLEAN     DEFAULT FALSE,
    has_power       BOOLEAN     DEFAULT FALSE,
    has_medical     BOOLEAN     DEFAULT FALSE,
    elevation_m     NUMERIC(7,2),
    contact_number  TEXT,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT valid_capacity CHECK (current_load >= 0 AND total_capacity > 0),
    CONSTRAINT load_within_capacity CHECK (current_load <= ROUND(total_capacity * 1.1))  -- Allow 10% surge
);

CREATE INDEX idx_shelter_location   ON shelter_locations USING GIST (location);
CREATE INDEX idx_shelter_buffer     ON shelter_locations USING GIST (safe_buffer);
CREATE INDEX idx_shelter_ops        ON shelter_locations (is_operational, total_capacity);

-- =============================================================================
-- 4. Distribution Hubs (supply/logistics nodes)
-- =============================================================================
CREATE TABLE distribution_hubs (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    hub_code        TEXT        NOT NULL UNIQUE,
    hub_name        TEXT        NOT NULL,
    location        GEOGRAPHY(Point, 4326) NOT NULL,
    service_radius  GEOGRAPHY(Polygon, 4326),  -- ST_Buffer coverage zone
    hub_type        TEXT        CHECK (hub_type IN ('primary','secondary','mobile','medical')),
    capacity_units  INTEGER     DEFAULT 1000,
    current_stock   INTEGER     DEFAULT 0,
    is_active       BOOLEAN     DEFAULT TRUE,
    last_restocked  TIMESTAMPTZ,
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_hub_location   ON distribution_hubs USING GIST (location);
CREATE INDEX idx_hub_service    ON distribution_hubs USING GIST (service_radius);
CREATE INDEX idx_hub_active     ON distribution_hubs (is_active, hub_type);

-- =============================================================================
-- 5. Sensor Readings (AWLR / ARG / AWS stations — from Flood-0.csv)
-- =============================================================================
CREATE TABLE sensor_readings (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reading_date    DATE        NOT NULL,
    device_name     TEXT        NOT NULL,
    -- Zone extracted from device name (e.g. "Z 12", "Z 07")
    zone_code       TEXT,
    water_level_cm  NUMERIC(10,3),
    -- Derived flood severity
    flood_severity  TEXT        GENERATED ALWAYS AS (
        CASE
            WHEN water_level_cm IS NULL   THEN 'unknown'
            WHEN water_level_cm = 0       THEN 'dry'
            WHEN water_level_cm < 100     THEN 'low'
            WHEN water_level_cm < 300     THEN 'moderate'
            WHEN water_level_cm < 600     THEN 'high'
            ELSE                               'critical'
        END
    ) STORED,
    location        GEOGRAPHY(Point, 4326),
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_sensor_location    ON sensor_readings USING GIST (location);
CREATE INDEX idx_sensor_date        ON sensor_readings (reading_date DESC);
CREATE INDEX idx_sensor_zone        ON sensor_readings (zone_code);
CREATE INDEX idx_sensor_severity    ON sensor_readings (flood_severity);
-- Composite for time-series queries
CREATE INDEX idx_sensor_device_date ON sensor_readings (device_name, reading_date DESC);

-- =============================================================================
-- 6. ML Model Predictions
-- =============================================================================
CREATE TABLE model_predictions (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    prediction_run  TEXT        NOT NULL,   -- run ID / timestamp tag
    zone_code       TEXT,
    location        GEOGRAPHY(Point, 4326),
    -- Classifier outputs
    predicted_class TEXT        CHECK (predicted_class IN ('red','orange','green')),
    confidence_red  NUMERIC(5,4) DEFAULT 0.0,
    confidence_orange NUMERIC(5,4) DEFAULT 0.0,
    confidence_green NUMERIC(5,4) DEFAULT 0.0,
    -- Ensemble model scores
    xgb_score       NUMERIC(5,4),
    lgbm_score      NUMERIC(5,4),
    catboost_score  NUMERIC(5,4),
    rf_score        NUMERIC(5,4),
    svm_score       NUMERIC(5,4),
    ensemble_score  NUMERIC(5,4),
    -- CV metrics for this run
    cv_f1_macro     NUMERIC(5,4),
    cv_roc_auc      NUMERIC(5,4),
    cv_accuracy     NUMERIC(5,4),
    model_version   TEXT,
    predicted_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_pred_location  ON model_predictions USING GIST (location);
CREATE INDEX idx_pred_run       ON model_predictions (prediction_run);
CREATE INDEX idx_pred_class     ON model_predictions (predicted_class);

-- =============================================================================
-- 7. Routing Paths (PSO-optimized evacuation routes)
-- =============================================================================
CREATE TABLE routing_paths (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    route_id        TEXT        NOT NULL UNIQUE,
    -- Origin → Destination
    origin_zone     TEXT,
    dest_shelter_id BIGINT      REFERENCES shelter_locations(id),
    path_geom       GEOGRAPHY(LineString, 4326),
    -- PSO metrics
    total_dist_km   NUMERIC(8,3),
    estimated_time_min NUMERIC(8,2),
    hazard_score    NUMERIC(5,4),
    is_active       BOOLEAN     DEFAULT TRUE,
    priority        INTEGER     DEFAULT 5,  -- 1 = highest priority
    computed_at     TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_route_path         ON routing_paths USING GIST (path_geom);
CREATE INDEX idx_route_shelter      ON routing_paths (dest_shelter_id);
CREATE INDEX idx_route_hazard       ON routing_paths (hazard_score ASC);
CREATE INDEX idx_route_priority     ON routing_paths (priority ASC, hazard_score ASC);

-- =============================================================================
-- 8. Shelter Allocations (PSO buffer allocation results)
-- =============================================================================
CREATE TABLE shelter_allocations (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    allocation_run  TEXT        NOT NULL,
    shelter_id      BIGINT      REFERENCES shelter_locations(id),
    zone_code       TEXT,
    allocated_people INTEGER    DEFAULT 0,
    utilization_pct NUMERIC(5,2) GENERATED ALWAYS AS (
        CASE WHEN allocated_people = 0 THEN 0.0 ELSE NULL END
    ) STORED,
    pso_iteration   INTEGER,
    is_overflow     BOOLEAN     DEFAULT FALSE,
    allocated_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_alloc_run      ON shelter_allocations (allocation_run);
CREATE INDEX idx_alloc_shelter  ON shelter_allocations (shelter_id);

-- =============================================================================
-- 9. PSO Routing Metrics (performance tracking)
-- =============================================================================
CREATE TABLE pso_routing_metrics (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id          TEXT        NOT NULL,
    -- Timing
    compute_time_ms NUMERIC(10,2),
    solve_time_s    NUMERIC(10,4),
    -- Quality
    actual_max_hazard    NUMERIC(5,4),
    avg_optimal_dist_km  NUMERIC(8,3),
    best_fitness         NUMERIC(10,6),
    -- Swarm parameters
    n_particles     INTEGER,
    n_iterations    INTEGER,
    convergence_iter INTEGER,
    -- Utilization
    shelters_used   INTEGER,
    total_allocated INTEGER,
    avg_utilization_pct NUMERIC(5,2),
    overflow_count  INTEGER     DEFAULT 0,
    -- Before/After comparison
    before_hazard   NUMERIC(5,4),
    after_hazard    NUMERIC(5,4),
    hazard_reduction_pct NUMERIC(5,2) GENERATED ALWAYS AS (
        CASE WHEN before_hazard > 0
             THEN ROUND(((before_hazard - after_hazard) / before_hazard) * 100, 2)
             ELSE 0.0 END
    ) STORED,
    postgis_query_ms NUMERIC(10,2),
    recorded_at     TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_pso_run    ON pso_routing_metrics (run_id);
CREATE INDEX idx_pso_time   ON pso_routing_metrics (recorded_at DESC);

-- =============================================================================
-- HELPER VIEWS
-- =============================================================================

-- Active shelters with available capacity (safe for PSO pickup)
CREATE OR REPLACE VIEW v_available_shelters AS
SELECT
    s.id,
    s.shelter_code,
    s.shelter_name,
    ST_X(s.location::geometry)                     AS longitude,
    ST_Y(s.location::geometry)                     AS latitude,
    s.total_capacity,
    s.current_load,
    s.total_capacity - s.current_load              AS available_capacity,
    ROUND((s.current_load::NUMERIC / s.total_capacity) * 100, 2) AS utilization_pct,
    s.has_water,
    s.has_power,
    s.has_medical,
    s.elevation_m
FROM shelter_locations s
WHERE s.is_operational = TRUE
  AND s.current_load < s.total_capacity;

-- Red zones with nearest shelter (PostGIS KNN via <->)
CREATE OR REPLACE VIEW v_red_zone_nearest_shelter AS
SELECT
    dz.zone_code,
    dz.zone_name,
    dz.hazard_score,
    s.shelter_code                                   AS nearest_shelter,
    s.shelter_name,
    ST_Distance(dz.centroid, s.location)             AS dist_meters,
    s.total_capacity - s.current_load                AS available_capacity
FROM disaster_zones dz
CROSS JOIN LATERAL (
    SELECT *
    FROM shelter_locations
    WHERE is_operational = TRUE
    ORDER BY dz.centroid <-> location
    LIMIT 1
) s
WHERE dz.zone_type = 'red';

-- Latest sensor readings per device
CREATE OR REPLACE VIEW v_latest_sensor_readings AS
SELECT DISTINCT ON (device_name)
    device_name,
    zone_code,
    reading_date,
    water_level_cm,
    flood_severity,
    location
FROM sensor_readings
ORDER BY device_name, reading_date DESC;

-- =============================================================================
-- UTILITY FUNCTIONS
-- =============================================================================

-- Get shelters within safe radius of a point (for PSO constraint check)
CREATE OR REPLACE FUNCTION fn_shelters_within_radius(
    p_lon  DOUBLE PRECISION,
    p_lat  DOUBLE PRECISION,
    p_radius_m DOUBLE PRECISION DEFAULT 5000
)
RETURNS TABLE (
    shelter_id   BIGINT,
    shelter_code TEXT,
    shelter_name TEXT,
    dist_m       DOUBLE PRECISION,
    available    INTEGER
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        s.id,
        s.shelter_code,
        s.shelter_name,
        ST_Distance(s.location, ST_Point(p_lon, p_lat)::geography) AS dist_m,
        s.total_capacity - s.current_load
    FROM shelter_locations s
    WHERE s.is_operational = TRUE
      AND ST_DWithin(
            s.location,
            ST_Point(p_lon, p_lat)::geography,
            p_radius_m
          )
    ORDER BY dist_m ASC;
END;
$$ LANGUAGE plpgsql STABLE;

-- Get hub density within 5km of a point
CREATE OR REPLACE FUNCTION fn_hub_density(
    p_lon  DOUBLE PRECISION,
    p_lat  DOUBLE PRECISION,
    p_radius_m DOUBLE PRECISION DEFAULT 5000
)
RETURNS INTEGER AS $$
    SELECT COUNT(*)::INTEGER
    FROM distribution_hubs
    WHERE is_active = TRUE
      AND ST_DWithin(
            location,
            ST_Point(p_lon, p_lat)::geography,
            p_radius_m
          );
$$ LANGUAGE SQL STABLE;

-- =============================================================================
-- TRIGGER: auto-update updated_at
-- =============================================================================
CREATE OR REPLACE FUNCTION fn_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_disaster_zones_updated
    BEFORE UPDATE ON disaster_zones
    FOR EACH ROW EXECUTE FUNCTION fn_updated_at();

CREATE TRIGGER trg_shelter_updated
    BEFORE UPDATE ON shelter_locations
    FOR EACH ROW EXECUTE FUNCTION fn_updated_at();

-- =============================================================================
-- COMMENTS
-- =============================================================================
COMMENT ON TABLE disaster_zones       IS 'ML-classified flood hazard zones (Red/Orange/Green)';
COMMENT ON TABLE shelter_locations    IS 'Operational evacuation shelters with capacity tracking';
COMMENT ON TABLE distribution_hubs   IS 'Supply distribution nodes for relief operations';
COMMENT ON TABLE sensor_readings      IS 'AWLR/ARG water level readings from ChennaiDSS sensors';
COMMENT ON TABLE model_predictions    IS 'ML red zone classifier outputs per prediction run';
COMMENT ON TABLE routing_paths        IS 'PSO-optimized evacuation routing paths';
COMMENT ON TABLE shelter_allocations  IS 'PSO buffer allocation results per shelter per run';
COMMENT ON TABLE pso_routing_metrics  IS 'PSO solver performance and quality metrics per run';
COMMENT ON TABLE wfs_layers           IS 'WFS feature layer census from ChennaiDSS GeoServer';
