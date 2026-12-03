"""
Module 2: Conflict-Free Offline State Engine
=============================================
Data structures:
  - LWW-Element-Set (Last-Write-Wins):
      Used for mutable family state (shelter assignment, current status).
      Each key maps to (value, timestamp).  Merge = take highest timestamp.

  - G-Set (Grow-Only Set):
      Used for the append-only event log.
      Once added, an event ID is never removed.  Merge = set union.

Both structures are mathematically guaranteed to converge to the same state
regardless of the ORDER in which concurrent updates are merged — the core
property needed for multi-device offline operation.

Persistence:
  - SQLite for durability (survives device reboot).
  - In-memory dicts for fast O(1) lookups during operation.
"""
from __future__ import annotations

import json
import logging
import sqlite3
import time
from threading import RLock
from typing import Any, Dict, Optional, Set, Tuple

logger = logging.getLogger(__name__)


def _canonical_json(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


# ---------------------------------------------------------------------------
# LWW-Element-Set
# ---------------------------------------------------------------------------

class LWWElementSet:
    """
    Last-Write-Wins Element Set (state-based CRDT).

    Internal state:  _add_set[key] = (value, timestamp)
                     _remove_set[key] = timestamp   (tombstone)

    Merge rule:  for each key, the entry with the highest timestamp wins.
                 Ties broken by node_id string comparison (deterministic).
    """

    def __init__(self, node_id: str = "default"):
        self.node_id   = node_id
        self._add_set:    Dict[str, Tuple[Any, float, str]] = {}
        # (value, timestamp, node_id)
        self._remove_set: Dict[str, Tuple[float, str]] = {}
        self._lock = RLock()

    # ------------------------------------------------------------------
    # Mutation
    # ------------------------------------------------------------------

    def add(
        self,
        key: str,
        value: Any,
        ts: Optional[float] = None,
        node_id: Optional[str] = None,
    ) -> None:
        ts = time.time() if ts is None else ts
        operation_node = self.node_id if node_id is None else node_id
        with self._lock:
            existing = self._add_set.get(key)
            if existing is None or (ts, operation_node) > (existing[1], existing[2]):
                self._add_set[key] = (value, ts, operation_node)

    def remove(self, key: str, ts: Optional[float] = None) -> None:
        ts = time.time() if ts is None else ts
        with self._lock:
            existing = self._remove_set.get(key)
            if existing is None or (ts, self.node_id) > existing:
                self._remove_set[key] = (ts, self.node_id)

    # ------------------------------------------------------------------
    # Query
    # ------------------------------------------------------------------

    def get(self, key: str) -> Optional[Any]:
        """Return the current value for key, or None if removed/absent."""
        with self._lock:
            if key not in self._add_set:
                return None
            value, add_ts, add_node = self._add_set[key]
            remove_entry = self._remove_set.get(key)
            if remove_entry and (add_ts, add_node) <= remove_entry:
                return None
            return value

    def contains(self, key: str) -> bool:
        return self.get(key) is not None

    def all_items(self) -> Dict[str, Any]:
        """Return all currently live (non-tombstoned) entries."""
        with self._lock:
            result = {}
            for key, (value, add_ts, add_node) in self._add_set.items():
                remove_entry = self._remove_set.get(key)
                if remove_entry is None or (add_ts, add_node) > remove_entry:
                    result[key] = value
            return result

    # ------------------------------------------------------------------
    # CRDT Merge
    # ------------------------------------------------------------------

    def merge(self, other: "LWWElementSet") -> None:
        """
        Merge another LWWElementSet into this one.
        Idempotent, associative, commutative.
        """
        if self is other:
            return
        first, second = sorted((self, other), key=id)
        with first._lock, second._lock:
            for key, (val, ts, nid) in other._add_set.items():
                existing = self._add_set.get(key)
                if existing is None or (ts, nid) > (existing[1], existing[2]):
                    self._add_set[key] = (val, ts, nid)

            for key, (ts, nid) in other._remove_set.items():
                existing = self._remove_set.get(key)
                if existing is None or (ts, nid) > existing:
                    self._remove_set[key] = (ts, nid)

    # ------------------------------------------------------------------
    # Serialisation helpers
    # ------------------------------------------------------------------

    def to_dict(self) -> Dict:
        with self._lock:
            return {
                "node_id": self.node_id,
                "add_set": {
                    k: {"v": json.dumps(v), "ts": ts, "nid": nid}
                    for k, (v, ts, nid) in self._add_set.items()
                },
                "remove_set": {
                    k: {"ts": ts, "nid": nid}
                    for k, (ts, nid) in self._remove_set.items()
                },
            }

    @staticmethod
    def from_dict(d: Dict) -> "LWWElementSet":
        lww = LWWElementSet(node_id=d["node_id"])
        for k, entry in d.get("add_set", {}).items():
            lww._add_set[k] = (json.loads(entry["v"]), entry["ts"], entry["nid"])
        for k, entry in d.get("remove_set", {}).items():
            lww._remove_set[k] = (entry["ts"], entry["nid"])
        return lww


# ---------------------------------------------------------------------------
# G-Set (Grow-Only Set) for the event log
# ---------------------------------------------------------------------------

class GrowOnlySet:
    """
    Grow-Only Set — only supports add, never remove.
    Merge = union of both sets.  Always converges.
    """

    def __init__(self):
        self._items: Set[str] = set()
        self._lock  = RLock()

    def add(self, item: str) -> None:
        with self._lock:
            self._items.add(item)

    def contains(self, item: str) -> bool:
        with self._lock:
            return item in self._items

    def all_items(self) -> Set[str]:
        with self._lock:
            return set(self._items)

    def merge(self, other: "GrowOnlySet") -> None:
        with self._lock, other._lock:
            self._items |= other._items

    def to_dict(self) -> Dict:
        with self._lock:
            return {"items": list(self._items)}

    @staticmethod
    def from_dict(d: Dict) -> "GrowOnlySet":
        g = GrowOnlySet()
        g._items = set(d.get("items", []))
        return g


# ---------------------------------------------------------------------------
# CRDTStore — combined, persisted store
# ---------------------------------------------------------------------------

class CRDTStore:
    """
    Unified CRDT store combining:
      - LWW-Element-Set for family state snapshots
      - G-Set for the append-only event log (event IDs)
      - SQLite for persistence
    """

    def __init__(self, node_id: str, db_path: str = ":memory:"):
        self.node_id      = node_id
        self.family_state = LWWElementSet(node_id=node_id)   # key=family_id
        self.event_log    = GrowOnlySet()                     # event_id strings
        self._events_data: Dict[str, Dict] = {}               # event_id → full dict
        self._lock        = RLock()
        self._conn        = self._open_db(db_path)
        self._load_from_db()

    # ------------------------------------------------------------------
    # Event Log Operations
    # ------------------------------------------------------------------

    def append_event(self, event: Dict) -> bool:
        """
        Append a ReliefEvent dict to the log.
        Returns True if added (new), False if already present (G-Set semantics).
        """
        event_id = event["event_id"]
        event_json = _canonical_json(event)
        with self._lock:
            known = self.event_log.contains(event_id) or event_id in self._events_data
            if self._conn:
                cursor = self._conn.execute(
                    "INSERT OR IGNORE INTO crdt_events (event_id, payload) VALUES (?, ?)",
                    (event_id, event_json),
                )
                if cursor.rowcount != 1:
                    row = self._conn.execute(
                        "SELECT payload FROM crdt_events WHERE event_id = ?", (event_id,)
                    ).fetchone()
                    existing = json.loads(row[0]) if row else self._events_data.get(event_id)
                    if existing is not None and _canonical_json(existing) <= event_json:
                        self.event_log.add(event_id)
                        self._events_data[event_id] = existing
                        self._conn.commit()
                        return False
                    self._conn.execute(
                        "INSERT OR REPLACE INTO crdt_events (event_id, payload) VALUES (?, ?)",
                        (event_id, event_json),
                    )
                    self._conn.commit()
                    self.event_log.add(event_id)
                    self._events_data[event_id] = event
                    return False
                self._conn.commit()
            elif event_id in self._events_data:
                existing = self._events_data[event_id]
                if _canonical_json(existing) <= event_json:
                    return False
            self.event_log.add(event_id)
            self._events_data[event_id] = event
            logger.debug("CRDT: appended event %s (%s)", event_id, event.get("action_type"))
            return not known

    def get_event(self, event_id: str) -> Optional[Dict]:
        with self._lock:
            return self._events_data.get(event_id)

    def all_events(self) -> Dict[str, Dict]:
        with self._lock:
            return dict(self._events_data)

    def event_count(self) -> int:
        return len(self.event_log.all_items())

    def enqueue_outbox(self, message_id: str, message: Dict) -> None:
        if not self._conn:
            return
        with self._lock:
            self._conn.execute(
                "INSERT OR REPLACE INTO gossip_outbox (message_id, payload) VALUES (?, ?)",
                (message_id, _canonical_json(message)),
            )
            self._conn.commit()

    def pending_outbox(self) -> Dict[str, Dict]:
        if not self._conn:
            return {}
        with self._lock:
            rows = self._conn.execute(
                "SELECT message_id, payload FROM gossip_outbox ORDER BY message_id"
            ).fetchall()
            return {message_id: json.loads(payload) for message_id, payload in rows}

    def remove_outbox(self, message_id: str) -> None:
        if not self._conn:
            return
        with self._lock:
            self._conn.execute(
                "DELETE FROM gossip_outbox WHERE message_id = ?", (message_id,)
            )
            self._conn.commit()

    # ------------------------------------------------------------------
    # Family State Operations
    # ------------------------------------------------------------------

    def update_family_state(
        self,
        family_id: str,
        state: Dict,
        ts: Optional[float] = None,
        node_id: Optional[str] = None,
    ) -> None:
        with self._lock:
            self.family_state.add(family_id, state, ts, node_id)
            self._persist_family_state(family_id)

    def remove_family_state(self, family_id: str, ts: Optional[float] = None) -> None:
        with self._lock:
            self.family_state.remove(family_id, ts)
            self._persist_family_state(family_id)

    def get_family_state(self, family_id: str) -> Optional[Dict]:
        return self.family_state.get(family_id)

    # ------------------------------------------------------------------
    # CRDT Merge (called when gossip arrives from another node)
    # ------------------------------------------------------------------

    def merge(self, other: "CRDTStore") -> Tuple[int, int]:
        """
        Merge another CRDTStore into this one.
        Returns (new_events_count, new_family_states_count).
        """
        if self is other:
            return 0, 0
        before_events = self.event_count()
        before_family_items = self.family_state.all_items()

        first, second = sorted((self, other), key=id)
        with first._lock, second._lock:
            # Merge event log G-Set
            remote_event_ids = other.event_log.all_items()
            local_event_ids = self.event_log.all_items()
            for eid in remote_event_ids:
                evt_data = other._events_data.get(eid)
                if evt_data:
                    self.append_event(evt_data)
                elif eid not in local_event_ids:
                    self.event_log.add(eid)

            # Merge family state LWW-Set
            self.family_state.merge(other.family_state)

        # Persist the complete local LWW state, including tombstones.
        family_ids = set(self.family_state._add_set) | set(self.family_state._remove_set)
        for fid in family_ids:
            self._persist_family_state(fid)

        new_events = self.event_count() - before_events
        after_family_items = self.family_state.all_items()
        new_families = sum(
            1 for key, value in after_family_items.items()
            if before_family_items.get(key) != value
        )
        logger.info("CRDT merge: +%d events, +%d family states", new_events, new_families)
        return new_events, new_families

    # ------------------------------------------------------------------
    # State snapshot for gossip transport
    # ------------------------------------------------------------------

    def to_snapshot(self) -> Dict:
        with self._lock:
            return {
                "node_id":      self.node_id,
                "family_state": self.family_state.to_dict(),
                "event_log":    self.event_log.to_dict(),
                "events_data":  dict(sorted(self._events_data.items())),
            }

    @staticmethod
    def from_snapshot(d: Dict, node_id: str = "remote") -> "CRDTStore":
        store = CRDTStore.__new__(CRDTStore)
        store.node_id      = node_id
        store.family_state = LWWElementSet.from_dict(d["family_state"])
        store.event_log    = GrowOnlySet.from_dict(d["event_log"])
        store._events_data = d.get("events_data", {})
        store._lock        = RLock()
        store._conn        = None   # remote snapshot — no DB
        return store

    # ------------------------------------------------------------------
    # SQLite persistence
    # ------------------------------------------------------------------

    @staticmethod
    def _open_db(path: str) -> sqlite3.Connection:
        conn = sqlite3.connect(path, check_same_thread=False)
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS crdt_events (
                event_id   TEXT PRIMARY KEY,
                payload    TEXT NOT NULL,
                created_at INTEGER DEFAULT (strftime('%s','now'))
            );
            CREATE TABLE IF NOT EXISTS crdt_family_state (
                family_id  TEXT PRIMARY KEY,
                state_json TEXT NOT NULL,
                updated_at INTEGER DEFAULT (strftime('%s','now'))
            );
            CREATE TABLE IF NOT EXISTS crdt_family_lww (
                family_id   TEXT PRIMARY KEY,
                value_json  TEXT,
                add_ts      REAL,
                add_node_id TEXT,
                remove_ts   REAL,
                remove_node_id TEXT
            );
            CREATE TABLE IF NOT EXISTS gossip_outbox (
                message_id TEXT PRIMARY KEY,
                payload TEXT NOT NULL
            );
        """)
        conn.commit()
        return conn

    def _load_from_db(self) -> None:
        if not self._conn:
            return
        # Events
        cur = self._conn.execute("SELECT event_id, payload FROM crdt_events")
        for row in cur.fetchall():
            eid, payload = row
            self.event_log.add(eid)
            self._events_data[eid] = json.loads(payload)
        # Current LWW entries and tombstones.
        cur = self._conn.execute(
            "SELECT family_id, value_json, add_ts, add_node_id, remove_ts, remove_node_id "
            "FROM crdt_family_lww"
        )
        loaded_ids = set()
        for fid, value_json, add_ts, add_node_id, remove_ts, remove_node_id in cur.fetchall():
            loaded_ids.add(fid)
            if value_json is not None:
                self.family_state._add_set[fid] = (
                    json.loads(value_json), add_ts, add_node_id
                )
            if remove_ts is not None:
                self.family_state._remove_set[fid] = (remove_ts, remove_node_id)

        # Migrate state written by versions that stored only the visible value.
        cur = self._conn.execute("SELECT family_id, state_json FROM crdt_family_state")
        for row in cur.fetchall():
            fid, state_json = row
            if fid not in loaded_ids:
                value = json.loads(state_json)
                self.family_state._add_set[fid] = (value, 0.0, self.node_id)
                self._persist_family_state(fid)
        logger.info("CRDT[%s] loaded %d events, %d family states from DB",
                    self.node_id, self.event_count(), len(self.family_state.all_items()))

    def _persist_family_state(self, family_id: str) -> None:
        if not self._conn:
            return
        add_entry = self.family_state._add_set.get(family_id)
        remove_entry = self.family_state._remove_set.get(family_id)
        value_json = json.dumps(add_entry[0], sort_keys=True) if add_entry else None
        add_ts = add_entry[1] if add_entry else None
        add_node_id = add_entry[2] if add_entry else None
        remove_ts = remove_entry[0] if remove_entry else None
        remove_node_id = remove_entry[1] if remove_entry else None
        self._conn.execute(
            "INSERT OR REPLACE INTO crdt_family_lww "
            "(family_id, value_json, add_ts, add_node_id, remove_ts, remove_node_id) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (family_id, value_json, add_ts, add_node_id, remove_ts, remove_node_id),
        )
        if self.family_state.get(family_id) is not None:
            self._conn.execute(
                "INSERT OR REPLACE INTO crdt_family_state (family_id, state_json) VALUES (?, ?)",
                (family_id, json.dumps(self.family_state.get(family_id), sort_keys=True)),
            )
        else:
            self._conn.execute(
                "DELETE FROM crdt_family_state WHERE family_id = ?", (family_id,)
            )
        self._conn.commit()

    def close(self) -> None:
        with self._lock:
            if self._conn:
                self._conn.close()
                self._conn = None
