'use strict';
// Shared fixtures for the Survivor EXTRA tests: the real Yahoo Survivor Group Picks table (test/fixtures/survivor_grid.txt),
// the results the commissioner expects for it, and a Scores tab that gives every pick that result (synthetic opponents).
const fs = require('fs');
const path = require('path');
const { makeSheet, makeWorkbook, makeGithub, loadPublisher } = require('./mock_gas');

// ---- Fixtures ---------------------------------------------------------------

const GRID = fs.readFileSync(path.join(__dirname, 'fixtures', 'survivor_grid.txt'), 'utf8').split(/\r?\n/).filter(Boolean).map(l => l.split('|'));

// Pick'em call sign | results by week | strikes | out week (null = alive), as the commissioner gave them.
const EXPECTED = [
  ['Osos de Grayslake', 'WWWWLWWWWWWWWW', 1, null],
  ['Juan1768', 'WWWWWLWWWWWWLL', 3, 14],
  ['Cyber70', 'WWWWLWWWWWLWL', 3, 13],
  ['This is our year', 'LWWWWLL', 3, 7],
  ['Jorge_B', 'WWWLWLL', 3, 7],
  ['Abogado', 'WWLWLL', 3, 6],
  ['Conquistador', 'WLLWWL', 3, 6],
  ['King of The North', 'LWWWLM', 3, 6],
  ['MVP21', 'WLLWWL', 3, 6],
  ['Mean Machine', 'LWWWLL', 3, 6],
  ['SinCasco', 'LLWWWL', 3, 6],
  ['Puto el que lo lea', 'LWLWWL', 3, 6],
  ['Steel Man', 'WLWWLL', 3, 6],
  ['Chitown’DemBoyz', 'LWWWLL', 3, 6],
  ['Niners', 'MWWWMM', 3, 6],
  ['Silverback', 'LLWWWL', 3, 6],
  ['Andrea’s Picks', 'LLWWL', 3, 5],
  ['Billy Beaner', 'LLWWL', 3, 5],
  ['Manolito’s winning picks', 'WLLWL', 3, 5],
  ['Rastaman', 'LLWWL', 3, 5],
  ['X-Men Let’s go Boys', 'LMWWL', 3, 5],
  ['KinkyKing', 'LLL', 3, 3],
];
const NAMES = EXPECTED.map(e => e[0]);
// Yahoo's name for each call sign, in grid order (the grid rows and EXPECTED are in the same order)
const YAHOO = GRID.map(r => r[0]);

const day = (d, h) => new Date(Date.UTC(2026, 8, 9 + d, h == null ? 18 : h, 0, 0));   // d days after the Wednesday opener
const sunday = w => 7 * (w - 1) + 4;                                                    // the Sunday of NFL week w

/** Scores that give every (week, team) pick of the grid its expected result. A synthetic opponent that nobody picked that week. */
function scoresFor(extraGames) {
  const need = {};                                   // 'w|TEAM' -> W | L
  GRID.forEach((row, i) => row.slice(1).forEach((cell, j) => {
    const r = EXPECTED[i][1][j];
    if (!r || r === 'M') return;
    const k = (j + 1) + '|' + cell;
    if (need[k] && need[k] !== r) throw new Error('the expected results disagree about ' + k);
    need[k] = r;
  }));
  const teams = ['ARI', 'ATL', 'BAL', 'BUF', 'CAR', 'CHI', 'CIN', 'CLE', 'DAL', 'DEN', 'DET', 'GB', 'HOU', 'IND', 'JAX', 'KC', 'LV', 'LAC', 'LAR', 'MIA', 'MIN', 'NE', 'NO', 'NYG', 'NYJ', 'PHI', 'PIT', 'SF', 'SEA', 'TB', 'TEN', 'WAS'];
  const byWeek = {};
  Object.keys(need).forEach(k => { const [w, t] = k.split('|'); (byWeek[w] = byWeek[w] || []).push(t); });
  const games = [];
  Object.keys(byWeek).forEach(w => {
    const used = {};
    byWeek[w].forEach(t => used[t] = true);
    byWeek[w].forEach(t => {
      const opp = teams.find(x => !used[x]); used[opp] = true;
      const win = need[w + '|' + t] === 'W';
      games.push([t, opp, win ? 24 : 10, win ? 10 : 24, day(sunday(Number(w)))]);
    });
  });
  return games.concat(extraGames || []);
}
function scoresSheet(games) {
  const rows = [['Scores'], [], ['Home', 'Away', 'Home pts', 'Away pts', 'Completed?', 'Kickoff (UTC)']];
  games.forEach(g => rows.push([g[0], g[1], g[2], g[3], 'YES', g[4]]));
  return makeSheet('Scores', rows);
}
function gridSheet(rows, head) {
  const h = head || ['Pick Set'].concat(Array.from({ length: 18 }, (_, i) => String(i + 1)), ['P1', 'P2', 'P3', 'P4']);
  const body = (rows || GRID).map(r => { const o = r.slice(); while (o.length < h.length) o.push('-'); return o; });
  return makeSheet('Survivor_Grid', [['Yahoo Survivor'], ['Group Picks'], [], [], [], h].concat(body));
}
const fieldYahoo = (over) => {
  const rows = [['Field'], [], [], ['Entrant', 'Strikes', 'Alive?']];
  GRID.forEach((r, i) => { const st = (over && over[r[0]] != null) ? over[r[0]] : EXPECTED[i][2]; rows.push([r[0] + (i === 0 ? ' (YOU)' : ''), String(st), st >= 3 ? '' : 'Alive']); });
  return makeSheet('Field', rows);
};

function board() {
  const head = ['Rank', 'Pick Set Name'];
  for (let w = 1; w <= 18; w++) head.push('Wk ' + w);
  head.push('Total', 'Dropped');
  const rows = [['Fourth and Beers 2026'], ['Weekly performance'], [], head];
  NAMES.forEach((n, i) => { const r = [String(i + 1), n, String(60 + i)]; for (let w = 1; w < 18; w++) r.push(''); r.push(String(60 + i), '0'); rows.push(r); });
  return makeSheet('PickEm_Board', rows);
}
const TRIBUNE_HEAD = ['Semana', 'Sección', 'Para', 'Título', 'Texto', 'Publicar'];

function setup(o) {
  o = o || {};
  const participants = makeWorkbook('participants', [board(), makeSheet('Sheet1', [['Call Sign PickEm', 'Fan of'], ['Silverback', 'PIT']]), makeSheet('Tribune', o.tribune || [TRIBUNE_HEAD])]);
  const modelTabs = [o.field || fieldYahoo(), scoresSheet(o.scores || scoresFor())];
  if (o.grid !== null) modelTabs.push(o.grid || gridSheet());
  const model = makeWorkbook('model', modelTabs);
  const github = o.github || makeGithub(null);
  const ctx = loadPublisher({ participants, model, github, now: o.now || '2026-12-16T17:00:00Z' });
  return { ctx, github, participants, model };
}
function build(o) {
  const { ctx, github, participants } = setup(o);
  const warn = [];
  const d = ctx.buildData_(ctx.SpreadsheetApp.openById('participants'), ctx.SpreadsheetApp.openById('model'), null, warn);
  return { d: JSON.parse(JSON.stringify(d)), warn, ctx, github, participants };
}
module.exports = { GRID, EXPECTED, NAMES, YAHOO, day, sunday, scoresFor, scoresSheet, gridSheet, fieldYahoo, board, TRIBUNE_HEAD, setup, build };
