'use strict';
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const { XMLParser } = require('fast-xml-parser');
const path = require('path');
const fs = require('fs');

const PORT = Number(process.env.PORT) || 80;
const TTL = (Number(process.env.CACHE_TTL) || 300) * 1000;
const PER_PAGE = 12;
const INDEX_HTML = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');

// Бесплатные RSS-ленты на испанском. Добавляйте свои сюда.
const FEEDS = {
  'BBC Mundo': 'https://feeds.bbci.co.uk/mundo/rss.xml',
  'El País': 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada',
  'DW Español': 'https://rss.dw.com/xml/rss-sp-all',
  'elDiario.es': 'https://www.eldiario.es/rss/',
  '20minutos': 'https://www.20minutos.es/rss/',
};

const parser = new XMLParser({ processEntities: false, ignoreAttributes: false, attributeNamePrefix: '@_', trimValues: true });
const arr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const txt = (v) => (v == null ? '' : typeof v === 'object' ? String(v['#text'] ?? '') : String(v));
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);
const clean = (h) => h.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[c]);
const escapeXml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[c]);

function pickImage(it) {
  for (const k of ['media:content', 'media:thumbnail']) {
    for (const m of arr(it[k])) { const u = safeUrl(m && m['@_url']); if (u) return u; }
  }
  for (const e of arr(it.enclosure)) {
    if (e && /image/i.test(e['@_type'] || '')) { const u = safeUrl(e['@_url']); if (u) return u; }
  }
  const m = /<img[^>]+src=["']([^"']+)/i.exec(txt(it['content:encoded']) + txt(it.description));
  return m ? safeUrl(m[1]) : null;
}

// ---- кеш лент: TTL + дедупликация + stale-if-error ----
const cache = new Map();
const inflight = new Map();
async function loadFeed(name) {
  const hit = cache.get(name);
  if (hit && hit.exp > Date.now()) return hit.items;
  if (inflight.has(name)) return inflight.get(name);
  const p = (async () => {
    let timeout;
    const controller = new AbortController();
    const timedOut = new Promise((_, reject) => {
      timeout = setTimeout(() => {
        controller.abort();
        reject(new Error('feed timeout'));
      }, 8000);
    });
    try {
      return await Promise.race([
        (async () => {
          const r = await fetch(FEEDS[name], {
            signal: controller.signal,
            headers: { 'user-agent': 'Mozilla/5.0 (compatible; NewsSite/1.1)', accept: 'application/rss+xml, application/xml, text/xml' },
          });
          if (!r.ok) throw new Error('upstream ' + r.status);
          const xml = parser.parse(await r.text());
          const items = arr(xml?.rss?.channel?.item).map((it) => {
            const d = new Date(txt(it.pubDate) || txt(it['dc:date']));
            const url = safeUrl(txt(it.link).trim());
            return {
              id: url,
              title: clean(txt(it.title)),
              summary: clean(txt(it.description)).slice(0, 900),
              url,
              image: pickImage(it),
              site: name,
              date: isNaN(d) ? '' : d.toISOString(),
            };
          }).filter((a) => a.url && a.title);
          cache.set(name, { items, exp: Date.now() + TTL });
          return items;
        })(),
        timedOut,
      ]);
    } catch (e) {
      if (hit) return hit.items; // отдаём устаревшее, если источник упал
      throw e;
    } finally {
      clearTimeout(timeout);
      inflight.delete(name);
    }
  })();
  inflight.set(name, p);
  return p;
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
  referrerPolicy: { policy: 'no-referrer' },
}));
app.use(compression());

app.get('/healthz', (_req, res) => res.json({ ok: true }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));

app.get('/api/news', async (req, res) => {
  const page = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), 200);
  const q = String(req.query.q || '').trim().slice(0, 100).toLowerCase();
  const site = String(req.query.site || '').trim();
  const names = site && FEEDS[site] ? [site] : Object.keys(FEEDS);

  const results = await Promise.allSettled(names.map(loadFeed));
  const ok = results.filter((r) => r.status === 'fulfilled');
  if (!ok.length) {
    console.error('all feeds failed');
    return res.status(502).json({ error: 'Las fuentes de noticias no están disponibles' });
  }
  const seen = new Set();
  let items = ok.flatMap((r) => r.value)
    .filter((a) => !seen.has(a.url) && seen.add(a.url))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  if (q) items = items.filter((a) => (a.title + ' ' + a.summary).toLowerCase().includes(q));

  res.set('Cache-Control', 'public, max-age=60');
  res.json({
    page,
    total: items.length,
    pages: Math.ceil(items.length / PER_PAGE),
    items: items.slice((page - 1) * PER_PAGE, page * PER_PAGE),
  });
});

app.get('/api/news/article', async (req, res) => {
  const url = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!safeUrl(url)) return res.status(400).json({ error: 'Invalid article URL' });

  const results = await Promise.allSettled(Object.keys(FEEDS).map(loadFeed));
  const article = results
    .filter((r) => r.status === 'fulfilled')
    .flatMap((r) => r.value)
    .find((item) => item.url === url);

  if (!article) return res.status(404).json({ error: 'Article not found' });
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ article });
});

app.get('/api/sites', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=3600');
  res.json({ sites: Object.keys(FEEDS) });
});

app.get('/robots.txt', (req, res) => {
  const origin = `${req.protocol}://${req.get('host')}`;
  res.type('text/plain').send(`User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`);
});

app.get('/sitemap.xml', async (req, res) => {
  const results = await Promise.allSettled(Object.keys(FEEDS).map(loadFeed));
  const successful = results.filter((r) => r.status === 'fulfilled');
  if (!successful.length) return res.status(502).type('text/plain').send('News feeds unavailable');

  const origin = `${req.protocol}://${req.get('host')}`;
  const entries = new Map();
  const home = new URL('/', origin).href;
  entries.set(home, '');
  for (const article of successful.flatMap((r) => r.value)) {
    const url = new URL('/', origin);
    url.searchParams.set('article', article.url);
    entries.set(url.href, article.date && !isNaN(new Date(article.date)) ? new Date(article.date).toISOString() : '');
  }
  const urls = Array.from(entries, ([url, date]) =>
    `<url><loc>${escapeXml(url)}</loc>${date ? `<lastmod>${date}</lastmod>` : ''}</url>`).join('');
  res.set('Cache-Control', 'public, max-age=300');
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`);
});

app.get('/', async (req, res, next) => {
  const url = typeof req.query.article === 'string' ? req.query.article.trim() : '';
  if (!url) {
    const origin = `${req.protocol}://${req.get('host')}`;
    const canonical = new URL('/', origin).href;
    const structuredData = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Codebase',
      alternateName: 'Codebase — Noticias en español',
      url: canonical,
      inLanguage: 'es',
      potentialAction: {
        '@type': 'SearchAction',
        target: `${canonical}?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    }).replace(/</g, '\\u003c');
    const tags = `<link rel="canonical" href="${escapeHtml(canonical)}"><meta property="og:url" content="${escapeHtml(canonical)}"><script type="application/ld+json">${structuredData}</script>`;
    return res.type('html').send(INDEX_HTML.replace('</head>', `${tags}\n</head>`));
  }
  if (!safeUrl(url)) return next();

  const results = await Promise.allSettled(Object.keys(FEEDS).map(loadFeed));
  const article = results
    .filter((r) => r.status === 'fulfilled')
    .flatMap((r) => r.value)
    .find((item) => item.url === url);
  if (!article) return next();

  const title = `${article.title} — Codebase`;
  const description = article.summary || `Lee esta noticia de ${article.site} en Codebase.`;
  const origin = `${req.protocol}://${req.get('host')}`;
  const canonical = new URL('/', origin);
  canonical.searchParams.set('article', article.url);
  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);
  const safeCanonical = escapeHtml(canonical.href);
  const safeImage = safeUrl(article.image);
  let html = INDEX_HTML
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${safeTitle}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${safeDescription}">`)
    .replace(/<meta property="og:type" content="[^"]*">/, '<meta property="og:type" content="article">')
    .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${safeTitle}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${safeDescription}">`)
    .replace(/<meta name="twitter:title" content="[^"]*">/, `<meta name="twitter:title" content="${safeTitle}">`)
    .replace(/<meta name="twitter:description" content="[^"]*">/, `<meta name="twitter:description" content="${safeDescription}">`)
    .replace(/<meta name="twitter:card" content="[^"]*">/, `<meta name="twitter:card" content="${safeImage ? 'summary_large_image' : 'summary'}">`)
    .replace(/id="listing-heading"[^>]*>/, 'id="listing-heading" hidden>')
    .replace(/id="section-topline"[^>]*>/, 'id="section-topline" hidden>')
    .replace(/id="nav-shell"[^>]*>/, 'id="nav-shell" hidden>')
    .replace(/id="search-form"[^>]*>/, 'id="search-form" class="search-bar" role="search" hidden')
    .replace(/<p id="site-intro"[^>]*>[\s\S]*?<\/p>/, '<p id="site-intro" hidden></p>')
    .replace(/<section id="grid" class="news-grid" aria-live="polite"><\/section>/, '<section id="grid" class="news-grid article-grid" aria-live="polite"></section>');

  const socialTags = [
    `<link rel="canonical" href="${safeCanonical}">`,
    `<meta property="og:url" content="${safeCanonical}">`,
    safeImage ? `<meta property="og:image" content="${escapeHtml(safeImage)}">` : '',
    safeImage ? `<meta name="twitter:image" content="${escapeHtml(safeImage)}">` : '',
  ].filter(Boolean).join('\n');
  const structuredData = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    description,
    url: canonical.href,
    inLanguage: 'es',
    isPartOf: { '@type': 'WebSite', name: 'Codebase', url: origin },
  }).replace(/</g, '\\u003c');
  html = html.replace('</head>', `${socialTags}\n<script type="application/ld+json">${structuredData}</script>\n</head>`);

  const image = safeImage
    ? `<img src="${escapeHtml(safeImage)}" alt="" class="article-image" referrerpolicy="no-referrer">`
    : '';
  const summary = article.summary
    ? `<p class="article-deck">${escapeHtml(article.summary)}</p>`
    : '';
  const body = `<article class="article-page"><a href="/" class="back-link">Volver a titulares</a><header class="article-header"><div class="article-byline"><span class="source-label">${escapeHtml(article.site)}</span>${article.date ? `<time>${escapeHtml(article.date)}</time>` : ''}</div><h1>${escapeHtml(article.title)}</h1></header>${image}<div class="article-body">${summary || '<p class="article-deck">El medio original no incluyó un extracto para esta noticia.</p>'}<p class="article-note">Este es el extracto disponible en el canal RSS de ${escapeHtml(article.site)}. El artículo completo se encuentra en la publicación original.</p><div class="article-actions"><a href="${escapeHtml(article.url)}" target="_blank" rel="noopener noreferrer" class="original-link">Leer el artículo completo en ${escapeHtml(article.site)} <span aria-hidden="true">↗</span></a></div></div></article>`;
  html = html.replace('<section id="grid" class="news-grid article-grid" aria-live="polite"></section>', `<section id="grid" class="news-grid article-grid" aria-live="polite">${body}</section>`);
  res.type('html').send(html);
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h', index: 'index.html' }));
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'Internal error' }); });

const server = app.listen(PORT, () => console.log(`Listening on :${PORT}`));
const stop = () => server.close(() => process.exit(0));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
