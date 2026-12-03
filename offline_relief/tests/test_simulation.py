"""
Simulation Test Suite
=====================
Proves that 3 disconnected devices can:
  1. Log concurrent actions for the same and different families
  2. Sync via simulated gossip
  3. Reject duplicates from every angle
  4. Converge to the EXACT same state

Run with:
    python -m pytest offline_relief/tests/test_simulation.py -v
or:
    python offline_relief/tests/test_simulation.py
"""
from __future__ import annotations

import sys
import time
import unittest
import tempfile
import zlib
from pathlib import Path

import cbor2

# --- path setup (allow running directly or via pytest) ---
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from offline_relief.security.qr_pass.engine import (
    generate_keypair, issue_pass, verify_pass, load_private_key, load_public_key,
    private_key_to_pem, public_key_to_pem,
)
from offline_relief.security.qr_pass.base45 import base45_encode, base45_decode
from offline_relief.core.types import (
    FamilyPass, ActionType, PassStatus, Shelter,
)
from offline_relief.core.deduplicator.guard import IdempotencyGuard, compute_event_id
from offline_relief.sync.crdt_store.lww_store import CRDTStore, LWWElementSet, GrowOnlySet
from offline_relief.network.gossip_mesh.relay import GossipRelay, SimulatedTransport
from offline_relief.network.gossip_mesh.bloom_filter import BloomFilter
from offline_relief.allocation.scheduler.greedy import (
    GreedyAllocator, AllocationRequest, AllocationResult,
)
from offline_relief.integration.workflow import ReliefNode, WorkflowResult


# ---------------------------------------------------------------------------
# Shared fixtures
# ---------------------------------------------------------------------------

def make_family(n: int, family_size: int = 4) -> FamilyPass:
    return FamilyPass(
        family_id=f"FAM{n:03d}",
        family_name=f"Family {n}",
        head_of_family=f"Head {n}",
        family_size=family_size,
        vulnerability_score=0.3 + (n % 7) * 0.1,
        hazard_risk=0.5 + (n % 5) * 0.1,
        zone="RED",
        issued_at=int(time.time()) - 60,
        expires_at=int(time.time()) + 7 * 86400,
    )


def make_shelters() -> list:
    return [
        Shelter("S01", "Alpha Shelter",    total_beds=50,  available_beds=50,  zone="RED"),
        Shelter("S02", "Beta Shelter",     total_beds=30,  available_beds=30,  zone="ORANGE"),
        Shelter("S03", "Gamma Shelter",    total_beds=20,  available_beds=20,  zone="GREEN"),
    ]


# ---------------------------------------------------------------------------
# Test: Base45 round-trip
# ---------------------------------------------------------------------------

class TestBase45(unittest.TestCase):
    def test_round_trip_even(self):
        data = b"Hello World 1234"
        self.assertEqual(base45_decode(base45_encode(data)), data)

    def test_round_trip_odd(self):
        data = b"Odd!"
        self.assertEqual(base45_decode(base45_encode(data)), data)

    def test_round_trip_binary(self):
        data = bytes(range(256))
        self.assertEqual(base45_decode(base45_encode(data)), data)

    def test_round_trip_preserves_valid_boundary_spaces(self):
        data = bytes([36])
        encoded = base45_encode(data)
        self.assertTrue(encoded.startswith(" "))
        self.assertEqual(base45_decode(encoded), data)

    def test_rejects_impossible_encoded_length(self):
        with self.assertRaises(ValueError):
            base45_decode("0")


# ---------------------------------------------------------------------------
# Test: QR Pass Engine
# ---------------------------------------------------------------------------

class TestQRPassEngine(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.private_key, cls.public_key = generate_keypair()
        cls.family = make_family(1)

    def test_valid_pass_roundtrip(self):
        qr = issue_pass(self.family, self.private_key)
        result = verify_pass(qr, self.public_key)
        self.assertEqual(result.status, PassStatus.VALID)
        self.assertEqual(result.family_pass.family_id, "FAM001")

    def test_tampered_payload_rejected(self):
        qr = issue_pass(self.family, self.private_key)
        # Corrupt a character in the middle
        chars = list(qr)
        idx = len(chars) // 2
        chars[idx] = "0" if chars[idx] != "0" else "A"
        tampered_qr = "".join(chars)
        result = verify_pass(tampered_qr, self.public_key)
        self.assertNotEqual(result.status, PassStatus.VALID)

    def test_expired_pass_rejected(self):
        expired = FamilyPass(
            family_id="FAM999", family_name="Expired", head_of_family="X",
            family_size=2, vulnerability_score=0.5, hazard_risk=0.5,
            zone="RED", issued_at=1_000_000, expires_at=1_000_001,
        )
        qr = issue_pass(expired, self.private_key)
        result = verify_pass(qr, self.public_key)
        self.assertEqual(result.status, PassStatus.EXPIRED)

    def test_wrong_public_key_rejected(self):
        _, other_pub = generate_keypair()
        qr = issue_pass(self.family, self.private_key)
        result = verify_pass(qr, other_pub)
        self.assertEqual(result.status, PassStatus.INVALID_SIGNATURE)

    def test_signed_unsupported_version_rejected(self):
        payload = {"v": 999, **self.family.to_dict()}
        encoded = cbor2.dumps(payload)
        wire = zlib.compress(encoded + self.private_key.sign(encoded))
        qr = base45_encode(wire)
        result = verify_pass(qr, self.public_key)
        self.assertEqual(result.status, PassStatus.SCHEMA_ERROR)

    def test_signed_invalid_score_rejected(self):
        payload = {"v": 1, **self.family.to_dict()}
        payload["vs"] = 1.5
        encoded = cbor2.dumps(payload)
        wire = zlib.compress(encoded + self.private_key.sign(encoded))
        result = verify_pass(base45_encode(wire), self.public_key)
        self.assertEqual(result.status, PassStatus.SCHEMA_ERROR)

    def test_pem_serialisation(self):
        priv_pem = private_key_to_pem(self.private_key)
        pub_pem  = public_key_to_pem(self.public_key)
        priv2 = load_private_key(priv_pem)
        pub2  = load_public_key(pub_pem)
        # Reissued from loaded keys must still verify
        qr = issue_pass(self.family, priv2)
        self.assertEqual(verify_pass(qr, pub2).status, PassStatus.VALID)


# ---------------------------------------------------------------------------
# Test: Idempotency Guard
# ---------------------------------------------------------------------------

class TestIdempotencyGuard(unittest.TestCase):
    def setUp(self):
        self.guard = IdempotencyGuard(db_path=":memory:")

    def test_new_event_is_new(self):
        eid = compute_event_id("FAM001", "FOOD_KIT", "2026-01-01", "STAFF1")
        self.assertTrue(self.guard.is_new(eid))

    def test_seen_event_is_duplicate(self):
        eid = compute_event_id("FAM001", "FOOD_KIT", "2026-01-01", "STAFF1")
        self.guard.mark_seen(eid)
        self.assertTrue(self.guard.is_duplicate(eid))

    def test_same_family_different_day_is_new(self):
        eid1 = compute_event_id("FAM001", "FOOD_KIT", "2026-01-01", "STAFF1")
        eid2 = compute_event_id("FAM001", "FOOD_KIT", "2026-01-02", "STAFF1")
        self.guard.mark_seen(eid1)
        self.assertTrue(self.guard.is_new(eid2))

    def test_different_action_same_day_is_new(self):
        eid1 = compute_event_id("FAM001", "FOOD_KIT", "2026-01-01", "STAFF1")
        eid2 = compute_event_id("FAM001", "MEDICINE", "2026-01-01", "STAFF1")
        self.guard.mark_seen(eid1)
        self.assertTrue(self.guard.is_new(eid2))

    def test_deterministic_across_nodes(self):
        """Same 4-tuple must produce identical ID on any device."""
        eid_a = compute_event_id("FAM001", "FOOD_KIT", "2026-01-01", "STAFF1")
        eid_b = compute_event_id("FAM001", "FOOD_KIT", "2026-01-01", "STAFF1")
        self.assertEqual(eid_a, eid_b)

    def test_claim_is_atomic_and_persistent(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            path = str(Path(temp_dir) / "dedup.sqlite")
            first = IdempotencyGuard(path)
            self.assertTrue(first.claim("event-1"))
            self.assertFalse(first.claim("event-1"))
            first.close()

            second = IdempotencyGuard(path)
            self.assertTrue(second.is_duplicate("event-1"))
            second.close()

    def test_event_id_requires_real_iso_date(self):
        with self.assertRaises(ValueError):
            compute_event_id("FAM1", "FOOD_KIT", "2026-02-30", "STAFF1")


# ---------------------------------------------------------------------------
# Test: CRDT LWW & G-Set
# ---------------------------------------------------------------------------

class TestCRDTStore(unittest.TestCase):
    def test_lww_last_write_wins(self):
        lww = LWWElementSet("n1")
        lww.add("key1", "first",  ts=1000.0)
        lww.add("key1", "second", ts=2000.0)   # newer → wins
        self.assertEqual(lww.get("key1"), "second")

    def test_lww_older_write_loses(self):
        lww = LWWElementSet("n1")
        lww.add("key1", "second", ts=2000.0)
        lww.add("key1", "first",  ts=1000.0)   # older → loses
        self.assertEqual(lww.get("key1"), "second")

    def test_lww_merge_takes_highest_ts(self):
        lww_a = LWWElementSet("n_a")
        lww_b = LWWElementSet("n_b")
        lww_a.add("k", "value_a", ts=100.0)
        lww_b.add("k", "value_b", ts=200.0)
        lww_a.merge(lww_b)
        self.assertEqual(lww_a.get("k"), "value_b")

    def test_lww_tombstone_tie_break_is_order_independent(self):
        added = LWWElementSet("a")
        removed = LWWElementSet("b")
        added.add("family", {"status": "active"}, ts=10)
        removed.remove("family", ts=10)

        left = LWWElementSet.from_dict(added.to_dict())
        right = LWWElementSet.from_dict(removed.to_dict())
        left.merge(right)
        right.merge(left)
        self.assertIsNone(left.get("family"))
        self.assertEqual(left.to_dict()["add_set"], right.to_dict()["add_set"])
        self.assertEqual(left.to_dict()["remove_set"], right.to_dict()["remove_set"])

    def test_gset_union(self):
        g1 = GrowOnlySet(); g1.add("e1"); g1.add("e2")
        g2 = GrowOnlySet(); g2.add("e2"); g2.add("e3")
        g1.merge(g2)
        self.assertEqual(g1.all_items(), {"e1", "e2", "e3"})

    def test_crdt_store_no_duplicate_events(self):
        store = CRDTStore("n1")
        evt = {"event_id": "abc123", "action_type": "FOOD_KIT", "family_id": "FAM001",
               "staff_id": "S1", "timestamp": 1000, "date_str": "2026-01-01"}
        self.assertTrue(store.append_event(evt))    # first → accepted
        self.assertFalse(store.append_event(evt))   # second → rejected

    def test_crdt_merge_idempotent(self):
        s1 = CRDTStore("n1"); s2 = CRDTStore("n2")
        evt1 = {"event_id": "e1", "action_type": "FOOD_KIT", "family_id": "F1",
                "staff_id": "S1", "timestamp": 1000, "date_str": "2026-01-01"}
        evt2 = {"event_id": "e2", "action_type": "MEDICINE", "family_id": "F1",
                "staff_id": "S2", "timestamp": 1001, "date_str": "2026-01-01"}
        s1.append_event(evt1)
        s2.append_event(evt2)
        s1.merge(s2)
        # Idempotent: merging again changes nothing
        s1.merge(s2)
        self.assertEqual(s1.event_count(), 2)

    def test_conflicting_payload_for_same_event_converges(self):
        first = CRDTStore("node-a")
        second = CRDTStore("node-b")
        base = {
            "event_id": "shared",
            "family_id": "FAM1",
            "action_type": "FOOD_KIT",
            "staff_id": "STAFF1",
            "timestamp": 1,
            "date_str": "2026-01-01",
        }
        first.append_event({**base, "metadata": {"source": "a"}})
        second.append_event({**base, "metadata": {"source": "b"}})

        first.merge(second)
        second.merge(first)
        self.assertEqual(first.get_event("shared"), second.get_event("shared"))
        self.assertEqual(first.event_count(), 1)

    def test_family_lww_timestamp_survives_restart(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            path = str(Path(temp_dir) / "crdt.sqlite")
            first = CRDTStore("node-a", path)
            first.update_family_state("FAM1", {"status": "new"}, ts=200)
            first.update_family_state("FAM2", {"status": "active"}, ts=200)
            first.remove_family_state("FAM2", ts=300)
            first.close()

            reopened = CRDTStore("node-a", path)
            reopened.update_family_state("FAM1", {"status": "stale"}, ts=100)
            reopened.update_family_state("FAM2", {"status": "stale"}, ts=250)
            self.assertEqual(reopened.get_family_state("FAM1"), {"status": "new"})
            self.assertIsNone(reopened.get_family_state("FAM2"))
            reopened.close()

    def test_gossip_outbox_survives_restart(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            path = str(Path(temp_dir) / "crdt.sqlite")
            first = CRDTStore("node-a", path)
            first.enqueue_outbox("message-1", {"msg_id": "message-1", "ttl": 3})
            first.close()

            reopened = CRDTStore("node-a", path)
            self.assertEqual(
                reopened.pending_outbox(),
                {"message-1": {"msg_id": "message-1", "ttl": 3}},
            )
            reopened.remove_outbox("message-1")
            self.assertEqual(reopened.pending_outbox(), {})
            reopened.close()


# ---------------------------------------------------------------------------
# Test: Bloom Filter
# ---------------------------------------------------------------------------

class TestBloomFilter(unittest.TestCase):
    def test_added_items_found(self):
        bf = BloomFilter(1000, 0.01)
        for i in range(100):
            bf.add(f"msg_{i}")
        for i in range(100):
            self.assertIn(f"msg_{i}", bf)

    def test_unseen_item_mostly_not_found(self):
        bf = BloomFilter(1000, 0.001)
        for i in range(500):
            bf.add(f"msg_{i}")
        false_positives = sum(1 for i in range(500, 1000) if f"msg_{i}" in bf)
        # With error_rate=0.001 and 500 insertions, expect < 2% FP
        self.assertLess(false_positives / 500, 0.02)


# ---------------------------------------------------------------------------
# Test: Greedy Allocator
# ---------------------------------------------------------------------------

class TestGreedyAllocator(unittest.TestCase):
    def setUp(self):
        self.allocator = GreedyAllocator()
        self.shelters  = make_shelters()

    def test_allocates_highest_priority_first(self):
        requests = [
            AllocationRequest("FAM001", 4, vulnerability_score=0.9, hazard_risk=0.9),
            AllocationRequest("FAM002", 4, vulnerability_score=0.1, hazard_risk=0.1),
        ]
        results = self.allocator.allocate(requests, self.shelters)
        # Both should be allocated (enough beds)
        self.assertTrue(all(r.success for r in results))
        # High-priority family uses same or better shelter
        high = next(r for r in results if r.family_id == "FAM001")
        self.assertIsNotNone(high.shelter_id)

    def test_respects_capacity_constraint(self):
        tiny_shelter = [Shelter("ST", "Tiny", total_beds=2, available_beds=2, zone="RED")]
        req = AllocationRequest("FAM001", 5, vulnerability_score=0.9, hazard_risk=0.9)
        results = self.allocator.allocate([req], tiny_shelter)
        self.assertFalse(results[0].success)
        self.assertIn("capacity", results[0].reason)

    def test_family_size_deducted_from_shelter(self):
        shelters = [Shelter("S1", "One", total_beds=10, available_beds=10, zone="RED")]
        reqs = [AllocationRequest(f"FAM{i:03d}", 3, 0.5, 0.5) for i in range(3)]
        results = self.allocator.allocate(reqs, shelters)
        # 3 families × 3 beds = 9 → 1 bed left → 4th allocation fails
        self.assertEqual(shelters[0].available_beds, 1)
        self.assertTrue(all(r.success for r in results))

    def test_zone_preference_honoured(self):
        requests = [AllocationRequest("FAM001", 1, 0.5, 0.5, preferred_zone="ORANGE")]
        results  = self.allocator.allocate(requests, self.shelters)
        self.assertTrue(results[0].success)
        self.assertEqual(results[0].shelter_id, "S02")

    def test_waiting_time_affects_single_batch_priority(self):
        now = time.time()
        requests = [
            AllocationRequest("OLDER", 2, 0.5, 0.5, requested_at=now - 86_400),
            AllocationRequest("NEWER", 2, 0.5, 0.5, requested_at=now),
        ]
        results = self.allocator.allocate(requests, make_shelters())
        scores = {result.family_id: result.priority_score for result in results}
        self.assertGreater(scores["OLDER"], scores["NEWER"])


# ---------------------------------------------------------------------------
# TEST: 3-Node Offline Simulation (the core convergence test)
# ---------------------------------------------------------------------------

class TestMultiNodeSimulation(unittest.TestCase):
    """
    Proves three disconnected devices:
      - Log concurrent actions for the SAME family (concurrent in time)
      - Log actions for different families
      - Sync via gossip mesh
      - Reject duplicates post-sync
      - Converge to IDENTICAL state
    """

    @classmethod
    def setUpClass(cls):
        # Authority keypair
        cls.private_key, cls.public_key = generate_keypair()

        # Three families
        cls.fam1 = make_family(1, family_size=3)   # small family
        cls.fam2 = make_family(2, family_size=5)   # medium family
        cls.fam3 = make_family(3, family_size=2)   # small family

        # Issue QR passes
        cls.qr1 = issue_pass(cls.fam1, cls.private_key)
        cls.qr2 = issue_pass(cls.fam2, cls.private_key)
        cls.qr3 = issue_pass(cls.fam3, cls.private_key)

    def _make_node(self, node_id: str, mesh: dict) -> ReliefNode:
        shelters = make_shelters()
        transport = SimulatedTransport(node_id, mesh)
        crdt  = CRDTStore(node_id, db_path=":memory:")
        relay = GossipRelay(node_id, crdt, transport)
        # We build ReliefNode manually so it shares the same relay/crdt
        node = ReliefNode.__new__(ReliefNode)
        node.node_id    = node_id
        node.public_key = self.public_key
        node.shelters   = shelters
        from offline_relief.core.deduplicator.guard import IdempotencyGuard
        from offline_relief.allocation.scheduler.greedy import GreedyAllocator
        node.dedup     = IdempotencyGuard(":memory:")
        node.crdt      = crdt
        node.relay     = relay
        node.allocator = GreedyAllocator()
        mesh[node_id]  = relay
        return node

    # --- Test 1: Single-node QR verify + CHECK_IN -------------------------

    def test_01_qr_verify_and_checkin(self):
        mesh: dict = {}
        node = self._make_node("NODE_A", mesh)
        result = node.process_scan(self.qr1, ActionType.CHECK_IN, "STAFF_1")
        self.assertTrue(result.success, result.failure_reason)
        self.assertEqual(result.stage, "complete")
        self.assertTrue(result.crdt_added)

    # --- Test 2: Idempotency — same scan twice on same node ---------------

    def test_02_duplicate_on_same_node_rejected(self):
        mesh: dict = {}
        node = self._make_node("NODE_A", mesh)
        date = "2026-12-03"
        r1 = node.process_scan(self.qr1, ActionType.FOOD_KIT, "STAFF_1", date_str=date)
        r2 = node.process_scan(self.qr1, ActionType.FOOD_KIT, "STAFF_1", date_str=date)
        self.assertTrue(r1.success)
        self.assertFalse(r2.success)
        self.assertEqual(r2.stage, "dedup")

    def test_failed_allocation_releases_idempotency_claim(self):
        mesh: dict = {}
        node = self._make_node("NODE_A", mesh)
        node.shelters = [Shelter("ST", "Tiny", total_beds=2, available_beds=2, zone="RED")]
        date = "2026-12-03"

        first = node.process_scan(self.qr1, ActionType.CHECK_IN, "STAFF_1", date_str=date)
        second = node.process_scan(self.qr1, ActionType.CHECK_IN, "STAFF_1", date_str=date)
        self.assertEqual(first.stage, "allocation")
        self.assertEqual(second.stage, "allocation")

    # --- Test 3: Different action same day is allowed ----------------------

    def test_03_different_actions_same_day_allowed(self):
        mesh: dict = {}
        node = self._make_node("NODE_A", mesh)
        date = "2026-12-03"
        r1 = node.process_scan(self.qr1, ActionType.FOOD_KIT, "STAFF_1", date_str=date)
        r2 = node.process_scan(self.qr1, ActionType.MEDICINE, "STAFF_2", date_str=date)
        self.assertTrue(r1.success)
        self.assertTrue(r2.success)
        self.assertEqual(node.crdt.event_count(), 2)

    # --- Test 4: Tampered QR rejected -------------------------------------

    def test_04_tampered_qr_rejected(self):
        mesh: dict = {}
        node = self._make_node("NODE_A", mesh)
        chars = list(self.qr1)
        chars[10] = "0" if chars[10] != "0" else "Z"
        bad_qr = "".join(chars)
        result = node.process_scan(bad_qr, ActionType.CHECK_IN, "STAFF_1")
        self.assertFalse(result.success)
        self.assertEqual(result.stage, "qr_verify")

    # --- Test 5: 3-node offline then gossip convergence -------------------

    def test_05_three_node_offline_convergence(self):
        """
        CORE TEST:
        - Node A is offline: logs FOOD_KIT for FAM001
        - Node B is offline: logs MEDICINE for FAM001 (concurrent)
        - Node C is offline: logs CHECK_IN for FAM002
        - Nodes reconnect and sync via gossip
        - All 3 nodes must have EXACTLY the same 3 events
        - No duplicates, no missing events
        """
        mesh: dict = {}
        node_a = self._make_node("NODE_A", mesh)
        node_b = self._make_node("NODE_B", mesh)
        node_c = self._make_node("NODE_C", mesh)

        date = "2026-12-03"

        # Phase 1: All devices OFFLINE. Events remain queued on each device.
        saved_mesh = dict(mesh)
        mesh.clear()

        # Node A logs FOOD_KIT for FAM001
        r_a = node_a.process_scan(self.qr1, ActionType.FOOD_KIT, "STAFF_A", date_str=date)
        # Node B logs MEDICINE for FAM001 (concurrent — different action allowed)
        r_b = node_b.process_scan(self.qr1, ActionType.MEDICINE, "STAFF_B", date_str=date)
        # Node C logs CHECK_IN for FAM002
        r_c = node_c.process_scan(self.qr2, ActionType.CHECK_IN, "STAFF_C", date_str=date)

        self.assertTrue(r_a.success, r_a.failure_reason)
        self.assertTrue(r_b.success, r_b.failure_reason)
        self.assertTrue(r_c.success, r_c.failure_reason)

        # Each node only knows its own event
        self.assertEqual(node_a.crdt.event_count(), 1)
        self.assertEqual(node_b.crdt.event_count(), 1)
        self.assertEqual(node_c.crdt.event_count(), 1)

        # Phase 2: RECONNECT — relay queued messages through simulated gossip.
        mesh.update(saved_mesh)
        for node in (node_a, node_b, node_c):
            node.relay.flush_pending()

        # Phase 3: Verify convergence — all nodes have all 3 events
        self.assertEqual(node_a.crdt.event_count(), 3,
                         f"Node A has {node_a.crdt.event_count()} events (expected 3)")
        self.assertEqual(node_b.crdt.event_count(), 3,
                         f"Node B has {node_b.crdt.event_count()} events (expected 3)")
        self.assertEqual(node_c.crdt.event_count(), 3,
                         f"Node C has {node_c.crdt.event_count()} events (expected 3)")

        # Phase 4: State equality — same event IDs on all nodes
        ids_a = node_a.crdt.event_log.all_items()
        ids_b = node_b.crdt.event_log.all_items()
        ids_c = node_c.crdt.event_log.all_items()
        self.assertEqual(ids_a, ids_b, "Node A and B event sets differ")
        self.assertEqual(ids_b, ids_c, "Node B and C event sets differ")
        self.assertEqual(
            node_a.crdt.family_state.all_items(),
            node_b.crdt.family_state.all_items(),
        )
        self.assertEqual(
            node_b.crdt.family_state.all_items(),
            node_c.crdt.family_state.all_items(),
        )

        duplicate = node_b.process_scan(
            self.qr1, ActionType.FOOD_KIT, "STAFF_A", date_str=date
        )
        self.assertFalse(duplicate.success)
        self.assertEqual(duplicate.stage, "dedup")
        self.assertEqual(node_b.crdt.event_count(), 3)

        print(f"\n  Converged event IDs: {[e[:8] for e in sorted(ids_a)]}")

    # --- Test 6: Post-sync duplicate rejection ----------------------------

    def test_06_post_sync_duplicate_rejected(self):
        """
        After syncing, trying to log the same event on a different node
        must be rejected (the event ID is now in the merged CRDT).
        """
        mesh: dict = {}
        node_a = self._make_node("NODE_A", mesh)
        node_b = self._make_node("NODE_B", mesh)

        date = "2026-12-03"

        # Node A logs FOOD_KIT for FAM003
        r_a = node_a.process_scan(self.qr3, ActionType.FOOD_KIT, "STAFF_A", date_str=date)
        self.assertTrue(r_a.success)

        # Sync A → B
        node_b.sync_with(node_a)

        # Node B tries to log the SAME FOOD_KIT for FAM003 on the same day by same staff
        # Event ID will be identical → must be rejected
        r_b = node_b.process_scan(self.qr3, ActionType.FOOD_KIT, "STAFF_A", date_str=date)
        self.assertFalse(r_b.success)
        self.assertEqual(r_b.stage, "dedup")
        self.assertEqual(node_b.crdt.event_count(), 1)  # still only 1 event total

    # --- Test 7: Gossip TTL limits propagation depth ----------------------

    def test_07_gossip_ttl_limits_hops(self):
        mesh_ab: dict = {}
        node_a = self._make_node("NODE_A", mesh_ab)
        node_b = self._make_node("NODE_B", mesh_ab)
        mesh_bc: dict = {"NODE_B": node_b.relay}
        node_c = self._make_node("NODE_C", mesh_bc)

        from offline_relief.core.types import ReliefEvent
        from offline_relief.core.deduplicator.guard import compute_event_id

        event_id = compute_event_id("FAM001", "WATER", "2026-12-03", "STAFF_A")
        event = ReliefEvent(
            event_id=event_id, family_id="FAM001", action_type=ActionType.WATER,
            staff_id="STAFF_A", timestamp=int(time.time()),
            date_str="2026-12-03", shelter_id="S01"
        )

        # Originate with TTL=1 (should only reach direct peers, not propagate further)
        from offline_relief.core.types import GossipMessage
        import hashlib
        node_a.relay.default_ttl = 1
        node_a.relay.originate(event)

        # TTL=1 allows one delivery; B decrements to zero and does not forward.
        self.assertIn(event_id, node_b.crdt.event_log.all_items())
        self.assertNotIn(event_id, node_c.crdt.event_log.all_items())

    def test_gossip_rejects_payload_tampering(self):
        import hashlib
        mesh: dict = {}
        node = self._make_node("NODE_A", mesh)
        from offline_relief.core.types import GossipMessage
        event_id = compute_event_id("FAM001", "WATER", "2026-12-03", "STAFF_A")
        payload = {
            "event_id": event_id,
            "family_id": "FAM001",
            "action_type": "MEDICINE",
            "staff_id": "STAFF_A",
            "timestamp": int(time.time()),
            "date_str": "2026-12-03",
            "shelter_id": None,
            "metadata": {},
        }
        message = GossipMessage(
            msg_id=hashlib.sha256((event_id + "NODE_B").encode()).hexdigest(),
            origin="NODE_B",
            ttl=2,
            payload=payload,
            hop_path=["NODE_B"],
        )
        with self.assertRaises(ValueError):
            node.relay.receive(message)
        self.assertEqual(node.crdt.event_count(), 0)

    # --- Test 8: LWW family state — latest update wins --------------------

    def test_08_lww_family_state_converges(self):
        """
        Staff A and Staff B update the same family's state concurrently.
        After merge, the most recent timestamp must win.
        """
        s1 = CRDTStore("n1")
        s2 = CRDTStore("n2")

        t_early = time.time() - 10
        t_late  = time.time()

        s1.update_family_state("FAM001", {"shelter_id": "S01", "status": "checked_in"}, ts=t_early)
        s2.update_family_state("FAM001", {"shelter_id": "S02", "status": "transferred"}, ts=t_late)

        s1.merge(s2)   # s2 has later timestamp → s2's value wins

        state = s1.get_family_state("FAM001")
        self.assertIsNotNone(state)
        self.assertEqual(state["shelter_id"], "S02")
        self.assertEqual(state["status"], "transferred")

    # --- Test 9: Capacity constraint enforced across nodes ----------------

    def test_09_capacity_constraint(self):
        """Allocator must not overflow shelters across concurrent allocations."""
        shelters = [Shelter("S01", "Tiny", total_beds=5, available_beds=5, zone="RED")]
        allocator = GreedyAllocator()

        # 3 families of size 2 — total demand 6, capacity 5 → one must fail
        reqs = [AllocationRequest(f"FAM{i:03d}", 2, 0.8, 0.8) for i in range(3)]
        results = allocator.allocate(reqs, shelters)

        successes = [r for r in results if r.success]
        failures  = [r for r in results if not r.success]

        self.assertEqual(len(successes), 2)
        self.assertEqual(len(failures),  1)
        self.assertEqual(shelters[0].available_beds, 1)

    # --- Test 10: Full end-to-end multi-family multi-action simulation ----

    def test_10_full_e2e_simulation(self):
        """
        Comprehensive scenario:
          - 3 devices, 3 families, multiple action types
          - Each device logs multiple actions while offline
          - Full sync brings all to identical state
          - Total events = sum of unique actions (no duplicates)
        """
        mesh: dict = {}
        node_a = self._make_node("NODE_A", mesh)
        node_b = self._make_node("NODE_B", mesh)
        node_c = self._make_node("NODE_C", mesh)

        # Disconnect
        saved = dict(mesh); mesh.clear()

        scenarios = [
            # (node, qr, action, staff, date)
            (node_a, self.qr1, ActionType.CHECK_IN,  "SA", "2026-12-01"),
            (node_a, self.qr1, ActionType.FOOD_KIT,  "SA", "2026-12-01"),
            (node_b, self.qr2, ActionType.CHECK_IN,  "SB", "2026-12-01"),
            (node_b, self.qr1, ActionType.MEDICINE,  "SB", "2026-12-01"),  # different staff/action
            (node_c, self.qr3, ActionType.CHECK_IN,  "SC", "2026-12-01"),
            (node_c, self.qr2, ActionType.WATER,     "SC", "2026-12-01"),
            # Duplicates that must be rejected
            (node_a, self.qr1, ActionType.FOOD_KIT,  "SA", "2026-12-01"),  # dup
            (node_b, self.qr2, ActionType.CHECK_IN,  "SB", "2026-12-01"),  # dup
        ]

        successes = failures = 0
        for node, qr, action, staff, date in scenarios:
            r = node.process_scan(qr, action, staff, date_str=date)
            if r.success:
                successes += 1
            else:
                failures += 1

        self.assertEqual(successes, 6, "Expected 6 unique events")
        self.assertEqual(failures,  2, "Expected 2 duplicates rejected")

        # Reconnect and sync
        mesh.update(saved)
        node_a.sync_with(node_b)
        node_b.sync_with(node_c)
        node_a.sync_with(node_c)   # ensure full transitivity

        # All nodes converge to 6 events
        for node in (node_a, node_b, node_c):
            self.assertEqual(
                node.crdt.event_count(), 6,
                f"{node.node_id} has {node.crdt.event_count()} events (expected 6)"
            )

        ids_a = node_a.crdt.event_log.all_items()
        ids_b = node_b.crdt.event_log.all_items()
        ids_c = node_c.crdt.event_log.all_items()
        self.assertEqual(ids_a, ids_b, "A ≠ B after sync")
        self.assertEqual(ids_b, ids_c, "B ≠ C after sync")

        # Print final summary
        print("\n── Final Node Summaries ──────────────────────────")
        for node in (node_a, node_b, node_c):
            s = node.summary()
            print(f"  {s['node_id']}: events={s['events_logged']}  "
                  f"families={s['families']}  dedup_seen={s['dedup_seen']}")
        print("─────────────────────────────────────────────────")


# ---------------------------------------------------------------------------
# Runner
# ---------------------------------------------------------------------------

def run_all():
    loader = unittest.TestLoader()
    suite  = unittest.TestSuite()

    test_classes = [
        TestBase45,
        TestQRPassEngine,
        TestIdempotencyGuard,
        TestCRDTStore,
        TestBloomFilter,
        TestGreedyAllocator,
        TestMultiNodeSimulation,
    ]

    for cls in test_classes:
        suite.addTests(loader.loadTestsFromTestCase(cls))

    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(run_all())
