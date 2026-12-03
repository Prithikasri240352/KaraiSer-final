"""
Module 5: Priority Shelter Allocation Engine
=============================================
Algorithm: Constraint-based Greedy Allocation with Weighted Priority Scoring.

Priority Formula:
    Score = w1*Vulnerability + w2*Hazard_Risk + w3*Norm(Family_Size) + w4*Norm(Wait_Time)

Constraint: Allocate only if shelter.available_beds >= family.family_size

Extensibility: OptimizerInterface for ILP / Genetic Algorithm Phase-3 integration.
"""
from __future__ import annotations

import logging
import math
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from offline_relief.core.types import Shelter, PRIORITY_WEIGHTS

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Data models
# ---------------------------------------------------------------------------

@dataclass
class AllocationRequest:
    family_id:          str
    family_size:        int
    vulnerability_score: float   # 0.0 – 1.0
    hazard_risk:         float   # 0.0 – 1.0
    requested_at:        float = field(default_factory=time.time)
    preferred_zone:      Optional[str] = None
    notes:               str = ""


@dataclass
class AllocationResult:
    success:    bool
    family_id:  str
    shelter_id: Optional[str] = None
    shelter_name: Optional[str] = None
    priority_score: float = 0.0
    reason:     str = ""
    allocated_at: float = field(default_factory=time.time)


# ---------------------------------------------------------------------------
# OptimizerInterface — plug-in point for Phase-3 advanced solvers
# ---------------------------------------------------------------------------

class OptimizerInterface(ABC):
    """
    Abstract base for allocation optimizers.

    Phase 2 (current): GreedyAllocator (O(n log n), online, single-pass)
    Phase 3 options:
      - ILPAllocator:      maximize α*Lives_Protected + β*Losses_Avoided - γ*Relocation_Cost
                           subject to bed capacity constraints  (PuLP / OR-Tools)
      - GeneticAllocator:  multi-objective NSGA-II / MOEA/D
      - RLAllocator:       PPO / DQN trained on historical flood data

    All must implement `allocate(requests, shelters)` returning a list of
    AllocationResult with the same length as requests (success=False for failures).
    """

    @abstractmethod
    def allocate(
        self,
        requests: List[AllocationRequest],
        shelters: List[Shelter],
    ) -> List[AllocationResult]:
        ...

    @abstractmethod
    def name(self) -> str:
        ...


# ---------------------------------------------------------------------------
# Greedy Allocator (Phase 2)
# ---------------------------------------------------------------------------

class GreedyAllocator(OptimizerInterface):
    """
    Constraint-based Greedy Allocator.

    Steps:
        1. Compute priority score for each request.
        2. Sort requests descending by score.
        3. For each request, pick the first shelter with available_beds >= family_size.
        4. Deduct beds; record allocation.

    Time complexity: O(R log R + R * S)  where R=requests, S=shelters.
    """

    def __init__(self, weights: Tuple[float, float, float, float] = PRIORITY_WEIGHTS):
        self.w1, self.w2, self.w3, self.w4 = weights

    def name(self) -> str:
        return "GreedyAllocator"

    def allocate(
        self,
        requests:  List[AllocationRequest],
        shelters:  List[Shelter],
    ) -> List[AllocationResult]:
        if not requests:
            return []

        if len({request.family_id for request in requests}) != len(requests):
            raise ValueError("Allocation request family_id values must be unique")
        for request in requests:
            if not request.family_id or request.family_size < 1:
                raise ValueError("Allocation requests require a family ID and positive family size")
            for value, label in (
                (request.vulnerability_score, "vulnerability_score"),
                (request.hazard_risk, "hazard_risk"),
            ):
                if not math.isfinite(value) or not 0 <= value <= 1:
                    raise ValueError(f"{label} must be a finite number from 0 to 1")
            if not math.isfinite(request.requested_at):
                raise ValueError("requested_at must be finite")
        for shelter in shelters:
            if (
                not shelter.shelter_id
                or shelter.total_beds < 0
                or shelter.available_beds < 0
                or shelter.available_beds > shelter.total_beds
            ):
                raise ValueError("Shelter capacity must be between zero and total_beds")

        # Normalize family size to the batch and waiting age to one day.
        max_size = max(r.family_size for r in requests) or 1
        now = time.time()
        ages = {r.family_id: max(0.0, now - r.requested_at) for r in requests}

        def priority_score(req: AllocationRequest) -> float:
            norm_size = req.family_size / max_size
            norm_wait = min(ages[req.family_id] / 86_400.0, 1.0)
            return (
                self.w1 * req.vulnerability_score +
                self.w2 * req.hazard_risk +
                self.w3 * norm_size +
                self.w4 * norm_wait
            )

        # Score and sort
        scored = sorted(
            [(priority_score(r), r) for r in requests],
            key=lambda x: (-x[0], x[1].family_id),
        )

        # Build a mutable shelter map keyed by shelter_id
        shelter_map: Dict[str, Shelter] = {
            s.shelter_id: s for s in sorted(shelters, key=lambda shelter: shelter.shelter_id)
        }
        results: Dict[str, AllocationResult] = {}

        for score, req in scored:
            allocated = False
            for shelter_id, shelter in shelter_map.items():
                # Zone preference (soft constraint — try preferred zone first)
                if req.preferred_zone and shelter.zone != req.preferred_zone:
                    continue
                if shelter.available_beds >= req.family_size:
                    shelter.available_beds -= req.family_size
                    results[req.family_id] = AllocationResult(
                        success=True,
                        family_id=req.family_id,
                        shelter_id=shelter_id,
                        shelter_name=shelter.name,
                        priority_score=score,
                        reason=f"Allocated {req.family_size} beds at {shelter.name}",
                    )
                    logger.info("Allocated family=%s → shelter=%s (score=%.3f)",
                                req.family_id, shelter_id, score)
                    allocated = True
                    break

            # Retry without zone preference
            if not allocated and req.preferred_zone:
                for shelter_id, shelter in shelter_map.items():
                    if shelter.available_beds >= req.family_size:
                        shelter.available_beds -= req.family_size
                        results[req.family_id] = AllocationResult(
                            success=True,
                            family_id=req.family_id,
                            shelter_id=shelter_id,
                            shelter_name=shelter.name,
                            priority_score=score,
                            reason=f"Allocated (zone mismatch relaxed) at {shelter.name}",
                        )
                        allocated = True
                        break

            if not allocated:
                results[req.family_id] = AllocationResult(
                    success=False,
                    family_id=req.family_id,
                    priority_score=score,
                    reason="No shelter with sufficient capacity",
                )
                logger.warning("Failed to allocate family=%s (need %d beds)",
                               req.family_id, req.family_size)

        # Return in original request order
        return [results[req.family_id] for req in requests]


# ---------------------------------------------------------------------------
# Phase-3 stub: ILP Solver interface
# ---------------------------------------------------------------------------

class ILPAllocator(OptimizerInterface):
    """
    Stub for Integer Linear Programming allocator (Phase 3).

    Objective:
        maximize α*sum(lives_protected_i * x_ij)
                + β*sum(losses_avoided_i * x_ij)
                - γ*sum(relocation_cost_ij * x_ij)
    subject to:
        sum_j(x_ij) <= 1                 for all i  (each family assigned to at most 1 shelter)
        sum_i(x_ij * family_size_i) <= capacity_j  for all j  (bed capacity)
        x_ij ∈ {0, 1}                   binary decision variables
    """

    def name(self) -> str:
        return "ILPAllocator (Phase 3 — not yet implemented)"

    def allocate(
        self,
        requests:  List[AllocationRequest],
        shelters:  List[Shelter],
    ) -> List[AllocationResult]:
        raise NotImplementedError(
            "ILPAllocator is a Phase-3 feature. "
            "Install 'pulp' and implement the solve() method."
        )
