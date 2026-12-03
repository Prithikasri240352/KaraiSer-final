"""
Module 4: Idempotency & Duplicate-Prevention Guard
====================================================
Algorithm: Deterministic SHA-256 event ID.

Formula:
    Event_ID = SHA256( Family_ID + ":" + Action_Type + ":" + YYYY_MM_DD + ":" + Staff_ID )

The guard uses a two-layer check:
  1. In-memory fast set  (O(1) lookup, cleared on restart)
  2. Persistent SQLite table  (survives restarts and node reboots)

This ensures:
  - Two staff members logging FOOD_KIT for the same family on the same day
    produce the identical Event_ID and the second one is silently dropped.
  - Even after a device reboot, the SQLite layer prevents re-processing
    replayed gossip events.
"""
from __future__ import annotations

import hashlib
import logging
import sqlite3
from datetime import date
from threading import RLock

logger = logging.getLogger(__name__)


def compute_event_id(
    family_id:   str,
    action_type: str,
    date_str:    str,   # YYYY-MM-DD
    staff_id:    str,
) -> str:
    """
    Deterministic, collision-resistant event ID.
    Uses SHA-256 so the same 4-tuple always produces the same ID on
    any device, offline or online.
    """
    parts = (family_id, action_type, date_str, staff_id)
    if any(not isinstance(part, str) or not part or ":" in part for part in parts):
        raise ValueError("Idempotency key fields must be non-empty strings without ':'")
    try:
        if date.fromisoformat(date_str).isoformat() != date_str:
            raise ValueError
    except ValueError as exc:
        raise ValueError("date_str must be a valid YYYY-MM-DD date") from exc

    raw = f"{family_id}:{action_type}:{date_str}:{staff_id}"
    return hashlib.sha256(raw.encode()).hexdigest()


class IdempotencyGuard:
    """
    Thread-safe duplicate-prevention guard.

    Usage:
        guard = IdempotencyGuard(db_path="node1.db")
        event_id = compute_event_id(...)
        if guard.is_new(event_id):
            # safe to process
            guard.mark_seen(event_id)
        else:
            # duplicate — discard silently
    """

    def __init__(self, db_path: str = ":memory:"):
        self._lock  = RLock()
        self._cache: set[str] = set()       # hot in-memory cache
        self._db_path = db_path
        self._conn  = self._open_db(db_path)
        self._load_cache()

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def is_new(self, event_id: str) -> bool:
        """Return True if the event has NOT been seen before."""
        with self._lock:
            if event_id in self._cache:
                return False
            exists = self._conn.execute(
                "SELECT 1 FROM seen_events WHERE event_id = ?", (event_id,)
            ).fetchone()
            if exists:
                self._cache.add(event_id)
                return False
            return True

    def claim(self, event_id: str) -> bool:
        """Atomically reserve an event ID, returning False if already claimed."""
        with self._lock:
            cursor = self._conn.execute(
                "INSERT OR IGNORE INTO seen_events (event_id) VALUES (?)",
                (event_id,),
            )
            self._conn.commit()
            if cursor.rowcount != 1:
                self._cache.add(event_id)
                return False
            self._cache.add(event_id)
            logger.debug("Claimed event: %s", event_id)
            return True

    def mark_seen(self, event_id: str) -> None:
        """Record the event as processed (in-memory + SQLite)."""
        self.claim(event_id)

    def release(self, event_id: str) -> None:
        """Release a claim when an action cannot be committed."""
        with self._lock:
            self._conn.execute("DELETE FROM seen_events WHERE event_id = ?", (event_id,))
            self._conn.commit()
            self._cache.discard(event_id)

    def is_duplicate(self, event_id: str) -> bool:
        """Convenience inverse of is_new."""
        return not self.is_new(event_id)

    def seen_count(self) -> int:
        with self._lock:
            return len(self._cache)

    def reset(self) -> None:
        """Wipe the in-memory cache and persistent store (testing only)."""
        with self._lock:
            self._cache.clear()
            self._conn.execute("DELETE FROM seen_events")
            self._conn.commit()

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    @staticmethod
    def _open_db(path: str) -> sqlite3.Connection:
        conn = sqlite3.connect(path, check_same_thread=False)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS seen_events (
                event_id TEXT PRIMARY KEY,
                first_seen_at DATETIME DEFAULT (strftime('%s','now'))
            )
        """)
        conn.commit()
        return conn

    def _load_cache(self) -> None:
        """Warm the in-memory cache from the persistent store."""
        with self._lock:
            cur = self._conn.execute("SELECT event_id FROM seen_events")
            self._cache = {row[0] for row in cur.fetchall()}
        logger.info("IdempotencyGuard loaded %d seen events from %s",
                    len(self._cache), self._db_path)

    def close(self) -> None:
        with self._lock:
            self._conn.close()
