'use strict';

const $ = (id) => document.getElementById(id);
const grid = $('grid');
const state = $('state');
const more = $('more');
const meta = $('meta');
const qEl = $('q');
const chips = $('chips');
const savedToggle = $('saved-toggle');
const STORAGE_KEY = 'codebase.saved.v1';

let page = 1;
let pages = 1;
let requestId = 0;
let timer;
let site = '';
let savedOnly = false;
let savedItems = readSaved();

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function readSaved() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(stored)
      ? stored.filter((item) => item && typeof item.url === 'string' && typeof item.title === 'string').slice(0, 100)
      : [];
  } catch {
    return [];
  }
}

function persistSaved() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(savedItems));
    return true;
  } catch {
    meta.textContent = 'No se pudieron guardar los cambios en este navegador.';
    return false;
  }
}

function updateSavedCount() {
  $('saved-count').textContent = savedItems.length.toLocaleString('es-ES');
  savedToggle.setAttribute('aria-pressed', String(savedOnly));
  savedToggle.classList.toggle('active', savedOnly);
}

function isSaved(url) {
  return savedItems.some((item) => item.url === url);
}

function toggleSaved(article, button) {
  const previous = savedItems;
  if (isSaved(article.url)) {
    savedItems = savedItems.filter((item) => item.url !== article.url);
  } else {
    savedItems = [article, ...savedItems].slice(0, 100);
  }
  if (!persistSaved()) {
    savedItems = previous;
    updateSavedCount();
    return;
  }
  updateSavedCount();
  if (button) {
    const saved = isSaved(article.url);
    button.setAttribute('aria-pressed', String(saved));
    button.setAttribute('aria-label', saved ? 'Quitar de guardados' : 'Guardar para después');
    button.title = saved ? 'Quitar de guardados' : 'Guardar para después';
    button.querySelector('.save-icon').textContent = saved ? '★' : '☆';
    button.querySelector('.save-label').textContent = saved ? 'Guardado' : 'Guardar';
  }
  if (savedOnly) renderSaved();
  else meta.textContent = isSaved(article.url) ? 'Guardado para leer después.' : 'Quitado de tus guardados.';
}

const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
const fullDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeStyle: 'short' });
const shortDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const updatedDate = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });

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
  return el('div', 'image-placeholder', (source || 'C').charAt(0));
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

function saveButton(article, className = 'save-button') {
  const button = el('button', className);
  const saved = isSaved(article.url);
  button.type = 'button';
  button.setAttribute('aria-pressed', String(saved));
  button.setAttribute('aria-label', saved ? 'Quitar de guardados' : 'Guardar para después');
  button.title = saved ? 'Quitar de guardados' : 'Guardar para después';
  button.append(el('span', 'save-icon', saved ? '★' : '☆'), el('span', 'save-label', saved ? 'Guardado' : 'Guardar'));
  button.addEventListener('click', () => toggleSaved(article, button));
  return button;
}

function card(article, index) {
  const kind = index === 0 ? 'featured' : index < 3 ? 'secondary' : 'standard';
  const cardNode = el('article', `story-card ${kind}`);
  const storyUrl = '/?article=' + encodeURIComponent(article.url);
  const mediaLink = el('a', 'story-media');
  mediaLink.href = storyUrl;

  if (article.image) {
    const image = el('img');
    image.src = article.image;
    image.alt = '';
    image.loading = index === 0 ? 'eager' : 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.onerror = () => image.replaceWith(placeholder(article.site));
    mediaLink.append(image);
  } else {
    mediaLink.append(placeholder(article.site));
  }
  cardNode.append(mediaLink);

  const copy = el('div', 'story-copy');
  const kicker = el('div', 'story-kicker');
  kicker.append(el('span', 'source-label', article.site || 'Fuente'));
  const date = new Date(article.date);
  if (article.date && !isNaN(date)) {
    const time = el('time', '', ago(date));
    time.dateTime = date.toISOString();
    time.title = fullDate.format(date);
    kicker.append(time);
  }
  copy.append(kicker);

  const title = el('h3');
  const titleLink = el('a', '', article.title);
  titleLink.href = storyUrl;
  title.append(titleLink);
  copy.append(title);
  if (article.summary) copy.append(el('p', 'story-summary', article.summary));

  const actions = el('div', 'story-actions');
  const readLink = el('a', 'story-read', 'Ver historia');
  readLink.href = storyUrl;
  readLink.append(el('span', '', '↗'));
  actions.append(readLink, saveButton(article));
  copy.append(actions);
  cardNode.append(copy);
  return cardNode;
}

function renderCards(items, clear = true) {
  const startIndex = clear ? 0 : grid.children.length;
  if (clear) grid.replaceChildren();
  items.forEach((article, index) => grid.append(card(article, startIndex + index)));
  if (!grid.children.length) {
    showState(savedOnly ? 'Guarda historias con la estrella y aparecerán aquí.' : 'Prueba otra búsqueda o elige otro medio.');
  }
}

function renderArticle(article) {
  $('listing-heading').hidden = true;
  $('section-topline').hidden = true;
  $('site-intro').hidden = true;
  $('search-form').hidden = true;
  $('nav-shell').hidden = true;
  state.hidden = true;
  more.hidden = true;
  grid.className = 'news-grid article-grid';
  grid.replaceChildren();

  const pageNode = el('article', 'article-page');
  const back = el('a', 'back-link', 'Volver a titulares');
  back.href = '/';
  pageNode.append(back);

  const header = el('header', 'article-header');
  const sourceRow = el('div', 'article-byline');
  sourceRow.append(el('span', 'source-label', article.site || 'Fuente'));
  const date = new Date(article.date);
  if (article.date && !isNaN(date)) {
    const time = el('time', '', fullDate.format(date));
    time.dateTime = date.toISOString();
    sourceRow.append(time);
  }
  header.append(sourceRow, el('h1', '', article.title));
  pageNode.append(header);

  if (article.image) {
    const image = el('img', 'article-image');
    image.src = article.image;
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.onerror = () => image.remove();
    pageNode.append(image);
  }

  const body = el('div', 'article-body');
  body.append(el('p', 'article-deck', article.summary || 'El medio original no incluyó un extracto para esta noticia.'));
  body.append(el('p', 'article-note', `Este es el extracto disponible en el canal RSS de ${article.site}. El artículo completo se encuentra en la publicación original.`));

  const actions = el('div', 'article-actions');
  const original = el('a', 'original-link', `Leer el artículo completo en ${article.site}`);
  original.href = article.url;
  original.target = '_blank';
  original.rel = 'noopener noreferrer';
  original.append(el('span', '', '↗'));
  actions.append(original, saveButton(article, 'save-button article-save'));
  const share = el('button', 'share-button', 'Compartir');
  share.type = 'button';
  share.addEventListener('click', () => shareArticle(article));
  actions.append(share);
  body.append(actions);
  pageNode.append(body);
  grid.append(pageNode);

  updateSEO({
    title: `${article.title} — Codebase`,
    description: article.summary || `Lee la noticia original de ${article.site} en Codebase.`,
    url: location.origin + location.pathname + '?article=' + encodeURIComponent(article.url),
    image: article.image,
    type: 'article',
  });
}

async function shareArticle(article) {
  const url = location.href;
  try {
    if (navigator.share) {
      await navigator.share({ title: article.title, url });
    } else {
      await navigator.clipboard.writeText(url);
      meta.textContent = 'Enlace copiado.';
    }
  } catch (error) {
    if (error && error.name !== 'AbortError') meta.textContent = 'No se pudo compartir el enlace.';
  }
}

function showState(message, retry) {
  state.hidden = false;
  state.replaceChildren(el('strong', '', 'Sin resultados'), el('p', '', message));
  if (retry) {
    const button = el('button', 'retry-button', 'Reintentar');
    button.type = 'button';
    button.onclick = retry;
    state.append(button);
  }
}

function skeletons(count = 6) {
  grid.replaceChildren();
  for (let i = 0; i < count; i++) {
    const node = el('div', `skeleton${i === 0 ? ' featured' : ''}`);
    node.append(el('div', 'skeleton-media'), el('div', 'skeleton-line'));
    node.append(el('div', 'skeleton-line title'), el('div', 'skeleton-line short'));
    grid.append(node);
  }
}

function filterSaved() {
  const query = qEl.value.trim().toLowerCase();
  return savedItems.filter((article) => {
    const matchesSite = !site || article.site === site;
    const matchesQuery = !query || `${article.title} ${article.summary || ''} ${article.site || ''}`.toLowerCase().includes(query);
    return matchesSite && matchesQuery;
  });
}

function renderSaved() {
  page = 1;
  pages = 1;
  state.hidden = true;
  more.hidden = true;
  $('section-title').textContent = 'Tus historias guardadas';
  meta.textContent = `${savedItems.length} guardadas en este navegador`;
  renderCards(filterSaved());
}

async function load(reset) {
  if (savedOnly) {
    requestId++;
    renderSaved();
    return;
  }
  const currentRequest = ++requestId;
  if (reset) {
    page = 1;
    page = 1;
    more.hidden = true;
    meta.textContent = 'Buscando historias recientes…';
    skeletons();
  }
  state.hidden = true;
  more.disabled = true;

  const params = new URLSearchParams({ page });
  const query = qEl.value.trim();
  if (query) params.set('q', query);
  if (site) params.set('site', site);

  try {
    const response = await fetch('/api/news?' + params, { signal: AbortSignal.timeout(12000), cache: 'no-store' });
    if (!response.ok) throw new Error('No se pudieron cargar las fuentes.');
    const data = await response.json();
    if (currentRequest !== requestId) return;
    renderCards(data.items, reset);
    pages = data.pages;
    meta.textContent = `${data.total.toLocaleString('es-ES')} historias · consultado a las ${updatedDate.format(new Date())}`;
    if (!grid.children.length) showState('No encontramos resultados. Prueba otra búsqueda o fuente.');
    more.hidden = page >= pages;
  } catch {
    if (currentRequest !== requestId) return;
    if (reset) grid.replaceChildren();
    showState('No se pudieron cargar las noticias. Comprueba tu conexión e inténtalo de nuevo.', () => load(reset));
    meta.textContent = 'Fuentes temporalmente no disponibles';
  } finally {
    if (currentRequest === requestId) more.disabled = false;
  }
}

function syncUrl() {
  const params = new URLSearchParams();
  if (qEl.value.trim()) params.set('q', qEl.value.trim());
  if (site) params.set('site', site);
  if (savedOnly) params.set('saved', '1');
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
  button.setAttribute('aria-pressed', 'false');
  button.onclick = () => {
    setSite(value);
    syncUrl();
    load(true);
  };
  chips.append(button);
}

$('theme').addEventListener('click', () => {
  const dark = document.documentElement.classList.toggle('dark');
  try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch {}
});

$('search-form').addEventListener('submit', (event) => event.preventDefault());
qEl.addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    syncUrl();
    load(true);
  }, 350);
});

$('clear').addEventListener('click', () => {
  qEl.value = '';
  qEl.dispatchEvent(new Event('input'));
  qEl.focus();
});

savedToggle.addEventListener('click', () => {
  savedOnly = !savedOnly;
  $('section-title').textContent = savedOnly ? 'Tus historias guardadas' : 'Últimas historias';
  syncUrl();
  updateSavedCount();
  load(true);
});

$('refresh').addEventListener('click', () => load(true));
$('layout-toggle').addEventListener('click', (event) => {
  const isList = grid.classList.toggle('list-view');
  const button = event.currentTarget;
  button.setAttribute('aria-pressed', String(isList));
  button.querySelector('span').textContent = isList ? 'Lista' : 'Cuadrícula';
});

more.addEventListener('click', () => {
  page++;
  load(false);
});

document.addEventListener('keydown', (event) => {
  if (event.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
    event.preventDefault();
    qEl.focus();
  }
  if (event.key === 'Escape') qEl.blur();
});

addEventListener('scroll', () => $('top').classList.toggle('visible', scrollY > 700), { passive: true });
$('top').addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));

(async () => {
  const params = new URLSearchParams(location.search);
  qEl.value = params.get('q') || '';
  addChip('Todos los medios', '');
  try {
    const response = await fetch('/api/sites');
    if (!response.ok) throw new Error('No se pudieron cargar las fuentes.');
    const data = await response.json();
    data.sites.forEach((source) => addChip(source, source));
    $('source-count').firstChild.nodeValue = String(data.sites.length).padStart(2, '0');
  } catch {
    meta.textContent = 'No se pudieron cargar los filtros de fuentes.';
  }

  if (params.get('site')) site = params.get('site');
  savedOnly = params.get('saved') === '1';
  setSite(site);
  updateSavedCount();
  if (savedOnly) $('section-title').textContent = 'Tus historias guardadas';

  const articleUrl = params.get('article');
  if (articleUrl) {
    $('listing-heading').hidden = true;
    $('section-topline').hidden = true;
    $('site-intro').hidden = true;
    $('search-form').hidden = true;
    $('nav-shell').hidden = true;
    try {
      const response = await fetch('/api/news/article?' + new URLSearchParams({ url: articleUrl }));
      if (!response.ok) throw new Error('No se pudo cargar esta noticia.');
      const data = await response.json();
      renderArticle(data.article);
    } catch {
      showState('No se pudo cargar el extracto. Puedes abrir el artículo completo en el medio que lo publicó.', () => location.reload());
    }
  } else {
    load(true);
  }
})();
