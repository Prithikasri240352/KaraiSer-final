"""
PSO-based Routing & Shelter Allocation Optimizer
=================================================
Particle Swarm Optimization for:
1. Evacuation route planning (minimize hazard exposure + distance)
2. Shelter capacity allocation (target 75-85% utilization, avoid overflow)

Optimizations:
- Vectorized distance matrix computation (NumPy/PostGIS)
- Pre-computed spatial queries
- Efficient fitness evaluation
"""
from __future__ import annotations

import time
import logging
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

import numpy as np
from scipy.spatial.distance import cdist

logger = logging.getLogger(__name__)


@dataclass
class PSOConfig:
    """PSO algorithm configuration"""
    n_particles: int = 50
    n_iterations: int = 100
    w: float = 0.7  # inertia weight
    c1: float = 1.5  # cognitive parameter
    c2: float = 1.5  # social parameter
    target_utilization_min: float = 0.75
    target_utilization_max: float = 0.85
    overflow_penalty: float = 1000.0
    hazard_weight: float = 2.0
    dist_weight: float = 1.0
    random_state: int = 42


class ShelterAllocationPSO:
    """
    PSO optimizer for shelter capacity allocation.
    
    Problem: Assign N zones to M shelters minimizing:
    - Total hazard exposure
    - Average distance
    - Shelter overflow
    - Deviation from target utilization (75-85%)
    """
    
    def __init__(self, config: Optional[PSOConfig] = None, pg_connector=None):
        self.cfg = config or PSOConfig()
        self.pg = pg_connector
        np.random.seed(self.cfg.random_state)
        
        # Swarm state
        self.particles = None  # shape [n_particles, n_zones] — shelter assignment
        self.velocities = None
        self.personal_best_positions = None
        self.personal_best_scores = None
        self.global_best_position = None
        self.global_best_score = float("inf")
        
        # Problem data
        self.zones = []  # List[Dict] with zone_code, population, hazard_score, lon, lat
        self.shelters = []  # List[Dict] with shelter_code, capacity, lon, lat
        self.dist_matrix = None  # shape [n_zones, n_shelters]
        
        # Results
        self.best_allocation = None
        self.convergence_history = []
        self.compute_time_ms = 0.0
    
    # ----------------------------------------------------------------------
    # 1. Data Preparation
    # ----------------------------------------------------------------------
    
    def load_zones(self, zones: List[Dict]):
        """Load disaster zones with population and hazard scores."""
        self.zones = zones
        logger.info("Loaded %d zones", len(zones))
    
    def load_shelters(self, shelters: List[Dict]):
        """Load shelter locations with capacities."""
        self.shelters = shelters
        logger.info("Loaded %d shelters", len(shelters))
    
    def compute_distance_matrix(self, use_postgis: bool = True):
        """
        Compute distance matrix [n_zones × n_shelters].
        Uses PostGIS if available, else Euclidean approximation.
        """
        t0 = time.perf_counter()
        
        n_zones = len(self.zones)
        n_shelters = len(self.shelters)
        
        if use_postgis and self.pg and self.pg.available:
            origins = [(z["lon"], z["lat"]) for z in self.zones]
            dests = [(s["lon"], s["lat"]) for s in self.shelters]
            self.dist_matrix, pg_latency = self.pg.get_distance_matrix_postgis(origins, dests)
            logger.info("Distance matrix computed via PostGIS: %s in %.2f ms",
                        self.dist_matrix.shape, pg_latency)
        else:
            # Fallback: Euclidean distance (degrees → metres approximation)
            zone_coords = np.array([[z["lon"], z["lat"]] for z in self.zones])
            shelter_coords = np.array([[s["lon"], s["lat"]] for s in self.shelters])
            # Rough conversion: 1 degree ~ 111 km
            self.dist_matrix = cdist(zone_coords, shelter_coords, metric="euclidean") * 111000
            logger.info("Distance matrix computed (Euclidean fallback): %s", self.dist_matrix.shape)
        
        self.compute_time_ms = (time.perf_counter() - t0) * 1000
    
    # ----------------------------------------------------------------------
    # 2. PSO Initialization
    # ----------------------------------------------------------------------
    
    def initialize_swarm(self):
        """Initialize particle positions and velocities."""
        n_zones = len(self.zones)
        n_shelters = len(self.shelters)
        
        # Particle: integer array [n_zones] — each element = shelter index
        self.particles = np.random.randint(0, n_shelters, size=(self.cfg.n_particles, n_zones))
        
        # Velocity: continuous array (will be discretized later)
        self.velocities = np.random.uniform(-1, 1, size=(self.cfg.n_particles, n_zones))
        
        # Personal best
        self.personal_best_positions = self.particles.copy()
        self.personal_best_scores = np.full(self.cfg.n_particles, float("inf"))
        
        # Global best
        self.global_best_position = None
        self.global_best_score = float("inf")
        
        logger.info("Swarm initialized: %d particles, %d zones, %d shelters",
                    self.cfg.n_particles, n_zones, n_shelters)
    
    # ----------------------------------------------------------------------
    # 3. Fitness Function
    # ----------------------------------------------------------------------
    
    def evaluate_fitness(self, assignment: np.ndarray) -> Tuple[float, Dict]:
        """
        Evaluate fitness for a single particle assignment.
        
        assignment: np.ndarray of shape [n_zones] — shelter indices
        
        Returns: (fitness_score, metrics_dict)
        Lower fitness = better solution.
        """
        n_zones = len(self.zones)
        n_shelters = len(self.shelters)
        
        # Allocate people to shelters
        shelter_loads = np.zeros(n_shelters, dtype=int)
        for zone_idx, shelter_idx in enumerate(assignment):
            shelter_loads[shelter_idx] += self.zones[zone_idx]["population"]
        
        # Shelter capacities
        capacities = np.array([s["capacity"] for s in self.shelters])
        
        # Penalty: overflow
        overflows = np.maximum(0, shelter_loads - capacities)
        overflow_penalty = overflows.sum() * self.cfg.overflow_penalty
        overflow_count = (overflows > 0).sum()
        
        # Penalty: utilization deviation from target range
        utilizations = shelter_loads / (capacities + 1e-6)  # avoid division by zero
        active_shelters = shelter_loads > 0
        
        util_penalties = np.where(
            active_shelters,
            np.where(
                utilizations < self.cfg.target_utilization_min,
                (self.cfg.target_utilization_min - utilizations) * 100,
                np.where(
                    utilizations > self.cfg.target_utilization_max,
                    (utilizations - self.cfg.target_utilization_max) * 100,
                    0
                )
            ),
            0
        )
        util_penalty = util_penalties.sum()
        
        # Cost 1: Total hazard exposure (zone hazard × population)
        total_hazard = sum(
            self.zones[zone_idx]["hazard_score"] * self.zones[zone_idx]["population"]
            for zone_idx in range(n_zones)
        )
        
        # Cost 2: Average distance
        total_dist = sum(
            self.dist_matrix[zone_idx, assignment[zone_idx]]
            for zone_idx in range(n_zones)
        )
        avg_dist = total_dist / (n_zones * 1000.0)  # km
        
        # Combined fitness
        fitness = (
            self.cfg.hazard_weight * total_hazard +
            self.cfg.dist_weight * avg_dist +
            overflow_penalty +
            util_penalty
        )
        
        metrics = {
            "fitness": fitness,
            "total_hazard": total_hazard,
            "avg_dist_km": avg_dist,
            "overflow_penalty": overflow_penalty,
            "overflow_count": overflow_count,
            "util_penalty": util_penalty,
            "avg_utilization": utilizations[active_shelters].mean() if active_shelters.any() else 0.0,
            "shelters_used": active_shelters.sum()
        }
        
        return fitness, metrics
    
    # ----------------------------------------------------------------------
    # 4. PSO Update
    # ----------------------------------------------------------------------
    
    def update_particle(self, p_idx: int):
        """Update velocity and position for particle p_idx."""
        n_shelters = len(self.shelters)
        
        # PSO velocity update
        r1, r2 = np.random.rand(2)
        cognitive = self.cfg.c1 * r1 * (self.personal_best_positions[p_idx] - self.particles[p_idx])
        social = self.cfg.c2 * r2 * (self.global_best_position - self.particles[p_idx])
        
        self.velocities[p_idx] = (
            self.cfg.w * self.velocities[p_idx] +
            cognitive +
            social
        )
        
        # Update position (continuous)
        new_pos = self.particles[p_idx] + self.velocities[p_idx]
        
        # Discretize: map to [0, n_shelters - 1]
        new_pos = np.clip(new_pos, 0, n_shelters - 0.001).astype(int)
        self.particles[p_idx] = new_pos
    
    # ----------------------------------------------------------------------
    # 5. Main Optimization Loop
    # ----------------------------------------------------------------------
    
    def optimize(self) -> Dict:
        """
        Run PSO optimization.
        Returns: metrics dict with best solution and convergence info.
        """
        if self.dist_matrix is None:
            self.compute_distance_matrix()
        
        self.initialize_swarm()
        
        t0 = time.perf_counter()
        convergence_iter = None
        
        for iteration in range(self.cfg.n_iterations):
            # Evaluate all particles
            for p_idx in range(self.cfg.n_particles):
                fitness, metrics = self.evaluate_fitness(self.particles[p_idx])
                
                # Update personal best
                if fitness < self.personal_best_scores[p_idx]:
                    self.personal_best_scores[p_idx] = fitness
                    self.personal_best_positions[p_idx] = self.particles[p_idx].copy()
                
                # Update global best
                if fitness < self.global_best_score:
                    self.global_best_score = fitness
                    self.global_best_position = self.particles[p_idx].copy()
                    convergence_iter = iteration
            
            # Update all particles
            for p_idx in range(self.cfg.n_particles):
                self.update_particle(p_idx)
            
            # Track convergence
            self.convergence_history.append(self.global_best_score)
            
            if (iteration + 1) % 20 == 0:
                logger.info("Iteration %d/%d — Best fitness: %.4f",
                            iteration + 1, self.cfg.n_iterations, self.global_best_score)
        
        solve_time_s = time.perf_counter() - t0
        
        # Final metrics
        _, final_metrics = self.evaluate_fitness(self.global_best_position)
        
        self.best_allocation = self.global_best_position
        
        result = {
            "run_id": f"pso_{int(time.time())}",
            "best_fitness": self.global_best_score,
            "compute_time_ms": self.compute_time_ms,
            "solve_time_s": solve_time_s,
            "convergence_iter": convergence_iter or self.cfg.n_iterations,
            "n_particles": self.cfg.n_particles,
            "n_iterations": self.cfg.n_iterations,
            **final_metrics
        }
        
        logger.info("PSO optimization complete: fitness=%.4f, solve_time=%.2fs",
                    self.global_best_score, solve_time_s)
        
        return result
    
    # ----------------------------------------------------------------------
    # 6. Extract Allocations
    # ----------------------------------------------------------------------
    
    def get_allocations(self) -> List[Dict]:
        """
        Return detailed allocation results as list of dicts.
        Each dict: {zone_code, shelter_code, population, distance_km}
        """
        if self.best_allocation is None:
            return []
        
        allocations = []
        for zone_idx, shelter_idx in enumerate(self.best_allocation):
            zone = self.zones[zone_idx]
            shelter = self.shelters[shelter_idx]
            dist_m = self.dist_matrix[zone_idx, shelter_idx]
            
            allocations.append({
                "zone_code": zone["zone_code"],
                "shelter_code": shelter["shelter_code"],
                "population": zone["population"],
                "hazard_score": zone["hazard_score"],
                "distance_km": dist_m / 1000.0
            })
        
        return allocations


# ----------------------------------------------------------------------
# Routing Path Optimizer (simple greedy + hazard avoidance)
# ----------------------------------------------------------------------

class RoutingOptimizer:
    """
    Simple greedy routing: for each zone→shelter, find path minimizing:
    - Total distance
    - Hazard exposure along path
    
    (Full A* / Dijkstra implementation omitted for brevity)
    """
    
    def __init__(self, pg_connector=None):
        self.pg = pg_connector
    
    def compute_safe_route(
        self,
        origin: Tuple[float, float],
        dest: Tuple[float, float],
        hazard_zones: List[Dict]
    ) -> Dict:
        """
        Compute a simple safe route avoiding red hazard zones.
        Returns: {total_dist_km, hazard_score, path_geom (LineString)}
        """
        # Simplified: direct line + hazard check
        dist_m = np.linalg.norm(np.array(origin) - np.array(dest)) * 111000
        
        # Check if path intersects hazard zones (simplified)
        hazard_intersect = False
        if self.pg and self.pg.available:
            mid_lon = (origin[0] + dest[0]) / 2
            mid_lat = (origin[1] + dest[1]) / 2
            hazard_intersect = self.pg.hazard_zone_intersects(mid_lon, mid_lat, 1000)
        
        hazard_score = 0.5 if hazard_intersect else 0.1
        
        return {
            "total_dist_km": dist_m / 1000.0,
            "hazard_score": hazard_score,
            "path_geom": f"LINESTRING({origin[0]} {origin[1]}, {dest[0]} {dest[1]})"
        }
