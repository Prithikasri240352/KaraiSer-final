"""
Integration Layer: Offline-First Relief Workflow
=================================================
Unified pipeline connecting all 5 modules:

  Scan QR → Verify (offline) → Check Idempotency → Allocate / Log Relief
       → Update CRDT → Gossip Broadcast

Each ReliefNode represents one field staff device (phone/tablet).
"""
from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from threading import RLock
from typing import Dict, List, Optional, Tuple

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from offline_relief.core.types import (
    ActionType, FamilyPass, PassStatus, ReliefEvent, Shelter,
)
from offline_relief.security.qr_pass.engine import verify_pass, VerifyResult
from offline_relief.core.deduplicator.guard import IdempotencyGuard, compute_event_id
from offline_relief.sync.crdt_store.lww_store import CRDTStore
from offline_relief.network.gossip_mesh.relay import GossipRelay, TransportAdapter
from offline_relief.allocation.scheduler.greedy import (
    GreedyAllocator, AllocationRequest, AllocationResult, OptimizerInterface,
)

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Step result — rich status at each pipeline stage
# ---------------------------------------------------------------------------

@dataclass
class WorkflowResult:
    success:       bool
    stage:         str               # last stage reached
    event_id:      Optional[str] = None
    family_pass:   Optional[FamilyPass] = None
    allocation:    Optional[AllocationResult] = None
    crdt_added:    bool = False
    gossiped:      bool = False
    failure_reason: str = ""

    def __str__(self) -> str:
        status = "OK" if self.success else "FAIL"
        return (
            f"[{status}] stage={self.stage}"
            + (f" event={self.event_id[:8]}..." if self.event_id else "")
            + (f" reason={self.failure_reason}" if not self.success else "")
        )


# ---------------------------------------------------------------------------
# ReliefNode — one field-staff device
# ---------------------------------------------------------------------------

class ReliefNode:
    """
    Represents a single offline field device.
    Owns its own CRDT store, dedup guard, gossip relay, and allocator.
    Shares a public key (pre-installed, never changes).
    """

    def __init__(
        self,
        node_id:     str,
        public_key:  Ed25519PublicKey,
        shelters:    List[Shelter],
        db_path:     str = ":memory:",
        transport:   Optional[TransportAdapter] = None,
        optimizer:   Optional[OptimizerInterface] = None,
    ):
        self.node_id    = node_id
        self.public_key = public_key
        self.shelters   = shelters
        self._workflow_lock = RLock()

        # Module instances
        self.dedup  = IdempotencyGuard(db_path=db_path)
        self.crdt   = CRDTStore(node_id=node_id, db_path=db_path)
        self.relay  = GossipRelay(
            node_id=node_id,
            crdt_store=self.crdt,
            transport=transport,
            on_new_event=self._mark_relayed_event,
        )
        self.allocator: OptimizerInterface = optimizer or GreedyAllocator()

    def _mark_relayed_event(self, event: Dict) -> None:
        self.dedup.mark_seen(event["event_id"])

    # ------------------------------------------------------------------
    # Main workflow entry point
    # ------------------------------------------------------------------

    def process_scan(
        self,
        qr_string:   str,
        action_type: ActionType,
        staff_id:    str,
        date_str:    Optional[str] = None,
        shelter_id:  Optional[str] = None,
    ) -> WorkflowResult:
        lock = getattr(self, "_workflow_lock", None)
        if lock is None:
            lock = self._workflow_lock = RLock()
        with lock:
            return self._process_scan_locked(
                qr_string, action_type, staff_id, date_str, shelter_id
            )

    def _process_scan_locked(
        self,
        qr_string:   str,
        action_type: ActionType,
        staff_id:    str,
        date_str:    Optional[str] = None,
        shelter_id:  Optional[str] = None,
    ) -> WorkflowResult:
        """
        Full 6-step offline pipeline:
          1. Verify QR pass offline (Ed25519)
          2. Idempotency check
          3. For CHECK_IN / ALLOCATION: run shelter allocator
          4. Build ReliefEvent
          5. Update CRDT store
          6. Gossip-broadcast to nearby peers
        """
        date_str = date_str or time.strftime("%Y-%m-%d")

        # ── Step 1: QR Verification ─────────────────────────────────────
        verify_result: VerifyResult = verify_pass(qr_string, self.public_key)

        if verify_result.status != PassStatus.VALID:
            return WorkflowResult(
                success=False, stage="qr_verify",
                failure_reason=f"{verify_result.status.value}: {verify_result.message}",
            )

        fp: FamilyPass = verify_result.family_pass
        logger.info("[%s] QR verified: family=%s action=%s", self.node_id, fp.family_id, action_type)

        # ── Step 2: Idempotency Check ────────────────────────────────────
        event_id = compute_event_id(fp.family_id, action_type.value, date_str, staff_id)

        if self.crdt.event_log.contains(event_id):
            self.dedup.mark_seen(event_id)
            return WorkflowResult(
                success=False, stage="dedup",
                event_id=event_id,
                family_pass=fp,
                failure_reason=f"Duplicate: {action_type.value} already logged for {fp.family_id} on {date_str}",
            )
        if not self.dedup.claim(event_id):
            return WorkflowResult(
                success=False, stage="dedup",
                event_id=event_id,
                family_pass=fp,
                failure_reason=f"Duplicate: {action_type.value} already logged for {fp.family_id} on {date_str}",
            )

        # ── Step 3: Allocation (for CHECK_IN / ALLOCATION actions) ───────
        allocation: Optional[AllocationResult] = None
        resolved_shelter_id = shelter_id

        if action_type in (ActionType.CHECK_IN, ActionType.ALLOCATION):
            # Build allocation request using pass data
            req = AllocationRequest(
                family_id=fp.family_id,
                family_size=fp.family_size,
                vulnerability_score=fp.vulnerability_score,
                hazard_risk=fp.hazard_risk,
                preferred_zone=fp.zone,
            )
            # Allocator works on the shared shelter list
            try:
                results = self.allocator.allocate([req], self.shelters)
            except Exception:
                self.dedup.release(event_id)
                raise
            allocation = results[0]

            if not allocation.success:
                self.dedup.release(event_id)
                return WorkflowResult(
                    success=False, stage="allocation",
                    event_id=event_id,
                    family_pass=fp,
                    allocation=allocation,
                    failure_reason=allocation.reason,
                )
            resolved_shelter_id = allocation.shelter_id

        # ── Step 4: Build ReliefEvent ────────────────────────────────────
        event = ReliefEvent(
            event_id=event_id,
            family_id=fp.family_id,
            action_type=action_type,
            staff_id=staff_id,
            timestamp=int(time.time()),
            date_str=date_str,
            shelter_id=resolved_shelter_id,
            metadata={
                "family_name":  fp.family_name,
                "family_size":  fp.family_size,
                "node_id":      self.node_id,
            },
        )

        # ── Step 5: Update CRDT store ────────────────────────────────────
        added = self.crdt.append_event(event.to_dict())

        # Update family state (LWW)
        self.crdt.update_family_state(fp.family_id, {
            "action_type":  action_type.value,
            "shelter_id":   resolved_shelter_id,
            "date_str":     date_str,
            "node_id":      self.node_id,
            "timestamp":    event.timestamp,
        }, ts=float(event.timestamp))

        # ── Step 6: Gossip Broadcast ─────────────────────────────────────
        self.relay.originate(event)
        gossiped = True

        return WorkflowResult(
            success=True,
            stage="complete",
            event_id=event_id,
            family_pass=fp,
            allocation=allocation,
            crdt_added=added,
            gossiped=gossiped,
        )

    # ------------------------------------------------------------------
    # Manual CRDT sync (called when two nodes come within range)
    # ------------------------------------------------------------------

    def sync_with(self, other: "ReliefNode") -> Tuple[int, int]:
        """
        Bidirectional CRDT state merge: each node absorbs the other's events.
        Covers all events accumulated while offline.
        """
        # Both directions so the merge is symmetric
        new_events_self,  new_states_self  = self.crdt.merge(other.crdt)
        new_events_other, new_states_other = other.crdt.merge(self.crdt)

        # Warm each node's dedup guard with the now-merged event set
        for eid in self.crdt.event_log.all_items():
            if self.dedup.is_new(eid):
                self.dedup.mark_seen(eid)
        for eid in other.crdt.event_log.all_items():
            if other.dedup.is_new(eid):
                other.dedup.mark_seen(eid)

        logger.info("Sync %s↔%s: self+%d, other+%d events",
                    self.node_id, other.node_id, new_events_self, new_events_other)
        return new_events_self, new_states_self

    # ------------------------------------------------------------------
    # Diagnostic
    # ------------------------------------------------------------------

    def summary(self) -> Dict:
        return {
            "node_id":       self.node_id,
            "events_logged": self.crdt.event_count(),
            "families":      len(self.crdt.family_state.all_items()),
            "dedup_seen":    self.dedup.seen_count(),
            "gossip_stats":  self.relay.stats,
        }

    def close(self) -> None:
        self.dedup.close()
        self.crdt.close()
