'use strict';
const $ = (id) => document.getElementById(id);
const grid = $('grid'), state = $('state'), more = $('more'), meta = $('meta');
const qEl = $('q'), chips = $('chips'), clearBtn = $('clear'), kbd = $('kbd'), topBtn = $('top');
let page = 1, pages = 1, req = 0, timer, site = '';

function updateSEO({ title, description, url, image, type = 'website' }) {
  document.title = title;
  document.querySelector('meta[name="description"]').content = description;
  document.querySelector('meta[property="og:type"]').content = type;
  document.querySelector('meta[property="og:title"]').content = title;
  document.querySelector('meta[property="og:description"]').content = description;
  document.querySelector('meta[name="twitter:title"]').content = title;
  document.querySelector('meta[name="twitter:description"]').content = description;
  document.querySelector('meta[name="twitter:card"]').content = image ? 'summary_large_image' : 'summary';

  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = el('link');
    canonical.rel = 'canonical';
    document.head.append(canonical);
  }
  canonical.href = url;

  let ogUrl = document.querySelector('meta[property="og:url"]');
  if (!ogUrl) {
    ogUrl = el('meta');
    ogUrl.setAttribute('property', 'og:url');
    document.head.append(ogUrl);
  }
  ogUrl.content = url;

  let ogImage = document.querySelector('meta[property="og:image"]');
  let twitterImage = document.querySelector('meta[name="twitter:image"]');
  if (image) {
    if (!ogImage) {
      ogImage = el('meta');
      ogImage.setAttribute('property', 'og:image');
      document.head.append(ogImage);
    }
    ogImage.content = image;
    if (!twitterImage) {
      twitterImage = el('meta');
      twitterImage.setAttribute('name', 'twitter:image');
      document.head.append(twitterImage);
    }
    twitterImage.content = image;
  } else if (ogImage) ogImage.remove();
  if (!image && twitterImage) twitterImage.remove();
}

if (!new URLSearchParams(location.search).has('article')) {
  updateSEO({
    title: 'Noticias en español — Codebase',
    description: document.querySelector('meta[name="description"]').content,
    url: location.origin + location.pathname,
  });
}

// Классы записаны целиком, чтобы Tailwind их увидел при сборке
const SRC = {
  'BBC Mundo': { badge: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300', grad: 'from-rose-500 to-orange-400' },
  'El País': { badge: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300', grad: 'from-sky-500 to-blue-600' },
  'DW Español': { badge: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300', grad: 'from-indigo-500 to-blue-500' },
  'elDiario.es': { badge: 'bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300', grad: 'from-orange-500 to-rose-500' },
  '20minutos': { badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300', grad: 'from-emerald-500 to-teal-500' },
};
const DEF = { badge: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300', grad: 'from-zinc-500 to-zinc-700' };
const CHIP_ON = 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'.split(' ');
const CHIP_OFF = 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'.split(' ');

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// ---- тема ----
$('theme').onclick = () => {
  const dark = document.documentElement.classList.toggle('dark');
  try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch {}
};

// ---- время ----
const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
const full = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeStyle: 'short' });
const short = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
function ago(d) {
  const s = Math.round((d - Date.now()) / 1000), a = Math.abs(s);
  if (a < 60) return 'ahora mismo';
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour');
  if (a < 604800) return rtf.format(Math.round(s / 86400), 'day');
  return short.format(d);
}

// ---- карточки ----
const placeholder = (name, s) => {
  const p = el('div', `absolute inset-0 flex items-center justify-center bg-gradient-to-br ${s.grad}`);
  p.append(el('span', 'font-serif text-6xl font-bold text-white/80', (name || '?').charAt(0)));
  return p;
};

function card(a, featured) {
  const s = SRC[a.site] || DEF;
  const c = el('a', featured
    ? 'group overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-sm transition duration-300 hover:shadow-2xl hover:shadow-indigo-500/10 sm:col-span-2 lg:col-span-3 md:grid md:grid-cols-2 dark:border-zinc-800 dark:bg-zinc-900'
    : 'group flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-indigo-500/10 dark:border-zinc-800 dark:bg-zinc-900');
  c.href = '/?article=' + encodeURIComponent(a.url);

  const media = el('div', featured
    ? 'relative aspect-[16/10] overflow-hidden bg-zinc-200 md:aspect-auto md:min-h-[340px] dark:bg-zinc-800'
    : 'relative aspect-[16/10] overflow-hidden bg-zinc-200 dark:bg-zinc-800');
  if (a.image) {
    const i = el('img', 'absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105');
    i.src = a.image; i.alt = ''; i.loading = featured ? 'eager' : 'lazy'; i.referrerPolicy = 'no-referrer';
    i.onerror = () => i.replaceWith(placeholder(a.site, s));
    media.append(i);
  } else media.append(placeholder(a.site, s));
  c.append(media);

  const body = el('div', featured ? 'flex min-w-0 flex-col justify-center gap-4 p-6 md:p-8 lg:p-10' : 'flex min-w-0 flex-1 flex-col gap-3 p-5');
  const row = el('div', 'flex items-center gap-2.5');
  row.append(el('span', `rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.badge}`, a.site));
  const d = new Date(a.date);
  if (a.date && !isNaN(d)) {
    const t = el('time', 'text-xs text-zinc-500 dark:text-zinc-400', ago(d));
    t.dateTime = d.toISOString(); t.title = full.format(d); row.append(t);
  }
  body.append(row);
  body.append(el('h2', featured
    ? 'line-clamp-4 font-serif text-2xl font-bold leading-tight tracking-tight transition group-hover:text-indigo-600 md:text-3xl xl:text-4xl dark:group-hover:text-indigo-400'
    : 'line-clamp-3 font-serif text-lg font-bold leading-snug transition group-hover:text-indigo-600 dark:group-hover:text-indigo-400', a.title));
  if (a.summary) body.append(el('p', featured
    ? 'line-clamp-4 text-base leading-relaxed text-zinc-600 dark:text-zinc-400'
    : 'line-clamp-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400', a.summary));
  if (featured) body.append(el('span', 'mt-2 text-sm font-semibold text-indigo-600 dark:text-indigo-400', 'Leer más →'));
  c.append(body);
  return c;
}

function renderArticle(a) {
  $('listing-heading').classList.add('hidden');
  $('search').classList.add('hidden');
  chips.classList.add('hidden');
  grid.className = 'block';
  grid.replaceChildren();

  const page = el('article', 'mx-auto max-w-3xl');
  const back = el('a', 'inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800', '← Volver a noticias');
  back.href = '/';
  page.append(back);

  if (a.image) {
    const image = el('img', 'mt-8 aspect-[16/9] w-full rounded-3xl bg-zinc-200 object-cover dark:bg-zinc-800');
    image.src = a.image;
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.onerror = () => image.remove();
    page.append(image);
  }

  const body = el('div', 'py-8 sm:py-10');
  updateSEO({
    title: `${a.title} — Codebase`,
    description: a.summary || `Lee esta noticia de ${a.site} en Codebase.`,
    url: location.origin + location.pathname + '?article=' + encodeURIComponent(a.url),
    image: a.image,
    type: 'article',
  });
  const metaRow = el('div', 'mb-5 flex flex-wrap items-center gap-3');
  const sourceStyle = SRC[a.site] || DEF;
  metaRow.append(el('span', `rounded-full px-3 py-1 text-sm font-semibold ${sourceStyle.badge}`, a.site));
  const d = new Date(a.date);
  if (a.date && !isNaN(d)) {
    const time = el('time', 'text-sm text-zinc-500 dark:text-zinc-400', full.format(d));
    time.dateTime = d.toISOString();
    metaRow.append(time);
  }
  body.append(metaRow);
  body.append(el('h1', 'font-serif text-3xl font-bold leading-tight tracking-tight sm:text-4xl md:text-5xl', a.title));
  if (a.summary) {
    body.append(el('p', 'mt-6 text-lg leading-relaxed text-zinc-600 dark:text-zinc-300', a.summary));
  }
  body.append(el('p', 'mt-6 border-t border-zinc-200 pt-5 text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400', `Resumen publicado por ${a.site}.`));

  const original = el('a', 'mt-5 inline-flex items-center gap-2 rounded-full bg-zinc-900 px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90 dark:bg-white dark:text-zinc-900', `Ver publicación original en ${a.site} ↗`);
  original.href = a.url;
  original.target = '_blank';
  original.rel = 'noopener noreferrer';
  body.append(original);
  page.append(body);
  grid.append(page);
}

async function loadArticle(url) {
  grid.className = 'block';
  grid.replaceChildren();
  more.classList.add('hidden');
  state.classList.add('hidden');
  $('listing-heading').classList.add('hidden');
  $('search').classList.add('hidden');
  chips.classList.add('hidden');

  try {
    const params = new URLSearchParams({ url });
    const r = await fetch('/api/news/article?' + params);
    if (!r.ok) throw new Error('Article request failed: ' + r.status);
    const data = await r.json();
    renderArticle(data.article);
  } catch {
    showState('📡', 'No se pudo cargar esta noticia', () => loadArticle(url));
    const back = el('a', 'mt-5 inline-block text-sm font-semibold text-indigo-600 hover:underline dark:text-indigo-400', '← Volver a noticias');
    back.href = '/';
    state.append(back);
  }
}

function skeletons(n = 6) {
  for (let i = 0; i < n; i++) {
    const c = el('div', 'animate-pulse overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900');
    const b = el('div', 'space-y-3 p-5');
    b.append(el('div', 'h-4 w-1/3 rounded-full bg-zinc-200 dark:bg-zinc-800'), el('div', 'h-5 w-full rounded bg-zinc-200 dark:bg-zinc-800'), el('div', 'h-5 w-4/5 rounded bg-zinc-200 dark:bg-zinc-800'), el('div', 'h-4 w-2/3 rounded bg-zinc-200 dark:bg-zinc-800'));
    c.append(el('div', 'aspect-[16/10] bg-zinc-200 dark:bg-zinc-800'), b);
    grid.append(c);
  }
}

function showState(icon, msg, retry) {
  state.classList.remove('hidden');
  state.replaceChildren(el('div', 'text-5xl', icon), el('p', 'mt-3 text-zinc-500 dark:text-zinc-400', msg));
  if (retry) {
    const b = el('button', 'mt-5 rounded-full bg-zinc-900 px-6 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 dark:bg-white dark:text-zinc-900', 'Reintentar');
    b.type = 'button'; b.onclick = retry; state.append(b);
  }
}

// ---- загрузка ----
async function load(reset) {
  const my = ++req;
  if (reset) { page = 1; grid.replaceChildren(); more.classList.add('hidden'); meta.textContent = ''; skeletons(); }
  state.classList.add('hidden'); more.disabled = true;
  const u = new URLSearchParams({ page });
  const q = qEl.value.trim();
  if (q) u.set('q', q);
  if (site) u.set('site', site);
  try {
    const r = await fetch('/api/news?' + u);
    if (!r.ok) throw new Error();
    const d = await r.json();
    if (my !== req) return;
    if (reset) grid.replaceChildren();
    d.items.forEach((a, i) => grid.append(card(a, reset && i === 0 && !q)));
    pages = d.pages;
    meta.textContent = d.total ? `${d.total.toLocaleString('es-ES')} noticias` : '';
    if (!grid.children.length) showState('🔍', 'No se encontraron noticias');
    more.classList.toggle('hidden', page >= pages);
  } catch {
    if (my !== req) return;
    if (reset) grid.replaceChildren();
    showState('📡', 'No se pudieron cargar las noticias', () => load(reset));
  } finally { if (my === req) more.disabled = false; }
}

// ---- URL ----
function syncUrl() {
  const u = new URLSearchParams();
  if (qEl.value.trim()) u.set('q', qEl.value.trim());
  if (site) u.set('site', site);
  history.replaceState(null, '', u.toString() ? '?' + u : location.pathname);
}
function setSite(s) {
  site = s;
  chips.querySelectorAll('button').forEach((b) => {
    const on = b.dataset.site === s;
    b.classList.remove(...CHIP_ON, ...CHIP_OFF);
    b.classList.add(...(on ? CHIP_ON : CHIP_OFF));
    b.setAttribute('aria-pressed', on);
  });
}
function addChip(label, value) {
  const b = el('button', 'shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition', label);
  b.type = 'button'; b.dataset.site = value;
  b.onclick = () => { setSite(value); syncUrl(); load(true); };
  chips.append(b);
}

// ---- события ----
qEl.addEventListener('input', () => {
  const has = !!qEl.value;
  clearBtn.classList.toggle('hidden', !has); clearBtn.classList.toggle('grid', has);
  kbd.classList.toggle('sm:block', !has);
  clearTimeout(timer);
  timer = setTimeout(() => { syncUrl(); load(true); }, 400);
});
clearBtn.onclick = () => { qEl.value = ''; qEl.dispatchEvent(new Event('input')); qEl.focus(); };
more.onclick = () => { page++; load(false); };
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); qEl.focus(); }
  if (e.key === 'Escape' && document.activeElement === qEl) qEl.blur();
});
// автоподгрузка при прокрутке
new IntersectionObserver((e) => {
  if (e[0].isIntersecting && !more.disabled && !more.classList.contains('hidden')) more.click();
}, { rootMargin: '400px' }).observe(more);
// кнопка «наверх»
addEventListener('scroll', () => {
  const on = scrollY > 700;
  topBtn.classList.toggle('opacity-0', !on); topBtn.classList.toggle('pointer-events-none', !on);
  topBtn.classList.toggle('translate-y-4', !on);
}, { passive: true });
topBtn.onclick = () => scrollTo({ top: 0 });

// ---- старт ----
(async () => {
  const p = new URLSearchParams(location.search);
  qEl.value = p.get('q') || '';
  if (qEl.value) qEl.dispatchEvent(new Event('input'));
  addChip('Todas', '');
  try {
    const d = await (await fetch('/api/sites')).json();
    d.sites.forEach((s) => addChip(s, s));
    if (d.sites.includes(p.get('site'))) site = p.get('site');
  } catch {}
  setSite(site);
  const articleUrl = p.get('article');
  if (articleUrl) {
    await loadArticle(articleUrl);
    return;
  }
  load(true);
})();
