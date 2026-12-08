# AetherBase contracts

The Starknet account contracts behind [AetherBase](https://aetherbase.xyz): an account that requires **two signatures on every transaction**, a classic ECDSA-STARK signature and a post-quantum **Falcon-512** signature.

An existing account (OpenZeppelin, Ready/Argent X, Braavos) can be upgraded in place: same address, same funds. After the upgrade, a transaction is valid only if both signatures check out on-chain.

> **Experimental and unaudited.** No security review has taken place. Keep amounts small.

## What's here

| Folder | Contents |
| --- | --- |
| [`contracts/`](contracts/) | `pq_hybrid`: the hybrid account classes, the migration path for existing accounts, and the verifier-switch guard. Unit tests live in `src/tests_*.cairo`. |
| [`rollback/`](rollback/) | `pq_vault_contracts`: the release package. It builds every class deployed on mainnet (including the `ClassicalRollback` class) with mainnet's audited libfunc list, plus snforge integration and fuzz tests. |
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

## Mainnet deployment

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

## Build and verify

You need [Scarb](https://docs.swmansion.com/scarb/) **2.22.0**. Mainnet only accepts Sierra 1.10.0, and another Scarb version produces different class hashes.

```sh
cd rollback
scarb build          # writes target/dev/*.contract_class.json
cd ..
npm install
npm run verify       # every class hash must print MATCH
```

## Tests

```sh
cd contracts && scarb test      # 109 unit tests (cairo-test)
cd rollback && snforge test     # integration and fuzz tests; needs Starknet Foundry 0.65+
```

`snforge` needs a `universal-sierra-compiler` recent enough to compile Sierra 1.10.0.

`rollback/tests/fixtures.cairo` holds pre-generated test data (keys and signatures). The script that regenerates it depends on the AetherBase wallet code, which is not public yet. It will be added once that code is.

## How the upgrade works

1. The account's current signer calls `upgrade` (Argent) or `upgrade` then `migrate` (OpenZeppelin, Braavos) in one transaction. This installs `HybridMigratableAccount` and registers the new ECDSA key and Falcon-512 public key.
2. `migrate` takes a proof that the caller holds the new keys. The old signer authorises the change through the account's own validation, so the wallet that controls the account never has to reveal its recovery phrase.
3. From then on, `__validate__` accepts a transaction only if both the ECDSA-STARK and the Falcon-512 signature are valid. The old key alone is rejected.

## Security

- No audit has taken place. Report issues privately to the maintainers rather than in a public issue.
- A flaw in a Falcon verifier can only make it accept forged Falcon signatures (the ECDSA check still holds) or reject valid ones. `VerifierSwitchGuard` lets an account move to another pinned verifier.
- Some source comments still say "testnet only". They predate the mainnet release and are kept unchanged, because editing the source would change the deployed class hashes.

## Credits and license

MIT; see [LICENSE](LICENSE). Built on:

- [starknet-pq-account](https://github.com/0xjuno/starknet-pq-account) (MIT), the hybrid account design and `pq_hybrid` sources ([LICENSE.upstream](LICENSE.upstream), [NOTICE.upstream.md](NOTICE.upstream.md)).
- [OpenZeppelin cairo-pq-verifiers](https://github.com/OpenZeppelin/cairo-pq-verifiers) (MIT).
- [Provably Fast Falcon-512](https://postquantum.provably.fast/) patches (MIT); contributors are listed in `vendor/provably-fast/falcon-512/PROVENANCE.md`.
