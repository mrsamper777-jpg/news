'use strict';

const $ = (id) => document.getElementById(id);
const grid = $('grid');
const state = $('state');
const more = $('more');
const meta = $('meta');
const qEl = $('q');
const chips = $('chips');
const clearBtn = $('clear');
const topBtn = $('top');

let page = 1;
let pages = 1;
let requestId = 0;
let timer;
let site = '';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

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
  if (image) {
    let ogImage = document.querySelector('meta[property="og:image"]');
    if (!ogImage) {
      ogImage = el('meta');
      ogImage.setAttribute('property', 'og:image');
      document.head.append(ogImage);
    }
    ogImage.content = image;
  }
}

$('theme').addEventListener('click', () => {
  const dark = document.documentElement.classList.toggle('dark');
  try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch {}
});

const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
const fullDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeStyle: 'short' });
const shortDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

function ago(date) {
  const seconds = Math.round((date - Date.now()) / 1000);
  const absolute = Math.abs(seconds);
  if (absolute < 60) return 'ahora';
  if (absolute < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
  if (absolute < 86400) return rtf.format(Math.round(seconds / 3600), 'hour');
  if (absolute < 604800) return rtf.format(Math.round(seconds / 86400), 'day');
  return shortDate.format(date);
}

function placeholder(source) {
  const node = el('div', 'image-placeholder', (source || 'C').charAt(0));
  return node;
}

function card(article, kind) {
  const cardNode = el('a', `story-card ${kind}`);
  cardNode.href = '/?article=' + encodeURIComponent(article.url);

  const media = el('div', 'story-media');
  if (article.image) {
    const image = el('img');
    image.src = article.image;
    image.alt = '';
    image.loading = kind === 'featured' ? 'eager' : 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.onerror = () => image.replaceWith(placeholder(article.site));
    media.append(image);
  } else {
    media.append(placeholder(article.site));
  }
  cardNode.append(media);

  const copy = el('div', 'story-copy');
  const kicker = el('div', 'story-kicker', article.site);
  const date = new Date(article.date);
  if (article.date && !isNaN(date)) {
    const time = el('time', '', ago(date));
    time.dateTime = date.toISOString();
    time.title = fullDate.format(date);
    kicker.append(time);
  }
  copy.append(kicker);
  copy.append(el('h2', '', article.title));
  if (article.summary) copy.append(el('p', 'story-summary', article.summary));
  cardNode.append(copy);
  return cardNode;
}

function renderArticle(article) {
  $('listing-heading').hidden = true;
  $('search').classList.remove('open');
  chips.hidden = true;
  grid.className = 'news-grid';
  grid.replaceChildren();
  more.hidden = true;

  const pageNode = el('article', 'article-page');
  const back = el('a', 'back-link', 'Volver a noticias');
  back.href = '/';
  pageNode.append(back);

  if (article.image) {
    const image = el('img', 'article-image');
    image.src = article.image;
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.onerror = () => image.remove();
    pageNode.append(image);
  }

  const header = el('header', 'article-header');
  const sourceRow = el('div', 'article-byline');
  sourceRow.append(el('strong', '', article.site));
  const date = new Date(article.date);
  if (article.date && !isNaN(date)) {
    const time = el('time', '', fullDate.format(date));
    time.dateTime = date.toISOString();
    sourceRow.append(time);
  }
  header.append(sourceRow);
  header.append(el('h1', '', article.title));
  if (article.summary) header.append(el('p', 'article-deck', article.summary));
  pageNode.append(header);

  const body = el('div', 'article-body');
  body.append(el('p', '', `Resumen publicado por ${article.site}.`));
  const original = el('a', 'original-link', `Leer la publicación original en ${article.site}`);
  original.href = article.url;
  original.target = '_blank';
  original.rel = 'noopener noreferrer';
  body.append(original);
  pageNode.append(body);
  grid.append(pageNode);

  updateSEO({
    title: `${article.title} — Codebase`,
    description: article.summary || `Lee esta noticia de ${article.site} en Codebase.`,
    url: location.origin + location.pathname + '?article=' + encodeURIComponent(article.url),
    image: article.image,
    type: 'article',
  });
}

async function loadArticle(url) {
  grid.className = 'news-grid';
  grid.replaceChildren();
  more.hidden = true;
  state.hidden = true;
  $('listing-heading').hidden = true;
  $('search').classList.remove('open');
  chips.hidden = true;

  try {
    const response = await fetch('/api/news/article?' + new URLSearchParams({ url }));
    if (!response.ok) throw new Error();
    const data = await response.json();
    renderArticle(data.article);
  } catch {
    showState('No se pudo cargar esta noticia', () => loadArticle(url));
  }
}

function skeletons(count = 6) {
  for (let i = 0; i < count; i++) {
    const node = el('div', `skeleton${i === 0 ? ' featured' : ''}`);
    node.append(el('div', 'sk-media'));
    node.append(el('div', 'sk-line'));
    node.append(el('div', 'sk-line title'));
    node.append(el('div', 'sk-line short'));
    grid.append(node);
  }
}

function showState(message, retry) {
  state.hidden = false;
  state.replaceChildren(el('strong', '', 'Sin resultados'), el('p', '', message));
  if (retry) {
    const button = el('button', '', 'Reintentar');
    button.type = 'button';
    button.onclick = retry;
    state.append(button);
  }
}

async function load(reset) {
  const currentRequest = ++requestId;
  if (reset) {
    page = 1;
    grid.replaceChildren();
    more.hidden = true;
    meta.textContent = '';
    skeletons();
  }
  state.hidden = true;
  more.disabled = true;

  const params = new URLSearchParams({ page });
  const query = qEl.value.trim();
  if (query) params.set('q', query);
  if (site) params.set('site', site);

  try {
    const response = await fetch('/api/news?' + params, { signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (currentRequest !== requestId) return;
    if (reset) grid.replaceChildren();
    data.items.forEach((article, index) => {
      let kind = 'standard';
      if (reset && index === 0) kind = 'featured';
      else if (reset && (index === 1 || index === 2)) kind = 'side';
      grid.append(card(article, kind));
    });
    pages = data.pages;
    meta.textContent = data.total ? `${data.total.toLocaleString('es-ES')} historias` : '';
    if (!grid.children.length) showState('No se encontraron noticias.');
    more.hidden = page >= pages;
  } catch {
    if (currentRequest !== requestId) return;
    if (reset) grid.replaceChildren();
    showState('No se pudieron cargar las noticias.', () => load(reset));
  } finally {
    if (currentRequest === requestId) more.disabled = false;
  }
}

function syncUrl() {
  const params = new URLSearchParams();
  if (qEl.value.trim()) params.set('q', qEl.value.trim());
  if (site) params.set('site', site);
  history.replaceState(null, '', params.toString() ? '?' + params : location.pathname);
}

function setSite(value) {
  site = value;
  chips.querySelectorAll('button').forEach((button) => {
    const active = button.dataset.site === value;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function addChip(label, value) {
  const button = el('button', 'source-chip', label);
  button.type = 'button';
  button.dataset.site = value;
  button.onclick = () => {
    setSite(value);
    syncUrl();
    load(true);
  };
  chips.append(button);
}

$('search-toggle').addEventListener('click', () => {
  const panel = $('search');
  panel.classList.toggle('open');
  panel.setAttribute('aria-hidden', String(!panel.classList.contains('open')));
  if (panel.classList.contains('open')) qEl.focus();
});

qEl.addEventListener('input', () => {
  clearBtn.textContent = qEl.value ? 'Borrar' : 'Cancelar';
  clearTimeout(timer);
  timer = setTimeout(() => {
    syncUrl();
    load(true);
  }, 400);
});

clearBtn.addEventListener('click', () => {
  if (qEl.value) {
    qEl.value = '';
    qEl.dispatchEvent(new Event('input'));
  } else {
    $('search').classList.remove('open');
  }
  qEl.focus();
});

more.addEventListener('click', () => {
  page++;
  load(false);
});

document.addEventListener('keydown', (event) => {
  if (event.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
    event.preventDefault();
    $('search').classList.add('open');
    qEl.focus();
  }
  if (event.key === 'Escape') {
    $('search').classList.remove('open');
    qEl.blur();
  }
});

new IntersectionObserver((entries) => {
  if (entries[0].isIntersecting && !more.disabled && !more.hidden) more.click();
}, { rootMargin: '400px' }).observe(more);

addEventListener('scroll', () => topBtn.classList.toggle('visible', scrollY > 700), { passive: true });
topBtn.addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));

(async () => {
  const params = new URLSearchParams(location.search);
  qEl.value = params.get('q') || '';
  addChip('Todas', '');
  try {
    const data = await (await fetch('/api/sites')).json();
    data.sites.forEach((source) => addChip(source, source));
  } catch {}

  if (params.get('site')) site = params.get('site');
  setSite(site);
  const articleUrl = params.get('article');
  if (articleUrl) {
    await loadArticle(articleUrl);
  } else {
    load(true);
  }
})();
