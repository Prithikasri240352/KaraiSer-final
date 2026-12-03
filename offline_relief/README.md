# Offline Relief Engine

This package is the local-first domain engine for the KaraiSer disaster-relief
workflow. It is intentionally independent of the React dashboard in `src/`.
Each field device owns a SQLite database and can verify passes, record actions,
allocate shelter capacity, and queue gossip while disconnected.

## Layout

```text
offline_relief/
  allocation/scheduler/  Weighted priority allocator and optimizer interface
  core/                  Shared event/pass types and constants
  core/deduplicator/     SHA-256 event IDs and SQLite-backed idempotency claims
  integration/           Scan → verify → deduplicate → allocate → persist → gossip
  network/gossip_mesh/   TTL relay, exact seen cache, Bloom filter, transport adapters
  security/qr_pass/      Ed25519 pass signing, CBOR, zlib, and Base45
  sync/crdt_store/       SQLite-backed LWW family state and G-Set event log
  tests/                 Unit tests and three-node offline simulation
  main.py                Runnable end-to-end simulation
```

## Wire and state specification

- **Passes:** `Base45(zlib(CBOR(pass_map) || Ed25519_signature))`. The
  signature covers the CBOR bytes. Field devices need only the authority's
  pinned public key. Verification checks the signature, version, exact schema,
  numeric bounds, issuance time, and expiration, with a decompression limit.
- **Event identity:** `SHA256(Family_ID + ":" + Action_Type + ":" +
  YYYY_MM_DD + ":" + Staff_ID)`. The staff ID is deliberately part of the key,
  matching the specified identity formula.
- **Offline duplicate boundary:** disconnected devices cannot coordinate, so
  they cannot prevent two devices from independently acting on an event they
  have not yet received. The same event identity is collapsed by the grow-only
  event set during synchronization, and subsequent scans are rejected locally.
  Actions by different staff IDs are distinct identities under the formula.
- **CRDT:** family snapshots use last-write-wins tags `(timestamp, node_id)`;
  a removal wins an exact tag tie. Immutable event IDs merge by set union.
  Values, tags, and tombstones are persisted in SQLite.
- **Gossip:** unseen, well-formed events are persisted before relay. TTL is
  decremented at each receiving node; a node forwards only while the decremented
  TTL is positive. Unsent messages are stored in the SQLite outbox and retried
  with `flush_pending()` when connectivity returns. A Bloom filter is only a
  negative cache; exact IDs prevent false-positive drops.
- **Transport:** `BLETransportAdapter` and `WiFiDirectTransportAdapter` bridge
  host-provided peer-discovery and send callbacks. The package does not access
  radio hardware directly; platform-specific code supplies those callbacks.
- **Allocation:** the greedy optimizer ranks vulnerability, hazard risk,
  family size normalized to the current batch, and wait age capped at one day;
  it never assigns a family unless the shelter has enough beds.
  `OptimizerInterface` is the plug-in
  contract for a future ILP or genetic solver.

## Run and verify

From the repository root:

```powershell
python -m pip install -r offline_relief\requirements.txt
python -m pytest offline_relief\tests -v
python -m offline_relief.main
```

The simulation proves that three disconnected devices queue independent relief
events, exchange them through simulated gossip after reconnecting, converge on
the same event and family state, and reject a repeated event identity.

## Deployment considerations

The authority private key must be stored and rotated using an OS or cloud
hardware-backed secret store; it must never be embedded in the field app.
Production hosts should also provide authenticated, encrypted radio transport,
durable database backup, device enrollment, clock monitoring, and user access
controls. The callback transports are integration boundaries, not complete
BLE/Wi-Fi Direct radio stacks.
