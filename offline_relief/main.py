"""
Offline-First Disaster Relief & Shelter Management System
==========================================================
Main demonstration entry point.

Runs a 3-node simulation showing:
  - QR pass issuance and offline verification
  - Concurrent offline event logging
  - CRDT-based state convergence
  - Duplicate rejection
  - Gossip mesh propagation
  - Priority shelter allocation
"""
from __future__ import annotations

import logging
import time

logging.basicConfig(
    level=logging.WARNING,   # Set INFO to see per-step logs
    format="%(levelname)-8s %(name)s: %(message)s"
)

from offline_relief.security.qr_pass.engine import (
    generate_keypair, issue_pass, public_key_to_pem,
)
from offline_relief.core.types import ActionType, FamilyPass, Shelter
from offline_relief.network.gossip_mesh.relay import SimulatedTransport
from offline_relief.integration.workflow import ReliefNode

PASS_LINE = "-" * 70


def banner(title: str):
    print(f"\n{'='*70}")
    print(f"  {title}")
    print(f"{'='*70}")


def section(title: str):
    print(f"\n{PASS_LINE}")
    print(f"  {title}")
    print(PASS_LINE)


def make_node(node_id: str, public_key, shelters, mesh: dict) -> ReliefNode:
    transport = SimulatedTransport(node_id, mesh)
    node = ReliefNode(
        node_id=node_id,
        public_key=public_key,
        shelters=shelters,
        db_path=":memory:",
        transport=transport,
    )
    mesh[node_id] = node.relay
    return node


def main():
    banner("OFFLINE-FIRST DISASTER RELIEF SYSTEM - 3-NODE SIMULATION")

    # ── 1. Authority key generation ─────────────────────────────────────
    section("1. Authority Key Generation (Ed25519)")
    private_key, public_key = generate_keypair()
    print("  Authority private key generated in memory (never displayed)")
    print(f"  Public key  (PEM, truncated): {public_key_to_pem(public_key).decode()[:60]}...")
    print("  [Pre-installed on all field devices - public key only]")

    # ── 2. Issue QR passes ───────────────────────────────────────────────
    section("2. QR Pass Issuance (CBOR + Zlib + Ed25519 + Base45)")
    families = [
        FamilyPass("FAM001", "Rajan Family",   "Kumar Rajan",  family_size=4,
                   vulnerability_score=0.85, hazard_risk=0.90, zone="RED",
                   issued_at=int(time.time())-60, expires_at=int(time.time())+7*86400),
        FamilyPass("FAM002", "Murugan Family", "Selvi Murugan", family_size=6,
                   vulnerability_score=0.70, hazard_risk=0.75, zone="RED",
                   issued_at=int(time.time())-60, expires_at=int(time.time())+7*86400),
        FamilyPass("FAM003", "Priya Family",   "Arjun Priya",   family_size=2,
                   vulnerability_score=0.50, hazard_risk=0.60, zone="ORANGE",
                   issued_at=int(time.time())-60, expires_at=int(time.time())+7*86400),
    ]

    qr_codes = {}
    for fp in families:
        qr = issue_pass(fp, private_key)
        qr_codes[fp.family_id] = qr
        print(f"  {fp.family_id}  ({fp.family_name:20s})  QR length={len(qr):4d} chars")

    # ── 3. Create 3 offline nodes ────────────────────────────────────────
    section("3. Creating 3 Field Devices (All Offline)")
    shelters_a = [
        Shelter("S01", "School Alpha",  total_beds=50,  available_beds=50,  zone="RED"),
        Shelter("S02", "Temple Beta",   total_beds=30,  available_beds=30,  zone="ORANGE"),
        Shelter("S03", "Govt Hall",     total_beds=20,  available_beds=20,  zone="GREEN"),
    ]
    shelters_b = [
        Shelter("S01", "School Alpha",  total_beds=50,  available_beds=50,  zone="RED"),
        Shelter("S02", "Temple Beta",   total_beds=30,  available_beds=30,  zone="ORANGE"),
        Shelter("S03", "Govt Hall",     total_beds=20,  available_beds=20,  zone="GREEN"),
    ]
    shelters_c = [
        Shelter("S01", "School Alpha",  total_beds=50,  available_beds=50,  zone="RED"),
        Shelter("S02", "Temple Beta",   total_beds=30,  available_beds=30,  zone="ORANGE"),
        Shelter("S03", "Govt Hall",     total_beds=20,  available_beds=20,  zone="GREEN"),
    ]

    mesh: dict = {}
    node_a = make_node("NODE_A", public_key, shelters_a, mesh)
    node_b = make_node("NODE_B", public_key, shelters_b, mesh)
    node_c = make_node("NODE_C", public_key, shelters_c, mesh)

    # Disconnect nodes
    offline_mesh = dict(mesh)
    mesh.clear()
    print("  NODE_A, NODE_B, NODE_C created")
    print("  [Mesh cleared - all devices now OFFLINE]")

    # ── 4. Concurrent offline actions ───────────────────────────────────
    section("4. Concurrent Offline Actions (Devices Cannot See Each Other)")
    date = time.strftime("%Y-%m-%d")

    actions = [
        (node_a, "FAM001", ActionType.CHECK_IN,  "STAFF_A",  "Node A: FAM001 CHECK_IN"),
        (node_a, "FAM001", ActionType.FOOD_KIT,  "STAFF_A",  "Node A: FAM001 FOOD_KIT"),
        (node_b, "FAM001", ActionType.MEDICINE,  "STAFF_B",  "Node B: FAM001 MEDICINE (concurrent!)"),
        (node_b, "FAM002", ActionType.CHECK_IN,  "STAFF_B",  "Node B: FAM002 CHECK_IN"),
        (node_c, "FAM003", ActionType.CHECK_IN,  "STAFF_C",  "Node C: FAM003 CHECK_IN"),
        (node_c, "FAM002", ActionType.WATER,     "STAFF_C",  "Node C: FAM002 WATER"),
        # Intentional duplicates
        (node_a, "FAM001", ActionType.FOOD_KIT,  "STAFF_A",  "Node A: FAM001 FOOD_KIT [DUPLICATE]"),
        (node_b, "FAM002", ActionType.CHECK_IN,  "STAFF_B",  "Node B: FAM002 CHECK_IN [DUPLICATE]"),
    ]

    for node, fid, action, staff, label in actions:
        result = node.process_scan(qr_codes[fid], action, staff, date_str=date)
        status = "OK" if result.success else "REJECTED"
        alloc_info = ""
        if result.success and result.allocation:
            alloc_info = f" -> {result.allocation.shelter_name}"
        reason = f" ({result.failure_reason})" if not result.success else ""
        print(f"  {status}  {label}{alloc_info}{reason}")

    print(f"\n  Events per node (before sync):")
    for node in (node_a, node_b, node_c):
        print(f"    {node.node_id}: {node.crdt.event_count()} events")

    # ── 5. Reconnect and sync ────────────────────────────────────────────
    section("5. Devices Reconnect - Store-and-Forward Gossip")
    mesh.update(offline_mesh)
    print("  [Mesh restored - devices in range]")
    for node in (node_a, node_b, node_c):
        node.relay.flush_pending()

    print(f"\n  After sync:")
    for node in (node_a, node_b, node_c):
        print(f"    {node.node_id}: {node.crdt.event_count()} events (should be 6)")

    # Verify convergence
    ids_a = node_a.crdt.event_log.all_items()
    ids_b = node_b.crdt.event_log.all_items()
    ids_c = node_c.crdt.event_log.all_items()
    converged = (ids_a == ids_b == ids_c)
    print(f"\n  State convergence: {'ALL NODES IDENTICAL' if converged else 'DIVERGED!'}")

    # ── 6. Post-sync duplicate rejection ────────────────────────────────
    section("6. Post-Sync Duplicate Rejection")
    r_dup = node_b.process_scan(qr_codes["FAM001"], ActionType.FOOD_KIT, "STAFF_A", date_str=date)
    print(f"  Attempting FAM001 FOOD_KIT on Node B (already logged by Node A):")
    print(f"  {'REJECTED (correct)' if not r_dup.success else 'accepted (unexpected)'}")
    if not r_dup.success:
        print(f"    Reason: {r_dup.failure_reason}")

    # ── 7. Final summary ─────────────────────────────────────────────────
    section("7. Final System Summary")
    print(f"  {'Node':<10} {'Events':>8} {'Families':>10} {'Dedup Seen':>12} {'Gossip Stats'}")
    print(f"  {'-'*10} {'-'*8} {'-'*10} {'-'*12} {'-'*30}")
    for node in (node_a, node_b, node_c):
        s = node.summary()
        gs = s["gossip_stats"]
        print(
            f"  {s['node_id']:<10} {s['events_logged']:>8} {s['families']:>10}"
            f" {s['dedup_seen']:>12}  "
            f"orig={gs['originated']} rcvd={gs['received']} fwd={gs['forwarded']} dup_drop={gs['dropped_dup']}"
        )

    banner("SIMULATION COMPLETE")
    print("  Run the full test suite with:")
    print("    python -m pytest offline_relief/tests/test_simulation.py -v")
    print()


if __name__ == "__main__":
    main()
