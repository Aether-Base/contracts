// Recomputes the class hash of every contract built in rollback/target/dev and compares it with
// deployments/mainnet.json. Build first (Scarb 2.22.0): cd rollback && scarb build
// Run from the repository root: npm install && npm run verify
import { hash } from 'starknet';
import { readFileSync } from 'node:fs';
const D = process.argv[2] ?? '.';
const m = JSON.parse(readFileSync(`${D}/deployments/mainnet.json`, 'utf8'));
let ok = true;
for (const [name, v] of Object.entries(m.classes)) {
  const c = JSON.parse(readFileSync(`${D}/rollback/target/dev/pq_vault_contracts_${name}.contract_class.json`, 'utf8'));
  const h = hash.computeContractClassHash(c);
  const same = BigInt(h) === BigInt(v.classHash); ok &&= same;
  console.log(same ? 'MATCH' : 'DIFF ', name, h);
}
console.log(ok ? 'ALL MATCH MAINNET' : 'MISMATCH');
