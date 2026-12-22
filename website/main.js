/* Homepage behaviour: language, app links, words arriving, and driving the pond (scene.js). */
(function () {
  'use strict';
  const root = document.documentElement;
  root.classList.add('js');

  /* Where the web app lives. Change data-app on <html>, for example to https://app.lotuslink.lk */
  const app = root.dataset.app || '/app';
  for (const a of document.querySelectorAll('[data-app-path]')) a.href = app + a.dataset.appPath;

  /* ---- Language. English is in the page; Sinhala and Tamil are in i18n.js. ---- */
  const dict = window.LL_I18N || {};
  const nodes = [...document.querySelectorAll('[data-t]')].map((el) => ({ el, key: el.dataset.t, en: el.innerHTML }));
  const title = document.title;
  function setLang(lang, save) {
    root.lang = lang;
    for (const n of nodes) n.el.innerHTML = (lang !== 'en' && dict[n.key] && dict[n.key][lang]) || n.en;
    if (document.body.classList.contains('home')) document.title = (lang !== 'en' && dict['meta.title'] && dict['meta.title'][lang]) || title;
    for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
    if (!save) return;
    /* The web app reads lotus.lang, so it opens in the same language. */
    try { localStorage.setItem('ll-lang', lang); localStorage.setItem('lotus.lang', lang); } catch (e) {}
  }
  for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => setLang(b.dataset.lang, true));
  let lang = '';
  try { lang = localStorage.getItem('ll-lang') || ''; } catch (e) {}
  if (!lang) lang = (navigator.languages || [navigator.language]).map((l) => String(l).slice(0, 2)).find((l) => l === 'si' || l === 'ta') || 'en';
  setLang(lang, false);

  const parts = [...document.querySelectorAll('[data-shot]')];
  if (!parts.length) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---- Words arrive when their part of the page does. ---- */
  const seen = new IntersectionObserver((list) => {
    for (const e of list) if (e.isIntersecting) e.target.classList.add('on');
    else if (e.boundingClientRect.top > 0) e.target.classList.remove('on');
  }, { rootMargin: '0px 0px -42% 0px' });
  parts.forEach((p) => seen.observe(p));

  /* ---- Where in the story the page is: 0 at the top, 1 at the first step, and so on. ---- */
  let marks = [];
  function measure() {
    marks = parts.map((p, i) => (i ? p.offsetTop + Math.max(0, p.offsetHeight - innerHeight) / 2 : 0));
    const end = document.documentElement.scrollHeight - innerHeight;
    marks[marks.length - 1] = Math.min(marks[marks.length - 1], end);
  }
  function story() {
    const y = scrollY;
    for (let i = marks.length - 1; i >= 0; i--) if (y >= marks[i]) return i + (i < marks.length - 1 ? Math.min(1, (y - marks[i]) / Math.max(1, marks[i + 1] - marks[i])) : 0);
    return 0;
  }

  const navMark = document.querySelector('.nav-mark');
  const bigMark = document.querySelector('.big-mark');
  const last = parts.length - 1;
  let shown = -1;
  function draw(at) {
    if (Math.abs(at - shown) < 0.002) return;
    shown = at;
    /* The small mark in the corner opens with the flower; the big one draws itself on the wall at the end. */
    navMark.style.setProperty('--o', still.matches ? 1 : Math.min(1, 0.16 + at / 5));
    bigMark.style.setProperty('--o', still.matches ? 1 : Math.max(0, Math.min(1, (at - (last - 0.42)) / 0.42)));
  }

  /* ---- The pond ---- */
  const canvas = document.getElementById('pond');
  let pond = null;
  try { pond = window.LotusPond ? window.LotusPond(canvas) : null; } catch (e) { pond = null; }

  let scale = Math.min(devicePixelRatio || 1, innerWidth < 800 ? 1.75 : 1.5);
  let frame = 0, before = 0, clock = 0, slow = 0, count = 0, quiet = 0, size = [0, 0], eased = 0, dirty = true, busy = 0, odd = false, held = 0;
  function fit() {
    measure();
    size = [canvas.clientWidth, canvas.clientHeight];
    dirty = true;
  }
  function tick(ms) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (ms - before) / 1000 || 0.016);
    const gap = ms - before;
    before = ms;
    const at = story();
    eased = still.matches ? at : eased + (at - eased) * (1 - Math.exp(-dt * 6));
    if (Math.abs(at - eased) < 0.003) eased = at; else busy = ms;
    draw(eased);
    if (!pond || !pond.ready) return;
    if (still.matches) {
      /* Less motion: no sway, no ripples, one new picture per scroll. */
      if (!dirty && Math.abs(at - quiet) < 0.001) return;
      quiet = at; dirty = false;
      pond.go(at, true);
      pond.draw(3, 0.016, Math.round(size[0] * scale), Math.round(size[1] * scale));
      return;
    }
    /* Nobody scrolling or touching: half the frames are plenty for swaying leaves, and kinder to the battery. */
    if (ms - busy > 2500 && (odd = !odd)) { held += dt; return; }
    const step = dt + held;
    held = 0;
    clock += step;
    pond.go(at);
    pond.draw(clock, step, Math.round(size[0] * scale), Math.round(size[1] * scale));
    /* Keep it smooth: if frames run late, draw fewer pixels, then drop the live blur. */
    if (gap > 4 && gap < 200) { slow += gap; count++; }
    if (count === 45) {
      const avg = slow / count;
      if (avg > 21 && scale > 0.7) scale = Math.max(0.65, scale * 0.78);
      else if (avg > 21) root.classList.add('lite');
      slow = count = 0;
    }
  }
  function play() { cancelAnimationFrame(frame); before = performance.now(); frame = requestAnimationFrame(tick); }

  measure();
  eased = story();
  if (pond) {
    const live = () => { fit(); pond.go(story(), true); requestAnimationFrame(() => root.classList.add('live')); };
    if (pond.ready) live(); else pond.onready = live;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); pond = null; root.classList.remove('live'); });
    addEventListener('pointermove', (e) => {
      const x = (e.clientX / innerWidth) * 2 - 1, y = 1 - (e.clientY / innerHeight) * 2;
      if (!pond || still.matches) return;
      busy = performance.now();
      if (e.pointerType === 'mouse') pond.lean(x, y);
      pond.touch(x, y);
    }, { passive: true });
    addEventListener('pointerdown', (e) => { if (pond && !still.matches) pond.touch((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); }, { passive: true });
  }
  new ResizeObserver(fit).observe(document.body);
  addEventListener('resize', fit);
  document.addEventListener('visibilitychange', () => (document.hidden ? cancelAnimationFrame(frame) : play()));
  fit();
  play();
})();
