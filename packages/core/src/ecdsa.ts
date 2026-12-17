import { secp256k1 } from "@noble/curves/secp256k1";

/*
 * ECDSA over secp256k1, backed by @noble/curves. These helpers keep the
 * behaviour the SDK had with the `secp256k1` package (libsecp256k1):
 * - signatures are deterministic (RFC 6979), low-S and DER encoded;
 * - DER signatures are parsed with libsecp256k1's rules: malformed encodings
 *   throw, while out-of-range r or s values only make verification fail;
 * - high-S signatures are normalized before verification;
 * - compressed, uncompressed and hybrid public keys are accepted.
 */

const SIGNATURE_PARSE_ERROR = "Signature could not be parsed";
const PUBLIC_KEY_PARSE_ERROR = "Public Key could not be parsed";
const SIGN_ERROR =
  "The nonce generation function failed, or the private key was invalid";

function assertUint8Array(name: string, value: unknown, length?: number[]) {
  if (!(value instanceof Uint8Array)) {
    throw new Error(`Expected ${name} to be an Uint8Array`);
  }
  if (length !== undefined && !length.includes(value.length)) {
    const expected =
      length.length === 1 ? `${length[0]}` : `[${length.join(", ")}]`;
    throw new Error(
      `Expected ${name} to be an Uint8Array with length ${expected}`,
    );
  }
}

/** Port of libsecp256k1's `secp256k1_ecdsa_sig_parse`. */
function parseDerSignature(signature: Uint8Array) {
  let pos = 0;

  const readLength = () => {
    if (pos >= signature.length) throw new Error(SIGNATURE_PARSE_ERROR);
    const first = signature[pos++];
    if (first < 0x80) return first;
    // Indefinite (0x80) and reserved (0xff) lengths are not allowed in DER.
    if (first === 0x80 || first === 0xff) {
      throw new Error(SIGNATURE_PARSE_ERROR);
    }
    let lengthBytes = first & 0x7f;
    if (lengthBytes > signature.length - pos || signature[pos] === 0) {
      throw new Error(SIGNATURE_PARSE_ERROR);
    }
    let length = 0;
    while (lengthBytes-- > 0) length = length * 256 + signature[pos++];
    // The long form must fit in the input and must not be used below 128.
    if (length > signature.length - pos || length < 0x80) {
      throw new Error(SIGNATURE_PARSE_ERROR);
    }
    return length;
  };

  const readInteger = () => {
    if (pos >= signature.length || signature[pos++] !== 0x02) {
      throw new Error(SIGNATURE_PARSE_ERROR);
    }
    const length = readLength();
    if (length === 0 || length > signature.length - pos) {
      throw new Error(SIGNATURE_PARSE_ERROR);
    }
    const first = signature[pos];
    const second = signature[pos + 1];
    if (
      length > 1 &&
      ((first === 0x00 && second < 0x80) || (first === 0xff && second >= 0x80))
    ) {
      // Excessive 0x00 or 0xff padding.
      throw new Error(SIGNATURE_PARSE_ERROR);
    }
    const end = pos + length;
    const start = first === 0x00 ? pos + 1 : pos;
    pos = end;
    // Negative and too large values are read as 0, which never verifies.
    if (first >= 0x80 || end - start > 32) return 0n;
    let value = 0n;
    for (let i = start; i < end; i++) {
      value = (value << 8n) | BigInt(signature[i]);
    }
    return value < secp256k1.CURVE.n ? value : 0n;
  };

  if (signature.length === 0 || signature[pos++] !== 0x30) {
    throw new Error(SIGNATURE_PARSE_ERROR);
  }
  if (readLength() !== signature.length - pos) {
    throw new Error(SIGNATURE_PARSE_ERROR);
  }
  const r = readInteger();
  const s = readInteger();
  if (pos !== signature.length) throw new Error(SIGNATURE_PARSE_ERROR);
  return { r, s };
}

/** Validates a public key and returns it in a form @noble/curves accepts. */
function parsePublicKey(publicKey: Uint8Array) {
  assertUint8Array("public key", publicKey, [33, 65]);
  let key = publicKey;
  const prefix = publicKey[0];
  if (publicKey.length === 65 && (prefix === 0x06 || prefix === 0x07)) {
    // Hybrid encoding: an uncompressed key whose prefix also gives y's parity.
    if ((publicKey[64] & 1) !== (prefix & 1)) {
      throw new Error(PUBLIC_KEY_PARSE_ERROR);
    }
    key = Uint8Array.from(publicKey);
    key[0] = 0x04;
  }
  try {
    secp256k1.Point.fromHex(key);
  } catch {
    throw new Error(PUBLIC_KEY_PARSE_ERROR);
  }
  return key;
}

/** Signs a 32-byte message hash and returns the DER encoded signature. */
export function ecdsaSign(messageHash: Uint8Array, privateKey: Uint8Array) {
  assertUint8Array("message", messageHash, [32]);
  assertUint8Array("private key", privateKey, [32]);
  if (!secp256k1.utils.isValidPrivateKey(privateKey)) {
    throw new Error(SIGN_ERROR);
  }
  return secp256k1.sign(messageHash, privateKey, { lowS: true }).toBytes("der");
}

/** Verifies a DER encoded signature of a 32-byte message hash. */
export function ecdsaVerify(
  messageHash: Uint8Array,
  signature: Uint8Array,
  publicKey: Uint8Array,
) {
  assertUint8Array("signature", signature);
  const { r, s } = parseDerSignature(signature);
  assertUint8Array("message", messageHash, [32]);
  const key = parsePublicKey(publicKey);
  if (r === 0n || s === 0n) return false;
  const normalized = new secp256k1.Signature(r, s).normalizeS();
  return secp256k1.verify(normalized.toBytes("compact"), messageHash, key, {
    format: "compact",
    lowS: true,
  });
}
