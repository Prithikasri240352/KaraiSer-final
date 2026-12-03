"""
Base45 encoding/decoding.
Used by QR codes (e.g. EU DCC) because Base45 is more QR-efficient than Base64.

Alphabet: 0-9 A-Z space $ % * + - . / :  (45 characters)
Encoding: every 2 input bytes → 3 Base45 characters
          odd trailing byte  → 2 Base45 characters
"""
from __future__ import annotations

ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:"
_ENC = {i: c for i, c in enumerate(ALPHABET)}
_DEC = {c: i for i, c in enumerate(ALPHABET)}


def base45_encode(data: bytes) -> str:
    out = []
    for i in range(0, len(data) - 1, 2):
        x = data[i] * 256 + data[i + 1]
        c, x = divmod(x, 45 * 45)
        b, a  = divmod(x, 45)
        out += [_ENC[a], _ENC[b], _ENC[c]]
    # Odd trailing byte
    if len(data) % 2:
        x = data[-1]
        b, a = divmod(x, 45)
        out += [_ENC[a], _ENC[b]]
    return "".join(out)


def base45_decode(text: str) -> bytes:
    if not isinstance(text, str):
        raise TypeError("Base45 input must be a string")
    if len(text) % 3 == 1:
        raise ValueError("Invalid Base45 length")
    out = []
    for i in range(0, len(text) - 2, 3):
        try:
            a, b, c = _DEC[text[i]], _DEC[text[i + 1]], _DEC[text[i + 2]]
        except KeyError as exc:
            raise ValueError(f"Invalid Base45 character: {exc}")
        x = a + b * 45 + c * 45 * 45
        if x > 0xFFFF:
            raise ValueError(f"Base45 value {x} out of 16-bit range at position {i}")
        out += [x >> 8, x & 0xFF]
    # Odd trailing pair
    if len(text) % 3 == 2:
        a, b = _DEC[text[-2]], _DEC[text[-1]]
        x = a + b * 45
        if x > 0xFF:
            raise ValueError(f"Base45 trailing value {x} out of byte range")
        out.append(x)
    return bytes(out)
