'use strict';
// Week 5 Yahoo Group Picks, from test/fixtures/week5-grouppicks.txt (pipe separated). The Winner row and the +/- marks
// are not part of Yahoo's paste: they are the expected answer and Yahoo's own correct/incorrect marks, for assertions only.
const fs = require('fs');
const path = require('path');

const lines = fs.readFileSync(path.join(__dirname, 'fixtures', 'week5-grouppicks.txt'), 'utf8').split(/\r?\n/).filter(Boolean).map(l => l.split('|'));
const favored = lines[0].slice(1), spread = lines[1].slice(1), underdog = lines[2].slice(1), winner = lines[3].slice(1);
const sets = lines.slice(4).map(r => ({
  name: r[0],
  points: Number(r[16]),
  cells: r.slice(1, 16).map(c => {
    if (!c) return null;
    const m = /^(\w+)\((\d+)\)([+-])$/.exec(c);
    return { team: m[1], conf: Number(m[2]), mark: m[3] };
  }),
}));

/** The paste as Yahoo gives it: header rows, "Team Name | Points", then one row per pick set. Every third cell has the confidence on a second line. */
function paste(opts) {
  opts = opts || {};
  const rows = [['Favored'].concat(favored), ['Spread'].concat(spread), ['Underdog'].concat(underdog), ['Team Name', 'Points']];
  sets.forEach((s, i) => {
    const pts = opts.points && opts.points[s.name] != null ? opts.points[s.name] : s.points;
    rows.push([s.name].concat(s.cells.map((c, g) => !c ? '' : ((g + i) % 3 === 0 ? c.team + '\n(' + c.conf + ')' : c.team + ' (' + c.conf + ')')), [String(pts)]));
  });
  return rows;
}
/** The same paste when it lands as tab-separated text in column A. */
function pasteTabbed(opts) { return paste(opts).map(r => [r.join('\t')]); }

/** PickEm_Board rows (Yahoo's weekly table) with weeks 1 to 5 of the real week 5 data. */
function board5() {
  const W5 = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'week5.json'), 'utf8'));
  const head = ['Rank', 'Pick Set Name'];
  for (let w = 1; w <= 18; w++) head.push('Wk ' + w);
  head.push('Total', 'Dropped');
  const rows = [['Fourth and Beers 2026'], [], head];
  W5.pickem.forEach((p, i) => {
    const r = [String(i + 1), p.name];
    for (let w = 0; w < 18; w++) r.push(w < p.weeks.length ? String(p.weeks[w]) : '');
    r.push(String(p.total), String(p.dropped));
    rows.push(r);
  });
  return rows;
}

const WINNER_RES = winner.map((w, g) => w.toUpperCase() === favored[g].toUpperCase() ? 'F' : w.toUpperCase() === underdog[g].toUpperCase() ? 'U' : 'P');

module.exports = { favored, spread, underdog, winner, sets, paste, pasteTabbed, board5, WINNER_RES };

/** data.json "picks" for week 5, built by the publisher itself from the paste (so the page tests use the real shape). */
function picks5(pasteRows) {
  const { makeSheet, makeWorkbook, makeGithub, loadPublisher } = require('./mock_gas');
  const ws = makeWorkbook('participants', [makeSheet('PickEm_Board', board5()), makeSheet('Picks_Board', pasteRows || paste())]);
  const ctx = loadPublisher({ participants: ws, model: makeWorkbook('model', []), github: makeGithub(null) });
  const warn = [];
  const d = ctx.buildData_(ctx.SpreadsheetApp.openById('participants'), ctx.SpreadsheetApp.openById('model'), null, warn);
  return { picks: JSON.parse(JSON.stringify(d.picks)), warn };
}
module.exports.picks5 = picks5;

// ---- Scores (the model workbook's tab) and the week 12 shape ------------------------------------------------------------

const FULL = {
  ARI: 'Arizona Cardinals', ATL: 'Atlanta Falcons', BAL: 'Baltimore Ravens', BUF: 'Buffalo Bills', CAR: 'Carolina Panthers',
  CHI: 'Chicago Bears', CIN: 'Cincinnati Bengals', CLE: 'Cleveland Browns', DAL: 'Dallas Cowboys', DEN: 'Denver Broncos',
  DET: 'Detroit Lions', GB: 'Green Bay Packers', HOU: 'Houston Texans', IND: 'Indianapolis Colts', JAX: 'Jacksonville Jaguars',
  KC: 'Kansas City Chiefs', LV: 'Las Vegas Raiders', LAC: 'Los Angeles Chargers', LAR: 'Los Angeles Rams', MIA: 'Miami Dolphins',
  MIN: 'Minnesota Vikings', NE: 'New England Patriots', NO: 'New Orleans Saints', NYG: 'New York Giants', NYJ: 'New York Jets',
  PHI: 'Philadelphia Eagles', PIT: 'Pittsburgh Steelers', SF: 'San Francisco 49ers', SEA: 'Seattle Seahawks', TB: 'Tampa Bay Buccaneers',
  TEN: 'Tennessee Titans', WAS: 'Washington Commanders',
};
const SCORES_HEAD = ['GameID', 'Kickoff (UTC)', 'Home', 'Away', 'Home pts', 'Away pts', 'Completed?', 'Straight-up winner', 'Margin (home)'];

/**
 * Scores rows (header in row 3 like the model's tab) that realise res, one F, U or P per game, by the game's own spread.
 * kick is the kickoff text, skip a list of game indexes left out (not played yet). Teams are full names, the home side alternates.
 */
function scoresRows(games, res, kick, skip) {
  const rows = [['Scores — written by fetchScores().'], [], SCORES_HEAD];
  games.forEach((g, i) => {
    if (skip && skip.indexOf(i) >= 0) return;
    const sp = Number(g.spread);
    const margin = res[i] === 'F' ? Math.floor(sp) + 1 : res[i] === 'U' ? Math.ceil(sp) - 1 : sp;
    const favHome = i % 2 === 0, dogPts = 17, favPts = dogPts + margin;
    const fav = FULL[g.fav.toUpperCase()], dog = FULL[g.dog.toUpperCase()];
    rows.push(['g' + i, kick, favHome ? fav : dog, favHome ? dog : fav, favHome ? favPts : dogPts, favHome ? dogPts : favPts, 'YES', '', '']);
  });
  return rows;
}

/** Week 5 games as the publisher reads them. */
function games5() { return favored.map((f, g) => ({ fav: f.toUpperCase(), spread: Number(spread[g]), dog: underdog[g].toUpperCase() })); }

/**
 * The week 12 case: every pick set takes the favorite of one game (index 10) and it does not cover, so the Points cannot tell a
 * loss from a push. Returns {rows, game, res} where res is the true result of every game (U at that game).
 */
function paste12() {
  const G = 10;
  const res = WINNER_RES.slice(); res[G] = 'U';
  const mine = sets.map(s => {
    const cells = s.cells.map((c, g) => g === G ? { team: favored[G], conf: c ? c.conf : 1, mark: '-' } : c);
    const points = cells.reduce((a, c, g) => a + (c && g !== G && c.mark === '+' ? c.conf : 0), 0);
    return { name: s.name, cells, points };
  });
  const sp = spread.slice(); sp[G] = '3';          // a whole number spread, the only kind that can push
  const rows = [['Favored'].concat(favored), ['Spread'].concat(sp), ['Underdog'].concat(underdog), ['Team Name', 'Points']];
  mine.forEach(s => rows.push([s.name].concat(s.cells.map(c => c ? c.team + ' (' + c.conf + ')' : ''), [String(s.points)])));
  const games = games5(); games[G].spread = 3;
  return { rows, game: G, res, games };
}
module.exports.FULL = FULL;
module.exports.scoresRows = scoresRows;
module.exports.games5 = games5;
module.exports.paste12 = paste12;
