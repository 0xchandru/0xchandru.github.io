export interface PasskeyAssertionPayload {
  id: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
}

export interface PasskeyRegistrationPayload {
  id: string;
  clientDataJSON: string;
  attestationObject?: string | undefined;
  publicKeySpki?: string | undefined;
  transports: string[];
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.credentials?.create) &&
    Boolean(navigator.credentials?.get)
  );
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUint8Array(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + pad);
  const buf = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function startBrowserPasskeyRegistration(options: {
  challenge: string;
  rp: { name: string; id: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: Array<{ type: 'public-key'; alg: number }>;
  excludeCredentials: Array<{ id: string; type: 'public-key'; transports?: string[] }>;
  timeout?: number;
  authenticatorSelection?: AuthenticatorSelectionCriteria;
  attestation?: AttestationConveyancePreference;
}): Promise<PasskeyRegistrationPayload> {
  if (!isWebAuthnSupported()) {
    throw new Error('This browser or device does not support WebAuthn Passkeys.');
  }

  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: base64UrlToUint8Array(options.challenge),
      rp: options.rp,
      user: {
        id: base64UrlToUint8Array(options.user.id),
        name: options.user.name,
        displayName: options.user.displayName,
      },
      pubKeyCredParams: options.pubKeyCredParams,
      excludeCredentials: options.excludeCredentials.map((c) => ({
        id: base64UrlToUint8Array(c.id),
        type: 'public-key',
      })),
      timeout: options.timeout ?? 60000,
      ...(options.authenticatorSelection
        ? { authenticatorSelection: options.authenticatorSelection }
        : {}),
      ...(options.attestation ? { attestation: options.attestation } : {}),
    },
  })) as PublicKeyCredential | null;

  if (!cred || !(cred.response instanceof AuthenticatorAttestationResponse)) {
    throw new Error('Passkey registration was cancelled or no credential returned.');
  }

  const spkiBuf =
    typeof cred.response.getPublicKey === 'function' ? cred.response.getPublicKey() : null;
  const transports =
    typeof cred.response.getTransports === 'function' ? cred.response.getTransports() : [];

  return {
    id: cred.id,
    clientDataJSON: bufferToBase64Url(cred.response.clientDataJSON),
    attestationObject: bufferToBase64Url(cred.response.attestationObject),
    ...(spkiBuf ? { publicKeySpki: bufferToBase64Url(spkiBuf) } : {}),
    transports,
  };
}

export async function startBrowserPasskeyAssertion(options: {
  challenge: string;
  rpId: string;
  timeout?: number;
  userVerification?: UserVerificationRequirement;
  allowCredentials: Array<{ id: string; type: 'public-key'; transports?: string[] }>;
}): Promise<PasskeyAssertionPayload> {
  if (!isWebAuthnSupported()) {
    throw new Error('This browser or device does not support WebAuthn Passkeys.');
  }

  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: base64UrlToUint8Array(options.challenge),
      rpId: options.rpId,
      timeout: options.timeout ?? 60000,
      userVerification: options.userVerification ?? 'preferred',
      allowCredentials: options.allowCredentials.map((c) => ({
        id: base64UrlToUint8Array(c.id),
        type: 'public-key',
      })),
    },
  })) as PublicKeyCredential | null;

  if (!cred || !(cred.response instanceof AuthenticatorAssertionResponse)) {
    throw new Error('Passkey verification was cancelled.');
  }

  return {
    id: cred.id,
    clientDataJSON: bufferToBase64Url(cred.response.clientDataJSON),
    authenticatorData: bufferToBase64Url(cred.response.authenticatorData),
    signature: bufferToBase64Url(cred.response.signature),
  };
}
