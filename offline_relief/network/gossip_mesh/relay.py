"""
Module 3: Multi-Hop Mesh Relay Engine
=======================================
Algorithm: Gossip-based Store-and-Forward with TTL + Bloom Filter.

On receiving a GossipMessage from a peer:
  1. Check seen_messages Bloom filter → if present, drop silently.
  2. Verify message integrity (event signature embedded in payload).
  3. Add event to local CRDT store.
  4. Add msg_id to seen_messages Bloom filter + dedup guard.
  5. If TTL > 0: decrement TTL, append this node to hop_path, broadcast to all peers.

Transport Abstraction:
  TransportAdapter is a pure interface.  Real implementations:
    - BLETransport  (Bluetooth Low Energy peer discovery)
    - WiFiDirectTransport  (Wi-Fi Direct / NSD)
    - SimulatedTransport  (in-process, for testing)
  The relay engine never talks to hardware directly.
"""
from __future__ import annotations

import hashlib
import logging
from abc import ABC, abstractmethod
from threading import RLock
from typing import Callable, Dict, List, Optional, Set

from offline_relief.core.types import GossipMessage, ReliefEvent, DEFAULT_TTL
from offline_relief.core.deduplicator.guard import compute_event_id
from offline_relief.network.gossip_mesh.bloom_filter import BloomFilter
from offline_relief.sync.crdt_store.lww_store import CRDTStore

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Transport abstraction
# ---------------------------------------------------------------------------

class TransportAdapter(ABC):
    """
    Abstract transport for gossip broadcast.
    Decouple the relay engine from the physical radio layer.
    """

    @abstractmethod
    def broadcast(self, message: GossipMessage, exclude_node: Optional[str] = None) -> List[str]:
        """
        Send message to all reachable peers (except exclude_node).
        Returns list of node IDs that successfully received it.
        """
        ...

    @abstractmethod
    def peer_ids(self) -> List[str]:
        """Return currently visible peer node IDs."""
        ...

    @abstractmethod
    def node_id(self) -> str:
        """This node's own ID."""
        ...


class SimulatedTransport(TransportAdapter):
    """
    In-process simulated transport for multi-node testing.
    Uses a shared dict of node_id → GossipRelay.
    """

    def __init__(self, node_id: str, mesh: Dict[str, "GossipRelay"]):
        self._node_id = node_id
        self._mesh    = mesh     # shared reference across all test nodes

    def node_id(self) -> str:
        return self._node_id

    def peer_ids(self) -> List[str]:
        return [nid for nid in self._mesh if nid != self._node_id]

    def broadcast(self, message: GossipMessage, exclude_node: Optional[str] = None) -> List[str]:
        delivered = []
        for nid, relay in self._mesh.items():
            if nid == self._node_id:
                continue
            if exclude_node and nid == exclude_node:
                continue
            try:
                relay.receive(message)
                delivered.append(nid)
            except Exception as exc:
                logger.warning("SimulatedTransport: failed to deliver to %s: %s", nid, exc)
        return delivered


class CallbackTransportAdapter(TransportAdapter):
    """Bridge the relay to a platform BLE or Wi-Fi Direct implementation."""

    def __init__(
        self,
        node_id: str,
        discover_peers: Callable[[], List[str]],
        send_to_peer: Callable[[str, GossipMessage], None],
    ):
        self._node_id = node_id
        self._discover_peers = discover_peers
        self._send_to_peer = send_to_peer

    def node_id(self) -> str:
        return self._node_id

    def peer_ids(self) -> List[str]:
        return list(self._discover_peers())

    def broadcast(self, message: GossipMessage, exclude_node: Optional[str] = None) -> List[str]:
        delivered = []
        failures = []
        for peer_id in self.peer_ids():
            if peer_id == self._node_id or peer_id == exclude_node:
                continue
            try:
                self._send_to_peer(peer_id, message)
                delivered.append(peer_id)
            except Exception as exc:
                failures.append(f"{peer_id}: {exc}")
        if failures:
            logger.warning("Transport delivery failures: %s", "; ".join(failures))
        return delivered


class BLETransportAdapter(CallbackTransportAdapter):
    """BLE discovery/send adapter; hardware access is supplied by the host app."""


class WiFiDirectTransportAdapter(CallbackTransportAdapter):
    """Wi-Fi Direct discovery/send adapter; hardware access is supplied by the host app."""


# ---------------------------------------------------------------------------
# Gossip Relay Engine
# ---------------------------------------------------------------------------

class GossipRelay:
    """
    Core gossip relay for a single node.

    Responsibilities:
      - Accept new locally-created events (originate)
      - Accept inbound gossip messages (receive)
      - Forward messages via transport if TTL > 0 and unseen
      - Maintain Bloom filter + dedup guard of seen message IDs
    """

    def __init__(
        self,
        node_id:    str,
        crdt_store: CRDTStore,
        transport:  Optional[TransportAdapter] = None,
        default_ttl: int = DEFAULT_TTL,
        on_new_event: Optional[Callable[[Dict], None]] = None,
    ):
        self.node_id     = node_id
        self.crdt        = crdt_store
        self.transport   = transport
        self.default_ttl = default_ttl
        self._on_new_event = on_new_event

        self._seen: BloomFilter = BloomFilter(capacity=10_000, error_rate=0.001)
        self._seen_set: Set[str] = set()   # exact set alongside Bloom (small overhead, zero false pos)
        self._pending: Dict[str, GossipMessage] = {
            msg_id: GossipMessage.from_dict(payload)
            for msg_id, payload in self.crdt.pending_outbox().items()
        }
        self._lock = RLock()

        self.stats = {
            "originated": 0,
            "received":   0,
            "forwarded":  0,
            "dropped_dup": 0,
            "dropped_ttl": 0,
        }

    # ------------------------------------------------------------------
    # Originate a new event (locally created on this device)
    # ------------------------------------------------------------------

    def originate(self, event: "ReliefEvent") -> GossipMessage:
        """
        Called when this node creates a new relief event.
        Wraps it in a GossipMessage and broadcasts immediately.
        """
        event_data = event.to_dict()
        self._validate_event(event_data)
        msg_id = hashlib.sha256(
            (event.event_id + self.node_id).encode()
        ).hexdigest()

        msg = GossipMessage(
            msg_id   = msg_id,
            origin   = self.node_id,
            ttl      = self.default_ttl,
            payload  = event_data,
            hop_path = [self.node_id],
        )

        # Commit to own CRDT
        added = self.crdt.append_event(event.to_dict())
        self._apply_family_state(event.to_dict(), self.node_id)

        # Mark as seen
        with self._lock:
            self._seen.add(msg_id)
            self._seen_set.add(msg_id)
            self.stats["originated"] += 1

        if added and self._on_new_event:
            self._on_new_event(event.to_dict())

        # Broadcast
        if self.transport:
            delivered = self.transport.broadcast(msg, exclude_node=None)
            if not delivered:
                self._queue_message(msg)
            logger.info("Node %s originated event=%s -> delivered to %s",
                        self.node_id, event.event_id[:8], delivered)
        else:
            self._queue_message(msg)
            logger.info("Node %s originated event=%s (no transport)",
                        self.node_id, event.event_id[:8])

        return msg

    # ------------------------------------------------------------------
    # Receive a gossip message from a peer
    # ------------------------------------------------------------------

    def receive(self, msg: GossipMessage) -> bool:
        """
        Process an inbound gossip message.
        Returns True if accepted and forwarded, False if dropped.
        """
        self._validate_message(msg)
        with self._lock:
            # Bloom filter is only a negative cache; exact membership avoids false-positive drops.
            if msg.msg_id in self._seen and msg.msg_id in self._seen_set:
                self.stats["dropped_dup"] += 1
                logger.debug("Node %s: DROP dup msg=%s", self.node_id, msg.msg_id[:8])
                return False
            if self.node_id in msg.hop_path:
                self.stats["dropped_dup"] += 1
                return False

            # 2. Mark seen BEFORE forwarding (prevents loops even under race)
            self._seen.add(msg.msg_id)
            self._seen_set.add(msg.msg_id)
            self.stats["received"] += 1

        # 3. Persist event to local CRDT
        added = self.crdt.append_event(msg.payload)
        self._apply_family_state(msg.payload, msg.origin)

        if added and self._on_new_event:
            self._on_new_event(msg.payload)

        # 4. TTL check and forward
        next_ttl = msg.ttl - 1
        if next_ttl <= 0:
            self.stats["dropped_ttl"] += 1
            logger.debug("Node %s: DROP ttl=0 msg=%s", self.node_id, msg.msg_id[:8])
            return False

        # 5. Decrement TTL, append hop, forward
        forwarded = GossipMessage(
            msg_id   = msg.msg_id,
            origin   = msg.origin,
            ttl      = next_ttl,
            payload  = msg.payload,
            hop_path = msg.hop_path + [self.node_id],
        )

        if self.transport:
            delivered = self.transport.broadcast(forwarded, exclude_node=msg.origin)
            if delivered:
                self.stats["forwarded"] += 1
            else:
                self._queue_message(forwarded)
            logger.debug("Node %s: FWD msg=%s ttl=%d -> %s",
                         self.node_id, msg.msg_id[:8], forwarded.ttl, delivered)
        else:
            self._queue_message(forwarded)
        return True

    def flush_pending(self) -> int:
        """Retry queued gossip after connectivity returns; return messages delivered."""
        if not self.transport:
            return 0
        with self._lock:
            pending = list(self._pending.items())
        delivered_count = 0
        for msg_id, message in pending:
            peers = self.transport.broadcast(message, exclude_node=message.origin)
            if peers:
                delivered_count += len(peers)
                with self._lock:
                    self._pending.pop(msg_id, None)
                self.crdt.remove_outbox(msg_id)
        return delivered_count

    def pending_count(self) -> int:
        with self._lock:
            return len(self._pending)

    def _queue_message(self, message: GossipMessage) -> None:
        self.crdt.enqueue_outbox(message.msg_id, message.to_dict())
        with self._lock:
            self._pending[message.msg_id] = message

    def _apply_family_state(self, payload: Dict, origin: str) -> None:
        self.crdt.update_family_state(
            payload["family_id"],
            {
                "action_type": payload["action_type"],
                "shelter_id": payload.get("shelter_id"),
                "date_str": payload["date_str"],
                "node_id": origin,
                "timestamp": payload["timestamp"],
            },
            ts=float(payload["timestamp"]),
            node_id=origin,
        )

    def _validate_message(self, msg: GossipMessage) -> None:
        if not isinstance(msg, GossipMessage):
            raise TypeError("Gossip message must be a GossipMessage")
        if (
            not isinstance(msg.msg_id, str)
            or not isinstance(msg.origin, str)
            or type(msg.ttl) is not int
            or msg.ttl < 0
            or msg.ttl > self.default_ttl
            or not isinstance(msg.hop_path, list)
            or any(not isinstance(node, str) or not node for node in msg.hop_path)
        ):
            raise ValueError("Malformed gossip envelope")
        if not msg.origin or not msg.hop_path or msg.hop_path[0] != msg.origin:
            raise ValueError("Gossip origin does not match the first hop")
        self._validate_event(msg.payload)
        expected_id = hashlib.sha256(
            (msg.payload["event_id"] + msg.origin).encode()
        ).hexdigest()
        if msg.msg_id != expected_id:
            raise ValueError("Gossip message ID does not match its origin and event")

    @staticmethod
    def _validate_event(payload: Dict) -> None:
        if not isinstance(payload, dict):
            raise ValueError("Gossip payload must be an event map")
        try:
            event = ReliefEvent.from_dict(payload)
            expected_id = compute_event_id(
                event.family_id,
                event.action_type.value,
                event.date_str,
                event.staff_id,
            )
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError(f"Malformed relief event: {exc}") from exc
        if (
            type(event.timestamp) is not int
            or event.timestamp < 0
            or not isinstance(event.metadata, dict)
            or (
                event.shelter_id is not None
                and not isinstance(event.shelter_id, str)
            )
        ):
            raise ValueError("Malformed relief event fields")
        if event.event_id != expected_id:
            raise ValueError("Relief event ID does not match its contents")

    # ------------------------------------------------------------------
    # State sync (full CRDT state exchange when peers reconnect)
    # ------------------------------------------------------------------

    def sync_with_peer(self, peer_relay: "GossipRelay") -> Tuple[int, int]:
        """
        Full CRDT state merge with a peer relay (used on reconnect).
        Returns (new_events, new_family_states) added to this node.
        """
        return self.crdt.merge(peer_relay.crdt)

    # ------------------------------------------------------------------
    # Diagnostic helpers
    # ------------------------------------------------------------------

    def seen_count(self) -> int:
        return len(self._seen_set)

    def print_stats(self) -> None:
        print(f"  Node {self.node_id}: {self.stats}")
