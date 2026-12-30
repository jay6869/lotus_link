// Finds the English text shown in the app and checks it against the Sinhala and
// Tamil translations in src/i18n/strings.json.
//
//   node scripts/i18n.mjs            list text that has no translation yet
//   node scripts/i18n.mjs --csv      write i18n-review.csv for a native speaker to check
//   node scripts/i18n.mjs --unused   list translations whose English text is gone
//
// Text with changing parts is stored with numbered holes: "{0} confirmed the visit".
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const STRINGS = path.join(root, 'src/i18n/strings.json');

// Words that look like text but are code (icons, routes, table names...).
const CODE = /^(?:[a-z0-9]+(?:[-_.][a-z0-9]+)+|[a-z]+[A-Z]\w*|#[0-9a-fA-F]{3,8}|https?:\/\/\S+|\/\S*|[\w-]+\.(?:png|jpg|json|ts|tsx)|[a-z_]+(?:,\s*[a-z_*()!.:]+)+)$/;
const SKIP_CALLS = new Set(['from', 'select', 'eq', 'neq', 'in', 'is', 'order', 'rpc', 'channel', 'on', 'push', 'replace', 'navigate', 'getItem', 'setItem', 'removeItem', 'require', 'toLocaleDateString', 'toLocaleTimeString', 'toLocaleString', 'useLocalSearchParams', 'Intl', 'addEventListener', 'test', 'match', 'split', 'join', 'startsWith', 'endsWith', 'includes', 'padStart', 'storage', 'upload', 'getPublicUrl', 'createSignedUrl', 'remove', 'contains', 'overlaps', 'gte', 'lte', 'lt', 'gt', 'like', 'ilike', 'maybeSingle', 'limit', 'range', 'filter', 'or', 'not', 'update', 'insert', 'upsert', 'delete', 'openURL', 'createURL', 'Error']);
const SKIP_ATTRS = new Set(['name', 'icon', 'kind', 'v', 'tone', 'size', 'testID', 'nativeID', 'href', 'keyboardType', 'autoComplete', 'textContentType', 'autoCapitalize', 'returnKeyType', 'inputMode', 'role', 'accessibilityRole', 'type', 'color', 'pointerEvents', 'resizeMode', 'contentFit', 'mode', 'style', 'enterKeyHint', 'key', 'value']);
const SKIP_PROPS = new Set(['icon', 'kind', 'tone', 'value', 'href', 'route', 'path', 'link', 'table', 'column', 'id', 'key', 'type', 'status', 'urgency', 'provider_type', 'mode', 'fontFamily', 'color', 'backgroundColor', 'borderColor', 'name']);

// Found by the search but never shown as text.
const NOT_TEXT = /-outline$|=eq\.|^INSERT$|^https?:|PushToken|avatar-|^Lotus Link$|^Rs\.$|^AM$|^PM$|^(approved carer|unread alert|unread message|finished job|finished visit|(?:person|people) waiting|numbers? left)$|^\((?:prefers-|hover: |any-pointer)|^(?:chat|note|request|doctor\.notes|medicine|pharmacy)\.\{0\}|^\/(?:medicine|counter)\/\{0\}|^Run \d+_|^\{0\} opening$|^SLMC \{0\}$|^lotus\.|^linear-gradient|^bottom left$|deg$|^NFKC$|^Lotus Link \{0\}\{1\}$|^Lotus Link uses|^<svg |^width:\d|^M-?\d[\d\s.,A-Za-z-]*$|rgba\(|\dpx|\{0\}px|^\{0\}ms$|^cubic-bezier\(|^(?:rotate|scale)\(|^(?:width|color), /;
const letters = (s) => (s.match(/\p{L}/gu) ?? []).length;
function looksLikeText(s) {
  const t = s.trim();
  if (letters(t) < 2) return false;
  if (CODE.test(t)) return false;
  if (/^[a-z]+$/.test(t)) return false; // single lowercase word: almost always a key
  return /\s/.test(t) || /^[A-Z]/.test(t) || /[.?!]$/.test(t);
}

// The way React joins JSX text: lines trimmed, blank lines dropped, joined by spaces.
function jsxText(raw) {
  const lines = raw.split(/\r\n|\n|\r/);
  let out = '';
  lines.forEach((line, i) => {
    let l = line.replace(/\t/g, ' ');
    if (i !== 0) l = l.replace(/^[ ]+/, '');
    if (i !== lines.length - 1) l = l.replace(/[ ]+$/, '');
    if (l) out += (out && i !== 0 ? ' ' : '') + l;
  });
  return out;
}

function files(dir, out = []) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) files(p, out);
    else if (/\.(tsx?|ts)$/.test(f.name)) out.push(p);
  }
  return out;
}

export function extract() {
  const keys = new Map(); // key -> first place it was seen
  const add = (k, where) => {
    k = k.replace(/\s+$/, '');
    if (!k || letters(k.replace(/\{\d+\}/g, '')) < 2 || NOT_TEXT.test(k)) return;
    if (!keys.has(k)) keys.set(k, where);
  };

  // The reviewer screens (src/app/admin) are for the Lotus Link team and stay in English.
  const list = files(path.join(root, 'src')).filter((f) => !/src\/(i18n\/|app\/admin\/|lib\/(?:no-demo|demo(?:-doctors|-pharmacy)?)\.ts$|lib\/i18n\.ts$|theme\.ts$|components\/language\.tsx$)/.test(f));
  for (const file of list) {
    const src = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const rel = path.relative(root, file);

    const skip = (node) => {
      const p = node.parent;
      if (!p) return false;
      if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p) || ts.isExternalModuleReference(p)) return true;
      if (ts.isPropertyAssignment(p) && p.name === node) return true;
      // District names are data in care.ts, but they are shown as text.
      if (ts.isPropertyAssignment(p) && p.name.getText(src) === 'name' && file.endsWith('lib/care.ts')) return false;
      if (ts.isPropertyAssignment(p) && SKIP_PROPS.has(p.name.getText(src))) return true;
      if (ts.isJsxAttribute(p) && SKIP_ATTRS.has(p.name.getText(src))) return true;
      if (ts.isJsxExpression(p) && p.parent && ts.isJsxAttribute(p.parent) && SKIP_ATTRS.has(p.parent.name.getText(src))) return true;
      if (ts.isCallExpression(p) || ts.isNewExpression(p)) {
        const callee = p.expression;
        const name = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : '';
        if (SKIP_CALLS.has(name)) return true;
      }
      if (ts.isElementAccessExpression(p) || ts.isCaseClause(p)) return true;
      if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken].includes(p.operatorToken.kind)) return true;
      return false;
    };

    const visit = (node) => {
      const where = `${rel}:${src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1}`;
      if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && !skip(node)) {
        if (looksLikeText(node.text)) add(node.text, where);
      } else if (ts.isTemplateExpression(node) && !skip(node)) {
        let k = node.head.text;
        node.templateSpans.forEach((sp, i) => {
          k += `{${i}}` + sp.literal.text;
        });
        // Text with a hole is almost always shown: "{0} days", "{0} h a day".
        const fixed = k.replace(/\{\d+\}/g, ' ').trim();
        if (looksLikeText(fixed) || (/^[\p{L} ,.·/()+-]+$/u.test(fixed) && letters(fixed) >= 2 && !CODE.test(fixed))) add(k, where);
      } else if (ts.isJsxElement(node)) {
        // Mixed text and values inside one element: <T>{n} visits this month</T>
        const kids = node.children;
        const hasText = kids.some((c) => ts.isJsxText(c) && jsxText(c.text));
        const hasExpr = kids.some((c) => ts.isJsxExpression(c) && c.expression);
        const hasEl = kids.some((c) => ts.isJsxElement(c) || ts.isJsxSelfClosingElement(c) || ts.isJsxFragment(c));
        if (hasText && hasExpr && !hasEl) {
          let k = '';
          let i = 0;
          for (const c of kids) {
            if (ts.isJsxText(c)) k += jsxText(c.text);
            else if (ts.isJsxExpression(c) && c.expression) {
              if (ts.isStringLiteral(c.expression)) k += c.expression.text;
              else k += `{${i++}}`;
            }
          }
          if (looksLikeText(k.replace(/\{\d+\}/g, ' '))) add(k.trim() === k ? k : k, where);
        } else if (hasText) {
          for (const c of kids) if (ts.isJsxText(c) && jsxText(c.text) && looksLikeText(jsxText(c.text))) add(jsxText(c.text), where);
        }
      }
      // plural(n, 'visit') shows "1 visit" / "3 visits".
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'plural') {
        const [, word, many] = node.arguments;
        if (word && ts.isStringLiteral(word)) {
          add(`{0} ${word.text}`, where);
          add(`{0} ${many && ts.isStringLiteral(many) ? many.text : word.text + 's'}`, where);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(src);
  }

  // Text written by the database: alert titles and bodies, and error messages.
  for (const f of fs.readdirSync(path.join(root, 'supabase/migrations'))) {
    const sql = fs.readFileSync(path.join(root, 'supabase/migrations', f), 'utf8');
    const where = `supabase/migrations/${f}`;
    for (const m of sql.matchAll(/raise exception '((?:[^']|'')+)'/g)) add(m[1].replace(/''/g, "'").replace(/%/g, () => '{0}'), where);
    // raise exception '%', case when … then 'One sentence.' else 'Another.' end
    for (const m of sql.matchAll(/raise exception '%', case([\s\S]*?)\bend;/g)) for (const t of m[1].matchAll(/\b(?:then|else)\s+'((?:[^']|'')+)'/g)) add(t[1].replace(/''/g, "'"), where);
    // notify(who, 'kind', 'Title', 'Body', …), and doctor_notify(visit, 'Title', 'Body'), which finds out who by itself.
    // tell_family(request, 'Title', 'Body') and tell_pharmacy(pharmacy, request, 'Title', 'Body') do the same for medicines.
    const alerts = [
      ...sql.matchAll(/\bnotify(?:_once)?\(\s*[\w.]+(?:\([\w.]*\))?,\s*'[a-z_]+',([\s\S]*?)\);/g),
      ...sql.matchAll(/doctor_notify\(\s*[\w.]+,(\s*'[\s\S]*?)\);/g),
      ...sql.matchAll(/tell_family\(\s*[\w.]+,(\s*'[\s\S]*?)\);/g),
      ...sql.matchAll(/tell_pharmacy\(\s*[\w.]+,\s*[\w.]+,(\s*'[\s\S]*?)\);/g),
    ];
    for (const m of alerts) {
      // Split the remaining arguments at top-level commas, then turn 'a' || x || 'b' into "a{0}b".
      const args = [];
      let depth = 0, cur = '', q = false;
      for (const ch of m[1]) {
        if (ch === "'") q = !q;
        if (!q && ch === '(') depth++;
        if (!q && ch === ')') depth--;
        if (!q && depth === 0 && ch === ',') {
          args.push(cur);
          cur = '';
        } else cur += ch;
      }
      args.push(cur);
      for (const a of args.slice(0, 2)) {
        // case when … then 'One' else 'Other' end
        const either = /^\s*case\b[\s\S]*\bend\s*$/.test(a) ? [...a.matchAll(/\b(?:then|else)\s+'((?:[^']|'')+)'/g)] : [];
        if (either.length) {
          for (const e of either) add(e[1].replace(/''/g, "'"), where);
          continue;
        }
        const parts = a.split('||').map((x) => x.trim());
        if (parts.length === 1 && !/^'/.test(parts[0])) continue;
        let i = 0;
        const k = parts.map((p) => (/^'.*'$/s.test(p) ? p.slice(1, -1).replace(/''/g, "'") : `{${i++}}`)).join('');
        if (looksLikeText(k.replace(/\{\d+\}/g, ' '))) add(k, where);
      }
    }
    for (const m of sql.matchAll(/pause_provider\([\w.]+, '((?:[^']|'')+)'\)/g)) add(m[1].replace(/''/g, "'"), where);
    // The list of certificates: ('code', 'name', 'who gives it', '{who it counts for}', …, 'badge', sort).
    for (const m of sql.matchAll(/\('[a-z0-9_]+', '([^']+)', '([^']+)', '\{[a-z_,]+\}', \w+, \w+, \w+, (?:'([^']+)'|null), \d+\)/g)) for (const t of m.slice(1)) if (t) add(t, where);
    for (const m of sql.matchAll(/v_title := case([\s\S]*?)end;/g)) for (const t of m[1].matchAll(/(?:then|else) '((?:[^']|'')+)'/g)) add(t[1], where);
  }
  // Server text the search above cannot see: initcap() of the care type, a
  // case inside notify(), and the push body for private alerts.
  keys.delete('{0}{1}{2}, {3} km away');
  keys.delete('{0}{1}{2} is waiting for review.');
  for (const k of ['New carer application', 'Application sent again', 'Carer changed their type of work', 'Application to review', '{0} is waiting for review.']) add(k, 'supabase/migrations');
  for (const k of ['{0} wants to book you again', 'Weekly visits in {0}, {1} km away', '{0} stopped the weekly visits', 'Open Bookings to find another carer.', 'The visits that were still to come are cancelled.', 'Your weekly visits are booked.', 'The visit is booked.', 'Weekly visits stopped', 'Review {0} offer', 'Review {0} offers', 'One person is before you.', '{0} people are before you.', 'ID verified', 'Police cleared', 'First aid', 'Driver']) add(k, 'supabase/migrations');
  add('{0} in the last 3 months, less than 12 hours before', 'src/app/carer/[id].tsx');
  for (const k of ['{0} h', ' / h']) keys.set(k, 'src/lib/care.ts'); // too short for the search
  for (const k of ['Care Worker', 'Patient Attendant', 'Incident reported', 'Care update', 'Open Lotus Link to read it.', 'expired']) add(k, 'supabase/migrations');
  // The sentences for someone who posts, writes or reports too fast: one "raise exception" with a case inside.
  for (const k of [
    'You have posted several requests in a short time. Please wait a while before you post another.',
    'You are sending messages very quickly. Wait a moment and try again.',
    'You have sent several reports today. We are looking into them and will call you.',
    'You have answered many requests in a short time. Please wait a while.',
    'You are adding notes very quickly. Wait a moment and try again.',
    'You have added a lot in a short time. Please wait a while and try again.',
  ])
    add(k, 'supabase/migrations');
  return keys;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const keys = extract();
  const have = fs.existsSync(STRINGS) ? JSON.parse(fs.readFileSync(STRINGS, 'utf8')) : {};
  const arg = process.argv[2];
  if (arg === '--csv') {
    const esc = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const rows = [['English', 'Sinhala', 'Tamil', 'Where'].map(esc).join(',')];
    for (const [k, where] of keys) rows.push([k, have[k]?.si, have[k]?.ta, where].map(esc).join(','));
    fs.writeFileSync(path.join(root, 'i18n-review.csv'), '\ufeff' + rows.join('\n') + '\n');
    console.log(`Wrote i18n-review.csv (${keys.size} rows)`);
  } else if (arg === '--unused') {
    for (const k of Object.keys(have)) if (!keys.has(k)) console.log(JSON.stringify(k));
  } else if (arg === '--json') {
    console.log(JSON.stringify([...keys.keys()], null, 1));
  } else {
    const missing = [...keys].filter(([k]) => !have[k]?.si || !have[k]?.ta);
    for (const [k, where] of missing) console.log(`${where}\t${JSON.stringify(k)}`);
    console.log(`${keys.size} texts, ${missing.length} without Sinhala or Tamil.`);
    process.exitCode = missing.length ? 1 : 0;
  }
}
