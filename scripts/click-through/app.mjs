// Runs the exported web app in jsdom and drives it by what a screen reader would hear.
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
const dir = path.resolve(import.meta.dirname, '../../dist/click-through');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function open({ lang = 'en' } = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/Not implemented|stylesheet/i.test(e.message)) errors.push(e.message + (e.cause?.stack ?? '').slice(0, 600)); });
  vc.on('error', (...a) => errors.push(a.map(String).join(' ').slice(0, 400)));
  const html = fs.readFileSync(`${dir}/index.html`, 'utf8').replace(/<script[^>]*src=[^>]*><\/script>/g, '');
  const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window;
  Object.defineProperty(w, 'innerWidth', { value: 390, configurable: true });
  Object.defineProperty(w, 'innerHeight', { value: 844, configurable: true });
  Object.defineProperty(w.document.documentElement, 'clientWidth', { value: 390, configurable: true });
  Object.defineProperty(w.document.documentElement, 'clientHeight', { value: 844, configurable: true });
  w.matchMedia = (q) => ({ matches: /prefers-reduced-motion/.test(q), media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
  w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  w.scrollTo = () => {}; w.Element.prototype.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {};
  w.fetch = async () => { throw new w.TypeError('Failed to fetch'); };
  w.structuredClone = structuredClone; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
  w.document.fonts = { add() {}, delete() {}, load: async () => [], check: () => true, ready: Promise.resolve(), addEventListener() {}, removeEventListener() {} };
  w.FontFace = class { load() { return Promise.resolve(this); } };
  w.opened = []; w.open = (u) => { w.opened.push(u); return {}; };
  w.localStorage.setItem('lotus.lang', lang);
  for (const f of fs.readdirSync(`${dir}/_expo/static/js/web`).filter((f) => f.startsWith('entry'))) w.eval(fs.readFileSync(`${dir}/_expo/static/js/web/${f}`, 'utf8'));
  const d = w.document;
  // Pages behind the open one stay in the document: look only at what is not hidden.
  const visible = (el) => { for (let e = el; e && e !== d.body; e = e.parentElement) { if (e.getAttribute('aria-hidden') === 'true' && !e.matches('svg,[role=img]')) return false; const s = e.style; if (s.display === 'none' || s.visibility === 'hidden') return false; if (w.getComputedStyle(e).display === 'none') return false; } return true; };
  const name = (el) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
  const text = () => { const out = []; const walk = d.createTreeWalker(d.body, 4); while (walk.nextNode()) { const n = walk.currentNode; if (n.textContent.trim() && !/STYLE|SCRIPT/.test(n.parentElement.tagName) && visible(n.parentElement)) out.push(n.textContent.trim()); } return out.join('\n').replace(/\u00a0/g, ' '); };
  const all = (sel) => [...d.querySelectorAll(sel)].filter(visible);
  const match = (el, t) => (t instanceof RegExp ? t.test(name(el).replace(/\u00a0/g, ' ')) : name(el).replace(/\u00a0/g, ' ') === t);
  const until = async (fn, what, ms = 9000) => { const end = Date.now() + ms; for (;;) { const x = fn(); if (x) return x; if (Date.now() > end) throw new Error(`Waited for ${what}\n--- page ${w.location.pathname}\n${text().slice(0, 1800)}\n--- errors ${errors.slice(0, 3).join('\n')}`); await sleep(40); } };
  const app = {
    w, errors, text, all, name,
    path: () => w.location.pathname + w.location.search,
    see: (t, ms) => until(() => (t instanceof RegExp ? t.test(text()) : text().includes(t)), `text ${t}`, ms),
    gone: (t, ms) => until(() => !(t instanceof RegExp ? t.test(text()) : text().includes(t)), `no text ${t}`, ms),
    tap: async (t) => { const el = await until(() => all('[role=button],[role=link],[role=radio],[role=checkbox],[role=tab],[role=switch],button,a').filter((e) => match(e, t)).pop(), `button ${t}`); el.click(); await sleep(560); },
    fill: async (label, v) => { const el = await until(() => all('input,textarea').filter((e) => match(e, label) || e.placeholder === label).pop(), `field ${label}`); const set = Object.getOwnPropertyDescriptor(el.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype, 'value').set; set.call(el, v); el.dispatchEvent(new w.Event('input', { bubbles: true })); await sleep(60); },
    close: () => w.close(),
  };
  return app;
}
export const signIn = async (a, as = 'As a family') => { await a.tap('Skip the introduction'); await a.tap(as); };
