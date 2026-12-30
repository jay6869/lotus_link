/* Homepage behaviour: language, app links, the way in, words arriving, and driving the pond (scene.js). */
(function () {
  'use strict';
  const root = document.documentElement;
  root.classList.add('js');

  /* Where the web app lives. Change data-app on <html>, for example to https://app.lotuslink.lk */
  const app = root.dataset.app || '/app';
  for (const a of document.querySelectorAll('[data-app-path]')) a.href = app + a.dataset.appPath;
  /* The link in "confirm your email" comes back to the site's own address, with the keys to an account behind the # sign. That is the app's
     business: it takes them out of the address and says that it worked (public/index.html). */
  if (/[#&](access_token|error|error_code)=/.test(location.hash)) { location.replace(app + '/' + location.hash); return; }

  /* ---- Language. English is in the page; Sinhala and Tamil are in i18n.js. ---- */
  const dict = window.LL_I18N || {};
  const nodes = [...document.querySelectorAll('[data-t]')].map((el) => ({ el, key: el.dataset.t, en: el.innerHTML }));
  const title = document.title;
  function setLang(lang, save) {
    root.lang = lang;
    for (const n of nodes) n.el.innerHTML = (lang !== 'en' && dict[n.key] && dict[n.key][lang]) || n.en;
    if (document.body.classList.contains('home')) document.title = (lang !== 'en' && dict['meta.title'] && dict['meta.title'][lang]) || title;
    /* The long pages (privacy, terms, deleting an account) hold all three languages. */
    for (const el of document.querySelectorAll('[data-tongue]')) el.hidden = el.dataset.tongue !== lang;
    for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
    if (!save) return;
    /* The web app reads lotus.lang, so it opens in the same language. */
    try { localStorage.setItem('ll-lang', lang); localStorage.setItem('lotus.lang', lang); } catch (e) {}
  }
  for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => setLang(b.dataset.lang, true));
  let lang = '';
  /* The last choice made here or in the app, or else the first language of this browser that we have. */
  try { lang = localStorage.getItem('lotus.lang') || localStorage.getItem('ll-lang') || ''; } catch (e) {}
  if (!lang) lang = (navigator.languages || [navigator.language]).map((l) => String(l).slice(0, 2)).find((l) => l === 'si' || l === 'ta' || l === 'en') || 'en';
  setLang(lang, false);

  const parts = [...document.querySelectorAll('[data-shot]')];
  if (!parts.length) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---- Words arrive when their part of the page does. ---- */
  const seen = new IntersectionObserver((list) => {
    for (const e of list) if (e.isIntersecting) e.target.classList.add('on');
    else if (e.boundingClientRect.top > 0) e.target.classList.remove('on');
  }, { rootMargin: '0px 0px -42% 0px' });
  function words() {
    root.classList.add('in');
    parts.forEach((p) => seen.observe(p));
  }

  /* ---- Where in the story the page is: 0 at the top, 1 at the first step, and so on. The doctor's and the pharmacies' parts take
     two steps each, one where they come to rest and one where they move on: the numbers and the answers come in between. ---- */
  const doctor = document.getElementById('doctor'), shops = document.getElementById('pharmacy'), long = [doctor, shops];
  const stepOf = (p) => parts.indexOf(p) + long.filter((x) => parts.indexOf(x) < parts.indexOf(p)).length;
  const turn = stepOf(doctor), list = stepOf(shops);
  let marks = [];
  function measure() {
    marks = parts.flatMap((p, i) => {
      const room = Math.max(0, p.offsetHeight - innerHeight);
      return long.includes(p) ? [p.offsetTop + room * 0.08, p.offsetTop + room * 0.92] : i ? p.offsetTop + room / 2 : 0;
    });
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
  const last = parts.length - 1 + long.length; /* the long parts count twice */
  let shown = -1;
  function draw(at) {
    if (Math.abs(at - shown) < 0.002) return;
    shown = at;
    line(Math.max(0, Math.min(1, at - turn)));
    answers(Math.max(0, Math.min(1, at - list)));
    /* The small mark in the corner opens with the flower, and closes with it before the doctor's part; the big one draws itself on the wall at the end. */
    const shut = Math.max(0, 1 - Math.abs(at - turn));
    navMark.style.setProperty('--o', still.matches ? 1 : Math.min(1, 0.16 + at / 5) * (1 - 0.76 * shut * shut * (3 - 2 * shut)));
    bigMark.style.setProperty('--o', still.matches ? 1 : Math.max(0, Math.min(1, (at - (last - 0.42)) / 0.42)));
  }

  /* ---- The doctor's line: the numbers go by while the page moves, and the flower is open when it is Aachchi's turn. ---- */
  const inside = doctor.querySelector('.inside'), MINE = 14, FIRST = 4;
  let called = 0;
  function line(k) {
    const n = FIRST + Math.round(k * (MINE - FIRST));
    if (n === called) return;
    const moves = called && !still.matches && inside.animate;
    if (moves) inside.animate([{ opacity: 0, transform: `translateY(${n > called ? 45 : -45}%)` }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.2, 0.75, 0.2, 1)' });
    called = n;
    inside.textContent = n;
    doctor.dataset.turn = n >= MINE ? 'now' : n >= MINE - 4 ? 'leave' : 'home';
  }

  /* ---- The pharmacies: the list goes out over the water, one pharmacy after the other answers, and the one with everything puts it aside. ---- */
  const has = [...shops.querySelectorAll('.numbers b')], said = has.map((b) => b.textContent);
  let heard = -1, sent = false;
  function answers(k) {
    if (k > 0 !== sent) {
      sent = k > 0;
      if (sent && k < 0.3 && pond && pond.ready && !still.matches) pond.ring();
    }
    const n = k < 0.3 ? 0 : k < 0.55 ? 1 : k < 0.86 ? 2 : 3;
    if (n === heard) return;
    const first = heard < 0;
    heard = n;
    has.forEach((b, i) => {
      const text = n > i ? said[i] : '…';
      if (b.textContent === text) return;
      b.textContent = text;
      b.classList.toggle('wait', n <= i);
      if (!first && !still.matches && b.animate) b.animate([{ opacity: 0, transform: 'translateY(45%)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.2, 0.75, 0.2, 1)' });
    });
    shops.dataset.turn = n > 2 ? 'aside' : n > 1 ? 'heard' : 'asked';
  }

  /* ---- The pond ---- */
  const canvas = document.getElementById('pond'), poster = document.querySelector('.pond img');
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
    if (way) { arrive(Math.min(0.1, gap / 1000)); busy = ms; }
    if (!pond || !pond.ready || (way && way.t < 0)) return;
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
    if (gap > 4 && gap < 200 && !way) { slow += gap; count++; }
    if (count === 45) {
      const avg = slow / count;
      if (avg > 21 && scale > 0.7) scale = Math.max(0.65, scale * 0.78);
      else if (avg > 21) root.classList.add('lite');
      slow = count = 0;
    }
  }

  /* ---- The way in, on a visit or a refresh (the script at the top of index.html decides). The logo opens while the pond loads, and its arch
     shows how far that is. Then the arch becomes a round window with the real flower in it, the window grows over the whole page and the
     words arrive. With less motion, without WebGL or on a slow device, the page fades in instead. ---- */
  const load = document.getElementById('load');
  const ease = (x) => x * x * x * (x * (x * 6 - 15) + 10);
  const span = (t, from, to) => Math.max(0, Math.min(1, (t - from) / (to - from)));
  let way = null;
  if (load && root.classList.contains('loading')) {
    const own = way = { line: load.querySelector('.arch path'), drawn: 0, waited: 0, bloomed: false, slow: false, speed: still.matches ? 2 : 1, t: -1, words: false };
    const moves = load.getAnimations ? load.getAnimations({ subtree: true }).filter((a) => a.effect.getComputedTiming().iterations < 9) : [];
    Promise.all(moves.map((a) => a.finished)).catch(() => {}).then(() => { own.bloomed = true; });
    if (document.fonts) document.fonts.load('30px Gilda').then(() => load.classList.add('named'), () => {});
    /* Someone in a hurry gets in faster. */
    for (const e of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(e, () => { own.speed = 2; own.bloomed = true; }, { once: true, passive: true });
  } else {
    words();
    if (load) load.remove();
  }

  function leave(how) {
    if (!way.words) words();
    way = null;
    if (pond) {
      pond.door = null;
      if (pond.ready) root.classList.add('live');
    }
    load.classList.add('out');
    setTimeout(() => {
      clearTimeout(window.LL_WAY);
      load.remove();
      root.classList.remove('loading');
    }, how === 'fade' ? 650 : 0);
  }
  /* The window at one moment, counted in seconds from when it lights up. The numbers are the arch in the logo: its middle is at
     (256, 261.1), it is 239.67 by 245.01, its line is 6.19 wide and it is open at the bottom. */
  function door(t) {
    const box = load.querySelector('.load-mark').getBoundingClientRect(), k = box.width / 512, x = box.left + 256 * k, y = box.top + 261.1 * k, r0 = 239.67 * k;
    const far = Math.hypot(Math.max(x, size[0] - x), Math.max(y, size[1] - y)) + 4, grown = ease(span(t, 0.4, 1.7));
    return {
      x, y, r0, px: scale, r: r0 * (far / r0) ** grown, tall: 245.01 / 239.67, wall: grown < 1,
      lit: 1.5 * Math.sin((span(t, 0, 0.7) * Math.PI) / 2),
      rim: 3.1 * k, line: t > 0.4 ? 1 - span(t, 0.85, 1.4) : 0, gap: 0.764 * (1 - span(t, 0.4, 0.9)) - 0.01,
      near: eased > 0.5 ? 1 : ease(span(t, 0.25, 2.2)),
    };
  }
  /* A few frames that nobody sees, to learn how many pixels this device can draw in time. */
  function rehearse() {
    const time = () => pond.cost(Math.round(size[0] * scale), Math.round(size[1] * scale));
    pond.door = door(0);
    time();
    const ms = Math.min(time(), time()), less = ms > 26 ? Math.max(0.65 / scale, Math.sqrt(22 / ms)) : 1;
    way.slow = ms * less * less > 50;
    if (less < 1) { scale *= less; pond.door = door(0); time(); }
  }
  function arrive(dt) {
    if (!root.classList.contains('loading')) return leave(); /* the timer in index.html ran out */
    if (way.t < 0) {
      way.waited += dt;
      /* The line never runs ahead of the loading, and never faster than the flower opens. */
      const got = pond ? pond.loaded : poster.complete ? 1 : 0.6;
      way.drawn = Math.min(got, way.drawn + dt * way.speed * 0.95 * (0.35 + got - way.drawn));
      if (got - way.drawn < 0.004) way.drawn = got;
      way.line.style.strokeDashoffset = 1.01 * (1 - way.drawn);
      if (way.waited > 7) return leave('fade');
      if (!way.bloomed || way.drawn < 1) return;
      if (!pond || still.matches || way.slow) return leave('fade');
      way.t = 0;
      eased = story();
      pond.go(eased, true);
      root.classList.add('live');
      load.classList.add('window');
    }
    way.t += dt * way.speed;
    if (way.t > 2.2) return leave();
    if (way.t > 0.4) load.classList.add('open');
    if (way.t > 1.15 && !way.words) { way.words = true; words(); }
    pond.door = door(way.t);
  }

  function play() { cancelAnimationFrame(frame); before = performance.now(); frame = requestAnimationFrame(tick); }

  measure();
  eased = story();
  if (pond) {
    pond.onready = () => {
      fit();
      eased = story();
      pond.go(eased, true);
      if (way) { if (!still.matches) rehearse(); } else requestAnimationFrame(() => root.classList.add('live'));
    };
    pond.onfail = () => { pond = null; root.classList.remove('live'); if (way && way.t >= 0) leave('fade'); };
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (pond) pond.onfail(); });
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
