import { createHash } from "crypto";
import { ecdsaSign, ecdsaVerify } from "../ecdsa.js";

// Expected values were produced with the `secp256k1` package (libsecp256k1),
// which the SDK used before switching to @noble/curves.
const privateKey = hexToBytes(
  "928cd471cef3789c445d3c0206fa1ae862c7a40a88f4dbe5f728bb9abfaab5d5",
);
const uncompressedPubKey = hexToBytes(
  "04f83ba8dde063c91e79798afed1152b3525f2e49baa041b2493757db55341fa5d1cb92cc44f52d0d559b0ba0a3b4b81c70c362adbe74e8600b071a92ba35399e7",
);
const signature = hexToBytes(
  "3044022062b0582e8bb2b9111f03f1f612001c71ac94ee1ca62367621e730e7df4ffa88602200e43d330c4d00bb358ebcb018451e29c10f4983a997bcf99e49569dd8c31bfcc",
);
const hash = new Uint8Array(createHash("sha256").update("hello uma").digest());

function hexToBytes(hex: string) {
  return new Uint8Array(Buffer.from(hex, "hex"));
}

describe("ecdsa", () => {
  it("signs deterministically with low-S, like libsecp256k1", () => {
    expect(ecdsaSign(hash, privateKey)).toEqual(signature);
  });

  it("accepts compressed, uncompressed and hybrid public keys", () => {
    const compressed = Uint8Array.from([
      0x03,
      ...uncompressedPubKey.slice(1, 33),
    ]);
    const hybrid = Uint8Array.from([0x07, ...uncompressedPubKey.slice(1)]);
    for (const key of [uncompressedPubKey, compressed, hybrid]) {
      expect(ecdsaVerify(hash, signature, key)).toBe(true);
    }
  });

  it("verifies high-S signatures", () => {
    const highS = hexToBytes(
      "3045022062b0582e8bb2b9111f03f1f612001c71ac94ee1ca62367621e730e7df4ffa886022100f1bc2ccf3b2ff44ca71434fe7bae1d62a9ba44ac15ccd0a1db3cf4af44048175",
    );
    expect(ecdsaVerify(hash, highS, uncompressedPubKey)).toBe(true);
  });

  it("returns false for a wrong message or out-of-range r", () => {
    const otherHash = new Uint8Array(32);
    expect(ecdsaVerify(otherHash, signature, uncompressedPubKey)).toBe(false);
    const rEqualsN = hexToBytes(
      "3045022100fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd036414102200e43d330c4d00bb358ebcb018451e29c10f4983a997bcf99e49569dd8c31bfcc",
    );
    expect(ecdsaVerify(hash, rEqualsN, uncompressedPubKey)).toBe(false);
  });

  it("throws for malformed DER signatures", () => {
    for (const bad of [
      new Uint8Array(0),
      hexToBytes("3000"),
      Uint8Array.from([...signature, 0]),
      signature.slice(0, -1),
    ]) {
      expect(() => ecdsaVerify(hash, bad, uncompressedPubKey)).toThrow(
        "Signature could not be parsed",
      );
    }
  });

  it("throws for invalid public keys", () => {
    const wrongParity = Uint8Array.from([0x06, ...uncompressedPubKey.slice(1)]);
    const notOnCurve = Uint8Array.from(uncompressedPubKey);
    notOnCurve[64] ^= 1;
    for (const key of [wrongParity, notOnCurve]) {
      expect(() => ecdsaVerify(hash, signature, key)).toThrow(
        "Public Key could not be parsed",
      );
    }
  });

  it("throws for invalid private keys", () => {
    const n = hexToBytes(
      "fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141",
    );
    for (const key of [new Uint8Array(32), n]) {
      expect(() => ecdsaSign(hash, key)).toThrow(
        "The nonce generation function failed, or the private key was invalid",
      );
    }
  });
});
