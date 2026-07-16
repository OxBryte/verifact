// ============================================================
// VeriFact Protocol — Ed25519 Signature Utilities (TS Side)
// Client-side reference for verifying node signatures
// ============================================================

/**
 * Verifies an Ed25519 signature produced by the Go signing node.
 *
 * Consuming agents can use this to verify that a VerificationResponse
 * has not been tampered with between the VeriFact node and their endpoint.
 *
 * Usage:
 *   import { verifySignature } from "verifact-sdk";
 *   const isValid = await verifySignature(response, publicKeyHex);
 *
 * NOTE: The Web Crypto API (SubtleCrypto) is used here for browser + Node.js
 * compatibility. Bun and Node 22+ both support this natively.
 */
export async function verifySignature(
  payload: object,
  signatureHex: string,
  publicKeyHex: string
): Promise<boolean> {
  try {
    // Remove "0x" prefix if present
    const sigHex = signatureHex.startsWith("0x") ? signatureHex.slice(2) : signatureHex;
    const pubHex = publicKeyHex.startsWith("0x") ? publicKeyHex.slice(2) : publicKeyHex;

    const sigBytes = hexToBytes(sigHex);
    const pubKeyBytes = hexToBytes(pubHex);

    // Import the Ed25519 public key into Web Crypto
    // Cast .buffer to ArrayBuffer to satisfy strict TypeScript 5.9+ overload types
    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      pubKeyBytes.buffer as ArrayBuffer,
      { name: "Ed25519" },
      false,
      ["verify"]
    );

    // Re-serialize the payload with the same canonical JSON format used by Go
    const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));

    const isValid = await crypto.subtle.verify(
      "Ed25519",
      cryptoKey,
      sigBytes.buffer as ArrayBuffer,
      payloadBytes
    );
    return isValid;
  } catch (err) {
    console.error("[SIGNING] Signature verification failed:", err);
    return false;
  }
}

/**
 * Strips the attestation from a response and returns the signable payload.
 * This is what the Go node signs — the response without the signature field itself.
 */
export function extractSignablePayload(response: Record<string, unknown>): Record<string, unknown> {
  const { attestation, ...rest } = response;
  const { signature: _sig, ...attestationWithoutSig } = (attestation as Record<string, unknown>) ?? {};
  return { ...rest, attestation: attestationWithoutSig };
}

// ── Helpers ────────────────────────────────────────────────────────────────

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) throw new Error("Hex string must have even length");
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}
