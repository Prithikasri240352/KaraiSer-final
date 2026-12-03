"""
Bit-array Bloom Filter for seen-message deduplication in the gossip layer.
Avoids storing every message ID in memory while keeping false-positive rate < 0.1%.
"""
from __future__ import annotations

import math
import hashlib
from typing import Union


class BloomFilter:
    """
    Space-efficient probabilistic set.
    - No false negatives.
    - Configurable false-positive rate.

    Params:
        capacity   : expected number of distinct elements
        error_rate : desired max false-positive probability (e.g. 0.001 = 0.1%)
    """

    def __init__(self, capacity: int = 10_000, error_rate: float = 0.001):
        self.capacity   = capacity
        self.error_rate = error_rate
        self.size       = self._optimal_size(capacity, error_rate)
        self.hash_count = self._optimal_hashes(self.size, capacity)
        self._bits      = bytearray(math.ceil(self.size / 8))
        self._count     = 0

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def add(self, item: Union[str, bytes]) -> None:
        for pos in self._positions(item):
            byte_idx, bit_idx = divmod(pos, 8)
            self._bits[byte_idx] |= (1 << bit_idx)
        self._count += 1

    def __contains__(self, item: Union[str, bytes]) -> bool:
        return all(
            self._bits[byte_idx] & (1 << bit_idx)
            for byte_idx, bit_idx in
            (divmod(p, 8) for p in self._positions(item))
        )

    def __len__(self) -> int:
        return self._count

    # ------------------------------------------------------------------
    # Private
    # ------------------------------------------------------------------

    def _positions(self, item: Union[str, bytes]):
        """Yield k bit positions for item using double-hashing trick."""
        if isinstance(item, str):
            item = item.encode()
        h1 = int(hashlib.md5(item).hexdigest(),    16)
        h2 = int(hashlib.sha256(item).hexdigest(), 16)
        for i in range(self.hash_count):
            yield (h1 + i * h2) % self.size

    @staticmethod
    def _optimal_size(n: int, p: float) -> int:
        """Optimal bit-array size: m = -n*ln(p) / (ln 2)^2"""
        return int(-n * math.log(p) / (math.log(2) ** 2))

    @staticmethod
    def _optimal_hashes(m: int, n: int) -> int:
        """Optimal number of hash functions: k = (m/n) * ln 2"""
        return max(1, int((m / n) * math.log(2)))
