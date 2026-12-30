// Builds the whole public site into dist-site/:
//   dist-site/       the homepage from website/
//   dist-site/app/   the web version of the app, using the same Supabase project as the phone app
//
// Needs EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY (from .env.local or the host's
// environment settings). Without them the app would build in demo mode with sample data, so this script
// stops instead. To build the demo on purpose (for a preview only), run: DEMO=1 npm run build:site
import { execSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';

const out = 'dist-site';
const base = '/app';

// Read .env.local the same way Expo does, so a local build sees the same values.
const env = { ...process.env };
if (existsSync('.env.local')) {
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const live = env.EXPO_PUBLIC_SUPABASE_URL && env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!live && env.DEMO !== '1') {
  console.error('Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.');
  console.error('Add them to .env.local, or to your host\'s environment variables, then build again.');
  console.error('(DEMO=1 builds the sample-data demo instead, for previews only.)');
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
execSync(`npx expo export --platform web --output-dir ${out}${base}`, {
  stdio: 'inherit',
  env: { ...env, WEB_BASE_URL: base, ...(live ? {} : { EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '' }) },
});
// A site with a database must have no sample people in it (metro.config.js leaves them out).
if (live) execSync(`node scripts/check-no-demo.mjs ${out}${base}`, { stdio: 'inherit' });
// The public privacy page, terms and "Delete your account", from the same words as the app's.
execSync('node scripts/legal-pages.mjs', { stdio: 'inherit' });
cpSync('website', out, { recursive: true, filter: (src) => !src.endsWith('README.md') });
// The pages as the security headers in vercel.json need them (see scripts/harden-site.mjs).
execSync(`node scripts/harden-site.mjs ${out}`, { stdio: 'inherit', env });
console.log(`\nBuilt ${out}/ (homepage) and ${out}${base}/ (web app, ${live ? 'real database' : 'DEMO data'}).`);
