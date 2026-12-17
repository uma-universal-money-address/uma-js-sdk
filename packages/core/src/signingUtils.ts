import { createSha256Hash } from "./createHash.js";
import { ecdsaSign } from "./ecdsa.js";

export async function signPayload(
  payload: string,
  privateKeyBytes: Uint8Array,
) {
  const encoder = new TextEncoder();
  const encodedPayload = encoder.encode(payload);
  const hashedPayload = await createSha256Hash(encodedPayload);

  return uint8ArrayToHexString(ecdsaSign(hashedPayload, privateKeyBytes));
}

export async function signBytePayload(
  payload: Uint8Array,
  privateKeyBytes: Uint8Array,
) {
  const hashedPayload = await createSha256Hash(payload);

  return ecdsaSign(hashedPayload, privateKeyBytes);
}

export function uint8ArrayToHexString(uint8Array: Uint8Array) {
  return Array.from(uint8Array)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
