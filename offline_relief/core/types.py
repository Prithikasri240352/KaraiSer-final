"""
Shared types, enums, and constants used across all modules.
"""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Dict, List, Optional


# ---------------------------------------------------------------------------
# Enumerations
# ---------------------------------------------------------------------------

class ActionType(str, Enum):
    CHECK_IN    = "CHECK_IN"
    CHECK_OUT   = "CHECK_OUT"
    FOOD_KIT    = "FOOD_KIT"
    MEDICINE    = "MEDICINE"
    WATER       = "WATER"
    BLANKET     = "BLANKET"
    ALLOCATION  = "ALLOCATION"
    DEALLOCATION = "DEALLOCATION"


class PassStatus(str, Enum):
    VALID   = "VALID"
    EXPIRED = "EXPIRED"
    INVALID_SIGNATURE = "INVALID_SIGNATURE"
    SCHEMA_ERROR      = "SCHEMA_ERROR"
    TAMPERED          = "TAMPERED"


class ZoneType(str, Enum):
    RED    = "RED"
    ORANGE = "ORANGE"
    GREEN  = "GREEN"


# ---------------------------------------------------------------------------
# QR Pass Payload
# ---------------------------------------------------------------------------

@dataclass
class FamilyPass:
    """The canonical data embedded in a QR pass."""
    family_id:    str
    family_name:  str
    head_of_family: str
    family_size:  int
    vulnerability_score: float          # 0.0 – 1.0
    hazard_risk:  float                 # 0.0 – 1.0
    zone:         str                   # zone code
    issued_at:    int = field(default_factory=lambda: int(time.time()))
    expires_at:   int = field(default_factory=lambda: int(time.time()) + 7 * 86400)
    issued_by:    str = "authority"

    def to_dict(self) -> Dict[str, Any]:
        return {
            "fid":  self.family_id,
            "fn":   self.family_name,
            "hof":  self.head_of_family,
            "fs":   self.family_size,
            "vs":   self.vulnerability_score,
            "hr":   self.hazard_risk,
            "zone": self.zone,
            "iat":  self.issued_at,
            "exp":  self.expires_at,
            "iss":  self.issued_by,
        }

    @staticmethod
    def from_dict(d: Dict[str, Any]) -> "FamilyPass":
        return FamilyPass(
            family_id=d["fid"],
            family_name=d["fn"],
            head_of_family=d["hof"],
            family_size=d["fs"],
            vulnerability_score=d["vs"],
            hazard_risk=d["hr"],
            zone=d["zone"],
            issued_at=d["iat"],
            expires_at=d["exp"],
            issued_by=d["iss"],
        )


# ---------------------------------------------------------------------------
# Relief Event
# ---------------------------------------------------------------------------

@dataclass
class ReliefEvent:
    """An atomic relief action logged by field staff."""
    event_id:    str              # deterministic SHA-256 hash
    family_id:   str
    action_type: ActionType
    staff_id:    str
    timestamp:   int              # Unix epoch seconds
    date_str:    str              # YYYY-MM-DD (for idempotency key)
    shelter_id:  Optional[str] = None
    metadata:    Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "event_id":    self.event_id,
            "family_id":   self.family_id,
            "action_type": self.action_type.value,
            "staff_id":    self.staff_id,
            "timestamp":   self.timestamp,
            "date_str":    self.date_str,
            "shelter_id":  self.shelter_id,
            "metadata":    self.metadata,
        }

    @staticmethod
    def from_dict(d: Dict[str, Any]) -> "ReliefEvent":
        return ReliefEvent(
            event_id=d["event_id"],
            family_id=d["family_id"],
            action_type=ActionType(d["action_type"]),
            staff_id=d["staff_id"],
            timestamp=d["timestamp"],
            date_str=d["date_str"],
            shelter_id=d.get("shelter_id"),
            metadata=d.get("metadata", {}),
        )


# ---------------------------------------------------------------------------
# Shelter
# ---------------------------------------------------------------------------

@dataclass
class Shelter:
    shelter_id:    str
    name:          str
    total_beds:    int
    available_beds: int
    zone:          str
    has_water:     bool = True
    has_power:     bool = True
    has_medical:   bool = False

    @property
    def occupancy_pct(self) -> float:
        if self.total_beds == 0:
            return 0.0
        return (self.total_beds - self.available_beds) / self.total_beds


# ---------------------------------------------------------------------------
# Gossip Message
# ---------------------------------------------------------------------------

@dataclass
class GossipMessage:
    """Wrapper transmitted via gossip relay."""
    msg_id:   str               # SHA-256(event_id + origin_node_id)
    origin:   str               # node ID that first created the event
    ttl:      int               # decremented each hop
    payload:  Dict[str, Any]    # serialised ReliefEvent
    hop_path: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "msg_id":  self.msg_id,
            "origin":  self.origin,
            "ttl":     self.ttl,
            "payload": self.payload,
            "hop_path": self.hop_path,
        }

    @staticmethod
    def from_dict(d: Dict[str, Any]) -> "GossipMessage":
        return GossipMessage(
            msg_id=d["msg_id"],
            origin=d["origin"],
            ttl=d["ttl"],
            payload=d["payload"],
            hop_path=d.get("hop_path", []),
        )


# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

DEFAULT_TTL         = 5          # max gossip hops
BLOOM_CAPACITY      = 10_000     # expected unique messages in Bloom filter
BLOOM_ERROR_RATE    = 0.001      # 0.1% false-positive rate
PRIORITY_WEIGHTS    = (0.35, 0.30, 0.20, 0.15)   # w1 vulnerability, w2 hazard, w3 family_size, w4 wait
PASS_VERSION        = 1
