# AetherBase contracts

The on-chain programs behind [AetherBase](https://aetherbase.xyz), a post-quantum wallet for Solana and Starknet. On both chains an account needs **two signatures on every transaction**: a classic signature (Ed25519 on Solana, ECDSA-STARK on Starknet) and a post-quantum **Falcon-512** signature. Both are checked on-chain.

> **Experimental and unaudited.** No security review has taken place. Keep amounts small.

## Solana vault program

| | |
| --- | --- |
| Program id | [`FUJPkFbRd9q3S95c6YW5aPNbad7N3a3QaMGF619Bs3tK`](https://solscan.io/account/FUJPkFbRd9q3S95c6YW5aPNbad7N3a3QaMGF619Bs3tK) |
| Program data account | `9VARpr9Kh6mrJP6ZAB3A4L2eaci4GcnxUdapuN2PTYjs` |
| Upgrade authority | `FELEZByJchYDpUbvedvoiVXYVtfgKtFS3u1FShpyxjAT` |
| Network | Solana mainnet |
| Source | [`solana/vault`](solana/vault) |
| Verified build | *(pending — filled in once the verified build is submitted)* |

### How the two-signature vault works

- Each user vault is a program-derived account of the vault program, seeded with `"vault"` and the user's Ed25519 public key. The vault stores the Ed25519 key and a prepared Falcon-512 public key.
- A spend instruction carries both signatures: `tag | nonce | expiry | ed25519 signature (64 bytes) | falcon signature (666 bytes) | action`.
- The program checks the nonce and the expiry, verifies the Ed25519 signature over the spend message, then verifies the Falcon-512 signature over the same message. If either check fails, nothing moves.
- Current wallets sign `"aetherbase-vault-v2" || sha256(program_id || cluster || vault || tag || nonce || expiry || action)`. The program id and cluster are in the message, so a signature cannot be reused on another deployment or cluster. Spends signed in the older v1 format still verify.
- Anyone can submit the transaction, and the fee payer is never an authority.
- Falcon-512 verification uses [Blueshift's `solana-falcon512`](https://github.com/blueshift-gg/solana-falcon512) (standard SHAKE-256, prepared public key). Ed25519 verification uses `brine-ed25519`.

### Where the Falcon-512 check is

In [`solana/vault/src/lib.rs`](solana/vault/src/lib.rs):

- `spend()` (lines 443 to 550) verifies the Ed25519 signature, then calls `verify_pq_key` on line 519 (v2) or line 525 (v1).
- `verify_pq()` (lines 1201 to 1219) runs `signature.verify_with_prepared(msg, key)` on line 1209 and returns custom error 1 (`E_FALCON`) on line 1212 when the Falcon signature is not valid.

### On-chain proof

Both transactions use a throwaway test vault on mainnet.

| Case | Transaction | Result |
| --- | --- | --- |
| Valid Ed25519 + Falcon-512 signatures | *(pending)* | Success. The vault sent SOL. |
| Valid Ed25519, altered Falcon-512 signature | *(pending)* | Failed on-chain with `custom program error: 0x1` (Falcon check failed). Balances unchanged. |

### Check the build yourself

The deployed program is built from this repository with [Solana verified builds](https://solana.com/docs/programs/verified-builds).

```sh
cargo install solana-verify --locked    # needs Docker
solana-verify verify-from-repo \
  --url https://api.mainnet-beta.solana.com \
  --program-id FUJPkFbRd9q3S95c6YW5aPNbad7N3a3QaMGF619Bs3tK \
  --mount-path solana \
  --library-name aether_vault \
  --commit-hash <TAGGED_COMMIT> \
  https://github.com/Aether-Base/contracts
# answer "no" to the upload prompt if you only want to compare hashes
```

Or compare hashes directly:

```sh
cd solana
solana-verify build --library-name aether_vault
solana-verify get-executable-hash target/deploy/aether_vault.so
solana-verify get-program-hash --url https://api.mainnet-beta.solana.com FUJPkFbRd9q3S95c6YW5aPNbad7N3a3QaMGF619Bs3tK
```

### Build and test the Solana program

```sh
cd solana
cargo-build-sbf --manifest-path vault/Cargo.toml
cargo-build-sbf --manifest-path cpi-probe/Cargo.toml
npm install        # at the repo root, for the test signer
cargo test -p aether-vault
```

Built with Agave 4.5.0 (`cargo-build-sbf` 4.5.0, platform-tools v1.57).

## Starknet account contracts

On Starknet, an existing account (OpenZeppelin, Ready/Argent X, Braavos) can be upgraded in place: same address, same funds. After the upgrade, a transaction is valid only if both the ECDSA-STARK and the Falcon-512 signature check out on-chain.

### What's here

| Folder | Contents |
| --- | --- |
| [`contracts/`](contracts/) | `pq_hybrid`: the hybrid account classes, the migration path for existing accounts, and the verifier-switch guard. Unit tests live in `src/tests_*.cairo`. |
| [`rollback/`](rollback/) | `pq_vault_contracts`: the release package. It builds every class deployed on mainnet (including the `ClassicalRollback` class) with mainnet's audited libfunc list, plus snforge integration and fuzz tests. `rollback/src/mocks.cairo` holds test-only stand-in accounts used by those tests. They are never declared on a network. |
| [`vendor/cairo-pq-verifiers/`](vendor/cairo-pq-verifiers/) | Falcon-512 and ECDSA-STARK verifiers from OpenZeppelin (MIT), unchanged. |
| [`vendor/provably-fast/falcon-512/`](vendor/provably-fast/falcon-512/) | Gas-optimised Falcon-512 verifier patches from the Provably Fast challenge (MIT), with SHA-256 digests. |
| [`deployments/`](deployments/) | Class hashes, declare transactions and the guard address on mainnet; the earlier Sepolia release. |
| [`scripts/verify-class-hashes.mjs`](scripts/verify-class-hashes.mjs) | Recomputes the class hashes of a local build and compares them with `deployments/mainnet.json`. |

### Classes

| Class | Role |
| --- | --- |
| `HybridMigratableAccount` | What an existing account upgrades to. Requires ECDSA-STARK **and** Falcon-512. |
| `HybridShakeAccount` | Falcon-512 verifier (SHAKE-256), OpenZeppelin baseline. The default verifier. |
| `HybridPoseidonAccount` | Falcon-512 verifier, Poseidon hash variant. |
| `HybridShakeVerifierPfSmall` | Cheaper SHAKE-256 verifier (Provably Fast "small" patch). Declared, not used by default until reviewed. |
| `VerifierSwitchGuard` | Stateless guard used when an account switches verifier. No owner, no storage. |
| `ClassicalRollback` | Returns an upgraded account to a plain ECDSA account on the same key. |

### Starknet mainnet deployment

All classes were declared on Starknet mainnet on 7 Dec 2026. Full details, including transactions, are in [`deployments/mainnet.json`](deployments/mainnet.json).

| Class | Class hash |
| --- | --- |
| HybridMigratableAccount | `0x5045c724cbb4f395231cbdfe41bfd5ca2799a97ac5cd8331356613581fb40d8` |
| HybridShakeAccount | `0x57ee28a53d97b8a6d209cbbce454767546abad45332f32e394028b59c987a4c` |
| HybridPoseidonAccount | `0x3297fd14cdff829c74f581d9ce4d5f578fe273435d26589ef9a1483a7d5baa0` |
| HybridShakeVerifierPfSmall | `0x4321d51ad923202d31007b907a1bd39dcba06bb7e0cf090aadb33c1fbdd451b` |
| VerifierSwitchGuard | `0x5c9ec30a24e573e08cad04ad71204f8fd638767b8a6c80a3ba085f3bf3c38d5` |
| ClassicalRollback | `0x5a4139df6b927db5a46cc915525b6e1f6b7e9d757ef91014139409d69257f7a` |

Guard instance: `0x4b7dc4f864e1ed4f4d5aff8982e9dc306f501bbdeb9c7dc565ca23539116f81`. It was deployed with `unique = false`, so its address depends only on the class hash and salt, and anyone can recompute it.

### Build and verify Starknet class hashes

You need [Scarb](https://docs.swmansion.com/scarb/) **2.22.0**. Mainnet only accepts Sierra 1.10.0, and another Scarb version produces different class hashes.

```sh
cd rollback
scarb build          # writes target/dev/*.contract_class.json
cd ..
npm install
npm run verify       # every class hash must print MATCH
```

### Starknet tests

```sh
cd contracts && scarb test      # 224 unit tests (cairo-test)
cd rollback && snforge test     # integration and fuzz tests; needs Starknet Foundry 0.65+
```

`snforge` needs a `universal-sierra-compiler` recent enough to compile Sierra 1.10.0.

`rollback/tests/fixtures.cairo` holds pre-generated test data (keys and signatures). The script that regenerates it depends on the AetherBase wallet code, which is not public yet. It will be added once that code is.

### How the Starknet upgrade works

1. The account's current signer calls `upgrade` (Argent) or `upgrade` then `migrate` (OpenZeppelin, Braavos) in one transaction. This installs `HybridMigratableAccount` and registers the new ECDSA key and Falcon-512 public key.
2. `migrate` takes a proof that the caller holds the new keys. The old signer authorises the change through the account's own validation, so the wallet that controls the account never has to reveal its recovery phrase.
3. From then on, `__validate__` accepts a transaction only if both the ECDSA-STARK and the Falcon-512 signature are valid. The old key alone is rejected.

## Security

- No audit has taken place. Report issues privately to the maintainers rather than in a public issue.
- A flaw in a Falcon verifier can only make it accept forged Falcon signatures (the classic signature check still holds) or reject valid ones. On Starknet, `VerifierSwitchGuard` lets an account move to another pinned verifier.
- Some Starknet source comments still say "testnet only". They predate the mainnet release and are kept unchanged, because editing the source would change the deployed class hashes.

## Credits and license

MIT; see [LICENSE](LICENSE). The Solana vault program is MIT, same as this repository. Built on:

- [starknet-pq-account](https://github.com/0xjuno/starknet-pq-account) (MIT), the hybrid account design and `pq_hybrid` sources ([LICENSE.upstream](LICENSE.upstream), [NOTICE.upstream.md](NOTICE.upstream.md)).
- [OpenZeppelin cairo-pq-verifiers](https://github.com/OpenZeppelin/cairo-pq-verifiers) (MIT).
- [Provably Fast Falcon-512](https://postquantum.provably.fast/) patches (MIT); contributors are listed in `vendor/provably-fast/falcon-512/PROVENANCE.md`.
- [Blueshift solana-falcon512](https://github.com/blueshift-gg/solana-falcon512), the Solana Falcon-512 verifier.
