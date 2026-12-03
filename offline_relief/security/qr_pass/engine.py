"""
Module 1: Cryptographic QR Pass Engine
=======================================
Algorithm stack:
    Sign:   CBOR-encode → Ed25519-sign → append signature → Zlib-compress
            → Base45-encode
    Verify: Base45-decode → decompress → split payload/sig → verify signature
            → CBOR-decode → validate expiry + schema

Payload wire format (bytes):
    ZLIB( CBOR_PAYLOAD (variable) | SIGNATURE (64 bytes) )
"""
from __future__ import annotations

import time
import zlib
import logging
import math
from dataclasses import dataclass
from typing import Tuple

import cbor2
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)
from cryptography.hazmat.primitives.serialization import (
    Encoding, PublicFormat, PrivateFormat, NoEncryption,
    load_pem_private_key, load_pem_public_key,
)
from cryptography.exceptions import InvalidSignature

from offline_relief.core.types import FamilyPass, PassStatus, PASS_VERSION
from .base45 import base45_encode, base45_decode

logger = logging.getLogger(__name__)

SIG_LEN = 64   # Ed25519 signature is always 64 bytes
MAX_QR_LENGTH = 16_384
MAX_DECOMPRESSED_SIZE = 1_048_576


# ---------------------------------------------------------------------------
# Key Management
# ---------------------------------------------------------------------------

def generate_keypair() -> Tuple[Ed25519PrivateKey, Ed25519PublicKey]:
    """Generate a fresh Ed25519 keypair.  Call once at authority setup."""
    private_key = Ed25519PrivateKey.generate()
    return private_key, private_key.public_key()


def private_key_to_pem(private_key: Ed25519PrivateKey) -> bytes:
    return private_key.private_bytes(Encoding.PEM, PrivateFormat.PKCS8, NoEncryption())


def public_key_to_pem(public_key: Ed25519PublicKey) -> bytes:
    return public_key.public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo)


def load_private_key(pem: bytes) -> Ed25519PrivateKey:
    return load_pem_private_key(pem, password=None)


def load_public_key(pem: bytes) -> Ed25519PublicKey:
    return load_pem_public_key(pem)


# ---------------------------------------------------------------------------
# Signing (authority / server side)
# ---------------------------------------------------------------------------

def issue_pass(family_pass: FamilyPass, private_key: Ed25519PrivateKey) -> str:
    """
    Encode and sign a FamilyPass, return the QR string.

    QR_string = Base45( Compress( CBOR(payload_dict) + Signature ) )
    """
    payload_dict = {"v": PASS_VERSION, **family_pass.to_dict()}

    # 1. CBOR encode
    cbor_bytes: bytes = cbor2.dumps(payload_dict)

    # Sign the canonical payload bytes, then compress the complete wire body.
    signature: bytes = private_key.sign(cbor_bytes)
    wire: bytes = zlib.compress(cbor_bytes + signature, level=6)

    # Base45 encode → QR-printable string
    qr_string: str = base45_encode(wire)

    logger.debug("Issued pass for family=%s  qr_len=%d", family_pass.family_id, len(qr_string))
    return qr_string


# ---------------------------------------------------------------------------
# Verification (offline field staff)
# ---------------------------------------------------------------------------

@dataclass
class VerifyResult:
    status:      PassStatus
    family_pass: FamilyPass | None = None
    message:     str = ""


def verify_pass(
    qr_string: str,
    public_key: Ed25519PublicKey,
    *,
    now: int | None = None,
) -> VerifyResult:
    """
    Offline verification of a QR pass string.

    Steps:
        1. Base45-decode
        2. Decompress the bounded wire body and split off the signature
        3. Verify Ed25519 signature against the CBOR payload
        4. CBOR-decode the signed payload
        5. Validate expiry timestamp
        6. Validate required schema fields
    """
    if not isinstance(qr_string, str) or not qr_string or len(qr_string) > MAX_QR_LENGTH:
        return VerifyResult(PassStatus.TAMPERED, message="QR payload is empty or exceeds size limit")

    # --- 1. Base45 decode ---
    try:
        wire = base45_decode(qr_string)
    except (ValueError, IndexError) as exc:
        return VerifyResult(PassStatus.TAMPERED, message=f"Base45 decode failed: {exc}")

    # Bound decompression before parsing attacker-controlled QR contents.
    try:
        decompressor = zlib.decompressobj()
        decoded = decompressor.decompress(wire, MAX_DECOMPRESSED_SIZE + 1)
        if (
            len(decoded) > MAX_DECOMPRESSED_SIZE
            or decompressor.unconsumed_tail
            or not decompressor.eof
            or decompressor.unused_data
        ):
            return VerifyResult(PassStatus.TAMPERED, message="Invalid or oversized compressed payload")
    except zlib.error as exc:
        return VerifyResult(PassStatus.TAMPERED, message=f"Decompression failed: {exc}")

    if len(decoded) <= SIG_LEN:
        return VerifyResult(PassStatus.TAMPERED, message="Payload too short to contain signature")

    # --- 2. Split CBOR payload / signature ---
    cbor_bytes = decoded[:-SIG_LEN]
    signature = decoded[-SIG_LEN:]

    # --- 3. Verify Ed25519 before parsing untrusted CBOR ---
    try:
        public_key.verify(signature, cbor_bytes)
    except InvalidSignature:
        return VerifyResult(PassStatus.INVALID_SIGNATURE, message="Ed25519 signature mismatch")
    except (TypeError, ValueError) as exc:
        return VerifyResult(PassStatus.INVALID_SIGNATURE, message=str(exc))

    # --- 4. CBOR decode ---
    try:
        payload_dict = cbor2.loads(cbor_bytes)
    except (cbor2.CBORDecodeError, ValueError, TypeError) as exc:
        return VerifyResult(PassStatus.TAMPERED, message=f"CBOR decoding failed: {exc}")

    if not isinstance(payload_dict, dict):
        return VerifyResult(PassStatus.SCHEMA_ERROR, message="Pass payload must be a CBOR map")

    # --- 5. Validate schema and version before reading timestamps ---
    required = {"v", "fid", "fn", "hof", "fs", "vs", "hr", "zone", "iat", "exp", "iss"}
    if set(payload_dict) != required:
        missing = required - set(payload_dict)
        extra = set(payload_dict) - required
        return VerifyResult(
            PassStatus.SCHEMA_ERROR,
            message=f"Invalid fields (missing={sorted(missing)}, extra={sorted(extra)})",
        )
    if type(payload_dict["v"]) is not int or payload_dict["v"] != PASS_VERSION:
        return VerifyResult(PassStatus.SCHEMA_ERROR, message="Unsupported pass version")

    string_fields = ("fid", "fn", "hof", "zone", "iss")
    if any(not isinstance(payload_dict[name], str) or not payload_dict[name].strip() for name in string_fields):
        return VerifyResult(PassStatus.SCHEMA_ERROR, message="Pass text fields must be non-empty strings")
    if type(payload_dict["fs"]) is not int or payload_dict["fs"] < 1:
        return VerifyResult(PassStatus.SCHEMA_ERROR, message="Family size must be a positive integer")
    for name in ("iat", "exp"):
        if type(payload_dict[name]) is not int or payload_dict[name] < 0:
            return VerifyResult(PassStatus.SCHEMA_ERROR, message=f"{name} must be a non-negative integer")
    for name in ("vs", "hr"):
        value = payload_dict[name]
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not 0 <= value <= 1:
            return VerifyResult(PassStatus.SCHEMA_ERROR, message=f"{name} must be a finite number from 0 to 1")
    if payload_dict["exp"] <= payload_dict["iat"]:
        return VerifyResult(PassStatus.SCHEMA_ERROR, message="Expiration must be later than issuance")

    current_time = int(time.time()) if now is None else now
    if payload_dict["iat"] > current_time + 300:
        return VerifyResult(PassStatus.SCHEMA_ERROR, message="Pass issuance time is in the future")
    if payload_dict["exp"] <= current_time:
        return VerifyResult(
            PassStatus.EXPIRED,
            message=f"Pass expired at {payload_dict['exp']} (now={current_time})"
        )

    try:
        fp = FamilyPass.from_dict(payload_dict)
    except (KeyError, TypeError, ValueError) as exc:
        return VerifyResult(PassStatus.SCHEMA_ERROR, message=str(exc))

    return VerifyResult(PassStatus.VALID, family_pass=fp)
