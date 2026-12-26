// Last step of the site build: makes the built pages fit the security headers in vercel.json.
//
//   node scripts/harden-site.mjs <folder with the built site>
//
// The headers tell browsers to run scripts from this site's own files only. A script that somebody
// manages to write into a page (the usual way a site is taken over) then simply does not run. For
// that, no page may carry a script in its own text. So this step:
//   1. moves every script written into a page to a file of its own under /_s/ (named after its
//      content, so browsers can keep it for good),
//   2. stops the build if a page has an onclick="…" or a javascript: link (they would silently stop working),
//   3. stops the build if the headers don't allow the database address this build talks to,
//   4. on Netlify writes the same headers in Netlify's own form (_headers); elsewhere leaves Netlify's
//      files out of the site. Removes a file nobody needs (app/metadata.json).
// And one step for speed, done here because this is where the built pages are open anyway:
//   5. names the app's title font in the app's page, so the browser fetches it together with the
//      program instead of after it. The app shows its first screen only once it has that font.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const here = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const site = path.resolve(process.argv[2] ?? 'dist-site');
if (!existsSync(site)) {
  console.error(`harden-site: ${site} does not exist.`);
  process.exit(1);
}
const fail = (text) => {
  console.error(`\nharden-site: ${text}\n`);
  process.exit(1);
};

function pages(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) {
      if (f !== 'node_modules' && f !== '_s') pages(p, out);
    } else if (f.endsWith('.html')) out.push(p);
  }
  return out;
}

// 1. Scripts out of the pages.
let moved = 0;
for (const file of pages(site)) {
  const name = path.relative(site, file);
  let html = readFileSync(file, 'utf8');
  html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (whole, attrs, code) => {
    if (/\bsrc\s*=/.test(attrs)) return whole;
    // Data for the page (JSON), not a program.
    if (/\btype\s*=\s*["']?application\/(?:ld\+)?json/i.test(attrs)) return whole;
    if (!code.trim()) return whole;
    const id = createHash('sha256').update(code).digest('hex').slice(0, 20);
    mkdirSync(path.join(site, '_s'), { recursive: true });
    writeFileSync(path.join(site, '_s', `${id}.js`), code);
    moved++;
    return `<script${attrs} src="/_s/${id}.js"></script>`;
  });
  // 2. What the headers would switch off without a word.
  const tags = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '');
  const handler = /<[a-z][^>]*\son[a-z]+\s*=/i.exec(tags);
  if (handler) fail(`${name} has an on…="…" attribute (${handler[0].slice(0, 60)}…). Attach it from a script file instead.`);
  if (/(?:href|src|action)\s*=\s*["']?\s*javascript:/i.test(tags)) fail(`${name} has a javascript: link. Use a button and a script file instead.`);
  writeFileSync(file, html);
}

// 3. The headers must allow the backend this build uses.
const vercel = JSON.parse(readFileSync(path.join(here, 'vercel.json'), 'utf8'));
const rules = vercel.headers ?? [];
const csp = rules.flatMap((r) => r.headers).find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
if (!csp) fail('vercel.json has no Content-Security-Policy header.');
const backend = process.env.EXPO_PUBLIC_SUPABASE_URL;
if (backend && !/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(backend)) {
  const origin = new URL(backend).origin;
  const connect = /connect-src ([^;]*)/.exec(csp)?.[1] ?? '';
  if (!connect.split(/\s+/).includes(origin) || !connect.split(/\s+/).includes(origin.replace(/^http/, 'ws'))) {
    fail(
      `The security headers in vercel.json do not allow ${origin}, the database this build talks to.\n` +
        `The app would open and then not be able to sign anyone in.\n` +
        `In vercel.json, put ${new URL(backend).host} in place of the supabase.co address, everywhere it stands.`
    );
  }
}

// 4. Netlify reads its rules from two files inside the site (_headers, _redirects). Anywhere else they
// would only be two more files for strangers to read, so they are left out. And one file nobody needs.
if (process.env.NETLIFY) {
  const netlify = rules
    .map((r) => {
      const where = r.source.replace(/\/\(\.\*\)$/, '/*');
      if (/[()]/.test(where)) fail(`vercel.json: the header rule "${r.source}" can't be written for Netlify. Keep to "/folder/(.*)".`);
      return `${where}\n${r.headers.map((h) => `  ${h.key}: ${h.value}`).join('\n')}`;
    })
    .join('\n\n');
  writeFileSync(path.join(site, '_headers'), `# Written by scripts/harden-site.mjs from vercel.json. Change them there.\n${netlify}\n`);
} else {
  rmSync(path.join(site, '_headers'), { force: true });
  rmSync(path.join(site, '_redirects'), { force: true });
}
rmSync(path.join(site, 'app', 'metadata.json'), { force: true });

// 5. The title font, asked for early. The file's name changes with its content, so it is looked up here.
function find(dir, name) {
  if (!existsSync(dir)) return null;
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    const hit = statSync(p).isDirectory() ? find(p, name) : name.test(f) ? p : null;
    if (hit) return hit;
  }
  return null;
}
const appPage = path.join(site, 'app', 'index.html');
const titleFont = find(path.join(site, 'app', 'assets'), /^GildaDisplay_400Regular\.[0-9a-f]+\.ttf$/);
if (existsSync(appPage) && titleFont) {
  const html = readFileSync(appPage, 'utf8');
  if (!html.includes('rel="preload" as="font"')) {
    const href = '/' + path.relative(site, titleFont).split(path.sep).join('/');
    writeFileSync(appPage, html.replace(/<\/head>/i, `<link rel="preload" as="font" type="font/ttf" crossorigin href="${href}"></head>`));
  }
}

console.log(`harden-site: ${moved} script${moved === 1 ? '' : 's'} moved out of the pages, headers checked.`);
