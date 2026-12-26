// Builds the app with sample data and taps through doctor visits the way a screen reader hears them.
//   npm install --no-save jsdom                          once; it is not a part of the app
//   node scripts/check-click-through.mjs                 build, then everything (two to three minutes)
//   node scripts/check-click-through.mjs --built         skip the build
//   node scripts/check-click-through.mjs --built book    only these parts (see click-through/flows.mjs, and "languages")
// jsdom has no layout: this finds broken steps and errors, not things that look wrong.
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const names = args.filter((a) => !a.startsWith('--'));
if (!existsSync(path.join(root, 'node_modules/jsdom'))) {
  console.error('Run this once first: npm install --no-save jsdom');
  process.exit(1);
}
if (!args.includes('--built')) {
  // Empty settings build the sample-data app, also where .env.local points to the real database.
  execSync('npx expo export --platform web --output-dir dist/click-through', {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, CI: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '' },
  });
}
const { flows } = await import('./click-through/flows.mjs');
const { languages } = await import('./click-through/languages.mjs');
const { open } = await import('./click-through/app.mjs');

const parts = { ...flows, languages };
const unknown = names.filter((n) => !parts[n]);
if (unknown.length) {
  console.error(`No such part: ${unknown.join(', ')}. There are: ${Object.keys(parts).join(', ')}`);
  process.exit(1);
}
let failed = 0;
await Promise.all(
  Object.entries(parts)
    .filter(([name]) => !names.length || names.includes(name))
    .map(async ([name, run]) => {
      try {
        if (name === 'languages') await run();
        else {
          const app = await open();
          await run(app);
          if (app.errors.length) throw new Error(`Errors in the console:\n${app.errors.slice(0, 3).join('\n')}`);
        }
        console.log(`ok    ${name}`);
      } catch (e) {
        failed++;
        console.log(`FAIL  ${name}\n${e.message.slice(0, 2200)}\n`);
      }
    })
);
console.log(failed ? `${failed} failed.` : 'Click-through: all fine.');
process.exit(failed ? 1 : 0);
