import { products } from './data.js';
import { createScene } from './scene.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- sample wall ---------- */
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
let open = null;

function card(p) {
  const btn = el('button', { type: 'button', className: 'sample' },
    el('span', { className: 'pic' }, el('img', { src: p.fin[0].src, alt: '', width: 380, height: 380, loading: 'lazy' })),
    el('strong', { textContent: p.name }),
    el('small', { textContent: p.form }));
  btn.setAttribute('aria-expanded', 'false');
  const li = el('li', {}, btn);
  li.dataset.form = p.form;
  btn.addEventListener('click', () => (open?.btn === btn ? close() : show(p, li, btn)));
  return li;
}

function close(focus = true) {
  if (!open) return;
  open.panel.remove();
  open.btn.setAttribute('aria-expanded', 'false');
  if (focus) open.btn.focus({ preventScroll: true });
  open = null;
}

// The detail panel opens as a full-width row directly under the row you clicked.
function placePanel() {
  if (!open) return;
  const items = $$('li:not([hidden])', open.li.parentElement).filter((x) => x !== open.panel);
  const top = open.li.offsetTop;
  open.panel.remove();
  const last = items.filter((x) => Math.abs(x.offsetTop - top) < 4).pop() || open.li;
  last.after(open.panel);
}

function show(p, li, btn) {
  close(false);
  const img = el('img', { width: 380, height: 380 });
  const lt = el('p', { className: 'lt' });
  const pick = (f, b) => {
    img.src = f.src;
    img.alt = `${p.name} sheet in ${f.n}`;
    lt.textContent = f.lt ? `${f.n} transmits ${f.lt} of light` : '';
    lt.hidden = !p.fin.some((x) => x.lt);
    $$('button', fins).forEach((x) => x.setAttribute('aria-pressed', x === b));
  };
  const fins = el('div', { className: 'finishes' }, ...p.fin.map((f) => {
    const sw = el('i');
    sw.style.setProperty('--s', `url("${f.src}")`);
    const b = el('button', { type: 'button' }, sw, f.n);
    b.addEventListener('click', () => pick(f, b));
    return b;
  }));
  const shut = el('button', { type: 'button', className: 'close', textContent: 'Close' });
  shut.addEventListener('click', () => close());
  const panel = el('li', { className: 'detail' },
    el('div', { className: 'big' }, img),
    el('div', {},
      el('div', { className: 'detail-top' }, el('h4', { textContent: p.name }), shut),
      el('p', { className: 'line', textContent: p.line }),
      el('h5', { textContent: 'Finishes' }), fins, lt,
      el('dl', {}, ...p.specs.map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v })))),
      el('a', { className: 'more', href: p.url, textContent: `Full ${p.name} specifications` })));
  pick(p.fin[0], fins.firstChild);
  btn.setAttribute('aria-expanded', 'true');
  open = { p, li, btn, panel };
  placePanel();
  const r = panel.getBoundingClientRect();
  if (r.bottom > innerHeight) scrollBy({ top: Math.min(r.bottom - innerHeight + 24, r.top - 90), behavior: reduce.matches ? 'auto' : 'smooth' });
}

for (const mat of ['pc', 'pvc']) $(`.shelf[data-mat="${mat}"] .samples`).append(...products.filter((p) => p.mat === mat).map(card));

const forms = ['All forms', 'Corrugated', 'Flat', 'Multiwall', 'Panel system'];
$('.filters').append(...forms.map((f, i) => {
  const b = el('button', { type: 'button', textContent: f });
  b.setAttribute('aria-pressed', i === 0);
  b.addEventListener('click', () => {
    close(false);
    $$('.filters button').forEach((x) => x.setAttribute('aria-pressed', x === b));
    let n = 0;
    $$('.samples > li').forEach((li) => { li.hidden = i > 0 && li.dataset.form !== f; n += !li.hidden; });
    $$('.shelf').forEach((s) => (s.hidden = !$('li:not([hidden])', s)));
    $('#wall-status').textContent = `${n} products shown`;
  });
  return b;
}));
addEventListener('keydown', (e) => e.key === 'Escape' && close());

/* ---------- scroll films ---------- */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => x * x * (3 - 2 * x);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const blend = (a, b, t) => `rgb(${hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * t)).join(' ')})`;

const FILMS = [
  { el: $('#film-forms'), hold: 0.5, grounds: ['#0069a6', '#0069a6', '#006eab', '#00649b', '#0069a6'], ink: '#ffffff' },
  { el: $('#film-tech'), hold: 0.72, grounds: ['#0069a6', '#f4d42c', '#cfe9ee', '#7cc576'], inks: ['#ffffff', '#06283d', '#06283d', '#06283d'] },
];

let three = null;
try { three = createScene(); } catch (e) { console.warn('3D unavailable, showing the plain page.', e); }

if (three) {
  document.documentElement.classList.add('has3d');
  const stages = FILMS.map((f) => $('.stage', f.el));
  const beats = stages.map((s) => $$('.beat', s));
  const steps = stages.map((s) => $$('.steps button', s));
  const matPc = $('.mat-pc'), matPvc = $('.mat-pvc'), tagRoof = $('.tag-roof'), tagWall = $('.tag-wall'), key = $('.key');
  const cur = [null, null];
  let active = -1, t0 = performance.now(), sizeKey = '', last = '';

  const beatSpan = (n) => (FILMS[n].el.offsetHeight - innerHeight) / (beats[n].length - 0.25);
  const scrollToBeat = (n, b) => {
    const at = n === 1 ? [0.66, 0.6, 0.3, 0.6][b] : b === 0 ? 0 : 0.12;
    scrollTo({ top: FILMS[n].el.offsetTop + beatSpan(n) * (b + at), behavior: reduce.matches ? 'auto' : 'smooth' });
  };
  steps.forEach((list, n) => list.forEach((b) => b.addEventListener('click', () => scrollToBeat(n, +b.dataset.go))));

  function frame(now) {
    requestAnimationFrame(frame);
    const y = scrollY;
    const n = FILMS.findIndex((f) => y + innerHeight > f.el.offsetTop && y < f.el.offsetTop + f.el.offsetHeight);
    if (n < 0) return;
    const { hold, grounds, ink, inks } = FILMS[n], stage = stages[n], count = beats[n].length;
    if (active !== n) { stage.append(three.canvas); active = n; sizeKey = ''; }
    const W = stage.clientWidth, H = stage.clientHeight, k = W + 'x' + H;
    if (k !== sizeKey) { three.resize(W, H); sizeKey = k; last = ''; }

    const target = clamp((y - FILMS[n].el.offsetTop) / beatSpan(n), 0, count - 0.251);
    let p = cur[n] ?? target;
    p = reduce.matches ? target : Math.abs(target - p) < 0.0004 ? target : p + (target - p) * 0.14;
    cur[n] = p;

    let i = Math.min(count - 1, Math.floor(p)), u = p - i;
    const lastBeat = i === count - 1;
    let q = clamp(u / (lastBeat ? 0.7 : hold)), t = lastBeat ? 0 : ease(clamp((u - hold) / (1 - hold)));
    if (reduce.matches) { q = 1; if (t > 0.5) i++; t = 0; }      // no tweening: cut between finished states

    const intro = reduce.matches || n ? 1 : 1 - Math.pow(1 - clamp((now - t0 - 150) / 1700), 4);
    const sig = [n, i, t.toFixed(4), q.toFixed(4), intro.toFixed(4)].join();
    if (sig === last) return;
    last = sig;

    const anchor = three.render(n, i, t, q, intro);
    const j = Math.min(i + 1, count - 1);
    stage.style.setProperty('--ground', blend(grounds[i], grounds[j], t));
    const on = t < 0.3 ? i : t > 0.7 ? j : -1, near = t < 0.5 ? i : j;
    stage.style.setProperty('--fg', inks ? inks[near] : ink);
    header();
    beats[n].forEach((b, x) => b.classList.toggle('on', x === on));
    steps[n].forEach((b) => (+b.dataset.go === near ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
    if (n === 0) {
      const show = i === 0 && t < 0.2 && intro > 0.55;
      for (const [m, a, dx] of [[matPc, anchor.pc, 24], [matPvc, anchor.pvc, 24]]) {
        m.classList.toggle('on', show);
        m.style.transform = `translate(${Math.max(20, a[0] + dx)}px, ${a[1] + 14}px)`;
      }
      for (const [m, a] of [[tagRoof, anchor.roof], [tagWall, anchor.wall]]) {
        m.classList.toggle('on', i === 4 || (i === 3 && t > 0.92));
        m.style.transform = `translate(${a[0]}px, ${a[1]}px)`;
      }
    } else key.classList.toggle('on', near === 1 && on === 1);
  }
  requestAnimationFrame(frame);
}

/* ---------- header: ink follows the ground, hides while reading down ---------- */
const head = $('.top');
let lastY = scrollY;
function header() {
  const y = scrollY, mid = 40;
  const under = [...$$('main > section')].find((s) => { const r = s.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; });
  let c = '#fff';
  if (under?.matches('.leader, .proof, .contact')) c = '#06283d';
  else if (under?.matches('.film')) c = getComputedStyle($('.stage', under)).getPropertyValue('--fg');
  head.style.setProperty('--head', c);
  const inFilm = under?.matches('.film');
  if (Math.abs(y - lastY) > 6) { head.classList.toggle('away', !inFilm && y > lastY); lastY = y; }
}
addEventListener('scroll', header, { passive: true });
header();

let rt;
addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(placePanel, 120); });

/* ---------- dealer finder: opens a ready-written email; nothing is sent by the page ---------- */
const dealer = $('#dealer');
dealer?.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!dealer.reportValidity()) return;
  const f = new FormData(dealer);
  const where = `${f.get('city').trim()}, ${f.get('state')}`;
  const details = f.get('message').trim();
  const body = [`Location: ${where}`, `Need: ${f.get('need')}`, ...(details ? [`Details: ${details}`] : []), '', 'Please put me in touch with my nearest Palram dealer.'].join('\n');
  location.href = `mailto:palram.india@palram.com?subject=${encodeURIComponent(`Dealer enquiry: ${where}`)}&body=${encodeURIComponent(body)}`;
  $('#dealer-note').textContent = 'Your email app should open with the details filled in. If it does not, email palram.india@palram.com.';
});
