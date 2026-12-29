// Fourth & Beers 2026 - publish the Tribune data to GitHub Pages
// v3.8.2 c1.14.0
//
// What it does
//   1. Reads the Yahoo Pick'em leaderboard pasted into the PickEm_Board tab of the participants workbook.
//   2. Reads Survivor strikes from the model's Field tab.
//   3. Reads the "Fan of" column from the participants list (call signs only, never emails).
//   4. Reads the Tribune tab and publishes the rows checked for the current week:
//      Portada, Columna (the paragraphs of the Portada story), Clasificado, Dato, Edición (special edition theme) and Firma (the byline of the chosen Columna).
//      Also reads the optional Apodo column of the participants list (nicknames, so the page can bold them).
//   5. Keeps the Survivor elimination order (who went out, which week) by carrying it over from the last data.json.
//   6. Builds data.json and commits it to the GitHub repo. GitHub Pages republishes the page by itself.
//   7. Archives the week: editions/semana-NN.json is a full copy of that week's data.json and
//      editions/index.json lists the weeks. A week that has moved on is never touched again.
//   8. Lists warnings in the Tribune tab (H:J, one per row: color, text, week, with a blank separator column G) and tints the rows involved when the last place
//      is named more than once, or in two weeks in a row, and so on. It never blocks a publish or edits your text.
//  11. Yahoo is canon for who won the week and which week was dropped. In the pasted weekly table a green font marks the
//      week's winner (Yahoo already applied its tiebreakers) and a red font the dropped week. They are read from the cell
//      font colors and published as data.json winners[] and pickem[].droppedWeek. Without colors (a plain-text paste)
//      the marks from the previous data.json are kept when that week's scores did not change, a single top score
//      wins by itself, and a tie nobody marked is listed as a warning.
//  12. Playoffs. Weeks 19 to 22 live in their own paste areas, Playoffs_Board (Yahoo's playoff table, everyone starts at
//      zero) and Playoffs_Picks (its Group Picks), laid out like the regular-season tabs. Once Playoffs_Board has
//      scores, data.json week is the playoff week (19 to 22), regularWeek stays at 18, and data.json gets a playoffs
//      block. Tribune Semana accepts 19 to 22 or a round name (Wild Card, Divisional, Conferencia, Super Bowl).
//  10. Ends every publish with a status message: a log line, a toast in the workbook and rows 7 to 10 of Picks_Board and PickEm_Board
//      (OK, OK with warnings and the first two, or the error). Rows 1 to 6 hold the instructions for pasting (Group Picks, or
//      Yahoo's weekly table in PickEm_Board) and row 11 marks the paste area, which starts at A12 in both tabs. All of it is rewritten if the tab is wiped. A table pasted
//      at A1 by habit is pushed down, never overwritten.
//   9. Reads Yahoo's Group Picks table from Picks_Board, infers its week from the Points column, infers each game's
//      result from the paste itself (Points must equal the confidence of the correct picks) and keeps the week in
//      Picks_Log. data.json "picks" is rebuilt from Picks_Log on every publish.
//      v3.6.0: Yahoo's own result marks come first. In the paste the side that covered has a green font in the Favored
//      or Underdog row, so a game with a green side is F or U, and neither green is a push only when Scores or the
//      solver confirms it (gray on both sides also means not played yet). Colors, then Scores, then the solver as a
//      check against the Points. A disagreement stores nothing for that game and warns. A paste without colors
//      works as before.
//      v3.5.0: the results are settled from the real scores. The model workbook's Scores tab (read only, same
//      as Field) gives each finished game of that NFL week, and Yahoo's frozen spread from the paste decides F, U or P.
//      The solver then only checks them (and fills the games Scores does not have yet). A result typed by hand into
//      Picks_Log column I is never overwritten by a blank one.
//  14. v3.7.0: the Survivor EXTRA. Reads the model workbook's Survivor_Grid (Yahoo's Survivor Group Picks), settles every pick
//      from Scores (W, L, P tie that is no strike like the model, M missed or a '-' before the latest week), checks the strikes and the Alive? flag against Field, and publishes data.json survivor {entrants,
//      decidedWeek, champion, runnerUp} and extras. Tribune rows with Semana = Survivor are the EXTRA's own and go to
//      editions/extra-survivor.json, listed in editions/index.json under extras. Weekly weeks and facts never see it.
//  15. v3.8.0: Edictos del Comish. Checked Tribune rows with Sección Edicto become tribune.edictos and the season ledger
//      data.json edictos[] (numbered, a week that moved on is locked). After the commit the ledger is written to its own
//      section at the end of the official rules Google Doc (RULES_DOC_ID), which never stops a publish.
//   It only commits when something other than "updated" changed, so running it often is harmless.
//  13. publishLeaderboard() returns a status object {status, week, commitSha, updatedAt, message}, status being "published"
//      or "no_changes". publishManual() is the Publicar button's entry point (publishNow in Code.js, same project,
//      which is bound to the participants workbook). It never throws and adds "busy" (another publish holds the lock,
//      it waits only a few seconds) and "error" (message holds the reason).
//
// One-time setup (Project Settings > Script properties)
//   GITHUB_TOKEN  fine-grained token, this one repo only, permission Contents: Read and write
//   GITHUB_REPO   owner/repo, for example yourname/fourth-and-beers
//   SHEET_ID        workbook that holds the PickEm_Board and Tribune tabs (participants workbook)
//   MODEL_SHEET_ID  model workbook that holds the Field tab (Survivor strikes). Optional, defaults to SHEET_ID.
//   RULES_DOC_ID    the official rules Google Doc (Edictos del Comish). Run setupReglas() once. REGLAS_HASH is the script's own.
// Then run installTriggers() once from the editor and approve the permissions.
// Run setupTribuneTab() once to create the Tribune tab with its dropdown and checkboxes. Safe to repeat: it also
// adds the Edición option to an existing dropdown, renames Sheet1 to Participantes, and inserts the Apodo column
// between G and H of the participants list.
// Setup also creates Picks_Board (paste Yahoo's Group Picks table there) and Picks_Log (durable, never wiped).
// Tabs this script touches in the participants workbook: PickEm_Board, Tribune, Participantes, Picks_Board, Picks_Log.
// Anything else in the workbook (the commissioner's money table, say) is never read, written, renamed or deleted.

var CFG = {
  boardTab: 'PickEm_Board',   // paste Yahoo's weekly performance table here, header row included
  participantsTab: 'Participantes',  // the participants list; setup renames an old Sheet1 to this
  tribuneTab: 'Tribune',     // Semana | Sección | Para | Título | Texto | Publicar (checkbox) | (blank separator) | Color | Warnings | Warning week, in the participants workbook
  fieldTab: 'Field',          // model tab with Entrant / Strikes columns
  survivorTab: 'Survivor_Grid',  // model tab: Yahoo's Survivor Group Picks pasted at A6 (read only)
  thanksWed: '2026-11-25',       // the Wednesday game before Thanksgiving: Yahoo counts it in the following week
  scoresTab: 'Scores',        // model tab with the real game scores (read only): settles the pick results before the solver
  playoffsTab: 'Playoffs_Board',   // Yahoo's playoff table (weeks 19 to 22), same layout as PickEm_Board
  playoffsPicksTab: 'Playoffs_Picks',  // Group Picks of the playoff rounds, same layout as Picks_Board
  picksTab: 'Picks_Board',    // Yahoo Group Picks table pasted at A1, header rows included
  logTab: 'Picks_Log',        // durable: one row per pick set and game, never cleared or deleted by any routine
  path: 'data.json',
  editionsDir: 'editions',
  branch: 'main',
  season: 2026,
  nflOpener: '2026-09-09',       // the Wednesday opener, the first day of NFL week 1. Later weeks run Thursday to Wednesday, America/Chicago
  weeks: 18,
  rounds: 4                    // playoff rounds, played as weeks 19 to 22
};

// Prize money from the reglamento, published as data.json "prizes". After the weekly $50s the pot splits
// 30/10 regular, 30/10 Survivor and 20 playoffs. This is the only place the amounts are written.
var PRIZES = {
  regular: [1050, 350],
  survivor: [1050, 350],
  playoffs: [700],
  weekly: 50,
  weeks: 18
};

// Values of the Sección dropdown in the Tribune tab.
var SECTIONS = ['Portada', 'Columna', 'Clasificado', 'Dato', 'Edición', 'Firma', 'Edicto'];
// The rules an Edicto can change (its Para). Blank is a new rule. The Studio lint reads the same list.
var REGLAS = ['La Feria', 'Premios Semanales', 'Reparto', 'Empates', 'Quiniela Regular', 'Survivor', 'Quiniela de Playoffs'];
var EDICTOS_WEEK = 2;           // more than this in a week is warned about
var TRIBUNE_HEADER = ['Semana', 'Sección', 'Para', 'Título', 'Texto', 'Publicar'];
// Warnings: H = color legend, I = warning text, J = the week it was raised. Row 1 holds the headers.
// G is a narrow blank separator between the Tribune rows (A:F) and the Warnings table.
var WARN_HEADER = ['Color', 'Warnings', 'Warning week'];
var WARN_COL = 8;               // first column of the Warnings table (H), 1-based
var SEP_AFTER = 6;              // the separator column G is inserted after the Publicar column
var WARN_WIDTHS = [50, 300, 90];   // pixel widths of H, I, J: narrow, so the Publicar button at K1 sits closer to the screen
var WARN_KEEP_WEEKS = 3;     // warnings from the 3 weeks before the current one stay listed, older ones roll off
// One light color per warning, cycled. The warning's swatch (G) and the Tribune rows it points at (A:F) share it.
var WARN_COLORS = ['#f4cccc', '#fff2cc', '#d9ead3', '#cfe2f3', '#d9d2e9', '#fce5cd'];
var APODO_AFTER = 7;          // the Apodo column is inserted after column G of the participants list
// Themes the page knows. Add one here and in index.html (THEMES and its CSS block).
var THEMES_KNOWN = ['muertos', 'gracias', 'panteon'];
// The EXTRA editions: a Tribune Semana value (plain text), its file under editions/ and its default title. Add one here to reuse the flow.
var EXTRA_KEYS = { survivor: { sem: 'survivor', file: 'extra-survivor', titulo: 'Survivor: el Panteón' } };

// Survivor call sign -> Pick'em call sign. Only the names that differ. Update if Yahoo names change.
var SURVIVOR_TO_PICKEM = {
  "Beeeeeerman": "This is our year",
  "My First-Rate Pick Set": "Steel Man",
  "Nem's Pick Set": "Chitown'DemBoyz",
  "My Dandy Pick Set": "Puto el que lo lea",
  "Manuel's marvelous picks": "Manolito's winning picks",
  "My Great Pick Set": "Jorge_B",
  "JuanGana": "Juan1768",
  "My Amazing Pick Set": "SinCasco",
  "XMen": "X-Men Let's go Boys"
};

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

var MANUAL_LOCK_MS = 5000;   // the Publicar button waits this long for a running publish, then answers "busy"

/**
 * The loud Estado headline for stored weeks with a game that has no result, 'AVISO: SEMANA 12 SIN RESULTADOS (juegos 5)',
 * several weeks joined with ' / '. '' when every stored game has its result.
 */
function blankResults_(picks) {
  var out = [];
  Object.keys(picks || {}).map(Number).sort(function (x, y) { return x - y; }).forEach(function (w) {
    var open = [];
    picks[w].g.forEach(function (g, i) { if (!g || g[3] == null) open.push(i + 1); });
    if (open.length) out.push('AVISO: SEMANA ' + w + ' SIN RESULTADOS (' + (open.length > 1 ? 'juegos ' : 'juego ') + open.join(', ') + ')');
  });
  return out.join(' / ');
}

/** Run by hand or by trigger. Builds data.json and commits it if anything changed. Returns a status object. */
function publishLeaderboard() {
  var lock = LockService.getScriptLock();
  lock.waitLock(60000); // a burst of checkbox clicks runs one at a time
  try { return publishLeaderboard_(); } finally { lock.releaseLock(); }
}

/** The Publicar button. Same publish and same lock, but it never throws and never waits long: busy and error are statuses. */
function publishManual() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(MANUAL_LOCK_MS)) return publishStatus_('busy', 0, '', '', 'Otra publicación está en curso.');
  try {
    return publishLeaderboard_();
  } catch (e) {
    return publishStatus_('error', 0, '', '', String(e && e.message ? e.message : e).slice(0, 220));
  } finally {
    lock.releaseLock();
  }
}

function publishStatus_(status, week, commitSha, updatedAt, message) {
  return { status: status, week: week, commitSha: commitSha, updatedAt: updatedAt, message: message };
}

function publishLeaderboard_() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('GITHUB_TOKEN');
  var repo = props.getProperty('GITHUB_REPO');
  var sheetId = props.getProperty('SHEET_ID');
  if (!token || !repo || !sheetId) {
    throw new Error('Missing Script properties. Set GITHUB_TOKEN, GITHUB_REPO and SHEET_ID in Project Settings.');
  }
  var ss = SpreadsheetApp.openById(String(sheetId).trim());
  var picksWarn = [], warnTexts = [], data, result;
  try {
    var modelId = props.getProperty('MODEL_SHEET_ID');
    var model = modelId ? SpreadsheetApp.openById(String(modelId).trim()) : ss;
    var cur = readFile_(repo, token, CFG.path);
    data = buildData_(ss, model, cur ? cur.data : null, picksWarn);
    try { warnTexts = reviewTribune_(ss, data, picksWarn); } catch (e) { Logger.log('Warnings skipped: ' + e); warnTexts = picksWarn.slice(); }
    result = commitAll_(repo, token, data, cur, extraFiles_(ss, data));   // {text, sha}
  } catch (e) {
    reportStatus_(ss, 'ERROR ' + stamp_() + '. La publicación falló, revisa Executions en Apps Script.', [String(e && e.message ? e.message : e).slice(0, 220)]);
    throw e;
  }
  Logger.log(result.text);
  // The rules doc comes after the commit and never undoes or blocks it.
  var reglasWarn = '';
  try { reglasWarn = syncReglas_(data.edictos || []); } catch (e) {
    reglasWarn = 'El reglamento no se actualizó: ' + String(e && e.message ? e.message : e).slice(0, 160) + '. Se reintenta en la próxima publicación.';
  }
  var weeks = Object.keys(data.picks || {}).map(Number).sort(function (x, y) { return x - y; });
  var blank = blankResults_(data.picks);
  var line = (warnTexts.length || reglasWarn ? 'OK CON AVISOS ' : 'OK ') + stamp_() + '. Semana ' + data.week + ' ' +
    (result.sha ? 'publicada' : 'sin cambios') + '. Picks guardados: ' +
    (weeks.length ? 'semana' + (weeks.length > 1 ? 's ' : ' ') + weeks.join(', ') : 'ninguno') + '. Avisos: ' +
    (warnTexts.length ? warnTexts.length + ' (abajo y en Tribune, columna I)' : 'ninguno') + '.' + (reglasWarn ? ' ' + reglasWarn : '');
  var bullets = (reglasWarn ? [reglasWarn] : []).concat(warnTexts).slice(0, 2).map(function (t) { return '• ' + t; });
  // Blank results: the loud headline alone in row 8, the usual status (with its time) below it, then the first warning.
  reportStatus_(ss, blank || line, blank ? ['• ' + line].concat(bullets.slice(0, 1)) : bullets);
  var status = publishStatus_(result.sha ? 'published' : 'no_changes', data.week, result.sha, data.updated, result.text);
  if (reglasWarn) { status.aviso = reglasWarn; status.message += ' ' + reglasWarn; }
  return status;
}

/** The clock. One place, so tests can pin it. */
function now_() { return new Date(); }

function stamp_() { return Utilities.formatDate(now_(), 'America/Chicago', 'yyyy-MM-dd HH:mm'); }

/**
 * The end-of-process message: a log line, a toast for whoever has the workbook open, and rows 8 to 10 of Picks_Board
 * (headline, then up to two details). Rows are written only when the text changed.
 */
function reportStatus_(ss, headline, details) {
  details = details || [];
  Logger.log('Estado: ' + [headline].concat(details).join(' '));
  try { ss.toast([headline].concat(details).join('\n'), 'Fourth and Beers', 15); } catch (e) { /* no toast outside a spreadsheet session */ }
  try {
    var want = [headline, details[0] || '', details[1] || ''];
    boardTabs_().forEach(function (t) {
      var sh = findTab_(ss, t[0]);
      if (!sh) return;
      ensureNote_(sh, t[1]);
      for (var i = 0; i < 3; i++) {
        var cell = sh.getRange(NOTE_ROWS - 3 + i, 1, 1, 1);
        if (String(cell.getValue() || '') !== want[i]) cell.setValue(want[i]);
      }
    });
  } catch (e) { Logger.log('Status cell skipped: ' + e); }
}

/** Installable onEdit: publishes after a paste into PickEm_Board or Picks_Board, or a change in Tribune. */
function onBoardEdit(e) {
  if (!e || !e.range) return;
  var name = e.range.getSheet().getName().trim().toLowerCase();
  if ([CFG.boardTab, CFG.picksTab, CFG.playoffsTab, CFG.playoffsPicksTab, CFG.tribuneTab].every(function (t) { return name !== t.toLowerCase(); })) return;
  Utilities.sleep(5000); // let a large paste or a few quick checkbox clicks land
  publishLeaderboard();
}

/** The strict Sección dropdown. Setup and the Studio's write use this one rule. */
function sectionRule_() { return SpreadsheetApp.newDataValidation().requireValueInList(SECTIONS, true).setAllowInvalid(false).build(); }

/** Run once, safe to repeat. Creates the Tribune tab with its header, Sección dropdown and Publicar checkboxes. */
function setupTribuneTab() {
  var ss = SpreadsheetApp.openById(String(PropertiesService.getScriptProperties().getProperty('SHEET_ID')).trim());
  setupTribune_(ss);
  setupPicks_(ss);
  [CFG.playoffsTab, CFG.playoffsPicksTab].forEach(function (n) { if (!findTab_(ss, n)) ss.insertSheet(n); });
  boardTabs_().forEach(function (t) {
    var sh = findTab_(ss, t[0]);
    if (sh) ensureNote_(sh, t[1]);
  });
  orderTabs_(ss);
  Logger.log('Tribune, ' + CFG.boardTab + ', ' + CFG.picksTab + ', ' + CFG.playoffsTab + ', ' + CFG.playoffsPicksTab + ' and ' + CFG.logTab + ' tabs ready in ' + ss.getName());
}

function setupTribune_(ss) {
  var sh = findTab_(ss, CFG.tribuneTab) || ss.insertSheet(CFG.tribuneTab);
  sh.getRange(1, 1, 1, 6).setValues([TRIBUNE_HEADER]).setFontWeight('bold');
  ensureSeparator_(sh);
  sh.getRange(1, WARN_COL, 1, 3).setValues([WARN_HEADER]).setFontWeight('bold');
  sh.setFrozenRows(1);
  var below = sh.getMaxRows() - 1;   // every row under the header, however far the tab has grown
  sh.getRange(2, 2, below, 1).setDataValidation(sectionRule_());
  // insertCheckboxes sets every cell to false, so the ticks are read first and written back
  var publicar = sh.getRange(2, 6, below, 1), ticked = publicar.getValues();
  publicar.insertCheckboxes();
  publicar.setValues(ticked.map(function (r) { return [r[0] === '' ? false : r[0]]; }));
  sh.setColumnWidth(1, 70); sh.setColumnWidth(2, 110); sh.setColumnWidth(3, 170);
  sh.setColumnWidth(4, 190); sh.setColumnWidth(5, 520); sh.setColumnWidth(6, 80);
  sh.getRange(2, 5, below, 1).setWrap(true);
  sh.setColumnWidth(SEP_AFTER + 1, 20); setWarningWidths_(sh);
  sh.getRange(2, WARN_COL + 1, 199, 1).setWrap(true);
  addApodoHeader_(ss);
  return sh;
}

/** Widths of the Warnings table columns. Formatting only, no cell moves. Also used by setupPublishButton in Code.js. */
function setWarningWidths_(sh) {
  WARN_WIDTHS.forEach(function (w, i) { sh.setColumnWidth(WARN_COL + i, w); });
}

/**
 * Prepares the participants list: renames a tab still called Sheet1 to Participantes, and adds the Apodo header
 * if it is missing. Apodo goes in a new column between G and H, so whatever sat in H (a table, say) shifts one
 * column right and keeps its shape. A list narrower than G gets the header in the first free column instead.
 * Idempotent. The page finds every column by its header, so the position and the tab name carry no meaning.
 */
function addApodoHeader_(ss) {
  var f = fanSheet_(ss);
  if (!f) return;
  if (f.sh.getName() === 'Sheet1' && !findTab_(ss, CFG.participantsTab)) f.sh.setName(CFG.participantsTab);
  if (f.apC >= 0) return;
  var col = f.width + 1;
  if (f.sh.getMaxColumns() >= APODO_AFTER) { f.sh.insertColumnAfter(APODO_AFTER); col = APODO_AFTER + 1; }
  f.sh.getRange(f.h + 1, col, 1, 1).setValues([['Apodo']]).setFontWeight('bold');
}

/** Run once. Replaces any earlier triggers from this project. */
function installTriggers() {
  var sheetId = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!sheetId) throw new Error('Set SHEET_ID in Script properties first.');
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  // 1) publish when the board or the Tribune tab is edited (your weekly paste, the checkbox clicks)
  ScriptApp.newTrigger('onBoardEdit').forSpreadsheet(sheetId).onEdit().create();
  // 2) daily sweep, catches Survivor strike changes the model writes by script
  ScriptApp.newTrigger('publishLeaderboard').timeBased().everyDays(1).atHour(7).create();
  Logger.log('Triggers installed: onBoardEdit + daily 7am publishLeaderboard');
}

// ---------------------------------------------------------------------------
// Build data.json
// ---------------------------------------------------------------------------

function buildData_(ss, model, prev, picksWarn) {
  picksWarn = picksWarn || [];
  var board = readBoard_(ss);
  var po = readPlayoffs_(ss, picksWarn);
  var scores = [];
  try { scores = readScores_(model || ss); } catch (e) {
    picksWarn.push(CFG.scoresTab + ': no pude leer los marcadores (' + e + '). Los resultados salen solo de los puntos de Yahoo.');
    Logger.log('Scores skipped: ' + e);
  }
  syncPicks_(ss, board, picksWarn, CFG.picksTab, 0, CFG.boardTab, scores);
  syncPicks_(ss, po || { rows: [], week: 0 }, picksWarn, CFG.playoffsPicksTab, CFG.weeks, CFG.playoffsTab, scores);
  var winners = settleWinners_(board, prev, picksWarn, CFG.boardTab, 0);
  var week = po ? CFG.weeks + po.week : board.week;           // the edition: a regular week, or 19 to 22 once the playoffs have scores
  var fieldAlive = {};
  var strikes = readStrikes_(model || ss, board.names, fieldAlive);
  var tribune = readTribune_(ss, week, board.names);
  var edictos = edictoLedger_(findTab_(ss, CFG.tribuneTab), prev, week, tribune.edictos);
  if (edictos.current.length) tribune.edictos = edictos.current; else delete tribune.edictos;
  var out = {
    survivorOut: survivorOut_(prev, strikes, week, now_()),
    fans: readFans_(ss, board.names),
    apodos: readApodos_(ss, board.names),
    tribune: tribune,
    season: CFG.season,
    week: week,
    weeks: CFG.weeks,
    updated: now_().toISOString(),
    prizes: JSON.parse(JSON.stringify(PRIZES)),
    pickem: board.rows,
    winners: winners,
    strikes: strikes,
    picks: readPicksLog_(ss)
  };
  if (po) {
    out.regularWeek = board.week;
    out.playoffs = {
      week: week,
      rounds: po.week,
      pickem: po.rows.map(function (p) { return { name: p.name, weeks: p.weeks, total: p.total != null ? p.total : p.weeks.reduce(function (x, y) { return x + y; }, 0) }; }),
      winners: settleWinners_(po, prev && prev.playoffs ? { winners: prev.playoffs.winners, pickem: prev.playoffs.pickem } : null, picksWarn, CFG.playoffsTab, CFG.weeks)
    };
  }
  // Both keys exist only with edicts, so a season without them publishes exactly what it did before.
  if (edictos.ledger.length) {
    out.edictos = edictos.ledger;
    var docId = String(PropertiesService.getScriptProperties().getProperty('RULES_DOC_ID') || '').trim();
    if (docId) out.reglas = 'https://docs.google.com/document/d/' + docId + '/preview';
  }
  var sv = readSurvivor_(model || ss, board.names, scores, strikes, picksWarn, fieldAlive);
  if (sv) {
    out.survivor = sv;
    if (sv.decidedWeek) {
      var ed = readTribune_(ss, 'survivor', board.names).edicion;
      out.extras = [{ key: 'survivor', titulo: ed ? ed.titulo : EXTRA_KEYS.survivor.titulo, week: sv.decidedWeek }];
    }
  }
  return out;
}

/** Playoffs_Board as a table like PickEm_Board: weeks 19 to 22 are rounds 1 to 4. null until it has scores. Never throws. */
function readPlayoffs_(ss, warn) {
  var sh = findTab_(ss, CFG.playoffsTab);
  if (!sh) return null;
  try {
    ensureNote_(sh, PLAYOFFS_SPEC);
    var grid = gridOf_(sh);
    if (!grid.some(function (r) { return r.some(function (c) { return /^pick set name$/i.test(c); }); })) {
      if (grid.slice(NOTE_ROWS).some(function (r) { return r.some(function (c) { return c !== ''; }); })) {
        warn.push(CFG.playoffsTab + ': no pude leer la tabla. Pega la tabla completa de los playoffs de Yahoo en A12, encabezados incluidos.');
      }
      return null;
    }
    var t = readTable_(sh, CFG.playoffsTab, true);
    if (t.week > CFG.rounds) t.week = CFG.rounds;
    return t;
  } catch (e) {
    if (!/No scores yet/.test(String(e))) warn.push(CFG.playoffsTab + ': ' + e);
    return null;
  }
}

/** The tab as rows of trimmed strings. A paste that landed as tab-separated text in column A is split into columns. */
function gridOf_(sh, maxCols) {
  return sh.getDataRange().getDisplayValues().map(function (r) {
    var cells = (maxCols ? r.slice(0, maxCols) : r).map(function (c) { return String(c).trim(); });
    var filled = cells.filter(function (c) { return c !== ''; });
    return (filled.length === 1 && filled[0].indexOf('\t') >= 0) ? filled[0].split('\t').map(function (c) { return c.trim(); }) : cells;
  });
}

/** Parses Yahoo's table. Works whether the paste split into columns or landed as tab-separated text in column A. */
function readBoard_(ss) {
  var sh = findTab_(ss, CFG.boardTab);
  if (!sh) throw new Error('Tab "' + CFG.boardTab + '" not found in workbook "' + ss.getName() + '". Tabs it sees: ' +
    ss.getSheets().map(function (t) { return JSON.stringify(t.getName()); }).join(', ') +
    '. If this is the wrong workbook, fix SHEET_ID in Script properties.');
  return readTable_(sh, CFG.boardTab, false);
}

/** The weekly table of one tab. playoffs: the Wk columns are 19 to 22 (or 1 to 4) and count as rounds 1 to 4. */
function readTable_(sh, tabName, playoffs) {
  var values = gridOf_(sh);
  var colors = [];
  try { colors = sh.getDataRange().getFontColors(); } catch (e) { colors = []; }

  var h = -1;
  for (var i = 0; i < values.length; i++) {
    if (values[i].some(function (c) { return /^pick set name$/i.test(c); })) { h = i; break; }
  }
  if (h < 0) throw new Error('No header row with "Pick Set Name" in ' + tabName + '. Paste the whole Yahoo table at A12, header included.');

  var head = values[h];
  var col = function (re) { for (var j = 0; j < head.length; j++) if (re.test(head[j])) return j; return -1; };
  var nameC = col(/^pick set name$/i), totalC = col(/^total/i), dropC = col(/^dropped/i);
  var wkC = [];
  var first = 1;
  if (playoffs) {
    var ns = head.map(function (c) { var m = /^wk\s*(\d+)$/i.exec(c); return m ? Number(m[1]) : 0; }).filter(Boolean);
    first = ns.length && Math.min.apply(null, ns) >= CFG.weeks + 1 ? CFG.weeks + 1 : 1;
  }
  head.forEach(function (c, j) { var m = /^wk\s*(\d+)$/i.exec(c); if (m && Number(m[1]) - first >= 0) wkC[Number(m[1]) - first] = j; });
  if (nameC < 0 || !wkC.length) throw new Error('Could not find the name and week columns in ' + tabName + '.');

  var rows = [], marks = [];
  for (var r = h + 1; r < values.length; r++) {
    var v = values[r], name = v[nameC];
    if (!name) continue;
    var weeks = [], kinds = [];
    for (var q = 0; q < wkC.length; q++) {
      weeks.push(wkC[q] === undefined ? 0 : toNum_(v[wkC[q]]));
      kinds.push(wkC[q] === undefined ? '' : fontKind_(colors[r] && colors[r][wkC[q]]));
    }
    marks.push(kinds);
    rows.push({
      name: name,
      weeks: weeks,
      total: totalC >= 0 ? toNum_(v[totalC]) : null,
      dropped: dropC >= 0 ? toNum_(v[dropC]) : null
    });
  }
  if (rows.length < 2) throw new Error('Fewer than 2 players found in ' + tabName + '.');

  // Current week = last week where anyone scored
  var week = 0;
  for (var k = 0; k < wkC.length; k++) {
    if (rows.some(function (p) { return p.weeks[k] > 0; })) week = k + 1;
  }
  if (week === 0) throw new Error('No scores yet in ' + tabName + '.');
  rows.forEach(function (p) { p.weeks = p.weeks.slice(0, week); });

  // Yahoo's marks: green = the week's winner, red = the dropped week
  var winners = [], warn = [];
  for (var w = 0; w < week; w++) {
    winners.push(rows.filter(function (p, i) { return marks[i][w] === 'green'; }).map(function (p) { return p.name; }));
  }
  rows.forEach(function (p, i) {
    var reds = [];
    for (var w2 = 0; w2 < week; w2++) if (marks[i][w2] === 'red') reds.push(w2 + 1);
    if (reds.length === 1) p.droppedWeek = reds[0];
  });
  return { rows: rows, week: week, names: rows.map(function (p) { return p.name; }), winners: winners, warn: warn };
}

/** 'green' or 'red' for the font colors Yahoo uses to mark the week's winner and the dropped week, '' for anything else. */
function fontKind_(c) {
  var m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim());
  if (!m) return '';
  var r = parseInt(m[1].slice(0, 2), 16), g = parseInt(m[1].slice(2, 4), 16), b = parseInt(m[1].slice(4, 6), 16);
  if (g >= 90 && g > r * 1.4 && g > b * 1.4) return 'green';
  if (r >= 150 && r > g * 1.8 && r > b * 1.8) return 'red';
  return '';
}

/**
 * Settles the weekly winners. Yahoo's green mark wins. Without one, the mark from the previous data.json stands when that
 * week's scores are unchanged, a single top score wins by itself, and a tie nobody marked stays empty (the page splits it)
 * and is listed as a warning. Marks that contradict the scores are warned about. Returns winners[] (one list per week).
 */
function settleWinners_(board, prev, warn, label, base) {
  var out = [];
  for (var k = 0; k < board.week; k++) {
    var scores = board.rows.map(function (p) { return p.weeks[k]; }), top = Math.max.apply(null, scores);
    var tied = board.rows.filter(function (p) { return p.weeks[k] === top; }).map(function (p) { return p.name; });
    var marked = board.winners[k] || [];
    if (!marked.length && prev && prev.winners && prev.winners[k] && prev.winners[k].length && prev.pickem) {
      var same = board.rows.every(function (p) {
        var q = prev.pickem.filter(function (x) { return norm_(x.name) === norm_(p.name); })[0];
        return q && q.weeks[k] === p.weeks[k];
      });
      if (same) marked = prev.winners[k];
    }
    if (marked.length) {
      var off = marked.filter(function (n) { return tied.map(norm_).indexOf(norm_(n)) < 0; });
      if (off.length) warn.push(label + ': semana ' + (base + k + 1) + ', el verde de Yahoo (' + off.join(', ') + ') no está entre los de mayor puntaje (' + tied.join(', ') + '). Gana Yahoo, revisa el pegado.');
      out.push(marked);
    } else if (tied.length === 1) {
      out.push(tied);
    } else {
      out.push([]);
      warn.push(label + ': semana ' + (base + k + 1) + ' tiene empate en el primer lugar (' + tied.join(', ') + ') y la tabla no trae el verde de Yahoo. Pega la tabla con formato para que gane quien dice Yahoo. Mientras, la página reparte el premio.');
    }
  }
  board.rows.forEach(function (p) {
    if (p.droppedWeek == null && prev && prev.pickem) {
      var q = prev.pickem.filter(function (x) { return norm_(x.name) === norm_(p.name); })[0];
      if (q && q.droppedWeek && q.weeks && p.weeks.length >= q.weeks.length && q.weeks.every(function (x, i) { return x === p.weeks[i]; })) p.droppedWeek = q.droppedWeek;
    }
    if (p.droppedWeek != null && p.dropped != null && p.weeks[p.droppedWeek - 1] !== p.dropped) {
      warn.push(label + ': ' + p.name + ', el rojo de Yahoo está en la semana ' + p.droppedWeek + ' (' + p.weeks[p.droppedWeek - 1] + ') pero Dropped dice ' + p.dropped + '. Gana Yahoo, revisa el pegado.');
    }
  });
  return out;
}

/** Strikes keyed by Pick'em name, so the page shows one name per person. */
function readStrikes_(ss, pickemNames, aliveOut) {
  var out = {};
  var sh = findTab_(ss, CFG.fieldTab);
  if (!sh) { Logger.log('No ' + CFG.fieldTab + ' tab in "' + ss.getName() + '", skipping Survivor. Set MODEL_SHEET_ID to the model workbook.'); return out; }
  var values = sh.getDataRange().getDisplayValues();
  var h = -1;
  for (var i = 0; i < values.length; i++) {
    if (values[i].indexOf('Entrant') >= 0 && values[i].indexOf('Strikes') >= 0) { h = i; break; }
  }
  if (h < 0) { Logger.log('No Entrant/Strikes header in ' + CFG.fieldTab + ', skipping Survivor.'); return out; }
  var eC = values[h].indexOf('Entrant'), sC = values[h].indexOf('Strikes'), aC = values[h].indexOf('Alive?');

  var byNorm = {};
  pickemNames.forEach(function (n) { byNorm[norm_(n)] = n; });
  var alias = {};
  Object.keys(SURVIVOR_TO_PICKEM).forEach(function (k) { alias[norm_(k)] = SURVIVOR_TO_PICKEM[k]; });

  var missing = [];
  for (var r = h + 1; r < values.length; r++) {
    var raw = String(values[r][eC] || '').replace(/\(you\)/i, '').trim();
    if (!raw) continue;
    var target = alias[norm_(raw)] || raw;
    var pick = byNorm[norm_(target)];
    if (!pick) { missing.push(raw); continue; }
    out[pick] = toNum_(values[r][sC]);
    if (aliveOut && aC >= 0) aliveOut[pick] = String(values[r][aC]).trim() === 'Alive';
  }
  if (missing.length) Logger.log('Survivor names with no Pick\'em match (add to SURVIVOR_TO_PICKEM): ' + missing.join(', '));
  return out;
}

// ---------------------------------------------------------------------------
// Survivor EXTRA: the whole season's picks of Yahoo's Survivor Group Picks (model workbook, tab Survivor_Grid, read only)
// ---------------------------------------------------------------------------

/**
 * The Survivor grid by header name: [{name, cells: [{week, cell}]}]. Header row has "Pick Set", then 1 to 18 and P1 to P4
 * (the playoff rounds, weeks 19 to 22). A cell holds a team abbreviation, N/A (missed pick), blank (eliminated) or - (a miss before the latest week, not played yet in it) or
 * two picks separated by a line break (the double picks of week 18 and the playoffs). null when the tab or header is missing.
 */
var SURVIVOR_GRID_ROWS = 65;     // rows of entrants under the header of Survivor_Grid (the model's paste area, A6:W70)
function readSurvivorGrid_(model) {
  var sh = findTab_(model, CFG.survivorTab);
  if (!sh) return null;
  var vals = sh.getDataRange().getValues();
  var h = -1;
  for (var i = 0; i < vals.length; i++) {
    if (vals[i].some(function (c) { return plain_(c) === 'pick set'; })) { h = i; break; }
  }
  if (h < 0) return null;
  var head = vals[h].map(function (c) { return String(c).trim(); });
  var nameCol = head.map(plain_).indexOf('pick set');
  var weekOf = {};
  head.forEach(function (t, j) {
    var m = /^P(\d)$/i.exec(t);
    if (m && Number(m[1]) >= 1 && Number(m[1]) <= CFG.rounds) weekOf[j] = CFG.weeks + Number(m[1]);
    else if (/^\d{1,2}$/.test(t) && Number(t) >= 1 && Number(t) <= CFG.weeks) weekOf[j] = Number(t);
  });
  var out = [], seen = {};
  // The model's paste area is A6:W70 (65 rows under the header). Its Allow cell and its preview and log panels sit below it, so
  // reading stops at the Allow row, or at 65 rows, and a name read twice keeps its first row.
  for (var r = h + 1; r < vals.length && r <= h + SURVIVOR_GRID_ROWS; r++) {
    if (/^allow strike change/i.test(String(vals[r][nameCol] || '').trim())) break;
    var name = String(vals[r][nameCol] || '').replace(/\(you\)/ig, '').trim();
    if (!name || seen[norm_(name)]) continue;
    seen[norm_(name)] = true;
    var cells = [];
    Object.keys(weekOf).map(Number).sort(function (a, b) { return weekOf[a] - weekOf[b]; }).forEach(function (j) {
      String(vals[r][j] == null ? '' : vals[r][j]).split(/\r?\n/).forEach(function (part) {
        var t = part.trim();
        if (t) cells.push({ week: weekOf[j], cell: t });
      });
    });
    out.push({ name: name, cells: cells });
  }
  return out;
}

/** Days since the opener (Wednesday), America/Chicago. */
function chicagoDays_(date) {
  var p = Utilities.formatDate(date, 'America/Chicago', 'yyyy-MM-dd').split('-');
  var s = CFG.nflOpener.split('-');
  return Math.round((Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])) - Date.UTC(Number(s[0]), Number(s[1]) - 1, Number(s[2]))) / 86400000);
}

/** The Survivor week of a game: the calendar week, except the Wednesday game before Thanksgiving, which Yahoo counts in the following week. */
function survivorWeek_(date) {
  var w = nflWeekRaw_(date);
  return Utilities.formatDate(date, 'America/Chicago', 'yyyy-MM-dd') === CFG.thanksWed ? w + 1 : w;
}

/**
 * Result of one pick straight up from the finished games: 'W', 'L' or 'P' (a tie is no strike, same as the model), or '' when there is no
 * finished game to decide it. The game is the team's own in that week. With none, the Wednesday that closes the week before
 * counts. The Super Bowl week takes any later finished game. More than one game in the window is never guessed.
 */
function settleSurvivorPick_(team, week, scores) {
  var mine = scores.filter(function (s) { return s.home === team || s.away === team; });
  var inWeek = mine.filter(function (s) { var w = survivorWeek_(s.kick); return week >= CFG.weeks + CFG.rounds ? w >= week : w === week; });
  var hits = inWeek;
  if (!hits.length) hits = mine.filter(function (s) { return chicagoDays_(s.kick) === 7 * (week - 1) && Utilities.formatDate(s.kick, 'America/Chicago', 'yyyy-MM-dd') !== CFG.thanksWed; });
  if (hits.length !== 1) return '';
  var g = hits[0], mp = g.home === team ? g.hp : g.ap, op = g.home === team ? g.ap : g.hp;
  return mp > op ? 'W' : mp < op ? 'L' : 'P';
}

/**
 * data.json "survivor": {entrants: {callSign: {picks: [[week, team|null, W|L|P|M|null]], strikes, out}}, decidedWeek, champion[], runnerUp[]}
 * or null when the tab is missing. strikes (L and M) are capped at 3 and picks stop at the week of the third one. out is that week,
 * null while alive. An entrant whose strikes differ from the model's Field is not published (only the rest are) and a Spanish warning
 * names them. A pick with no finished game is stored with a null result and a warning, never guessed.
 * decidedWeek is the first week with at most one entrant left. The champion is the last one standing, or everybody who went out
 * together in that week (golf rule on the prize, in the page). runnerUp is the group that went out last before them.
 */
function readSurvivor_(model, pickemNames, scores, field, warn, alive0) {
  var grid;
  try { grid = readSurvivorGrid_(model); } catch (e) { warn.push(CFG.survivorTab + ': no pude leer la tabla (' + e + ').'); return null; }
  if (!grid) return null;
  var byNorm = {}, alias = {};
  pickemNames.forEach(function (n) { byNorm[norm_(n)] = n; });
  Object.keys(SURVIVOR_TO_PICKEM).forEach(function (k) { alias[norm_(k)] = SURVIVOR_TO_PICKEM[k]; });
  // Pass 1: every pick of every entrant with its result, in week order.
  var raw = {}, order = [], latest = 0;
  // The model's rule: a '-' in a week before the latest week of the grid is NO PICK (a strike). In the latest week it is not played yet.
  grid.forEach(function (row) { row.cells.forEach(function (c) { if (c.cell !== '-' && c.week > latest) latest = c.week; }); });
  grid.forEach(function (row) {
    var sign = byNorm[norm_(alias[norm_(row.name)] || row.name)];
    if (!sign) { warn.push('Survivor_Grid: "' + row.name + '" no es un call sign de Pick\'em. Agrégalo a SURVIVOR_TO_PICKEM.'); return; }
    if (raw[sign]) return;                                            // two grid rows for one call sign: the first one stands
    raw[sign] = row.cells.filter(function (c) { return c.cell !== '-' || c.week < latest; }).map(function (c) {
      var team, res;
      if (/^n\/?a$/i.test(c.cell) || c.cell === '-') { team = null; res = 'M'; }
      else {
        team = teamAbbr_(c.cell);
        if (!team) { warn.push('Survivor_Grid: no reconozco el equipo "' + c.cell + '" de ' + sign + ' en la semana ' + c.week + '.'); team = c.cell; res = ''; }
        else res = settleSurvivorPick_(team, c.week, scores);
      }
      return [c.week, team, res || null];
    });
    order.push(sign);
  });
  // The strikes (L and M, a tie P is not one, like the model) of the picks up to a week, capped at 3. Picks stop at the third strike and out is that week.
  function tally(picks, upto) {
    var kept = [], strikes = 0, out = null;
    picks.forEach(function (p) {
      if (p[0] > upto || (out != null && p[0] > out)) return;
      kept.push(p);
      if (p[2] === 'L' || p[2] === 'M') { strikes++; if (strikes >= 3 && out == null) out = p[0]; }
    });
    return { picks: kept, strikes: Math.min(strikes, 3), out: out };
  }
  // Pass 2: who is left. decidedWeek is the first week with at most one entrant left, and only once every pick up to it has a result
  // (a Monday night game still to play could turn a sole champion into co-champions). Nothing after that week counts: Field is frozen then.
  var first = {};
  order.forEach(function (n) { first[n] = tally(raw[n], Infinity); });
  var outs = order.map(function (n) { return first[n].out; }).filter(function (w) { return w != null; }).sort(function (a, b) { return a - b; });
  var decided = null, champion = [], runnerUp = [];
  for (var i = 0; i < outs.length && decided == null; i++) {
    var w = outs[i];
    var alive = order.filter(function (n) { return first[n].out == null || first[n].out > w; });
    if (alive.length > 1) continue;
    var unsettled = order.some(function (n) { return raw[n].some(function (p) { return p[0] <= w && p[2] === null; }); });
    if (unsettled) break;
    decided = w;
    champion = alive.length ? alive : order.filter(function (n) { return first[n].out === w; });
    var rest = order.filter(function (n) { return champion.indexOf(n) < 0 && first[n].out != null && first[n].out <= w; });
    var best = rest.reduce(function (m, n) { return Math.max(m, first[n].out); }, 0);
    runnerUp = champion.length === 1 ? rest.filter(function (n) { return first[n].out === best; }) : [];
  }
  var cap = decided == null ? Infinity : decided, entrants = {};
  order.forEach(function (sign) {
    var t = tally(raw[sign], cap);
    var open = t.picks.filter(function (p) { return p[2] === null && p[0] < latest; }).map(function (p) { return p[0]; });
    if (open.length) warn.push('Survivor_Grid: sin resultado para ' + sign + ' en ' + (open.length > 1 ? 'las semanas ' : 'la semana ') + open.join(', ') + '. No se adivina.');
    var aliveOk = !alive0 || alive0[sign] == null || alive0[sign] === (t.out == null);
    if (field && field[sign] != null && Math.min(field[sign], 3) === t.strikes && aliveOk) entrants[sign] = t;
    else if (field && field[sign] != null && Math.min(field[sign], 3) === t.strikes) warn.push('Survivor_Grid: Field tiene a ' + sign + (alive0[sign] ? ' vivo' : ' fuera') + ' y la tabla lo da ' + (t.out == null ? 'vivo' : 'fuera en la semana ' + t.out) + '. No publico su historial.');
    else warn.push('Survivor_Grid: los strikes de ' + sign + ' (' + t.strikes + ') no coinciden con Field (' + (field && field[sign] != null ? field[sign] + (alive0 && alive0[sign] != null ? (alive0[sign] ? ', vivo' : ', fuera') : '') : 'sin dato') + '). No publico su historial.');
  });
  return { entrants: entrants, decidedWeek: decided, champion: champion, runnerUp: runnerUp };
}

/** Finds a tab by name, ignoring case and stray spaces around the name. */
function findTab_(ss, name) {
  var want = String(name).trim().toLowerCase();
  var hit = ss.getSheets().filter(function (t) { return t.getName().trim().toLowerCase() === want; });
  return hit.length ? hit[0] : null;
}

/** Run from the editor if the tab still is not found. Logs which workbook SHEET_ID opens and its tabs. */
function checkSetup() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  Logger.log('SHEET_ID: ' + JSON.stringify(id));
  var ss = SpreadsheetApp.openById(String(id).trim());
  Logger.log('Workbook: ' + ss.getName() + '  ' + ss.getUrl());
  Logger.log('Tabs: ' + ss.getSheets().map(function (t) { return JSON.stringify(t.getName()); }).join(', '));
  var mid = PropertiesService.getScriptProperties().getProperty('MODEL_SHEET_ID');
  var model = mid ? SpreadsheetApp.openById(String(mid).trim()) : ss;
  Logger.log('Model workbook: ' + model.getName());
  Logger.log('Playoffs_Board found: ' + !!findTab_(ss, CFG.playoffsTab) + '   Playoffs_Picks found: ' + !!findTab_(ss, CFG.playoffsPicksTab));
  Logger.log('PickEm_Board found: ' + !!findTab_(ss, CFG.boardTab) + '   Picks_Board found: ' + !!findTab_(ss, CFG.picksTab) +
    '   Picks_Log found: ' + !!findTab_(ss, CFG.logTab) + '   Tribune found: ' + !!findTab_(ss, CFG.tribuneTab) +
    '   Field found: ' + !!findTab_(model, CFG.fieldTab));
}

// NFL teams by abbreviation, plus city and nickname lookups for free-text "Fan of" values.
var NFL_TEAMS = {
  ARI: ['Arizona', 'Cardinals'], ATL: ['Atlanta', 'Falcons'], BAL: ['Baltimore', 'Ravens'], BUF: ['Buffalo', 'Bills'],
  CAR: ['Carolina', 'Panthers'], CHI: ['Chicago', 'Bears'], CIN: ['Cincinnati', 'Bengals'], CLE: ['Cleveland', 'Browns'],
  DAL: ['Dallas', 'Cowboys'], DEN: ['Denver', 'Broncos'], DET: ['Detroit', 'Lions'], GB: ['Green Bay', 'Packers'],
  HOU: ['Houston', 'Texans'], IND: ['Indianapolis', 'Colts'], JAX: ['Jacksonville', 'Jaguars'], KC: ['Kansas City', 'Chiefs'],
  LV: ['Las Vegas', 'Raiders'], LAC: ['', 'Chargers'], LAR: ['', 'Rams'], MIA: ['Miami', 'Dolphins'],
  MIN: ['Minnesota', 'Vikings'], NE: ['New England', 'Patriots'], NO: ['New Orleans', 'Saints'], NYG: ['', 'Giants'],
  NYJ: ['', 'Jets'], PHI: ['Philadelphia', 'Eagles'], PIT: ['Pittsburgh', 'Steelers'], SF: ['San Francisco', '49ers'],
  SEA: ['Seattle', 'Seahawks'], TB: ['Tampa Bay', 'Buccaneers'], TEN: ['Tennessee', 'Titans'], WAS: ['Washington', 'Commanders']
};

/** One NFL team per person (first one listed), a college team if any, or random for the non-fan. */
function parseFan_(text) {
  var raw = String(text || '').trim();
  if (!raw) return null;
  if (/league of legends|random|al azar/i.test(raw)) {
    return { random: true, other: /league of legends/i.test(raw) ? 'League of Legends' : '' };
  }
  var out = {};
  raw.split(/\s+(?:and|y)\s+|\s*[,&\/]\s*/i).forEach(function (tok) {
    var t = tok.trim();
    if (!t) return;
    var up = t.toUpperCase(), abbr = null;
    if (NFL_TEAMS[up]) abbr = up;
    else Object.keys(NFL_TEAMS).forEach(function (k) {
      var city = NFL_TEAMS[k][0].toLowerCase(), nick = NFL_TEAMS[k][1].toLowerCase(), low = t.toLowerCase();
      if ((city && low === city) || low === nick || low.indexOf(nick) >= 0) abbr = abbr || k;
    });
    if (abbr) { if (!out.nfl) out.nfl = abbr; }
    else if (!out.ncaa) out.ncaa = t;
  });
  return out;
}

/**
 * The participants list: the tab called Participantes (or its old name Sheet1) with "Call Sign PickEm" and "Fan of"
 * columns. Apodo is optional. No other tab is opened, so a commissioner-only tab is never read.
 */
function fanSheet_(ss) {
  var sheets = [findTab_(ss, CFG.participantsTab), findTab_(ss, 'Sheet1')].filter(Boolean);
  for (var i = 0; i < sheets.length; i++) {
    var values = sheets[i].getDataRange().getDisplayValues();
    for (var h = 0; h < Math.min(values.length, 10); h++) {
      var row = values[h].map(function (c) { return String(c).trim().toLowerCase(); });
      var nC = row.indexOf('call sign pickem'), fC = row.indexOf('fan of');
      if (nC < 0 || fC < 0) continue;
      return { sh: sheets[i], values: values, h: h, nC: nC, fC: fC, apC: row.indexOf('apodo'), width: row.length };
    }
  }
  return null;
}

/** Fan info keyed by Pick'em name, read from the participants list. */
function readFans_(ss, pickemNames) {
  var out = {};
  var byNorm = {};
  pickemNames.forEach(function (n) { byNorm[norm_(n)] = n; });
  var f = fanSheet_(ss);
  if (!f) { Logger.log('No tab with "Call Sign PickEm" and "Fan of" columns, skipping fans.'); return out; }
  for (var r = f.h + 1; r < f.values.length; r++) {
    var pick = byNorm[norm_(f.values[r][f.nC])];
    var fan = parseFan_(f.values[r][f.fC]);
    if (pick && fan) out[pick] = fan;
  }
  return out;
}

/**
 * Nicknames keyed by Pick'em name, from the optional Apodo column (comma separated). The page bolds them in the copy.
 * An alias that equals someone's call sign, or that two players claim, is dropped and logged. Emails are never read.
 */
function readApodos_(ss, pickemNames) {
  var out = {};
  var f = fanSheet_(ss);
  if (!f || f.apC < 0) return out;
  var byNorm = {};
  pickemNames.forEach(function (n) { byNorm[norm_(n)] = n; });
  var claimed = {};
  for (var r = f.h + 1; r < f.values.length; r++) {
    var pick = byNorm[norm_(f.values[r][f.nC])];
    if (!pick) continue;
    String(f.values[r][f.apC] || '').split(',').forEach(function (a) {
      a = a.trim();
      var k = norm_(a);
      if (!k) return;
      if (byNorm[k]) { Logger.log('Apodo "' + a + '" is a call sign, skipping it.'); return; }
      if (claimed[k] && claimed[k] !== pick) { Logger.log('Apodo "' + a + '" belongs to two players, skipping it for ' + pick + '.'); return; }
      claimed[k] = pick;
      out[pick] = out[pick] || [];
      if (out[pick].indexOf(a) < 0) out[pick].push(a);
    });
  }
  return out;
}

/**
 * Checked rows in Tribune for a week, in sheet order, with their sheet row number. Used by the publisher and by the warnings check.
 * Each row is {row, sec, secRaw, para, titulo, texto, group}, sec lowercased and without accents.
 * group is the sheet row of the nearest Firma at or above the row in the same week, 0 when there is none (the default group).
 * Unchecked rows are skipped, but an unchecked Firma still defines the group of the rows under it.
 */
function tribuneRows_(sh, week) {   // week: a number, or an EXTRA key such as 'survivor' (Semana written as that word)
  var out = [];
  if (!sh) return out;
  var values = sh.getDataRange().getDisplayValues();
  if (!values.length) return out;
  var head = values[0].map(plain_);
  var at = function (name, fallback) { var i = head.indexOf(name); return i >= 0 ? i : fallback; };
  var cW = at('semana', 0), cS = at('seccion', 1), cP = at('para', 2), cT = at('titulo', 3), cX = at('texto', 4), cK = at('publicar', 5);
  var group = 0;
  for (var r = 1; r < values.length; r++) {
    var v = values[r];
    var ok = /^(true|x|s[ií]|yes)$/i.test(String(v[cK] || '').trim());
    if (typeof week === 'string' ? plain_(v[cW]) !== EXTRA_KEYS[week].sem : semanaNum_(v[cW]) !== week) continue;
    var sec = plain_(v[cS]);
    if (sec === 'firma') group = r + 1;
    if (!ok) continue;
    out.push({ row: r + 1, sec: sec, secRaw: String(v[cS] || '').trim(), para: String(v[cP] || '').trim(),
      titulo: String(v[cT] || '').trim(), texto: String(v[cX] || '').trim(), group: group });
  }
  return out;
}

/**
 * Checked rows in Tribune for this week, grouped by Sección, in sheet order.
 * Para is one or several Pick'em call signs separated by commas, or blank / Todos for everyone (published as '').
 * An unknown name is logged and published as typed. A missing tab gives an empty Tribune and the page uses its fallbacks.
 * Line breaks inside a cell are kept, the ends are trimmed. Edición: at most one per week, Para is the theme key.
 * Firma: the byline of the chosen Columna, at most one per week, Para is a call sign or empty for a character.
 */
function readTribune_(ss, week, pickemNames) {
  var out = { portada: null, columna: [], clasificados: [], datos: [], edicion: null, firma: null };
  var rows = tribuneRows_(findTab_(ss, CFG.tribuneTab), week);
  var byNorm = {};
  pickemNames.forEach(function (n) { byNorm[norm_(n)] = n; });

  rows.forEach(function (x) {
    var sec = x.sec, titulo = x.titulo, texto = x.texto, row = x.row;
    if (sec === 'edicion') {
      if (!titulo) { Logger.log('Tribune row ' + row + ' is a checked Edición without a Título, skipping it.'); return; }
      if (out.edicion) { Logger.log('Tribune row ' + row + ': only one Edición per week, skipping this one.'); return; }
      out.edicion = { titulo: titulo, texto: texto, tema: plain_(x.para) };
      return;
    }
    if (sec === 'edicto') {       // Para is the rule it changes, never a call sign. The numbers come from the ledger.
      if (typeof week === 'string') { Logger.log('Tribune row ' + row + ': the EXTRA takes no edicts, skipping it.'); return; }
      if (!titulo || !texto) { Logger.log('Tribune row ' + row + ' is a checked Edicto without Título or Texto, skipping it.'); return; }
      (out.edictos = out.edictos || []).push({ regla: reglaOf_(x.para), titulo: titulo, texto: texto });
      return;
    }
    var para = resolvePara_(x.para, byNorm, row);
    if (sec === 'firma') {
      if (!titulo && !para) { Logger.log('Tribune row ' + row + ' is a checked Firma without Para or Título, skipping it.'); return; }
      if (out.firma) { Logger.log('Tribune row ' + row + ': only one Firma per week, skipping this one.'); return; }
      out.firma = { para: para, titulo: titulo, texto: texto };
      return;
    }
    if (sec === 'portada') {
      if (!titulo) { Logger.log('Tribune row ' + row + ' is a checked Portada without a Título, skipping it.'); return; }
      if (out.portada) { Logger.log('Tribune row ' + row + ': only one Portada per week, skipping this one.'); return; }
      out.portada = { titulo: titulo, texto: texto, para: para };
    } else if (sec === 'columna') {
      if (!texto) { Logger.log('Tribune row ' + row + ' is a checked Columna without Texto, skipping it.'); return; }
      out.columna.push({ titulo: titulo, para: para, texto: texto });
    } else if (sec === 'clasificado' || sec === 'dato') {
      if (!titulo || !texto) { Logger.log('Tribune row ' + row + ' is checked but has no Título or no Texto, skipping it.'); return; }
      (sec === 'dato' ? out.datos : out.clasificados).push({ titulo: titulo, para: para, texto: texto });
    } else {
      Logger.log('Tribune row ' + row + ' is checked but its Sección "' + x.secRaw + '" is not one of ' + SECTIONS.join(', ') + ', skipping it.');
    }
  });
  return out;
}

/** Pick'em call signs from a Para cell. Todos and blank mean everyone and come back as ''. */
function resolvePara_(cell, byNorm, row) {
  var who = String(cell || '').split(',').map(function (t) { return t.trim(); }).filter(function (t) { return t && !/^todos$/i.test(t); });
  return who.map(function (t) {
    var hit = byNorm[norm_(t)];
    if (!hit) Logger.log('Tribune row ' + row + ': "' + t + "\" is not a Pick'em name, publishing it as typed.");
    return hit || t;
  }).join(', ');
}

// BEGIN NAMES
// Shared with index.html. Both files carry this exact block and a test fails if they differ.
// Call signs plus apodos, case-insensitive, curly and straight apostrophes equal, whole words only, longest match first.
function nameKey(s) { return String(s).replace(/[‘’`´]/g, "'").trim().toLowerCase(); }
function nameIndex(names, apodos) {
  var owner = {}, terms = [];
  function add(t, who) { var k = nameKey(t); if (!k || owner[k]) return; owner[k] = who; terms.push(k); }
  names.forEach(function (n) { add(n, n); });
  Object.keys(apodos || {}).forEach(function (n) { (apodos[n] || []).forEach(function (a) { add(a, n); }); });
  terms.sort(function (a, b) { return b.length - a.length || (a < b ? -1 : 1); });
  var re = terms.length ? new RegExp("(^|[^\\p{L}\\p{N}_])(" + terms.map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|") + ")(?![\\p{L}\\p{N}_])", "giu") : null;
  return { owner: owner, re: re };
}
function mentions(idx, text) {
  var out = [], s = String(text).replace(/[‘’`´]/g, "'");
  if (!idx.re) return out;
  idx.re.lastIndex = 0;
  var m;
  while ((m = idx.re.exec(s))) {
    var st = m.index + m[1].length, en = st + m[2].length;
    out.push({ start: st, end: en, name: idx.owner[m[2].toLowerCase()] });
    idx.re.lastIndex = en;
  }
  return out;
}
// END NAMES

// ---------------------------------------------------------------------------
// Picks: Yahoo's Group Picks table -> Picks_Log -> data.json "picks"
// ---------------------------------------------------------------------------

var LOG_HEADER = ['Semana', 'Pick Set', 'Juego', 'Favorito', 'Spread', 'Underdog', 'Pick', 'Confianza', 'Resultado'];
var NOTE_ROWS = 11;             // rows 1 to 11 of Picks_Board: instructions, status, paste banner. The paste starts at A12.
var PASTE_COLS = 19;            // 16 games reach column R, the cells right of S are not read
var PICKS_NOTE = [
  'PICKS_BOARD: aquí va la tabla de Group Picks de Yahoo, una semana a la vez.',
  '1. Yahoo > Pick\'em > Group Picks (football.fantasysports.yahoo.com/pickem/27197/grouppicks?week=N).',
  '2. Copia la tabla completa: desde la celda "Favored" (arriba a la izquierda) hasta el último Points.',
  '3. PickEm_Board debe tener ya los puntos de esa semana. No escribas la semana, sale de los Points.',
  '4. Borra el área de pegado: clic en A12, Ctrl+Mayús+Fin, Supr. Luego pega en A12.',
  'No escribas nada arriba de la fila 12. Los avisos también salen en Tribune, columna I.'
];
var PICKS_LABEL = 'Estado del último publish';
var PICKS_BANNER = '▼ PEGA AQUÍ, en la celda A12. Antes borra de la fila 12 hacia abajo ▼';
var PICKS_OLD_TITLE = 'Cómo pegar la tabla de Group Picks';      // the first layout kept its note in column T
var PICKS_SPEC = { note: PICKS_NOTE, banner: PICKS_BANNER, cols: PASTE_COLS, oldTitle: PICKS_OLD_TITLE };
// PickEm_Board has the same layout: instructions, Estado, banner, paste at A12. Yahoo's table is 22 columns wide.
var BOARD_NOTE = [
  'PICKEM_BOARD: aquí va la tabla semanal de Yahoo, la de puntos por semana. Se pega completa cada semana.',
  '1. Yahoo > Pick\'em (football.fantasysports.yahoo.com/pickem/27197), la tabla con una columna por semana.',
  '2. Copia la tabla completa: desde la fila de encabezados (Pick Set Name, Wk 1, Wk 2 ... Total, Dropped) hasta el último jugador.',
  '3. Siempre con todas las semanas, no solo la nueva. La semana en curso es la última que tiene puntos.',
  '4. Borra el área de pegado: clic en A12, Ctrl+Mayús+Fin, Supr. Luego pega en A12.',
  'No escribas nada arriba de la fila 12. Si algo falla, el estado de abajo lo dice.'
];
var BOARD_BANNER = '▼ PEGA AQUÍ, en la celda A12. Antes borra de la fila 12 hacia abajo ▼';
var BOARD_SPEC = { note: BOARD_NOTE, banner: BOARD_BANNER, cols: 24, oldTitle: null };
var PLAYOFFS_NOTE = [
  'PLAYOFFS_BOARD: aquí va la tabla de los playoffs de Yahoo (semanas 19 a 22). Todos empiezan en cero. Solo paga el primer lugar.',
  '1. Yahoo > Pick\'em (football.fantasysports.yahoo.com/pickem/27197), la tabla de los playoffs, no la de la temporada regular.',
  '2. Copia la tabla completa: desde la fila de encabezados (Pick Set Name, Wk 19, Wk 20 ... Total) hasta el último jugador.',
  '3. Siempre con todas las rondas, no solo la nueva. La ronda en curso es la última que tiene puntos.',
  '4. Borra el área de pegado: clic en A12, Ctrl+Mayús+Fin, Supr. Luego pega en A12. Pega con formato para que venga el verde de Yahoo.',
  'No escribas nada arriba de la fila 12. Si algo falla, el estado de abajo lo dice.'
];
var PLAYOFFS_PICKS_NOTE = [
  'PLAYOFFS_PICKS: aquí va la tabla de Group Picks de una ronda de playoffs, una ronda a la vez.',
  '1. En Yahoo, como Comish, abre football.fantasysports.yahoo.com/pickem/27197/grouppicks?week=N (N es 19, 20, 21 o 22).',
  '2. Selecciona la tabla desde la celda "Favored" hasta el último Points y cópiala. Que incluya Favored, Spread y Underdog.',
  '3. Playoffs_Board debe tener ya los puntos de esa ronda. No escribas la semana, sale de los Points.',
  '4. Borra el área de pegado: clic en A12, Ctrl+Mayús+Fin, Supr. Luego pega en A12.',
  'No escribas nada arriba de la fila 12. Los avisos también salen en Tribune, columna I.'
];
var PLAYOFFS_SPEC = { note: PLAYOFFS_NOTE, banner: BOARD_BANNER, cols: 24, oldTitle: null };
var PLAYOFFS_PICKS_SPEC = { note: PLAYOFFS_PICKS_NOTE, banner: PICKS_BANNER, cols: PASTE_COLS, oldTitle: null };
/** [tab name, spec] of the four paste areas, in the order they are shown the status. */
function boardTabs_() {
  return [[CFG.picksTab, PICKS_SPEC], [CFG.boardTab, BOARD_SPEC], [CFG.playoffsPicksTab, PLAYOFFS_PICKS_SPEC], [CFG.playoffsTab, PLAYOFFS_SPEC]];
}
var SOLUTION_CAP = 2000;         // more solutions than this and no game is inferred from them, only the Scores ones stand
var SOLVER_NODES = 3000000;     // a week that needs more search than this is stored without results

/** Creates Picks_Board (empty, the paste goes at A1) and Picks_Log (header only) when missing. Safe to repeat. */
function setupPicks_(ss) {
  if (!findTab_(ss, CFG.picksTab)) ss.insertSheet(CFG.picksTab);
  var log = findTab_(ss, CFG.logTab) || ss.insertSheet(CFG.logTab);
  if (String(log.getRange(1, 1, 1, 1).getValue() || '').trim() !== LOG_HEADER[0]) {
    log.getRange(1, 1, 1, LOG_HEADER.length).setValues([LOG_HEADER]).setFontWeight('bold');
    log.setFrozenRows(1);
  }
  return log;
}

/**
 * Keeps rows 1 to 11 of Picks_Board or PickEm_Board (spec): instructions, the Estado label and the paste banner. Does nothing
 * while they are in place. If those rows hold anything else (a table pasted at A1 by habit, or the first layout's table)
 * the rows are pushed down first, so a paste is never overwritten. Only writes, never clears.
 */
function ensureNote_(sh, spec) {
  var note = spec.note;
  if (String(sh.getRange(1, 1, 1, 1).getValue() || '') === note[0] && String(sh.getRange(NOTE_ROWS, 1, 1, 1).getValue() || '') === spec.banner) return;
  if (spec.oldTitle && String(sh.getRange(1, 20, 1, 1).getValue() || '') === spec.oldTitle) {
    var blank = []; for (var i = 0; i < 9; i++) blank.push(['']);
    sh.getRange(1, 20, 9, 1).setValues(blank);                    // the first layout's note and status in column T
  }
  var ours = function (c) {
    c = String(c || '').trim();
    return c === '' || note.indexOf(c) >= 0 || c === PICKS_LABEL || c === spec.banner || /^(OK|ERROR|AVISO)[: ]/.test(c) || /^• /.test(c);
  };
  var top = sh.getRange(1, 1, NOTE_ROWS, spec.cols).getValues();
  if (!top.every(function (r) { return r.every(ours); })) sh.insertRowsBefore(1, NOTE_ROWS);
  sh.getRange(1, 1, note.length, 1).setValues(note.map(function (t) { return [t]; }));
  sh.getRange(1, 1, 1, 1).setFontWeight('bold');
  sh.getRange(note.length + 1, 1, 1, 1).setValue(PICKS_LABEL).setFontWeight('bold');
  sh.getRange(NOTE_ROWS, 1, 1, 1).setValue(spec.banner).setFontWeight('bold');
  sh.getRange(NOTE_ROWS, 1, 1, 12).setBackground('#fff2cc');
  sh.setColumnWidth(1, 200);
}

/**
 * Tab order: Participantes first, the tabs this script owns last (Picks_Board, PickEm_Board, Tribune, Picks_Log), anything
 * else in between in its own order. Only the tabs named here are moved, so a commissioner-only tab is never activated or touched.
 * Moves nothing when the order is already right.
 */
function orderTabs_(ss) {
  var names = function () { return ss.getSheets().map(function (t) { return t.getName().trim().toLowerCase(); }); };
  var mine = [CFG.picksTab, CFG.boardTab, CFG.playoffsPicksTab, CFG.playoffsTab, CFG.tribuneTab, CFG.logTab].filter(function (n) { return findTab_(ss, n); });
  var part = findTab_(ss, CFG.participantsTab);
  var want = mine.map(function (n) { return n.toLowerCase(); }), now = names();
  var tailOk = now.slice(now.length - want.length).join('|') === want.join('|');
  if ((!part || now[0] === CFG.participantsTab.toLowerCase()) && tailOk) return;
  var move = function (sh, pos) { ss.setActiveSheet(sh); ss.moveActiveSheet(pos); };
  if (part) move(part, 1);
  mine.forEach(function (n) { move(findTab_(ss, n), ss.getSheets().length); });
}

function team_(s) { return String(s || '').replace(/[^A-Za-z]/g, '').toUpperCase(); }

/** One cell, "TB (6)" or "TB" and "(6)" on two lines. '' is a missed pick (null), anything unreadable is false. */
function parsePick_(cell) {
  var s = String(cell || '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  var m = /^([A-Za-z][A-Za-z.]*)\s*\(\s*(\d+)\s*\)$/.exec(s);
  return m ? [team_(m[1]), Number(m[2])] : false;
}

/**
 * Yahoo's Group Picks table as rows of strings. Returns {games: [{fav, spread, dog}], sets: [{name, picks, points}]}
 * where picks has one [TEAM, confidence] or null per game, or null when the table cannot be read.
 */
function parsePicksGrid_(values) {
  var f = -1;
  for (var i = 0; i < values.length; i++) if (/^favored$/i.test(values[i][0] || '')) { f = i; break; }
  if (f < 0 || f + 2 >= values.length) return null;
  var sp = values[f + 1], dg = values[f + 2];
  if (!/^spread$/i.test(sp[0] || '') || !/^underdog$/i.test(dg[0] || '')) return null;
  var games = [];
  for (var j = 1; j < values[f].length && values[f][j] !== ''; j++) {
    games.push({ fav: team_(values[f][j]), spread: toNum_(sp[j]), dog: team_(dg[j]) });
  }
  if (!games.length) return null;
  var G = games.length, start = f + 3;
  if (values[start] && /^team name/i.test(values[start][0] || '')) start++;
  var sets = [];
  for (var r = start; r < values.length; r++) {
    var v = values[r], name = String(v[0] || '').trim();
    if (!name) continue;
    var picks = [];
    for (var g = 0; g < G; g++) {
      var p = parsePick_(v[g + 1]);
      if (p === false) return null;
      picks.push(p);
    }
    sets.push({ name: name, picks: picks, points: toNum_(v[G + 1]) });
  }
  return sets.length ? { games: games, sets: sets } : null;
}

/** The weeks of PickEm_Board whose scores equal the Points of every pick set that is on the board. */
function weeksMatching_(sets, board, base) {
  var by = {};
  board.rows.forEach(function (p) { by[norm_(p.name)] = p; });
  var known = sets.filter(function (s) { return by[norm_(s.name)]; });
  var out = [];
  if (!known.length || !known.some(function (s) { return s.points > 0; })) return out;
  for (var w = 1; w <= board.week; w++) {
    if (known.every(function (s) { return by[norm_(s.name)].weeks[w - 1] === s.points; })) out.push(w + (base || 0));
  }
  return out;
}

/**
 * Infers each game's result from the paste: a pick set's Points must equal the confidence of its correct picks.
 * Depth-first over the games (F = favorite covers, U = underdog covers, P = push), cutting any branch where a set is
 * already over its Points or can no longer reach them. fixed (optional) has one 'F', 'U', 'P' or null per game: a game
 * with a result is not searched, only checked against the Points. Returns {status, res: ['F'|'U'|'P']}, status being
 * 'one', 'none' (no combination fits), 'many', 'bad' (a pick is neither team of its game) or 'overflow' (the search
 * went past SOLVER_NODES, which says nothing about the picks). With 'many', res has the games every answer agrees on and null for the open ones.
 */
function solvePicks_(games, sets, fixed) {
  fixed = fixed || [];
  var G = games.length, S = sets.length, side = [], conf = [], suf = [];
  for (var s = 0; s < S; s++) {
    side.push([]); conf.push([]); suf.push(new Array(G + 1));
    for (var g = 0; g < G; g++) {
      var p = sets[s].picks[g], sd = 0;
      if (p) {
        if (p[0] === games[g].fav) sd = 1; else if (p[0] === games[g].dog) sd = 2; else return { status: 'bad', res: [] };
      }
      side[s].push(sd); conf[s].push(p ? p[1] : 0);
    }
    suf[s][G] = 0;
    for (var k = G - 1; k >= 0; k--) suf[s][k] = suf[s][k + 1] + conf[s][k];
  }
  var tot = [], cur = [], found = [], nodes = 0, over = false;
  for (s = 0; s < S; s++) { tot.push(0); if (suf[s][0] < sets[s].points) return { status: 'none', res: [] }; }
  function dfs(gi) {
    if (found.length > SOLUTION_CAP || over) return;
    if (++nodes > SOLVER_NODES) { over = true; return; }
    if (gi === G) {
      for (var a = 0; a < S; a++) if (tot[a] !== sets[a].points) return;
      found.push(cur.slice());
      return;
    }
    for (var o = 1; o <= 3; o++) {            // 1 favorite, 2 underdog, 3 push
      if (fixed[gi] && fixed[gi] !== (o === 1 ? 'F' : o === 2 ? 'U' : 'P')) continue;
      if (o === 3 && games[gi].spread % 1 !== 0) continue;     // a push needs a whole number spread
      var ok = true, a2;
      for (a2 = 0; a2 < S; a2++) {
        if (o < 3 && side[a2][gi] === o) tot[a2] += conf[a2][gi];
        var t = tot[a2];
        if (t > sets[a2].points || t + suf[a2][gi + 1] < sets[a2].points) ok = false;
      }
      if (ok) { cur[gi] = o === 1 ? 'F' : o === 2 ? 'U' : 'P'; dfs(gi + 1); }
      for (a2 = 0; a2 < S; a2++) if (o < 3 && side[a2][gi] === o) tot[a2] -= conf[a2][gi];
      if (found.length > SOLUTION_CAP || over) return;
    }
  }
  dfs(0);
  if (over) return { status: 'overflow', res: [] };
  if (found.length === 1) return { status: 'one', res: found[0] };
  if (!found.length) return { status: 'none', res: [] };
  // several answers: res keeps a game only when every answer agrees on it (the Scores games always do), null otherwise
  var capped = found.length > SOLUTION_CAP;
  return { status: 'many', res: games.map(function (g, i) {
    if (fixed[i]) return fixed[i];
    return !capped && found.every(function (f) { return f[i] === found[0][i]; }) ? found[0][i] : null;
  }) };
}

/** The log rows of one week: one per pick set and game. */
function logRows_(week, games, sets, res) {
  var rows = [];
  sets.forEach(function (s) {
    games.forEach(function (g, i) {
      var p = s.picks[i];
      rows.push([week, s.name, i + 1, g.fav, g.spread, g.dog, p ? p[0] : '', p ? p[1] : '', res && res[i] ? res[i] : '']);
    });
  });
  return rows;
}

/**
 * Keeps one week in Picks_Log. Only that week's rows are replaced, every other row stays where it is. Nothing is
 * cleared or deleted: a shorter log is padded with blanks. Writes only when the week's rows changed. Returns true if written.
 */
function writeLogWeek_(ss, week, rows) {
  var sh = setupPicks_(ss);
  var vals = sh.getDataRange().getValues();
  var oldWeek = [], others = [];
  for (var i = 1; i < vals.length; i++) {
    var v = vals[i];
    if (String(v[0]).trim() === '') continue;
    (toNum_(v[0]) === week ? oldWeek : others).push(v.slice(0, LOG_HEADER.length));
  }
  var sig = function (list) { return JSON.stringify(list.map(function (r) { return r.map(String); })); };
  if (sig(oldWeek) === sig(rows)) return false;
  var all = others.concat(rows).map(function (r, i) { return { r: r, i: i }; });
  all.sort(function (a, b) { return toNum_(a.r[0]) - toNum_(b.r[0]) || a.i - b.i; });
  var out = all.map(function (x) { return x.r; });
  var total = Math.max(out.length, vals.length - 1);
  while (out.length < total) out.push(['', '', '', '', '', '', '', '', '']);
  if (sh.getMaxRows() < total + 1) sh.insertRowsAfter(sh.getMaxRows(), total + 1 - sh.getMaxRows());
  sh.getRange(2, 1, total, LOG_HEADER.length).setValues(out);
  return true;
}

/**
 * Reads Picks_Board and, when it holds a week Picks_Log does not have yet (or has differently), stores it.
 * The week is the one PickEm_Board week whose scores equal the pasted Points. No match or several: nothing is stored.
 * Problems go to warn as Spanish sentences for the Warnings table. Never throws.
 */
function syncPicks_(ss, board, warn, tabName, base, boardName, scores) {
  try {
    var sh = findTab_(ss, tabName);
    if (!sh) return;
    ensureNote_(sh, tabName === CFG.playoffsPicksTab ? PLAYOFFS_PICKS_SPEC : PICKS_SPEC);
    var grid = gridOf_(sh, PASTE_COLS);
    var parsed = parsePicksGrid_(grid);
    if (!parsed && !grid.slice(NOTE_ROWS).some(function (r) { return r.some(function (c) { return c !== ''; }); })) return;   // nothing pasted yet
    if (!parsed) { warn.push(tabName + ': no pude leer la tabla. Pega la tabla completa de Group Picks de Yahoo en A12, encabezados incluidos.'); return; }
    var weeks = weeksMatching_(parsed.sets, board, base);
    if (weeks.length !== 1) {
      warn.push(tabName + (weeks.length ? ': los puntos coinciden con varias semanas de ' + boardName + ' (' + weeks.join(', ') + '). No guardé nada.'
        : ': los puntos no coinciden con ninguna semana de ' + boardName + '. Pega primero la tabla de Yahoo ahí y vuelvo a intentar.'));
      return;
    }
    storePicksWeek_(ss, board, weeks[0], parsed, warn, scores, readPasteColors_(sh, grid, parsed.games));
  } catch (e) {
    warn.push(tabName + ': falló al guardar (' + e + '). Los demás datos se publicaron igual.');
    Logger.log('Picks skipped: ' + e);
  }
}

/**
 * Yahoo's result marks of a Group Picks paste: the side that covered has a green font in the Favored or the Underdog row.
 * One entry per game: 'F' (favorite green), 'U' (underdog green), 'N' (neither green: a push or not played yet, the colors
 * cannot say which) or 'X' (both green, unreadable). null when nothing is green anywhere, which is a paste without
 * formatting (or tab separated text in column A), and then the colors are not used at all.
 */
function readPasteColors_(sh, grid, games) {
  var f = -1;
  for (var i = 0; i < grid.length; i++) if (/^favored$/i.test(grid[i][0] || '')) { f = i; break; }
  if (f < 0) return null;
  var colors;
  try { colors = sh.getDataRange().getFontColors(); } catch (e) { return null; }
  var fr = colors[f], ur = colors[f + 2];
  if (!fr || !ur) return null;
  var any = false;
  var out = games.map(function (g, j) {
    var a = fontKind_(fr[j + 1]) === 'green', b = fontKind_(ur[j + 1]) === 'green';
    if (a || b) any = true;
    return a && b ? 'X' : a ? 'F' : b ? 'U' : 'N';
  });
  return any ? out : null;
}

/**
 * The result of each game from what is known before the Points: Yahoo's colors first, then Scores. A green side is F or U.
 * Neither green is a push only when Scores has the game finished as one, otherwise it stays open for the solver. Colors and
 * Scores that disagree, or a game with both sides green, are not settled: the game goes to blocked with the reason, and
 * the result stays blank. Returns {res, text, blocked: {gameIndex: reason}}.
 */
function combineResults_(games, scoresRes, colors) {
  var res = [], text = [], blocked = {};
  var side = function (g, v) { return v === 'F' ? g.fav : v === 'U' ? g.dog : 'empate'; };
  games.forEach(function (g, i) {
    var c = colors ? colors[i] : null, s = scoresRes.res[i] || null;
    res.push(null); text.push(scoresRes.text[i] || '');
    if (c === 'X') { blocked[i] = 'los dos equipos salen en verde en Yahoo'; return; }
    if (c === 'F' || c === 'U') {
      if (s && s !== c) { blocked[i] = 'Yahoo marca en verde a ' + side(g, c) + ' y Scores da ' + side(g, s) + ' (' + scoresRes.text[i] + ')'; return; }
      res[i] = c; text[i] = 'verde en Yahoo: ' + side(g, c);
      return;
    }
    if (c === 'N') {
      if (s === 'P') res[i] = 'P';
      else if (s) blocked[i] = 'ningún equipo sale en verde en Yahoo y Scores da ' + side(g, s) + ' (' + scoresRes.text[i] + ')';
      return;
    }
    res[i] = s;
  });
  return { res: res, text: text, blocked: blocked };
}

/**
 * Stores one parsed week: unknown call signs are skipped with a warning. Order of trust: Yahoo's colors, then Scores
 * (real scores and Yahoo's frozen spread), then the solver, which checks everything against every pick set's Points, fills
 * the games the first two lack and stores every game that has exactly one possible answer. A game where the colors and
 * Scores disagree, or where the solver says a game no team was green for was won, stays blank with a warning naming it.
 * The other open games stay blank too and the warning names them and asks for F, U or P in Picks_Log column I. Colors or
 * Scores against the Points store no results. A result already in Picks_Log (typed by hand, say) is never replaced by a
 * blank one, and counts as known for the solver.
 */
function storePicksWeek_(ss, board, week, parsed, warn, scores, colors) {
  var by = {};
  board.rows.forEach(function (p) { by[norm_(p.name)] = p.name; });
  var unknown = [], sets = [];
  parsed.sets.forEach(function (s) {
    if (by[norm_(s.name)]) sets.push({ name: by[norm_(s.name)], picks: s.picks, points: s.points });
    else unknown.push(s.name);
  });
  if (unknown.length) warn.push(CFG.picksTab + ': "' + unknown.join('", "') + '" no está en ' + CFG.boardTab + '. No guardé sus picks.');
  var games = parsed.games;
  var settled = combineResults_(games, settleFromScores_(games, week, scores || []), colors || null);
  var blocked = settled.blocked, typed = games.map(function () { return null; });
  var anyFixed = settled.res.some(function (r) { return r; });
  var guard = function (res) {      // a game nobody had in green cannot come out won from the Points: it may simply not be played
    if (!colors) return;
    games.forEach(function (g, i) {
      if (colors[i] === 'N' && !settled.res[i] && !blocked[i] && (res[i] === 'F' || res[i] === 'U'))
        blocked[i] = 'ningún equipo sale en verde en Yahoo pero según los puntos cubrió ' + (res[i] === 'F' ? g.fav : g.dog);
    });
  };
  var build = function (res) {
    var r = logRows_(week, games, sets, res);
    r.forEach(function (row) { var gi = toNum_(row[2]) - 1; if (blocked[gi] && !typed[gi]) row[8] = ''; });
    return r;
  };
  var sol = solvePicks_(games, sets, settled.res), contradiction = '';
  if (sol.status === 'none' && anyFixed) contradiction = scoresContradiction_(games, sets, settled);
  guard(sol.res);
  var kept = keepLogResults_(readLogWeek_(ss, week), build(sol.res));
  if (kept.kept) {
    // results already in the log (typed by hand) are known games: the solver fills what they leave open
    kept.rows.forEach(function (r) { var v = String(r[8]).trim(); if (v) typed[toNum_(r[2]) - 1] = v; });
    var again = solvePicks_(games, sets, typed);
    if (again.status === 'one' || again.status === 'many') {
      sol = again;
      var overridden = settled.res.some(function (r, i) { return r && typed[i] && typed[i] !== r; });
      if (overridden) contradiction = '';       // the commissioner typed against the colors or Scores on purpose
      guard(again.res);
      kept = { rows: keepLogResults_(readLogWeek_(ss, week), build(again.res)).rows, kept: kept.kept };
    } else if (again.status === 'none') {
      sol = again; contradiction = CFG.logTab + ' tiene resultados que no cuadran con los puntos de Yahoo';
    }
  }
  var open = [];
  games.forEach(function (g, i) { if (!kept.rows.some(function (r) { return toNum_(r[2]) === i + 1 && String(r[8]).trim() !== ''; })) open.push(i); });
  var label = function (i) { return (i + 1) + ' (' + games[i].fav + ' contra ' + games[i].dog + ')'; };
  Object.keys(blocked).map(Number).sort(function (a, b) { return a - b; }).forEach(function (i) {
    if (!typed[i]) warn.push(CFG.picksTab + ' semana ' + week + ': juego ' + label(i) + ': ' + blocked[i] + '. No guardé ese resultado. Escribe F, U o P en ' + CFG.logTab + ', columna I.');
  });
  var rest = open.filter(function (i) { return !(blocked[i] && !typed[i]); });     // a blocked game already has its own warning
  if (rest.length || contradiction || sol.status === 'bad') {
    var source = colors ? 'los colores de Yahoo o ' + CFG.scoresTab + ' no cuadran' : CFG.scoresTab + ' no cuadra';
    var why = contradiction && sol.status !== 'none' ? source + ' con los puntos de Yahoo (' + contradiction + ')'
      : contradiction ? (/^Picks_Log/.test(contradiction) ? contradiction : source + ' con los puntos de Yahoo (' + contradiction + ')')
      : sol.status === 'many' ? 'varias combinaciones de resultados dan los mismos puntos de Yahoo' + (anyFixed ? ', aun con ' + (colors ? 'los colores y ' : 'los marcadores de ') + CFG.scoresTab : '')
      : sol.status === 'bad' ? 'hay un equipo que no es el favorito ni el underdog de su juego'
      : sol.status === 'overflow' ? 'la búsqueda de resultados fue demasiado larga y no terminó'
      : sol.status === 'one' ? 'faltan resultados que Yahoo y Scores no confirman'
      : 'ninguna combinación de resultados da los puntos de Yahoo';
    var names = rest.length === games.length ? 'todos los juegos'
      : (rest.length > 1 ? 'juegos ' : 'juego ') + rest.map(label).join(', ');
    warn.push(CFG.picksTab + ' semana ' + week + ': ' + why + '. ' + (rest.length ? 'Sin resultado: ' + names + '. Escribe F, U o P en ' + CFG.logTab + ', columna I.' : 'Revisa la columna I de ' + CFG.logTab + '.'));
  }
  var written = writeLogWeek_(ss, week, kept.rows);
  if (written) Logger.log('Picks_Log: week ' + week + ' stored, results ' + sol.status + (kept.kept ? ', ' + kept.kept + ' kept from the log' : '') + ', open games ' + open.length + '.');
}

/** The rows Picks_Log holds for one week, in sheet order. Empty when there is no log or no such week. */
function readLogWeek_(ss, week) {
  var sh = findTab_(ss, CFG.logTab), out = [];
  if (!sh) return out;
  var vals = sh.getDataRange().getValues();
  for (var i = 1; i < vals.length; i++) {
    if (String(vals[i][0]).trim() !== '' && toNum_(vals[i][0]) === week) out.push(vals[i].slice(0, LOG_HEADER.length));
  }
  return out;
}

/**
 * A blank Resultado never replaces one the log already has for the same week, pick set, game, favorite, spread,
 * underdog, pick and confidence (a changed pick is a new row and starts blank). Returns {rows, kept}, kept being how many
 * results it carried over.
 */
function keepLogResults_(oldRows, rows) {
  var key = function (r) { return JSON.stringify(r.slice(0, 8).map(String)); };
  var had = {};
  oldRows.forEach(function (r) {
    var v = String(r[8] || '').trim().toUpperCase();
    if (v === 'F' || v === 'U' || v === 'P') had[key(r)] = v;
  });
  var kept = 0;
  var out = rows.map(function (r) {
    var old = had[key(r)];
    if (String(r[8]).trim() === '' && old) { kept++; var c = r.slice(); c[8] = old; return c; }
    return r;
  });
  return { rows: out, kept: kept };
}

// ---- real scores (model workbook, Scores tab, read only) -------------------------------------------------------------

/** Abbreviations other than Yahoo's own that a score source may use. */
var TEAM_ALIAS = { WSH: 'WAS', JAC: 'JAX', LA: 'LAR', ARZ: 'ARI', GNB: 'GB', KAN: 'KC', NWE: 'NE', NOR: 'NO', SFO: 'SF', TAM: 'TB', LVR: 'LV' };

/** The abbreviation of a team written as an abbreviation or as a full name ("Los Angeles Chargers"). '' when unknown. */
function teamAbbr_(name) {
  var k = String(name || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!k) return '';
  if (NFL_TEAMS[k]) return k;
  if (TEAM_ALIAS[k]) return TEAM_ALIAS[k];
  var hit = '';
  Object.keys(NFL_TEAMS).forEach(function (a) {
    var nick = NFL_TEAMS[a][1].toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (nick && k.length >= nick.length && k.slice(k.length - nick.length) === nick) hit = a;
  });
  return hit;
}

/**
 * Finished games of the Scores tab found by header: [{home, away, hp, ap, kick: Date}] with the teams as abbreviations.
 * Only Completed? = YES rows with both point totals and a readable kickoff. A missing tab is no scores, never an error.
 */
function readScores_(model) {
  var sh = findTab_(model, CFG.scoresTab);
  if (!sh) return [];
  var vals = sh.getDataRange().getValues();
  var h = -1;
  for (var i = 0; i < vals.length; i++) {
    var hd = vals[i].map(function (c) { return String(c).trim(); });
    if (hd.indexOf('Home pts') >= 0 && hd.indexOf('Away pts') >= 0 && hd.indexOf('Home') >= 0 && hd.indexOf('Away') >= 0) { h = i; break; }
  }
  if (h < 0) throw new Error('falta el encabezado Home, Away, Home pts, Away pts');
  var head = vals[h].map(function (c) { return String(c).trim(); });
  var c = { home: head.indexOf('Home'), away: head.indexOf('Away'), hp: head.indexOf('Home pts'), ap: head.indexOf('Away pts'), done: head.indexOf('Completed?'), kick: head.indexOf('Kickoff (UTC)') };
  if (c.done < 0 || c.kick < 0) throw new Error('faltan las columnas Completed? y Kickoff (UTC)');
  var out = [];
  for (var r = h + 1; r < vals.length; r++) {
    var v = vals[r];
    if (String(v[c.done]).trim().toUpperCase() !== 'YES') continue;
    if (v[c.hp] === '' || v[c.ap] === '' || v[c.hp] == null || v[c.ap] == null) continue;
    var kick = scoreKickoff_(v[c.kick]), home = teamAbbr_(v[c.home]), away = teamAbbr_(v[c.away]);
    if (!kick || !home || !away) continue;
    out.push({ home: home, away: away, hp: toNum_(v[c.hp]), ap: toNum_(v[c.ap]), kick: kick });
  }
  return out;
}

/** A kickoff cell as a Date: a Date, or text that is UTC unless it carries its own zone. null when unreadable. */
function scoreKickoff_(v) {
  if (v && typeof v.getTime === 'function') return isNaN(v.getTime()) ? null : v;
  var t = String(v == null ? '' : v).trim();
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2} /.test(t)) t = t.replace(' ', 'T');
  if (/^\d{4}-\d{2}-\d{2}T[\d:.]+$/.test(t)) t += 'Z';
  var d = new Date(t);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * The result of each game of the paste from the finished games of its NFL week, by Yahoo's own (frozen) spread:
 * margin = favorite points - underdog points, F when it is above the spread, U when below, P when equal. A game with no
 * finished score in that week stays null. A regular week takes the games whose kickoff falls in it by the calendar. A
 * playoff week (19 and up) takes any finished game from week 19 on between the same two teams, because the Super Bowl
 * is not played the calendar week after the Conference finals. Returns {res: [F|U|P|null], text: [score text or '']}.
 */
function settleFromScores_(games, week, scores) {
  var res = [], text = [];
  games.forEach(function (g) {
    var fav = teamAbbr_(g.fav), dog = teamAbbr_(g.dog), hits = [];
    scores.forEach(function (s) {
      if (!((s.home === fav && s.away === dog) || (s.home === dog && s.away === fav))) return;
      var w = nflWeekRaw_(s.kick);
      if (week > CFG.weeks ? w > CFG.weeks : w === week) hits.push(s);
    });
    if (hits.length > 1 && week > CFG.weeks) hits = hits.filter(function (s) { return nflWeekRaw_(s.kick) === week; });
    if (hits.length !== 1 || !fav || !dog) { res.push(null); text.push(''); return; }
    var s = hits[0], fp = s.home === fav ? s.hp : s.ap, dp = s.home === fav ? s.ap : s.hp, margin = fp - dp;
    res.push(margin > g.spread ? 'F' : margin < g.spread ? 'U' : 'P');
    text.push(g.fav + ' ' + fp + ', ' + g.dog + ' ' + dp + ', spread ' + g.spread);
  });
  return { res: res, text: text };
}

/**
 * Why the Scores results and the Yahoo Points cannot both be right: the settled games that, freed one at a time, make the
 * Points solvable (all the settled games when it takes more than one), with their final scores. Spanish, for the warning.
 */
function scoresContradiction_(games, sets, settled) {
  var named = [];
  settled.res.forEach(function (r, i) {
    if (!r) return;
    var rest = settled.res.slice(); rest[i] = null;
    var st = solvePicks_(games, sets, rest).status;
    if (st === 'one' || st === 'many') named.push(i);
  });
  if (!named.length) settled.res.forEach(function (r, i) { if (r) named.push(i); });
  return named.map(function (i) { return games[i].fav + ' contra ' + games[i].dog + ' (' + settled.text[i] + ')'; }).join(', ');
}

/** data.json "picks" from Picks_Log: {week: {g: [[fav, spread, dog, res|null]], p: {callSign: [[team, conf] | null]}}}. */
function readPicksLog_(ss) {
  var out = {};
  var sh = findTab_(ss, CFG.logTab);
  if (!sh) return out;
  var vals = sh.getDataRange().getValues();
  for (var i = 1; i < vals.length; i++) {
    var v = vals[i], wk = toNum_(v[0]), gi = toNum_(v[2]) - 1, name = String(v[1] || '').trim();
    if (!wk || !name || gi < 0) continue;
    var w = out[wk] || (out[wk] = { g: [], p: {} });
    var res = String(v[8] || '').trim().toUpperCase();
    var had = w.g[gi] && w.g[gi][3];
    w.g[gi] = [team_(v[3]), toNum_(v[4]), team_(v[5]), res === 'F' || res === 'U' || res === 'P' ? res : (had || null)];
    (w.p[name] = w.p[name] || [])[gi] = String(v[6] || '').trim() ? [team_(v[6]), toNum_(v[7])] : null;
  }
  Object.keys(out).forEach(function (k) {
    var w = out[k], n = w.g.length;
    for (var g = 0; g < n; g++) if (!w.g[g]) w.g[g] = ['', 0, '', null];
    Object.keys(w.p).forEach(function (name) { for (var g2 = 0; g2 < n; g2++) if (w.p[name][g2] === undefined) w.p[name][g2] = null; });
  });
  return out;
}

// ---------------------------------------------------------------------------
// Edictos del Comish: the season ledger (data.json "edictos") and the official rules Google Doc
// ---------------------------------------------------------------------------

/** The rule of an Edicto's Para cell in its canonical spelling, '' for a new rule or a name that is not in REGLAS. */
function reglaOf_(cell) {
  var p = plain_(cell), hit = '';
  REGLAS.forEach(function (r) { if (plain_(r) === p) hit = r; });
  return hit;
}

/** Roman numerals for the edict numbers. The page carries the same helper and a test says they agree. */
function roman_(n) {
  var out = '', t = [[100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  t.forEach(function (x) { while (n >= x[0]) { out += x[1]; n -= x[0]; } });
  return out;
}

/** Every checked Edicto row with a week number, of any week, by week and then row. */
function edictoRows_(sh) {
  var out = [];
  if (!sh) return out;
  var values = sh.getDataRange().getDisplayValues();
  if (!values.length) return out;
  var head = values[0].map(plain_);
  var at = function (name, fallback) { var i = head.indexOf(name); return i >= 0 ? i : fallback; };
  var cW = at('semana', 0), cS = at('seccion', 1), cP = at('para', 2), cT = at('titulo', 3), cX = at('texto', 4), cK = at('publicar', 5);
  for (var r = 1; r < values.length; r++) {
    var v = values[r], week = semanaNum_(v[cW]);
    if (!week || plain_(v[cS]) !== 'edicto' || !/^(true|x|s[ií]|yes)$/i.test(String(v[cK] || '').trim())) continue;
    out.push({ row: r + 1, week: week, para: String(v[cP] || '').trim(), titulo: String(v[cT] || '').trim(), texto: String(v[cX] || '').trim() });
  }
  return out.sort(function (a, b) { return a.week - b.week || a.row - b.row; });
}

/**
 * The season ledger. Entries of other weeks are locked: copied from the previous data.json as they are. Without one they are
 * rebuilt from the sheet's earlier weeks. current are this week's checked rows [{regla, titulo, texto}], numbered after the
 * highest locked number. If the ledger already has a later week (the board went back a week) nothing is recomputed.
 * Returns {ledger: [{n, week, regla, titulo, texto}], current: [{n, regla, titulo, texto}]}.
 */
function edictoLedger_(sh, prev, week, current) {
  var copy = function (e) { return { n: e.n, week: e.week, regla: e.regla, titulo: e.titulo, texto: e.texto }; };
  var bare = function (e) { return { n: e.n, regla: e.regla, titulo: e.titulo, texto: e.texto }; };
  var had = prev && prev.edictos ? prev.edictos.map(copy) : [];
  if (had.some(function (e) { return e.week > week; })) {
    return { ledger: had, current: had.filter(function (e) { return e.week === week; }).map(bare) };
  }
  var locked = prev ? had.filter(function (e) { return e.week !== week; })
    : edictoRows_(sh).filter(function (x) { return x.week < week && x.titulo && x.texto; })
      .map(function (x, i) { return { n: i + 1, week: x.week, regla: reglaOf_(x.para), titulo: x.titulo, texto: x.texto }; });
  var top = locked.reduce(function (m, e) { return Math.max(m, e.n); }, 0);
  var now = (current || []).map(function (e, i) { return { n: top + 1 + i, week: week, regla: e.regla, titulo: e.titulo, texto: e.texto }; });
  return { ledger: locked.concat(now), current: now.map(bare) };
}

/** The Edicto warnings of this publish, for the Warnings table. add(text, rows) as in reviewTribune_. */
function reviewEdictos_(sh, data, rows, add) {
  var mine = rows.filter(function (x) { return x.sec === 'edicto'; });
  mine.forEach(function (x) {
    if (!x.titulo || !x.texto) add('Edicto sin Título o sin Texto en la fila ' + x.row + '. No se publica.', [x]);
    else if (x.para && !reglaOf_(x.para)) add('El Para "' + x.para + '" del Edicto (fila ' + x.row + ') no es una regla. Sale como Regla nueva. Reglas: ' + REGLAS.join(', ') + '.', [x]);
  });
  var whole = mine.filter(function (x) { return x.titulo && x.texto; });
  if (whole.length > EDICTOS_WEEK) add('Hay ' + whole.length + ' edictos marcados esta semana. Se publican todos, pero lo normal son ' + EDICTOS_WEEK + ' como máximo.', whole);
  if ((data.tribune || {}).edictos && !data.reglas) add('Falta RULES_DOC_ID en las propiedades del script: el edicto sale sin la liga al reglamento y el reglamento no se actualiza.', mine);
  // A checked row of an earlier week that never made the ledger: a week has more ticked edicts than the ledger holds for it.
  var byWeek = {};
  edictoRows_(sh).forEach(function (x) { if (x.week < data.week && x.titulo && x.texto) (byWeek[x.week] = byWeek[x.week] || []).push(x); });
  Object.keys(byWeek).forEach(function (w) {
    var kept = (data.edictos || []).filter(function (e) { return e.week === Number(w); });
    var extra = byWeek[w].length - kept.length;
    if (extra <= 0) return;
    var odd = byWeek[w].filter(function (x) { return !kept.some(function (e) { return e.titulo === x.titulo; }); }).slice(-extra);
    odd.forEach(function (x) { add('El Edicto de la fila ' + x.row + ' es de la semana ' + w + ' y no está numerado. Si va, ponlo en la semana actual.', [x]); });
  });
}

var REGLAS_RANGE = 'edictos-comish';          // the named range that holds the section in the rules doc
var REGLAS_TITLE = 'Edictos del Comish';
var REGLAS_HEADING = '📜 ' + REGLAS_TITLE;
var REGLAS_INTRO = 'Decretados por el Comisionado con la temporada en marcha. Si un edicto y una regla se pelean, gana el edicto.';
var REGLAS_ROUNDS = ['Wild Card', 'Divisional', 'Final de conferencia', 'Super Bowl'];

/** The section as paragraphs [{kind, text}]. Characters the Docs API would drop are removed so the indexes stay right. */
function reglasParas_(edictos) {
  var clean = function (s) { return String(s).replace(/[\r\n\t\u000b]+/g, ' ').replace(/[\u0000-\u0008\u000c-\u001f\ue000-\uf8ff]/g, ''); };
  if (!edictos.length) return [];
  var out = [{ kind: 'heading', text: REGLAS_HEADING }, { kind: 'intro', text: REGLAS_INTRO }];
  edictos.forEach(function (e) {
    var when = e.week > CFG.weeks ? REGLAS_ROUNDS[e.week - CFG.weeks - 1] : 'semana ' + e.week;
    out.push({ kind: 'title', text: clean('Edicto ' + roman_(e.n) + '. ' + e.titulo) });
    out.push({ kind: 'label', text: clean((e.regla ? 'Reforma a ' + e.regla : 'Regla nueva') + ', ' + when) });
    out.push({ kind: 'text', text: clean(e.texto) });
  });
  return out;
}

function reglasRgb_(hex) {
  return { color: { rgbColor: { red: parseInt(hex.slice(1, 3), 16) / 255, green: parseInt(hex.slice(3, 5), 16) / 255, blue: parseInt(hex.slice(5, 7), 16) / 255 } } };
}
function reglasPt_(n) { return { magnitude: n, unit: 'PT' }; }
function reglasBorder_(width, padding) { return { color: reglasRgb_('#151617'), width: reglasPt_(width), padding: reglasPt_(padding), dashStyle: 'SOLID' }; }

/** name: named style, align, above, below, line, keep, borders [top, bottom] in points; font, weight, size, color, bold, italic, caps. */
var REGLAS_STYLES = {
  heading: { name: 'HEADING_2', align: 'CENTER', above: 18, below: 10, line: 100, keep: true, borders: [3, 1], font: 'Libre Franklin', weight: 800, size: 15, color: '#151617', bold: true, caps: true },
  intro: { name: 'NORMAL_TEXT', align: 'CENTER', above: 0, below: 6, line: 100, font: 'Source Serif 4', weight: 400, size: 12, color: '#3A3C3E', italic: true },
  title: { name: 'HEADING_3', align: 'START', above: 12, below: 2, line: 100, keep: true, font: 'Playfair Display', weight: 900, size: 16, color: '#151617', bold: true },
  label: { name: 'NORMAL_TEXT', align: 'START', above: 0, below: 0, line: 100, keep: true, font: 'Libre Franklin', weight: 700, size: 9.5, color: '#A3191F', bold: true },
  text: { name: 'NORMAL_TEXT', align: 'START', above: 0, below: 6, line: 118, font: 'Source Serif 4', weight: 400, size: 12, color: '#151617' }
};

/**
 * The requests that give one paragraph its whole style. Appended text copies the style of the doc's closing line (centered,
 * italic, a top border), so every field is set or reset. A field named in the mask and left out goes back to its default.
 */
function reglasStyle_(kind, start, end) {
  var s = REGLAS_STYLES[kind], range = { startIndex: start, endIndex: end }, b = s.borders || [0, 0];
  var out = [
    { updateParagraphStyle: { range: range, paragraphStyle: { namedStyleType: s.name }, fields: 'namedStyleType' } },
    { updateParagraphStyle: { range: range, paragraphStyle: {
      alignment: s.align, direction: 'LEFT_TO_RIGHT', lineSpacing: s.line, spaceAbove: reglasPt_(s.above), spaceBelow: reglasPt_(s.below),
      borderTop: reglasBorder_(b[0], b[0] ? 5 : 0), borderBottom: reglasBorder_(b[1], b[1] ? 5 : 0), borderBetween: reglasBorder_(0, 0),
      borderLeft: reglasBorder_(0, 0), borderRight: reglasBorder_(0, 0), indentFirstLine: reglasPt_(0), indentStart: reglasPt_(0), indentEnd: reglasPt_(0),
      keepWithNext: !!s.keep, keepLinesTogether: false, avoidWidowAndOrphan: true, pageBreakBefore: false
    }, fields: 'alignment,direction,lineSpacing,spacingMode,spaceAbove,spaceBelow,borderTop,borderBottom,borderBetween,borderLeft,borderRight,indentFirstLine,indentStart,indentEnd,keepWithNext,keepLinesTogether,avoidWidowAndOrphan,pageBreakBefore,shading' } }
  ];
  if (end - start > 1) out.push({ updateTextStyle: { range: { startIndex: start, endIndex: end - 1 }, textStyle: {}, fields: 'link' } });
  out.push({ updateTextStyle: { range: range, textStyle: {
    bold: !!s.bold, italic: !!s.italic, underline: false, strikethrough: false, smallCaps: !!s.caps, baselineOffset: 'NONE',
    fontSize: reglasPt_(s.size), weightedFontFamily: { fontFamily: s.font, weight: s.weight }, foregroundColor: reglasRgb_(s.color)
  }, fields: 'bold,italic,underline,strikethrough,smallCaps,baselineOffset,fontSize,weightedFontFamily,foregroundColor,backgroundColor' } });
  return out;
}

/** Every paragraph of the doc body, table cells included. */
function reglasEach_(content, fn) {
  (content || []).forEach(function (el) {
    if (el.paragraph) fn(el);
    if (el.table) (el.table.tableRows || []).forEach(function (r) { (r.tableCells || []).forEach(function (c) { reglasEach_(c.content, fn); }); });
  });
}
function reglasText_(el) { return (el.paragraph.elements || []).map(function (x) { return x.textRun ? x.textRun.content : ''; }).join(''); }

/** The doc's text before an index, to prove a write left it alone. */
function reglasBefore_(doc, index) {
  var out = '';
  reglasEach_(doc.body.content, function (el) {
    (el.paragraph.elements || []).forEach(function (x) {
      var at = x.startIndex || 0;
      if (x.textRun && at < index) out += x.textRun.content.slice(0, index - at);
    });
  });
  return out;
}

/**
 * {start, end} of the named range, or null. Docs can split a range or keep two with one name. Pieces that touch are one
 * section. Text between two pieces could be the commissioner's rules, so that is refused, never deleted.
 */
function reglasSection_(doc) {
  var named = (doc.namedRanges || {})[REGLAS_RANGE], pieces = [];
  ((named && named.namedRanges) || []).forEach(function (n) {
    (n.ranges || []).forEach(function (r) { pieces.push({ start: r.startIndex || 0, end: r.endIndex }); });
  });
  if (!pieces.length) return null;
  pieces.sort(function (a, b) { return a.start - b.start; });
  var end = pieces[0].end;
  pieces.slice(1).forEach(function (p) {
    if (p.start > end) throw new Error('el rango de la sección está partido en pedazos. Borra a mano la sección completa y vuelve a publicar');
    end = Math.max(end, p.end);
  });
  return { start: pieces[0].start, end: end };
}
function reglasHeadings_(doc) {
  var out = [];
  reglasEach_(doc.body.content, function (el) {
    if (plain_(reglasText_(el).replace('📜', '')) === plain_(REGLAS_TITLE)) out.push(el.startIndex || 0);
  });
  return out;
}

/**
 * The batchUpdate requests that bring the doc's section to the ledger. Pure. The section is one block held by the named
 * range: appended after the last paragraph the first time, later deleted and written again, removed when the ledger is empty.
 * Throws rather than guess (a heading without its range, a range that no longer starts at the heading) and if a request
 * would touch anything before the section.
 */
function reglasPlan_(doc, edictos) {
  var body = doc.body.content, bodyEnd = body[body.length - 1].endIndex;
  var sec = reglasSection_(doc), heads = reglasHeadings_(doc), paras = reglasParas_(edictos);
  if (!sec && heads.length) throw new Error('el documento ya tiene el encabezado "' + REGLAS_TITLE + '" sin su rango. Borra a mano la sección completa y vuelve a publicar');
  if (sec && heads.indexOf(sec.start) < 0) throw new Error('el rango de la sección ya no empieza en su encabezado. Revisa el historial del documento');
  if (!sec && !paras.length) return [];
  var reqs = [], start = sec ? sec.start : bodyEnd, floor = start;
  var whole = paras.map(function (p) { return p.text; }).join('\n');
  if (!sec) {
    floor = bodyEnd - 1;                        // the one request that may sit there: a new line break after the closing line
    reqs.push({ insertText: { location: { index: bodyEnd - 1 }, text: '\n' + whole } });
  } else {
    var atPara = body.some(function (el) { return el.endIndex === sec.end; });
    var next = body.some(function (el) { return el.startIndex === sec.end && el.paragraph; });
    reqs.push({ deleteNamedRange: { name: REGLAS_RANGE } });
    if (paras.length) {
      // at a paragraph end the last line break stays and ends the new last paragraph
      var cut = atPara ? sec.end - 1 : sec.end;
      if (cut > start) reqs.push({ deleteContentRange: { range: { startIndex: start, endIndex: cut } } });
      reqs.push({ insertText: { location: { index: start }, text: atPara ? whole : whole + '\n' } });
    } else {
      var keep = atPara && !next;               // the body's last line break (or the one before a table) cannot go
      var to = keep ? sec.end - 1 : sec.end;
      if (to > start) reqs.push({ deleteContentRange: { range: { startIndex: start, endIndex: to } } });
      if (keep) reqs = reqs.concat(reglasStyle_('text', start, start + 1));
    }
  }
  if (paras.length) {
    var all = { startIndex: start, endIndex: start + whole.length + 1 };
    reqs.push({ deleteParagraphBullets: { range: all } });
    var at = start;
    paras.forEach(function (p) {
      reqs = reqs.concat(reglasStyle_(p.kind, at, at + p.text.length + 1));
      at += p.text.length + 1;
    });
    reqs.push({ createNamedRange: { name: REGLAS_RANGE, range: all } });
  }
  reqs.forEach(function (r) {
    var x = r[Object.keys(r)[0]];
    var from = x.location ? x.location.index : x.range ? x.range.startIndex : null;
    if (from !== null && from < (r.insertText ? floor : start)) throw new Error('el plan tocaría el reglamento antes de la sección');
  });
  return reqs;
}

/** Writes the section and reads it back. Returns a warning when the text before or after it changed, else ''. */
function reglasWrite_(id, doc, edictos) {
  var sec = reglasSection_(doc), bodyEnd = doc.body.content[doc.body.content.length - 1].endIndex;
  var start = sec ? sec.start : bodyEnd, before = reglasBefore_(doc, start);
  var tail = reglasBefore_(doc, Infinity).slice(reglasBefore_(doc, sec ? sec.end : bodyEnd).length);
  var reqs = reglasPlan_(doc, edictos);
  if (!reqs.length) return '';
  Docs.Documents.batchUpdate({ requests: reqs, writeControl: { requiredRevisionId: doc.revisionId } }, id);
  try {
    var read = Docs.Documents.get(id);
    if (reglasBefore_(read, start) !== before || (tail && reglasBefore_(read, Infinity).slice(-tail.length) !== tail)) {
      return '¡OJO! El texto del reglamento fuera de los Edictos cambió. Revísalo en el historial de versiones del documento.';
    }
  } catch (e) {
    return 'El reglamento se escribió pero no pude releerlo (' + e + '). Revisa el documento.';
  }
  return '';
}

function reglasHash_(id, edictos) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, id + '\n' + JSON.stringify(reglasParas_(edictos)), Utilities.Charset.UTF_8);
  return Utilities.base64Encode(bytes);
}

/**
 * Brings the rules doc to the ledger. Opens it only when what it should show changed (REGLAS_HASH, set after a successful
 * write, so the next publish retries a failure). With an empty ledger and no hash nothing was ever written: not opened.
 * Returns a warning or ''. Throws on a failed write, the caller turns that into a warning. A read-back warning is kept in
 * REGLAS_OJO and repeated on every publish until setupReglas clears it.
 */
function syncReglas_(edictos) {
  var props = PropertiesService.getScriptProperties();
  var id = String(props.getProperty('RULES_DOC_ID') || '').trim(), had = props.getProperty('REGLAS_HASH');
  var ojo = props.getProperty('REGLAS_OJO') || '';
  if (!id || (!edictos.length && !had)) return ojo;
  var hash = reglasHash_(id, edictos);
  if (hash === had) return ojo;
  var warn = reglasWrite_(id, Docs.Documents.get(id), edictos);
  props.setProperty('REGLAS_HASH', hash);
  if (!warn) return ojo;
  warn += ' Cuando lo revises, corre setupReglas para quitar este aviso.';
  props.setProperty('REGLAS_OJO', warn);
  return warn;
}

/** Run once from the editor, also to grant the documents permission. Writes nothing to the doc. */
function setupReglas() {
  var props = PropertiesService.getScriptProperties();
  var id = String(props.getProperty('RULES_DOC_ID') || '').trim();
  if (!id) throw new Error('Set RULES_DOC_ID in Script properties first.');
  var doc = Docs.Documents.get(id);
  Logger.log('Rules doc: ' + doc.title);
  Logger.log('Edictos section in the doc: ' + (reglasSection_(doc) ? 'yes' : reglasHeadings_(doc).length ? 'heading without its named range' : 'not yet'));
  var ss = SpreadsheetApp.openById(String(props.getProperty('SHEET_ID')).trim());
  var sh = findTab_(ss, CFG.tribuneTab);
  if (sh) sh.getRange(2, 2, sh.getMaxRows() - 1, 1).setDataValidation(sectionRule_());
  Logger.log('Sección dropdown refreshed: ' + SECTIONS.join(', '));
  props.deleteProperty('REGLAS_OJO');   // never blank: the editor cannot save Script properties while one is empty
}

/** Rehearsal from the editor: two made-up edicts into a copy of the rules whose title starts with PRUEBA. Sets no hash. */
function ensayoReglas() {
  var id = String(PropertiesService.getScriptProperties().getProperty('RULES_DOC_ID') || '').trim();
  if (!id) throw new Error('Set RULES_DOC_ID in Script properties first.');
  var doc = Docs.Documents.get(id);
  if (!/^PRUEBA/.test(String(doc.title || ''))) throw new Error('Refused: "' + doc.title + '" does not start with PRUEBA. Point RULES_DOC_ID at the rehearsal copy.');
  var warn = reglasWrite_(id, doc, [
    { n: 1, week: CFG.weeks - 1, regla: '', titulo: 'Ensayo de edicto', texto: 'Este edicto es de prueba. No cambia ninguna regla.' },
    { n: 2, week: CFG.weeks - 1, regla: 'Survivor', titulo: 'Segundo ensayo', texto: 'Este también es de prueba. Nadie tiene que obedecer.' }
  ]);
  Logger.log(warn || 'Rehearsal written. Look at the end of the doc.');
}

// ---------------------------------------------------------------------------
// Warnings: a table in the Tribune tab, never a block
// ---------------------------------------------------------------------------

/** Every player tied for last on the Yahoo total (golf rule). */
function lastPlace_(rows) {
  var tot = function (p) { return p.total != null ? p.total : p.weeks.reduce(function (a, b) { return a + b; }, 0); };
  var low = Math.min.apply(null, rows.map(tot));
  return rows.filter(function (p) { return tot(p) === low; }).map(function (p) { return p.name; });
}

/**
 * Checks this week's checked Tribune rows and lists the warnings (Spanish) in the Warnings table, tinting the rows involved.
 * Warns when the last place is named in more than one row or Columna paragraph, was also named last week, when there is
 * Columna without a Portada, more than one Edición, or an unknown tema. Returns the list of warning texts.
 */
function reviewTribune_(ss, data, extra) {
  var sh = findTab_(ss, CFG.tribuneTab);
  if (!sh) return [];
  var names = data.pickem.map(function (p) { return p.name; });
  var idx = nameIndex(names, data.apodos);
  var last = lastPlace_(data.pickem);
  var byNormAll = {}; names.forEach(function (n) { byNormAll[norm_(n)] = n; });
  var lastSet = {}; last.forEach(function (n) { lastSet[n] = true; });
  var label = last.join(' y ');
  var namesLast = function (x) {
    var text = [x.titulo, x.texto, x.sec === 'edicion' || x.sec === 'edicto' ? '' : x.para].join('\n');
    return mentions(idx, text).some(function (m) { return lastSet[m.name]; });
  };
  var rows = tribuneRows_(sh, data.week);
  var warn = [];
  var add = function (text, list) { warn.push({ text: text, rows: list.map(function (x) { return x.row; }) }); };
  (extra || []).forEach(function (t) { add(t, []); });        // Picks_Board warnings, no Tribune row to tint
  var rn = function (list) { return list.map(function (x) { return x.row; }).join(', '); };

  var hits = rows.filter(namesLast);
  if (hits.length > 1) add(label + ' sale en ' + hits.length + ' filas (' + rn(hits) + '). Mejor una sola.', hits);
  var colHits = hits.filter(function (x) { return x.sec === 'columna'; });
  if (colHits.length > 1) add(label + ' sale en ' + colHits.length + ' párrafos de la Columna (filas ' + rn(colHits) + ').', colHits);
  if (hits.length && data.week > 1) {
    var before = tribuneRows_(sh, data.week - 1).filter(namesLast);
    if (before.length) add(label + ' ya salió en la Tribune de la semana ' + (data.week - 1) + '. Segunda semana seguida. (filas ' + rn(hits) + ')', hits);
  }
  reviewCommon_(rows, byNormAll, add, rn, '');
  reviewEdictos_(sh, data, rows, add);
  // The EXTRA rows (Semana = Survivor): the same Firma, Edición, Portada and Para checks, labeled. No last-place rules.
  Object.keys(EXTRA_KEYS).forEach(function (key) {
    var xr = tribuneRows_(sh, key);
    if (xr.length) reviewCommon_(xr, byNormAll, add, rn, 'EXTRA ' + key.charAt(0).toUpperCase() + key.slice(1) + ': ');
    xr.filter(function (x) { return x.sec === 'edicto'; }).forEach(function (x) {
      add('El EXTRA no lleva edictos. Ignoré el de la fila ' + x.row + '.', [x]);
    });
    xr.filter(function (x) { return x.sec === 'clasificado' && /^q\.?\s*e\.?\s*p\.?\s*d\.?$/i.test(x.titulo.trim()) && !byNormAll[norm_(x.para)]; }).forEach(function (x) {
      add('EXTRA ' + key.charAt(0).toUpperCase() + key.slice(1) + ': el Q.E.P.D. de la fila ' + x.row + ' necesita en Para un solo call sign exacto. Sale en la lista de Clasificados, sin lápida.', [x]);
    });
  });

  writeWarnings_(sh, warn, data.week);
  return warn.map(function (w) { return w.text; });
}

/**
 * Checks shared by a weekly edition and an EXTRA: Columna without Portada, Clasificado without Para, Edición and Firma
 * problems. pre is the label put in front of every warning ('' for the weekly edition).
 */
function reviewCommon_(rows, byNormAll, add, rn, pre) {
  var columna = rows.filter(function (x) { return x.sec === 'columna'; });
  if (columna.length && !rows.some(function (x) { return x.sec === 'portada'; })) {
    add(pre + 'Hay Columna sin fila de Portada (filas ' + rn(columna) + ').', columna);
  }
  rows.filter(function (x) { return x.sec === 'clasificado' && !x.para; }).forEach(function (x) {
    add(pre + 'Clasificado sin Para en la fila ' + x.row + '.', [x]);       // published anyway, the ad just has no addressee
  });
  var ediciones = rows.filter(function (x) { return x.sec === 'edicion'; });
  if (ediciones.length > 1) add(pre + 'Hay ' + ediciones.length + ' filas de Edición. Solo cuenta la primera (fila ' + ediciones[0].row + ').', ediciones.slice(1));
  ediciones.forEach(function (x) {
    if (THEMES_KNOWN.indexOf(plain_(x.para)) < 0) add(pre + 'Tema desconocido "' + x.para + '" en la fila ' + x.row + '. Temas: ' + THEMES_KNOWN.join(', ') + '.', [x]);
  });

  var firmas = rows.filter(function (x) { return x.sec === 'firma'; });
  var blank = function (x) { return (!x.para || /^todos$/i.test(x.para)) && !x.titulo; };
  var usable = firmas.filter(function (x) { return !blank(x); });
  if (usable.length > 1) add(pre + 'Hay ' + usable.length + ' filas de Firma marcadas. Solo cuenta la primera (fila ' + usable[0].row + ').', usable.slice(1));
  firmas.forEach(function (x) {
    if (blank(x)) add(pre + 'Firma sin Para ni Título en la fila ' + x.row + '. No se publica.', [x]);
    else if (x.para && !/^todos$/i.test(x.para) && !byNormAll[norm_(x.para)]) add(pre + 'El Para "' + x.para + '" de la Firma (fila ' + x.row + ') no es un call sign exacto. Sale tal cual, como personaje, sin sello de posición.', [x]);
    var own = columna.filter(function (c) { return c.group === x.row; });
    if (!own.length) add(pre + 'La Firma de la fila ' + x.row + ' no tiene Columna marcada.', [x]);
  });
  var orphan = columna.filter(function (c) { return c.group && !firmas.some(function (x) { return x.row === c.group; }); });
  if (orphan.length) add(pre + 'La Columna de las filas ' + rn(orphan) + ' cuelga de una Firma sin marcar. Sale con la firma por defecto.', orphan);
  var groups = {};
  columna.forEach(function (c) { groups[c.group] = true; });
  if (Object.keys(groups).length > 1) add(pre + 'La Columna marcada mezcla opciones de Firma distintas (filas ' + rn(columna) + '). Deja una sola.', columna);

}

/**
 * Moves a Warnings table that still starts in G (the first layout) one column right, by inserting the separator column
 * after F. A no-op once G1 is not the Color header. Everything right of F shifts, nothing is rewritten.
 */
function ensureSeparator_(sh) {
  var col = SEP_AFTER + 1;
  var inserted = String(sh.getRange(1, col, 1, 1).getValue() || '').trim() === WARN_HEADER[0];
  if (inserted) sh.insertColumnAfter(SEP_AFTER);
  if (inserted || String(sh.getRange(1, WARN_COL, 1, 1).getValue() || '').trim() === WARN_HEADER[0]) cleanSeparator_(sh);
}

/**
 * Sheets copies the format of the column to the left into an inserted one, so the separator would inherit Publicar's
 * checkboxes and the row tints. Strips them: validations, backgrounds and stray TRUE/FALSE values. Writes only if dirty.
 * Typed text in G is left alone.
 */
function cleanSeparator_(sh) {
  var col = SEP_AFTER + 1, n = sh.getMaxRows();
  var rg = sh.getRange(1, col, n, 1);
  var vals = rg.getValues(), dv = rg.getDataValidations(), bg = rg.getBackgrounds();
  var hasDv = dv.some(function (r) { return r[0] != null; });
  var hasBg = bg.some(function (r) { var c = String(r[0] || '').toLowerCase(); return c && c !== '#ffffff'; });
  var hasBool = vals.some(function (r) { return typeof r[0] === 'boolean'; });
  if (hasDv) rg.clearDataValidations();
  if (hasBg) rg.setBackground(null);
  if (hasBool) rg.setValues(vals.map(function (r) { return [typeof r[0] === 'boolean' ? '' : r[0]]; }));
}

/**
 * Writes the Warnings table (H:J from row 2) and tints the Tribune rows. This week's warnings are recomputed every
 * publish, the ones from the previous WARN_KEEP_WEEKS weeks stay below as a log, older ones roll off.
 * Each current warning gets a color from WARN_COLORS, shown in G and on its rows (A:F). A row that several warnings
 * point at is striped with their colors. Only palette colors are ever cleared. Writes only when something changed.
 */
function writeWarnings_(sh, warn, week) {
  ensureSeparator_(sh);
  var vals = sh.getDataRange().getValues();
  var head = vals[0] || [];
  if (WARN_HEADER.some(function (h, i) { return String(head[WARN_COL - 1 + i] || '') !== h; })) {
    sh.getRange(1, WARN_COL, 1, 3).setValues([WARN_HEADER]).setFontWeight('bold');
  }
  var oldEnd = 1;                                                  // last row with anything in G:I
  var kept = [];
  for (var r = 1; r < vals.length; r++) {
    var text = String(vals[r][WARN_COL] || '').trim(), w = toNum_(vals[r][WARN_COL + 1]);
    if (text || String(vals[r][WARN_COL + 1] || '').trim()) oldEnd = r + 1;
    if (text && w > 0 && w !== week && w > week - 1 - WARN_KEEP_WEEKS) kept.push([w, text]);
  }
  var table = warn.map(function (x) { return [x.text, week]; }).concat(kept.map(function (k) { return [k[1], k[0]]; }));
  var total = Math.max(table.length, oldEnd - 1);
  var out = [];
  for (var i = 0; i < total; i++) out.push(i < table.length ? [table[i][0], table[i][1]] : ['', '']);
  var same = out.every(function (o, i) { return String((vals[i + 1] || [])[WARN_COL] || '') === String(o[0]) && String((vals[i + 1] || [])[WARN_COL + 1] || '') === String(o[1]); });
  if (!same && total) sh.getRange(2, WARN_COL + 1, total, 2).setValues(out);

  // swatches in G for this week's warnings
  var colorOf = function (i) { return WARN_COLORS[i % WARN_COLORS.length]; };
  if (total) {
    var gbg = sh.getRange(2, WARN_COL, total, 1).getBackgrounds();
    for (var g = 0; g < total; g++) {
      var want = g < warn.length ? colorOf(g) : null, cur = String(gbg[g][0] || '').toLowerCase();
      if (want && cur !== want) sh.getRange(g + 2, WARN_COL, 1, 1).setBackground(want);
      else if (!want && WARN_COLORS.indexOf(cur) >= 0) sh.getRange(g + 2, WARN_COL, 1, 1).setBackground(null);
    }
  }

  // the rows the warnings point at
  var byRow = {};
  warn.forEach(function (x, wi) { x.rows.forEach(function (rw) { (byRow[rw] = byRow[rw] || []).push(wi); }); });
  var n = vals.length;
  if (n < 2) return;
  var bg = sh.getRange(2, 1, n - 1, 6).getBackgrounds();
  for (var j = 0; j < bg.length; j++) {
    var row = j + 2, ws = byRow[row] || [];
    for (var k = 0; k < 6; k++) {
      var wantC = ws.length ? colorOf(ws[k % ws.length]) : null, have = String(bg[j][k] || '').toLowerCase();
      if (wantC && have !== wantC) sh.getRange(row, k + 1, 1, 1).setBackground(wantC);
      else if (!wantC && WARN_COLORS.indexOf(have) >= 0) sh.getRange(row, k + 1, 1, 1).setBackground(null);
    }
  }
}

/**
 * The week of a Tribune row. A number (a trailing "Semana 5" works too), or a playoff round by name: Wild Card 19,
 * Divisional 20, Conferencia 21, Super Bowl 22, or "Playoffs 1" to "Playoffs 4" / "Ronda 1" to "Ronda 4".
 */
function semanaNum_(x) {
  var t = plain_(x), n = toNum_(x);
  var round = /(?:playoffs?|ronda|round)\s*(\d)/.exec(t);
  if (round && Number(round[1]) >= 1 && Number(round[1]) <= CFG.rounds) return CFG.weeks + Number(round[1]);
  if (/wild\s*card|comodin/.test(t)) return CFG.weeks + 1;
  if (/divisional|divisionales/.test(t)) return CFG.weeks + 2;
  if (/conferencia|conference|campeonato/.test(t)) return CFG.weeks + 3;
  if (/super\s*bowl/.test(t)) return CFG.weeks + 4;
  return n;
}

/** Lowercase without accents, for matching headers and Sección values. */
function plain_(s) {
  return String(s || '').trim().toLowerCase().replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u');
}

/**
 * The NFL week of a date, as Yahoo counts it. Week 1 opens on CFG.nflOpener (a Wednesday) and runs through the next
 * Wednesday. Every later week opens on a Thursday at 00:00 America/Chicago and runs through Wednesday, so a Tuesday
 * or Wednesday update still belongs to the week just played. Capped at the 18 regular-season weeks, 1 before the season.
 */
function nflWeek_(date) {
  return Math.max(1, Math.min(CFG.weeks, nflWeekRaw_(date)));
}

/** The same calendar without the 18 cap: 19 and up are the weeks after the regular season. The opener day (a Wednesday) and anything before it is week 1. */
function nflWeekRaw_(date) {
  var p = Utilities.formatDate(date, 'America/Chicago', 'yyyy-MM-dd').split('-');
  var s = CFG.nflOpener.split('-');
  var days = Math.round((Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])) - Date.UTC(Number(s[0]), Number(s[1]) - 1, Number(s[2]))) / 86400000);
  return days < 1 ? 1 : Math.floor((days - 1) / 7) + 1;
}

/**
 * Elimination order. Keeps earlier entries, drops anyone whose strikes were corrected below 3, adds new outs.
 * A new out is stamped with the NFL week of the calendar (nflWeek_(now), capped at 18), not with the board week.
 * In the playoffs (week above 18) the edition week is stamped, as before.
 */
function survivorOut_(prev, strikes, week, now) {
  var list = (prev && prev.survivorOut) ? prev.survivorOut.slice() : [];
  var stampWeek = week > CFG.weeks ? week : nflWeek_(now || now_());
  list = list.filter(function (o) { return !(o.name in strikes) || strikes[o.name] >= 3; });
  Object.keys(strikes).forEach(function (n) {
    if (strikes[n] >= 3 && !list.some(function (o) { return o.name === n; })) list.push({ name: n, week: stampWeek });
  });
  return list;
}

function toNum_(s) { var n = Number(String(s).replace(/[^0-9.\-]/g, '')); return isNaN(n) ? 0 : n; }
function norm_(s) { return String(s).replace(/[‘’`´]/g, "'").trim().toLowerCase(); }

// ---------------------------------------------------------------------------
// GitHub commit
// ---------------------------------------------------------------------------

function ghHeaders_(token) {
  return {
    Authorization: 'Bearer ' + token,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };
}

function ghUrl_(repo, path) { return 'https://api.github.com/repos/' + repo + '/contents/' + path; }

var GH_WAITS_MS = [2000, 5000, 10000];   // the pauses before the second, third and fourth try

/** Runs fn(try) until GitHub answers with something other than 429 or a 5xx, or the tries run out. A network exception counts as a failed try. */
function ghRetry_(fn) {
  for (var i = 0; ; i++) {
    var last = i >= GH_WAITS_MS.length, r = null;
    try { r = fn(i); } catch (e) { if (last || e.ghFinal) throw e; }
    if (r) { var code = r.getResponseCode(); if (last || (code !== 429 && code < 500)) return r; }
    Utilities.sleep(GH_WAITS_MS[i]);
  }
}

/**
 * A file in the repo, or null if it does not exist yet. once = a single try, for the reads inside a write retry, so the tries never
 * multiply while the script lock is held. A failure that another try cannot fix is marked ghFinal.
 */
function readFile_(repo, token, path, once) {
  var fetch = function () { return UrlFetchApp.fetch(ghUrl_(repo, path) + '?ref=' + CFG.branch, { headers: ghHeaders_(token), muteHttpExceptions: true }); };
  var get = once ? fetch() : ghRetry_(fetch);
  var code = get.getResponseCode();
  if (code === 404) return null;
  if (code !== 200) {
    var err = new Error('GitHub read failed (' + code + ') for ' + path + ': ' + get.getContentText());
    err.ghFinal = code !== 429 && code < 500;
    throw err;
  }
  var cur = JSON.parse(get.getContentText());
  var text = Utilities.newBlob(Utilities.base64Decode(cur.content.replace(/\n/g, ''))).getDataAsString('UTF-8');
  var data = null;
  try { data = JSON.parse(text); } catch (e) { data = null; }
  return { sha: cur.sha, text: text, data: data };
}

/** Commits one file and returns the sha of the commit the API reports ('' if the reply carries none). */
function writeFile_(repo, token, path, obj, message, cur) {
  var text = JSON.stringify(obj, null, 1), landed = false;
  var body = {
    message: message,
    content: Utilities.base64Encode(text, Utilities.Charset.UTF_8),
    branch: CFG.branch
  };
  if (cur) body.sha = cur.sha;
  // True when the file already holds our text: a try that answered with an error had committed after all
  var isThere = function () { try { var n = readFile_(repo, token, path, true); return !!n && n.text === text; } catch (e) { return false; } };
  var attempt = function (i) {
    if (i) {
      // A 5xx can come after the commit was made. Read the file first: ours means done, any other change means stop.
      var now;
      try { now = readFile_(repo, token, path, true); } catch (e) { e.message = 'GitHub write failed for ' + path + ': ' + e.message; throw e; }
      if (now && now.text === text) { landed = true; return { getResponseCode: function () { return 200; } }; }
      if ((now ? now.sha : '') !== (cur ? cur.sha : '')) { var err = new Error('GitHub write failed for ' + path + ': the file changed during the retry'); err.ghFinal = true; throw err; }
    }
    return UrlFetchApp.fetch(ghUrl_(repo, path), {
      method: 'put', headers: ghHeaders_(token), contentType: 'application/json',
      payload: JSON.stringify(body), muteHttpExceptions: true
    });
  };
  var put;
  try { put = ghRetry_(attempt); } catch (e) { if (!e.ghFinal && isThere()) return ''; throw e; }
  if (landed) return '';
  var code = put.getResponseCode();
  if ((code === 429 || code >= 500) && isThere()) return '';   // the last try committed
  if (code !== 200 && code !== 201) throw new Error('GitHub write failed (' + code + ') for ' + path + ': ' + put.getContentText());
  try { return String(JSON.parse(put.getContentText()).commit.sha || ''); } catch (e) { return ''; }
}

function editionPath_(week) { return CFG.editionsDir + '/semana-' + (week < 10 ? '0' : '') + week + '.json'; }

/**
 * Writes the week's edition, the edition index and data.json, in that order, so the page never points at
 * an edition that is not there. Each file is committed only when something other than "updated" changed.
 * Editions of earlier weeks are never touched.
 */
function commitAll_(repo, token, data, cur, extraFiles) {
  var done = [], sha = '';
  var epath = editionPath_(data.week);
  var ed = readFile_(repo, token, epath);
  if (!ed || !sameNumbers_(ed.text, data)) {
    sha = writeFile_(repo, token, epath, data, 'Semana ' + data.week + ': edición archivada', ed) || sha;
    done.push(epath);
  }
  // The EXTRA files. Rewritten only when what they show changed (their Survivor block, Tribune rows, prizes, names), never for a weekly score.
  (extraFiles || []).forEach(function (x) {
    var cf = readFile_(repo, token, x.path);
    if (cf && sameExtra_(cf.text, x.obj)) return;
    sha = writeFile_(repo, token, x.path, x.obj, 'EXTRA ' + x.key + ': edición archivada', cf) || sha;
    done.push(x.path);
  });
  var ipath = CFG.editionsDir + '/index.json';
  var idx = readFile_(repo, token, ipath);
  var weeks = (idx && idx.data && idx.data.weeks) ? idx.data.weeks.slice() : [];
  var oldExtras = (idx && idx.data && idx.data.extras) || [];
  // With a survivor block the list is what this publish says (an EXTRA that is no longer decided is withdrawn from the index).
  // Without one (the tab is missing) the old list stands, so a renamed tab never drops the EXTRA.
  var extras = data.survivor ? (data.extras || []) : oldExtras;
  var addWeek = weeks.indexOf(data.week) < 0;
  if (addWeek || JSON.stringify(extras) !== JSON.stringify(oldExtras)) {
    if (addWeek) { weeks.push(data.week); weeks.sort(function (a, b) { return a - b; }); }
    var body = { weeks: weeks };
    if (extras.length) body.extras = extras;
    sha = writeFile_(repo, token, ipath, body, addWeek ? 'Semana ' + data.week + ': índice de ediciones' : 'EXTRA: índice de ediciones', idx) || sha;
    done.push(ipath);
  }
  if (!cur || !sameNumbers_(cur.text, data)) {
    sha = writeFile_(repo, token, CFG.path, data, 'Semana ' + data.week + ': tabla actualizada', cur) || sha;
    done.push(CFG.path);
  }
  // sha is the last commit GitHub reported. A committed file with no sha (none in the reply, or a write that landed after a 5xx) still counts as published.
  return {
    text: done.length ? 'Committed ' + done.join(', ') + ' (week ' + data.week + ').' : 'No changes, nothing committed (week ' + data.week + ').',
    sha: done.length ? (sha || 'unknown') : ''
  };
}

/**
 * The EXTRA files to commit: one per entry of data.extras, a full copy of data.json with the EXTRA's own Tribune rows.
 * [{key, path, obj}]. Empty until the Survivor is decided.
 */
function extraFiles_(ss, data) {
  return (data.extras || []).map(function (e) {
    var obj = JSON.parse(JSON.stringify(data));
    obj.tribune = readTribune_(ss, e.key, data.pickem.map(function (p) { return p.name; }));
    delete obj.edictos; delete obj.reglas;     // the EXTRA takes no edicts
    return { key: e.key, path: CFG.editionsDir + '/' + EXTRA_KEYS[e.key].file + '.json', obj: obj };
  });
}

/** An EXTRA is the same when its Survivor block, Tribune, EXTRA list, prizes and name lists are the same. Weekly scores do not count. */
function sameExtra_(oldText, obj) {
  try {
    var a = JSON.parse(oldText), keys = ['survivor', 'tribune', 'extras', 'prizes', 'apodos', 'fans'];
    return keys.every(function (k) { return JSON.stringify(a[k]) === JSON.stringify(obj[k]); });
  } catch (e) { return false; }
}

/** Ignores the timestamp so a rerun with the same numbers does not create a commit. */
function sameNumbers_(oldText, data) {
  try {
    var a = JSON.parse(oldText); delete a.updated;
    var b = JSON.parse(JSON.stringify(data)); delete b.updated;
    return JSON.stringify(a) === JSON.stringify(b);
  } catch (e) { return false; }
}
