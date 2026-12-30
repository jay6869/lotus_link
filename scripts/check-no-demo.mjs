// src/lib/no-demo.ts takes the place of the sample data in every build with a database (metro.config.js).
// This checks that it has everything the app takes from the sample files, and, with a folder, that a built
// site or app really has no sample people in it.
//
//   node scripts/check-no-demo.mjs [folder with a build, for example dist-site/app]
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SAMPLES = ['demo', 'demo-doctors', 'demo-pharmacy'];
const files = (dir, out = []) => {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) files(p, out);
    else out.push(p);
  }
  return out;
};

const wanted = new Set();
for (const f of files(path.join(root, 'src')).filter((x) => /\.tsx?$/.test(x) && !SAMPLES.includes(path.basename(x, '.ts')))) {
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/import\s+\{([^}]+)\}\s+from\s+'(?:@\/lib|\.|\.\.\/lib)\/(demo(?:-doctors|-pharmacy)?)'/g)) {
    for (const name of m[1].split(',').map((x) => x.trim()).filter((x) => x && !x.startsWith('type '))) wanted.add(name.split(' as ')[0]);
  }
}
const has = new Set([...fs.readFileSync(path.join(root, 'src/lib/no-demo.ts'), 'utf8').matchAll(/export const (\w+)/g)].map((m) => m[1]));
const missing = [...wanted].filter((x) => !has.has(x));
if (missing.length) {
  console.error(`check-no-demo: src/lib/no-demo.ts lacks ${missing.join(', ')}.`);
  process.exit(1);
}

const build = process.argv[2];
if (build) {
  // Words that stand only in the sample files.
  const words = [...new Set(SAMPLES.flatMap((s) => [...fs.readFileSync(path.join(root, `src/lib/${s}.ts`), 'utf8').matchAll(/'((?:p-[a-z]+)|(?:DEMO-\d+)|(?:Sample [A-Z][\w ]+))'/g)].map((m) => m[1])))];
  const code = files(path.resolve(build)).filter((f) => /\.(js|hbc|html|bundle)$/.test(f));
  const text = code.map((f) => fs.readFileSync(f, 'latin1')).join('\n');
  const found = words.filter((w) => text.includes(w));
  if (!words.length || !code.length) {
    console.error(`check-no-demo: nothing to compare (${words.length} words, ${code.length} files).`);
    process.exit(1);
  }
  if (found.length) {
    console.error(`check-no-demo: this build has sample data in it: ${found.slice(0, 8).join(', ')}.`);
    process.exit(1);
  }
  console.log(`check-no-demo: no sample data in ${code.length} files (looked for ${words.length} names).`);
}
