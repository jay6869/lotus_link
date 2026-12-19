// Lotus Link homepage: app links, language switch, menu, and the growing lotus stem.
{
  const root = document.documentElement;
  root.classList.add('js');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  // Where the web app lives. Change data-app on <html> (for example to https://app.lotuslink.lk).
  const app = (root.dataset.app || '/app').replace(/\/$/, '');
  for (const a of document.querySelectorAll('[data-app-path]')) a.href = app + a.dataset.appPath;

  // Language. English is in the HTML; Sinhala and Tamil come from i18n.js.
  const dict = window.LL_I18N || {};
  const keep = new Map();
  const remember = (el, key, value) => { if (!keep.has(el)) keep.set(el, {}); const m = keep.get(el); if (!(key in m)) m[key] = value; return m[key]; };
  const title = { en: document.title };
  const setLang = (lang) => {
    if (!['en', 'si', 'ta'].includes(lang)) lang = 'en';
    for (const el of document.querySelectorAll('[data-t]')) {
      const en = remember(el, 'html', el.innerHTML);
      const v = lang === 'en' ? en : dict[el.dataset.t]?.[lang];
      el.innerHTML = v ?? en;
    }
    for (const el of document.querySelectorAll('[data-t-alt]')) {
      const en = remember(el, 'alt', el.alt);
      el.alt = lang === 'en' ? en : dict[el.dataset.tAlt]?.[lang] ?? en;
    }
    for (const img of document.querySelectorAll('img[data-si]')) {
      const en = remember(img, 'src', img.getAttribute('src'));
      img.src = lang === 'en' ? en : img.dataset[lang] || en;
    }
    document.title = lang === 'en' ? title.en : dict['meta.title']?.[lang] ?? title.en;
    root.lang = lang;
    for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
    try { localStorage.setItem('ll-lang', lang); } catch { /* storage may be blocked */ }
    requestAnimationFrame(() => { fitHeader(); layoutStem(); });
  };
  for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => setLang(b.dataset.lang));

  // Menu on small screens.
  const top = document.querySelector('.top');
  const menuBtn = document.querySelector('.menu-btn');
  const closeMenu = () => { top.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); };
  menuBtn.addEventListener('click', () => {
    const open = !top.classList.contains('open');
    top.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  for (const a of document.querySelectorAll('#menu a')) a.addEventListener('click', closeMenu);
  // Use the menu when the links do not fit on one row.
  const topIn = top.querySelector('.top-in');
  const fitHeader = () => {
    top.classList.remove('compact');
    const tight = innerWidth <= 1120 || topIn.scrollWidth > topIn.clientWidth + 1;
    top.classList.toggle('compact', tight);
    if (!tight) closeMenu();
  };
  addEventListener('resize', fitHeader);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && top.classList.contains('open')) { closeMenu(); menuBtn.focus(); } });

  // The stem in "How it works": a gently curving line through each bud, drawn as you scroll.
  const stems = document.querySelector('.stems');
  const svg = stems.querySelector('.stem');
  const track = svg.querySelector('.track');
  const fill = svg.querySelector('.fill');
  const steps = [...stems.querySelectorAll('.step')];
  const shots = [...document.querySelectorAll('.how-side img')];
  let length = 0;
  let budY = [];

  function layoutStem() {
    const box = stems.getBoundingClientRect();
    budY = steps.map((s) => { const b = s.querySelector('.bud').getBoundingClientRect(); return b.top - box.top + b.height * 0.55; });
    const x = 24;
    let d = `M${x} 0`;
    let y0 = 0;
    budY.forEach((y, i) => {
      const dy = y - y0;
      const s = i % 2 ? -1 : 1;
      d += ` C${x + 14 * s} ${y0 + dy / 3} ${x - 14 * s} ${y0 + (2 * dy) / 3} ${x} ${y}`;
      y0 = y;
    });
    track.setAttribute('d', d);
    fill.setAttribute('d', d);
    length = fill.getTotalLength();
    fill.style.strokeDasharray = `${length}`;
    update();
  }

  let active = -1;
  function update() {
    const box = stems.getBoundingClientRect();
    const line = innerHeight * 0.6 - box.top;
    const end = budY[budY.length - 1] || 1;
    const p = reduce.matches ? 1 : Math.max(0, Math.min(1, line / end));
    fill.style.strokeDashoffset = `${length * (1 - p)}`;
    let now = 0;
    steps.forEach((s, i) => {
      const on = reduce.matches || budY[i] <= line + 2;
      s.classList.toggle('on', on);
      if (budY[i] <= line + 2) now = i;
    });
    if (now !== active) {
      active = now;
      shots.forEach((img, i) => img.classList.toggle('on', i === now));
    }
  }

  let ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; update(); });
  }, { passive: true });
  const stemSizer = new ResizeObserver(() => layoutStem());
  stemSizer.observe(stems);
  reduce.addEventListener?.('change', update);

  // Start in the saved language, or the browser's if it is Sinhala or Tamil.
  let start = 'en';
  try { start = localStorage.getItem('ll-lang') || ''; } catch { start = ''; }
  if (!start) start = (navigator.languages || [navigator.language]).map((l) => String(l).slice(0, 2)).find((l) => l === 'si' || l === 'ta') || 'en';
  fitHeader();
  if (start !== 'en') setLang(start); else layoutStem();
  if (document.fonts?.ready) document.fonts.ready.then(() => { fitHeader(); layoutStem(); });
}
