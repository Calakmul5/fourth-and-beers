'use strict';
// Mock-GAS tests for the Tribune Studio (gas/Studio.js): the nine checks, the paste block parser, the lint, the draft in user
// properties, the read-only status call and the publish flow. Spec: docs/specs/2026-12-20_tribune_studio/SPEC.md section 10.
// Fixtures: week14.json (the frozen week 14 edition), week14_block.csv and week14_lint_expected.json (the commissioner's
// real week 14 Tribune), and the week 5 pipeline of picks_fixture.js.
const fs = require('fs');
const path = require('path');
const A = require('./assert');
const { makeSheet, makeWorkbook, makeGithub, loadPublisher } = require('./mock_gas');
const PF = require('./picks_fixture');

const FIX = f => path.join(__dirname, 'fixtures', f);
const W14 = JSON.parse(fs.readFileSync(FIX('week14.json'), 'utf8'));
const BLOCK = fs.readFileSync(FIX('week14_block.csv'), 'utf8');
const EXPECTED = JSON.parse(fs.readFileSync(FIX('week14_lint_expected.json'), 'utf8'));
const clone = x => JSON.parse(JSON.stringify(x));
const J = x => JSON.parse(JSON.stringify(x));                   // out of the vm realm

const ctx0 = loadPublisher({ participants: makeWorkbook('participants', []), model: makeWorkbook('model', []), github: makeGithub(null) });
const parse = (text, week) => J(ctx0.studioParseBlock_(text, week == null ? 14 : week));
const lintOf = (rows, opt, data, ed, por) => J(ctx0.studioLint_(clone(rows), opt || 'A', clone(data || W14), ed || {}, por || ''));
const ROWS = parse(BLOCK).rows;
const rule = (rep, r, level) => (level === 'warn' ? rep.warnings : rep.blocking).some(f => f.rule === r);

// ---- helpers ---------------------------------------------------------------------------------------------------------

const OPENER = Date.UTC(2026, 8, 9);
const kickOf = w => new Date(OPENER + ((w - 1) * 7 + 4) * 86400000 + 18 * 3600000);     // the Sunday of NFL week w, 18:00 UTC
/** Scores in the shape readScores_ returns, one finished game for every game of picks[week], realising its result. */
function scoresOf(data, week) {
  return data.picks[week].g.map((g, i) => {
    const sp = Number(g[1]), res = g[3];
    const margin = res === 'F' ? Math.floor(sp) + 1 : res === 'U' ? Math.ceil(sp) - 1 : sp;
    return { home: g[0], away: g[2], hp: 17 + margin, ap: 17, kick: kickOf(week) };
  });
}
/** A passing draft for a week: names nobody, 5 Columna rows of 32 words, 4 Clasificados, a character Firma. */
function okRows(week) {
  const words = n => Array.from({ length: n }, () => 'casa').reduce((a, w, i) => a + (i && i % 11 === 0 ? '. ' : i ? ' ' : '') + w, '') + '.';
  const r = (seccion, para, titulo, texto, opcion) => ({ semana: String(week), seccion, para, titulo, texto, opcion: opcion || '' });
  const rows = [r('Portada', 'Todos', 'Titular corto', 'Bajada corta.')];
  rows.push(r('Firma', '', 'Don Beto', 'tamalero', 'A'));
  for (let i = 0; i < 5; i++) rows.push(r('Columna', '', '', words(32), 'A'));
  for (let i = 0; i < 4; i++) rows.push(r('Clasificado', 'Todos', 'SE VENDE', 'Casa corta.'));
  return rows;
}
function green(data, week, over) {
  over = over || {};
  const rows = over.rows || ROWS;
  return {
    target: week,
    scores: over.scores || scoresOf(data, week),
    survivorWarn: [],
    editionWeeks: over.editionWeeks || [5, 6, 7, 8, 9, 10, 11, 12, 13],
    prevEdition: over.prevEdition === undefined ? null : over.prevEdition,
    draft: over.draft === undefined ? { week, rows, option: 'A', portada: '' } : over.draft,
  };
}
const byKey = res => { const o = {}; res.checks.forEach(c => { o[c.key] = c; }); return o; };
function run(data, ctx) {
  const c = Object.assign({}, ctx, { scores: (ctx.scores || []).map(s => Object.assign({}, s)) });
  return J(ctx0.studioChecks_(clone(data), c));
}

// ---- the week 5 workbook, built through the real pipeline --------------------------------------------------------------

const W5 = JSON.parse(fs.readFileSync(FIX('week5.json'), 'utf8'));
const TRIBUNE_HEAD = ['Semana', 'Sección', 'Para', 'Título', 'Texto', 'Publicar'];
function env5(o) {
  o = o || {};
  const field = makeSheet('Field', [['Field'], [], [], ['Entrant', 'Strikes', 'Alive?']].concat(Object.keys(W5.strikes).map(n => [n, String(W5.strikes[n]), W5.strikes[n] >= 3 ? '' : 'Alive'])));
  const scores = makeSheet('Scores', PF.scoresRows(PF.games5(), PF.WINNER_RES, '2026-10-11 18:00'));
  const picks = makeSheet('Picks_Board', PF.paste());
  const tribune = makeSheet('Tribune', o.tribune || [TRIBUNE_HEAD]);
  const parts = makeWorkbook('participants', [makeSheet('PickEm_Board', PF.board5()), picks, tribune,
    makeSheet('Sheet1', [['Call Sign PickEm', 'Fan of']].concat(Object.keys(W5.fans).map(n => [n, W5.fans[n].nfl || '']))), makeSheet('Picks_Log', [])]);
  const model = makeWorkbook('model', [field, scores]);
  const github = makeGithub(null, { 'editions/index.json': JSON.stringify({ weeks: [] }) });
  const ctx = loadPublisher({ participants: parts, model, github, now: o.now || '2026-10-14T17:00:00Z' });
  return { ctx, parts, model, github, tribune };
}
const mutCount = e => [e.parts, e.model].reduce((n, wb) => n + wb.muts.length + wb.getSheets().reduce((m, sh) => m + sh.log.mut.length, 0), 0) + e.github.state.puts.length + e.ctx._propWrites.length;

// ---------------------------------------------------------------------------------------------------------------------

/** A green week 14 ready to publish over the given Tribune tab. */
function publishEnv(tribune) {
  const e = env5({ tribune: clone(tribune) });
  const data = clone(W14);
  e.ctx.studioAssemble_ = () => ({ data: clone(data), scores: scoresOf(data, 14), survivorWarn: [], editionWeeks: [5, 6, 7, 8, 9, 10, 11, 12, 13], prevEdition: null });
  e.ctx.now_ = () => new Date('2026-12-16T17:00:00Z');
  let calls = 0;
  e.ctx.publishLeaderboard_ = () => { calls++; return { status: 'published', week: 14, commitSha: 'abc123', updatedAt: 'now', message: 'ok' }; };
  e.published = () => calls;
  e.ctx.webStudioSaveDraft(14, { week: 14, option: 'A', portada: '', rows: clone(ROWS) });
  return e;
}

A.run('Tribune Studio (Studio.js)', [

  // ---- target week ----------------------------------------------------------------------------------------------------
  ['the target week is the calendar week, Thursday to Wednesday, and the playoffs map to 19 to 22 with the Super Bowl as 22', () => {
    const t = s => ctx0.studioTarget_(new Date(s));
    A.equal(t('2026-09-09T15:00:00Z'), 1, 'opener');
    A.equal(t('2026-09-16T17:00:00Z'), 1, 'the Wednesday closes week 1');
    A.equal(t('2026-09-17T12:00:00Z'), 2, 'Thursday opens week 2');
    A.equal(t('2026-12-20T21:55:00Z'), 15, 'Sunday Dec 20 is week 15');
    A.equal(t('2027-01-09T18:00:00Z'), 18, 'week 18 is the last regular week');
    const raw = s => ctx0.nflWeekRaw_(new Date(s));
    const d19 = '2027-01-14T18:00:00Z';
    A.equal(raw(d19), 19, 'calendar week 19');
    A.equal(t(d19), 19, 'wild card');
    A.equal(t('2027-01-21T18:00:00Z'), 20);
    A.equal(t('2027-01-28T18:00:00Z'), 21, 'conference round');
    A.equal(t('2027-02-04T18:00:00Z'), 21, 'the bye week before the Super Bowl is still the conference round edition');
    A.equal(t('2027-02-11T18:00:00Z'), 22, 'Super Bowl week');
    A.equal(t('2027-03-01T18:00:00Z'), 22, 'capped at 22');
  }],

  // ---- the paste block --------------------------------------------------------------------------------------------------
  ['the block parser reads week14_block.csv: 14 rows, every field, with and without BOM, header and CRLF', () => {
    A.ok(BLOCK.charCodeAt(0) === 0xFEFF, 'the fixture itself carries a BOM');
    const a = parse(BLOCK);
    A.equal(a.ok, true, a.error);
    A.equal(a.rows.length, 14);
    A.deep(a.rows[0], { semana: '14', seccion: 'Portada', para: 'Rastaman', titulo: 'Sin Vaqueros, cobran los de Dallas', texto: 'Dallas descansó y sus fans por fin cobraron. El Rastas se llevó la semana en el desempate.', opcion: '' });
    A.deep(a.rows[1], { semana: '14', seccion: 'Firma', para: 'Rastaman', titulo: 'El Rastas', texto: '', opcion: 'A' });
    A.equal(a.rows[2].texto.slice(0, 40), 'Les cuento. Me dicen así porque traigo a');
    A.ok(a.rows[2].texto.includes('"No Woman, No Cry"'), 'doubled quotes come back as one quote');
    A.equal(a.rows[2].opcion, 'A');
    A.equal(a.rows[8].opcion, '', 'shared rows have no option');
    const noBom = parse(BLOCK.slice(1));
    A.deep(noBom.rows, a.rows, 'BOM or not');
    const head = parse('"Semana","Sección","Para","Título","Texto","Opción"\r\n' + BLOCK.slice(1).replace(/\r?\n/g, '\r\n'));
    A.deep(head.rows, a.rows, 'header row ignored, CRLF');
    A.equal(parse(BLOCK.slice(1).replace(/\r?\n/g, '\n')).rows.length, 14, 'LF only');
    const five = parse('"14","Dato","","Un dato","Texto."');
    A.equal(five.ok, true, 'five fields are accepted');
  }],
  ['a row for another week is refused with a message that names the week', () => {
    const bad = parse(BLOCK.replace('"14","Columna","","","Esta semana', '"13","Columna","","","Esta semana'));
    A.equal(bad.ok, false);
    A.match(bad.error, /week 13/);
    A.match(bad.error, /week 14/);
    A.deep(bad.rows || [], [], 'nothing is kept');
    A.equal(parse(BLOCK.replace(/"14"/g, '"15"')).ok, false, 'a whole block of another week');
    A.equal(parse(BLOCK.replace(/"14"/g, '"Wild Card"'), 19).ok, true, 'round names resolve to their week');
  }],
  ['the block parser refuses an unknown Sección, an unknown Opción and an empty block', () => {
    A.match(parse('"14","Chisme","","T","X",""').error, /Chisme/);
    A.match(parse('"14","Columna","","","X","D"').error, /D/);
    A.equal(parse('"14","Portada","","T","X","P2"').ok, true, 'P2 is a valid Portada option');
    A.equal(parse('"14","Columna","","","X","P2"').ok, false, 'P2 is only for Portada');
    A.equal(parse('').ok, false);
    A.equal(parse('   \n  ').ok, false);
  }],

  // ---- lint -------------------------------------------------------------------------------------------------------------
  ['the lint of week14_block.csv equals the commissioner\'s expected report, whole object', () => {
    const rep = lintOf(ROWS, 'A', W14, { prev: null });
    A.deep(rep, EXPECTED);
    A.equal(rep.columnaWords, 172);
    A.equal(rep.distinctNames, 10);
    A.deep(rep.lastPlace, ['Steel Man']);
    A.equal(rep.lastPlaceRows, 0);
  }],
  ['Columna B and C rows never count for option A, and the option switches the Firma and the paragraphs', () => {
    const other = ROWS.concat([
      { semana: '14', seccion: 'Firma', para: '', titulo: 'Don Beto', texto: 'tamalero', opcion: 'B' },
      { semana: '14', seccion: 'Columna', para: '', titulo: '', texto: 'Doña Chela dice que Steel Man no paga.', opcion: 'B' }]);
    A.deep(lintOf(other, 'A', W14, {}), EXPECTED, 'A is unchanged');
    const b = lintOf(other, 'B', W14, {});
    A.ok(rule(b, 'columna_filas'), 'B has one paragraph');
    A.equal(b.lastPlaceRows, 1, 'Steel Man in B');
  }],
  ['blocking: a Para that is not a call sign (Todos, a list and the Edición theme key are fine)', () => {
    const rows = clone(ROWS); rows[9].para = 'Nadie';
    A.ok(rule(lintOf(rows), 'para_desconocido'));
    rows[9].para = 'Todos'; A.ok(!rule(lintOf(rows), 'para_desconocido'), 'Todos');
    rows[9].para = 'Abogado, SinCasco'; A.ok(!rule(lintOf(rows), 'para_desconocido'), 'comma list');
    rows[9].para = 'abogado'; A.ok(!rule(lintOf(rows), 'para_desconocido'), 'case does not matter');
    const ed = ROWS.concat([{ semana: '14', seccion: 'Edición', para: 'gracias', titulo: 'EDICIÓN DE GRACIAS', texto: '', opcion: '' }]);
    A.ok(!rule(lintOf(ed), 'para_desconocido'), 'the Edición Para is a theme key');
  }],
  ['blocking: Portada headline over 45 characters, deck over 90', () => {
    const rows = clone(ROWS);
    rows[0].titulo = 'x'.repeat(45); A.ok(!rule(lintOf(rows), 'portada_titulo'), '45 is fine');
    rows[0].titulo = 'x'.repeat(46); A.ok(rule(lintOf(rows), 'portada_titulo'), '46 blocks');
    rows[0].texto = 'x'.repeat(90); A.ok(!rule(lintOf(rows), 'portada_deck'), '90 is fine');
    rows[0].texto = 'x'.repeat(91); A.ok(rule(lintOf(rows), 'portada_deck'), '91 blocks');
  }],
  ['blocking: a Columna or Clasificado sentence over 80 characters, a calaverita line over 34', () => {
    const rows = clone(ROWS);
    rows[3].texto = 'a'.repeat(79) + '. Corta.'; A.ok(!rule(lintOf(rows), 'oracion_larga'), '80 is fine');
    rows[3].texto = 'a'.repeat(80) + '. Corta.'; A.ok(rule(lintOf(rows), 'oracion_larga'), '81 blocks, Columna');
    const rows2 = clone(ROWS); rows2[10].texto = 'b'.repeat(81) + '.';
    const rep = lintOf(rows2); A.ok(rule(rep, 'oracion_larga'), '81 blocks, Clasificado');
    A.equal(rep.blocking.filter(f => f.rule === 'oracion_larga')[0].row, 11, 'it names the row');
    const cal = clone(ROWS).concat([{ semana: '14', seccion: 'Dato', para: '', titulo: 'Calaverita', texto: 'a'.repeat(34) + ' / dos / tres / cuatro', opcion: '' }]);
    A.ok(!rule(lintOf(cal), 'calaverita_larga'), '34 is fine');
    cal[cal.length - 1].texto = 'a'.repeat(35) + ' / dos / tres / cuatro';
    A.ok(rule(lintOf(cal), 'calaverita_larga'), '35 blocks');
  }],
  ['blocking: Columna with 4 or 8 rows, a paragraph of 4 sentences, words under 150 or over 180', () => {
    const rows = clone(ROWS), cols = rows.map((r, i) => r.seccion === 'Columna' ? i : -1).filter(i => i >= 0);
    A.equal(cols.length, 6);
    A.ok(!rule(lintOf(rows), 'columna_filas'), '6 rows');
    const five = rows.filter((r, i) => i !== cols[5]); A.ok(!rule(lintOf(five), 'columna_filas'), '5 rows');
    const four = rows.filter((r, i) => i !== cols[5] && i !== cols[4]); A.ok(rule(lintOf(four), 'columna_filas'), '4 rows');
    const eight = rows.concat([rows[cols[0]], rows[cols[1]]]); A.ok(rule(lintOf(eight), 'columna_filas'), '8 rows');
    const four3 = clone(ROWS); four3[cols[1]].texto = 'Uno. Dos. Tres. Cuatro.';
    A.ok(rule(lintOf(four3), 'columna_parrafo'), '4 sentences');
    const few = lintOf(four); A.ok(rule(few, 'columna_palabras'), 'under 150 words');
    const many = clone(ROWS); many[cols[0]].texto += ' ' + Array(10).fill('palabra').join(' ') + '.';
    A.equal(lintOf(many).columnaWords, 182); A.ok(rule(lintOf(many), 'columna_palabras'), '182 words');
    const edge = clone(ROWS); edge[cols[0]].texto += ' ' + Array(8).fill('palabra').join(' ') + '.';
    A.equal(lintOf(edge).columnaWords, 180); A.ok(!rule(lintOf(edge), 'columna_palabras'), '180 words is the top');
  }],
  ['blocking: 3 or 7 Clasificados, a Clasificado with an empty Para', () => {
    const rows = clone(ROWS), ads = rows.map((r, i) => r.seccion === 'Clasificado' ? i : -1).filter(i => i >= 0);
    A.ok(!rule(lintOf(rows.filter((r, i) => i !== ads[5] && i !== ads[4])), 'clasificados_cantidad'), '4 are fine');
    A.ok(rule(lintOf(rows.filter((r, i) => i !== ads[5] && i !== ads[4] && i !== ads[3])), 'clasificados_cantidad'), '3');
    A.ok(rule(lintOf(rows.concat([rows[ads[0]]])), 'clasificados_cantidad'), '7');
    const empty = clone(ROWS); empty[ads[2]].para = '';
    const rep = lintOf(empty); A.ok(rule(rep, 'clasificado_sin_para')); A.equal(rep.blocking.filter(f => f.rule === 'clasificado_sin_para')[0].row, ads[2] + 1);
  }],
  ['blocking: a participant in more than 2 rows (the Firma counts), the last place in more than 1 row', () => {
    const rows = clone(ROWS);
    rows[10].texto = 'Casco de oso, sin estrenar. Rastaman lo vio pasar.';
    A.ok(rule(lintOf(rows), 'nombre_repetido'), 'Rastaman in 3 rows');
    const apodo = clone(ROWS); apodo[10].texto = 'Casco de oso. El Rastas no lo compró.';
    A.ok(rule(lintOf(apodo), 'nombre_repetido'), 'an apodo counts as the same participant');
    const lp = clone(ROWS); lp[10].texto = 'Casco de oso. Steel Man no lo compró.';
    A.ok(!rule(lintOf(lp), 'ultimo_lugar'), 'once is the budget');
    lp[11].texto = 'Fe de oso. Steel Man tampoco.'; const rep = lintOf(lp);
    A.ok(rule(rep, 'ultimo_lugar'), 'twice blocks'); A.equal(rep.lastPlaceRows, 2);
  }],
  ['blocking: no Portada, no Firma for the picked option, an em dash, a semicolon', () => {
    A.ok(rule(lintOf(ROWS.filter(r => r.seccion !== 'Portada')), 'sin_portada'));
    A.ok(rule(lintOf(ROWS.filter(r => r.seccion !== 'Firma')), 'sin_firma'));
    const dash = clone(ROWS); dash[10].texto = 'Casco de oso — sin estrenar.';
    A.ok(rule(lintOf(dash), 'guion_largo'));
    const semi = clone(ROWS); semi[10].texto = 'Casco de oso; sin estrenar.';
    A.ok(rule(lintOf(semi), 'punto_y_coma'));
    const title = clone(ROWS); title[0].titulo = 'Titular; con punto y coma';
    A.ok(rule(lintOf(title), 'punto_y_coma'), 'in any field');
  }],
  ['blocking: an albur row about Andrea\'s Picks or Juan1768, only when the block carries estilo', () => {
    const rows = clone(ROWS); rows[8].estilo = 'albur';
    A.ok(rule(lintOf(rows), 'albur_protegido'), 'the Juan1768 Clasificado marked albur');
    rows[8].estilo = 'carrilla'; A.ok(!rule(lintOf(rows), 'albur_protegido'));
    delete rows[8].estilo; A.ok(!rule(lintOf(rows), 'albur_protegido'), 'no estilo, no check');
  }],
  ['warnings: ad type, figures, spreads, raya in Survivor, name count, tie without desempate, carne asada, last place two weeks running', () => {
    const rows = clone(ROWS);
    A.ok(rule(lintOf(rows), 'tipo_clasificado', 'warn'), 'SE COMPRA');
    rows[13].titulo = 'SE VENDE'; A.ok(!rule(lintOf(rows), 'tipo_clasificado', 'warn'));
    rows[10].texto = 'Casco de oso. Le puso 40 y 50 puntos.'; A.ok(rule(lintOf(rows), 'cifras_clasificado', 'warn'), 'two figures in an ad');
    A.ok(!rule(lintOf(ROWS), 'cifras_clasificado', 'warn'), 'one figure and the call sign digits do not count');
    const col = clone(ROWS); col[3].texto += ' Dio 10, 20 y 30.'; A.ok(rule(lintOf(col), 'cifras_columna', 'warn'), 'three figures in a Columna');
    const sp = clone(ROWS); sp[10].texto = 'Los Bears -7 no cubrieron.'; A.ok(rule(lintOf(sp), 'spread', 'warn'), 'a spread');
    const half = clone(ROWS); half[10].texto = 'Perdió por 3.5 puntos.'; A.ok(rule(lintOf(half), 'spread', 'warn'), '3.5');
    const raya = clone(ROWS); raya[8].texto = 'Llegó a la raya de Survivor y se quedó.'; A.ok(rule(lintOf(raya), 'raya_survivor', 'warn'));
    A.ok(rule(lintOf(ROWS.filter(r => r.titulo !== 'SE VENDE' && r.titulo !== 'Q.E.P.D.')), 'nombres_cantidad', 'warn'), 'fewer than 10 names');
    const tie = clone(ROWS); tie[0].texto = 'Dallas descansó y sus fans cobraron.'; A.ok(rule(lintOf(tie), 'empate_sin_desempate', 'warn'), 'a tie at the top and no desempate');
    const prev = { prev: { tribune: { columna: [{ texto: 'Kinky hizo la carne asada.' }], clasificados: [], datos: [] } } };
    const carne = clone(ROWS); carne[13].texto = 'Kinky organizó la carne asada otra vez.';
    A.ok(rule(lintOf(carne, 'A', W14, prev), 'carne_asada', 'warn'), 'carne asada in consecutive editions');
    A.ok(!rule(lintOf(carne, 'A', W14, {}), 'carne_asada', 'warn'), 'no previous edition, nothing to compare');
    const twice = clone(ROWS); twice[10].texto = 'Casco de oso. Steel Man lo compró.';
    A.ok(rule(lintOf(twice, 'A', W14, { prev: { tribune: { columna: [{ texto: 'Steel Man otra vez.' }], clasificados: [], datos: [] } } }), 'ultimo_lugar_seguido', 'warn'));
  }],
  ['the findings carry rule, level, row and a readable English text', () => {
    const rows = clone(ROWS); rows[0].titulo = 'x'.repeat(50);
    const f = J(ctx0.studioFindings_(ctx0.studioLint_(clone(rows), 'A', clone(W14), {}, '')));
    const hit = f.filter(x => x.rule === 'portada_titulo')[0];
    A.equal(hit.level, 'block'); A.equal(hit.row, 1); A.match(hit.text, /45/);
    A.ok(f.some(x => x.rule === 'tipo_clasificado' && x.level === 'warn'));
    A.ok(f.every(x => x.text && !/undefined|NaN/.test(x.text)));
  }],

  // ---- the nine checks ----------------------------------------------------------------------------------------------------
  ['week 14: all nine checks are green, with the Survivor champion in the detail', () => {
    const res = run(W14, green(W14, 14));
    A.deep(res.checks.map(c => c.key), ['perf', 'win', 'gp', 'res', 'scores', 'surv', 'arch', 'draft', 'lint']);
    A.deep(res.checks.map(c => c.state), Array(9).fill('ok'), res.checks.filter(c => c.state !== 'ok').map(c => c.key + ': ' + c.detail).join(' | '));
    A.equal(res.ready, true); A.equal(res.count, 9); A.equal(res.week, 14);
    A.match(byKey(res).surv.detail, /Decided in week 14.*Osos de Grayslake/);
    A.equal(res.summary.title, 'Ready to publish');
    A.deep(res.checks.map(c => c.group), ['Pick\u2019em', 'Pick\u2019em', 'Pick\u2019em', 'Pick\u2019em', 'Games', 'Survivor', 'Tribune', 'Tribune', 'Tribune']);
    A.ok(res.checks.every(c => c.title && typeof c.detail === 'string' && Array.isArray(c.steps)));
  }],
  ['week 5: all nine checks are green on the real week 5 pipeline (no Survivor decision, every alive entrant has a pick)', () => {
    const e = env5(); e.ctx.publishLeaderboard();                        // the real publisher stores Picks_Log and builds data.json
    const d = JSON.parse(e.github.state.files['data.json'].text);
    A.equal(d.week, 5);
    d.survivor = { entrants: {}, decidedWeek: null, champion: [], runnerUp: [] };
    Object.keys(d.strikes).forEach(n => { d.survivor.entrants[n] = { picks: [[5, 'DAL', 'W']], strikes: d.strikes[n], out: d.strikes[n] >= 3 ? 5 : null }; });
    const res = run(d, green(d, 5, { rows: okRows(5), editionWeeks: [] }));
    A.deep(res.checks.map(c => c.state), Array(9).fill('ok'), res.checks.filter(c => c.state !== 'ok').map(c => c.key + ': ' + c.detail).join(' | '));
  }],
  ['a week missing from PickEm_Board opens check 1 with the paste steps in the commissioner\'s order', () => {
    const d = clone(W14); d.week = 13; d.pickem.forEach(p => { p.weeks.pop(); }); d.winners.pop();
    const res = run(d, green(d, 14, { scores: scoresOf(W14, 14) }));
    const k = byKey(res);
    A.equal(k.perf.state, 'open'); A.match(k.perf.steps[0], /PickEm_Board/);
    A.equal(res.ready, false); A.equal(res.summary.title, 'Not ready to publish');
    A.ok(res.count < 9);
  }],
  ['a week that is not final yet waits (orange) on check 1 and check 5, with FETCH RESULTS as the step', () => {
    const d = clone(W14); d.week = 13; d.pickem.forEach(p => { p.weeks.pop(); }); d.winners.pop();
    const res = run(d, green(d, 14, { scores: [] }));
    const k = byKey(res);
    A.equal(k.perf.state, 'wait'); A.equal(k.scores.state, 'wait');
    A.ok(k.scores.steps.some(s => /FETCH RESULTS/.test(s)));
    A.equal(run(W14, green(W14, 14, { scores: scoresOf(W14, 14).slice(0, 10) })).checks[4].state, 'wait', 'five games still to play');
  }],
  ['Group Picks missing for a player or the week opens check 3 and 4 with the Picks_Board steps, then Picks_Log, then Publicar', () => {
    const d = clone(W14); delete d.picks['14'].p['Rastaman'];
    const k = byKey(run(d, green(d, 14)));
    A.equal(k.gp.state, 'open'); A.match(k.gp.detail, /Rastaman/); A.match(k.gp.steps.join(' '), /Picks_Board/);
    const d2 = clone(W14); delete d2.picks['14'];
    const k2 = byKey(run(d2, green(d2, 14, { scores: scoresOf(W14, 14) })));
    A.equal(k2.gp.state, 'open'); A.equal(k2.res.state, 'open');
  }],
  ['a game with no result opens check 4 and lists it, with what Picks_Log needs', () => {
    const d = clone(W14); d.picks['14'].g[10][3] = null; d.picks['14'].g[3][3] = null;
    const c = byKey(run(d, green(d, 14))).res;
    A.equal(c.state, 'open');
    A.match(c.detail, /11/); A.match(c.detail, /4/);
    A.ok(c.steps.some(s => /Picks_Log/.test(s)), 'Picks_Log step');
    A.ok(c.steps.some(s => /Publicar/.test(s)), 'Publicar last');
    A.match(c.steps[c.steps.length - 1], /Publicar/);
  }],
  ['picks that do not add up to a player\'s Yahoo score open check 4 and name the player', () => {
    const d = clone(W14); d.pickem[3].weeks[13] += 7;
    d.pickem[3].total += 7; d.pickem[3].dropped = d.pickem[3].dropped;
    const k = byKey(run(d, green(d, 14)));
    A.equal(k.res.state, 'open'); A.match(k.res.detail, new RegExp(d.pickem[3].name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }],
  ['totals that do not match Yahoo (sum minus the dropped week) open check 1, the winner outside the top scorers opens check 2', () => {
    const d = clone(W14); d.pickem[0].total += 1;
    const k = byKey(run(d, green(d, 14)));
    A.equal(k.perf.state, 'open'); A.match(k.perf.detail, new RegExp(d.pickem[0].name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    const d2 = clone(W14); d2.winners[13] = ['Steel Man'];
    A.equal(byKey(run(d2, green(d2, 14))).win.state, 'open', 'a winner who did not score the top');
    const d3 = clone(W14); d3.winners[13] = [];
    A.equal(byKey(run(d3, green(d3, 14))).win.state, 'open', 'no winner marked');
  }],
  ['a tie at the top is a note, not a fail', () => {
    const k = byKey(run(W14, green(W14, 14)));
    A.equal(k.win.state, 'ok'); A.match(k.win.detail, /desempate/);
  }],
  ['Survivor: green when decided, open with the Field mismatch or a missing week pick, orange never', () => {
    const d = clone(W14); d.survivor.decidedWeek = null; d.survivor.champion = [];
    d.survivor.entrants['Osos de Grayslake'].picks.pop();
    const k = byKey(run(d, green(d, 14)));
    A.equal(k.surv.state, 'open'); A.match(k.surv.detail, /Osos de Grayslake/); A.match(k.surv.detail, /14/);
    const d2 = clone(W14); delete d2.survivor;
    A.equal(byKey(run(d2, green(d2, 14))).surv.state, 'open', 'no Survivor block');
    const c = green(W14, 14); c.survivorWarn = ['Survivor: Abogado, las rayas no coinciden con Field.'];
    const dd = clone(W14); dd.survivor.decidedWeek = null;
    A.equal(byKey(run(dd, c)).surv.state, 'open', 'a publisher warning about the grid');
  }],
  ['editions: the four before the week must be archived, from week 5 up', () => {
    const k = byKey(run(W14, green(W14, 14, { editionWeeks: [5, 6, 7, 8, 9, 10, 11, 13] })));
    A.equal(k.arch.state, 'open'); A.match(k.arch.detail, /12/);
    const k5 = byKey(run(W14, green(W14, 14, { editionWeeks: [] })));
    A.equal(k5.arch.state, 'open', 'weeks 10 to 13 are missing');
    const d = clone(W14); d.week = 6;
    A.equal(byKey(run(W14, Object.assign(green(W14, 14), { target: 14 }))).arch.state, 'ok');
  }],
  ['draft checks: no draft opens 8 and 9, no picked Columna Firma opens 8, a blocking finding opens 9 and names the rule', () => {
    const none = byKey(run(W14, green(W14, 14, { draft: null })));
    A.equal(none.draft.state, 'open'); A.equal(none.lint.state, 'open');
    A.ok(none.draft.steps.some(s => /Paste block/.test(s)));
    const nof = byKey(run(W14, green(W14, 14, { rows: ROWS.filter(r => r.seccion !== 'Firma') })));
    A.equal(nof.draft.state, 'open');
    const long = clone(ROWS); long[0].titulo = 'x'.repeat(60);
    const bad = byKey(run(W14, green(W14, 14, { rows: long })));
    A.equal(bad.draft.state, 'ok'); A.equal(bad.lint.state, 'open'); A.match(bad.lint.detail, /45/);
    const stale = byKey(run(W14, green(W14, 14, { draft: { week: 13, rows: ROWS, option: 'A', portada: '' } })));
    A.equal(stale.draft.state, 'open', 'a draft of another week');
  }],

  // ---- the draft in user properties ---------------------------------------------------------------------------------------
  ['the draft is chunked under 9 KB per property, round trips with its edits and drops stale chunks', () => {
    const e = env5();
    const big = { week: 5, option: 'B', portada: 'P2', rows: [] };
    for (let i = 0; i < 40; i++) big.rows.push({ semana: '5', seccion: 'Columna', para: '', titulo: '', texto: 'Párrafo número ' + i + ' con acentos y ñ. '.repeat(30), opcion: 'A' });
    e.ctx.webStudioSaveDraft(5, big);
    const keys = Object.keys(e.ctx._userProps);
    A.ok(keys.length > 1, 'more than one chunk: ' + keys.length);
    A.ok(keys.every(k => /^studio\.draft\.05/.test(k)), 'one key family per week');
    A.ok(keys.every(k => Buffer.byteLength(e.ctx._userProps[k], 'utf8') <= 9000), 'each value under 9 KB');
    A.deep(J(e.ctx.webStudioDraft(5)).rows, big.rows);
    A.equal(J(e.ctx.webStudioDraft(5)).option, 'B');
    A.equal(J(e.ctx.webStudioDraft(5)).portada, 'P2');
    e.ctx.webStudioSaveDraft(5, { week: 5, option: 'A', portada: '', rows: [big.rows[0]] });
    A.equal(Object.keys(e.ctx._userProps).length, 2, 'stale chunks are gone (one chunk and the count)');
    A.equal(e.ctx.webStudioDraft(6), null, 'no draft for another week');
    A.equal(Object.keys(e.ctx._userProps).some(k => /secret|token/i.test(k)), false);
  }],

  // ---- read only status ----------------------------------------------------------------------------------------------------
  ['webStudioStatus writes nothing: no cell, format, tab, note, property or commit, even with a paste waiting that Picks_Log does not hold yet', () => {
    const e = env5();
    const before = mutCount(e);
    const st = J(e.ctx.webStudioStatus());
    A.equal(mutCount(e), before, 'the write spy saw no call');
    A.equal(e.github.state.puts.length, 0, 'no commit');
    A.equal(st.week, 5);
    A.equal(st.checks.length, 9);
    const k = byKey(st);
    A.equal(k.perf.state, 'ok', 'PickEm_Board has week 5');
    A.equal(k.gp.state, 'open', 'the paste is in Picks_Board but not stored in Picks_Log: Publicar stores it');
    A.match(k.gp.steps.join(' '), /Publicar/);
    A.equal(st.ready, false);
    A.equal(st.brief, null, 'no brief until checks 1 to 7 are green');
    A.equal(mutCount(e), before, 'still nothing after building the answer');
  }],
  ['once the publisher has stored the paste, the same status call goes green on checks 1 to 5', () => {
    const e = env5(); e.ctx.publishLeaderboard();
    const before = mutCount(e);
    const k = byKey(J(e.ctx.webStudioStatus()));
    ['perf', 'win', 'gp', 'res', 'scores'].forEach(x => A.equal(k[x].state, 'ok', x + ': ' + k[x].detail));
    A.equal(mutCount(e), before, 'read only again');
  }],

  // ---- publish ---------------------------------------------------------------------------------------------------------------
  ['webStudioPublish refuses while a check is red: it takes the lock once, writes nothing and never calls the publisher', () => {
    const e = env5();
    let published = 0; e.ctx.publishLeaderboard_ = () => { published++; return {}; };
    const before = mutCount(e);
    const r = J(e.ctx.webStudioPublish(5, 'A', ''));
    A.equal(r.status, 'refused'); A.match(r.message, /check/i);
    A.ok(Array.isArray(r.open) && r.open.length > 0, 'it lists the open checks');
    A.equal(published, 0); A.equal(mutCount(e), before); A.equal(e.tribune.rows().length, 1, 'the Tribune tab is untouched');
    A.equal(e.ctx._lock.tries.length, 1, 'one tryLock'); A.equal(e.ctx._lock.releases, 1, 'and it is released');
  }],
  ['webStudioPublish on green: unticks the old rows of the week, appends the picked rows in page order, ticked, then runs the publisher once', () => {
    const old = [TRIBUNE_HEAD,
      ['13', 'Portada', '', 'Semana vieja', 'Texto', true],
      ['14', 'Portada', '', 'Borrador viejo', 'Texto', true],
      ['14', 'Columna', '', '', 'Párrafo viejo.', true],
      ['14', 'Dato', '', 'Dato viejo', 'Texto.', false],
      ['Survivor', 'Portada', '', 'Titular del EXTRA', 'Texto.', true]];
    const e = env5({ tribune: old });
    const data = clone(W14);
    e.ctx.studioAssemble_ = () => ({ data: clone(data), scores: scoresOf(data, 14), survivorWarn: [], editionWeeks: [5, 6, 7, 8, 9, 10, 11, 12, 13], prevEdition: null });
    e.ctx.now_ = () => new Date('2026-12-16T17:00:00Z');
    let calls = 0, order = [];
    e.ctx.publishLeaderboard_ = () => { calls++; order.push(e.tribune.rows().length); A.equal(e.ctx._lock.held, true, 'the script lock is still held while the publisher runs'); return { status: 'published', week: 14, commitSha: 'abc123', updatedAt: 'now', message: 'ok' }; };
    const shuffled = clone(ROWS.slice(8).concat(ROWS.slice(0, 8)));       // Clasificados first: the page order of the sections is the app's job
    e.ctx.webStudioSaveDraft(14, { week: 14, option: 'A', portada: '', rows: shuffled.concat([{ semana: '14', seccion: 'Columna', para: '', titulo: '', texto: 'Opción B no se publica.', opcion: 'B' }]) });
    const r = J(e.ctx.webStudioPublish(14, 'A', ''));
    A.equal(r.status, 'published', JSON.stringify(r));
    A.equal(r.commitSha, 'abc123');
    A.equal(r.share, 'https://calakmul5.github.io/fourth-and-beers/s/14/');
    A.equal(calls, 1, 'the publisher runs once');
    A.equal(e.ctx._lock.tries.length, 1); A.equal(e.ctx._lock.releases, 1);
    A.ok(e.tribune.rows().slice(6).every(r => r.length <= 6 || r.slice(6).every(x => x === '' || x == null)), 'no Opción column written');
    const rows = e.tribune.rows().map(r => r.slice(0, 6));
    A.equal(rows.length, 6 + 14, 'five old rows plus 14 new ones');
    A.equal(rows[1][5], true, 'week 13 stays ticked');
    A.equal(rows[2][5], false, 'week 14 Portada unticked'); A.equal(rows[2][3], 'Borrador viejo', 'and kept, not deleted');
    A.equal(rows[3][5], false, 'week 14 Columna unticked');
    A.equal(rows[5][5], true, 'the Survivor EXTRA row stays ticked');
    const fresh = rows.slice(6);
    A.deep(fresh.map(r => r[1]), ['Portada', 'Firma', 'Columna', 'Columna', 'Columna', 'Columna', 'Columna', 'Columna', 'Clasificado', 'Clasificado', 'Clasificado', 'Clasificado', 'Clasificado', 'Clasificado'], 'page order');
    A.ok(fresh.every(r => r[5] === true), 'every new row ticked');
    A.ok(fresh.every(r => String(r[0]) === '14'), 'week 14');
    A.equal(fresh[2][4].slice(0, 11), 'Les cuento.', 'story order kept inside the Columna');
    A.ok(!fresh.some(r => /Opción B/.test(r[4])), 'the other option is not written');
    A.ok(e.tribune.log.checkboxes.length > 0, 'the checkbox format is applied to the new rows');
  }],
  ['publish appends after the last row with content: prefilled Sección and unticked boxes are empty rows', () => {
    const filler = []; for (let i = 0; i < 40; i++) filler.push(['', 'Clasificado', '', '', '', false]);
    const e = publishEnv([TRIBUNE_HEAD, ['13', 'Portada', '', 'Semana vieja', 'Texto', true]].concat(filler));
    const r = J(e.ctx.webStudioPublish(14, 'A', ''));
    A.equal(r.status, 'published', JSON.stringify(r));
    A.equal(e.tribune.rows()[2][3], 'Sin Vaqueros, cobran los de Dallas', 'the block starts on row 3, right after the content');
    A.equal(String(e.tribune.rows()[2][0]), '14');
  }],
  ['publish puts the current dropdown on its rows before writing, so an old strict list cannot refuse Firma', () => {
    const e = publishEnv([TRIBUNE_HEAD]);
    const old = e.ctx.SpreadsheetApp.newDataValidation().requireValueInList(['Portada', 'Columna', 'Clasificado', 'Dato'], true).setAllowInvalid(false).build();
    e.tribune.getRange(2, 2, 999, 1).setDataValidation(old);
    const r = J(e.ctx.webStudioPublish(14, 'A', ''));
    A.equal(r.status, 'published', JSON.stringify(r));
    A.equal(e.tribune.rows()[2][1], 'Firma');
    A.deep(J(e.tribune.vmap(3, 2).list), ['Portada', 'Columna', 'Clasificado', 'Dato', 'Edición', 'Firma', 'Edicto']);
    A.equal(e.tribune.vmap(3, 2).allowInvalid, false, 'still strict');
  }],
  ['publish adds rows when the block runs past the last row of the tab', () => {
    const many = [TRIBUNE_HEAD]; for (let i = 0; i < 994; i++) many.push(['12', 'Dato', '', 'Dato', 'Texto.', false]);
    const e = publishEnv(many);
    A.equal(e.tribune.getMaxRows(), 1000);
    const r = J(e.ctx.webStudioPublish(14, 'A', ''));
    A.equal(r.status, 'published', JSON.stringify(r));
    A.equal(e.tribune.getMaxRows(), 995 + 14, 'exactly as many rows as the block needs');
    A.equal(String(e.tribune.rows()[995 + 13][0]), '14', 'the last row of the block landed');
  }],
  ['a publish that fails mid-write leaves the tab as it was, old ticks included, and never runs the publisher', () => {
    const old = [TRIBUNE_HEAD, ['14', 'Portada', '', 'Borrador viejo', 'Texto', true], ['', 'Clasificado', '', '', '', false]];
    const snap = sh => { const out = sh.rows().map(r => [0, 1, 2, 3, 4, 5].map(i => r[i] == null ? '' : r[i])); while (out.length && out[out.length - 1].every(c => c === '' || c === false)) out.pop(); return out; };
    for (const failing of [1, 2, 'call']) {       // 1: after the new rows, unticked. 2: after the ticks and unticks. call: a write throws
      const e = publishEnv(old);
      const before = snap(e.tribune);
      let flushes = 0;
      const list = () => J(e.tribune.vmap(4, 2) && e.tribune.vmap(4, 2).list), rule = list();
      e.ctx.SpreadsheetApp.flush = () => {
        if (++flushes === 1) A.ok(e.tribune.rows().slice(2).every(r => r[5] !== true), 'the new rows are still unticked at the first flush');
        if (flushes === failing) throw new Error('Service error on flush ' + failing);
      };
      if (failing === 'call') {       // the untick of the old row is refused, once
        const real = e.tribune.getRange.bind(e.tribune);
        let thrown = false;
        e.tribune.getRange = (a, b, c, d) => { const rg = real(a, b, c, d); if (a === 2 && b === 6 && !thrown) rg.setValue = () => { thrown = true; throw new Error('Service error on flush call'); }; return rg; };
      }
      const r = J(e.ctx.webStudioPublish(14, 'A', ''));
      A.equal(r.status, 'error', JSON.stringify(r)); A.match(r.message, new RegExp('flush ' + failing));
      A.deep(snap(e.tribune), before, 'failure ' + failing);
      A.deep(list(), rule, 'the validation is back too');
      A.equal(e.published(), 0); A.equal(e.ctx._lock.releases, 1);
    }
  }],
  ['webStudioPublish refuses a week that is not the one data.json will publish, and a lint block, and a busy lock', () => {
    const e = env5();
    const data = clone(W14);
    e.ctx.studioAssemble_ = () => ({ data: clone(data), scores: scoresOf(data, 14), survivorWarn: [], editionWeeks: [5, 6, 7, 8, 9, 10, 11, 12, 13], prevEdition: null });
    e.ctx.now_ = () => new Date('2026-12-16T17:00:00Z');
    let calls = 0; e.ctx.publishLeaderboard_ = () => { calls++; return {}; };
    e.ctx.webStudioSaveDraft(14, { week: 14, option: 'A', portada: '', rows: ROWS });
    A.match(J(e.ctx.webStudioPublish(13, 'A', '')).message, /week 13/, 'the page asked for another week');
    const long = clone(ROWS); long[0].titulo = 'x'.repeat(60);
    e.ctx.webStudioSaveDraft(14, { week: 14, option: 'A', portada: '', rows: long });
    const r = J(e.ctx.webStudioPublish(14, 'A', ''));
    A.equal(r.status, 'refused'); A.match(r.message, /portada_titulo|45/);
    A.equal(calls, 0);
    const busy = env5(); busy.ctx._lock.busy = true;
    A.equal(J(busy.ctx.webStudioPublish(5, 'A', '')).status, 'busy');
  }],

  ['a block with no Opción column needs no option: check 8 and the publish go green without one', () => {
    const rows = clone(ROWS).map(r => { delete r.opcion; return r; });
    const e = env5(); const data = clone(W14);
    e.ctx.studioAssemble_ = () => ({ data: clone(data), scores: scoresOf(data, 14), survivorWarn: [], editionWeeks: [5, 6, 7, 8, 9, 10, 11, 12, 13], prevEdition: null });
    e.ctx.now_ = () => new Date('2026-12-16T17:00:00Z');
    e.ctx.publishLeaderboard_ = () => ({ status: 'published', week: 14, commitSha: 'abc', updatedAt: 'now', message: 'ok' });
    e.ctx.webStudioSaveDraft(14, { week: 14, option: '', portada: '', rows });
    const st = J(e.ctx.webStudioStatus());
    A.equal(byKey(st).draft.state, 'ok', byKey(st).draft.detail);
    A.equal(st.ready, true);
    A.equal(J(e.ctx.webStudioPublish(14, '', '')).status, 'published');
    // and a block that does carry options still needs one
    const e2 = env5(); e2.ctx.studioAssemble_ = e.ctx.studioAssemble_; e2.ctx.now_ = e.ctx.now_;
    e2.ctx.webStudioSaveDraft(14, { week: 14, option: '', portada: '', rows: ROWS });
    A.equal(byKey(J(e2.ctx.webStudioStatus())).draft.state, 'open');
  }],
  ['the brief in the playoffs reads the round, never the regular season arrays', () => {
    const d = clone(W14); d.week = 19; d.regularWeek = 18;
    d.pickem.forEach(p => { p.weeks = p.weeks.concat([50, 40, 30, 20]).slice(0, 18); });
    d.playoffs = { week: 19, rounds: 1, pickem: d.pickem.map((p, i) => ({ name: p.name, weeks: [100 - i], total: 100 - i })), winners: [[d.pickem[0].name]] };
    const b = ctx0.studioBrief_(d, { target: 19, prevEdition: null, lastEditions: [], facts: [] });
    A.noMatch(b, /undefined|NaN|\[object/);
    A.match(b, new RegExp('Winner: ' + d.pickem[0].name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' with 100'));
  }],
  ['Studio.js never calls the writers of the publisher, and never clears or deletes anything', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'gas', 'Studio.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    A.noMatch(src, /\b(buildData_|syncPicks_|readPlayoffs_|ensureNote_|reportStatus_|clearContent|clear\(|deleteRow|deleteSheet|deleteColumn)\b/);
  }],
  ['drafts older than six weeks are pruned when a newer one is saved', () => {
    const e = env5();
    [3, 4, 5, 9, 10].forEach(w => e.ctx.webStudioSaveDraft(w, { week: w, option: 'A', portada: '', rows: [{ semana: String(w), seccion: 'Portada', para: '', titulo: 'T', texto: 'x.' }] }));
    A.equal(e.ctx.webStudioDraft(3), null, 'week 3 is older than 10 minus 6');
    A.ok(e.ctx.webStudioDraft(5), 'week 5 stays'); A.ok(e.ctx.webStudioDraft(10), 'and the newest');
  }],

  // ---- the chat skill's normal output (docs/specs/2026-12-21_tribune_skill_contract) ----------------------------------------
  // block15_madeup.csv is what the rewritten tribune-semanal skill produced from a made-up brief: header row, six columns, Columnas
  // A, B and C with their Firmas, Portadas P2 and P3 and curly apostrophes in Para (it has no doubled quotes, week14_block.csv covers them). It must import and lint clean for
  // every option and every Portada, so a lint change that would reject the skill's normal output fails here.
  ['the skill\'s block (week 15, made up) imports and lints with no finding for A, B and C and every Portada', () => {
    const text = fs.readFileSync(FIX('block15_madeup.csv'), 'utf8');
    const p = J(ctx0.studioParseBlock_(text, 15));
    A.equal(p.ok, true, p.error);
    A.equal(p.rows.length, 29, 'the header row is dropped');
    A.deep(Array.from(new Set(p.rows.map(r => r.opcion))).sort(), ['', 'A', 'B', 'C', 'P2', 'P3']);
    A.ok(p.rows.some(r => /\u2019/.test(r.para)), 'curly apostrophes survive in Para');
    const data = Object.assign(clone(W14), { week: 15 });
    const want = { A: [159, 11], B: [158, 11], C: [154, 10] };
    ['A', 'B', 'C'].forEach(o => ['', 'P2', 'P3'].forEach(por => {
      const rep = J(ctx0.studioLint_(p.rows, o, data, { prev: null }, por));
      const tag = o + ' ' + (por || 'lead');
      A.equal(J(ctx0.studioPick_(p.rows, o, por)).filter(r => r.seccion === 'Portada').map(r => r.opcion).join(), por, tag + ' really picks that Portada');
      A.deep(rep.blocking, [], tag + ' has no blocking finding');
      A.deep(rep.warnings, [], tag + ' has no warning');
      A.equal(rep.columnaWords, want[o][0], tag + ' words'); A.equal(rep.distinctNames, want[o][1], tag + ' names');
      A.ok(rep.maxRows <= 2, tag + ' max rows'); A.equal(rep.lastPlaceRows, 0, tag + ' last place rows');
      A.deep(rep.lastPlace, ['Steel Man']);
    }));
    A.deep(ctx0.studioFindings_(ctx0.studioLint_(p.rows, 'A', data, { prev: null }, '')), [], 'and no finding at all');
  }],
  // block14_realbrief.csv is what the skill produced from the real week 14 brief (brief14_real.txt) after its own self-check.
  ['the skill\'s block from the real week 14 brief imports and lints clean with the lead Portada, and P2 or P3 only raise the tie warning', () => {
    const p = J(ctx0.studioParseBlock_(fs.readFileSync(FIX('block14_realbrief.csv'), 'utf8'), 14));
    A.equal(p.ok, true, p.error);
    A.equal(p.rows.length, 29);
    const want = { A: [151, 10, 2], B: [159, 10, 2], C: [152, 11, 2] };
    ['A', 'B', 'C'].forEach(o => ['', 'P2', 'P3'].forEach(por => {
      const rep = J(ctx0.studioLint_(p.rows, o, clone(W14), { prev: null }, por)), tag = o + ' ' + (por || 'lead');
      A.deep(rep.blocking, [], tag + ' no blocking finding');
      A.equal(rep.columnaWords, want[o][0], tag + ' words'); A.equal(rep.distinctNames, want[o][1], tag + ' names');
      if (!por) A.equal(rep.maxRows, want[o][2], tag + ' max rows'); else A.ok(rep.maxRows <= want[o][2], tag + ' max rows'); A.equal(rep.lastPlaceRows, 0, tag + ' last place rows'); A.deep(rep.lastPlace, ['Steel Man']);
      A.deep(rep.warnings.map(w => w.rule), por ? ['empate_sin_desempate'] : [], tag + (por ? ': the alternative decks do not say en el desempate' : ': the lead deck does'));
    }));
  }],
  ['the playoff brief is titled Week 19 to Week 22, never a round name', () => {
    [19, 20, 21, 22].forEach(w => {
      const d = clone(W14); d.week = w; d.regularWeek = 18;
      const rounds = w - 18;
      d.playoffs = { week: w, rounds, pickem: d.pickem.map((p, i) => ({ name: p.name, weeks: Array.from({ length: rounds }, (_, k) => 100 - i - k), total: 100 - i })), winners: Array.from({ length: rounds }, () => [d.pickem[0].name]) };
      const brief = ctx0.studioBrief_(d, { target: w, prevEdition: null, lastEditions: [], facts: [] }), first = brief.split('\n')[0];
      A.equal(first, 'Week ' + w + ' Tribune brief');
      A.noMatch(brief, /undefined|NaN|\[object/, 'week ' + w + ' reads its own round');
      A.noMatch(first, /wild card|divisional|conferencia|super bowl|ronda|round/i);
    });
  }],
  ['the lint accepts what the skill writes in Para: Todos and a list, blank only where allowed, an Edición row, and Semana round names', () => {
    const data = Object.assign(clone(W14), { week: 15 });
    const rows = J(ctx0.studioParseBlock_(fs.readFileSync(FIX('block15_madeup.csv'), 'utf8'), 15).rows);
    const ad = rows.findIndex(r => r.seccion === 'Clasificado');
    const blocks = f => { const r = clone(rows); f(r); return J(ctx0.studioLint_(r, 'A', data, { prev: null }, '')).blocking.map(b => b.rule); };
    A.deep(blocks(r => { r[ad].para = 'Todos'; }), [], 'Todos');
    A.deep(blocks(r => { r[ad].para = 'KinkyKing, Abogado'; }), [], 'a comma separated list');
    A.deep(blocks(r => { r[ad].para = ''; }), ['clasificado_sin_para'], 'blank Para on a Clasificado is blocked');
    ['muertos', 'gracias'].forEach(t => A.deep(blocks(r => { r.unshift({ semana: '15', seccion: 'Edición', para: t, titulo: 'Banner', texto: 'Tagline.', opcion: '' }); }), [], 'an Edición row with its theme key is not a Para error: ' + t));
    A.deep(blocks(r => { r[r.findIndex(x => x.seccion === 'Portada' && !x.opcion)].para = ''; }), [], 'blank Para on the Portada');
    A.deep(blocks(r => { r[r.findIndex(x => x.seccion === 'Columna')].para = ''; }), [], 'blank Para on a Columna row');
    ['Wild Card', 'Ronda 1', 'Super Bowl', 'Playoffs 4'].forEach(w =>
      A.equal(J(ctx0.studioParseBlock_('"' + w + '","Portada","","T","D.",""', w === 'Super Bowl' || w === 'Playoffs 4' ? 22 : 19)).ok, true, 'Semana ' + w));
  }],

  // ---- the brief ------------------------------------------------------------------------------------------------------------
  ['the brief lists the week, the ladder angles, the Columna A narrators with the last four, the carne asada and the notes, in that order', () => {
    const prevEds = [10, 11, 12, 13].map(w => { const e = require('../editions/semana-' + w + '.json'); return e; });
    const brief = ctx0.studioBrief_(clone(W14), { target: 14, prevEdition: prevEds[3], lastEditions: prevEds, facts: [] });
    A.equal(typeof brief, 'string');
    const heads = ['Week 14', 'Portada ladder', 'Columna A narrators', 'carne asada', 'Notes'];
    let at = -1;
    heads.forEach(h => { const i = brief.indexOf(h); A.ok(i > at, h + ' comes after the previous heading (' + i + ' > ' + at + ')'); at = i; });
    A.match(brief, /Rastaman/, 'the winner');
    A.noMatch(brief, /undefined|NaN|\[object/);
    A.ok(!/Silverback/.test(brief.split('Columna A narrators')[1].split('carne asada')[0].split('Candidates')[1] || ''), 'the Comish never narrates A');
  }],
]);
