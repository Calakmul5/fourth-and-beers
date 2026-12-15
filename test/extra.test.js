'use strict';
// jsdom tests for the Survivor EXTRA page (index.html?ed=survivor) and the weekly EXTRA bar. The EXTRA file comes from a real
// publish of the real Survivor grid through the mock Apps Script (survivor_fixture.js), so page and publisher agree.
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const A = require('./assert');
const { makeGithub } = require('./mock_gas');
const { TRIBUNE_HEAD, setup } = require('./survivor_fixture');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const W5 = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'week5.json'), 'utf8'));
const clone = x => JSON.parse(JSON.stringify(x));
const all = (doc, sel) => [].slice.call(doc.querySelectorAll(sel));
const text = (doc, sel) => (doc.querySelector(sel) || { textContent: '' }).textContent;

// The stub Tribune of the EXTRA: placeholder Portada, one Columna, two Q.E.P.D. rows, one Dato, a regular Clasificado.
const TRIBUNE = [TRIBUNE_HEAD,
  ['Survivor', 'Edición', 'panteon', 'EXTRA: EL PANTEÓN', '', 'TRUE'],
  ['Survivor', 'Portada', '', 'Titular de prueba', 'Bajada de prueba.', 'TRUE'],
  ['Survivor', 'Firma', '', 'La Redacción', '', 'TRUE'],
  ['Survivor', 'Columna', '', '', 'Osos de Grayslake y Juan1768 llegaron a la semana 14.', 'TRUE'],
  ['Survivor', 'Clasificado', 'KinkyKing', 'Q.E.P.D.', 'Cayó en la semana 3 sin avisar.', 'TRUE'],
  ['Survivor', 'clasificado', 'Silverback', 'q.e.p.d.', 'Último en pie en el oeste.', 'TRUE'],
  ['Survivor', 'Clasificado', 'Osos de Grayslake', 'Q.E.P.D.', 'Todavía no.', 'TRUE'],
  ['Survivor', 'Clasificado', 'Todos', 'SE VENDE', 'Un strike.', 'TRUE'],
  ['Survivor', 'Dato', '', 'Premio al más constante', 'Osos de Grayslake, un strike.', 'TRUE']];

function published(tribune) {
  const github = makeGithub(null);
  const { ctx } = setup({ tribune: tribune || TRIBUNE, github });
  ctx.publishLeaderboard();
  const f = {}; Object.keys(github.state.files).forEach(k => { f[k] = JSON.parse(github.state.files[k].text); });
  return f;
}
const FILES = published();
const EXTRA = FILES['editions/extra-survivor.json'];

async function load(data, o) {
  o = o || {};
  const errors = [], fetched = [], scrolled = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(String(e && e.stack || e).split('\n')[0]));
  const reply = body => Promise.resolve({ ok: body != null, status: body != null ? 200 : 404, json: () => Promise.resolve(clone(body)) });
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously', url: 'https://example.test/' + (o.url || ''), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.addEventListener('error', e => errors.push(String(e.message)));
      window.HTMLElement.prototype.scrollIntoView = function () { scrolled.push(this.getAttribute('data-n') || this.id); };
      window.fetch = u => {
        u = String(u).replace(/\?t=\d+$/, ''); fetched.push(u);
        if (u === 'data.json') return reply(data);
        if (u === 'editions/index.json') return reply(o.index || null);
        if (u === 'editions/extra-survivor.json') return reply(o.extra === undefined ? EXTRA : o.extra);
        const m = /^editions\/semana-(\d\d)\.json$/.exec(u);
        return reply(m && o.editions ? o.editions[Number(m[1])] || null : null);
      };
    },
  });
  for (let i = 0; i < 100 && !dom.window.__model && !errors.length; i++) await new Promise(r => setTimeout(r, 20));
  await new Promise(r => setTimeout(r, 20));
  return { dom, doc: dom.window.document, win: dom.window, errors, fetched, scrolled };
}
const MAIN = () => clone(FILES['data.json']);

A.run('Survivor EXTRA (index.html)', [
  ['?ed=survivor renders the EXTRA: flag, banner, theme, Portada, byline and the story', async () => {
    const c = await load(MAIN(), { url: '?ed=survivor', index: { weeks: [1], extras: EXTRA.extras } });
    A.deep(c.errors, []);
    A.equal(c.doc.querySelector('#extraflag').hidden, false, 'EXTRA flag');
    A.match(text(c.doc, '#extraflag'), /EXTRA/);
    A.match(text(c.doc, '#dateline'), /EXTRA/);
    A.equal(c.doc.documentElement.getAttribute('data-tema'), 'panteon');
    A.equal(text(c.doc, '#edicion'), 'EXTRA: EL PANTEÓN');
    A.equal(text(c.doc, '#p-head'), 'Titular de prueba');
    A.equal(text(c.doc, '#p-deck'), 'Bajada de prueba.');
    A.equal(text(c.doc, '#p-by'), 'Por La Redacción');
    A.match(text(c.doc, '#story'), /llegaron a la semana 14/);
    A.ok(c.doc.querySelector('#story b.nombre[data-n="Osos de Grayslake"]'), 'names are bolded by the resolver');
    const order = ['extraflag', 'dateline', 'edicion', 'portada', 'campeon', 'panteon', 'premiosx', 'clasificados'];
    for (let i = 1; i < order.length; i++) A.ok(c.doc.getElementById(order[i - 1]).compareDocumentPosition(c.doc.getElementById(order[i])) & 4, order[i - 1] + ' before ' + order[i]);
    A.equal(c.doc.getElementById('datos').hidden, true, 'no weekly facts');
    A.equal(c.doc.getElementById('premios').hidden, true, 'no weekly prizes');
    A.equal(c.doc.getElementById('pickbox').style.display, 'none', 'no picker');
    A.equal(c.doc.getElementById('sheet').hidden, true, 'no panel');
  }],

  ['the fact engine, Tus picks and the hold-out do not run on the EXTRA, and GoatCounter counts /extra-survivor', async () => {
    const c = await load(MAIN(), { url: '?ed=survivor', index: { weeks: [1, 2, 3], extras: EXTRA.extras } });
    A.equal(all(c.doc, '.fact[data-estilo], .cifra').length, 0, 'no engine facts');
    A.equal(c.doc.getElementById('facts').children.length, 0);
    A.ok(!c.fetched.some(u => /^editions\/semana-/.test(u)), 'no replay of the weekly editions: ' + c.fetched.join(', '));
    A.ok(c.fetched.indexOf('editions/extra-survivor.json') >= 0, 'reads its own file');
    const calls = [];
    c.win.goatcounter.count = v => calls.push(v);
    c.doc.getElementById('gc-script').dispatchEvent(new c.win.Event('load'));
    A.deep(calls, [{ path: '/extra-survivor' }]);
  }],

  ['a tied pick is no strike on the card: not outlined, and the count agrees', async () => {
    const d = MAIN(); const e = d.survivor.entrants['Osos de Grayslake'];
    e.picks[1][2] = 'P';                                          // week 2 becomes a tie
    const c = await load(d, { url: '?ed=survivor' });
    const champ = all(c.doc, '#camp .camp')[0];
    A.equal(all(champ, '.rn.k').length, 1, 'still one outlined cell');
    A.equal(champ.querySelector('.cl').textContent, '1 strike en 14 semanas');
  }],
  ['Campeón: name, prize from prizes.survivor[0], the run as logos by week with each strike marked, and the computed line', async () => {
    const c = await load(MAIN(), { url: '?ed=survivor' });
    const cards = all(c.doc, '#camp .camp');
    A.equal(cards.length, 2, 'champion and runner-up');
    const champ = cards[0];
    A.equal(champ.getAttribute('data-n'), 'Osos de Grayslake');
    A.match(champ.querySelector('.cn').textContent, /Osos de Grayslake/);
    A.equal(champ.querySelector('.cm').textContent.trim(), '$1,050');
    A.equal(champ.querySelector('.cl').textContent, '1 strike en 14 semanas');
    const cells = all(champ, '.rn');
    A.equal(cells.length, 14, 'one cell per week');
    A.deep(cells.map(x => x.querySelector('.wk').textContent), Array.from({ length: 14 }, (_, i) => 'S' + (i + 1)));
    A.equal(cells.filter(x => x.classList.contains('k')).length, 1, 'one strike');
    A.equal(cells[4].querySelector('.mk').textContent, 'L', 'the week 5 loss is marked L');
    A.ok(cells[0].querySelector('img.lg[alt="Lions"]'), 'a team logo, not text');
    const sub = cards[1];
    A.ok(sub.classList.contains('sub2'), 'the smaller card');
    A.equal(sub.getAttribute('data-n'), 'Juan1768');
    A.equal(sub.querySelector('.ck').textContent, 'Subcampeón');
    A.equal(sub.querySelector('.cm').textContent.trim(), '$350');
    A.equal(sub.querySelector('.cl').textContent, '3 strikes en 14 semanas');
    A.equal(all(sub, '.rn').filter(x => x.classList.contains('k')).length, 3);
  }],

  ['golf rule on the cards: tied champions split the prizes of the places they occupy, there is no runner-up card', async () => {
    const d = clone(EXTRA);
    d.survivor.champion = ['Osos de Grayslake', 'Juan1768']; d.survivor.runnerUp = [];
    const c = await load(MAIN(), { url: '?ed=survivor', extra: d });
    const cards = all(c.doc, '#camp .camp');
    A.equal(cards.length, 2);
    cards.forEach(x => { A.match(x.querySelector('.cm').textContent, /\$700/); A.match(x.querySelector('.cm').textContent, /c\/u/); A.equal(x.querySelector('.ck').textContent, 'Campeón, empate'); });
    A.equal(text(c.doc, '#camp-sec'), 'Campeones');
    const d2 = clone(EXTRA); d2.survivor.runnerUp = ['Juan1768', 'Cyber70'];
    const c2 = await load(MAIN(), { url: '?ed=survivor', extra: d2 });
    const subs = all(c2.doc, '#camp .camp.sub2');
    A.equal(subs.length, 2);
    subs.forEach(x => A.match(x.querySelector('.cm').textContent, /\$175/));
  }],

  ['El Panteón: tombstones grouped under week headers in order, with name, weeks survived and the three strikes', async () => {
    const c = await load(MAIN(), { url: '?ed=survivor' });
    const heads = all(c.doc, '#tombs .pw').map(x => x.textContent);
    A.deep(heads, ['Semana 3 · 1 al hoyo', 'Semana 5 · 5 al hoyo', 'Semana 6 · 11 al hoyo', 'Semana 7 · 2 al hoyo', 'Semana 13 · 1 al hoyo', 'Semana 14 · 1 al hoyo']);
    const tombs = all(c.doc, '#tombs .tomb');
    A.equal(tombs.length, 21, 'everybody out, the champion is not buried');
    A.ok(!tombs.some(t => t.getAttribute('data-n') === 'Osos de Grayslake'));
    tombs.forEach(t => A.equal(all(t, '.rn.k').length, 3, t.getAttribute('data-n') + ' has three strikes'));
    const niners = tombs.find(t => t.getAttribute('data-n') === 'Niners');
    A.deep(all(niners, '.rn').map(x => [x.querySelector('.wk').textContent, x.querySelector('.np') ? x.querySelector('.np').textContent : x.querySelector('.lg').getAttribute('alt')]), [['S1', 'sin pick'], ['S5', 'sin pick'], ['S6', 'sin pick']], 'a missed pick says sin pick');
    A.equal(all(niners, 'img').length, 0);
    const abogado = tombs.find(t => t.getAttribute('data-n') === 'Abogado');
    A.match(abogado.querySelector('.tw').textContent, /6 semanas/);
    A.deep(all(abogado, '.rn .mk').map(x => x.textContent), ['L', 'L', 'L']);
    const kinky = tombs.find(t => t.getAttribute('data-n') === 'KinkyKing');
    A.match(kinky.querySelector('.tw').textContent, /3 semanas/);
    A.ok(kinky.querySelector('b.nombre'), 'the name goes through the names resolver');
    // two per row on a phone
    A.match(HTML, /\.tombs\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  }],

  ['a Q.E.P.D. Clasificado with exactly one call sign becomes that tombstone\'s epitaph and leaves the list', async () => {
    const c = await load(MAIN(), { url: '?ed=survivor' });
    const tomb = n => all(c.doc, '#tombs .tomb').find(t => t.getAttribute('data-n') === n);
    A.equal(tomb('KinkyKing').querySelector('.ep').textContent, 'Cayó en la semana 3 sin avisar.');
    A.equal(tomb('Silverback').querySelector('.ep').textContent, 'Último en pie en el oeste.', 'any case of Q.E.P.D.');
    A.equal(tomb('Abogado').querySelector('.ep'), null, 'no epitaph, no line');
    A.ok(tomb('Chitown’DemBoyz').querySelector('.tn').classList.contains('long'), 'a long name gets the smaller size so it wraps on spaces');
    const ads = all(c.doc, '#ads .ad');
    A.ok(!ads.some(a => /Cayó en la semana 3|Último en pie/.test(a.textContent)), 'not repeated in the list');
    A.ok(ads.some(a => /SE VENDE/.test(a.textContent)), 'the regular ad stays');
    A.ok(ads.some(a => a.classList.contains('esq') && /Todavía no/.test(a.textContent)), 'a Q.E.P.D. for somebody with no tombstone stays visible as an esquela');
  }],

  ['Premios del Panteón shows the Dato rows in order, and ?yo= highlights the reader\'s tombstone and scrolls to it', async () => {
    const c = await load(MAIN(), { url: '?ed=survivor&yo=silverback' });
    A.equal(c.doc.getElementById('premiosx').hidden, false);
    A.deep(all(c.doc, '#datosx .fact strong').map(x => x.textContent), ['Premio al más constante']);
    const mine = all(c.doc, '.tomb.tuyo');
    A.equal(mine.length, 1);
    A.equal(mine[0].getAttribute('data-n'), 'Silverback');
    A.deep(c.scrolled, ['Silverback']);
    A.ok(c.doc.querySelector('#tombs b.nombre.tuyo[data-n="Silverback"]'), 'the bolded name gets .tuyo');
    const h = await load(MAIN(), { url: '?ed=survivor#Cyber70' });
    A.equal(all(h.doc, '.tomb.tuyo')[0].getAttribute('data-n'), 'Cyber70', 'the #name works too');
    const none = await load(MAIN(), { url: '?ed=survivor&yo=Nadie' });
    A.equal(all(none.doc, '.tuyo').length, 0);
    A.deep(none.scrolled, []);
  }],

  ['without Premios or Clasificados the sections stay hidden, and a missing EXTRA file falls back to the normal page', async () => {
    const d = clone(EXTRA); d.tribune = { portada: null, columna: [], clasificados: [], datos: [], edicion: null, firma: null };
    const c = await load(MAIN(), { url: '?ed=survivor', extra: d });
    A.deep(c.errors, []);
    A.equal(c.doc.getElementById('premiosx').hidden, true);
    A.equal(c.doc.getElementById('clasificados').hidden, true);
    A.equal(text(c.doc, '#p-head'), 'Survivor: el Panteón', 'default headline');
    A.equal(c.doc.documentElement.getAttribute('data-tema'), 'panteon', 'default theme');
    const m = await load(MAIN(), { url: '?ed=survivor', extra: null });
    A.deep(m.errors, []);
    A.match(text(m.doc, '#dateline'), /Edición/, 'falls back to the live page');
    A.equal(m.doc.getElementById('extraflag').hidden, true);
  }],

  ['the share link of the EXTRA is its own page, and nothing else changes in the footer link', async () => {
    const c = await load(MAIN(), { url: '?ed=survivor&yo=Cyber70' });
    A.equal(c.doc.getElementById('liga').getAttribute('href'), 'https://calakmul5.github.io/fourth-and-beers/s/survivor/');
    A.match(text(c.doc, '#liga'), /Compartir este EXTRA/);
  }],

  ['the panteon theme only remaps tokens: no color literal, light only, and the chart and prize colors never change', () => {
    const rules = HTML.split('\n').filter(l => /html\[data-tema="panteon"\]/.test(l));
    A.ok(rules.length >= 4, 'accent, mourning rule, ornament, kicker');
    rules.forEach(r => {
      A.noMatch(r, /(?<![&\w])#[0-9a-fA-F]{3,8}\b/, 'no hex in ' + r.slice(0, 60));
      A.noMatch(r, /\b(?:rgb|rgba|hsl)\s*\(|\b(?:black|white|purple|red|gray|grey)\b\s*[;}]/i, 'no color functions or names');
    });
    const accent = rules.find(r => /--accent:/.test(r));
    A.match(accent, /--accent:var\(--luto\)/);
    const body = rules.join('\n');
    A.noMatch(body, /--(up|down|red|blush|stone|ink|paper)\s*:/, 'it never redefines the chart, prize or paper tokens');
    A.ok(/color-scheme:only light/.test(HTML.slice(0, HTML.indexOf('}', HTML.indexOf(':root{')))), 'still light only');
    A.match(HTML, /--luto:#0E0E10;--morado:#4A2C6D;/);
    A.ok(/-webkit-mask:url/.test(body) && /mask:url/.test(body), 'the cross ornament is a CSS mask');
  }],

  ['the weekly EXTRA bar: from the extra week on it links to ?ed=survivor keeping ?yo= and the #name, before it nothing shows', async () => {
    const wk = n => { const d = clone(W5); d.extras = [{ key: 'survivor', titulo: 'EXTRA: EL PANTEÓN', week: n }]; return d; };
    const on = await load(wk(5), { url: '?yo=Cyber70' });
    A.deep(on.errors, []);
    const bar = on.doc.getElementById('extrabar');
    A.equal(bar.hidden, false, 'week 5 edition, extra from week 5');
    A.match(bar.textContent, /EXTRA/);
    A.match(bar.textContent, /EXTRA: EL PANTEÓN/);
    A.noMatch(bar.textContent, /EXTRA\s*EXTRA/, 'a titulo that starts with EXTRA does not get a second label');
    A.ok(bar.compareDocumentPosition(on.doc.getElementById('p-head')) & 4, 'under the masthead, above the Portada');
    A.ok(on.doc.querySelector('.mast').compareDocumentPosition(bar) & 4);
    bar.dispatchEvent(new on.win.MouseEvent('click', { bubbles: true, cancelable: true }));
    A.equal(bar.getAttribute('href'), '?ed=survivor&yo=Cyber70#Cyber70', 'keeps ?yo= and the name');
    const later = await load(wk(6), {});
    A.equal(later.doc.getElementById('extrabar').hidden, true, 'week 5 edition, extra from week 6: no bar');
    const h = await load(wk(5), { url: '#Silverback' });
    h.doc.getElementById('extrabar').dispatchEvent(new h.win.MouseEvent('click', { bubbles: true, cancelable: true }));
    A.equal(h.doc.getElementById('extrabar').getAttribute('href'), '?ed=survivor#Silverback', '#name alone');
    // an older edition that has no extras of its own gets the bar from editions/index.json
    const old = clone(W5); old.week = 5;
    const viaIndex = await load(W5, { url: '?ed=5', editions: { 5: old }, index: { weeks: [5], extras: [{ key: 'survivor', titulo: 'EXTRA: EL PANTEÓN', week: 5 }] } });
    A.equal(viaIndex.doc.getElementById('extrabar').hidden, false, 'the index carries the EXTRA to editions archived before it existed');
    const none = await load(W5);
    A.equal(none.doc.getElementById('extrabar').hidden, true, 'no extras, no bar');
  }],

  ['a weekly page with an EXTRA is otherwise the page as it was: same sections, same facts', async () => {
    const plain = await load(clone(W5));
    const d = clone(W5); d.extras = [{ key: 'survivor', titulo: 'X', week: 5 }];
    const withBar = await load(d);
    const strip = c => { const b = c.doc.body.cloneNode(true); all(b, 'script, style, #extrabar, .ver').forEach(e => e.remove()); return b.textContent.replace(/\s+/g, ' '); };
    A.equal(strip(withBar), strip(plain));
    A.equal(plain.doc.documentElement.getAttribute('data-tema'), null);
  }],

  ['the replay of the weekly editions ignores extras: only the weeks of the index are fetched', async () => {
    const c = await load(W5, { url: '', index: { weeks: [3, 4], extras: [{ key: 'survivor', titulo: 'X', week: 5 }] } });
    A.ok(!c.fetched.some(u => /extra/.test(u)), 'no extra fetched by a weekly page: ' + c.fetched.join(', '));
    A.ok(c.fetched.indexOf('editions/semana-04.json') >= 0, 'week 4 still read');
  }],
]);
