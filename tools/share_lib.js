'use strict';
// share_lib.js v1.1.0 c1.1.0
// Pure helpers for the weekly share pages (s/NN/index.html) and their cards (assets/og/semana-NN.png).
// Used by tools/make_og_week.js and by the tests. No file or network access here.
const crypto = require('crypto');

const BASE = 'https://calakmul5.github.io/fourth-and-beers/';
const SITE = 'Fourth and Beers Tribune';
const DEFAULT_TITLE = 'Fourth and Beers Tribune';
const DEFAULT_DESC = 'La quiniela más grande del mundo. Información que nadie pidió.';
const DEFAULT_IMAGE = BASE + 'assets/og-card.png?v=2';
// Bump when the card design changes, so every week is redrawn.
const CARD_VERSION = 1;
const THEMES = ['muertos', 'gracias', 'panteon'];
// The EXTRA editions (editions/extra-KEY.json): their share page is s/KEY/ and their card assets/og/extra-KEY.png.
const EXTRAS = { survivor: { tema: 'panteon', titulo: 'Survivor: el Panteón', kicker: 'EXTRA' } };

function pad2(n) { return String(n).padStart(2, '0'); }

// Escapes text for HTML text and double or single quoted attributes. UTF-8 (curly apostrophes, accents) stays as is.
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// What the card and the share page show for an edition (data.json shape, editions/semana-NN.json).
function source(d) {
  const t = (d && d.tribune) || {}, p = t.portada, e = t.edicion;
  const portada = p && String(p.titulo || '').trim() ? { titulo: String(p.titulo).trim(), texto: String(p.texto || '').trim() } : null;
  const tema = e && THEMES.indexOf(e.tema) >= 0 ? e.tema : '';
  return { week: Number(d.week), portada, tema, edicion: e && e.titulo ? String(e.titulo).trim() : '' };
}

// What the card and the share page show for an EXTRA (editions/extra-KEY.json). The theme is the EXTRA's own unless its Edición names a known one.
function sourceExtra(key, d) {
  const base = source(Object.assign({ week: 0 }, d));
  base.extra = key;
  base.week = Number(d && d.survivor && d.survivor.decidedWeek) || 0;
  if (!base.tema) base.tema = EXTRAS[key].tema;
  return base;
}

function hashOf(src) {
  const j = JSON.stringify(src.extra ? [CARD_VERSION, src.extra, src.week, src.portada, src.tema, src.edicion] : [CARD_VERSION, src.week, src.portada, src.tema, src.edicion]);
  return crypto.createHash('sha1').update(j).digest('hex');
}

// An edition is a week number or an EXTRA key.
function slugOf(x) { return typeof x === 'string' ? x : pad2(x); }
function pageUrl(week) { return BASE + 's/' + slugOf(week) + '/'; }
function cardName(src) { return src.extra ? 'extra-' + src.extra : 'semana-' + pad2(src.week); }
function imageUrl(src, hash) { return BASE + 'assets/og/' + cardName(src) + '.png?v=' + hash.slice(0, 8); }

function sharePage(src) {
  const x = src.extra, nn = x || pad2(src.week), url = pageUrl(x || src.week), hash = hashOf(src);
  const has = !!src.portada;
  const title = has ? src.portada.titulo : x ? EXTRAS[x].titulo : DEFAULT_TITLE;
  const desc = has ? (src.portada.texto || DEFAULT_DESC) : DEFAULT_DESC;
  const img = has ? imageUrl(src, hash) : DEFAULT_IMAGE;
  const alt = has ? (x ? 'EXTRA ' + x + ': ' : 'Portada de la semana ' + src.week + ': ') + title : 'Sello del Fourth and Beers Tribune, temporada 2026';
  const target = '../../?ed=' + nn;
  const m = (a, k, v) => '<meta ' + a + '="' + k + '" content="' + esc(v) + '">';
  return [
    '<!doctype html>',
    '<html lang="es">',
    '<head>',
    '<meta charset="utf-8">',
    '<!-- share page v1.0.0 src:' + hash + ' -->',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>' + esc(title) + '</title>',
    m('name', 'description', desc),
    '<link rel="canonical" href="' + esc(url) + '">',
    m('property', 'og:type', 'website'),
    m('property', 'og:site_name', SITE),
    m('property', 'og:locale', 'es_MX'),
    m('property', 'og:title', title),
    m('property', 'og:description', desc),
    m('property', 'og:url', url),
    m('property', 'og:image', img),
    m('property', 'og:image:secure_url', img),
    m('property', 'og:image:type', 'image/png'),
    m('property', 'og:image:width', '1200'),
    m('property', 'og:image:height', '630'),
    m('property', 'og:image:alt', alt),
    m('name', 'twitter:card', 'summary_large_image'),
    m('name', 'twitter:title', title),
    m('name', 'twitter:description', desc),
    m('name', 'twitter:image', img),
    '<noscript><meta http-equiv="refresh" content="0;url=' + esc(target) + '"></noscript>',
    '<script>',
    // A week goes to the live page when it is the current one, and to its edition otherwise. An EXTRA always goes to its own page.
    '(function(){var n=' + (x ? 0 : src.week) + ',done=false,y="";try{var q=new URLSearchParams(location.search).get("yo");if(q)y="yo="+encodeURIComponent(q);}catch(e){}',
    'function go(live){if(done)return;done=true;var u=live?"../../":"../../?ed=' + nn + '";if(y)u+=(live?"?":"&")+y;try{u+=location.hash;}catch(e){}location.replace(u);}',
    x ? 'go(false);' : 'setTimeout(function(){go(false)},2500);',
    x ? '})();' : 'try{fetch("../../data.json",{cache:"no-store"}).then(function(r){return r.json()}).then(function(d){go(Number(d.week)===n)}).catch(function(){go(false)});}catch(e){go(false)}})();',
    '</script>',
    '</head>',
    '<body>',
    '<p><a href="' + esc(target) + '">' + esc(title) + '</a></p>',
    '</body>',
    '</html>',
    ''
  ].join('\n');
}

module.exports = { slugOf, BASE, SITE, DEFAULT_TITLE, DEFAULT_DESC, DEFAULT_IMAGE, CARD_VERSION, THEMES, EXTRAS, pad2, esc, source, sourceExtra, hashOf, pageUrl, cardName, imageUrl, sharePage };
