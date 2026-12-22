// Checks the phone number and contact filter against the shared examples.
// Run: node --experimental-strip-types scripts/check-contact-filter.mjs
//
// The database copy of the rules is checked with the same file. With psql connected
// to a database that has migration 5:
//   psql -v cases="$(cat scripts/contact-cases.json)" -f scripts/check-contact-filter.sql
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { hasContactDetails } from '../src/lib/contact.ts';

const cases = JSON.parse(fs.readFileSync(new URL('./contact-cases.json', import.meta.url), 'utf8'));
const wrong = [
  ...cases.blocked.filter((t) => !hasContactDetails(t)).map((t) => `let through: ${t}`),
  ...cases.allowed.filter((t) => hasContactDetails(t)).map((t) => `blocked by mistake: ${t}`),
];
assert.deepEqual(wrong, []);
console.log(`Contact filter: ${cases.blocked.length} blocked and ${cases.allowed.length} allowed examples pass.`);
