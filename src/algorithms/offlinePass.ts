import QRCode from 'qrcode';
import { PriorityLevel, RelocationPassPayload } from '../types/aazhisentra';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function canonicalMessage(p: Omit<RelocationPassPayload, 'signature' | 'publicKeyB64'>): string {
  return JSON.stringify({
    passId: p.passId,
    holderName: p.holderName,
    headcount: p.headcount,
    habitationId: p.habitationId,
    shelterId: p.shelterId,
    priorityLevel: p.priorityLevel,
    issuedAt: p.issuedAt,
    sigAlg: p.sigAlg,
  });
}

async function sha256DemoDigest(msg: string): Promise<string> {
  const salted = `KARAISER-DEMO-SECRET-2026::${msg}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const enc = new TextEncoder().encode(salted);
    const hash = await window.crypto.subtle.digest('SHA-256', enc);
    return toBase64(new Uint8Array(hash));
  }
  // Minimal deterministic fallback if crypto.subtle is unavailable (e.g. non-secure context)
  let h1 = 0xdeadbeef ^ salted.length;
  let h2 = 0x41c6ce57 ^ salted.length;
  for (let i = 0; i < salted.length; i++) {
    const ch = salted.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `DEMO-${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0)
    .toString(16)
    .padStart(8, '0')}`;
}

export function generateUniquePassId(): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  const ts = Date.now().toString(36).toUpperCase().slice(-4);
  return `KS-CHN-${ts}-${rand}`;
}

export function generateUniqueEventId(): string {
  const rand = Math.random().toString(36).substring(2, 7).toUpperCase();
  return `EVT-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export async function createSignedRelocationPass(params: {
  holderName: string;
  headcount: number;
  habitationId: string;
  habitationName: string;
  shelterId: string;
  shelterName: string;
  priorityLevel: PriorityLevel;
}): Promise<{ payload: RelocationPassPayload; qrDataUrl: string }> {
  const passId = generateUniquePassId();
  const issuedAt = new Date().toISOString();

  let sigAlg: RelocationPassPayload['sigAlg'] = 'SHA256-DEMO-FALLBACK';
  let publicKeyB64: string | undefined;
  let signature = '';

  const baseObj = {
    passId,
    holderName: params.holderName.trim(),
    headcount: Math.max(1, Math.round(params.headcount)),
    habitationId: params.habitationId,
    habitationName: params.habitationName,
    shelterId: params.shelterId,
    shelterName: params.shelterName,
    priorityLevel: params.priorityLevel,
    issuedAt,
  };

  // Attempt native Web Crypto Ed25519 signing; gracefully degrade to explicit Demo SHA-256 fallback
  try {
    if (typeof window !== 'undefined' && window.crypto?.subtle) {
      const keyPair = (await window.crypto.subtle.generateKey(
        { name: 'Ed25519' } as AlgorithmIdentifier,
        true,
        ['sign', 'verify']
      )) as CryptoKeyPair;

      const spki = await window.crypto.subtle.exportKey('spki', keyPair.publicKey);
      sigAlg = 'Ed25519';
      publicKeyB64 = toBase64(new Uint8Array(spki));
      const msgBytes = new TextEncoder().encode(canonicalMessage({ ...baseObj, sigAlg }));
      const sigBuf = await window.crypto.subtle.sign(
        { name: 'Ed25519' } as AlgorithmIdentifier,
        keyPair.privateKey,
        msgBytes
      );
      signature = toBase64(new Uint8Array(sigBuf));
    }
  } catch {
    sigAlg = 'SHA256-DEMO-FALLBACK';
    publicKeyB64 = undefined;
  }

  if (sigAlg === 'SHA256-DEMO-FALLBACK') {
    signature = await sha256DemoDigest(canonicalMessage({ ...baseObj, sigAlg }));
  }

  const payload: RelocationPassPayload = {
    ...baseObj,
    sigAlg,
    ...(publicKeyB64 ? { publicKeyB64 } : {}),
    signature,
  };

  const qrDataUrl = await QRCode.toDataURL(JSON.stringify(payload), {
    width: 240,
    margin: 2,
    color: {
      dark: '#0B1324',
      light: '#F8FAFC',
    },
  });

  return { payload, qrDataUrl };
}

export async function verifyRelocationPassPayload(
  rawJson: string
): Promise<{
  valid: boolean;
  payload: RelocationPassPayload | null;
  methodLabel: string;
  reason: string;
}> {
  let parsed: RelocationPassPayload;
  try {
    parsed = JSON.parse(rawJson) as RelocationPassPayload;
  } catch {
    return {
      valid: false,
      payload: null,
      methodLabel: 'Parse Error',
      reason: 'Payload is not valid JSON.',
    };
  }

  if (
    !parsed.passId ||
    !parsed.holderName ||
    !parsed.shelterId ||
    !parsed.habitationId ||
    !parsed.signature
  ) {
    return {
      valid: false,
      payload: null,
      methodLabel: 'Schema Validation',
      reason: 'Missing required relocation pass fields.',
    };
  }

  const msg = canonicalMessage({
    passId: parsed.passId,
    holderName: parsed.holderName,
    headcount: parsed.headcount,
    habitationId: parsed.habitationId,
    habitationName: parsed.habitationName,
    shelterId: parsed.shelterId,
    shelterName: parsed.shelterName,
    priorityLevel: parsed.priorityLevel,
    issuedAt: parsed.issuedAt,
    sigAlg: parsed.sigAlg,
  });

  if (parsed.sigAlg === 'Ed25519') {
    try {
      if (!parsed.publicKeyB64 || !window.crypto?.subtle) {
        return {
          valid: false,
          payload: parsed,
          methodLabel: 'Web Crypto Ed25519',
          reason: 'Ed25519 public key missing or Web Crypto unavailable in this browser.',
        };
      }
      const spkiBytes = fromBase64(parsed.publicKeyB64);
      const pubKey = await window.crypto.subtle.importKey(
        'spki',
        spkiBytes.buffer as ArrayBuffer,
        { name: 'Ed25519' } as AlgorithmIdentifier,
        true,
        ['verify']
      );
      const sigBytes = fromBase64(parsed.signature);
      const msgBytes = new TextEncoder().encode(msg);
      const ok = await window.crypto.subtle.verify(
        { name: 'Ed25519' } as AlgorithmIdentifier,
        pubKey,
        sigBytes.buffer as ArrayBuffer,
        msgBytes
      );
      return {
        valid: ok,
        payload: parsed,
        methodLabel: 'Web Crypto Ed25519',
        reason: ok
          ? 'Cryptographic Ed25519 signature verified cleanly.'
          : 'Ed25519 signature mismatch — pass payload may have been altered.',
      };
    } catch {
      return {
        valid: false,
        payload: parsed,
        methodLabel: 'Web Crypto Ed25519',
        reason: 'Browser failed to verify Ed25519 signature.',
      };
    }
  }

  const expected = await sha256DemoDigest(msg);
  const ok = expected === parsed.signature;
  return {
    valid: ok,
    payload: parsed,
    methodLabel: 'Demo SHA-256 Fallback (Explicitly Labelled)',
    reason: ok
      ? 'Demo SHA-256 payload integrity verified.'
      : 'Payload integrity hash mismatch — tampered or corrupted pass.',
  };
}
