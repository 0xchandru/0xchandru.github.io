import crypto from 'node:crypto';

// ASN.1 DER SubjectPublicKeyInfo header for uncompressed ECDSA P-256 (secp256r1)
const P256_SPKI_PREFIX = Buffer.from(
  '3059301306072a8648ce3d020106082a8648ce3d03010703420004',
  'hex',
);

export function toBase64Url(buf: Buffer): string {
  return buf.toString('base64url');
}

export function fromBase64Url(input: string): Buffer {
  return Buffer.from(input, 'base64url');
}

export function generateWebAuthnChallenge(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function pad32(buf: Buffer): Buffer {
  if (buf.length === 32) return buf;
  if (buf.length > 32) return buf.subarray(buf.length - 32);
  const out = Buffer.alloc(32);
  buf.copy(out, 32 - buf.length);
  return out;
}

function readCbor(buf: Buffer, offset = 0): { value: unknown; nextOffset: number } {
  if (offset >= buf.length) {
    throw new Error('Unexpected end of CBOR buffer');
  }
  const initial = buf[offset]!;
  const major = initial >> 5;
  const addInfo = initial & 0x1f;
  let pos = offset + 1;

  const readUint = (info: number): number => {
    if (info < 24) return info;
    if (info === 24) {
      const val = buf.readUInt8(pos);
      pos += 1;
      return val;
    }
    if (info === 25) {
      const val = buf.readUInt16BE(pos);
      pos += 2;
      return val;
    }
    if (info === 26) {
      const val = buf.readUInt32BE(pos);
      pos += 4;
      return val;
    }
    throw new Error(`Unsupported CBOR length info: ${info}`);
  };

  if (major === 0) {
    return { value: readUint(addInfo), nextOffset: pos };
  }
  if (major === 1) {
    return { value: -1 - readUint(addInfo), nextOffset: pos };
  }
  if (major === 2) {
    const len = readUint(addInfo);
    const value = buf.subarray(pos, pos + len);
    return { value, nextOffset: pos + len };
  }
  if (major === 3) {
    const len = readUint(addInfo);
    const value = buf.subarray(pos, pos + len).toString('utf8');
    return { value, nextOffset: pos + len };
  }
  if (major === 4) {
    const len = readUint(addInfo);
    const arr: unknown[] = [];
    for (let i = 0; i < len; i += 1) {
      const item = readCbor(buf, pos);
      arr.push(item.value);
      pos = item.nextOffset;
    }
    return { value: arr, nextOffset: pos };
  }
  if (major === 5) {
    const len = readUint(addInfo);
    const map = new Map<unknown, unknown>();
    for (let i = 0; i < len; i += 1) {
      const k = readCbor(buf, pos);
      pos = k.nextOffset;
      const v = readCbor(buf, pos);
      pos = v.nextOffset;
      map.set(k.value, v.value);
    }
    return { value: map, nextOffset: pos };
  }
  if (major === 6) {
    readUint(addInfo);
    return readCbor(buf, pos);
  }
  if (major === 7) {
    if (addInfo === 20) return { value: false, nextOffset: pos };
    if (addInfo === 21) return { value: true, nextOffset: pos };
    if (addInfo === 22) return { value: null, nextOffset: pos };
    if (addInfo === 23) return { value: undefined, nextOffset: pos };
    if (addInfo === 25) return { value: 0, nextOffset: pos + 2 };
    if (addInfo === 26) return { value: 0, nextOffset: pos + 4 };
    if (addInfo === 27) return { value: 0, nextOffset: pos + 8 };
  }
  throw new Error(`Unsupported CBOR major type: ${major}`);
}

export function extractSpkiFromAttestationObject(input: {
  attestationObjectB64u: string;
  expectedCredentialIdB64u: string;
  expectedRpIds: string[];
}): { spkiB64: string; signCount: number } {
  const attBuf = fromBase64Url(input.attestationObjectB64u);
  const { value } = readCbor(attBuf, 0);
  if (!(value instanceof Map)) {
    throw new Error('Invalid attestationObject CBOR');
  }
  const authData = value.get('authData');
  if (!Buffer.isBuffer(authData) || authData.length < 55) {
    throw new Error('Attestation authenticatorData is incomplete');
  }

  const rpIdHash = authData.subarray(0, 32);
  const matchedRp = input.expectedRpIds.some((rpId) => {
    const expectedHash = crypto.createHash('sha256').update(rpId, 'utf8').digest();
    return crypto.timingSafeEqual(rpIdHash, expectedHash);
  });
  if (!matchedRp) {
    throw new Error('Passkey RP ID mismatch');
  }

  const flags = authData[32]!;
  if ((flags & 0x01) === 0 || (flags & 0x40) === 0) {
    throw new Error('Passkey attestation flags missing UP or AT bit');
  }
  const signCount = authData.readUInt32BE(33);

  const credIdLen = authData.readUInt16BE(53);
  const credIdStart = 55;
  const credIdEnd = credIdStart + credIdLen;
  if (authData.length <= credIdEnd) {
    throw new Error('Attestation credential data truncated');
  }
  const credIdB64u = toBase64Url(authData.subarray(credIdStart, credIdEnd));
  if (credIdB64u !== input.expectedCredentialIdB64u) {
    throw new Error('Passkey credential ID mismatch');
  }

  const { value: coseKey } = readCbor(authData, credIdEnd);
  if (!(coseKey instanceof Map)) {
    throw new Error('Invalid COSE public key');
  }
  const kty = coseKey.get(1);
  const alg = coseKey.get(3);
  const crv = coseKey.get(-1);
  const x = coseKey.get(-2);
  const y = coseKey.get(-3);
  if (kty !== 2 || alg !== -7 || crv !== 1 || !Buffer.isBuffer(x) || !Buffer.isBuffer(y)) {
    throw new Error('Unsupported passkey algorithm (requires ES256 / P-256)');
  }

  const spki = Buffer.concat([P256_SPKI_PREFIX, pad32(x), pad32(y)]);
  // Validate key parses via Node crypto before persisting
  crypto.createPublicKey({ key: spki, format: 'der', type: 'spki' });
  return { spkiB64: spki.toString('base64'), signCount };
}

export function normalizeProvidedSpki(publicKeySpkiB64OrUrl: string): string {
  const normalizedB64 =
    publicKeySpkiB64OrUrl.includes('-') || publicKeySpkiB64OrUrl.includes('_')
      ? Buffer.from(publicKeySpkiB64OrUrl, 'base64url').toString('base64')
      : publicKeySpkiB64OrUrl;
  const der = Buffer.from(normalizedB64, 'base64');
  const key = crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
  const exported = key.export({ format: 'der', type: 'spki' }) as Buffer;
  return exported.toString('base64');
}

export function verifyClientDataJson(input: {
  clientDataJsonB64u: string;
  expectedType: 'webauthn.create' | 'webauthn.get';
  expectedChallenge: string;
  allowedOrigins: string[];
}): Buffer {
  const raw = fromBase64Url(input.clientDataJsonB64u);
  const parsed = JSON.parse(raw.toString('utf8')) as {
    type?: unknown;
    challenge?: unknown;
    origin?: unknown;
  };
  if (parsed.type !== input.expectedType) {
    throw new Error('WebAuthn clientData type mismatch');
  }
  if (
    typeof parsed.challenge !== 'string' ||
    parsed.challenge.length !== input.expectedChallenge.length ||
    !crypto.timingSafeEqual(
      Buffer.from(parsed.challenge, 'utf8'),
      Buffer.from(input.expectedChallenge, 'utf8'),
    )
  ) {
    throw new Error('WebAuthn challenge mismatch');
  }
  if (typeof parsed.origin !== 'string' || !input.allowedOrigins.includes(parsed.origin)) {
    throw new Error('WebAuthn origin is not allowed');
  }
  return raw;
}

export function verifyPasskeyAssertion(input: {
  clientDataJsonB64u: string;
  authenticatorDataB64u: string;
  signatureB64u: string;
  expectedChallenge: string;
  allowedOrigins: string[];
  expectedRpIds: string[];
  publicKeySpkiB64: string;
  previousCounter: number;
}): { nextCounter: number } {
  const clientDataRaw = verifyClientDataJson({
    clientDataJsonB64u: input.clientDataJsonB64u,
    expectedType: 'webauthn.get',
    expectedChallenge: input.expectedChallenge,
    allowedOrigins: input.allowedOrigins,
  });

  const authData = fromBase64Url(input.authenticatorDataB64u);
  if (authData.length < 37) {
    throw new Error('Invalid authenticatorData length');
  }

  const rpIdHash = authData.subarray(0, 32);
  const matchedRp = input.expectedRpIds.some((rpId) => {
    const expectedHash = crypto.createHash('sha256').update(rpId, 'utf8').digest();
    return crypto.timingSafeEqual(rpIdHash, expectedHash);
  });
  if (!matchedRp) {
    throw new Error('Passkey RP ID verification failed');
  }

  const flags = authData[32]!;
  if ((flags & 0x01) === 0) {
    throw new Error('Passkey user-present flag is missing');
  }

  const signCount = authData.readUInt32BE(33);
  if (input.previousCounter > 0 && signCount > 0 && signCount <= input.previousCounter) {
    throw new Error('Passkey signature counter did not advance');
  }

  const clientDataHash = crypto.createHash('sha256').update(clientDataRaw).digest();
  const signedPayload = Buffer.concat([authData, clientDataHash]);
  const signature = fromBase64Url(input.signatureB64u);
  const key = crypto.createPublicKey({
    key: Buffer.from(input.publicKeySpkiB64, 'base64'),
    format: 'der',
    type: 'spki',
  });

  const valid = crypto.verify('sha256', signedPayload, key, signature);
  if (!valid) {
    throw new Error('Passkey cryptographic signature invalid');
  }

  return { nextCounter: Math.max(input.previousCounter, signCount) };
}
