'use strict';
// jsdom tests for the preview mode of index.html (?preview=1), the half of the Tribune Studio that lives in the page.
// The Studio shows the live page in an iframe and posts the draft to it. The page must accept it only from the Apps Script
// origins, render it with the shipped engine, answer with the facts, never count the visit and never persist anything.
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const A = require('./assert');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const W14 = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'week14.json'), 'utf8'));
const clone = x => JSON.parse(JSON.stringify(x));
const text = (doc, sel) => (doc.querySelector(sel) || { textContent: '' }).textContent;
const all = (doc, sel) => [].slice.call(doc.querySelectorAll(sel));
const GOOD = 'https://1234abcd-script.googleusercontent.com';

async function load(url, o) {
  o = o || {};
  const errors = [], posted = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(String(e && e.stack || e).split('\n')[0]));
  const reply = body => Promise.resolve({ ok: body != null, status: body != null ? 200 : 404, json: () => Promise.resolve(clone(body)) });
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously', url: 'https://example.test/' + url, pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.addEventListener('error', e => errors.push(String(e.message)));
      // The page posts to its parent, which is itself in jsdom. Record what it sends and the target origin it names.
      window.postMessage = (data, origin) => { posted.push({ data, origin }); };
      window.fetch = u => {
        u = String(u).replace(/\?t=\d+$/, '');
        if (u === 'data.json') return reply(W14);
        if (u === 'editions/index.json') return reply({ weeks: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14] });
        const m = /^editions\/semana-(\d\d)\.json$/.exec(u);
        return m ? reply(o.editions ? o.editions[Number(m[1])] || null : null) : reply(null);
      };
    },
  });
  for (let i = 0; i < 400 && !dom.window.__model && !errors.length; i++) await new Promise(r => setTimeout(r, 20));
  await new Promise(r => setTimeout(r, 20));
  return { dom, doc: dom.window.document, win: dom.window, errors, posted };
}
const send = async (c, data, origin, source) => {
  c.win.dispatchEvent(new c.win.MessageEvent('message', { data, origin: origin == null ? GOOD : origin, source: source === undefined ? c.win : source }));
  await new Promise(r => setTimeout(r, 40));
};
const DRAFT = {
  portada: { titulo: 'Titular del borrador', texto: 'Bajada del borrador con <b>etiqueta</b>.', para: '' },
  columna: [{ titulo: '', para: '', texto: 'Primer párrafo del borrador.' }, { titulo: 'Corte', para: '', texto: 'Segundo párrafo de Rastaman.' }, { titulo: '', para: '', texto: 'Tercero.' }],
  clasificados: [{ titulo: 'SE VENDE', para: 'Todos', texto: 'Casco de oso.' }],
  datos: [], edicion: null, firma: { para: '', titulo: 'Don Beto', texto: 'tamalero' },
};
const msg = t => ({ type: 'tribune-draft', week: 14, tribune: t || clone(DRAFT) });

const { makeWorkbook, makeGithub, loadPublisher } = require('./mock_gas');
const EDITIONS = {};
for (let w = 5; w <= 13; w++) EDITIONS[w] = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'editions', 'semana-' + String(w).padStart(2, '0') + '.json'), 'utf8'));

A.run('Tribune Studio preview mode (index.html)', [
  // The skill's input. brief14_real.txt is the brief the Studio generated from the live week 14 data. The automatic facts in it come
  // from the page, so the page runs here too (empty draft, the full archive of editions 5 to 13 for the hold-out replay). When a fact
  // rule or template in index.html changes on purpose, regenerate test/fixtures/brief14_real.txt (and the spec folder copy) from the Studio.
  ['studioBrief_ on the week 14 data reproduces brief14_real.txt line for line, so the skill\'s input cannot drift unnoticed', async () => {
    const c = await load('?preview=1', { editions: EDITIONS });
    await send(c, { type: 'tribune-draft', week: 14, empty: true, tribune: { portada: null, columna: [], clasificados: [], datos: [], edicion: null, firma: null } });
    const facts = c.posted.filter(p => p.data.type === 'tribune-facts').pop().data.printed;
    const ctx = loadPublisher({ participants: makeWorkbook('p', []), model: makeWorkbook('m', []), github: makeGithub(null) });
    const last = [10, 11, 12, 13].map(w => EDITIONS[w]);
    const got = ctx.studioBrief_(clone(W14), { target: 14, prevEdition: EDITIONS[13], lastEditions: last, facts: facts.map(f => ({ rule: f.rule, estilo: f.estilo, texto: f.texto })) });
    const want = fs.readFileSync(path.join(__dirname, 'fixtures', 'brief14_real.txt'), 'utf8').replace(/\r\n/g, '\n').replace(/\n+$/, '');
    const g = got.split('\n'), w = want.split('\n');
    for (let i = 0; i < Math.max(g.length, w.length); i++) A.equal(g[i], w[i], 'line ' + (i + 1));
    A.equal(g.length, w.length, 'same number of lines');
  }],
  ['?preview=1 renders data.json first and tells the parent it is ready, with the week', async () => {
    const c = await load('?preview=1');
    A.deep(c.errors, []);
    A.equal(text(c.doc, '#p-head'), W14.tribune.portada.titulo, 'the published Portada until a draft arrives');
    const ready = c.posted.filter(p => p.data.type === 'tribune-ready');
    A.ok(ready.length >= 1, 'a ready message was posted');
    A.equal(ready[0].data.week, 14);
    A.equal(ready[0].origin, '*', 'the ready message carries only the week');
  }],
  ['a draft from an Apps Script origin replaces the Tribune: Portada, Firma byline and story paragraphs, escaped', async () => {
    const c = await load('?preview=1');
    await send(c, msg());
    A.deep(c.errors, []);
    A.equal(text(c.doc, '#p-head'), 'Titular del borrador');
    A.ok(!c.doc.querySelector('#p-deck b'), 'sheet text is escaped, no markup comes through');
    A.match(text(c.doc, '#p-deck'), /<b>etiqueta<\/b>/);
    A.match(text(c.doc, '#p-by'), /Don Beto/);
    A.equal(all(c.doc, '#story p').length, 3, 'three paragraphs, not the six of the live page');
    A.match(text(c.doc, '#story'), /Primer párrafo del borrador/);
    A.ok(c.doc.querySelector('#story b.nombre'), 'names are bolded like on the live page');
    A.noMatch(c.doc.body.textContent, /Sin Vaqueros, cobran los de Dallas/, 'the published headline is gone');
  }],
  ['rendering twice does not duplicate anything, and a draft without an Edición clears the previous banner', async () => {
    const c = await load('?preview=1');
    const d1 = msg(); d1.tribune.edicion = { titulo: 'EDICIÓN DE PRUEBA', texto: '', tema: '' };
    await send(c, d1);
    A.equal(c.doc.querySelector('#edicion').hidden, false);
    await send(c, msg());
    await send(c, msg());
    A.equal(all(c.doc, '#story p').length, 3);
    A.equal(c.doc.querySelector('#edicion').hidden, true, 'no Edición in the second draft');
    A.equal(all(c.doc, '.clasif, .ad, [data-clasificado]').length <= 1, true, 'one Clasificado, not three');
  }],
  ['the page answers with the facts of the shipped engine: printed, cifra, dropped, cut and the hand rows it left out', async () => {
    const c = await load('?preview=1');
    await send(c, msg());
    const r = c.posted.filter(p => p.data.type === 'tribune-facts');
    A.ok(r.length >= 1, 'a reply');
    const f = r[r.length - 1].data;
    A.equal(r[r.length - 1].origin, GOOD, 'it answers the sender\u2019s origin, never *');
    A.ok(Array.isArray(f.printed) && f.printed.length > 0 && f.printed.length <= 6, 'up to six printed facts');
    f.printed.forEach(x => { A.ok(x.rule && x.texto, 'rule and text'); A.ok('estilo' in x, 'style'); });
    A.ok('cifra' in f); A.ok(Array.isArray(f.dropped)); A.ok(Array.isArray(f.cut)); A.ok(Array.isArray(f.handCut));
    A.equal(f.week, 14);
    const printedRules = f.printed.map(x => x.rule);
    A.ok(f.cut.length > 0, 'there are candidates that did not print');
    A.deep(f.cut.filter(x => printedRules.indexOf(x.rule) >= 0), [], 'a printed fact is never listed as cut');
    A.equal(f.stale, false);
    const printed = all(c.doc, '[data-estilo]').map(e => e.textContent);
    A.equal(printed.length, f.printed.length, 'the reply matches what the page printed');
  }],
  ['a draft for another week is rendered but flagged stale', async () => {
    const c = await load('?preview=1');
    const m = msg(); m.week = 13;
    await send(c, m);
    const f = c.posted.filter(p => p.data.type === 'tribune-facts').pop().data;
    A.equal(f.stale, true);
  }],
  ['messages from other origins, other sources or with a bad shape are ignored', async () => {
    const c = await load('?preview=1');
    const before = c.doc.querySelector('#p-head').textContent;
    await send(c, msg(), 'https://evil.example');
    await send(c, msg(), 'https://script.google.com.evil.example');
    await send(c, msg(), 'https://calakmul5.github.io');
    await send(c, msg(), 'http://1234abcd-script.googleusercontent.com');
    await send(c, msg(), GOOD, null);
    await send(c, msg(), GOOD, { postMessage() {} });
    await send(c, { type: 'tribune-draft', week: 14, tribune: 'nope' });
    await send(c, { type: 'tribune-draft', week: 14, tribune: { portada: { titulo: 5 }, columna: 'x', clasificados: [], datos: [] } });
    await send(c, { type: 'other', tribune: clone(DRAFT) });
    A.equal(c.doc.querySelector('#p-head').textContent, before, 'nothing changed');
    A.equal(c.posted.filter(p => p.data.type === 'tribune-facts').length, 0, 'and no answer');
    A.deep(c.errors, []);
  }],
  ['preview mode does not count the visit, a normal load does, and nothing is stored in the browser', async () => {
    const calls = [];
    const c = await load('?preview=1&yo=Rastaman');
    c.win.goatcounter.count = v => calls.push(v);
    c.doc.getElementById('gc-script').dispatchEvent(new c.win.Event('load'));
    await send(c, msg());
    A.deep(calls, [], 'no count in preview');
    A.equal(c.win.localStorage.length, 0, 'the panel opened by ?yo= saved no name');
    const n = await load('');
    const calls2 = [];
    n.win.goatcounter.count = v => calls2.push(v);
    n.doc.getElementById('gc-script').dispatchEvent(new n.win.Event('load'));
    A.deep(calls2, [{ path: '/semana-14' }], 'the same harness does count a normal load');
  }],
  ['without ?preview=1 the page ignores drafts completely', async () => {
    const c = await load('');
    await send(c, msg());
    A.equal(text(c.doc, '#p-head'), W14.tribune.portada.titulo);
    A.equal(c.posted.length, 0, 'no ready message and no facts');
  }],
  ['index.html keeps its share meta and the Studio origin pattern is not a wildcard', () => {
    A.match(HTML, /og:url/);
    const m = /googleusercontent/.exec(HTML);
    A.ok(m, 'the allowed origin is named in the page');
    A.noMatch(HTML, /postMessage\([^)]*,\s*["']\*["']\)[^;]*tribune-facts/, 'the facts reply is never sent to *');
  }],
]);
