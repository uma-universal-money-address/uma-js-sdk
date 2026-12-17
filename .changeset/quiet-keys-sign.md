---
"@uma-sdk/core": patch
---

Use `@noble/curves` instead of `secp256k1` for signing and verifying. This removes the native addon and the `elliptic` dependency. Signatures and verification results match the previous native build.
