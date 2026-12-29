'use strict';
// Mock-GAS tests for gas/Publish.js. Synthetic call signs only, no live Google or GitHub.
const A = require('./assert');
const { makeSheet, makeWorkbook, makeGithub, loadPublisher } = require('./mock_gas');
const PF = require('./picks_fixture');

// ---- Fixtures ---------------------------------------------------------------

const CURLY_1 = 'Chitown’DemBoyz';       // Yahoo uses curly apostrophes
const CURLY_2 = 'Manolito’s winning picks';
const STRAIGHT_1 = CURLY_1.replace('’', "'");

// Yahoo weekly table. Weeks 1 to 3 played (Billy Beaner missed week 2), 4 to 18 still blank.
const PLAYERS = [
  // name, [wk1, wk2, wk3], total, dropped
  ['Silverback', [57, 76, 101], 177, 57],
  ['Jorge_B', [93, 39, 56], 149, 39],
  ['Billy Beaner', [78, 0, 50], 128, 0],
  ['This is our year', [57, 65, 65], 130, 57],
  [CURLY_1, [60, 63, 60], 123, 60],
  [CURLY_2, [72, 49, 54], 126, 49],
  ['KinkyKing', [51, 59, 52], 111, 51],
  ['Steel Man', [45, 47, 43], 92, 43],
];

function boardGrid() {
  const head = ['Rank', 'Pick Set Name'];
  for (let w = 1; w <= 18; w++) head.push('Wk ' + w);
  head.push('Total', 'Dropped');
  const rows = [['Fourth and Beers 2026'], ['Weekly performance'], [], head];
  PLAYERS.forEach((p, i) => {
    const r = [String(i + 1), p[0]];
    for (let w = 0; w < 18; w++) r.push(w < p[1].length ? String(p[1][w]) : '');
    r.push(String(p[2]), String(p[3]));
    rows.push(r);
  });
  return rows;
}

// Same table, pasted as tab-separated text that landed entirely in column A.
function boardTabbed() { return boardGrid().map(r => [r.join('\t')]); }

// Same table with week 4 scored for everyone (column 5 is Wk 4).
function boardWeek4() { return boardGrid().map((r, i) => i >= 4 ? r.map((c, j) => j === 5 ? '50' : c) : r); }

const FIELD = [
  ['Field'], [], [],
  ['Entrant', 'Strikes', 'Alive?'],
  ['Beeeeeerman', '1', 'yes'],                       // alias -> This is our year
  ['My Great Pick Set (YOU)', '0', 'yes'],           // alias plus the (YOU) suffix -> Jorge_B
  ['silverback (you)', '2', 'yes'],                  // direct match, suffix in lower case
  ['Nem’s Pick Set', '1', 'yes'],               // curly apostrophe in the alias key -> Chitown
  ["Manuel's marvelous picks", '2', 'yes'],          // straight apostrophe, Yahoo name is curly
  ['My First-Rate Pick Set', '2', 'yes'],            // alias -> Steel Man
  ['KinkyKing', '3', 'OUT'],
  ['Totally Unknown Team', '1', 'yes'],              // no Pick'em match, skipped and logged
];

const FANS = [
  ['Call Sign PickEm', 'Fan of', 'Notes'],
  ['Silverback', 'PIT', ''],
  ['Jorge_B', 'League of Legends', ''],
  ['Billy Beaner', 'Dallas Cowboys and Michigan', ''],
  ['This is our year', 'Cowboys', ''],
  [STRAIGHT_1, 'Chicago, Wisconsin', ''],   // straight apostrophe in the sheet, curly in Yahoo
  [CURLY_2, 'Random', ''],
  ['KinkyKing', '', ''],                                         // blank, no entry
  ['Steel Man', 'Michigan', ''],                                 // college only
  ['Nobody On The Board', 'KC', ''],                             // not a Pick'em name, ignored
];

// Tribune: Semana | Sección | Para | Título | Texto | Publicar. Row number in the sheet = index + 1.
const TRIBUNE_HEAD = ['Semana', 'Sección', 'Para', 'Título', 'Texto', 'Publicar'];
const TRIBUNE = [
  TRIBUNE_HEAD,
  ['3', 'Portada', 'Abogado', 'Del sótano a la azotea', 'Sube nueve lugares.', 'TRUE'],      // row 2
  ['3', 'Portada', '', 'Segunda portada', 'No cuenta.', 'TRUE'],                              // row 3, only one per week
  ['3', 'Columna', 'Silverback', '', 'Se roasteó solo.', 'TRUE'],
  ['3', 'Columna', 'Todos', '', 'Buen domingo, mal pick.', 'TRUE'],
  ['3', 'Columna', STRAIGHT_1, '', 'Para el de Chitown.', 'TRUE'],
  ['3', 'Columna', 'Nadie Conocido', '', 'Destinatario raro.', 'TRUE'],
  ['3', 'Columna', 'Jorge_B', '', 'No marcado.', 'FALSE'],
  ['2', 'Columna', 'Jorge_B', '', 'Semana vieja.', 'TRUE'],
  ['3', 'Columna', 'Jorge_B', '', '', 'TRUE'],                                                // row 10, no Texto
  ['3', 'Clasificado', 'Silverback', 'SE VENDE', 'Semana de 101 puntos.', 'TRUE'],
  ['3', 'clasificado', 'Jorge_B, ' + STRAIGHT_1 + ',  Silverback', 'SE BUSCA', 'Varios.', 'TRUE'],
  ['3', 'Clasificado', '', 'SE REGALA', 'Para todos.', 'TRUE'],
  ['3', 'Clasificado', 'Jorge_B', '', 'Sin título.', 'TRUE'],                                 // row 14, no Título
  ['3', 'Dato', 'Steel Man', 'Último', 'Último las tres semanas.', 'TRUE'],
  ['3', 'Dato', '', 'Sin texto', '', 'TRUE'],                                                 // row 16, no Texto
  ['3', 'Chisme', 'Jorge_B', 'X', 'Y', 'TRUE'],                                               // row 17, not a Sección
];

/** opts.tribune: rows, or null for no Tribune tab. opts.extra: more tabs for the workbook. */
function participants(boardRows, o) {
  o = o || {};
  const tabs = [makeSheet('PickEm_Board', boardRows || boardGrid()), makeSheet('Sheet1', o.fans || FANS)];
  if (o.tribune !== null) tabs.push(makeSheet('Tribune', o.tribune || TRIBUNE));
  (o.extra || []).forEach(t => tabs.push(t));
  return makeWorkbook('participants', tabs);
}
const model = (rows) => makeWorkbook('model', [makeSheet('Field', rows || FIELD)]);

function setup(o) {
  o = o || {};
  const github = o.github || makeGithub(null);
  const ctx = loadPublisher({
    participants: o.participants || participants(o.board, o),
    model: o.model || model(o.field),
    github,
    props: o.props,
    lockBusy: o.lockBusy,
    now: o.now,
  });
  return { ctx, github };
}

/** Builds data.json without touching GitHub. */
function build(o) {
  const { ctx } = setup(o);
  const d = ctx.buildData_(ctx.SpreadsheetApp.openById('participants'), ctx.SpreadsheetApp.openById('model'), o && o.prev || null);
  return { d: JSON.parse(JSON.stringify(d)), ctx };
}

function without(d, key) { const c = JSON.parse(JSON.stringify(d)); delete c[key]; return c; }
/** The Warnings table of a Tribune tab: [{text, week, color}] for the rows that have a warning. */
const warnTable = sh => sh.rows().slice(1).map((r, i) => ({ text: String(r[8] || ''), week: r[9] === '' || r[9] == null ? null : Number(r[9]), color: sh.bg(i + 2, 8) })).filter(x => x.text);
const tab = (ws, name) => ws.getSheets().find(t => t.getName() === name);
const tabNames = ws => ws.getSheets().map(t => t.getName());

// ---- Cases ------------------------------------------------------------------

/** The rows without the trailing ones that hold nothing but an unticked box. */
function written(rows) { const out = rows.slice(); while (out.length && out[out.length - 1].every(c => c === '' || c === false || c == null)) out.pop(); return out; }

A.run('Publish.js', [
  ['both paste shapes give the same data', () => {
    const grid = build({ board: boardGrid() }).d;
    const tabbed = build({ board: boardTabbed() }).d;
    A.deep(without(tabbed, 'updated'), without(grid, 'updated'));
    A.equal(grid.pickem.length, PLAYERS.length, 'players');
    A.equal(grid.week, 3, 'week is the last week anyone scored');
    A.deep(grid.pickem[0], { name: 'Silverback', weeks: [57, 76, 101], total: 177, dropped: 57 }, 'first row');
    A.deep(grid.pickem[2].weeks, [78, 0, 50], 'a missed week stays a zero in the middle');
    A.equal(grid.pickem[2].dropped, 0, 'Yahoo dropped is canon');
    A.deep(Object.keys(grid).sort(),
      ['apodos', 'fans', 'pickem', 'picks', 'prizes', 'season', 'strikes', 'survivorOut', 'tribune', 'updated', 'week', 'weeks', 'winners'], 'fields: apodos and picks added, no comments, awards, pays or weeklyPrize');
  }],

  ['display values with a header only (no scores) throw a clear error', () => {
    const rows = boardGrid().map((r, i) => i <= 3 ? r : r.map((c, j) => (j >= 2 && j < 20) ? '' : c));
    const { ctx } = setup({ board: rows });
    let msg = '';
    try { ctx.buildData_(ctx.SpreadsheetApp.openById('participants'), ctx.SpreadsheetApp.openById('model'), null); } catch (e) { msg = e.message; }
    A.match(msg, /No scores yet/);
  }],

  ['strikes: curly and straight apostrophes, (YOU) suffix, aliases, unknown names', () => {
    const { d, ctx } = build();
    A.equal(d.strikes['This is our year'], 1, 'Beeeeeerman alias');
    A.equal(d.strikes['Jorge_B'], 0, 'alias plus (YOU)');
    A.equal(d.strikes['Silverback'], 2, 'direct, lower-case (you)');
    A.equal(d.strikes[CURLY_1], 1, 'curly alias key, Yahoo name keeps its curly apostrophe');
    A.equal(d.strikes[CURLY_2], 2, 'straight Survivor apostrophe against a curly Yahoo name');
    A.equal(d.strikes['Steel Man'], 2, 'First-Rate alias');
    A.equal(d.strikes['KinkyKing'], 3);
    A.ok(!('Billy Beaner' in d.strikes), 'no Field row, no strikes entry');
    A.ok(!('Totally Unknown Team' in d.strikes), 'unknown Survivor name is skipped');
    A.equal(Object.keys(d.strikes).length, 7, 'only matched names');
    A.ok(ctx._logs.some(l => /Totally Unknown Team/.test(l)), 'unknown name is logged for SURVIVOR_TO_PICKEM');
  }],

  ['no Field tab skips Survivor without failing', () => {
    const { d } = build({ model: makeWorkbook('model', [makeSheet('Other', [['x']])]) });
    A.deep(d.strikes, {});
    A.deep(d.survivorOut, []);
  }],

  ['Fan of parsing', () => {
    const f = build().d.fans;
    A.deep(f['Silverback'], { nfl: 'PIT' }, 'abbreviation');
    A.deep(f['Jorge_B'], { random: true, other: 'League of Legends' }, 'the non-fan');
    A.deep(f['Billy Beaner'], { nfl: 'DAL', ncaa: 'Michigan' }, 'team name and college');
    A.deep(f['This is our year'], { nfl: 'DAL' }, 'nickname');
    A.deep(f[CURLY_1], { nfl: 'CHI', ncaa: 'Wisconsin' }, 'city, comma, college, apostrophe normalized');
    A.deep(f[CURLY_2], { random: true, other: '' }, 'Random');
    A.deep(f['Steel Man'], { ncaa: 'Michigan' }, 'college only');
    A.ok(!('KinkyKing' in f), 'blank is no entry');
    A.ok(!('Nobody On The Board' in f), 'names off the board are ignored');
  }],

  ['Fan of: the first NFL team listed wins', () => {
    const fans = [['Call Sign PickEm', 'Fan of'], ['Silverback', 'Dallas and Chicago'], ['Jorge_B', 'Bears / Cowboys']];
    const f = build({ fans }).d.fans;
    A.deep(f['Silverback'], { nfl: 'DAL' });
    A.deep(f['Jorge_B'], { nfl: 'CHI' });
  }],

  ['no Fan of tab gives empty fans', () => {
    const { d } = build({ fans: [['Name', 'Other'], ['Silverback', 'x']] });
    A.deep(d.fans, {});
  }],

  ['prizes: one config constant, the reglamento split', () => {
    const p = build().d.prizes;
    A.deep(p, { regular: [1050, 350], survivor: [1050, 350], playoffs: [700], weekly: 50, weeks: 18 });
    A.deep([p.regular[0], p.regular[1], p.survivor[0], p.survivor[1], p.playoffs[0]].map(x => x / 350), [3, 1, 3, 1, 2], '30/10 regular, 30/10 Survivor, 20 playoffs');
  }],

  ['Tribune: only checked rows of the current week, grouped by Sección', () => {
    const t = build().d.tribune;
    A.deep(Object.keys(t), ['portada', 'columna', 'clasificados', 'datos', 'edicion', 'firma']);
    A.equal(t.edicion, null, 'no Edición row, no edición');
    A.deep(t.portada, { titulo: 'Del sótano a la azotea', texto: 'Sube nueve lugares.', para: 'Abogado' }, 'first Portada wins');
    A.deep(t.columna, [
      { titulo: '', para: 'Silverback', texto: 'Se roasteó solo.' },
      { titulo: '', para: '', texto: 'Buen domingo, mal pick.' },
      { titulo: '', para: CURLY_1, texto: 'Para el de Chitown.' },
      { titulo: '', para: 'Nadie Conocido', texto: 'Destinatario raro.' },
    ], 'Columna, sheet order, Todos is blank, apostrophes normalized');
    A.deep(t.clasificados, [
      { titulo: 'SE VENDE', para: 'Silverback', texto: 'Semana de 101 puntos.' },
      { titulo: 'SE BUSCA', para: 'Jorge_B, ' + CURLY_1 + ', Silverback', texto: 'Varios.' },
      { titulo: 'SE REGALA', para: '', texto: 'Para todos.' },
    ], 'Clasificados, Sección in any case, several names, blank means everyone');
    A.deep(t.datos, [{ titulo: 'Último', para: 'Steel Man', texto: 'Último las tres semanas.' }], 'Dato');
  }],

  ['Tribune: skipped rows are logged, unknown names publish as typed', () => {
    const { ctx } = build();
    A.ok(ctx._logs.some(l => /row 3: only one Portada/.test(l)), 'second Portada');
    A.ok(ctx._logs.some(l => /row 10 is a checked Columna without Texto/.test(l)), 'Columna without Texto');
    A.ok(ctx._logs.some(l => /row 14 is checked but has no Título or no Texto/.test(l)), 'Clasificado without Título');
    A.ok(ctx._logs.some(l => /row 16 is checked but has no Título or no Texto/.test(l)), 'Dato without Texto');
    A.ok(ctx._logs.some(l => /row 17 .*"Chisme" is not one of/.test(l)), 'unknown Sección');
    A.ok(ctx._logs.some(l => /Nadie Conocido/.test(l)), 'unknown name');
  }],

  ['Tribune: a Portada without a Título is skipped', () => {
    const rows = [TRIBUNE_HEAD, ['3', 'Portada', '', '', 'Solo deck.', 'TRUE']];
    A.equal(build({ tribune: rows }).d.tribune.portada, null);
  }],

  ['Tribune: checkbox spellings, header lookup, and no Tribune tab', () => {
    const rows = [TRIBUNE_HEAD,
      ['3', 'Columna', 'Todos', '', 'a', 'true'], ['3', 'Columna', 'Todos', '', 'b', 'x'], ['3', 'Columna', 'Todos', '', 'c', 'Sí'],
      ['3', 'Columna', 'Todos', '', 'd', 'no'], ['3', 'Columna', 'Todos', '', 'e', '']];
    A.deep(build({ tribune: rows }).d.tribune.columna.map(x => x.texto), ['a', 'b', 'c']);
    // Columns found by header name, so a reordered sheet still reads right.
    const swapped = [['Publicar', 'Texto', 'Semana', 'Sección', 'Título', 'Para'], ['TRUE', 'Hola.', '3', 'Columna', '', 'Silverback']];
    A.deep(build({ tribune: swapped }).d.tribune.columna, [{ titulo: '', para: 'Silverback', texto: 'Hola.' }]);
    A.deep(build({ tribune: null }).d.tribune, { portada: null, columna: [], clasificados: [], datos: [], edicion: null, firma: null }, 'no tab, empty tribune, no failure');
  }],

  ['survivorOut carries forward, adds new outs, drops corrected ones', () => {
    const prev = { survivorOut: [
      { name: 'Silverback', week: 2 },      // strikes now 2: corrected below 3, dropped
      { name: 'Old Timer', week: 1 },       // not on the Field tab any more, kept
      { name: 'KinkyKing', week: 2 },       // still 3, keeps the earlier week
    ] };
    const d = build({ prev }).d;
    A.deep(d.survivorOut, [
      { name: 'Old Timer', week: 1 },
      { name: 'KinkyKing', week: 2 },
    ]);
    const fresh = build().d;
    A.deep(fresh.survivorOut, [{ name: 'KinkyKing', week: 3 }], 'no previous file: first seen this week');
  }],

  ['survivorOut: the NFL week runs Thursday to Wednesday in Chicago, week 1 opens Wednesday 9 Sep, capped at 18', () => {
    const { ctx } = setup();
    const wk = iso => ctx.nflWeek_(new Date(iso));
    A.equal(wk('2026-09-09T05:00:00Z'), 1, 'Wednesday 9 Sep, the opener, is week 1');
    A.equal(wk('2026-09-09T23:00:00Z'), 1);
    A.equal(wk('2026-09-10T17:00:00Z'), 1, 'Thursday 10 Sep is still week 1');
    A.equal(wk('2026-09-17T04:59:59Z'), 1, 'Wednesday 16 Sep, 23:59 in Chicago, closes week 1');
    A.equal(wk('2026-09-17T05:00:00Z'), 2, 'Thursday 17 Sep, 00:00 in Chicago, opens week 2');
    A.equal(wk('2026-09-01T12:00:00Z'), 1, 'before the season');
    A.equal(wk('2026-10-15T04:59:59Z'), 5, 'Wednesday 14 Oct night is week 5');
    A.equal(wk('2026-10-15T05:00:00Z'), 6, 'Thursday 15 Oct opens week 6');
    A.equal(wk('2026-10-20T11:18:00Z'), 6, 'Tuesday 20 Oct morning, after Monday night, is still week 6');
    A.equal(wk('2026-10-21T17:00:00Z'), 6, 'Wednesday 21 Oct is still week 6');
    A.equal(wk('2026-10-22T04:59:59Z'), 6);
    A.equal(wk('2026-10-22T05:00:00Z'), 7, 'Thursday 22 Oct opens week 7');
    A.equal(wk('2027-01-20T12:00:00Z'), 18, 'capped at 18');
    const strikes = { Nuevo: 3 };
    const stamp = iso => ctx.survivorOut_(null, strikes, 3, new Date(iso))[0].week;
    A.equal(stamp('2026-10-20T11:18:00Z'), 6, 'a Tuesday publish stamps the week just played');
    A.equal(stamp('2026-10-21T17:00:00Z'), 6, 'a Wednesday publish stamps the week just played');
    A.equal(stamp('2026-10-22T17:00:00Z'), 7, 'a Thursday publish stamps the new week');
    A.equal(stamp('2026-09-09T17:00:00Z'), 1, 'week 1 covers Wednesday 9 Sep');
    A.deep(ctx.survivorOut_(null, strikes, 20, new Date('2026-10-14T17:00:00Z')), [{ name: 'Nuevo', week: 20 }], 'playoff weeks keep the edition week');
    A.deep(ctx.survivorOut_(null, strikes, 18, new Date('2027-03-01T12:00:00Z')), [{ name: 'Nuevo', week: 18 }]);
    // Through a publish: the board says week 3 and the clock says Tuesday of week 6, then Thursday of week 7
    for (const [now, want] of [['2026-10-20T11:18:00Z', 6], ['2026-10-21T17:00:00Z', 6], ['2026-10-22T17:00:00Z', 7]]) {
      const { ctx: c, github } = setup({ now });
      c.publishLeaderboard();
      A.deep(JSON.parse(github.state.file.text).survivorOut, [{ name: 'KinkyKing', week: want }], now);
    }
  }],

  ['survivorOut: keeps earlier entries, drops players back under 3 strikes, adds new outs, does not mutate the previous file', () => {
    const prev = [{ name: 'KinkyKing', week: 3 }, { name: 'Other', week: 6 }, { name: 'Fixed', week: 4 }];
    const strikes = { KinkyKing: 3, Other: 2, Fixed: 3, Nuevo: 3 };
    const { ctx } = setup();
    const out = ctx.survivorOut_({ survivorOut: prev }, strikes, 6, new Date('2026-10-20T11:18:00Z'));
    A.deep(out, [{ name: 'KinkyKing', week: 3 }, { name: 'Fixed', week: 4 }, { name: 'Nuevo', week: 6 }]);
    A.deep(prev, [{ name: 'KinkyKing', week: 3 }, { name: 'Other', week: 6 }, { name: 'Fixed', week: 4 }], 'the previous file is not mutated');
  }],

  ['publishLeaderboard: edition, index, then data.json; no-change skip; change commits again', () => {
    const { ctx, github } = setup();
    const r1 = ctx.publishLeaderboard();
    A.match(r1.message, /Committed editions\/semana-03\.json, editions\/index\.json, data\.json \(week 3\)/);
    A.deep(github.state.puts.map(p => p.path), ['editions/semana-03.json', 'editions/index.json', 'data.json'], 'data.json goes last');
    A.deep(github.state.puts.map(p => p.message), ['Semana 3: edición archivada', 'Semana 3: índice de ediciones', 'Semana 3: tabla actualizada']);
    A.ok(github.state.puts.every(p => !p.hadSha), 'creating files sends no sha');
    A.ok(github.state.puts.every(p => p.branch === 'main' && p.auth === 'Bearer test-token'));
    A.equal(github.state.files['editions/semana-03.json'].text, github.state.file.text, 'the edition is a full copy of data.json');
    A.deep(JSON.parse(github.state.files['editions/index.json'].text), { weeks: [3] });
    A.equal(JSON.parse(github.state.file.text).week, 3);

    const r2 = ctx.publishLeaderboard();
    A.match(r2.message, /No changes, nothing committed/);
    A.equal(github.state.puts.length, 3, 'same numbers, only the timestamp differs, no commit');

    // A score changes in the sheet. Edition and data.json update, the index does not.
    const rows = boardGrid().map((r, i) => i === 4 ? r.map((c, j) => j === 4 ? '88' : c) : r);
    const ctx2 = loadPublisher({ participants: participants(rows), model: model(), github });
    const r3 = ctx2.publishLeaderboard();
    A.match(r3.message, /Committed editions\/semana-03\.json, data\.json/);
    A.equal(github.state.puts.length, 5);
    A.ok(github.state.puts[3].hadSha && github.state.puts[4].hadSha, 'updating sends the sha it read');
  }],

  ['editions: a new week adds its file and the index, and the old week stays frozen', () => {
    const { ctx, github } = setup();
    ctx.publishLeaderboard();
    const frozen = github.state.files['editions/semana-03.json'];
    const frozenText = frozen.text, frozenSha = frozen.sha;
    const ctx2 = loadPublisher({ participants: participants(boardWeek4()), model: model(), github });
    A.match(ctx2.publishLeaderboard().message, /Committed editions\/semana-04\.json, editions\/index\.json, data\.json \(week 4\)/);
    A.deep(JSON.parse(github.state.files['editions/index.json'].text), { weeks: [3, 4] });
    A.equal(JSON.parse(github.state.files['editions/semana-04.json'].text).week, 4);
    A.equal(github.state.files['editions/semana-03.json'].text, frozenText, 'week 3 text untouched');
    A.equal(github.state.files['editions/semana-03.json'].sha, frozenSha, 'week 3 never rewritten');
    A.equal(github.state.puts.filter(p => p.path === 'editions/semana-03.json').length, 1, 'week 3 written once');
    ctx2.publishLeaderboard();
    A.equal(github.state.puts.length, 6, 'a rerun of week 4 commits nothing');
  }],

  ['editions: a missing edition is written even when data.json already matches', () => {
    const { ctx, github } = setup();
    ctx.publishLeaderboard();
    delete github.state.files['editions/semana-03.json'];
    delete github.state.files['editions/index.json'];
    const before = github.state.puts.length;
    A.match(ctx.publishLeaderboard().message, /Committed editions\/semana-03\.json, editions\/index\.json \(week 3\)/);
    A.deep(github.state.puts.slice(before).map(p => p.path), ['editions/semana-03.json', 'editions/index.json'], 'data.json left alone');
  }],

  ['publishLeaderboard reads survivorOut from the live data.json and replaces the old schema', () => {
    const live = JSON.stringify({ week: 2, pays: [1050, 350], weeklyPrize: 50, comments: [{ para: '', texto: 'viejo' }], awards: [], survivorOut: [{ name: 'Old Timer', week: 1 }] });
    const github = makeGithub(live);
    const { ctx } = setup({ github });
    ctx.publishLeaderboard();
    const written = JSON.parse(github.state.file.text);
    A.deep(written.survivorOut, [{ name: 'Old Timer', week: 1 }, { name: 'KinkyKing', week: 3 }]);
    ['pays', 'weeklyPrize', 'comments', 'awards'].forEach(k => A.ok(!(k in written), k + ' is gone'));
    A.ok(written.prizes && written.tribune, 'prizes and tribune are in');
  }],

  ['a changed strike alone triggers a commit', () => {
    const { ctx, github } = setup();
    ctx.publishLeaderboard();
    const field = FIELD.map(r => r[0] === 'My First-Rate Pick Set' ? [r[0], '3', r[2]] : r);
    const ctx2 = loadPublisher({ participants: participants(), model: model(field), github });
    A.match(ctx2.publishLeaderboard().message, /Committed/);
    const written = JSON.parse(github.state.file.text);
    A.deep(written.survivorOut.map(o => o.name).sort(), ['KinkyKing', 'Steel Man']);
  }],

  ['Tribune: checking a box or editing a Texto republishes, an unrelated rerun does not', () => {
    const { ctx, github } = setup();
    ctx.publishLeaderboard();
    const n = github.state.puts.length;
    A.match(ctx.publishLeaderboard().message, /No changes/);
    A.equal(github.state.puts.length, n, 'same rows, no commit');
    const checked = TRIBUNE.map(r => r[4] === 'No marcado.' ? [r[0], r[1], r[2], r[3], r[4], 'TRUE'] : r);
    const ctx2 = loadPublisher({ participants: participants(null, { tribune: checked }), model: model(), github });
    A.match(ctx2.publishLeaderboard().message, /Committed/);
    A.ok(JSON.parse(github.state.file.text).tribune.columna.some(x => x.texto === 'No marcado.'), 'it is in data.json');
    const edited = checked.map(r => r[4] === 'Se roasteó solo.' ? [r[0], r[1], r[2], r[3], 'Texto cambiado.', r[5]] : r);
    const ctx3 = loadPublisher({ participants: participants(null, { tribune: edited }), model: model(), github });
    A.match(ctx3.publishLeaderboard().message, /Committed/);
    A.ok(JSON.parse(github.state.file.text).tribune.columna.some(x => x.texto === 'Texto cambiado.'), 'an edited Texto commits');
  }],

  ['publish works without a Tribune tab', () => {
    const { ctx, github } = setup({ tribune: null });
    ctx.publishLeaderboard();
    A.deep(JSON.parse(github.state.file.text).tribune, { portada: null, columna: [], clasificados: [], datos: [], edicion: null, firma: null });
  }],

  ['missing script properties fail loudly', () => {
    const { ctx } = setup({ props: { GITHUB_TOKEN: '' } });
    let msg = '';
    try { ctx.publishLeaderboard(); } catch (e) { msg = e.message; }
    A.match(msg, /Missing Script properties/);
  }],

  ['a GitHub write failure throws', () => {
    const github = makeGithub('{"week":1}');
    const { ctx } = setup({ github });
    github.state.files['data.json'].sha = 'changed-under-us';
    const realFetch = github.fetch;
    // Serve a stale sha for data.json on GET, then the real (conflicting) PUT.
    ctx.UrlFetchApp.fetch = (url, opts) => {
      const r = realFetch(url, opts);
      if ((!opts || !opts.method) && /contents\/data\.json/.test(url)) {
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ sha: 'stale', content: Buffer.from('{"week":1}').toString('base64') }) };
      }
      return r;
    };
    let msg = '';
    try { ctx.publishLeaderboard(); } catch (e) { msg = e.message; }
    A.match(msg, /GitHub write failed \(409\) for data\.json/);
  }],

  ['a GitHub 500 is retried: before the commit, after the commit, and it gives up after four tries', () => {
    const run = (when, times) => {
      const { ctx, github } = setup(), real = github.fetch;
      let bad = 0;
      ctx.UrlFetchApp.fetch = (url, opts) => {
        const hit = opts && opts.method === 'put' && /editions\/index\.json/.test(url) && bad < times;
        if (!hit) return real(url, opts);
        bad++;
        if (when === 'after') real(url, opts);
        return { getResponseCode: () => 500, getContentText: () => '' };
      };
      return { r: ctx.publishManual(), github, bad: () => bad };
    };
    const paths = g => g.state.puts.map(p => p.path);
    const all = ['editions/semana-03.json', 'editions/index.json', 'data.json'];
    let x = run('before', 1);
    A.equal(x.r.status, 'published'); A.deep(paths(x.github), all);
    x = run('after', 1);
    A.equal(x.r.status, 'published'); A.deep(paths(x.github), all, 'the commit that landed is not repeated');
    x = run('before', 99);
    A.equal(x.r.status, 'error'); A.equal(x.bad(), 4);
    A.match(x.r.message, /GitHub write failed \(500\) for editions\/index\.json/);
  }],

  ['GitHub retries: never over another change, one try per read inside them, 429, network errors, a 409 at once', () => {
    // fail(method, url, n, pass) returns a reply to use in place of the real one, or undefined
    const run = fail => {
      const { ctx, github } = setup(), real = github.fetch, waits = [], count = {};
      ctx.Utilities.sleep = ms => waits.push(ms);
      ctx.UrlFetchApp.fetch = (url, opts) => {
        const method = (opts && opts.method) || 'get', key = method + (/editions\/index\.json/.test(url) ? ' index' : ' other');
        count[key] = (count[key] || 0) + 1;
        const r = fail(method, url, count[key], () => real(url, opts), key);
        return r === undefined ? real(url, opts) : r;
      };
      return { r: ctx.publishManual(), github, waits, count };
    };
    const code = c => ({ getResponseCode: () => c, getContentText: () => '' });
    const isIndex = key => key === 'put index';

    let x;
    // Someone else writes the index between our try and the next one
    const theirs = '{"weeks":[1]}';
    let changed = false;
    const y = setup(), real = y.github.fetch;
    y.ctx.UrlFetchApp.fetch = (url, opts) => {
      if (!changed && opts && opts.method === 'put' && /editions\/index\.json/.test(url)) {
        changed = true;
        real(url, Object.assign({}, opts, { payload: JSON.stringify(Object.assign(JSON.parse(opts.payload), { content: Buffer.from(theirs).toString('base64') })) }));
        return code(500);
      }
      return real(url, opts);
    };
    const r = y.ctx.publishManual();
    A.equal(r.status, 'error');
    A.match(r.message, /the file changed during the retry/);
    A.deep(y.github.state.puts.map(p => p.path), ['editions/semana-03.json', 'editions/index.json'], 'no second write, data.json untouched');

    x = run((m, url, n, pass, key) => key === 'get other' && n === 1 ? code(500) : undefined);
    A.equal(x.r.status, 'published'); A.deep(x.waits, [2000], 'a read is retried');
    x = run((m, url, n, pass, key) => isIndex(key) && n === 1 ? code(429) : undefined);
    A.equal(x.r.status, 'published'); A.deep(x.waits, [2000], '429 is retried');
    x = run((m, url, n, pass, key) => { if (isIndex(key) && n === 1) throw new Error('Address unavailable'); return undefined; });
    A.equal(x.r.status, 'published'); A.deep(x.waits, [2000], 'a network exception is retried');
    x = run((m, url, n, pass, key) => isIndex(key) ? code(409) : undefined);
    A.equal(x.r.status, 'error'); A.deep(x.waits, []); A.equal(x.count['put index'], 1, 'a 409 returns at once');
    let down = false;
    x = run((m, url, n, pass, key) => { if (isIndex(key)) down = true; return down ? code(500) : undefined; });
    A.equal(x.r.status, 'error'); A.deep(x.waits, [2000, 5000, 10000], 'the reads inside the write retry do not multiply the tries');
    x = run((m, url, n, pass, key) => { if (!isIndex(key)) return undefined; if (n === 4) pass(); return code(500); });
    A.equal(x.r.status, 'published', 'the last try committed');
  }],

  ['status: published carries week, commit sha, updatedAt and the commit message', () => {
    const { ctx, github } = setup();
    const r = ctx.publishLeaderboard();
    A.equal(r.status, 'published');
    A.equal(r.week, 3);
    A.equal(r.commitSha, 'commit3', 'sha of the last commit, data.json');
    A.equal(r.commitSha, github.state.puts.length ? 'commit' + github.state.n : '', 'same sha the repo gave');
    A.equal(r.updatedAt, JSON.parse(github.state.file.text).updated, 'updatedAt is the data.json timestamp');
    A.match(r.message, /^Committed editions\/semana-03\.json, editions\/index\.json, data\.json/);
    A.deep(Object.keys(r).sort(), ['commitSha', 'message', 'status', 'updatedAt', 'week']);
  }],

  ['status: no_changes when nothing but the timestamp differs', () => {
    const { ctx, github } = setup();
    ctx.publishLeaderboard();
    const n = github.state.puts.length;
    const r = ctx.publishLeaderboard();
    A.equal(r.status, 'no_changes');
    A.equal(r.week, 3);
    A.equal(r.commitSha, '');
    A.match(r.message, /^No changes, nothing committed/);
    A.equal(github.state.puts.length, n);
  }],

  ['status: publishManual publishes, then reports no_changes, and never throws', () => {
    const { ctx, github } = setup();
    const r1 = ctx.publishManual();
    A.equal(r1.status, 'published');
    A.equal(r1.week, 3);
    A.ok(/^commit\d+$/.test(r1.commitSha), 'sha');
    A.equal(github.state.puts.length, 3);
    A.equal(ctx.publishManual().status, 'no_changes');
    A.equal(github.state.puts.length, 3, 'a second click commits nothing');
  }],

  ['status: publishManual turns a GitHub failure into error with the reason', () => {
    const github = makeGithub('{"week":1}');
    const { ctx } = setup({ github });
    github.state.files['data.json'].sha = 'changed-under-us';
    const realFetch = github.fetch;
    ctx.UrlFetchApp.fetch = (url, opts) => {
      const r = realFetch(url, opts);
      if ((!opts || !opts.method) && /contents\/data\.json/.test(url)) {
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ sha: 'stale', content: Buffer.from('{"week":1}').toString('base64') }) };
      }
      return r;
    };
    let r;
    try { r = ctx.publishManual(); } catch (e) { throw new Error('publishManual threw: ' + e.message); }
    A.equal(r.status, 'error');
    A.match(r.message, /GitHub write failed \(409\) for data\.json/);
    A.equal(r.commitSha, '');
    A.equal(ctx._lock.held, false, 'lock released after an error');
  }],

  ['status: publishManual with missing script properties is an error, publishLeaderboard still throws', () => {
    const { ctx } = setup({ props: { GITHUB_TOKEN: '' } });
    const r = ctx.publishManual();
    A.equal(r.status, 'error');
    A.match(r.message, /Missing Script properties/);
    let msg = '';
    try { ctx.publishLeaderboard(); } catch (e) { msg = e.message; }
    A.match(msg, /Missing Script properties/, 'the trigger path keeps failing loudly');
  }],

  ['lock: a busy lock returns busy, touches nothing and never releases a lock it does not hold', () => {
    const { ctx, github } = setup({ lockBusy: true });
    const r = ctx.publishManual();
    A.equal(r.status, 'busy');
    A.equal(r.commitSha, '');
    A.equal(github.state.puts.length, 0, 'nothing committed');
    A.equal(github.state.gets, 0, 'GitHub not even read');
    A.equal(ctx._lock.releases, 0, 'no release without a hold');
    A.ok(ctx._lock.tries[0] > 0 && ctx._lock.tries[0] <= 10000, 'the button waits a few seconds at most: ' + ctx._lock.tries[0]);
  }],

  ['lock: the button takes the lock while it publishes and releases it after', () => {
    const { ctx } = setup();
    let heldDuring = null;
    const realFetch = ctx.UrlFetchApp.fetch;
    ctx.UrlFetchApp.fetch = (u, o) => { heldDuring = ctx._lock.held; return realFetch(u, o); };
    ctx.publishManual();
    A.equal(heldDuring, true, 'lock held during the GitHub calls');
    A.equal(ctx._lock.held, false, 'released after');
    A.equal(ctx._lock.releases, 1);
  }],

  ['lock: triggers still wait for the lock (waitLock), only the button gives up', () => {
    const { ctx } = setup();
    ctx.publishLeaderboard();
    A.equal(ctx._lock.waits, 1);
    A.equal(ctx._lock.tries.length, 0);
    A.equal(ctx._lock.releases, 1);
    const { ctx: c2 } = setup();
    c2.publishManual();
    A.equal(c2._lock.waits, 0);
    A.equal(c2._lock.tries.length, 1);
  }],

  ['onBoardEdit publishes for PickEm_Board, Picks_Board and Tribune only', () => {
    const { ctx, github } = setup();
    const ev = name => ({ range: { getSheet: () => ({ getName: () => name }) } });
    ctx.onBoardEdit(ev('Sheet1'));
    A.equal(github.state.gets, 0, 'edit in Sheet1 never reaches the publisher');
    ctx.onBoardEdit(ev('Tribune'));
    A.equal(github.state.puts.length, 3, 'edit in Tribune publishes');
    const gets = github.state.gets;
    ctx.onBoardEdit(ev(' pickem_board '));
    A.ok(github.state.gets > gets, 'edit in PickEm_Board reaches the publisher, case and spaces ignored');
    const gets2 = github.state.gets;
    ['Comentarios', 'Premios', 'Premios de la temporada', 'Picks_Log', 'Field'].forEach(n => ctx.onBoardEdit(ev(n)));
    A.equal(github.state.gets, gets2, 'the retired tabs, the log and other tabs are ignored');
    ctx.onBoardEdit(undefined);
    A.equal(github.state.gets, gets2, 'no event, no run');
  }],

  // An empty checkbox reads as false, so a set up tab has one in F of every row: those rows are still empty
  ['setupTribuneTab: header, frozen row, Sección dropdown, checkboxes', () => {
    const ws = makeWorkbook('participants', [makeSheet('PickEm_Board', boardGrid())]);
    const { ctx } = setup({ participants: ws });
    ctx.setupTribuneTab();
    const sh = tab(ws, 'Tribune');
    A.ok(sh, 'tab created');
    A.deep(sh.rows()[0].slice(0, 6), TRIBUNE_HEAD, 'header');
    A.deep(sh.rows()[0].slice(6, 10), ['', 'Color', 'Warnings', 'Warning week'], 'G is a blank separator, H1:J1 head the warnings table');
    A.equal(sh.log.widths[7], 20, 'the separator is narrow');
    A.deep([sh.log.widths[8], sh.log.widths[9], sh.log.widths[10]], [50, 300, 90], 'the Warnings columns are narrow so the Publicar button is closer');
    A.deep(sh.log.bold[0].slice(0, 4), [1, 1, 1, 6], 'bold header row');
    A.equal(sh.log.frozen, 1, 'frozen header');
    A.ok(sh.log.checkboxes.indexOf('r2c6') >= 0, 'checkboxes start at F2');
    const v = sh.log.validations[0];
    A.equal(v.at, 'r2c2', 'dropdown starts at B2');
    A.deep(JSON.parse(JSON.stringify(v.rule.list)), ['Portada', 'Columna', 'Clasificado', 'Dato', 'Edición', 'Firma', 'Edicto'], 'exactly these seven');
    A.equal(v.rule.dropdown, true);
    A.equal(written(sh.rows()).length, 1, 'no rows seeded');
  }],

  ['setupTribuneTab covers every row of the tab with the dropdown and the checkboxes, past row 1000 too', () => {
    const rows = [TRIBUNE_HEAD.slice()]; for (let i = 0; i < 2999; i++) rows.push(['', '', '', '', '', '']);
    rows[5] = ['14', 'Portada', '', 'Titular', 'Texto', true];
    const ws = makeWorkbook('participants', [makeSheet('PickEm_Board', boardGrid()), makeSheet('Tribune', rows)]);
    const { ctx } = setup({ participants: ws });
    ctx.setupTribuneTab();
    const sh = tab(ws, 'Tribune'), n = sh.getMaxRows();
    A.ok(n >= 3000);
    A.equal(sh.vmap(n, 2).list.length, 7, 'dropdown on the last row');
    A.equal(sh.vmap(n, 6), 'checkbox');
    A.equal(sh.rows()[5][5], true, 'a ticked row stays ticked');
  }],
  ['setupTribuneTab is idempotent and leaves rows alone', () => {
    const ws = participants();
    const { ctx } = setup({ participants: ws });
    const body = () => JSON.stringify(written(tab(ws, 'Tribune').rows()).slice(1));
    const before = body();
    ctx.setupTribuneTab();
    const once = JSON.stringify(ws.getSheets().map(t => t.rows()));
    ctx.setupTribuneTab();
    A.equal(tabNames(ws).filter(n => n === 'Tribune').length, 1, 'one Tribune tab');
    A.equal(body(), before, 'rows untouched');
    A.equal(JSON.stringify(ws.getSheets().map(t => t.rows())), once, 'a second run changes nothing');
  }],

  ['nothing in the code reads the retired tabs', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'gas', 'Publish.js'), 'utf8');
    const onEdit = /function onBoardEdit[\s\S]*?\n}/.exec(src)[0];
    A.noMatch(onEdit, /Comentarios|Premios|commentsTab|awardsTab/, 'onEdit filter');
    A.noMatch(src, /readComments_|readAwards_|setupComentarios|setupPremios|PREMIOS_SEED|CFG\.pays|weeklyPrize/, 'old readers and setups');
  }],

  // ---- v2.1: Edición, Apodo, Revisión ---------------------------------------

  ['Tribune: Edición is read once, Para is the theme key, line breaks stay', () => {
    const rows = [TRIBUNE_HEAD,
      ['3', 'Portada', '', 'Titular', 'Bajada.', 'TRUE'],
      ['3', 'Columna', '', 'La cuenta', 'Verso uno\nverso dos \n', 'TRUE'],
      ['3', 'Edición', 'Muertos', 'Día de Muertos', 'Los de Survivor, presentes.', 'TRUE'],      // row 4
      ['3', 'edición', 'muertos', 'Otra', 'No cuenta.', 'TRUE'],                                   // row 5
      ['3', 'Edición', 'muertos', '', 'Sin banner.', 'TRUE'],                                      // row 6
      ['2', 'Edición', 'muertos', 'Semana vieja', '', 'TRUE']];
    const { d, ctx } = build({ tribune: rows });
    A.deep(d.tribune.edicion, { titulo: 'Día de Muertos', texto: 'Los de Survivor, presentes.', tema: 'muertos' });
    A.deep(d.tribune.columna, [{ titulo: 'La cuenta', para: '', texto: 'Verso uno\nverso dos' }], 'crosshead kept, newline kept, ends trimmed');
    A.ok(ctx._logs.some(l => /row 5: only one Edición/.test(l)), 'second Edición');
    A.ok(ctx._logs.some(l => /row 6 is a checked Edición without a Título/.test(l)), 'Edición without Título');
    A.ok(!ctx._logs.some(l => /muertos.*not a Pick'em name/i.test(l)), 'the theme key is not read as a name');
  }],

  ['editions: the archive carries its own edicion', () => {
    const rows = [TRIBUNE_HEAD, ['3', 'Edición', 'muertos', 'Día de Muertos', '', 'TRUE']];
    const { ctx, github } = setup({ tribune: rows });
    ctx.publishLeaderboard();
    A.equal(JSON.parse(github.state.files['editions/semana-03.json'].text).tribune.edicion.tema, 'muertos');
    A.equal(JSON.parse(github.state.file.text).tribune.edicion.titulo, 'Día de Muertos');
  }],

  // ---- v3.3: Firma -------------------------------------------------------------
  ['Firma: read once, grouped by the nearest Firma above, kept in the archive', () => {
    const rows = [TRIBUNE_HEAD,
      ['3', 'Portada', '', 'Titular', 'Bajada.', 'TRUE'],                       // row 2
      ['3', 'Firma', 'Abogado', 'El Licenciado', 'que opina', 'FALSE'],         // row 3, option A, not ticked
      ['3', 'Columna', '', '', 'Opción A.', 'FALSE'],                           // row 4
      ['3', 'Firma', 'Silverback', '', '', 'TRUE'],                             // row 5, option B
      ['3', 'Columna', '', '', 'Opción B uno.', 'TRUE'],                        // row 6
      ['3', 'Columna', '', '', 'Opción B dos.', 'TRUE'],                        // row 7
      ['3', 'Firma', 'Jorge_B', 'Otra', '', 'TRUE'],                            // row 8, second checked Firma
      ['2', 'Firma', 'Abogado', 'Semana vieja', '', 'TRUE']];
    const ws = participants(null, { tribune: rows });
    const { ctx, github } = setup({ participants: ws });
    ctx.publishLeaderboard();
    const d = JSON.parse(github.state.file.text);
    A.deep(d.tribune.firma, { para: 'Silverback', titulo: '', texto: '' }, 'the first checked Firma of the week');
    A.deep(d.tribune.columna.map(x => x.texto), ['Opción B uno.', 'Opción B dos.'], 'only checked rows publish');
    A.deep(JSON.parse(github.state.files['editions/semana-03.json'].text).tribune.firma, { para: 'Silverback', titulo: '', texto: '' }, 'the archive keeps firma');
    const t = warnTable(tab(ws, 'Tribune')).map(x => x.text);
    A.ok(t.some(x => /^Hay 2 filas de Firma marcadas\./.test(x)), 'two ticked: ' + t.join(' | '));
    A.ok(t.some(x => /^La Firma de la fila 8 no tiene Columna marcada\./.test(x)), 'ticked Firma with no Columna');
    A.ok(!t.some(x => /mezcla/.test(x)), 'one group only');
    const orph = [TRIBUNE_HEAD, ['3', 'Portada', '', 'T', 'B.', 'TRUE'], ['3', 'Firma', 'Abogado', '', '', 'FALSE'], ['3', 'Columna', '', '', 'Huérfana.', 'TRUE'],
      ['3', 'Firma', 'Todos', '', '', 'TRUE'], ['3', 'Columna', '', '', 'Otra.', 'TRUE']];
    const ws2 = participants(null, { tribune: orph });
    setup({ participants: ws2 }).ctx.publishLeaderboard();
    const t2 = warnTable(tab(ws2, 'Tribune')).map(x => x.text);
    A.ok(t2.some(x => /^La Columna de las filas 4 cuelga de una Firma sin marcar\./.test(x)), 'Columna under an unticked Firma: ' + t2.join(' | '));
    A.ok(t2.some(x => /^Firma sin Para ni Título en la fila 5\./.test(x)), 'Todos with no Título is blank');
    A.ok(!t2.some(x => /filas de Firma marcadas/.test(x)), 'the blank one is not counted as a second Firma');
  }],

  ['Firma: a character Firma, empty Firma and a Para that is no Pick\'em', () => {
    const rows = [TRIBUNE_HEAD,
      ['3', 'Portada', '', 'Titular', 'Bajada.', 'TRUE'],
      ['3', 'Firma', '', 'La Gaceta', 'desde el palco', 'TRUE'],                // row 3
      ['3', 'Columna', '', '', 'Uno.', 'TRUE']];
    const a = build({ tribune: rows });
    A.deep(a.d.tribune.firma, { para: '', titulo: 'La Gaceta', texto: 'desde el palco' });
    const empty = build({ tribune: [TRIBUNE_HEAD, ['3', 'Firma', '', '', 'x', 'TRUE'], ['3', 'Columna', '', '', 'Uno.', 'TRUE']] });
    A.equal(empty.d.tribune.firma, null, 'no Para and no Título: not published');
    const ws = participants(null, { tribune: [TRIBUNE_HEAD,
      ['3', 'Firma', '', '', '', 'TRUE'], ['3', 'Columna', '', '', 'Uno.', 'TRUE'],
      ['3', 'Firma', 'Nadie Conocido', '', '', 'TRUE'], ['3', 'Columna', '', '', 'Dos.', 'TRUE']] });
    const { ctx } = setup({ participants: ws });
    ctx.publishLeaderboard();
    const t = warnTable(tab(ws, 'Tribune')).map(x => x.text);
    A.ok(t.some(x => /^Firma sin Para ni Título en la fila 2\./.test(x)), t.join(' | '));
    A.ok(t.some(x => /^El Para "Nadie Conocido" de la Firma \(fila 4\) no es un call sign/.test(x)), t.join(' | '));
  }],

  ['Firma: Columna rows from two groups warn, the default group counts, and Firma naming the last place counts as a row', () => {
    const rows = [TRIBUNE_HEAD,
      ['3', 'Portada', '', 'Titular', 'Bajada.', 'TRUE'],
      ['3', 'Columna', '', '', 'Sin firma.', 'TRUE'],                           // row 3, default group
      ['3', 'Firma', 'Steel Man', '', '', 'TRUE'],                              // row 4
      ['3', 'Columna', '', '', 'Con firma.', 'TRUE']];                          // row 5
    const ws = participants(null, { tribune: rows });
    const { ctx } = setup({ participants: ws });
    ctx.publishLeaderboard();
    const t = warnTable(tab(ws, 'Tribune')).map(x => x.text);
    A.ok(t.some(x => /^La Columna marcada mezcla opciones de Firma distintas \(filas 3, 5\)/.test(x)), t.join(' | '));
    const last = ['3', 'Columna', '', '', 'Steel Man otra vez.', 'TRUE'];
    const ws2 = participants(null, { tribune: [TRIBUNE_HEAD, ['3', 'Portada', '', 'T', 'B.', 'TRUE'], ['3', 'Firma', 'Steel Man', '', '', 'TRUE'], last] });
    const c2 = setup({ participants: ws2 });
    c2.ctx.publishLeaderboard();
    const t2 = warnTable(tab(ws2, 'Tribune')).map(x => x.text);
    A.ok(t2.some(x => /^Steel Man sale en 2 filas \(3, 4\)\. Mejor una sola\./.test(x)), 'the Firma is one of the rows: ' + t2.join(' | '));
    const noFirma = [TRIBUNE_HEAD, ['3', 'Portada', '', 'T', 'B.', 'TRUE'], ['3', 'Columna', 'Steel Man', '', 'Steel Man.', 'TRUE'], ['3', 'Columna', '', '', 'Otra.', 'TRUE']];
    const ws3 = participants(null, { tribune: noFirma });
    setup({ participants: ws3 }).ctx.publishLeaderboard();
    A.ok(!warnTable(tab(ws3, 'Tribune')).some(x => /Steel Man sale en/.test(x.text)), 'control: one row naming the last place is fine, so the Firma is what makes it two above');
  }],

  ['Apodo: read per call sign, bad aliases dropped, emails never read, missing column is fine', () => {
    const fans = [['Call Sign PickEm', 'Fan of', 'Email', 'Apodo'],
      ['Silverback', 'PIT', 'a@example.test', 'el Comish, Silverback, el comish'],
      ['KinkyKing', '', 'b@example.test', ' Kinky '],
      ['Steel Man', '', 'c@example.test', 'Acero, Kinky'],
      ['Jorge_B', '', 'd@example.test', ''],
      ['Nobody On The Board', '', '', 'Fantasma']];
    const { d, ctx } = build({ fans });
    A.deep(d.apodos, { Silverback: ['el Comish', 'el comish'], KinkyKing: ['Kinky'], 'Steel Man': ['Acero'] });
    A.ok(ctx._logs.some(l => /Apodo "Silverback" is a call sign/.test(l)), 'an alias equal to a call sign is dropped');
    A.ok(ctx._logs.some(l => /Apodo "Kinky" belongs to two players/.test(l)), 'a shared alias is dropped for the second player');
    A.noMatch(JSON.stringify(d), /@/, 'no emails');
    A.deep(build().d.apodos, {}, 'no Apodo column');
  }],

  ['setupTribuneTab adds the Apodo header once, touching nothing else, and the Edición option to an old dropdown', () => {
    const ws = participants();
    const { ctx } = setup({ participants: ws });
    const sheet1 = tab(ws, 'Sheet1');
    const before = JSON.stringify(sheet1.rows());
    ctx.setupTribuneTab();
    ctx.setupTribuneTab();
    const rows = sheet1.rows();
    A.equal(rows[0].filter(c => c === 'Apodo').length, 1, 'one Apodo header');
    A.equal(rows[0][3], 'Apodo', 'a list narrower than G gets it in the first free column');
    A.deep(sheet1.log.inserted, [], 'no column inserted');
    A.deep(rows.map(r => r.slice(0, 3)), JSON.parse(before).map(r => r.slice(0, 3)), 'other columns untouched');
    A.deep(rows.slice(1).map(r => r[3] || ''), rows.slice(1).map(() => ''), 'no values written');
    A.equal(sheet1.getName(), 'Participantes', 'Sheet1 is renamed');
    A.deep(tabNames(ws), ['Participantes', 'Picks_Board', 'PickEm_Board', 'Playoffs_Picks', 'Playoffs_Board', 'Tribune', 'Picks_Log'], 'renamed, plus the Picks and Playoffs tabs, in the agreed order');
    const v = tab(ws, 'Tribune').log.validations;
    A.deep(JSON.parse(JSON.stringify(v[v.length - 1].rule.list)).slice(-3), ['Edición', 'Firma', 'Edicto'], 'the dropdown is refreshed on the existing tab');
  }],

  ['setupTribuneTab inserts Apodo between G and H, shifting the table in H, and still reads the list by header', () => {
    const wide = FANS.map((r, i) => {
      const o = r.slice(0, 3); while (o.length < 7) o.push('');
      return o.concat([i === 0 ? 'Tabla' : 'x' + i, i === 0 ? 'Total' : String(i)]);   // a table that starts in H
    });
    wide[1][5] = 'keep';                                                               // data in F must stay put
    const ws = participants(null, { fans: wide });
    const { ctx, github } = setup({ participants: ws });
    const sh = tab(ws, 'Sheet1');
    ctx.setupTribuneTab();
    ctx.setupTribuneTab();
    const rows = sh.rows();
    A.deep(sh.log.inserted, [7], 'one column inserted after G, once');
    A.deep(rows[0].slice(6, 10), ['', 'Apodo', 'Tabla', 'Total'], 'Apodo is column H and the table moved to I');
    A.equal(rows[1][5], 'keep', 'columns before G untouched');
    A.deep(rows.slice(1).map(r => r[8] + '|' + r[9]), wide.slice(1).map(r => r[7] + '|' + r[8]), 'table values intact, one column right');
    A.equal(sh.getName(), 'Participantes');
    ctx.publishLeaderboard();
    A.ok(github.state.puts.length >= 1, 'publishes from the renamed, widened list');
  }],

  ['setupTribuneTab leaves an existing Apodo column where it is and never renames onto an existing Participantes tab', () => {
    const fans = FANS.map((r, i) => r.slice(0, 3).concat(i === 0 ? ['Apodo'] : ['']));
    const ws = participants(null, { fans });
    ws.insertSheet('Participantes');
    const { ctx } = setup({ participants: ws });
    const sh = tab(ws, 'Sheet1');
    ctx.setupTribuneTab();
    A.deep(sh.log.inserted, [], 'nothing inserted');
    A.equal(sh.rows()[0].filter(c => c === 'Apodo').length, 1);
    A.equal(sh.getName(), 'Sheet1', 'name collision, left alone');
  }],

  ['name resolver: Publish.js and index.html carry the identical block, and it matches apodos and apostrophes', () => {
    const fs = require('fs'), path = require('path');
    const block = t => t.slice(t.indexOf('// BEGIN NAMES'), t.indexOf('// END NAMES')).replace(/\r\n/g, '\n');
    const pub = fs.readFileSync(path.join(__dirname, '..', 'gas', 'Publish.js'), 'utf8');
    const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    A.ok(block(pub).length > 500, 'block found in Publish.js');
    A.equal(block(page), block(pub), 'the shared resolver is the same code in both files');
    const { ctx } = setup();
    const idx = ctx.nameIndex(['KinkyKing', CURLY_2, 'Ana'], { KinkyKing: ['Kinky'], Ana: ['Manolito'] });
    const names = t => ctx.mentions(idx, t).map(m => m.name);
    A.deep(names("kinky y KINKYKING, Manolito's winning picks y Manolito"), ['KinkyKing', 'KinkyKing', CURLY_2, 'Ana']);
    A.deep(names('Kinkyness'), [], 'whole words only');
  }],

  ['Warnings: one per row in H with its color in G and its week in I, the same color on the rows it points at', () => {
    const rows = [TRIBUNE_HEAD,
      ['2', 'Columna', '', '', 'Steel Man ya andaba abajo.', 'TRUE'],                       // last week names him
      ['3', 'Portada', '', 'Titular', 'Bajada.', 'TRUE'],
      ['3', 'Columna', '', '', 'Steel Man otra vez.', 'TRUE'],                              // row 4
      ['3', 'Columna', '', '', 'Y Steel Man de nuevo.', 'TRUE'],                            // row 5
      ['3', 'Columna', '', '', 'Abogado no está en esta.', 'TRUE'],                         // row 6
      ['3', 'Clasificado', 'Steel Man', 'SE VENDE', 'Picks.', 'FALSE']];                    // unchecked, ignored
    const ws = participants(null, { tribune: rows });
    const { ctx, github } = setup({ participants: ws });
    ctx.publishLeaderboard();
    const sh = tab(ws, 'Tribune'), t = warnTable(sh);
    A.deep(sh.rows()[0].slice(6, 10), ['', 'Color', 'Warnings', 'Warning week'], 'headers are written by the publish too');
    A.equal(t.length, 3, 'three warnings, three rows');
    A.match(t[0].text, /^Steel Man sale en 2 filas \(4, 5\)\. Mejor una sola\./);
    A.match(t[1].text, /^Steel Man sale en 2 párrafos de la Columna \(filas 4, 5\)\./);
    A.match(t[2].text, /^Steel Man ya salió en la Tribune de la semana 2\. Segunda semana seguida\./);
    A.deep(t.map(x => x.week), [3, 3, 3], 'each carries its week');
    A.deep(t.map(x => x.color), ['#f4cccc', '#fff2cc', '#d9ead3'], 'a color legend, one color per warning');
    A.deep([2, 3, 6].map(r => sh.bg(r, 1)), [null, null, null], 'rows no warning points at are untouched');
    A.deep([1, 2, 3, 4, 5, 6].map(c => sh.bg(4, c)), ['#f4cccc', '#fff2cc', '#d9ead3', '#f4cccc', '#fff2cc', '#d9ead3'], 'a row in three warnings is striped with their colors');
    A.ok(github.state.puts.length >= 3, 'a warning never blocks the publish');
    A.match(JSON.stringify(JSON.parse(github.state.file.text).tribune.columna), /Steel Man otra vez/, 'and never edits the text');
    A.equal(sh.rows()[3][4], 'Steel Man otra vez.', 'the sheet text is untouched');
  }],

  ['Warnings: a row only one warning points at takes that warning color', () => {
    const rows = [TRIBUNE_HEAD,
      ['3', 'Columna', '', '', 'Sin portada.', 'TRUE'],                                      // row 2
      ['3', 'Edición', 'navidad', 'Una', '', 'TRUE']];                                       // row 3
    const ws = participants(null, { tribune: rows });
    const { ctx } = setup({ participants: ws });
    ctx.publishLeaderboard();
    const sh = tab(ws, 'Tribune'), t = warnTable(sh);
    A.deep(t.map(x => x.color), ['#f4cccc', '#fff2cc']);
    A.deep([1, 2, 3, 4, 5, 6].map(c => sh.bg(2, c)), Array(6).fill('#f4cccc'), 'whole row, first warning');
    A.deep([1, 6].map(c => sh.bg(3, c)), ['#fff2cc', '#fff2cc'], 'whole row, second warning');
  }],

  ['Warnings: a clean batch clears the table and only the palette tints, reruns write nothing new', () => {
    const rows = [TRIBUNE_HEAD,
      ['3', 'Portada', '', 'Titular', 'Bajada.', 'TRUE'],
      ['3', 'Columna', '', '', 'Steel Man otra vez.', 'TRUE'],
      ['3', 'Columna', '', '', 'Y Steel Man de nuevo.', 'TRUE']];
    const ws = participants(null, { tribune: rows });
    const { ctx } = setup({ participants: ws });
    const sh = tab(ws, 'Tribune');
    ctx.publishLeaderboard();
    A.equal(sh.bg(3, 1), '#f4cccc');
    const writes = sh.log.writes;
    ctx.publishLeaderboard();
    A.equal(sh.log.writes, writes, 'same warnings, nothing rewritten');
    sh.getRange(2, 1, 1, 6).setBackground('#ffff00');                                  // the user's own highlight
    sh.getRange(4, 5, 1, 1).setValues([['Abogado sube.']]);                            // fixes the second mention
    sh.getRange(3, 5, 1, 1).setValues([['Abogado baja.']]);
    ctx.publishLeaderboard();
    A.deep(warnTable(sh), [], 'clean, the table is empty');
    A.deep([3, 4].map(r => sh.bg(r, 1)), [null, null], 'the tint is removed');
    A.deep([sh.bg(2, 1), sh.bg(2, 6)], ['#ffff00', '#ffff00'], 'the user own color is left alone');
    A.equal(sh.bg(2, 8), null, 'no swatch left');
  }],

  ['Warnings: rolling. Last weeks stay as a log for three weeks, older ones roll off, this week is recomputed', () => {
    const rows = [TRIBUNE_HEAD,
      ['3', 'Columna', '', '', 'Sin portada.', 'TRUE']];                                    // row 2: a week 3 warning
    const ws = participants(null, { tribune: rows });
    const { ctx } = setup({ participants: ws });
    const sh = tab(ws, 'Tribune');
    sh.getRange(1, 8, 1, 3).setValues([['Color', 'Warnings', 'Warning week']]);
    sh.getRange(3, 9, 1, 2).setValues([['Aviso de la semana 2.', 2]]);
    sh.getRange(4, 9, 1, 2).setValues([['Aviso de la semana 1.', 1]]);
    sh.getRange(5, 9, 1, 2).setValues([['Aviso viejo de la semana 3.', 3]]);               // stale, this week is recomputed
    sh.getRange(5, 8, 1, 1).setBackground('#d9ead3');
    ctx.publishLeaderboard();
    const t = warnTable(sh);
    A.deep(t.map(x => x.week), [3, 2, 1], 'this week first, then the log');
    A.match(t[0].text, /Hay Columna sin fila de Portada/);
    A.deep(t.map(x => x.color), ['#f4cccc', null, null], 'only this week has a color');
    const writes = sh.log.writes;
    ctx.publishLeaderboard();
    A.equal(sh.log.writes, writes, 'a second run changes nothing');
  }],

  ['Warnings: a table still in G:I moves one column right when the separator is inserted, once', () => {
    const rows = [TRIBUNE_HEAD.concat(['Color', 'Warnings', 'Warning week']),
      ['3', 'Columna', '', '', 'Sin portada.', 'TRUE', '', 'Aviso viejo.', 2]];
    const ws = participants(null, { tribune: rows });
    const { ctx } = setup({ participants: ws });
    const sh = tab(ws, 'Tribune');
    ctx.setupTribuneTab();
    ctx.setupTribuneTab();
    ctx.publishLeaderboard();
    A.deep(sh.log.inserted, [6], 'one column inserted after F, once');
    A.deep(sh.rows()[0].slice(5, 10), ['Publicar', '', 'Color', 'Warnings', 'Warning week']);
    A.deep(warnTable(sh).map(x => x.week), [3, 2], 'the old log survived the move');
  }],

  ['Warnings: the separator column does not inherit the checkboxes or colors of Publicar', () => {
    const rows = [TRIBUNE_HEAD.concat(['Color', 'Warnings', 'Warning week']),
      ['3', 'Columna', '', '', 'Sin portada.', 'TRUE', '', 'Aviso viejo.', 2]];
    const ws = participants(null, { tribune: rows });
    const { ctx } = setup({ participants: ws });
    const sh = tab(ws, 'Tribune');
    sh.getRange(2, 6, 999, 1).insertCheckboxes();                // Publicar checkboxes, as setup left them
    sh.getRange(2, 1, 1, 6).setBackground('#fff2cc');            // a tinted row, as a warning leaves it
    sh.getRange(3, 6, 1, 1).setBackground('#d9ead3');
    ctx.setupTribuneTab();
    ctx.publishLeaderboard();
    const clean = () => { for (const r of [1, 2, 3, 500, 1000]) { if (sh.vmap(r, 7) || sh.bg(r, 7)) return false; } return true; };
    A.ok(sh.vmap(2, 6) === 'checkbox', 'Publicar keeps its checkboxes');
    A.ok(clean(), 'G has no checkboxes and no colors after the insert');
    // a sheet that was already damaged by the first version of the insert is repaired on the next run
    sh.getRange(2, 7, 999, 1).insertCheckboxes();
    sh.getRange(2, 7, 1, 1).setBackground('#fff2cc');
    sh.getRange(3, 7, 1, 1).setValues([[false]]);
    A.ok(!clean(), 'damage in place');
    ctx.publishLeaderboard();
    A.ok(clean(), 'repaired');
    A.equal(sh.getRange(3, 7, 1, 1).getValue(), '', 'a stray checkbox value is cleared');
    A.equal(sh.rows()[1][4], 'Sin portada.', 'rows untouched');
    A.deep(sh.rows()[0].slice(7, 10), ['Color', 'Warnings', 'Warning week'], 'the table is still where it was');
  }],

  ['Warnings: a log entry more than three weeks old rolls off', () => {
    const ws = participants();
    const { ctx } = setup({ participants: ws });
    const sh = tab(ws, 'Tribune');
    sh.getRange(3, 9, 1, 2).setValues([['De la semana 5.', 5]]);
    sh.getRange(4, 9, 1, 2).setValues([['De la semana 3.', 3]]);
    sh.getRange(5, 9, 1, 2).setValues([['De la semana 2.', 2]]);
    ctx.writeWarnings_(sh, [{ text: 'Nueva.', rows: [] }], 6);
    A.deep(warnTable(sh).map(x => x.week), [6, 5, 3], 'weeks 5 and 3 stay, week 2 is gone');
  }],

  ['Warnings: a checked Clasificado with a blank Para is flagged and still published; Todos and unchecked rows are not', () => {
    const rows = [TRIBUNE_HEAD,
      ['3', 'Portada', '', 'Titular', 'Bajada.', 'TRUE'],
      ['3', 'Clasificado', '', 'SE VENDE', 'Sin destinatario.', 'TRUE'],                     // row 3, flagged
      ['3', 'Clasificado', 'Todos', 'AVISO', 'Para todos.', 'TRUE'],                         // row 4, fine
      ['3', 'Clasificado', 'Abogado', 'SE BUSCA', 'Con destinatario.', 'TRUE'],              // row 5, fine
      ['3', 'Clasificado', '', 'VIEJO', 'No cuenta.', 'FALSE'],                              // unchecked
      ['3', 'Dato', '', 'Dato', 'Un dato sin Para.', 'TRUE']];                               // only Clasificados are checked
    const ws = participants(null, { tribune: rows });
    const { ctx, github } = setup({ participants: ws });
    ctx.publishLeaderboard();
    const sh = tab(ws, 'Tribune'), t = warnTable(sh);
    A.deep(t.map(x => x.text), ['Clasificado sin Para en la fila 3.']);
    A.deep([2, 3, 4, 5, 6, 7].map(r => !!sh.bg(r, 1)), [false, true, false, false, false, false], 'only that row is tinted');
    A.ok(github.state.puts.length >= 3, 'it still publishes');
    const ads = JSON.parse(github.state.file.text).tribune.clasificados;
    A.deep(ads.map(a => a.titulo), ['SE VENDE', 'AVISO', 'SE BUSCA'], 'the row is published anyway');
    A.equal(ads[0].para, '');
  }],

  ['Warnings: apodos count, Columna needs a Portada, one Edición, known temas', () => {
    const fans = FANS.map((r, i) => i === 0 ? r.concat(['Apodo']) : r[0] === 'Steel Man' ? r.concat(['Acero']) : r);
    const rows = [TRIBUNE_HEAD,
      ['3', 'Columna', '', '', 'El Acero no se mueve.', 'TRUE'],                              // row 2, names him by apodo
      ['3', 'Clasificado', 'Steel Man', 'SE VENDE', 'Usado.', 'TRUE'],                       // row 3, by Para
      ['3', 'Edición', 'navidad', 'Una', '', 'TRUE'],                                        // row 4, unknown tema
      ['3', 'Edición', 'muertos', 'Dos', '', 'TRUE']];                                       // row 5, extra
    const ws = participants(null, { tribune: rows, fans });
    const { ctx } = setup({ participants: ws });
    ctx.publishLeaderboard();
    const sh = tab(ws, 'Tribune'), all = warnTable(sh).map(x => x.text).join('\n');
    A.match(all, /Steel Man sale en 2 filas \(2, 3\)/, 'an apodo and a Para both count');
    A.match(all, /Hay Columna sin fila de Portada \(filas 2\)\./);
    A.match(all, /Hay 2 filas de Edición\. Solo cuenta la primera \(fila 4\)\./);
    A.match(all, /Tema desconocido "navidad" en la fila 4\. Temas: muertos, gracias, panteon\./);
    A.ok([2, 3, 4, 5].every(r => sh.bg(r, 1)), 'every row involved is tinted');
    A.equal(ctx.THEMES_KNOWN.join(), 'muertos,gracias,panteon');
  }],

  ['Revisión: a gracias Edición row publishes its tema and raises no unknown-theme warning', () => {
    const rows = [TRIBUNE_HEAD, ['3', 'Edición', 'gracias', 'Edición de Acción de Gracias', 'Hay mucho que agradecer.', 'TRUE']];
    const ws = participants(null, { tribune: rows });
    const { ctx, github } = setup({ participants: ws });
    ctx.publishLeaderboard();
    A.deep(JSON.parse(github.state.files['data.json'].text).tribune.edicion, { titulo: 'Edición de Acción de Gracias', texto: 'Hay mucho que agradecer.', tema: 'gracias' });
    A.noMatch(warnTable(tab(ws, 'Tribune')).map(x => x.text).join(' '), /Tema desconocido/);
  }],

  ['Revisión: the golf rule protects every player tied for last, and a missing Tribune tab is fine', () => {
    const { ctx } = setup();
    A.deep(Array.from(ctx.lastPlace_([{ name: 'A', total: 5 }, { name: 'B', total: 5 }, { name: 'C', total: 9 }])), ['A', 'B']);
    A.deep(Array.from(ctx.lastPlace_([{ name: 'A', weeks: [10, 20], total: null }, { name: 'B', weeks: [40], total: null }])), ['A']);
    const ws = participants(null, { tribune: null });
    const { ctx: c2, github } = setup({ participants: ws });
    c2.publishLeaderboard();
    A.ok(github.state.puts.length >= 1, 'publishes without a Tribune tab');
  }],

  ['published data carries no email addresses or tokens', () => {
    const text = JSON.stringify(build().d);
    A.noMatch(text, /@/, 'email');
    A.noMatch(text, /ghp_|github_pat_|test-token/, 'token');
  }],

  // ---- v2.6: Picks_Board, Picks_Log, result inference ------------------------------

  ['Picks_Board: both paste shapes parse to 22 pick sets and 15 games', () => {
    const { ctx } = setup();
    const grid = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', PF.paste())));
    const tabbed = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', PF.pasteTabbed())));
    A.deep(JSON.parse(JSON.stringify(tabbed)), JSON.parse(JSON.stringify(grid)), 'same result from both shapes');
    A.equal(grid.sets.length, 22);
    A.equal(grid.games.length, 15);
    A.deep(JSON.parse(JSON.stringify(grid.games[0])), { fav: 'DAL', spread: 8.5, dog: 'TB' }, 'Yahoo case is normalized');
    const by = n => grid.sets.find(s => s.name === n);
    A.equal(by('Niners').picks[0], null, 'Niners game 1 is a missed pick');
    A.equal(by('Andrea’s Picks').picks[7], null, 'Andrea game 8 is a missed pick');
    A.deep(Array.from(by('Manolito’s winning picks').picks[1]), ['JAX', 0], 'a confidence 0 pick is a pick');
    A.deep(Array.from(by('Abogado').picks[0]), ['TB', 6], 'team and confidence on two lines');
    A.equal(by('Abogado').points, 94);
    A.equal(ctx.parsePicksGrid_([['nada']]), null, 'garbage is not a table');
    A.equal(ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', PF.paste().map(r => r.map(c => c === 'Phi (7)' ? 'Phi 7' : c))))), null, 'an unreadable cell is not a table');
  }],

  ['Picks_Board: the week is the one PickEm_Board week the Points match', () => {
    const { ctx } = setup({ board: PF.board5() });
    const board = ctx.readBoard_(ctx.SpreadsheetApp.openById('participants'));
    const parsed = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', PF.paste())));
    A.deep(Array.from(ctx.weeksMatching_(parsed.sets, board)), [5]);
    const off = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', PF.paste({ points: { 'Abogado': 95 } }))));
    A.deep(Array.from(ctx.weeksMatching_(off.sets, board)), [], 'one wrong Points value matches no week');
  }],

  ['Picks_Board: the solver returns the Winner row, every mark matches and the points add up', () => {
    const { ctx } = setup();
    const parsed = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', PF.paste())));
    const sol = ctx.solvePicks_(parsed.games, parsed.sets);
    A.equal(sol.status, 'one');
    A.deep(Array.from(sol.res), PF.WINNER_RES);
    PF.sets.forEach(s => {
      let pts = 0;
      s.cells.forEach((c, g) => {
        if (!c) return;
        const won = (c.team.toUpperCase() === PF.favored[g].toUpperCase() ? 'F' : 'U') === sol.res[g];
        A.equal(won, c.mark === '+', s.name + ' game ' + (g + 1) + ' against the Yahoo mark');
        if (won) pts += c.conf;
      });
      A.equal(pts, s.points, s.name + ' points');
    });
    const bad = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', PF.paste({ points: { 'Abogado': 95 } }))));
    A.equal(ctx.solvePicks_(bad.games, bad.sets).status, 'none', 'Abogado 95 has no solution');
    const loose = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', PF.paste())));
    loose.sets = loose.sets.slice(0, 1);
    A.equal(ctx.solvePicks_(loose.games, loose.sets).status, 'many', 'one pick set alone does not pin the results');
  }],

  ['Picks_Board: a good paste lands in Picks_Log and data.json picks', () => {
    const ws = participants(PF.board5(), { extra: [makeSheet('Picks_Board', PF.paste())] });
    const { ctx, github } = setup({ participants: ws });
    ctx.publishLeaderboard();
    const log = tab(ws, 'Picks_Log');
    A.deep(log.rows()[0], ['Semana', 'Pick Set', 'Juego', 'Favorito', 'Spread', 'Underdog', 'Pick', 'Confianza', 'Resultado']);
    A.equal(log.rows().length, 1 + 22 * 15, 'one row per pick set and game');
    A.deep(log.rows()[1], [5, 'Abogado', 1, 'DAL', 8.5, 'TB', 'TB', 6, 'U']);
    const niners = log.rows().find(r => r[1] === 'Niners' && r[2] === 1);
    A.deep(niners.slice(6, 8), ['', ''], 'a missed pick is a row with no pick');
    const d = JSON.parse(github.state.files['data.json'].text);
    A.deep(Object.keys(d.picks), ['5']);
    A.deep(d.picks['5'].g[0], ['DAL', 8.5, 'TB', 'U']);
    A.deep(d.picks['5'].g.map(g => g[3]), PF.WINNER_RES);
    A.deep(d.picks['5'].p['Abogado'][0], ['TB', 6]);
    A.equal(d.picks['5'].p['Niners'][0], null);
    A.deep(d.picks['5'].p['Manolito’s winning picks'][1], ['JAX', 0]);
    A.equal(Object.keys(d.picks['5'].p).length, 22);
    const w = warnTable(tab(ws, 'Tribune'));
    A.equal(w.filter(x => /Picks_Board/.test(x.text)).length, 0, 'no warnings');
    const writes = log.log.writes;
    ctx.publishLeaderboard();
    A.equal(log.log.writes, writes, 'a second publish does not rewrite the log');
  }],

  ['Picks_Board: a re-paste replaces only that week in Picks_Log', () => {
    const ws = participants(PF.board5(), { extra: [makeSheet('Picks_Board', PF.paste())] });
    const log = makeSheet('Picks_Log', [['Semana', 'Pick Set', 'Juego', 'Favorito', 'Spread', 'Underdog', 'Pick', 'Confianza', 'Resultado'],
      [6, 'Silverback', 1, 'KC', 3, 'LV', 'KC', 5, 'F'],
      [4, 'Silverback', 1, 'BUF', 3, 'MIA', 'MIA', 9, 'U'],
      [5, 'Silverback', 1, 'XXX', 1, 'YYY', 'XXX', 1, 'F'],
      [5, 'Silverback', 2, 'XXX', 1, 'YYY', 'YYY', 2, 'F']]);
    ws.getSheets().push(log);
    const { ctx } = setup({ participants: ws });
    ctx.publishLeaderboard();
    const rows = log.rows().slice(1).filter(r => r[0] !== '');
    A.equal(rows.length, 22 * 15 + 2, 'old week 5 rows gone, weeks 4 and 6 kept');
    A.deep(rows[0], [4, 'Silverback', 1, 'BUF', 3, 'MIA', 'MIA', 9, 'U'], 'weeks stay in order, week 4 first');
    A.deep(rows[rows.length - 1], [6, 'Silverback', 1, 'KC', 3, 'LV', 'KC', 5, 'F'], 'and week 6 last');
    A.ok(rows.filter(r => r[0] === 5).every(r => r[3] !== 'XXX'), 'week 5 is the new paste');
    A.equal(tabNames(ws).filter(n => n === 'Picks_Log').length, 1, 'one log tab');
  }],

  ['Picks_Board: points that match no week store nothing and warn', () => {
    const ws = participants(PF.board5(), { extra: [makeSheet('Picks_Board', PF.paste({ points: { 'Abogado': 95 } }))] });
    const { ctx, github } = setup({ participants: ws });
    ctx.publishLeaderboard();
    const log = tab(ws, 'Picks_Log');
    A.ok(!log || log.rows().slice(1).every(r => r.every(c => c === '')), 'nothing stored');
    A.deep(JSON.parse(github.state.files['data.json'].text).picks, {});
    A.match(warnTable(tab(ws, 'Tribune')).map(x => x.text).join('\n'), /Picks_Board: los puntos no coinciden con ninguna semana de PickEm_Board/);
  }],

  ['Picks_Board: a week that fits the points but has no solution is stored without results and warns', () => {
    const { ctx } = setup({ board: PF.board5() });
    const ss = ctx.SpreadsheetApp.openById('participants');
    const board = ctx.readBoard_(ss);
    const parsed = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', PF.paste({ points: { 'Abogado': 95 } }))));
    const warn = [];
    ctx.storePicksWeek_(ss, board, 5, parsed, warn);
    A.match(warn.join('\n'), /Picks_Board semana 5: ninguna combinación de resultados da los puntos de Yahoo\. Sin resultado: todos los juegos\. Escribe F, U o P en Picks_Log, columna I\./);
    const picks = JSON.parse(JSON.stringify(ctx.readPicksLog_(ss)));
    A.equal(picks['5'].g.length, 15);
    A.ok(picks['5'].g.every(g => g[3] === null), 'every Resultado is blank');
    A.deep(picks['5'].p['Abogado'][0], ['TB', 6], 'the picks are there');
  }],

  ['Picks_Board: an unknown call sign is a warning, not a crash', () => {
    const paste = PF.paste();
    paste.push(['Fantasma'].concat(paste[4].slice(1, 16), ['10']));
    const ws = participants(PF.board5(), { extra: [makeSheet('Picks_Board', paste)] });
    const { ctx, github } = setup({ participants: ws });
    ctx.publishLeaderboard();
    A.match(warnTable(tab(ws, 'Tribune')).map(x => x.text).join('\n'), /"Fantasma" no está en PickEm_Board/);
    A.equal(Object.keys(JSON.parse(github.state.files['data.json'].text).picks['5'].p).length, 22, 'the other 22 are stored');
  }],

  ['Picks_Board: an unreadable paste warns and everything else still publishes', () => {
    const ws = participants(PF.board5(), { extra: [makeSheet('Picks_Board', [['esto no es la tabla']])] });
    const { ctx, github } = setup({ participants: ws });
    ctx.publishLeaderboard();
    A.match(warnTable(tab(ws, 'Tribune')).map(x => x.text).join('\n'), /Picks_Board: no pude leer la tabla/);
    A.ok(github.state.files['data.json'], 'published');
  }],

  ['commissioner-only tabs are never read, written, renamed or deleted', () => {
    const trap = new Proxy(makeSheet('Premios de la temporada', [['Cuota por participante', '50']]), {
      get(t, k) { if (k === 'getName') return t.getName; throw new Error('touched Premios de la temporada: ' + String(k)); },
    });
    const ws = participants(PF.board5(), { extra: [makeSheet('Picks_Board', PF.paste()), trap] });
    const { ctx } = setup({ participants: ws });
    ctx.setupTribuneTab();
    ctx.publishLeaderboard();
    ctx.onBoardEdit({ range: { getSheet: () => ({ getName: () => 'Premios de la temporada' }) } });
    A.ok(tabNames(ws).indexOf('Premios de la temporada') >= 0, 'still there');
  }],

  ['static: only the allowed tabs are named, nothing is cleared or deleted, no migration code is left', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'gas', 'Publish.js'), 'utf8');
    const { ctx } = setup();
    A.deep([ctx.CFG.boardTab, ctx.CFG.participantsTab, ctx.CFG.tribuneTab, ctx.CFG.picksTab, ctx.CFG.logTab, ctx.CFG.fieldTab],
      ['PickEm_Board', 'Participantes', 'Tribune', 'Picks_Board', 'Picks_Log', 'Field'], 'tab names');
    const lookups = src.match(/(?:findTab_|insertSheet)\((?:ss, ?)?[^)]*\)/g) || [];
    A.ok(lookups.length > 5, 'found the tab lookups');
    lookups.filter(x => !/^findTab_\(sheet|function/.test(x)).forEach(u => A.match(u, /(CFG\.\w+Tab|name|n|t\[0\]|tabName|'Sheet1')\)$/, 'tab lookup ' + u));
    A.match(src, /var mine = \[CFG\.picksTab, CFG\.boardTab, CFG\.playoffsPicksTab, CFG\.playoffsTab, CFG\.tribuneTab, CFG\.logTab\]/, 'the tabs that get moved come from CFG only');
    A.match(src, /\[\[CFG\.picksTab, PICKS_SPEC\], \[CFG\.boardTab, BOARD_SPEC\], \[CFG\.playoffsPicksTab, PLAYOFFS_PICKS_SPEC\], \[CFG\.playoffsTab, PLAYOFFS_SPEC\]\]/, 'the two boards come from CFG only');
    A.noMatch(src, /deleteSheet|\.clear\(|\.clearContent\(|\.clearContents\(|\.deleteRows?\(|\.deleteColumns?\(|removeSheet/, 'no clear or delete calls');
    A.noMatch(src.replace(/'Premios Semanales'/g, ''), /Premios|Comentarios|migrate|LEGACY_TABS/, 'no retired tabs, no migration');     // the one exception is a rule name an Edicto can change
  }],

  ['Picks_Board: instructions on top, paste area at A12, a table pasted at A1 is pushed down and never overwritten', () => {
    [PF.paste(), PF.pasteTabbed()].forEach((paste, i) => {
      const pb = makeSheet('Picks_Board', paste);                       // pasted at A1 by habit
      const ws = participants(PF.board5(), { extra: [pb] });
      const { ctx, github } = setup({ participants: ws });
      ctx.publishLeaderboard();
      const rows = pb.rows();
      A.match(rows[0][0], /^PICKS_BOARD: aquí va la tabla de Group Picks/, 'shape ' + i + ': title in A1');
      A.match(rows[1][0], /grouppicks\?week=N/);
      A.equal(rows[6][0], 'Estado del último publish');
      A.match(rows[10][0], /PEGA AQUÍ, en la celda A12/, 'banner in row 11');
      A.match(rows[11][0], /^Favored/, 'the table starts at A12');
      A.equal(pb.bg(11, 1), '#fff2cc', 'the banner is colored');
      A.equal(Object.keys(JSON.parse(github.state.files['data.json'].text).picks['5'].p).length, 22, 'shape ' + i + ': parsed');
      A.equal(rows.length, 11 + paste.length, 'nothing was lost');
      const writes = pb.log.writes;
      ctx.publishLeaderboard();
      A.match(rows[11][0], /^Favored/, 'a second publish does not push again');
    });
    // wiped: the whole tab emptied
    const pb = makeSheet('Picks_Board', []);
    const ws = participants(PF.board5(), { extra: [pb] });
    const { ctx } = setup({ participants: ws });
    ctx.publishLeaderboard();
    A.equal(warnTable(tab(ws, 'Tribune')).filter(x => /Picks_Board/.test(x.text)).length, 0, 'an empty paste area is not an unreadable paste');
    pb.rows().length = 0;
    ctx.publishLeaderboard();
    A.match(pb.rows()[0][0], /^PICKS_BOARD/, 'instructions come back after a wipe');
    // a proper paste at A12 under the instructions
    PF.paste().forEach((r, i) => { pb.rows()[11 + i] = r; });
    const { ctx: c2, github } = setup({ participants: ws });
    c2.publishLeaderboard();
    A.deep(Object.keys(JSON.parse(github.state.files['data.json'].text).picks), ['5'], 'parsed from A12');
    A.equal(pb.rows()[11][0], 'Favored', 'and not moved');
    // the first layout: table at A1 with the note and status in column T
    const old = makeSheet('Picks_Board', PF.paste().map((r, i) => { const o = r.slice(); while (o.length < 19) o.push(''); o.push(i === 0 ? 'Cómo pegar la tabla de Group Picks' : i === 8 ? 'OK viejo' : ''); return o; }));
    const ws3 = participants(PF.board5(), { extra: [old] });
    const { ctx: c3 } = setup({ participants: ws3 });
    c3.publishLeaderboard();
    A.equal(old.rows()[11][0], 'Favored');
    A.ok(old.rows().slice(11).every(r => !r[19] || r[19] === ''), 'the old column T note is gone');
  }],

  ['status: every publish ends with OK, OK con avisos or the error, in the log, a toast and Picks_Board', () => {
    const pb = makeSheet('Picks_Board', PF.paste());
    const ws = participants(PF.board5(), { extra: [pb] });
    const { ctx } = setup({ participants: ws });
    ctx.publishLeaderboard();
    const cell = n => pb.rows()[7 + n][0];
    A.match(cell(0), /^OK 20\d\d-\d\d-\d\d \d\d:\d\d\. Semana 5 publicada\. Picks guardados: semana 5\. Avisos: ninguno\.$/);
    A.equal(cell(1) || '', '');
    A.ok(ctx._logs.some(l => /^Estado: OK /.test(l)), 'logged');
    A.ok(ws.toasts.some(t => /^OK /.test(t)), 'toast');
    ctx.publishLeaderboard();
    A.match(cell(0), /Semana 5 sin cambios/, 'second run changes nothing');
    const bad = makeSheet('Picks_Board', PF.paste({ points: { 'Abogado': 95 } }));
    const ws2 = participants(PF.board5(), { extra: [bad] });
    const { ctx: c2 } = setup({ participants: ws2 });
    c2.publishLeaderboard();
    A.match(bad.rows()[7][0], /^OK CON AVISOS .*Avisos: 1 \(abajo y en Tribune, columna I\)\.$/);
    A.match(bad.rows()[8][0], /^• Picks_Board: los puntos no coinciden/);
    const ok = makeSheet('Picks_Board', PF.paste());
    const ws3 = participants(PF.board5(), { extra: [ok] });
    const github = makeGithub(null);
    const real = github.fetch;
    github.fetch = (u, o) => (o && o.method === 'put') ? { getResponseCode: () => 401, getContentText: () => 'Bad credentials' } : real(u, o);
    const { ctx: c3 } = setup({ participants: ws3, github });
    let msg = '';
    try { c3.publishLeaderboard(); } catch (e) { msg = e.message; }
    A.match(msg, /GitHub write failed \(401\)/, 'the error still surfaces');
    A.match(ok.rows()[7][0], /^ERROR 20.*revisa Executions/);
    A.match(ok.rows()[8][0], /GitHub write failed \(401\)/);
    A.ok(ws3.toasts.some(t => /^ERROR /.test(t)), 'error toast');
  }],

  ['tab order: Participantes, the commissioner tab, Picks_Board, PickEm_Board, Tribune, Picks_Log, and the commissioner tab is never touched', () => {
    const trap = new Proxy(makeSheet('Premios de la temporada', [['Cuota por participante', '50']]), {
      get(t, k) { if (k === 'getName') return t.getName; throw new Error('touched Premios de la temporada: ' + String(k)); },
    });
    const ws = makeWorkbook('participants', [makeSheet('Tribune', TRIBUNE), makeSheet('PickEm_Board', PF.board5()), trap, makeSheet('Picks_Log', [['Semana']]),
      makeSheet('Participantes', FANS), makeSheet('Picks_Board', PF.paste())]);
    const { ctx } = setup({ participants: ws });
    ctx.setupTribuneTab();
    A.deep(tabNames(ws), ['Participantes', 'Premios de la temporada', 'Picks_Board', 'PickEm_Board', 'Playoffs_Picks', 'Playoffs_Board', 'Tribune', 'Picks_Log']);
    ctx.setupTribuneTab();
    A.deep(tabNames(ws), ['Participantes', 'Premios de la temporada', 'Picks_Board', 'PickEm_Board', 'Playoffs_Picks', 'Playoffs_Board', 'Tribune', 'Picks_Log'], 'idempotent');
  }],

  ['PickEm_Board: same layout as Picks_Board, instructions on top, Estado under them, paste area at A12', () => {
    [boardGrid(), boardTabbed()].forEach((rows, i) => {
      const ws = participants(rows);
      const { ctx, github } = setup({ participants: ws });
      ctx.publishLeaderboard();
      const pb = tab(ws, 'PickEm_Board'), r = pb.rows();
      A.match(r[0][0], /^PICKEM_BOARD: aquí va la tabla semanal de Yahoo/, 'shape ' + i);
      A.match(r[2][0], /Pick Set Name, Wk 1/);
      A.equal(r[6][0], 'Estado del último publish');
      A.match(r[7][0], /^OK( CON AVISOS)? 20\d\d-\d\d-\d\d \d\d:\d\d\. Semana 3 publicada/);
      A.match(r[10][0], /PEGA AQUÍ, en la celda A12/);
      A.equal(pb.bg(11, 1), '#fff2cc', 'banner colored');
      A.equal(r.length, 11 + rows.length, 'nothing lost, the table moved down 11 rows');
      const first = JSON.parse(github.state.files['data.json'].text);
      A.equal(first.pickem.length, PLAYERS.length, 'still parsed after the move');
      ctx.publishLeaderboard();
      A.equal(pb.rows().length, 11 + rows.length, 'a second publish does not push again');
      A.match(pb.rows()[7][0], /Semana 3 sin cambios/);
    });
    // wiped: the error reaches the tab itself
    const ws2 = participants();
    const { ctx: c2 } = setup({ participants: ws2 });
    c2.publishLeaderboard();
    const pb2 = tab(ws2, 'PickEm_Board');
    pb2.rows().length = 0;
    let msg = '';
    try { c2.publishLeaderboard(); } catch (e) { msg = e.message; }
    A.match(msg, /No header row with "Pick Set Name"/);
    A.match(pb2.rows()[0][0], /^PICKEM_BOARD/, 'instructions come back');
    A.match(pb2.rows()[7][0], /^ERROR /, 'and the status says why');
    A.match(pb2.rows()[8][0], /Paste the whole Yahoo table at A12/);
    // a paste under the instructions
    boardGrid().forEach((row, i) => { pb2.rows()[11 + i] = row; });
    c2.publishLeaderboard();
    A.match(pb2.rows()[7][0], /^OK /, 'recovers');
  }],

  // ---- Yahoo is canon: green font = the week's winner, red font = the dropped week ------------

  ['Yahoo marks: green is the winner, red the dropped week, without colors a single top score wins by itself', () => {
    const run = (rows, paint, prev) => {
      const pb = makeSheet('PickEm_Board', rows);
      (paint || []).forEach(([r, c, color]) => pb.getRange(r, c, 1, 1).setFontColor(color));
      const ws = participants(null, {});
      ws.getSheets()[0] = pb;
      const { ctx } = setup({ participants: ws });
      const warn = [];
      const d = JSON.parse(JSON.stringify(ctx.buildData_(ctx.SpreadsheetApp.openById('participants'), ctx.SpreadsheetApp.openById('model'), prev || null, warn)));
      return { d, warn: Array.from(warn) };
    };
    const jorge = 4 + 1 + 1;                                   // sheet row of Jorge_B (header is row 4, Silverback row 5)
    const plain = run(boardGrid());
    A.deep(plain.d.winners, [['Jorge_B'], ['Silverback'], ['Silverback']], 'no colors: the single top score of each week');
    A.ok(plain.d.pickem.every(p => !('droppedWeek' in p)), 'no colors, no dropped week');
    A.deep(plain.warn, []);
    const marked = run(boardGrid(), [[jorge, 3, '#008000'], [jorge, 4, '#ff0000'], [5, 5, '#1d8a3f']]);
    A.deep(marked.d.winners, [['Jorge_B'], ['Silverback'], ['Silverback']]);
    A.equal(marked.d.pickem.find(p => p.name === 'Jorge_B').droppedWeek, 2, 'red on week 2');
    A.deep(marked.warn, []);
    // a tie in week 3, with and without Yahoo's green
    const tie = boardGrid().map((r, i) => i === 7 ? r.map((c, j) => j === 4 ? '101' : c) : r);   // This is our year also scores 101
    const noMark = run(tie);
    A.deep(noMark.d.winners[2], [], 'an unmarked tie stays open');
    A.match(noMark.warn.join('\n'), /PickEm_Board: semana 3 tiene empate en el primer lugar \(Silverback, This is our year\) y la tabla no trae el verde de Yahoo/);
    const green = run(tie, [[8, 5, '#00aa00']]);
    A.deep(green.d.winners[2], ['This is our year'], 'Yahoo broke the tie, whoever it was');
    A.deep(green.warn, []);
    // a later plain paste keeps the mark while that week is unchanged
    const carried = run(tie, [], green.d);
    A.deep(carried.d.winners[2], ['This is our year']);
    A.deep(carried.warn, []);
    const changed = run(tie.map((r, i) => i === 7 ? r.map((c, j) => j === 4 ? '100' : c) : r), [], green.d);
    A.deep(changed.d.winners[2], ['Silverback'], 'scores changed, so the old mark is not trusted');
    // marks that contradict the scores
    const odd = run(boardGrid(), [[7, 3, '#008000'], [jorge, 3, '#ff0000']]);
    A.match(odd.warn.join('\n'), /semana 1, el verde de Yahoo \(Billy Beaner\) no está entre los de mayor puntaje \(Jorge_B\)/);
    A.match(odd.warn.join('\n'), /Jorge_B, el rojo de Yahoo está en la semana 1 \(93\) pero Dropped dice 39/);
    A.deep(odd.d.winners[0], ['Billy Beaner'], 'and Yahoo still wins');
  }],

  ['Yahoo marks: the warnings reach the Tribune table', () => {
    const rows = boardGrid().map((r, i) => i === 7 ? r.map((c, j) => j === 4 ? '101' : c) : r);
    const ws = participants(rows);
    const { ctx } = setup({ participants: ws });
    ctx.publishLeaderboard();
    A.match(warnTable(tab(ws, 'Tribune')).map(x => x.text).join('\n'), /semana 3 tiene empate en el primer lugar/);
  }],

  // ---- Playoffs: weeks 19 to 22 in their own paste areas ---------------------------------------

  ['Playoffs: Semana accepts 19 to 22 or a round name', () => {
    const { ctx } = setup();
    const f = x => ctx.semanaNum_(x);
    A.deep([f('5'), f(5), f('Semana 7'), f('19'), f('Wild Card'), f('wild card'), f('Divisional'), f('Conferencia'), f('Conference Championship'), f('Super Bowl'), f('super bowl'), f('Playoffs 3'), f('Ronda 4'), f('')],
      [5, 5, 7, 19, 19, 19, 20, 21, 21, 22, 22, 21, 22, 0]);
  }],

  ['Playoffs: no playoff scores means a regular edition, with the empty paste areas ready', () => {
    const ws = participants(PF.board5());
    const { ctx, github } = setup({ participants: ws });
    ctx.setupTribuneTab();
    ctx.publishLeaderboard();
    const d = JSON.parse(github.state.files['data.json'].text);
    A.equal(d.week, 5);
    A.ok(!('playoffs' in d) && !('regularWeek' in d), 'no playoffs block yet');
    ['Playoffs_Board', 'Playoffs_Picks'].forEach(n => {
      const t = tab(ws, n);
      A.match(t.rows()[0][0], new RegExp('^' + n.toUpperCase()), n + ' instructions');
      A.match(t.rows()[10][0], /PEGA AQUÍ, en la celda A12/, n + ' banner');
      A.match(t.rows()[7][0], /^OK/, n + ' status');
    });
    A.equal(warnTable(tab(ws, 'Tribune')).filter(x => /Playoffs/.test(x.text)).length, 0, 'an empty playoff area is quiet');
  }],

  ['Playoffs: Playoffs_Board scores make week 19 to 22 the edition, with its own winners, Tribune rows and picks', () => {
    const head = ['Rank', 'Pick Set Name', 'Wk 19', 'Wk 20', 'Wk 21', 'Wk 22', 'Total'];
    const po = [['Playoffs'], [], head].concat(PF.sets.map((s, i) => [String(i + 1), s.name, String(s.points), String(30 + i), '', '', String(s.points + 30 + i)]));
    const pb = makeSheet('Playoffs_Board', po);
    pb.getRange(4, 3, 1, 1).setFontColor('#0a8a2a');                   // Abogado, the top score of round 1, in green
    const tribune = TRIBUNE.concat([['Divisional', 'Portada', '', 'Ronda dos', 'Ya van dos.', 'TRUE'], ['19', 'Columna', '', '', 'Ronda vieja.', 'TRUE'], ['20', 'Dato', '', 'Dato', 'Texto.', 'TRUE']]);
    const ws = participants(PF.board5(), { tribune, extra: [pb, makeSheet('Picks_Board', PF.paste()), makeSheet('Playoffs_Picks', PF.paste())] });
    const { ctx, github } = setup({ participants: ws });
    ctx.publishLeaderboard();
    const d = JSON.parse(github.state.files['data.json'].text);
    A.equal(d.week, 20, 'two rounds scored, week 20');
    A.equal(d.regularWeek, 5);
    A.equal(d.weeks, 18);
    A.equal(d.playoffs.rounds, 2);
    A.equal(d.playoffs.pickem.length, 22);
    A.deep(d.playoffs.pickem[0], { name: 'Abogado', weeks: [94, 30], total: 124 });
    A.deep(d.playoffs.winners[0], ['Abogado'], 'the green mark');
    A.deep(d.playoffs.winners[1], ['Steel Man'], 'round 2: the single top score wins by itself');
    A.equal(d.tribune.portada && d.tribune.portada.titulo, 'Ronda dos', 'Divisional is week 20');
    A.deep(d.tribune.columna, [], 'the week 19 row is not this edition');
    A.equal(d.tribune.datos.length, 1, 'and a 20 is');
    A.deep(Object.keys(d.picks).sort(), ['19', '5'], 'the same Group Picks table, once for week 5 and once for round 1');
    A.ok(d.picks['19'].g.every(g => g[3] !== null), 'solved against the playoff points');
    const log = tab(ws, 'Picks_Log').rows().slice(1).filter(r => r[0] !== '');
    A.deep(Array.from(new Set(log.map(r => r[0]))), [5, 19]);
    ['Picks_Board', 'PickEm_Board', 'Playoffs_Picks', 'Playoffs_Board'].forEach(n => A.match(tab(ws, n).rows()[7][0], /^OK( CON AVISOS)? .*Semana 20 publicada/, n + ' shows the status'));
    ctx.publishLeaderboard();
    A.deep(JSON.parse(github.state.files['data.json'].text).playoffs.winners[0], ['Abogado'], 'the plain re-read keeps it');
    const idx = JSON.parse(github.state.files['editions/index.json'].text);
    A.deep(idx.weeks, [20], 'editions/semana-20.json is the playoff edition');
    A.ok(github.state.files['editions/semana-20.json']);
  }],

  ['Playoffs: the Wk 1 to 4 header also works, and an unreadable paste warns', () => {
    const head = ['Pick Set Name', 'Wk 1', 'Wk 2', 'Wk 3', 'Wk 4', 'Total'];
    const po = [head].concat(PF.sets.map(s => [s.name, String(s.points), '', '', '', String(s.points)]));
    const ws = participants(PF.board5(), { extra: [makeSheet('Playoffs_Board', po)] });
    const { ctx, github } = setup({ participants: ws });
    ctx.publishLeaderboard();
    A.equal(JSON.parse(github.state.files['data.json'].text).week, 19);
    const bad = participants(PF.board5(), { extra: [makeSheet('Playoffs_Board', [['esto no es la tabla']])] });
    const { ctx: c2, github: g2 } = setup({ participants: bad });
    c2.publishLeaderboard();
    A.match(warnTable(tab(bad, 'Tribune')).map(x => x.text).join('\n'), /Playoffs_Board: no pude leer la tabla/);
    A.equal(JSON.parse(g2.state.files['data.json'].text).week, 5, 'the regular edition still publishes');
  }],
  // ---- v3.5.0: results from the real scores, overflow, hand-typed results ----------------------------------------------

  ['Scores: team names, kickoff cells and unfinished games are read by header', () => {
    const { ctx } = setup();
    const names = { 'Los Angeles Chargers': 'LAC', 'Los Angeles Rams': 'LAR', 'New York Jets': 'NYJ', 'New York Giants': 'NYG', 'Washington Commanders': 'WAS',
      'San Francisco 49ers': 'SF', 'Jacksonville Jaguars': 'JAX', 'Tampa Bay Buccaneers': 'TB', 'Las Vegas Raiders': 'LV', 'Jax': 'JAX', 'WSH': 'WAS', 'Nobody': '' };
    Object.keys(names).forEach(n => A.equal(ctx.teamAbbr_(n), names[n], n));
    A.deep(Object.keys(PF.FULL).filter(a => ctx.teamAbbr_(PF.FULL[a]) !== a), [], 'all 32 full names map back');
    const rows = [['Scores'], [], PF.scoresRows([], [], '')[2],
      ['a', '2026-11-29T18:00:00Z', 'Pittsburgh Steelers', 'Denver Broncos', 27, 5, 'YES', '', ''],
      ['b', new Date('2026-11-29T21:25:00Z'), 'Detroit Lions', 'Green Bay Packers', 20, 17, 'YES', '', ''],
      ['c', '2026-11-30T01:20:00Z', 'Dallas Cowboys', 'New York Giants', '', '', 'no', '', ''],
      ['d', '2026-11-29 18:00', 'Chicago Bears', 'Minnesota Vikings', 13, 10, 'YES', '', ''],
      ['e', 'not a date', 'Miami Dolphins', 'Buffalo Bills', 1, 0, 'YES', '', '']];
    const got = ctx.readScores_(makeWorkbook('model', [makeSheet('Scores', rows)]));
    A.deep(got.map(s => s.home + '-' + s.away + ' ' + s.hp + ':' + s.ap), ['PIT-DEN 27:5', 'DET-GB 20:17', 'CHI-MIN 13:10'], 'only finished games with a kickoff');
    A.equal(got[2].kick.toISOString(), '2026-11-29T18:00:00.000Z', 'text without a zone is UTC');
    A.deep(ctx.readScores_(makeWorkbook('model', [makeSheet('Field', FIELD)])), [], 'no Scores tab is no scores');
    let msg = '';
    try { ctx.readScores_(makeWorkbook('model', [makeSheet('Scores', [['x', 'y']])])); } catch (e) { msg = e.message; }
    A.match(msg, /encabezado/, 'a tab without headers throws and buildData_ turns it into a warning');
  }],

  ['Scores: week 5 solves the same way with and without them, partial Scores fill the rest from the solver', () => {
    const { ctx } = setup({ board: PF.board5() });
    const ss = ctx.SpreadsheetApp.openById('participants');
    const board = ctx.readBoard_(ss);
    const parsed = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', PF.paste())));
    const games = PF.games5();
    const kick = '2026-10-11T17:00:00Z';
    const full = ctx.readScores_(makeWorkbook('model', [makeSheet('Scores', PF.scoresRows(games, PF.WINNER_RES, kick))]));
    A.deep(Array.from(ctx.settleFromScores_(parsed.games, 5, full).res), PF.WINNER_RES, 'every game settled from the scores and the frozen spreads');
    const part = ctx.readScores_(makeWorkbook('model', [makeSheet('Scores', PF.scoresRows(games, PF.WINNER_RES, kick, [2, 7, 12]))]));
    const set = ctx.settleFromScores_(parsed.games, 5, part).res;
    A.deep([set[2], set[7], set[12]], [null, null, null], 'a game Scores does not have stays open');
    [[], full, part].forEach((sc, i) => {
      const warn = [];
      ctx.storePicksWeek_(ss, board, 5, parsed, warn, sc);
      A.deep(warn, [], 'case ' + i + ' has no warning');
      A.deep(ctx.readPicksLog_(ss)['5'].g.map(g => g[3]), PF.WINNER_RES, 'case ' + i + ' stores the Winner row');
    });
  }],

  ['Scores: scores of another week, and a game played twice, never settle a game', () => {
    const { ctx } = setup({ board: PF.board5() });
    const parsed = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', PF.paste())));
    const games = PF.games5();
    const rd = (g, r, k) => ctx.readScores_(makeWorkbook('model', [makeSheet('Scores', PF.scoresRows(g, r, k))]));
    const wrong = PF.WINNER_RES.map(r => r === 'F' ? 'U' : 'F');
    const other = rd(games, wrong, '2026-10-04T17:00:00Z');
    A.deep(Array.from(ctx.settleFromScores_(parsed.games, 5, other).res), PF.WINNER_RES.map(() => null), 'kicked off in week 4: not week 5');
    const both = other.concat(rd(games, PF.WINNER_RES, '2026-10-11T17:00:00Z'));
    A.deep(Array.from(ctx.settleFromScores_(parsed.games, 5, both).res), PF.WINNER_RES, 'the week 4 meeting of the same teams is ignored');
    A.equal(ctx.settleFromScores_(parsed.games, 5, rd(games.slice(0, 1), ['F'], '2026-10-15T04:00:00Z')).res[0], 'F', '23:00 Chicago Wednesday is still week 5');
    A.equal(ctx.settleFromScores_(parsed.games, 5, rd(games.slice(0, 1), ['F'], '2026-10-15T05:30:00Z')).res[0], null, 'after midnight Thursday Chicago it is week 6');
    const sb = rd(games.slice(0, 1), ['U'], '2027-02-14T23:30:00Z');
    A.equal(ctx.settleFromScores_(parsed.games, 22, sb).res[0], 'U', 'the Super Bowl is calendar week 23 and still settles playoff week 22');
    A.equal(ctx.settleFromScores_(parsed.games, 5, sb).res[0], null, 'and never a regular week');
  }],

  ['Scores: a push settles as P and the spread is the one in the paste', () => {
    const { ctx } = setup();
    const g = [{ fav: 'SEA', spread: 3, dog: 'SF' }, { fav: 'DAL', spread: 8.5, dog: 'TB' }];
    const sc = ctx.readScores_(makeWorkbook('model', [makeSheet('Scores', PF.scoresRows(g, ['P', 'U'], '2026-10-11T17:00:00Z'))]));
    A.deep(Array.from(ctx.settleFromScores_(g, 5, sc).res), ['P', 'U']);
    A.deep(Array.from(ctx.settleFromScores_([{ fav: 'SEA', spread: 2.5, dog: 'SF' }, g[1]], 5, sc).res), ['F', 'U'], 'the same final is F against a 2.5 spread');
  }],

  ['week 12: every set takes the same side and it loses, the solver alone is ambiguous and Scores settle it to U', () => {
    const { ctx } = setup({ board: PF.board5() });
    const ss = ctx.SpreadsheetApp.openById('participants');
    const board = ctx.readBoard_(ss);
    const p12 = PF.paste12();
    const parsed = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', p12.rows)));
    A.equal(ctx.solvePicks_(parsed.games, parsed.sets).status, 'many', 'Points alone cannot tell a loss from a push');
    const warn0 = [];
    ctx.storePicksWeek_(ss, board, 12, parsed, warn0, []);
    A.match(warn0.join('\n'), /Picks_Board semana 12: varias combinaciones de resultados dan los mismos puntos de Yahoo\. Sin resultado: juego 11 \(DEN contra LAC\)\. Escribe F, U o P en Picks_Log, columna I\./, 'no Scores: only the unanimous game is open');
    const part = ctx.readPicksLog_(ss)['12'].g.map(x => x[3]);
    A.deep(part.filter((x, i) => i !== p12.game), p12.res.filter((x, i) => i !== p12.game), 'every other game is stored');
    A.equal(part[p12.game], null, 'and only that one is blank');
    tab(ss, 'Picks_Log').rows().forEach((r, i) => { if (i > 0) r.fill(''); });
    const kick = '2026-11-29T18:00:00Z';
    const rd = skip => ctx.readScores_(makeWorkbook('model', [makeSheet('Scores', PF.scoresRows(p12.games, p12.res, kick, skip))]));
    const warn = [];
    ctx.storePicksWeek_(ss, board, 12, parsed, warn, rd());
    A.deep(warn, [], 'no warning');
    const g = ctx.readPicksLog_(ss)['12'].g;
    A.deep(g.map(x => x[3]), p12.res, 'every game, DEN-LAC included, is settled');
    A.equal(g[p12.game][3], 'U');
  }],

  ['week 12: the one game Scores lacks stays ambiguous, so no results are stored', () => {
    const { ctx } = setup({ board: PF.board5() });
    const ss = ctx.SpreadsheetApp.openById('participants');
    const board = ctx.readBoard_(ss);
    const p12 = PF.paste12();
    const parsed = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', p12.rows)));
    const nine = ctx.readScores_(makeWorkbook('model', [makeSheet('Scores', PF.scoresRows(p12.games, p12.res, '2026-11-29T18:00:00Z', [p12.game]))]));
    const w2 = [];
    ctx.storePicksWeek_(ss, board, 12, parsed, w2, nine);
    A.match(w2.join('\n'), /varias combinaciones.*aun con los marcadores de Scores.*Sin resultado: juego 11 \(DEN contra LAC\)/);
    A.deep(ctx.readPicksLog_(ss)['12'].g.map(x => x[3]), p12.res.map((x, i) => i === p12.game ? null : x), 'the other 14 are stored');
  }],

  ['week 12 through a publish: Scores in the model workbook fill the results on their own', () => {
    const p12 = PF.paste12();
    const board = PF.board5().map((r, i) => {
      if (i < 3) return r;
      const pts = p12.rows.find(x => x[0] === r[1]);
      return r.map((c, j) => j === 6 ? pts[pts.length - 1] : c);          // Wk 5 is column index 6
    });
    const ws = participants(board, { extra: [makeSheet('Picks_Board', p12.rows)] });
    const sc = makeSheet('Scores', PF.scoresRows(p12.games, p12.res, '2026-10-11T17:00:00Z'));
    const mdl = makeWorkbook('model', [makeSheet('Field', FIELD), sc]);
    const { ctx, github } = setup({ participants: ws, model: mdl });
    ctx.publishLeaderboard();
    const d = JSON.parse(github.state.files['data.json'].text);
    A.deep(d.picks['5'].g.map(x => x[3]), p12.res, 'results are in data.json');
    A.equal(warnTable(tab(ws, 'Tribune')).filter(x => /Picks_Board|Scores/.test(x.text)).length, 0, 'no warnings');
  }],

  ['Scores that contradict Yahoo Points store no results and name the game', () => {
    const { ctx } = setup({ board: PF.board5() });
    const ss = ctx.SpreadsheetApp.openById('participants');
    const board = ctx.readBoard_(ss);
    const p12 = PF.paste12();
    const parsed = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', p12.rows)));
    const lie = p12.res.slice(); lie[p12.game] = 'F';             // Scores say DEN covered, Yahoo's Points say it did not
    const sc = ctx.readScores_(makeWorkbook('model', [makeSheet('Scores', PF.scoresRows(p12.games, lie, '2026-11-29T18:00:00Z'))]));
    const warn = [];
    ctx.storePicksWeek_(ss, board, 12, parsed, warn, sc);
    A.equal(warn.length, 1);
    A.match(warn[0], /^Picks_Board semana 12: Scores no cuadra con los puntos de Yahoo \(DEN contra LAC \(DEN \d+, LAC 17, spread 3\)\)\. Sin resultado: todos los juegos\. Escribe F, U o P/);
    A.noMatch(warn[0], /undefined|NaN/);
    const log = ctx.readPicksLog_(ss)['12'];
    A.ok(log.g.every(x => x[3] === null), 'no results');
    A.deep(log.p['Abogado'][p12.game], Array.from(parsed.sets.find(x => x.name === 'Abogado').picks[p12.game]), 'the picks are stored');
  }],

  ['solver overflow is its own status and its own warning', () => {
    const { ctx } = setup({ board: PF.board5() });
    const ss = ctx.SpreadsheetApp.openById('participants');
    const board = ctx.readBoard_(ss);
    const parsed = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', PF.paste())));
    const bad = JSON.parse(JSON.stringify(parsed)); bad.sets[0].picks[0] = ['ZZZ', 3];
    ctx.SOLVER_NODES = 5;
    A.equal(ctx.solvePicks_(parsed.games, parsed.sets).status, 'overflow');
    A.equal(ctx.solvePicks_(bad.games, bad.sets).status, 'bad', 'a pick for a team that is not in the game is still bad');
    const warn = [];
    ctx.storePicksWeek_(ss, board, 5, parsed, warn, []);
    A.match(warn.join('\n'), /Picks_Board semana 5: la búsqueda de resultados fue demasiado larga y no terminó\. Sin resultado: todos los juegos\. Escribe F, U o P en Picks_Log, columna I\./);
    A.noMatch(warn.join('\n'), /no es el favorito ni el underdog/, 'not the old wrong message');
    const w2 = [];
    ctx.storePicksWeek_(ss, board, 5, bad, w2, []);
    A.match(w2.join('\n'), /no es el favorito ni el underdog/);
  }],

  ['a result typed by hand in Picks_Log survives the next publish of the same paste', () => {
    const p12 = PF.paste12();
    const board = PF.board5().map((r, i) => {
      if (i < 3) return r;
      const pts = p12.rows.find(x => x[0] === r[1]);
      return r.map((c, j) => j === 6 ? pts[pts.length - 1] : c);
    });
    const ws = participants(board, { extra: [makeSheet('Picks_Board', p12.rows)] });
    const { ctx, github } = setup({ participants: ws });          // no Scores tab in the model
    ctx.publishLeaderboard();
    const log = tab(ws, 'Picks_Log');
    A.match(warnTable(tab(ws, 'Tribune')).map(x => x.text).join('\n'), /varias combinaciones/, 'the first publish is ambiguous');
    A.ok(log.rows().slice(1).filter(r => r[0] !== '').every(r => (r[8] === '') === (r[2] === p12.game + 1)), 'only game 11 is blank');
    A.match(tab(ws, 'Picks_Board').rows()[7][0], /^AVISO: SEMANA 5 SIN RESULTADOS \(juego 11\)$/, 'a loud Estado');
    A.match(tab(ws, 'PickEm_Board').rows()[7][0], /^AVISO: SEMANA 5 SIN RESULTADOS \(juego 11\)$/);
    A.match(tab(ws, 'Picks_Board').rows()[8][0], /^\u2022 OK CON AVISOS .*Semana 5 publicada/, 'the usual status line, with its time, stays below the headline');
    A.ok(ws.toasts.some(t => /^AVISO: SEMANA 5/.test(t)), 'and the toast');
    A.equal(JSON.parse(github.state.files['data.json'].text).picks['5'].g[p12.game][3], null, 'the page gets one null game');
    const filled = log.rows().slice(1).filter(r => r[0] !== '').length;
    log.rows().forEach((r, i) => { if (i > 0 && r[0] !== '') r[8] = p12.res[Number(r[2]) - 1]; });   // the commissioner types them
    ctx.publishLeaderboard();
    ctx.publishLeaderboard();
    const rows = log.rows().slice(1).filter(r => r[0] !== '');
    A.equal(rows.length, filled);
    A.deep(rows.map(r => r[8]), rows.map(r => p12.res[Number(r[2]) - 1]), 'still filled after two more publishes');
    const d = JSON.parse(github.state.files['data.json'].text);
    A.deep(d.picks['5'].g.map(x => x[3]), p12.res, 'data.json carries them');
    A.equal(warnTable(tab(ws, 'Tribune')).filter(x => /Picks_Board/.test(x.text)).length, 0, 'and the warning is gone');
  }],

  ['a blank never replaces a typed result of the same pick, and a changed pick starts blank', () => {
    const { ctx } = setup({ board: PF.board5() });
    const ss = ctx.SpreadsheetApp.openById('participants');
    const board = ctx.readBoard_(ss);
    const p12 = PF.paste12();
    const parsed = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', p12.rows)));
    ctx.storePicksWeek_(ss, board, 12, parsed, [], []);
    const log = tab(ss, 'Picks_Log');
    A.equal(ctx.readPicksLog_(ss)['12'].g[p12.game][3], null, 'the unanimous game is open');
    log.rows().forEach((r, i) => { if (i > 0 && r[0] !== '' && r[2] === p12.game + 1) r[8] = p12.res[p12.game]; });
    const w = [];
    ctx.storePicksWeek_(ss, board, 12, parsed, w, []);
    A.deep(ctx.readPicksLog_(ss)['12'].g.map(x => x[3]), p12.res, 'the typed result stays and the week is whole');
    A.deep(w, [], 'with no warning');
    const moved = JSON.parse(JSON.stringify(parsed)); moved.sets[0].picks[1] = [moved.games[1].dog, 1];
    ctx.storePicksWeek_(ss, board, 12, moved, [], []);
    A.equal(ctx.readPicksLog_(ss)['12'].g[p12.game][3], p12.res[p12.game], 'other pick sets keep it when one pick changes');
    A.deep(ctx.keepLogResults_([], [[12, 'a', 1, 'X', 1, 'Y', 'X', 1, '']]).rows, [[12, 'a', 1, 'X', 1, 'Y', 'X', 1, '']], 'no old rows, nothing to keep');
    A.equal(ctx.keepLogResults_([[12, 'a', 1, 'X', 1, 'Y', 'X', 1, 'U']], [[12, 'a', 1, 'X', 1, 'Y', 'X', 1, 'F']]).rows[0][8], 'F', 'a new result wins over an old one');
    A.equal(ctx.keepLogResults_([[12, 'a', 1, 'X', 1, 'Y', 'X', 1, 'U']], [[12, 'a', 1, 'X', 1, 'Y', 'X', 2, '']]).rows[0][8], '', 'a changed confidence starts blank');
  }],

  ['the solver keeps the games every answer agrees on, and the Estado headline lists the open games', () => {
    const { ctx } = setup({ board: PF.board5() });
    const parsed = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', PF.paste12().rows)));
    const sol = ctx.solvePicks_(parsed.games, parsed.sets);
    A.equal(sol.status, 'many');
    A.deep(Array.from(sol.res).map((x, i) => i === 10 ? null : x), PF.paste12().res.map((x, i) => i === 10 ? null : x), 'every game but the unanimous one');
    A.equal(ctx.blankResults_({ 5: { g: [['A', 1, 'B', 'F'], ['C', 1, 'D', null]] } }), 'AVISO: SEMANA 5 SIN RESULTADOS (juego 2)');
    A.equal(ctx.blankResults_({ 5: { g: [['A', 1, 'B', null], ['C', 1, 'D', null]] }, 6: { g: [['A', 1, 'B', null]] }, 7: { g: [['A', 1, 'B', 'U']] } }),
      'AVISO: SEMANA 5 SIN RESULTADOS (juegos 1, 2) / AVISO: SEMANA 6 SIN RESULTADOS (juego 1)');
    A.equal(ctx.blankResults_({ 5: { g: [['A', 1, 'B', 'P']] } }), '');
  }],

  ['a hand-typed result that contradicts Yahoo Points is kept but warned about', () => {
    const { ctx } = setup({ board: PF.board5() });
    const ss = ctx.SpreadsheetApp.openById('participants');
    const board = ctx.readBoard_(ss);
    const p12 = PF.paste12();
    const parsed = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', p12.rows)));
    ctx.storePicksWeek_(ss, board, 12, parsed, [], []);
    const log = tab(ss, 'Picks_Log');
    log.rows().forEach((r, i) => { if (i > 0 && r[0] !== '') r[8] = p12.res[Number(r[2]) - 1] === 'F' ? 'U' : 'F'; });   // every one wrong
    const w = [];
    ctx.storePicksWeek_(ss, board, 12, parsed, w, []);
    A.match(w.join('\n'), /Picks_Log tiene resultados que no cuadran con los puntos de Yahoo\. Revisa la columna I de Picks_Log/);
  }],

  ['the Wednesday opener is week 1, and a Scores tab with a bad header is a warning, not a failure', () => {
    const { ctx } = setup();
    A.equal(ctx.nflWeekRaw_(new Date('2026-09-10T00:20:00Z')), 1, 'Wed 19:20 Chicago');
    A.equal(ctx.nflWeekRaw_(new Date('2026-09-17T06:00:00Z')), 2);
    const mdl = makeWorkbook('model', [makeSheet('Field', FIELD), makeSheet('Scores', [['x', 'y']])]);
    const { ctx: c2, github } = setup({ model: mdl });
    c2.publishLeaderboard();
    A.ok(github.state.files['data.json'], 'still published');
    A.match(warnTable(tab(c2.SpreadsheetApp.openById('participants'), 'Tribune')).map(x => x.text).join('\n'), /Scores: no pude leer los marcadores/);
  }],
  ['review fixes: half point spreads cannot push, AVISO rows are not pushed down, typed results on any row count, a Scores contradiction survives a re-publish', () => {
    const { ctx } = setup({ board: PF.board5() });
    const ss = ctx.SpreadsheetApp.openById('participants');
    const board = ctx.readBoard_(ss);
    // a 3.5 spread with every set on the favorite: a push is impossible, so the Points alone settle it
    const p12 = PF.paste12();
    const half = p12.rows.map(r => r.slice()); half[1][p12.game + 1] = '3.5';
    const hp = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', half)));
    const hs = ctx.solvePicks_(hp.games, hp.sets);
    A.equal(hs.status, 'one', 'U is the only answer for the unanimous game');
    A.equal(hs.res[p12.game], 'U');
    // ensureNote_ keeps an AVISO headline as its own
    const sh = makeSheet('Picks_Board', []);
    ctx.ensureNote_(sh, ctx.PICKS_SPEC);
    sh.getRange(8, 1, 1, 1).setValue('AVISO: SEMANA 12 SIN RESULTADOS (juego 11)');
    sh.getRange(11, 1, 1, 1).setValue('');             // the banner is gone, the note is rewritten, nothing is pushed down
    const before = sh.rows().length;
    ctx.ensureNote_(sh, ctx.PICKS_SPEC);
    A.equal(sh.rows()[11 - 1 + 0] && sh.rows().length, before, 'no rows inserted above the paste area');
    // a result typed on any pick set row counts, not only the last one
    const parsed = ctx.parsePicksGrid_(ctx.gridOf_(makeSheet('x', p12.rows)));
    ctx.storePicksWeek_(ss, board, 12, parsed, [], []);
    const log = tab(ss, 'Picks_Log');
    const first = log.rows().findIndex((r, i) => i > 0 && r[2] === p12.game + 1);
    log.rows()[first][8] = 'U';
    A.equal(ctx.readPicksLog_(ss)['12'].g[p12.game][3], 'U', 'the first row of the game');
    log.rows()[first][8] = "";
    // Scores contradiction, then the same paste again: the warning stays
    const lie = p12.res.slice(); lie[p12.game] = 'F';
    const sc = ctx.readScores_(makeWorkbook('model', [makeSheet('Scores', PF.scoresRows(p12.games, lie, '2026-11-29T18:00:00Z'))]));
    const w1 = [], w2 = [];
    ctx.storePicksWeek_(ss, board, 12, parsed, w1, sc);
    ctx.storePicksWeek_(ss, board, 12, parsed, w2, sc);
    A.match(w1.join('\n'), /Scores no cuadra/);
    A.match(w2.join('\n'), /Scores no cuadra/, 'the second publish still says so');
  }],

  // ---- v3.6.0: Yahoo's green result marks in the Group Picks paste ------------------------------------------------------------

  ['colors: a 16 game week with its green marks gives FFUPUPUFFFUUFPUU, a plain paste behaves as before', () => {
    const TRUTH = 'FFUPUPUFFFUUFPUU'.split('');
    const abbr = Object.keys(PF.FULL);
    const games = TRUTH.map((r, i) => ({ fav: abbr[i], spread: r === 'P' ? 3 : 3.5, dog: abbr[i + 16] }));
    const pick = (k, i) => ((i + k) % 3 === 0 ? games[i].dog : games[i].fav);
    const conf = (k, i) => ((2 * k + 1) * i) % 16 + 1;
    const sets6 = [0, 1, 2, 3, 4, 5].map(k => ({ name: PF.sets[k].name, points: TRUTH.reduce((a, r, i) => a + (r !== 'P' && (pick(k, i) === games[i].fav) === (r === 'F') ? conf(k, i) : 0), 0) }));
    const rows = [['Favored'].concat(games.map(g => g.fav)), ['Spread'].concat(games.map(g => String(g.spread))), ['Underdog'].concat(games.map(g => g.dog)), ['Team Name', 'Points']];
    sets6.forEach((s, k) => rows.push([s.name].concat(games.map((g, i) => pick(k, i) + ' (' + conf(k, i) + ')'), [String(s.points)])));
    const paint = res => {
      const sh = makeSheet('Picks_Board', rows);
      res.forEach((r, j) => { if (r === 'F') sh.getRange(1, j + 2, 1, 1).setFontColor('#008000'); if (r === 'U') sh.getRange(3, j + 2, 1, 1).setFontColor('#008000'); });
      return sh;
    };
    const { ctx } = setup({ board: PF.board5() });
    const ss = ctx.SpreadsheetApp.openById('participants');
    const board = ctx.readBoard_(ss);
    const read = sh => { const g = ctx.gridOf_(sh); return { parsed: ctx.parsePicksGrid_(g), colors: ctx.readPasteColors_(sh, g, ctx.parsePicksGrid_(g).games) }; };
    // the paste with its colors
    let sh = paint(TRUTH), r = read(sh);
    A.equal(Array.from(r.colors).join(''), 'FFUNUNUFFFUUFNUU', 'a push is neither green');
    const warn = [];
    ctx.storePicksWeek_(ss, board, 12, r.parsed, warn, [], r.colors);
    A.deep(warn, [], 'no warning');
    A.equal(ctx.readPicksLog_(ss)['12'].g.map(g => g[3]).join(''), TRUTH.join(''), 'FFUPUPUFFFUUFPUU, the pushes confirmed by the solver');
    // plain paste: no color anywhere, so the colors are not used and the solver works alone, as before
    const plain = read(makeSheet('Picks_Board', rows));
    A.equal(plain.colors, null);
    const tabbed = read(makeSheet('Picks_Board', rows.map(x => [x.join('\t')])));
    A.equal(tabbed.colors, null, 'tab separated text in column A has no cell colors');
    const w0 = [];
    tab(ss, 'Picks_Log').rows().length = 0;
    ctx.storePicksWeek_(ss, board, 12, plain.parsed, w0, [], plain.colors);
    const solo = ctx.solvePicks_(plain.parsed.games, plain.parsed.sets);
    A.equal(ctx.readPicksLog_(ss)['12'].g.map(g => g[3]).join(''), solo.status === 'one' ? solo.res.join('') : solo.res.map(x => x || '').join(''), 'same as the solver alone');
    // a color that contradicts the Points
    const wrong = TRUTH.slice(); wrong[0] = 'U';
    tab(ss, 'Picks_Log').rows().length = 0;
    const w1 = [];
    r = read(paint(wrong));
    ctx.storePicksWeek_(ss, board, 12, r.parsed, w1, [], r.colors);
    A.match(w1.join('\n'), /los colores de Yahoo o Scores no cuadran con los puntos de Yahoo \(.*\)\. Sin resultado: todos los juegos/);
    A.match(w1.join('\n'), new RegExp(games[0].fav + ' contra ' + games[0].dog), 'it names the game');
    A.ok(ctx.readPicksLog_(ss)['12'].g.every(g => g[3] === null), 'nothing stored');
    // colors against Scores: that game stays blank and is named, the rest is stored
    tab(ss, 'Picks_Log').rows().length = 0;
    const lie = TRUTH.slice(); lie[4] = 'F';
    const sc = ctx.readScores_(makeWorkbook('model', [makeSheet('Scores', PF.scoresRows(games, lie, '2026-11-29T18:00:00Z'))]));
    const w2 = [];
    r = read(paint(TRUTH));
    ctx.storePicksWeek_(ss, board, 12, r.parsed, w2, sc, r.colors);
    A.match(w2.join('\n'), new RegExp('juego 5 \\(' + games[4].fav + ' contra ' + games[4].dog + '\\): Yahoo marca en verde a ' + games[4].dog + ' y Scores da ' + games[4].fav));
    const got = ctx.readPicksLog_(ss)['12'].g.map(g => g[3]);
    A.equal(got[4], null, 'the disputed game is blank');
    A.equal(got.filter((x, i) => i !== 4).join(''), TRUTH.filter((x, i) => i !== 4).join(''), 'the others are stored');
    // a push needs Scores or the solver: neither green plus a Scores win is a disagreement
    tab(ss, 'Picks_Log').rows().length = 0;
    const lie2 = TRUTH.slice(); lie2[3] = 'F';
    const sc2 = ctx.readScores_(makeWorkbook('model', [makeSheet('Scores', PF.scoresRows(games, lie2, '2026-11-29T18:00:00Z'))]));
    const w3 = [];
    ctx.storePicksWeek_(ss, board, 12, r.parsed, w3, sc2, r.colors);
    A.match(w3.join('\n'), /juego 4 .*ningún equipo sale en verde en Yahoo y Scores da/);
    // both sides green
    tab(ss, 'Picks_Log').rows().length = 0;
    const both = paint(TRUTH); both.getRange(3, 2, 1, 1).setFontColor('#008000');
    const rb = read(both), w4 = [];
    ctx.storePicksWeek_(ss, board, 12, rb.parsed, w4, [], rb.colors);
    A.match(w4.join('\n'), /juego 1 .*los dos equipos salen en verde/);
  }],

  ['colors through a publish: the green marks settle the unanimous game of week 12 without Scores', () => {
    const p12 = PF.paste12();
    const board = PF.board5().map((r, i) => {
      if (i < 3) return r;
      const pts = p12.rows.find(x => x[0] === r[1]);
      return r.map((c, j) => j === 6 ? pts[pts.length - 1] : c);
    });
    const pb = makeSheet('Picks_Board', p12.rows);                  // pasted at A1 by habit: the publisher pushes it down and the colors move with it
    p12.res.forEach((x, j) => { if (x === 'F') pb.getRange(1, j + 2, 1, 1).setFontColor('#008000'); if (x === 'U') pb.getRange(3, j + 2, 1, 1).setFontColor('#008000'); });
    const ws = participants(board, { extra: [pb] });
    const { ctx, github } = setup({ participants: ws });
    ctx.publishLeaderboard();
    const d = JSON.parse(github.state.files['data.json'].text);
    A.deep(d.picks['5'].g.map(x => x[3]), p12.res, 'every result is in, the unanimous game from the color');
    A.equal(warnTable(tab(ws, 'Tribune')).filter(x => /Picks_Board/.test(x.text)).length, 0, 'no warning');
    A.match(tab(ws, 'Picks_Board').rows()[7][0], /^OK /, 'and the Estado is OK');
  }],

  ['colors: a game nobody has in green is not stored as won, a disputed game has one warning and stays blank', () => {
    const TRUTH = 'FFUPUPUFFFUUFPUU'.split('');
    const abbr = Object.keys(PF.FULL);
    const games = TRUTH.map((r, i) => ({ fav: abbr[i], spread: r === 'P' ? 3 : 3.5, dog: abbr[i + 16] }));
    const pick = (k, i) => ((i + k) % 3 === 0 ? games[i].dog : games[i].fav);
    const conf = (k, i) => ((2 * k + 1) * i) % 16 + 1;
    const pts = k => TRUTH.reduce((a, r, i) => a + (r !== 'P' && (pick(k, i) === games[i].fav) === (r === 'F') ? conf(k, i) : 0), 0);
    const rows = [['Favored'].concat(games.map(g => g.fav)), ['Spread'].concat(games.map(g => String(g.spread))), ['Underdog'].concat(games.map(g => g.dog)), ['Team Name', 'Points']];
    [0, 1, 2, 3, 4, 5].forEach(k => rows.push([PF.sets[k].name].concat(games.map((g, i) => pick(k, i) + ' (' + conf(k, i) + ')'), [String(pts(k))])));
    const paint = skip => {
      const sh = makeSheet('Picks_Board', rows);
      TRUTH.forEach((r, j) => { if (j === skip) return; if (r === 'F') sh.getRange(1, j + 2, 1, 1).setFontColor('#008000'); if (r === 'U') sh.getRange(3, j + 2, 1, 1).setFontColor('#008000'); });
      return sh;
    };
    const { ctx } = setup({ board: PF.board5() });
    const ss = ctx.SpreadsheetApp.openById('participants');
    const board = ctx.readBoard_(ss);
    const read = sh => { const g = ctx.gridOf_(sh); const parsed = ctx.parsePicksGrid_(g); return { parsed, colors: ctx.readPasteColors_(sh, g, parsed.games) }; };
    // game 1 is a favorite win but has no green: the Points would call it F, the colors say nothing, so it is not stored
    let r = read(paint(0)), w = [];
    ctx.storePicksWeek_(ss, board, 12, r.parsed, w, [], r.colors);
    A.equal(w.length, 1, 'one warning for one game');
    A.match(w[0], /^Picks_Board semana 12: juego 1 \(.* contra .*\): ningún equipo sale en verde en Yahoo pero según los puntos cubrió .*\. No guardé ese resultado\. Escribe F, U o P en Picks_Log, columna I\.$/);
    let g = ctx.readPicksLog_(ss)['12'].g.map(x => x[3]);
    A.equal(g[0], null, 'blank');
    A.equal(g.slice(1).join(''), TRUTH.slice(1).join(''), 'the other 15 are stored');
    // both sides green: the game is blank, and so is the Estado headline source
    tab(ss, 'Picks_Log').rows().length = 0;
    const both = paint(-1); both.getRange(3, 2, 1, 1).setFontColor('#008000');
    r = read(both); w = [];
    ctx.storePicksWeek_(ss, board, 12, r.parsed, w, [], r.colors);
    A.equal(w.length, 1, 'one warning');
    g = ctx.readPicksLog_(ss)['12'].g.map(x => x[3]);
    A.equal(g[0], null, 'blank');
    A.equal(ctx.blankResults_(ctx.readPicksLog_(ss)), 'AVISO: SEMANA 12 SIN RESULTADOS (juego 1)');
    // neither green and Scores says a win: blank, not stored
    tab(ss, 'Picks_Log').rows().length = 0;
    const lie = TRUTH.slice(); lie[3] = 'F';
    const sc = ctx.readScores_(makeWorkbook('model', [makeSheet('Scores', PF.scoresRows(games, lie, '2026-11-29T18:00:00Z'))]));
    r = read(paint(-1)); w = [];
    ctx.storePicksWeek_(ss, board, 12, r.parsed, w, sc, r.colors);
    A.equal(ctx.readPicksLog_(ss)['12'].g[3][3], null, 'the push game is blank');
    A.equal(w.length, 1);
  }],

]);
