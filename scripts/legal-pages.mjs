// Writes the public pages the app stores and the law ask for, in English, Sinhala and Tamil:
//   website/privacy.html          the privacy policy
//   website/terms.html            the terms of use
//   website/delete-account.html   how to delete an account without the app
//
//   node scripts/legal-pages.mjs
//
// The words come from src/lib/legal.ts and src/i18n/strings.json, the same ones the app shows, so the two can't
// say different things. The site build runs this too. Don't edit the three pages by hand.
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const js = ts.transpileModule(read('src/lib/legal.ts'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const legal = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const strings = JSON.parse(read('src/i18n/strings.json'));

const LANGS = ['en', 'si', 'ta'];
const missing = new Set();
const say = (text, lang) => {
  if (lang === 'en') return text;
  const t = strings[text]?.[lang];
  if (!t) missing.add(text);
  return t ?? text;
};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const day = (lang) => {
  const [y, m, d] = legal.LEGAL_DATE.split('-').map(Number);
  // The app keeps the short names of the months; a page has room for the whole word.
  const month = lang === 'en' ? MONTHS[m - 1] : new Intl.DateTimeFormat(lang, { month: 'long' }).format(new Date(y, m - 1, d));
  return `${d} ${month} ${y}`;
};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Zero-width joiners (Sinhala) are written out, so an editor can't drop them without anybody seeing it.
const html = (s) => esc(s).replace(/\u200d/g, '&zwj;').replace(/[\w.]+@lotuslink\.lk/g, (a) => `<a href="mailto:${a}">${a}</a>`);

const front = read('website/questions.html');
const header = /<header class="bar">[\s\S]*?<\/header>/.exec(front)[0];
const slug = (t) => t.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');

function page({ file, title, about, lang }) {
  const tongue = (l) => `  <div class="legal" data-tongue="${l}" lang="${l}"${l === 'en' ? '' : ' hidden'}>
    <h1>${html(say(title, l))}</h1>
${lang(l)}
    <p class="fine">${html([legal.OWNER, say('Last changed on {0}', l).replace('{0}', day(l))].filter(Boolean).join('. '))}</p>
  </div>`;
  const text = `<!DOCTYPE html>
<html lang="en" data-app="/app">
<!-- Written by scripts/legal-pages.mjs from src/lib/legal.ts. Change the words there. -->
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)} · Lotus Link</title>
<meta name="description" content="${esc(about)}">
<meta name="theme-color" content="#F3EBE1">
<link rel="icon" href="assets/icon.svg" type="image/svg+xml">
<link rel="icon" href="assets/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="assets/apple-touch-icon.png">
<link rel="preload" href="assets/fonts/gilda-display.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="styles.css">
</head>
<body class="plain">
<a class="skip" href="#main" data-t="skip">Skip to content</a>

${header}

<main id="main">
${LANGS.map(tongue).join('\n')}
  <footer class="foot">
    <a class="sos" href="tel:1990" data-t="foot.sos">Medical emergency? Call 1990</a>
    <nav aria-label="Footer">
      <a href="./" data-t="foot.home">Home</a>
      <a href="privacy.html" data-t="foot.privacy">Privacy</a>
      <a href="terms.html" data-t="foot.terms">Terms</a>
      <a href="delete-account.html" data-t="foot.leave">Delete your account</a>
    </nav>
  </footer>
</main>
<script src="i18n.js"></script>
<script src="main.js"></script>
</body>
</html>
`;
  const to = path.join(root, 'website', file);
  if (!fs.existsSync(to) || fs.readFileSync(to, 'utf8') !== text) fs.writeFileSync(to, text);
}

const points = (list, l) => `    <section>
      <div>
${list.map((p) => `        <article${l === 'en' ? ` id="${slug(p.title)}"` : ''}>\n          <h2>${html(say(p.title, l))}</h2>\n          <p>${html(say(p.body, l))}</p>\n        </article>`).join('\n')}
      </div>
    </section>`;
const intro = (text, l) => `    <p class="intro">${html(say(text, l))}</p>`;

page({ file: 'privacy.html', title: legal.PAGE_TITLES.privacy, about: 'What Lotus Link collects, why, who sees it, how long it is kept, and how to see, correct or delete it.', lang: (l) => [intro(legal.PRIVACY_INTRO, l), points(legal.PRIVACY, l)].join('\n') });
page({ file: 'terms.html', title: legal.PAGE_TITLES.terms, about: 'The rules for using Lotus Link, in plain words.', lang: (l) => [intro(legal.TERMS_INTRO, l), points(legal.TERMS, l)].join('\n') });
page({
  file: 'delete-account.html',
  title: legal.PAGE_TITLES.leave,
  about: 'How to delete your Lotus Link account and everything linked to it, on the website or by email.',
  lang: (l) =>
    [
      intro(legal.LEAVE_INTRO, l),
      `    <ol class="steps">\n${legal.LEAVE_STEPS.map((s) => `      <li>${html(say(s, l))}</li>`).join('\n')}\n    </ol>`,
      `    <p class="ways"><a class="btn" href="/app/account" data-app-path="/account" data-t="nav.open">Open Lotus Link</a></p>`,
      points(legal.LEAVE, l),
    ].join('\n'),
});

if (missing.size) {
  console.error(`legal-pages: ${missing.size} texts have no Sinhala or Tamil yet, so they stand in English:\n${[...missing].map((m) => `  ${m.slice(0, 90)}`).join('\n')}`);
  process.exitCode = process.argv.includes('--draft') ? 0 : 1;
} else console.log('legal-pages: privacy.html, terms.html and delete-account.html are up to date.');
