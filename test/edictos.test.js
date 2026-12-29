'use strict';
// Edictos del Comish, spec docs/specs/2026-12-27_edictos_del_comish/SPEC.md section 8: the publisher and its ledger, the
// rules doc sync, the Studio and the page. Synthetic call signs and a made-up rules doc, no live Google or GitHub.
// The 320 px and 390 px side scroll checks need a real browser and belong to page-qa.
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const A = require('./assert');
const { makeSheet, makeWorkbook, makeGithub, loadPublisher } = require('./mock_gas');
const { makeDoc, makeDocs, rulesDoc } = require('./docs_fake');

const clone = x => JSON.parse(JSON.stringify(x));
const J = x => JSON.parse(JSON.stringify(x));                   // out of the vm realm
const HEAD = ['Semana', 'Sección', 'Para', 'Título', 'Texto', 'Publicar'];
const NAMES = ['Silverback', 'Billy Beaner', 'KinkyKing', 'Steel Man'];
const URL_RULES = 'https://docs.google.com/document/d/rules-id/preview';

// ---- a small season ---------------------------------------------------------------------------------------------------

function board(weeks) {
  const head = ['Rank', 'Pick Set Name'];
  for (let w = 1; w <= 18; w++) head.push('Wk ' + w);
  head.push('Total', 'Dropped');
  return [head].concat(NAMES.map((n, i) => {
    const sc = [];
    for (let w = 0; w < 18; w++) sc.push(w < weeks ? 100 - i * 10 + (w % 3) : 0);
    const played = sc.slice(0, weeks), drop = Math.min.apply(null, played);
    return [String(i + 1), n].concat(sc.map(x => x ? String(x) : ''), [String(played.reduce((a, b) => a + b, 0) - drop), String(drop)]);
  }));
}
const ed = (week, para, titulo, texto, on) => [String(week), 'Edicto', para, titulo, texto, on === false ? false : true];

/** One league: publish(week) moves PickEm_Board to that week and runs the real publisher. */
function league(o) {
  o = o || {};
  const tribune = makeSheet('Tribune', [HEAD].concat(o.rows || []));
  const pick = makeSheet('PickEm_Board', board(o.week || 17));
  const parts = makeWorkbook('participants', [pick, tribune, makeSheet('Participantes', [['Call Sign PickEm', 'Fan of']])]);
  const docs = { 'rules-id': o.doc || rulesDoc() };
  const github = o.github || makeGithub(null);
  const props = o.props === undefined ? { RULES_DOC_ID: 'rules-id' } : o.props;
  const ctx = loadPublisher({ participants: parts, model: makeWorkbook('model', []), github, props, docs: makeDocs(docs), now: '2026-12-31T17:00:00Z' });
  const l = { ctx, tribune, pick, github, doc: docs['rules-id'] };
  l.file = p => github.state.files[p] ? JSON.parse(github.state.files[p].text) : null;
  l.data = () => l.file('data.json');
  // The paste lands where the table already is: the first publish pushes it down to A12.
  l.paste = week => {
    const at = pick.getDataRange().getValues().findIndex(r => r.indexOf('Pick Set Name') >= 0) + 1;
    board(week).forEach((r, i) => pick.getRange(at + i, 1, 1, r.length).setValues([r]));
  };
  l.publish = week => {
    if (week) l.paste(week);
    return J(ctx.publishLeaderboard());
  };
  l.warnings = () => tribune.getDataRange().getValues().slice(1).map(r => String(r[8] || '')).filter(Boolean);
  l.tick = (row, on) => tribune.getRange(row, 6, 1, 1).setValue(on);
  l.set = (row, col, v) => tribune.getRange(row, col, 1, 1).setValue(v);
  return l;
}
const numbers = d => d.edictos.map(e => [e.n, e.week, e.titulo]);
const TWO = () => [ed(17, '', 'Primero', 'Texto uno.'), ed(17, 'survivor', 'Segundo', 'Texto dos.')];

// ---- the page ---------------------------------------------------------------------------------------------------------

const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const W14 = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'week14.json'), 'utf8'));
const EDICTS = [
  { n: 1, regla: '', titulo: 'El sótano paga', texto: 'Se divide la cuenta.' },
  { n: 2, regla: 'Survivor', titulo: 'Se acabó el “se me pasó”', texto: 'El strike se queda igual.' },
];
async function page(data, url) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(String(e && e.stack || e).split('\n')[0]));
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously', url: 'https://example.test/' + (url || ''), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.scrollTo = () => {};
      window.fetch = u => {
        const body = /data\.json|extra-survivor/.test(u) ? data : null;
        return Promise.resolve({ ok: body != null, status: body != null ? 200 : 404, json: () => Promise.resolve(clone(body)) });
      };
    },
  });
  await new Promise(r => setTimeout(r, 500));
  const doc = dom.window.document;
  return { dom, win: dom.window, doc, errors, $: s => doc.querySelector(s), all: s => [].slice.call(doc.querySelectorAll(s)) };
}
const withEdicts = (list, reglas) => {
  const d = clone(W14);
  d.tribune.edictos = list || EDICTS;
  if (reglas !== null) d.reglas = reglas || URL_RULES;
  return d;
};

A.run('Edictos del Comish', [
  // ---- no edicts --------------------------------------------------------------------------------------------------------
  ['without edicts data.json and the edition carry no new key, the doc is never opened and a rerun commits nothing', () => {
    const l = league({ rows: [['17', 'Portada', '', 'Titular', 'Bajada.', true]] });
    A.equal(l.publish().status, 'published');
    ['data.json', 'editions/semana-17.json'].forEach(f => {
      const d = l.file(f);
      A.ok(!('edictos' in d) && !('reglas' in d) && !('edictos' in d.tribune), f);
    });
    A.deep(Object.keys(l.data()), ['survivorOut', 'fans', 'apodos', 'tribune', 'season', 'week', 'weeks', 'updated', 'prizes', 'pickem', 'winners', 'strikes', 'picks'], 'today\'s keys, in today\'s order');
    A.deep(Object.keys(l.data().tribune), ['portada', 'columna', 'clasificados', 'datos', 'edicion', 'firma']);
    A.equal(l.publish().status, 'no_changes');
    A.equal(l.doc.gets, 0, 'Docs never called');
    A.ok(!('REGLAS_HASH' in l.ctx._props));
  }],
  ['a week without edicts never rewrites an older edition, and the EXTRA takes neither the ledger nor the link', () => {
    const l = league({ rows: TWO() });
    l.publish();
    const old = l.github.state.files['editions/semana-17.json'].text;
    l.publish(18);
    A.equal(l.github.state.files['editions/semana-17.json'].text, old);
    A.equal(l.data().edictos.length, 2, 'the ledger stays in data.json');
    A.ok(!('edictos' in l.data().tribune), 'the week itself has none');
    const x = J(l.ctx.extraFiles_(l.ctx.SpreadsheetApp.openById('participants'), Object.assign(l.data(), { extras: [{ key: 'survivor', titulo: 'x', week: 18 }] })))[0].obj;
    A.ok(!('edictos' in x) && !('reglas' in x) && !('edictos' in x.tribune));
  }],

  // ---- numbering ----------------------------------------------------------------------------------------------------------
  ['I and II in week 17, III in week 18, a typo keeps III, unticking removes it, a locked II never moves, and a rebuild agrees', () => {
    const l = league({ rows: TWO() });
    l.publish();
    A.deep(numbers(l.data()), [[1, 17, 'Primero'], [2, 17, 'Segundo']]);
    A.deep(l.data().tribune.edictos, [{ n: 1, regla: '', titulo: 'Primero', texto: 'Texto uno.' }, { n: 2, regla: 'Survivor', titulo: 'Segundo', texto: 'Texto dos.' }]);
    A.equal(l.data().reglas, URL_RULES);
    l.tribune.getRange(4, 1, 1, 6).setValues([ed(18, 'La Feria', 'Tercro', 'Texto tres.')]);
    l.publish(18);
    A.deep(numbers(l.data()).pop(), [3, 18, 'Tercro']);
    l.set(4, 4, 'Tercero');
    l.publish();
    A.deep(numbers(l.data()).pop(), [3, 18, 'Tercero'], 'fixed typo, same number');
    l.tick(3, false); l.set(2, 5, 'Editado después.');
    l.publish();
    A.deep(numbers(l.data()), [[1, 17, 'Primero'], [2, 17, 'Segundo'], [3, 18, 'Tercero']], 'a locked week stands');
    A.equal(l.data().edictos[0].texto, 'Texto uno.', 'and is copied as it was');
    const rebuilt = league({ week: 18, rows: [ed(17, '', 'Primero', 'Texto uno.'), ed(17, 'Survivor', 'Segundo', 'Texto dos.'), ed(18, 'La Feria', 'Tercero', 'Texto tres.')] });
    rebuilt.publish();
    A.deep(numbers(rebuilt.data()), numbers(l.data()), 'no previous data.json, the same numbers');
    l.tick(4, false);
    l.publish();
    A.deep(numbers(l.data()), [[1, 17, 'Primero'], [2, 17, 'Segundo']], 'the current week one is gone');
  }],
  ['a board that goes back a week renumbers nothing', () => {
    const l = league({ rows: TWO().concat([ed(18, '', 'Tercero', 'Texto.')]) });
    l.publish(); l.publish(18);
    const before = numbers(l.data());
    l.publish(17);
    A.deep(numbers(l.data()), before);
    A.deep(l.data().tribune.edictos.map(e => e.n), [1, 2]);
  }],

  // ---- warnings -----------------------------------------------------------------------------------------------------------
  ['warnings: no text, unknown rule, a third edict, an earlier week left out, the EXTRA, no RULES_DOC_ID', () => {
    const l = league({ week: 18, props: {}, github: makeGithub(JSON.stringify({ week: 17, pickem: [] })), rows: [
      ed(18, 'Reparto de la nada', 'Uno', 'Texto.'), ed(18, '', 'Sin texto', ''), ed(18, 'EMPATES', 'Dos', 'Texto.'),
      ed(18, '', 'Tres', 'Texto.'), ed(17, '', 'Atrasado', 'Texto.'), ed('Survivor', '', 'Del EXTRA', 'Texto.')] });
    l.publish();
    const w = l.warnings().join(' | ');
    A.match(w, /sin Título o sin Texto en la fila 3/);
    A.match(w, /"Reparto de la nada" del Edicto \(fila 2\) no es una regla/);
    A.match(w, /3 edictos marcados/, 'the one without text is not counted');
    A.match(w, /fila 6 es de la semana 17 y no está numerado.*ponlo en la semana actual/);
    A.match(w, /El EXTRA no lleva edictos. Ignoré el de la fila 7/);
    A.match(w, /Falta RULES_DOC_ID/);
    const d = l.data();
    A.deep(d.tribune.edictos.map(e => [e.n, e.regla, e.titulo]), [[1, '', 'Uno'], [2, 'Empates', 'Dos'], [3, '', 'Tres']]);
    A.ok(!('reglas' in d), 'no link without the property');
    A.equal(l.doc.gets, 0);
  }],
  ['an Edicto that names the last place counts as one of their rows', () => {
    const l = league({ rows: [ed(17, '', 'Pizza', 'Steel Man invita.'), ['17', 'Clasificado', 'Steel Man', 'SE VENDE', 'Casco.', true]] });
    l.publish();
    A.match(l.warnings().join(' | '), /Steel Man sale en 2 filas/);
  }],
  ['Roman numerals 1 to 40: the publisher and the page agree', async () => {
    const l = league();
    const p = await page(W14);
    const want = 'I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX XXI XXII XXIII XXIV XXV XXVI XXVII XXVIII XXIX XXX XXXI XXXII XXXIII XXXIV XXXV XXXVI XXXVII XXXVIII XXXIX XL'.split(' ');
    want.forEach((r, i) => { A.equal(l.ctx.roman_(i + 1), r); A.equal(p.win.__tribune.roman(i + 1), r); });
  }],

  // ---- the rules doc ------------------------------------------------------------------------------------------------------
  ['first append: the original text and its paragraphs are untouched and the section follows, every inherited style reset', () => {
    const l = league({ rows: TWO() });
    const original = l.doc.text(), paras = clone(l.doc.paragraphs());
    A.equal(l.publish().status, 'published');
    A.equal(l.doc.text().slice(0, original.length), original, 'not one original character changed');
    A.deep(clone(l.doc.paragraphs().slice(0, 3)), paras, 'nor any original style');
    const mine = l.doc.paragraphs().slice(3);
    A.deep(mine.map(p => p.text), ['📜 Edictos del Comish', 'Decretados por el Comisionado con la temporada en marcha. Si un edicto y una regla se pelean, gana el edicto.',
      'Edicto I. Primero', 'Regla nueva, semana 17', 'Texto uno.', 'Edicto II. Segundo', 'Reforma a Survivor, semana 17', 'Texto dos.']);
    A.deep(mine.map(p => p.style.namedStyleType), ['HEADING_2', 'NORMAL_TEXT', 'HEADING_3', 'NORMAL_TEXT', 'NORMAL_TEXT', 'HEADING_3', 'NORMAL_TEXT', 'NORMAL_TEXT']);
    const heading = mine[0], body = mine[4], label = mine[3];
    A.equal(heading.style.borderTop.width.magnitude, 3); A.equal(heading.style.borderBottom.width.magnitude, 1);
    A.equal(heading.textStyle.smallCaps, true); A.equal(heading.style.keepWithNext, true);
    mine.slice(1).forEach(p => { A.equal(p.style.borderTop.width.magnitude, 0, 'no inherited border: ' + p.text); });
    A.equal(body.style.alignment, 'START'); A.equal(body.textStyle.italic, false); A.equal(body.style.lineSpacing, 118);
    A.equal(body.style.spaceAbove.magnitude, 0, 'the closing line space is not inherited');
    A.equal(label.textStyle.weightedFontFamily.fontFamily, 'Libre Franklin');
    A.equal(mine[1].textStyle.italic, true); A.equal(mine[1].style.alignment, 'CENTER');
    A.equal(l.doc.named['edictos-comish'].startIndex, heading.start);
    A.equal(l.doc.named['edictos-comish'].endIndex, mine[7].end);
    A.ok(l.ctx._props.REGLAS_HASH);
    A.equal(l.doc.batches[0].writeControl.requiredRevisionId, 'rev1');
  }],
  ['an unchanged ledger makes no call, a change replaces the section, hand text above and below survives', () => {
    const l = league({ rows: TWO() });
    l.publish();
    const gets = l.doc.gets, batches = l.doc.batches.length;
    l.publish();
    A.equal(l.doc.gets, gets, 'the hash matched: the doc is not even read');
    A.equal(l.doc.batches.length, batches);
    // the commissioner adds a line above and one below the section
    l.doc.apply({ requests: [{ insertText: { location: { index: 1 }, text: 'Aviso a mano\n' } }] });
    const range = J(l.doc.named['edictos-comish']);
    l.doc.apply({ requests: [{ insertText: { location: { index: l.doc.chars.length }, text: '\nPosdata a mano' } }] });
    l.doc.named['edictos-comish'] = range;                       // a note outside the section
    const start = l.doc.named['edictos-comish'].startIndex, above = l.doc.text().slice(0, start - 1);
    l.set(2, 4, 'Primero corregido con un título más largo');
    l.publish();
    const now = l.doc.named['edictos-comish'].startIndex;
    A.equal(now, start);
    A.equal(l.doc.text().slice(0, start - 1), above, 'everything before the section is identical');
    A.match(l.doc.text(), /Edicto I\. Primero corregido/);
    A.equal(l.doc.text().match(/Edictos del Comish/g).length, 1, 'written once, not appended again');
    A.match(l.doc.text(), /Texto dos\.\nPosdata a mano\n$/);
  }],
  ['an emptied ledger removes the section and leaves the original text, then stays quiet', () => {
    const l = league({ rows: TWO() });
    const original = l.doc.text();
    l.publish();
    l.tick(2, false); l.tick(3, false);
    l.publish();
    A.equal(l.doc.text(), original + '\n', 'one empty line stays at the end, nothing before it changed');
    A.ok(!l.doc.named['edictos-comish']);
    A.ok(!('edictos' in l.data()) && !('reglas' in l.data()));
    const gets = l.doc.gets;
    l.publish();
    A.equal(l.doc.gets, gets);
  }],
  ['reglasPlan_ refuses a heading without its range and a range that no longer starts at the heading, and asks nothing before the section', () => {
    const ctx = league().ctx, edicts = [{ n: 1, week: 17, regla: '', titulo: 'T', texto: 'X.' }];
    const doc = rulesDoc();
    doc.apply({ requests: [{ insertText: { location: { index: doc.chars.length }, text: '\nEdictos del Comish' } }] });
    A.match((() => { try { ctx.reglasPlan_(doc.json(), edicts); } catch (e) { return e.message; } return ''; })(), /sin su rango/);
    A.match((() => { try { ctx.reglasPlan_(doc.json(), []); } catch (e) { return e.message; } return ''; })(), /sin su rango/);
    const drift = rulesDoc();
    drift.named['edictos-comish'] = { startIndex: 1, endIndex: 12 };
    A.match((() => { try { ctx.reglasPlan_(drift.json(), edicts); } catch (e) { return e.message; } return ''; })(), /ya no empieza en su encabezado/);
    const fresh = rulesDoc(), end = fresh.chars.length + 1;
    A.deep(J(ctx.reglasPlan_(fresh.json(), [])), [], 'nothing to write, nothing to ask');
    const reqs = J(ctx.reglasPlan_(fresh.json(), edicts));
    reqs.forEach(r => {
      const x = r[Object.keys(r)[0]];
      if (r.insertText) A.ok(x.location.index >= end - 1 && x.text.startsWith('\n'), 'only a new line break after the closing line');
      else if (x.range) A.ok(x.range.startIndex >= end, Object.keys(r)[0] + ' starts in the section');
    });
    A.ok(!reqs.some(r => r.deleteContentRange));
  }],
  ['a range split around original rules is refused and nothing is deleted, pieces that touch are one section', () => {
    const l = league({ rows: TWO() });
    l.publish();
    const whole = J(l.doc.named['edictos-comish']);
    l.doc.apply({ requests: [{ insertText: { location: { index: l.doc.paragraphs()[5].start }, text: 'Regla movida a mano.\n' } }] });
    const at = l.doc.paragraphs().filter(p => p.text === 'Regla movida a mano.')[0];
    const real = l.doc.json.bind(l.doc);
    const split = (a, b) => () => { const d = real(); d.namedRanges['edictos-comish'].namedRanges[0].ranges = [a, b]; return d; };
    const end = l.doc.named['edictos-comish'].endIndex, text = l.doc.text();
    l.doc.json = split({ startIndex: whole.startIndex, endIndex: at.start }, { startIndex: at.end, endIndex: end });
    l.set(2, 4, 'Cambio');
    const r = l.publish();
    A.match(r.aviso, /partido en pedazos/);
    A.equal(l.doc.text(), text, 'not one character deleted');
    l.doc.json = split({ startIndex: whole.startIndex, endIndex: at.start }, { startIndex: at.start, endIndex: end });
    A.ok(!l.publish().aviso, 'touching pieces are fine');
    A.match(l.doc.text(), /Edicto I\. Cambio/);
  }],
  ['the read-back warns when text outside the section changed, and keeps warning until setupReglas', () => {
    for (const where of ['before', 'after']) {
      const l = league({ rows: TWO() });
      l.publish();
      l.doc.apply({ requests: [{ insertText: { location: { index: l.doc.chars.length }, text: '\nPosdata' } }] });
      l.doc.named['edictos-comish'].endIndex -= 'Posdata\n'.length;
      const apply = l.doc.apply;
      l.doc.apply = body => { apply(body); l.doc.chars.splice(where === 'before' ? 0 : l.doc.chars.length - 2, 1); };
      l.set(2, 4, 'Cambio');
      A.match(l.publish().aviso || '', /OJO.*setupReglas/, where);
      l.doc.apply = apply;
      A.match(l.publish().aviso || '', /OJO/, 'still there on the next publish');
      l.ctx.setupReglas();
      A.equal(l.ctx.PropertiesService.getScriptProperties().getProperty('REGLAS_OJO'), null, 'removed, not left blank');
      A.ok(!l.publish().aviso);
    }
  }],
  ['the plan refuses any request before the section, whatever built it', () => {
    const ctx = league().ctx;
    ctx.reglasStyle_ = () => [{ updateParagraphStyle: { range: { startIndex: 1, endIndex: 2 }, paragraphStyle: {}, fields: 'alignment' } }];
    A.match((() => { try { ctx.reglasPlan_(rulesDoc().json(), [{ n: 1, week: 17, regla: '', titulo: 'T', texto: 'X.' }]); } catch (e) { return e.message; } return ''; })(), /antes de la sección/);
  }],
  ['a bulleted closing line is not inherited, stray characters are dropped, playoff rounds are named and only titles and labels keep with next', () => {
    const doc = rulesDoc();
    doc.paragraphs()[2].style.bullet = true;
    const l = league({ doc });
    doc.apply({ requests: [] });
    l.ctx.reglasWrite_('rules-id', doc.json(), [{ n: 1, week: 19, regla: '', titulo: 'Con\u0007campana\ny salto', texto: 'Texto\ue000.' }]);
    const mine = doc.paragraphs().slice(3);
    A.ok(mine.every(p => !p.style.bullet), 'no bullets');
    A.ok(doc.paragraphs()[2].style.bullet, 'the original keeps its own');
    A.deep(mine.slice(2).map(p => p.text), ['Edicto I. Concampana y salto', 'Regla nueva, Wild Card', 'Texto.']);
    A.deep(mine.map(p => p.style.keepWithNext), [true, false, true, true, false]);
  }],
  ['a Docs failure leaves the publish published with a warning and no hash, and the next publish retries', () => {
    const l = league({ rows: TWO() });
    l.doc.fail = 'Docs no contesta';
    const r = l.publish();
    A.equal(r.status, 'published');
    A.match(r.aviso, /El reglamento no se actualizó: Docs no contesta\. Se reintenta en la próxima publicación\./);
    A.ok(l.data().edictos.length === 2 && l.file('editions/semana-17.json'));
    A.ok(!('REGLAS_HASH' in l.ctx._props));
    A.match(l.ctx._logs.join('\n'), /Estado: OK CON AVISOS .*El reglamento no se actualizó/);
    l.doc.fail = null;
    A.equal(l.publish().status, 'no_changes');
    A.match(l.doc.text(), /Edicto II\. Segundo/);
    A.ok(l.ctx._props.REGLAS_HASH);
  }],
  ['a publish without the Docs service at all still publishes', () => {
    const l = league({ rows: TWO() });
    delete l.ctx.Docs;
    A.equal(l.publish().status, 'published');
  }],
  ['the rehearsal refuses a doc that is not PRUEBA, sets no hash and can be run twice', () => {
    const no = league();
    A.match((() => { try { no.ctx.ensayoReglas(); } catch (e) { return e.message; } return ''; })(), /does not start with PRUEBA/);
    A.equal(no.doc.batches.length, 0);
    const yes = league({ doc: rulesDoc('PRUEBA reglamento') });
    const original = yes.doc.text();
    yes.ctx.ensayoReglas(); yes.ctx.ensayoReglas();
    A.equal(yes.doc.text().match(/Edictos del Comish/g).length, 1);
    A.equal(yes.doc.text().slice(0, original.length), original);
    A.ok(!('REGLAS_HASH' in yes.ctx._props));
  }],
  ['setupReglas writes nothing to the doc and offers Edicto in the dropdown', () => {
    const l = league({ rows: TWO() });
    l.ctx.setupReglas();
    A.equal(l.doc.batches.length, 0);
    A.ok(l.tribune.vmap(2, 2).list.indexOf('Edicto') >= 0);
    A.match(l.ctx._logs.join('\n'), /Rules doc: Reglamento de mentiras/);
  }],

  // ---- Studio ---------------------------------------------------------------------------------------------------------------
  ['parser: Edicto is a Sección with a blank Opción, and it sits after Columna and before Clasificado', () => {
    const ctx = league().ctx;
    A.equal(ctx.studioParseBlock_('"14","Edicto","","T","X.",""', 14).ok, true);
    A.equal(ctx.studioParseBlock_('"14","Edicto","","T","X.","A"', 14).ok, false);
    const rows = ['Clasificado', 'Edicto', 'Columna'].map(s => ({ seccion: s, opcion: '', para: '', titulo: '', texto: '' }));
    A.deep(J(ctx.studioPick_(rows, 'A', '')).map(r => r.seccion), ['Columna', 'Edicto', 'Clasificado']);
  }],
  ['lint: one test per edict rule, the rule Para is no call sign, names count toward both budgets', () => {
    const ctx = league().ctx;
    const lint = rows => J(ctx.studioLint_(clone(rows), 'A', clone(W14), {}, ''));
    const e = over => Object.assign({ semana: '14', seccion: 'Edicto', para: '', titulo: 'Titular', texto: 'Una frase.', opcion: '' }, over);
    const has = (rep, rule, level) => (level === 'warn' ? rep.warnings : rep.blocking).some(f => f.rule === rule);
    const clean = lint([e({ para: 'la feria' })]);
    ['edicto_titulo', 'edicto_oraciones', 'edicto_regla', 'edicto_cantidad', 'para_desconocido', 'oracion_larga'].forEach(r => A.ok(!has(clean, r), r));
    A.ok(!has(clean, 'edicto_dinero', 'warn'));
    A.ok(has(lint([e({ titulo: 'x'.repeat(46) })]), 'edicto_titulo'));
    A.ok(!has(lint([e({ titulo: 'x'.repeat(45) })]), 'edicto_titulo'));
    A.ok(has(lint([e({ titulo: '' })]), 'edicto_titulo'), 'no headline: the publisher would drop it');
    A.ok(has(lint([e({ texto: 'Uno. Dos. Tres. Cuatro.' })]), 'edicto_oraciones'));
    A.ok(has(lint([e({ texto: '' })]), 'edicto_oraciones'));
    A.ok(has(lint([e({ texto: 'x'.repeat(81) })]), 'oracion_larga'));
    A.ok(has(lint([e({ para: 'Steel Man' })]), 'edicto_regla'));
    A.ok(has(lint([e(), e(), e()]), 'edicto_cantidad'));
    A.ok(!has(lint([e(), e()]), 'edicto_cantidad'));
    A.ok(has(lint([e({ texto: 'Se pagan $50 más.' })]), 'edicto_dinero', 'warn'));
    A.ok(has(lint([e({ titulo: 'El 10% del bote' })]), 'edicto_dinero', 'warn'));
    A.ok(has(lint([e({ texto: 'Uno; dos.' })]), 'punto_y_coma'));
    const named = lint([e({ texto: 'Steel Man paga.' }), e({ titulo: 'Steel Man otra vez' })]);
    A.equal(named.lastPlaceRows, 2); A.ok(has(named, 'ultimo_lugar'));
    A.ok(has(J(ctx.studioLint_([e({ texto: 'La carne asada.' })], 'A', clone(W14), { prev: { tribune: { edictos: [{ titulo: 'T', texto: 'Carne asada.' }] } } }, '')), 'carne_asada', 'warn'), 'last week edicts join the repeat checks');
    J(ctx.studioFindings_(ctx.studioLint_([e({ para: 'Nada', texto: '$5.' }), e({ titulo: '', texto: '' }), e()], 'A', clone(W14), {}, '')))
      .forEach(f => A.ok(f.text && !/undefined|NaN/.test(f.text) && f.text !== f.rule, f.rule));
  }],
  ['the status gives the next number and writes nothing, and the brief lists the edicts so far', () => {
    const l = league({ week: 17, rows: TWO().concat([ed(18, '', 'Tercero', 'Texto.')]) });
    l.publish();
    l.ctx.now_ = () => new Date('2027-01-02T18:00:00Z');        // week 17 Saturday
    A.equal(l.ctx.studioTarget_(l.ctx.now_()), 17);
    l.paste(18);
    l.ctx.now_ = () => new Date('2027-01-07T18:00:00Z');        // week 18: the two of week 17 are locked
    const before = J([l.tribune.log.mut.length, l.github.state.puts.length, l.ctx._propWrites.length, l.doc.gets]);
    const st = J(l.ctx.webStudioStatus());
    A.equal(st.week, 18);
    A.equal(st.edictoNext, 3);
    A.deep(J([l.tribune.log.mut.length, l.github.state.puts.length, l.ctx._propWrites.length, l.doc.gets]), before, 'read only');
    l.ctx.now_ = () => new Date('2027-01-02T18:00:00Z');        // the published week's own edicts do not count for its number
    A.equal(J(l.ctx.webStudioStatus()).edictoNext, 1);
    l.ctx.now_ = () => new Date('2027-01-07T18:00:00Z');
    const brief = l.ctx.webStudioBrief([]);
    A.match(brief, /Edictos so far\n- I\. Primero \(Regla nueva\)\n- II\. Segundo \(Survivor\)\nNext is III\./);
    A.match(league().ctx.studioBrief_(clone(W14), { target: 14 }), /Edictos so far\nnone, next is I\n/);
  }],

  // ---- page -----------------------------------------------------------------------------------------------------------------
  ['page: no edicts, no section', async () => {
    for (const d of [W14, withEdicts([])]) {
      const p = await page(d);
      A.deep(p.errors, []);
      A.equal(p.$('#edictos').hidden, true);
      A.equal(p.$('#edicts').innerHTML, '');
    }
  }],
  ['page: the section comes first, right before the Portada, with Roman numbers, labels and the link', async () => {
    const p = await page(withEdicts());
    A.deep(p.errors, []);
    A.equal(p.$('#edictos').hidden, false);
    const order = p.all('.page > section').map(s => s.id);
    A.equal(order[0], 'edictos', 'the edicts open the page');
    A.equal(order[1], 'portada');
    A.deep(p.all('.edicto .en').map(x => x.textContent), ['Edicto IRegla nueva', 'Edicto IIReforma a Survivor']);
    A.deep(p.all('.edicto h3').map(x => x.textContent), ['El sótano paga', 'Se acabó el “se me pasó”']);
    A.equal(p.$('#reglas').hidden, false);
    A.equal(p.$('#reglas').getAttribute('href'), URL_RULES);
    A.equal(p.$('#reglas').getAttribute('target'), null, 'same tab');
  }],
  ['page: the edicts are signed: three lines, the drawn signature and the subline', async () => {
    const p = await page(withEdicts());
    const f = p.$('.edfirma');
    A.equal(f.querySelectorAll('br').length, 2, 'three lines');
    A.equal(f.querySelector('svg.edsig').getAttribute('aria-label'), 'The Comish');
    A.equal(f.querySelector('.edsub').textContent, 'Que se publique, que se cumpla y ahora destápate otra.');
    A.ok(!/Rúbrica/.test(f.textContent));
    A.match(p.$('style').textContent, /\.edsig\{[^}]*fill:var\(--tinta\)/, 'signed in ink');
  }],
  ['page: the link shows only for a Google Docs address', async () => {
    for (const bad of [null, 'javascript:alert(1)', 'https://evil.test/document/d/x', 'http://docs.google.com/document/d/x']) {
      const p = await page(withEdicts(EDICTS, bad));
      A.equal(p.$('#reglas').hidden, true, String(bad));
      A.equal(p.$('#reglas').getAttribute('href'), null);
    }
  }],
  ['page: HTML in the title, text and rule is shown as text, and names are bolded', async () => {
    const p = await page(withEdicts([{ n: 1, regla: '<img src=x onerror=alert(1)>', titulo: '<b>Ojo</b>', texto: 'Steel Man <script>x</script> paga.' }]));
    A.deep(p.errors, []);
    A.equal(p.all('#edictos img, #edictos script, #edictos h3 b:not(.nombre)').length, 0);
    A.equal(p.$('.edicto h3').textContent, '<b>Ojo</b>');
    A.match(p.$('.edicto .en span').textContent, /<img/);
    A.equal(p.$('.edicto p b.nombre').textContent, 'Steel Man');
  }],
  ['page: an edict is never cut by the last-place budget, and naming the last place spends it', async () => {
    const d = withEdicts([{ n: 1, regla: '', titulo: 'Uno', texto: 'Steel Man paga.' }, { n: 2, regla: '', titulo: 'Dos', texto: 'Steel Man otra vez.' }]);
    d.tribune.clasificados = [{ titulo: 'SE VENDE', para: 'Steel Man', texto: 'Casco.' }, { titulo: 'SE BUSCA', para: 'Todos', texto: 'Fe.' }];
    const p = await page(d);
    A.equal(p.all('.edicto').length, 2);
    A.equal(p.all('.ad').length, 1, 'the ad naming the last place is over budget');
    const M = p.win.__tribune.model(clone(d)), pr = p.win.__tribune.printed(M);
    A.equal(pr.used, true);
    A.equal(pr.rows.filter(r => r.kind === 'Edicto').length, 2, 'the fact engine sees them');
  }],
  ['page: hidden on the Survivor EXTRA', async () => {
    const d = withEdicts();
    d.survivor = { entrants: {}, champion: [], runnerUp: [], decidedWeek: 14 };
    const p = await page(d, '?ed=survivor');
    A.equal(p.$('#edictos').hidden, true);
  }],
  ['preview: a draft with edicts renders them, one without the key still renders, a bad one is ignored', async () => {
    const d = clone(W14);
    d.reglas = URL_RULES;
    const p = await page(d, '?preview=1');
    const posted = [];
    p.win.postMessage = () => {};
    const send = async tribune => {
      const src = p.win.parent;
      p.win.dispatchEvent(new p.win.MessageEvent('message', { data: { type: 'tribune-draft', week: 14, tribune }, origin: 'https://abc-script.googleusercontent.com', source: src }));
      await new Promise(r => setTimeout(r, 80));
    };
    const base = { portada: null, columna: [], clasificados: [], datos: [], edicion: null, firma: null };
    await send(Object.assign({ edictos: EDICTS }, base));
    A.equal(p.all('.edicto').length, 2);
    A.equal(p.$('#reglas').hidden, false);
    await send(base);
    A.equal(p.$('#edictos').hidden, true);
    await send(Object.assign({ edictos: EDICTS }, base));
    for (const bad of [[{ n: 0, regla: '', titulo: 'T', texto: 'X' }], [{ n: 1.5, regla: '', titulo: 'T', texto: 'X' }], [{ n: 1, regla: 7, titulo: 'T', texto: 'X' }],
      Array(6).fill(EDICTS[0]), 'x']) {
      await send(Object.assign({ edictos: bad }, base));
      A.equal(p.all('.edicto').length, 2, 'ignored: ' + JSON.stringify(bad).slice(0, 60));
    }
    A.deep(p.errors, []);
  }],
]);
