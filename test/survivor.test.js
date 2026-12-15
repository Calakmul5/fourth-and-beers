'use strict';
// Mock-GAS tests for the Survivor EXTRA in gas/Publish.js: the grid, the results from Scores, the Field check, the
// EXTRA files and warnings. The fixtures are in survivor_fixture.js.
const fs = require('fs');
const path = require('path');
const A = require('./assert');
const { makeSheet, makeGithub } = require('./mock_gas');
const { GRID, EXPECTED, day, sunday, scoresFor, gridSheet, fieldYahoo, TRIBUNE_HEAD, setup, build } = require('./survivor_fixture');

const resultsOf = e => e.picks.map(p => p[2]).join('');

A.run('Survivor EXTRA (Publish.js)', [
  ['every entrant: results string, strikes, out week, champion, runner-up and decided week', () => {
    const { d, warn } = build();
    A.ok(d.survivor, 'survivor block');
    EXPECTED.forEach(([n, res, strikes, out]) => {
      const e = d.survivor.entrants[n];
      A.ok(e, n + ' is published');
      A.equal(resultsOf(e), res, n + ' results');
      A.equal(e.strikes, strikes, n + ' strikes');
      A.equal(e.out, out, n + ' out');
    });
    A.equal(Object.keys(d.survivor.entrants).length, 22, 'all 22');
    A.deep(d.survivor.champion, ['Osos de Grayslake'], 'champion');
    A.deep(d.survivor.runnerUp, ['Juan1768'], 'runner-up');
    A.equal(d.survivor.decidedWeek, 14, 'decided in week 14');
    A.deep(warn.filter(w => /Survivor/.test(w)), [], 'no Survivor warnings on the real grid');
  }],
  ['picks keep week, team and result; a missed pick has no team', () => {
    const { d } = build();
    A.deep(d.survivor.entrants['Osos de Grayslake'].picks.slice(0, 2), [[1, 'DET', 'W'], [2, 'SF', 'W']]);
    A.deep(d.survivor.entrants['King of The North'].picks[5], [6, null, 'M']);
    A.deep(d.survivor.entrants['Niners'].picks.map(p => p[2]).join(''), 'MWWWMM');
    A.equal(d.survivor.entrants['Osos de Grayslake'].picks.length, 14);
  }],
  ['strikes and survivorOut stay exactly as they were, and extras names the decided week', () => {
    const { d } = build();
    A.equal(d.strikes['Osos de Grayslake'], 1, 'strikes come from Field as before');
    A.equal(d.strikes['Juan1768'], 3);
    A.ok(Array.isArray(d.survivorOut), 'survivorOut is still a list');
    A.deep(d.extras, [{ key: 'survivor', titulo: 'Survivor: el Panteón', week: 14 }]);
  }],
  ['a Field mismatch withholds only that entrant and warns in Spanish', () => {
    const { d, warn } = build({ field: fieldYahoo({ 'Abogado': 2 }) });
    A.ok(!d.survivor.entrants['Abogado'], 'Abogado is not published');
    A.equal(Object.keys(d.survivor.entrants).length, 21, 'everyone else is');
    A.equal(resultsOf(d.survivor.entrants['Juan1768']), 'WWWWWLWWWWWWLL');
    A.ok(warn.some(w => /Abogado/.test(w) && /Field/.test(w) && /no coinciden/.test(w)), 'warning names the entrant: ' + warn.join(' | '));
    A.equal(d.survivor.decidedWeek, 14, 'the rest still decides');
  }],
  ['an entrant missing from Field is withheld and warned too', () => {
    const rows = fieldYahoo().rows().filter(r => r[0] !== 'Rastaman');
    const { d, warn } = build({ field: makeSheet('Field', rows) });
    A.ok(!d.survivor.entrants['Rastaman']);
    A.ok(warn.some(w => /Rastaman/.test(w) && /sin dato/.test(w)));
  }],
  ['a tie is not a strike (the model), a week 18 double pick stores two entries, and a missing game stores no result and warns', () => {
    const grid = ['Pick Set'].concat(Array.from({ length: 18 }, (_, i) => String(i + 1)), ['P1', 'P2', 'P3', 'P4']);
    const mk = (osos, juan, cyber) => gridSheet([['Osos de Grayslake'].concat(osos), ['JuanGana'].concat(juan), ['Cyber70'].concat(cyber)], grid);
    const base = Array(17).fill('');
    const tieRow = ['DET'].concat(base.slice(1, 17), ['KC\nSF']);       // week 1 DET tie, week 18 double pick
    const lone = ['MIA'].concat(base.slice(1));                        // MIA never played: no result
    const games = [['DET', 'CHI', 17, 17, day(sunday(1))], ['KC', 'LV', 20, 10, day(sunday(18))], ['SF', 'LV', 3, 30, day(sunday(18) + 1)]];
    const { d, warn } = build({
      grid: mk(tieRow, ['KC'].concat(Array(17).fill('')), lone), scores: games,
      field: makeSheet('Field', [['Entrant', 'Strikes', 'Alive?'], ['Osos de Grayslake', '1', 'Alive'], ['JuanGana', '0', 'Alive'], ['Cyber70', '0', 'Alive']]),
    });
    const e = d.survivor.entrants['Osos de Grayslake'];
    A.deep(e.picks, [[1, 'DET', 'P'], [18, 'KC', 'W'], [18, 'SF', 'L']], 'tie is P, double pick has two entries in week 18');
    A.equal(e.strikes, 1, 'only the L is a strike, the tie is not');
    A.equal(e.out, null);
    A.ok(warn.some(w => /Cyber70/.test(w) && /sin resultado/.test(w) && /semana 1/.test(w)), 'no game: warned and not guessed: ' + warn.join(' | '));
    A.deep(d.survivor.entrants['Juan1768'].picks, [[1, 'KC', null]], 'KC played in week 18, not in week 1: no result');
    A.deep(d.survivor.entrants['Cyber70'].picks, [[1, 'MIA', null]], 'an unplayed pick keeps its team and a null result');
  }],
  ['a "-" before the latest week is no pick (a strike), in the latest week it is not played yet, and the Alive flag of Field must agree', () => {
    const grid = ['Pick Set'].concat(Array.from({ length: 18 }, (_, i) => String(i + 1)), ['P1', 'P2', 'P3', 'P4']);
    const row = (n, cells) => [n].concat(cells);
    const rows = [row('Osos de Grayslake', ['-', '-', '-', 'KC'].concat(Array(14).fill(''))), row('JuanGana', ['KC', '-', 'KC', 'KC'].concat(Array(14).fill('')))];
    const games = [['KC', 'LV', 20, 10, day(sunday(1))], ['KC', 'LV', 20, 10, day(sunday(3))], ['KC', 'LV', 20, 10, day(sunday(4))]];
    const f = (a, b, c, d) => makeSheet('Field', [['Entrant', 'Strikes', 'Alive?'], ['Osos de Grayslake', a, b], ['JuanGana', c, d]]);
    let r = build({ grid: gridSheet(rows, grid), scores: games, field: f('3', '', '1', 'Alive') });
    const o = r.d.survivor.entrants['Osos de Grayslake'];
    A.deep(o.picks.map(p => p[2]), ['M', 'M', 'M'], 'three missed weeks, then out: later picks are dropped');
    A.equal(o.out, 3, 'out in week 3');
    A.equal(r.d.survivor.entrants['Juan1768'].strikes, 1, 'one "-" in a past week is one strike');
    r = build({ grid: gridSheet(rows, grid), scores: games, field: f('3', 'Alive', '1', 'Alive') });
    A.ok(!r.d.survivor.entrants['Osos de Grayslake'], 'withheld'); A.ok(r.warn.some(w => /Osos/.test(w) && /vivo/.test(w)), 'Field says alive, the grid says out: warned: ' + r.warn.join(' / '));
    A.ok(r.warn.some(w => /Osos/.test(w) && /Field tiene/.test(w) && /vivo/.test(w)), 'only the alive flag differs: its own wording');
    const rows2 = [row('Osos de Grayslake', ['KC', 'KC', 'KC', '-'].concat(Array(14).fill(''))), row('JuanGana', ['KC', 'KC', 'KC', 'KC'].concat(Array(14).fill('')))];
    r = build({ grid: gridSheet(rows2, grid), scores: games, field: f('0', 'Alive', '0', 'Alive') });
    A.deep(r.d.survivor.entrants['Osos de Grayslake'].picks.map(p => p[0]), [1, 2, 3], 'a dash in the latest week is not played yet, no strike');
  }],
  ['the Wednesday before Thanksgiving counts in the following week, and a Wednesday look-back settles a pick', () => {
    const thanks = new Date(Date.UTC(2026, 10, 25, 23, 0, 0));          // Wed 2026-11-25 17:00 Chicago
    const thu = new Date(Date.UTC(2026, 10, 26, 18, 0, 0));
    const { ctx } = setup();
    const scores = [{ home: 'LAR', away: 'GB', hp: 30, ap: 20, kick: thanks }, { home: 'DET', away: 'CHI', hp: 20, ap: 24, kick: thu }];
    A.equal(ctx.survivorWeek_(thanks), 12, 'Wednesday game is week 12 (Yahoo)');
    A.equal(ctx.nflWeekRaw_(thanks), 11, 'the plain calendar says 11');
    A.equal(ctx.settleSurvivorPick_('LAR', 12, scores), 'W', 'LAR in week 12 wins');
    A.equal(ctx.settleSurvivorPick_('GB', 12, scores), 'L', 'GB in week 12 loses');
    A.equal(ctx.settleSurvivorPick_('LAR', 11, scores), '', 'and not in week 11');
    A.equal(ctx.settleSurvivorPick_('DET', 12, scores), 'L');
    // look-back: a Wednesday that closes week 4 settles a week 5 pick whose team has no game in week 5
    const wed = day(7 * 4);
    A.equal(ctx.settleSurvivorPick_('NE', 5, [{ home: 'NE', away: 'MIA', hp: 10, ap: 3, kick: wed }]), 'W', 'Wednesday before counts when the week has no game');
    A.equal(ctx.settleSurvivorPick_('NE', 5, [{ home: 'NE', away: 'MIA', hp: 10, ap: 3, kick: day(7 * 3) }]), '', 'a Wednesday two weeks back does not');
  }],
  ['no Survivor_Grid tab: no survivor block, no extras, the rest of data.json is as before', () => {
    const { d } = build({ grid: null });
    A.ok(!('survivor' in d) && !('extras' in d));
  }],
  ['a grid with a header but nobody decided yet has survivor with decidedWeek null and no extras', () => {
    const rows = GRID.filter(r => ['Osos de Grayslake', 'JuanGana'].indexOf(r[0]) >= 0).map(r => r.map((c, j) => j > 12 ? '-' : c));
    const { d } = build({ grid: gridSheet(rows), field: makeSheet('Field', [['Entrant', 'Strikes'], ['Osos de Grayslake (YOU)', '1'], ['JuanGana', '1']]) });
    A.equal(d.survivor.decidedWeek, null);
    A.deep(d.survivor.champion, []);
    A.ok(!('extras' in d));
  }],
  ['golf rule: everybody still alive going out in the same week are the champions and there is no runner-up', () => {
    const rows = [['Osos de Grayslake', 'DET', 'DET', 'DET'], ['JuanGana', 'DET', 'DET', 'DET'], ['Cyber70', 'DET', 'SF', 'SF']];
    const games = [['DET', 'CHI', 1, 9, day(sunday(1))], ['DET', 'CHI', 1, 9, day(sunday(2))], ['DET', 'CHI', 1, 9, day(sunday(3))], ['SF', 'LV', 30, 3, day(sunday(2))], ['SF', 'LV', 30, 3, day(sunday(3))]];
    // week 1..3: Osos and Juan lose three times (out in 3). Cyber70 loses week 1, wins 2 and 3.
    const g = gridSheet(rows);
    const { d } = build({ grid: g, scores: games, field: makeSheet('Field', [['Entrant', 'Strikes'], ['Osos de Grayslake', '3'], ['JuanGana', '3'], ['Cyber70', '1']]) });
    A.equal(d.survivor.decidedWeek, 3);
    A.deep(d.survivor.champion, ['Cyber70'], 'the last one alive');
    A.deep(d.survivor.runnerUp.sort(), ['Juan1768', 'Osos de Grayslake'], 'both went out in week 3, tied for second');
    // now Cyber70 also loses in week 3: all three go out together
    const rows2 = [['Osos de Grayslake', 'DET', 'DET', 'DET'], ['JuanGana', 'DET', 'DET', 'DET'], ['Cyber70', 'DET', 'DET', 'DET']];
    const r2 = build({ grid: gridSheet(rows2), scores: games, field: makeSheet('Field', [['Entrant', 'Strikes'], ['Osos de Grayslake', '3'], ['JuanGana', '3'], ['Cyber70', '3']]) });
    A.equal(r2.d.survivor.decidedWeek, 3);
    A.deep(r2.d.survivor.champion.slice().sort(), ['Cyber70', 'Juan1768', 'Osos de Grayslake'], 'everybody out together: all are champions');
    A.deep(r2.d.survivor.runnerUp, []);
  }],
  ['publishing writes editions/extra-survivor.json with its own Tribune, lists it under extras and leaves weeks alone', () => {
    const tribune = [TRIBUNE_HEAD,
      ['Survivor', 'Edición', 'panteon', 'EXTRA: HASTA EL ÚLTIMO', '', 'TRUE'],
      ['Survivor', 'Portada', '', 'Osos de Grayslake gana', 'Un strike en 14 semanas.', 'TRUE'],
      ['Survivor', 'Columna', '', '', 'Se acabó.', 'TRUE'],
      ['Survivor', 'Clasificado', 'KinkyKing', 'Q.E.P.D.', 'Cayó en la semana 3.', 'TRUE'],
      ['Survivor', 'Dato', '', 'Premio', 'Algo.', 'TRUE'],
      ['Survivor', 'Dato', '', 'No marcado', 'No sale.', 'FALSE'],
      ['1', 'Portada', '', 'Semana uno', 'Del semanal.', 'TRUE']];
    const github = makeGithub(null);
    const { ctx } = setup({ tribune, github });
    const r = ctx.publishLeaderboard();
    A.equal(r.status, 'published');
    const files = github.state.files;
    A.ok(files['editions/extra-survivor.json'], 'the EXTRA file is written');
    const ex = JSON.parse(files['editions/extra-survivor.json'].text);
    A.equal(ex.tribune.portada.titulo, 'Osos de Grayslake gana');
    A.equal(ex.tribune.edicion.tema, 'panteon');
    A.deep(ex.tribune.datos.map(x => x.titulo), ['Premio']);
    A.equal(ex.tribune.clasificados[0].titulo, 'Q.E.P.D.');
    A.equal(ex.survivor.decidedWeek, 14, 'a full snapshot with its survivor block');
    A.ok(ex.pickem && ex.prizes, 'and the rest of data.json');
    const main = JSON.parse(files['data.json'].text);
    A.equal(main.tribune.portada.titulo, 'Semana uno', 'the week keeps its own Portada, the Survivor rows are not part of any week');
    A.equal(main.tribune.clasificados.length, 0);
    A.deep(main.extras, [{ key: 'survivor', titulo: 'EXTRA: HASTA EL ÚLTIMO', week: 14 }], 'the Edición banner is the EXTRA title');
    const idx = JSON.parse(files['editions/index.json'].text);
    A.deep(idx.weeks, [1], 'weeks holds only the week');
    A.deep(idx.extras, main.extras, 'extras listed under their own key');
    A.ok(!files['editions/semana-14.json'], 'no weekly edition for the EXTRA');
    // a second publish with nothing new commits nothing; a row change rewrites the EXTRA only
    const n = github.state.puts.length;
    ctx.publishLeaderboard();
    A.equal(github.state.puts.length, n, 'idempotent');
  }],
  ['the EXTRA file is rewritten when its rows change, and not when only the weekly scores do', () => {
    const tribune = [TRIBUNE_HEAD, ['Survivor', 'Portada', '', 'Uno', '', 'TRUE']];
    const github = makeGithub(null);
    const s = setup({ tribune, github });
    s.ctx.publishLeaderboard();
    const first = github.state.puts.filter(p => p.path === 'editions/extra-survivor.json').length;
    A.equal(first, 1);
    s.participants.getSheets().find(t => t.getName() === 'Tribune').getRange(2, 4).setValue('Dos');
    s.ctx.publishLeaderboard();
    A.equal(github.state.puts.filter(p => p.path === 'editions/extra-survivor.json').length, 2, 'changed row rewrites it');
    const pk = s.participants.getSheets().find(t => t.getName() === 'PickEm_Board');
    pk.getRange(5, 3).setValue('99');
    s.ctx.publishLeaderboard();
    A.equal(github.state.puts.filter(p => p.path === 'editions/extra-survivor.json').length, 2, 'a weekly score alone does not');
  }],
  ['the Warnings table checks the EXTRA rows with the same Firma, Edición and Para checks, labeled, and never the last-place rules', () => {
    const tribune = [TRIBUNE_HEAD,
      ['Survivor', 'Portada', '', 'P', 'T', 'TRUE'],
      ['Survivor', 'Firma', '', '', '', 'TRUE'],
      ['Survivor', 'Firma', 'Nadie Conocido', 'Pluma', '', 'TRUE'],
      ['Survivor', 'Edición', 'navidad', 'X', '', 'TRUE'],
      ['Survivor', 'Clasificado', 'KinkyKing, Silverback', 'Q.E.P.D.', 'Dos nombres.', 'TRUE'],
      ['Survivor', 'Columna', 'KinkyKing', '', 'KinkyKing es el último.', 'TRUE'],
      ['Survivor', 'Columna', 'KinkyKing', '', 'Otra vez KinkyKing, último.', 'TRUE']];
    const { ctx, participants } = setup({ tribune });
    ctx.publishLeaderboard();
    const t = participants.getSheets().find(x => x.getName() === 'Tribune');
    const texts = t.rows().slice(1).map(r => String(r[8] || '')).filter(Boolean);
    A.ok(texts.length >= 3, texts.join(' | '));
    texts.forEach(x => A.match(x, /^EXTRA Survivor: /, 'labeled: ' + x));
    A.ok(texts.some(x => /Firma sin Para ni Título/.test(x)), 'firma blank');
    A.ok(texts.some(x => /Tema desconocido "navidad"/.test(x)), 'edición');
    A.ok(texts.some(x => /Q\.E\.P\.D\./.test(x)), 'q.e.p.d. needs one exact call sign');
    A.ok(!texts.some(x => /sale en \d+ filas|segunda semana/i.test(x)), 'no last-place rules for the EXTRA');
  }],
  ['a publish with no Survivor rows and no Survivor_Grid leaves the weekly output as it was', () => {
    const a = build({ grid: null, tribune: [TRIBUNE_HEAD, ['1', 'Portada', '', 'Uno', '', 'TRUE']] }).d;
    A.deep(Object.keys(a).sort(), ['apodos', 'fans', 'pickem', 'picks', 'prizes', 'season', 'strikes', 'survivorOut', 'tribune', 'updated', 'week', 'weeks', 'winners']);
    const { ctx, github } = setup({ grid: null, tribune: [TRIBUNE_HEAD, ['1', 'Portada', '', 'Uno', '', 'TRUE']] });
    ctx.publishLeaderboard();
    A.deep(Object.keys(github.state.files).sort(), ['data.json', 'editions/index.json', 'editions/semana-01.json']);
    A.ok(!('extras' in JSON.parse(github.state.files['editions/index.json'].text)));
  }],
  ['the layout of the model workbook: preview and log panels below the paste area, a (YOU) row and a repeated name never become entrants', () => {
    const head = ['Pick Set'].concat(Array.from({ length: 18 }, (_, i) => String(i + 1)), ['P1', 'P2', 'P3', 'P4']);
    const rows = GRID.map((r, i) => i === 0 ? [r[0] + ' (YOU)'].concat(r.slice(1)) : r);
    const g = gridSheet(rows, head);
    const data = g.rows();
    while (data.length < 70) data.push([]);                              // the paste area ends at row 70
    data.push(['Allow strike change for:', 'Osos de Grayslake']);          // row 71
    data.push(['DO NOT TYPE']);
    data.push(['Entrant (pasted)', 'Matched Field entrant', 'Picks by week', 'Strikes', 'Status', 'Detail']);
    GRID.forEach(r => data.push([r[0], 'x', 'DET SF KC', '1 -> 1', 'OK', '']));    // the preview panel, one row per entrant
    data.push([]); data.push(['Entrant', 'Week', 'Log now', 'Grid says', 'Change', 'Note']);
    const { d, warn } = build({ grid: g });
    A.equal(Object.keys(d.survivor.entrants).length, 22, 'the same 22, none twice');
    A.equal(d.survivor.decidedWeek, 14);
    A.deep(d.survivor.champion, ['Osos de Grayslake'], 'the (YOU) row is still Osos');
    A.deep(warn.filter(w => /Survivor/.test(w)), [], 'and no warnings: ' + warn.slice(0, 3).join(' | '));
    // a repeated name inside the paste area keeps its first row
    const dup = gridSheet(GRID.concat([['Abogado', 'LAC', 'LAC', 'LAC']]));
    A.equal(resultsOf(build({ grid: dup }).d.survivor.entrants['Abogado']), 'WWLWLL');
  }],
  ['picks after the decided week do not count: the champion keeps their run and is not withheld', () => {
    const rows = GRID.map((r, i) => i === 0 ? r.concat(['DEN', 'DEN']) : r);    // Osos keeps picking in weeks 15 and 16 after it ended
    const games = scoresFor([['DEN', 'LV', 3, 30, day(sunday(15))], ['DEN', 'LV', 3, 30, day(sunday(16))]]);
    const { d, warn } = build({ grid: gridSheet(rows), scores: games });
    const e = d.survivor.entrants['Osos de Grayslake'];
    A.ok(e, 'published');
    A.equal(e.strikes, 1);
    A.equal(e.picks.length, 14, 'nothing past week 14');
    A.deep(warn.filter(w => /Survivor/.test(w)), []);
  }],
  ['nobody is crowned while a pick up to the deciding week has no result', () => {
    const games = scoresFor().filter(g => !(g[0] === 'CIN' && g[4].getTime() === day(sunday(13)).getTime()));   // Juan1768's week 13 pick has no game
    const { d, warn } = build({ scores: games });
    A.equal(d.survivor.decidedWeek, null, 'not decided on a pending result');
    A.deep(d.survivor.champion, []);
    A.ok(!('extras' in d));
    A.ok(warn.some(w => /Survivor/.test(w)));
  }],
  ['an EXTRA that is no longer decided is withdrawn from the index, and a missing tab keeps it', () => {
    const tribune = [TRIBUNE_HEAD, ['Survivor', 'Portada', '', 'Uno', '', 'TRUE']];
    const github = makeGithub(null);
    const a = setup({ tribune, github });
    a.ctx.publishLeaderboard();
    A.equal(JSON.parse(github.state.files['editions/index.json'].text).extras.length, 1);
    // the same repo, the tab gone: the old list stands
    const b = setup({ tribune, github, grid: null });
    b.ctx.publishLeaderboard();
    A.equal(JSON.parse(github.state.files['editions/index.json'].text).extras.length, 1, 'a missing tab keeps it');
    // the grid is back but a pick is pending again: withdrawn
    const games = scoresFor().filter(g => !(g[0] === 'CIN' && g[4].getTime() === day(sunday(13)).getTime()));
    const c = setup({ tribune, github, scores: games });
    c.ctx.publishLeaderboard();
    A.ok(!('extras' in JSON.parse(github.state.files['editions/index.json'].text)), 'no longer decided: not listed');
  }],
  ['the static guard: Publish.js still has no clear or delete call on Picks_Log and the Survivor reader only reads', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'gas', 'Publish.js'), 'utf8');
    const s = src.slice(src.indexOf('function readSurvivorGrid_'), src.indexOf('/** Finds a tab by name'));
    A.ok(s.length > 1000, 'the survivor block was found');
    A.ok(!/\.(setValue|setValues|clear|clearContent|deleteRow|deleteRows|deleteSheet|insertSheet|appendRow|setFormula)\(/.test(s), 'the Survivor reader never writes to a workbook');
  }],
]);
