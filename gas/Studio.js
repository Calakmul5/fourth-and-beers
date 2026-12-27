// Fourth & Beers 2026 - Tribune Studio, the phone web app of the Tribune
// v1.1.0 c1.1.0
//
// What it does
//   A web app served by this project (execute as the commissioner, access only the commissioner). It checks that a week is
//   ready, takes Claude's Tribune block pasted from the chat, lets the commissioner fine-tune it, previews it on the real page
//   and publishes it. It never calls a model and it never reads Yahoo. Doc: docs/specs/2026-12-20_tribune_studio/SPEC.md.
//
// The server calls (google.script.run from StudioPage.html)
//   webStudioStatus()                          the target week and the nine checks. READ ONLY: no cell, property or GitHub write.
//   webStudioDraft(week)                       the stored draft of that week, or null.
//   webStudioSaveDraft(week, draft)            stores the draft in the user properties, chunked.
//   webStudioPublish(week, option, portada)    checks again, writes the picked rows to the Tribune tab, runs the publisher.
//
// The pure functions (the checks, the block parser, the lint, the brief) take plain data and return plain data. The page runs
// the parser, the lint and the name resolver from the very same source: studioClientSource_() hands it to StudioPage.html.
//
// Script properties it reads: the ones Publish.js reads, plus STUDIO_CHAT_URL (the claude.ai project the brief opens). Never in code.

var STUDIO_PAGE = 'https://calakmul5.github.io/fourth-and-beers/';
var STUDIO_SHARE = STUDIO_PAGE + 's/';
var STUDIO_TYPES = ['SE VENDE', 'SE RENTA', 'SE BUSCA', 'SE REGALA', 'SE TRASPASA', 'Q.E.P.D.', 'QEPD'];
var STUDIO_ORDER = ['Edición', 'Portada', 'Firma', 'Columna', 'Edicto', 'Clasificado', 'Dato'];   // the page order of the rows a publish writes
var STUDIO_CHUNK_BYTES = 8000;                                                          // a user property holds at most 9 KB
var STUDIO_KEEP_WEEKS = 6;                                                              // drafts older than this many weeks are dropped
var STUDIO_PROTECTED = ['andrea\'s picks', 'juan1768'];                                 // never an albur
var STUDIO_LIMITS = { portadaTitulo: 45, portadaDeck: 90, sentence: 80, calaverita: 34, columnaMin: 5, columnaMax: 6, sentencesPerParagraph: 3,
  wordsMin: 150, wordsMax: 180, adsMin: 4, adsMax: 6, edictoTitulo: 45, edictoMax: 2, rowsPerName: 2, namesMin: 10, namesMax: 12, figuresColumna: 2, figuresAd: 1 };

// ---------------------------------------------------------------------------
// Web app entry
// ---------------------------------------------------------------------------

function doGet() {
  return HtmlService.createTemplateFromFile('StudioPage').evaluate()
    .setTitle('Tribune Studio')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

/** The settings the page needs, as a JSON literal. Never a secret: the chat URL is fetched by the page only when asked. */
function studioClientConfig_() {
  return JSON.stringify({ page: STUDIO_PAGE, share: STUDIO_SHARE, types: STUDIO_TYPES, limits: STUDIO_LIMITS });
}

/** The source of the pure functions, for StudioPage.html. One copy of the parser, the lint and the names, server and page alike. */
function studioClientSource_() {
  var fns = [plain_, toNum_, semanaNum_, nameKey, nameIndex, mentions, studioCsv_, studioCanonSection_, studioParseBlock_, studioPick_,
    studioSentences_, studioLastPlace_, studioLint_, studioFindings_, studioRuleText_, reglaOf_];
  return 'var CFG = ' + JSON.stringify({ weeks: CFG.weeks, rounds: CFG.rounds }) + ';\n' +
    'var SECTIONS = ' + JSON.stringify(SECTIONS) + ';\n' +
    'var REGLAS = ' + JSON.stringify(REGLAS) + ';\n' +
    'var STUDIO_TYPES = ' + JSON.stringify(STUDIO_TYPES) + ';\n' +
    'var STUDIO_ORDER = ' + JSON.stringify(STUDIO_ORDER) + ';\n' +
    'var STUDIO_PROTECTED = ' + JSON.stringify(STUDIO_PROTECTED) + ';\n' +
    'var STUDIO_LIMITS = ' + JSON.stringify(STUDIO_LIMITS) + ';\n' +
    fns.map(function (f) { return String(f); }).join('\n');
}

// ---------------------------------------------------------------------------
// The week
// ---------------------------------------------------------------------------

/**
 * The week the Studio works on: the NFL calendar week as Yahoo counts it (Thursday 00:00 to Wednesday, America/Chicago).
 * Regular weeks are themselves. In the playoffs the calendar has a bye week before the Super Bowl, so calendar 19 to 21 are
 * weeks 19 to 21, the bye week (22) is still the conference edition (21) and the Super Bowl week (23 on) is 22.
 */
function studioTarget_(date) {
  var w = nflWeekRaw_(date), last = CFG.weeks + CFG.rounds;
  if (w <= CFG.weeks) return Math.max(1, w);
  if (w <= last - 1) return w;
  if (w === last) return last - 1;
  return last;
}

// ---------------------------------------------------------------------------
// The paste block
// ---------------------------------------------------------------------------

/** CSV text as rows of fields: quotes, doubled quotes, CRLF or LF, an optional BOM. Blank rows are skipped. */
function studioCsv_(text) {
  var rows = [], s = String(text == null ? '' : text);
  if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);
  var row = [], f = '', q = false;
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    if (q) {
      if (c === '"' && s.charAt(i + 1) === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s.charAt(i + 1) === '\n') i++;
      row.push(f); f = '';
      if (row.some(function (x) { return String(x).trim(); })) rows.push(row);
      row = [];
    } else f += c;
  }
  row.push(f);
  if (row.some(function (x) { return String(x).trim(); })) rows.push(row);
  return rows;
}

/** The Sección as the publisher writes it (Edición with its accent), or '' when it is none of them. */
function studioCanonSection_(s) {
  var p = plain_(s), hit = '';
  SECTIONS.forEach(function (x) { if (plain_(x) === p) hit = x; });
  return hit;
}

/**
 * Claude's block: "Semana","Sección","Para","Título","Texto","Opción" (the sixth field is optional, a first row starting with
 * Semana is a header). Opción is A, B or C on Firma and Columna, P2 or P3 on an alternative Portada, blank on shared rows.
 * Returns {ok, rows: [{semana, seccion, para, titulo, texto, opcion}], error}. Any bad row refuses the whole block.
 */
function studioParseBlock_(text, week) {
  var table = studioCsv_(text);
  if (table.length && plain_(table[0][0]) === 'semana') table.shift();
  if (!table.length) return { ok: false, rows: [], error: 'The block is empty. Copy the whole CSV block from the chat.' };
  var rows = [];
  for (var i = 0; i < table.length; i++) {
    var f = table[i].map(function (x) { return String(x == null ? '' : x).trim(); }), n = i + 1;
    if (f.length < 5) return { ok: false, rows: [], error: 'Row ' + n + ' has ' + f.length + ' fields and needs at least 5 (Semana, Sección, Para, Título, Texto).' };
    var wk = semanaNum_(f[0]);
    if (wk !== week) return { ok: false, rows: [], error: 'Row ' + n + ' is for week ' + (wk || '"' + f[0] + '"') + ', not week ' + week + '. Nothing was imported.' };
    var sec = studioCanonSection_(f[1]);
    if (!sec) return { ok: false, rows: [], error: 'Row ' + n + ': "' + f[1] + '" is not a Sección (' + SECTIONS.join(', ') + ').' };
    var opt = (f[5] || '').toUpperCase();
    var okOpt = opt === '' || ((sec === 'Firma' || sec === 'Columna') && /^[ABC]$/.test(opt)) || (sec === 'Portada' && /^P[23]$/.test(opt));
    if (!okOpt) return { ok: false, rows: [], error: 'Row ' + n + ': Opción "' + f[5] + '" is not valid for ' + sec + (sec === 'Portada' ? ' (blank, P2 or P3).' : sec === 'Firma' || sec === 'Columna' ? ' (A, B or C).' : ' (leave it blank).') };
    rows.push({ semana: f[0], seccion: sec, para: f[2], titulo: f[3], texto: f[4], opcion: opt });
  }
  return { ok: true, rows: rows, error: '' };
}

/**
 * The rows of the picked Portada and Columna option, in the order the page prints them: Edición, Portada, Firma, Columna,
 * Edicto, Clasificado, Dato. portada is '' (the lead), 'P2' or 'P3'. A row with no option is shared and always comes along.
 */
function studioPick_(rows, option, portada) {
  portada = portada || '';
  var by = function (sec) { return (rows || []).filter(function (r) { return r.seccion === sec; }); };
  var firstOr = function (list, want) {
    var hit = list.filter(function (r) { return (r.opcion || '') === want; });
    return hit.length ? hit : list.filter(function (r) { return !r.opcion; });
  };
  var edicion = by('Edición').slice(0, 1);
  var portadas = by('Portada'), pick = portadas.filter(function (r) { return (r.opcion || '') === portada; });
  if (!pick.length) pick = portadas.filter(function (r) { return !r.opcion; });
  var firma = firstOr(by('Firma'), option || '').slice(0, 1);
  var columna = firstOr(by('Columna'), option || '');
  var shared = function (sec) { return by(sec).filter(function (r) { return !r.opcion || r.opcion === option; }); };
  return edicion.concat(pick.slice(0, 1), firma, columna, shared('Edicto'), shared('Clasificado'), shared('Dato'));
}

// ---------------------------------------------------------------------------
// Lint
// ---------------------------------------------------------------------------

/** The sentences of a text, split after . ! or ? and the spaces that follow. */
function studioSentences_(text) {
  return String(text || '').split(/(?<=[.!?])\s+/).filter(function (s) { return s.trim(); });
}

/** Every player tied for last on the Yahoo total (golf rule), as Publish.js lastPlace_ but standalone, so the page can run it. */
function studioLastPlace_(rows) {
  var tot = function (p) { return p.total != null ? p.total : p.weeks.reduce(function (a, b) { return a + b; }, 0); };
  if (!rows || !rows.length) return [];
  var low = Math.min.apply(null, rows.map(tot));
  return rows.filter(function (p) { return tot(p) === low; }).map(function (p) { return p.name; });
}

/**
 * The lint of the picked rows. data: week, pickem, apodos (and playoffs). editions: {prev} the last edition, for the repeat
 * checks. Returns the report the commissioner's oracle describes: rows, columnaWords, namesPerParticipant, distinctNames,
 * maxRows, lastPlace, lastPlaceRows, warnings [{rule, row}], blocking [{rule, row}]. row is the 1-based picked row, 0 for the
 * whole draft. studioFindings_ turns it into texts.
 */
function studioLint_(rows, option, data, editions, portada) {
  editions = editions || {};
  var L = STUDIO_LIMITS, picked = studioPick_(rows, option, portada);
  var names = (data.pickem || []).map(function (p) { return p.name; });
  var idx = nameIndex(names, data.apodos || {}), byNorm = {};
  names.forEach(function (n) { byNorm[nameKey(n)] = n; });
  var rep = { week: data.week, rows: [], columnaWords: 0, namesPerParticipant: {}, distinctNames: 0, maxRows: 0, lastPlace: [], lastPlaceRows: 0, warnings: [], blocking: [] };
  var block = function (rule, row) { rep.blocking.push({ rule: rule, row: row || 0 }); };
  var warn = function (rule, row) { rep.warnings.push({ rule: rule, row: row || 0 }); };
  var figures = function (text, found) {
    var s = String(text), cut = '', at = 0;
    found.forEach(function (m) { cut += s.slice(at, m.start) + ' '; at = m.end; });
    return cut + s.slice(at);
  };
  var colFigures = 0, colRows = 0, ads = 0, edicts = 0, hasPortada = false, hasFirma = false, portadaDeck = '', portadaRow = 0, allText = '';

  picked.forEach(function (r, k) {
    var i = k + 1, sec = r.seccion, seen = {}, list = [];
    var fields = sec === 'Edición' || sec === 'Edicto' ? [r.titulo, r.texto] : [r.para, r.titulo, r.texto];   // an Edicto's Para is a rule
    fields.forEach(function (fld) {
      mentions(idx, fld).forEach(function (m) { if (!seen[m.name]) { seen[m.name] = true; list.push(m.name); } });
    });
    var sentences = studioSentences_(r.texto).map(function (s) { return s.length; });
    rep.rows.push({ i: i, seccion: sec, names: list.slice().sort(), titleLen: String(r.titulo || '').length, textLen: String(r.texto || '').length, sentences: sentences });
    list.forEach(function (n) { rep.namesPerParticipant[n] = (rep.namesPerParticipant[n] || 0) + 1; });
    allText += ' ' + [r.titulo, r.texto].join(' ');

    // Para: a call sign, a comma list of them or Todos. The Edición Para is a theme key.
    if (sec !== 'Edición' && sec !== 'Edicto') {
      String(r.para || '').split(',').forEach(function (t) {
        t = t.trim();
        if (t && !/^todos$/i.test(t) && !byNorm[nameKey(t)]) block('para_desconocido', i);
      });
    }
    if (/—/.test([r.para, r.titulo, r.texto].join(' '))) block('guion_largo', i);
    if (/;/.test([r.para, r.titulo, r.texto].join(' '))) block('punto_y_coma', i);

    // Figures and spreads are counted outside names ("Cyber70" is a name, not a figure).
    var clean = {
      titulo: figures(r.titulo, mentions(idx, r.titulo)),
      texto: figures(r.texto, mentions(idx, r.texto)),
    };
    var figs = (clean.titulo + ' ' + clean.texto).match(/\d+(?:[.,]\d+)?/g) || [];
    if (/(?:^|[^\w.])(?:[+\-]\d+(?:\.\d)?|\d+\.5)(?![\w])/.test(' ' + clean.titulo + ' ' + clean.texto)) warn('spread', i);
    if (/\brayas?\b/i.test(r.titulo + ' ' + r.texto) && /survivor/i.test(r.titulo + ' ' + r.texto)) warn('raya_survivor', i);

    if (sec === 'Portada') {
      hasPortada = true; portadaDeck = r.texto; portadaRow = i;
      if (String(r.titulo).length > L.portadaTitulo) block('portada_titulo', i);
      if (String(r.texto).length > L.portadaDeck) block('portada_deck', i);
    }
    if (sec === 'Firma') hasFirma = true;
    if (sec === 'Edicto') {
      edicts++;
      var tl = String(r.titulo || '').trim().length;
      if (!tl || tl > L.edictoTitulo) block('edicto_titulo', i);
      if (!sentences.length || sentences.length > L.sentencesPerParagraph) block('edicto_oraciones', i);
      if (String(r.para || '').trim() && !reglaOf_(r.para)) block('edicto_regla', i);
      if (/\$\s?\d|\d\s?[$%]/.test(r.titulo + ' ' + r.texto)) warn('edicto_dinero', i);
    }
    if (sec === 'Columna') {
      colRows++; colFigures += figs.length;
      rep.columnaWords += String(r.texto).trim() ? String(r.texto).trim().split(/\s+/).length : 0;
      if (sentences.length > L.sentencesPerParagraph) block('columna_parrafo', i);
    }
    if (sec === 'Clasificado') {
      ads++;
      if (!String(r.para || '').trim()) block('clasificado_sin_para', i);
      var tipo = String(r.titulo || '').trim().toUpperCase();
      if (STUDIO_TYPES.indexOf(tipo) < 0) warn('tipo_clasificado', i);
      if (figs.length > L.figuresAd) warn('cifras_clasificado', i);
    }
    if ((sec === 'Columna' || sec === 'Clasificado' || sec === 'Edicto') && sentences.some(function (n) { return n > L.sentence; })) block('oracion_larga', i);
    var lines = String(r.texto || '').split(' / ');
    if (lines.length === 4 && lines.some(function (x) { return x.trim().length > L.calaverita; })) block('calaverita_larga', i);
    if (r.estilo === 'albur' && list.some(function (n) { return STUDIO_PROTECTED.indexOf(nameKey(n)) >= 0; })) block('albur_protegido', i);
  });

  if (!hasPortada) block('sin_portada', 0);
  if (!hasFirma) block('sin_firma', 0);
  if (colRows < L.columnaMin || colRows > L.columnaMax) block('columna_filas', 0);
  if (rep.columnaWords < L.wordsMin || rep.columnaWords > L.wordsMax) block('columna_palabras', 0);
  if (ads < L.adsMin || ads > L.adsMax) block('clasificados_cantidad', 0);
  if (edicts > L.edictoMax) block('edicto_cantidad', 0);
  if (colFigures > L.figuresColumna) warn('cifras_columna', 0);

  var keys = Object.keys(rep.namesPerParticipant);
  rep.distinctNames = keys.length;
  rep.maxRows = keys.reduce(function (m, n) { return Math.max(m, rep.namesPerParticipant[n]); }, 0);
  if (rep.maxRows > L.rowsPerName) block('nombre_repetido', 0);
  if (rep.distinctNames < L.namesMin || rep.distinctNames > L.namesMax) warn('nombres_cantidad', 0);

  rep.lastPlace = studioLastPlace_(data.pickem || []);
  rep.rows.forEach(function (r) { if (r.names.some(function (n) { return rep.lastPlace.indexOf(n) >= 0; })) rep.lastPlaceRows++; });
  if (rep.lastPlaceRows > 1) block('ultimo_lugar', 0);

  // A tie at the top with no "desempate" in the deck.
  var po = data.week > CFG.weeks, pk = po ? ((data.playoffs || {}).pickem || []) : (data.pickem || []), wi = po ? data.week - CFG.weeks - 1 : data.week - 1;
  var sc = pk.map(function (p) { return p.weeks[wi]; }).filter(function (x) { return x != null; });
  var top = sc.length ? Math.max.apply(null, sc) : null;
  if (top !== null && sc.filter(function (x) { return x === top; }).length > 1 && !/desempate/i.test(portadaDeck)) warn('empate_sin_desempate', portadaRow);

  // Repeats against the last edition.
  var prev = editions.prev && editions.prev.tribune ? editions.prev.tribune : null;
  if (prev) {
    var pt = [prev.portada].concat(prev.columna || [], prev.edictos || [], prev.clasificados || [], prev.datos || []).filter(Boolean)
      .map(function (x) { return [x.para, x.titulo, x.texto].join(' '); }).join(' \n ');
    if (/carne asada/i.test(pt) && /carne asada/i.test(allText)) warn('carne_asada', 0);
    if (rep.lastPlaceRows > 0 && mentions(idx, pt).some(function (m) { return rep.lastPlace.indexOf(m.name) >= 0; })) warn('ultimo_lugar_seguido', 0);
  }
  return rep;
}

/** The text of one finding, English for the app. rep gives the numbers. */
function studioRuleText_(rule, row, rep) {
  var L = STUDIO_LIMITS, r = row ? rep.rows[row - 1] : null, sec = r ? r.seccion : '';
  var T = {
    para_desconocido: 'Para is not a call sign in this season\u2019s list.',
    portada_titulo: 'Portada headline is ' + (r ? r.titleLen : '') + ' characters, the limit is ' + L.portadaTitulo + '.',
    portada_deck: 'Portada deck is ' + (r ? r.textLen : '') + ' characters, the limit is ' + L.portadaDeck + '.',
    oracion_larga: sec + ' has a sentence of ' + (r ? Math.max.apply(null, r.sentences) : '') + ' characters, the limit is ' + L.sentence + '.',
    calaverita_larga: 'A calaverita line is over ' + L.calaverita + ' characters.',
    columna_filas: 'Columna has ' + rep.rows.filter(function (x) { return x.seccion === 'Columna'; }).length + ' paragraphs, it needs ' + L.columnaMin + ' or ' + L.columnaMax + '.',
    columna_parrafo: 'This paragraph has ' + (r ? r.sentences.length : '') + ' sentences, the limit is ' + L.sentencesPerParagraph + '.',
    columna_palabras: 'Columna has ' + rep.columnaWords + ' words, it needs ' + L.wordsMin + ' to ' + L.wordsMax + '.',
    clasificados_cantidad: 'There are ' + rep.rows.filter(function (x) { return x.seccion === 'Clasificado'; }).length + ' Clasificados, it needs ' + L.adsMin + ' to ' + L.adsMax + '.',
    clasificado_sin_para: 'This Clasificado has no Para.',
    nombre_repetido: Object.keys(rep.namesPerParticipant).filter(function (n) { return rep.namesPerParticipant[n] > L.rowsPerName; })
      .map(function (n) { return n + ' is named in ' + rep.namesPerParticipant[n] + ' rows'; }).join(', ') + ', the limit is ' + L.rowsPerName + '.',
    ultimo_lugar: 'The last place (' + rep.lastPlace.join(', ') + ') is named in ' + rep.lastPlaceRows + ' rows, the limit is 1.',
    edicto_titulo: r && r.titleLen ? 'Edict headline is ' + r.titleLen + ' characters, the limit is ' + L.edictoTitulo + '.' : 'This Edicto has no headline.',
    edicto_oraciones: r && r.sentences.length ? 'This Edicto has ' + r.sentences.length + ' sentences, the limit is ' + L.sentencesPerParagraph + '.' : 'This Edicto has no text.',
    edicto_regla: 'Para is not a rule. Use ' + REGLAS.join(', ') + ', or leave it blank for a new rule.',
    edicto_cantidad: 'There are ' + rep.rows.filter(function (x) { return x.seccion === 'Edicto'; }).length + ' edicts, the limit is ' + L.edictoMax + '.',
    edicto_dinero: 'This edict states money. The page\u2019s prizes do not change by themselves.',
    sin_portada: 'There is no Portada.',
    sin_firma: 'The picked Columna has no Firma.',
    guion_largo: 'This row has an em dash.',
    punto_y_coma: 'This row has a semicolon.',
    albur_protegido: 'An albur row names Andrea\u2019s Picks or Juan1768.',
    tipo_clasificado: 'The Clasificado type is not one of SE VENDE, SE RENTA, SE BUSCA, SE REGALA, SE TRASPASA, Q.E.P.D.',
    cifras_columna: 'Columna has more than ' + L.figuresColumna + ' figures.',
    cifras_clasificado: 'This Clasificado has more than ' + L.figuresAd + ' figure.',
    spread: 'This row has a number that looks like a spread.',
    raya_survivor: 'Survivor uses strikes (\u201Cstrike\u201D), not \u201Craya\u201D.',
    nombres_cantidad: rep.distinctNames + ' different names, aim for ' + L.namesMin + ' to ' + L.namesMax + '.',
    carne_asada: 'The carne asada was also in the last edition.',
    empate_sin_desempate: 'There is a tie at the top and the Portada deck does not say \u201Cen el desempate\u201D.',
    ultimo_lugar_seguido: 'The last place was also named in the last edition.',
  };
  return T[rule] || rule;
}

/** [{rule, level: block|warn, row, text}] from a lint report, blocking first. */
function studioFindings_(rep) {
  var out = [];
  rep.blocking.forEach(function (f) { out.push({ rule: f.rule, level: 'block', row: f.row, text: studioRuleText_(f.rule, f.row, rep) }); });
  rep.warnings.forEach(function (f) { out.push({ rule: f.rule, level: 'warn', row: f.row, text: studioRuleText_(f.rule, f.row, rep) }); });
  return out;
}

// ---------------------------------------------------------------------------
// The nine checks
// ---------------------------------------------------------------------------

/** Spanish team abbreviations and their games, for the lists. */
function studioGameLabel_(g, i) { return (i + 1) + ' ' + g[0] + ' -' + g[1] + ' vs ' + g[2]; }

/**
 * The nine checks of the Week tab, a pure function of what the publisher would see. data: the data.json shape built from the
 * sheets (pickem, winners, picks, survivor, strikes, week). ctx: {target, scores, survivorWarn, editionWeeks, prevEdition, draft}.
 * Returns {week, checks: [{key, group, state: ok|open|wait, title, detail, steps}], count, total, ready, summary}.
 */
function studioChecks_(data, ctx) {
  var N = ctx.target, po = N > CFG.weeks, scores = ctx.scores || [];
  var P = po ? ((data.playoffs || {}).pickem || []) : (data.pickem || []);
  var wi = po ? N - CFG.weeks - 1 : N - 1;
  var names = (data.pickem || []).map(function (p) { return p.name; });
  var board = po ? 'Playoffs_Board' : 'PickEm_Board', picksTab = po ? 'Playoffs_Picks' : 'Picks_Board';
  var out = [];
  var add = function (key, group, state, title, detail, steps) { out.push({ key: key, group: group, state: state, title: title, detail: detail, steps: state === 'ok' ? [] : steps || [] }); };
  var PE = 'Pick\u2019em';

  // The games of week N, and whether the scores say they are all final.
  var W = (data.picks || {})[N], settle = null, allFinal = false, finalCount = 0;
  if (W && W.g && W.g.length) {
    settle = settleFromScores_(W.g.map(function (g) { return { fav: g[0], spread: g[1], dog: g[2] }; }), N, scores);
    finalCount = settle.res.filter(Boolean).length;
    allFinal = finalCount === W.g.length;
  }
  var weekText = po ? 'round ' + (N - CFG.weeks) : 'week ' + N;

  // 1. Weekly Performance
  var has = data.week === N && P.length > 0 && P.every(function (p) { return p.weeks && p.weeks.length > wi && p.weeks[wi] != null && p.weeks[wi] !== ''; });
  var pasteSteps = [
    'Copy Yahoo\u2019s whole ' + (po ? 'playoff table' : 'Weekly Performance table') + ' and paste it with formatting at A12 of ' + board + '.',
    'Press Publicar, then read Estado in rows 7 to 10.',
    'Mid-week the table lags. Wait until the week is final.'];
  if (!has) {
    add('perf', PE, allFinal ? 'open' : 'wait', 'Weekly Performance, ' + weekText,
      board + ' ends at ' + (data.week > 0 && data.week <= CFG.weeks + CFG.rounds ? 'week ' + data.week : 'nothing yet') + '.' + (allFinal ? '' : ' Paste after Monday night.'), pasteSteps);
  } else {
    var bad = [];
    if (!po) P.forEach(function (p) {
      var sum = p.weeks.slice(0, N).reduce(function (a, b) { return a + b; }, 0), drop = null;
      if (p.dropped != null && p.total != null) drop = p.dropped;
      else if (p.droppedWeek) drop = p.weeks[p.droppedWeek - 1];
      if (drop != null && p.total != null && sum - drop !== p.total) bad.push(p.name + ' (' + (sum - drop) + ' vs Yahoo ' + p.total + ')');
    });
    if (bad.length) add('perf', PE, 'open', 'Weekly Performance, ' + weekText, 'Totals with the dropped week do not match Yahoo for ' + bad.slice(0, 3).join(', ') + '.', pasteSteps);
    else add('perf', PE, 'ok', 'Weekly Performance, ' + weekText, 'A ' + weekText + ' score for all ' + P.length + ' players. Totals match Yahoo.');
  }

  // 2. Week winner marked
  var win = po ? ((data.playoffs || {}).winners || [])[wi] : (data.winners || [])[wi];
  if (!has) add('win', PE, 'open', 'Week winner marked', 'Comes with that paste, from Yahoo\u2019s green font.', [
    'Paste ' + board + ' again with formatting so the green comes through.', 'If Yahoo shows a tie with no winner yet, wait for Yahoo.']);
  else {
    var scs = P.map(function (p) { return p.weeks[wi]; }), top = Math.max.apply(null, scs);
    var tied = P.filter(function (p) { return p.weeks[wi] === top; }).map(function (p) { return p.name; });
    var wsteps = ['Paste ' + board + ' again with formatting so Yahoo\u2019s green winner font comes through, then press Publicar.', 'If Yahoo shows a tie with no winner marked yet, wait for Yahoo.'];
    if (!win || !win.length) add('win', PE, 'open', 'Week winner marked', 'No winner is marked for ' + weekText + '.', wsteps);
    else if (win.some(function (n) { return tied.indexOf(n) < 0; })) add('win', PE, 'open', 'Week winner marked', win.join(', ') + ' did not score the top ' + top + '.', wsteps);
    else add('win', PE, 'ok', 'Week winner marked', win.join(', ') + ' won with ' + top + (tied.length > 1 ? '. ' + tied.join(' and ') + ' tied and Yahoo gave it to ' + win.join(', ') + ' en el desempate.' : '.'));
  }

  // 3. Group Picks, all players
  var missing = W ? names.filter(function (n) { return !(W.p && W.p[n]); }) : names;
  var gpSteps = ['Clear ' + picksTab + ' from row 12 down.', 'Paste Yahoo Group Picks for ' + weekText + ' at A12, headers included, with formatting.',
    'Press Publicar to store them, then read the Warnings table in the Tribune tab for names that do not match.'];
  if (!W) add('gp', PE, 'open', 'Group Picks, all ' + names.length + ' players', picksTab + ' has no stored picks for ' + weekText + '. A paste waiting there is stored by Publicar.', gpSteps);
  else if (missing.length) add('gp', PE, 'open', 'Group Picks, all ' + names.length + ' players', 'No picks stored for ' + missing.slice(0, 4).join(', ') + (missing.length > 4 ? ' and ' + (missing.length - 4) + ' more' : '') + '.', gpSteps);
  else add('gp', PE, 'ok', 'Group Picks, all ' + names.length + ' players', 'Picks stored for all ' + names.length + ' players.');

  // 4. Results settled, scores add up
  if (!W) add('res', PE, 'open', 'Results settled and scores add up', 'Needs the Group Picks first.', ['Needs the two pastes above first.', 'A game the scores cannot settle is listed here with what Picks_Log needs.']);
  else {
    var openG = [];
    W.g.forEach(function (g, i) { if (g[3] !== 'F' && g[3] !== 'U' && g[3] !== 'P') openG.push(i); });
    if (openG.length) {
      var hint = openG.map(function (i) {
        var s = settle ? settle.res[i] : null;
        return studioGameLabel_(W.g[i], i) + (s ? ' (the scores say ' + s + ')' : ' (needs the real final score against Yahoo\u2019s spread)');
      });
      add('res', PE, 'open', 'Results settled and scores add up', 'No result for game' + (openG.length > 1 ? 's' : '') + ' ' + hint.join(', ') + '.', [
        'Clear ' + picksTab + ' from row 12 down first, or the next publish writes the week back with blank results.',
        'In Picks_Log, filter Semana = ' + N + ' and type F, U or P in column I (Resultado) for the first pick set.',
        'Copy those cells down over every other pick set.',
        'Press Publicar.']);
    } else {
      var off = [];
      P.forEach(function (p) {
        var pk = W.p && W.p[p.name];
        if (!pk) return;
        var got = 0;
        pk.forEach(function (c, i) { if (c && c[1] && (W.g[i][3] === 'F' || W.g[i][3] === 'U') && ((W.g[i][3] === 'F') === (c[0] === W.g[i][0]))) got += c[1]; });
        if (got !== p.weeks[wi]) off.push(p.name + ' (picks ' + got + ' vs Yahoo ' + p.weeks[wi] + ')');
      });
      if (off.length) add('res', PE, 'open', 'Results settled and scores add up', 'The picks do not add up to the Yahoo score for ' + off.slice(0, 3).join(', ') + '.', [
        'Clear ' + picksTab + ' from row 12 down, paste Yahoo\u2019s Group Picks for ' + weekText + ' again with formatting.', 'Press Publicar, then read Warnings in the Tribune tab.']);
      else add('res', PE, 'ok', 'Results settled and scores add up', 'Every game has its result and every player\u2019s picks equal their Yahoo score.');
    }
  }

  // 5. Every game final
  var fsteps = ['Run FETCH RESULTS in the model after the last game.'];
  if (!W) add('scores', 'Games', 'wait', 'Every ' + weekText + ' game final', 'No games to check yet. They come with the Group Picks.', fsteps);
  else if (allFinal) add('scores', 'Games', 'ok', 'Every ' + weekText + ' game final', 'All ' + W.g.length + ' games are final in the Scores tab.');
  else add('scores', 'Games', 'wait', 'Every ' + weekText + ' game final', finalCount + ' of ' + W.g.length + ' games are final in the Scores tab. Waiting for the rest.', fsteps);

  // 6. Survivor
  var sv = data.survivor, vsteps = ['Check the Field tab (Entrant, Strikes) in the model workbook.', 'Paste Yahoo\u2019s Survivor Group Picks into Survivor_Grid in the model, then press Publicar.'];
  if (sv && sv.decidedWeek) add('surv', 'Survivor', 'ok', 'Survivor settled', 'Decided in week ' + sv.decidedWeek + '. ' + (sv.champion || []).join(' and ') + ' won. Nothing more to paste this season.');
  else if (!sv) add('surv', 'Survivor', 'open', 'Survivor settled', 'Survivor_Grid is empty or missing in the model workbook.', vsteps);
  else if ((ctx.survivorWarn || []).length) add('surv', 'Survivor', 'open', 'Survivor settled', ctx.survivorWarn[0], vsteps);
  else {
    var nopick = Object.keys(sv.entrants || {}).filter(function (n) {
      var e = sv.entrants[n];
      return !e.out && !(e.picks || []).some(function (p) { return p[0] === N && p[1]; });
    });
    if (nopick.length) add('surv', 'Survivor', 'open', 'Survivor settled', 'Survivor_Grid has no week ' + N + ' pick for ' + nopick.slice(0, 3).join(', ') + '.', vsteps);
    else add('surv', 'Survivor', 'ok', 'Survivor settled', 'Field strikes match Survivor_Grid and every entrant still alive has a week ' + N + ' pick.');
  }

  // 7. Last four editions archived
  var need = [];
  for (var k = Math.max(5, N - 4); k < N; k++) need.push(k);
  var lack = need.filter(function (k2) { return (ctx.editionWeeks || []).indexOf(k2) < 0; });
  if (lack.length) add('arch', 'Tribune', 'open', 'Last four editions archived', 'Edition' + (lack.length > 1 ? 's ' : ' ') + lack.join(', ') + (lack.length > 1 ? ' are' : ' is') + ' not archived.',
    ['Press Publicar once more, since it archives the week.', 'If the edition is still missing, it is a publisher problem. Ask Claude Code.']);
  else add('arch', 'Tribune', 'ok', 'Last four editions archived', need.length ? 'Weeks ' + need[0] + ' to ' + need[need.length - 1] + '.' : 'Nothing to archive before week 5.');

  // 8 and 9. The draft and its lint
  var d = ctx.draft, picked = d && d.week === N && d.rows ? studioPick_(d.rows, d.option, d.portada) : [];
  // A block with no Opción on any Firma or Columna row has nothing to pick, so it needs no option
  var optional = !!d && !(d.rows || []).some(function (r) { return (r.seccion === 'Firma' || r.seccion === 'Columna') && r.opcion; });
  var okDraft = d && d.week === N && (d.option || optional) && picked.some(function (r) { return r.seccion === 'Portada'; }) &&
    picked.some(function (r) { return r.seccion === 'Firma'; }) && picked.some(function (r) { return r.seccion === 'Columna'; });
  var dsteps = ['Copy the brief and ask Claude for the Tribune.', 'Copy Claude\u2019s block and tap Paste block on the Draft tab.', 'Pick Columna A, B or C.'];
  if (okDraft) add('draft', 'Tribune', 'ok', 'Draft imported, Columna picked', (d.option ? 'Columna ' + d.option : 'Columna') + ' with its Firma' + (d.portada ? ', Portada ' + d.portada : '') + '.');
  else add('draft', 'Tribune', 'open', 'Draft imported, Columna picked',
    !d ? 'No draft for ' + weekText + ' yet.' : d.week !== N ? 'The stored draft is for week ' + d.week + ', not week ' + N + '.' : (!d.option && !optional) ? 'Columna A, B or C is not picked yet.' : 'The draft has no Portada, Firma or Columna for option ' + d.option + '.', dsteps);
  if (!okDraft) add('lint', 'Tribune', 'open', 'Copy passes the blocking checks', 'Call signs, lengths, names per row, last-place budget.', ['Open the Draft tab. Each red chip names the rule and the row.']);
  else {
    var rep = studioLint_(d.rows, d.option, data, { prev: ctx.prevEdition || null }, d.portada), fi = studioFindings_(rep);
    var blocks = fi.filter(function (f) { return f.level === 'block'; });
    if (blocks.length) add('lint', 'Tribune', 'open', 'Copy passes the blocking checks', blocks.length + ' blocking: ' + blocks[0].text + (blocks[0].row ? ' (row ' + blocks[0].row + ')' : ''), ['Open the Draft tab. Each red chip names the rule and the row.']);
    else add('lint', 'Tribune', 'ok', 'Copy passes the blocking checks', '0 blocking, ' + fi.length + ' note' + (fi.length === 1 ? '' : 's') + '.');
  }

  var count = out.filter(function (c) { return c.state === 'ok'; }).length, ready = count === out.length;
  var first = out.filter(function (c) { return c.state !== 'ok'; })[0];
  return { week: N, checks: out, count: count, total: out.length, ready: ready,
    summary: { title: ready ? 'Ready to publish' : 'Not ready to publish', line: ready ? 'All ' + out.length + ' checks are green.' : first.title + ': ' + first.detail, ring: count + '/' + out.length } };
}

// ---------------------------------------------------------------------------
// The brief
// ---------------------------------------------------------------------------

/** Golf-rule ranks by Yahoo total: {name: rank}. */
function studioRanks_(rows) {
  var t = {};
  rows.forEach(function (p) { t[p.name] = p.total != null ? p.total : p.weeks.reduce(function (a, b) { return a + b; }, 0); });
  var out = {};
  rows.forEach(function (p) { out[p.name] = 1 + rows.filter(function (q) { return t[q.name] > t[p.name]; }).length; });
  return out;
}

/** The portada ladder angles with their numbers (levels 1 to 6), the skill's portada.py in JS. Lines of text. */
function studioLadder_(data, prevData) {
  var N = data.week, out = [], P = data.pickem || [], names = P.map(function (p) { return p.name; });
  var W = (data.picks || {})[N], fan = function (n) { return ((data.fans || {})[n] || {}).nfl || null; };
  var wi = N - 1, win = (data.winners || [])[wi] || [];
  var r = studioRanks_(P), rp = prevData && prevData.pickem ? studioRanks_(prevData.pickem) : null;
  var first = names.filter(function (n) { return r[n] === 1; }), last = studioLastPlace_(P);
  var pf = rp ? Object.keys(rp).filter(function (n) { return rp[n] === 1; }) : null, pl = prevData ? studioLastPlace_(prevData.pickem) : null;
  if (pf && first.slice().sort().join() !== pf.slice().sort().join()) out.push('Level 1, cambio de trono: ' + pf.join(', ') + ' to ' + first.join(', ') + '.');
  if (pl && last.slice().sort().join() !== pl.slice().sort().join()) out.push('Level 1, cambio de sótano: ' + pl.join(', ') + ' to ' + last.join(', ') + '. A new last place moves the pizza bill.');
  if (!W || W.g.some(function (g) { return !g[3]; })) { out.push('Week ' + N + ' has a blank result: skip pick angles.'); return out; }
  var g = W.g, p = W.p;
  var won = function (tm, i) { var x = g[i]; return (x[3] === 'F' || x[3] === 'U') && ((x[3] === 'F') === (tm === x[0])); };
  var share = function (i, tm) { return Object.keys(p).filter(function (n) { return p[n] && p[n][i] && p[n][i][0] === tm; }).length; };
  var total = Object.keys(p).length;
  win.forEach(function (x) {
    var picks = (p[x] || []).map(function (v, i) { return v ? [v[1], v[0], i] : null; }).filter(Boolean).sort(function (a, b) { return b[0] - a[0]; }).slice(0, 3);
    picks.forEach(function (c) {
      var tag = c[1] === fan(x) ? ' (own team)' : share(c[2], c[1]) <= Math.floor(total / 3) ? ' (minority pick)' : '';
      out.push('Level 2, ' + x + ' won with ' + c[1] + ' (' + c[0] + ') ' + (won(c[1], c[2]) ? 'covering' : 'not covering') + ', ' + share(c[2], c[1]) + ' of ' + total + ' took it' + tag + '.');
    });
    if (fan(x)) g.forEach(function (gm, i) {
      if (gm[0] === fan(x) || gm[2] === fan(x)) out.push('Level 2, ' + x + '\u2019s own team ' + fan(x) + ': ' + gm[0] + ' -' + gm[1] + ' vs ' + gm[2] + ', result ' + gm[3] + ', ' + (won(fan(x), i) ? 'covered' : 'did not cover') + '.');
    });
  });
  var base = {};
  names.forEach(function (n) { if (fan(n)) base[fan(n)] = (base[fan(n)] || 0) + 1; });
  Object.keys(base).sort(function (a, b) { return base[b] - base[a]; }).forEach(function (team) {
    if (base[team] < 3) return;
    var fs = names.filter(function (n) { return fan(n) === team && p[n]; });
    g.forEach(function (gm, i) {
      if (gm[0] !== team && gm[2] !== team) return;
      var back = fs.filter(function (n) { return p[n][i] && p[n][i][0] === team; }), agst = fs.filter(function (n) { return p[n][i] && p[n][i][0] !== team; });
      var pts = back.reduce(function (a, n) { return a + p[n][i][1]; }, 0), cov = won(team, i);
      out.push((cov && pts >= 50 ? 'Level 3, fiesta ' : !cov && gm[3] !== 'P' && pts >= 50 ? 'Level 3, luto ' : 'Fan base ') + team + ' (' + base[team] + ' fans): ' + back.length + ' backed it for ' + pts + ' points, it ' + (cov ? 'covered' : 'did not cover') + '.');
      if (agst.length >= 3) out.push('Level 4, la traición ' + team + ': ' + agst.length + ' fans picked against it for ' + agst.reduce(function (a, n) { return a + p[n][i][1]; }, 0) + ' points, ' + (!cov && gm[3] !== 'P' ? 'and it paid' : 'and it cost') + '.');
    });
  });
  g.forEach(function (gm, i) {
    if (gm[3] !== 'U') return;
    var on = Object.keys(p).filter(function (n) { return p[n] && p[n][i] && p[n][i][0] === gm[0]; });
    var burned = on.reduce(function (a, n) { return a + p[n][i][1]; }, 0);
    if (burned >= 150) out.push('Level 5, batacazo: ' + gm[0] + ' -' + gm[1] + ' vs ' + gm[2] + ', ' + on.length + ' of ' + total + ' on ' + gm[0] + ', ' + burned + ' points burned.');
  });
  out.push('Level 6, fallback: the biggest climber, as the page does on its own.');
  return out;
}

/** Narrators of Columna A in the skill's order, with the last four editions' narrators. Lines of text. */
function studioNarrators_(data, prevData, lastEditions, facts) {
  var P = data.pickem || [], names = P.map(function (p) { return p.name; }), N = data.week;
  var r = studioRanks_(P), rp = prevData && prevData.pickem ? studioRanks_(prevData.pickem) : null;
  var firsts = names.filter(function (n) { return r[n] === 1; }), lasts = studioLastPlace_(P);
  var pf = rp ? Object.keys(rp).filter(function (n) { return rp[n] === 1; }) : [], pl = prevData ? studioLastPlace_(prevData.pickem) : [];
  var past = {};
  (lastEditions || []).forEach(function (e) { var f = e && e.tribune && e.tribune.firma; if (f && f.para) (past[f.para] = past[f.para] || []).push(e.week); });
  var cand = [];
  if (rp && firsts.join() !== pf.join()) firsts.forEach(function (n) { cand.push([n, 'new leader', true]); });
  if (rp && lasts.join() !== pl.join()) lasts.forEach(function (n) { cand.push([n, 'new last place', true]); });
  if (facts && facts.length) {
    var idx = nameIndex(names, data.apodos || {}), cnt = {};
    facts.forEach(function (f) { var seen = {}; mentions(idx, f.texto || '').forEach(function (m) { if (!seen[m.name]) { seen[m.name] = 1; cnt[m.name] = (cnt[m.name] || 0) + 1; } }); });
    Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }).slice(0, 3).forEach(function (n) { cand.push([n, 'named in ' + cnt[n] + ' automatic facts', false]); });
  }
  var W = (data.picks || {})[N];
  if (W) {
    var best = [];
    names.forEach(function (n) {
      var t = ((data.fans || {})[n] || {}).nfl, pk = W.p && W.p[n];
      if (!t || !pk) return;
      pk.forEach(function (c, i) { if (c && (W.g[i][0] === t || W.g[i][2] === t) && c[0] !== t) best.push([n, c[1], t]); });
    });
    best.sort(function (a, b) { return b[1] - a[1]; }).slice(0, 2).forEach(function (b) { cand.push([b[0], 'picked against ' + b[2] + ' with ' + b[1] + ' confidence', false]); });
  }
  var lines = [], seen2 = {};
  cand.forEach(function (c) {
    if (seen2[c[0]]) return; seen2[c[0]] = 1;
    if (nameKey(c[0]) === 'silverback') return;                                  // the Comish never narrates A, Columna C is his
    if (past[c[0]] && !c[2]) { lines.push('- ' + c[0] + ' (' + c[1] + ') is skipped: narrated in week ' + past[c[0]].join(', ') + '.'); return; }
    lines.push('- ' + c[0] + ': ' + c[1] + (past[c[0]] ? ' (narrated in week ' + past[c[0]].join(', ') + ', allowed because of the rank change)' : '') + '.');
  });
  return lines;
}

/**
 * The plain text the commissioner pastes into the chat. data: the assembled data.json shape. ctx: {target, prevEdition,
 * lastEditions (the archived editions before the week), facts (the automatic facts the page prints, from the Preview)}.
 */
function studioBrief_(data, ctx) {
  // In the playoffs the round scores, winners and rank live in data.playoffs (week 19 is round 1). The last place is still the
  // regular season's, which settled the pizzas.
  var N = data.week, po = data.playoffs && data.playoffs.pickem ? data.playoffs : null;
  var P = po ? po.pickem : (data.pickem || []), wi = po ? N - 19 : N - 1, win = (po ? po.winners : data.winners || [])[wi] || [];
  var prev = ctx.prevEdition || null, L = [];
  var top = P.length ? Math.max.apply(null, P.map(function (p) { return p.weeks[wi]; })) : 0;
  var tied = P.filter(function (p) { return p.weeks[wi] === top; }).map(function (p) { return p.name; });
  var r = studioRanks_(P), rp = prev && (po && prev.playoffs ? prev.playoffs.pickem : prev.pickem) ? studioRanks_(po && prev.playoffs ? prev.playoffs.pickem : prev.pickem) : null;
  var first = P.filter(function (p) { return r[p.name] === 1; }).map(function (p) { return p.name; });
  var last = studioLastPlace_(data.pickem || P), pf = rp ? Object.keys(rp).filter(function (n) { return rp[n] === 1; }) : null, pl = prev ? studioLastPlace_(prev.pickem) : null;
  L.push('Week ' + N + ' Tribune brief');
  L.push('');
  L.push('Winner: ' + (win.join(', ') || 'not marked') + ' with ' + top + (tied.length > 1 ? ' (' + tied.join(' and ') + ' tied, Yahoo gave it to ' + win.join(', ') + ' en el desempate)' : '') + '.');
  L.push('First place: ' + first.join(', ') + (pf && pf.slice().sort().join() !== first.slice().sort().join() ? ' (new, was ' + pf.join(', ') + ')' : '') + '.');
  L.push('Last place: ' + last.join(', ') + (pl && pl.slice().sort().join() !== last.slice().sort().join() ? ' (new, was ' + pl.join(', ') + ')' : '') + '.');
  L.push('');
  L.push('Portada ladder');
  studioLadder_(data, prev).forEach(function (x) { L.push('- ' + x); });
  L.push('');
  L.push('Columna A narrators');
  L.push('The Comish (Silverback) never narrates A. Candidates in the skill\u2019s order:');
  var nar = studioNarrators_(data, prev, ctx.lastEditions || [], ctx.facts || []);
  (nar.length ? nar : ['- none by the rules, pick the player who went against their fandom.']).forEach(function (x) { L.push(x); });
  var pastN = (ctx.lastEditions || []).map(function (e) { var f = e && e.tribune && e.tribune.firma; return 'week ' + (e && e.week) + ': ' + (f ? (f.para || f.titulo || '?') : 'no Firma'); });
  L.push('Narrators of the last four editions: ' + (pastN.join(', ') || 'none archived') + '.');
  L.push('');
  L.push('Automatic facts the page prints with no hand rows');
  if (ctx.facts && ctx.facts.length) ctx.facts.forEach(function (f) { L.push('- ' + (f.rule || '') + (f.estilo ? ' [' + f.estilo + ']' : '') + ': ' + f.texto); });
  else L.push('- Open the Preview tab once so the page can list them.');
  L.push('');
  L.push('Edictos so far');
  var led = data.edictos || [], next = 1 + led.reduce(function (m, e) { return Math.max(m, e.n); }, 0);
  led.forEach(function (e) { L.push('- ' + roman_(e.n) + '. ' + e.titulo + ' (' + (e.regla || 'Regla nueva') + ')'); });
  L.push(led.length ? 'Next is ' + roman_(next) + '.' : 'none, next is ' + roman_(next));
  L.push('');
  L.push('KinkyKing\u2019s carne asada');
  var hit = null;
  (ctx.lastEditions || []).forEach(function (e) {
    var t = e && e.tribune ? [e.tribune.portada].concat(e.tribune.columna || [], e.tribune.edictos || [], e.tribune.clasificados || [], e.tribune.datos || []).filter(Boolean).map(function (x) { return [x.titulo, x.texto].join(' '); }).join(' ') : '';
    if (/carne asada/i.test(t)) hit = e.week;
  });
  L.push(hit ? 'It was last named in week ' + hit + '. Never in consecutive editions.' : 'Not named in the last four editions.');
  L.push('');
  L.push('Notes');
  var notes = [];
  if (tied.length > 1) notes.push('A tie at the top: say "en el desempate" in the Portada.');
  Object.keys(data.picks || {}).map(Number).sort(function (a, b) { return a - b; }).forEach(function (k) {
    if (k < N && (data.picks[k].g || []).some(function (g) { return !g[3]; })) notes.push('Week ' + k + ' has blank results: skip its pick angles.');
  });
  var nofan = P.filter(function (p) { return !((data.fans || {})[p.name] || {}).nfl; }).map(function (p) { return p.name; });
  if (nofan.length) notes.push('No Fan of for ' + nofan.join(', ') + ': team angles skip them.');
  (notes.length ? notes : ['Nothing to flag.']).forEach(function (x) { L.push('- ' + x); });
  return L.join('\n');
}

// ---------------------------------------------------------------------------
// The draft in user properties
// ---------------------------------------------------------------------------

function studioKey_(week) { return 'studio.draft.' + (week < 10 ? '0' : '') + week; }

/** Splits a string into pieces of at most `bytes` UTF-8 bytes, never in the middle of a character. */
function studioChunks_(text, bytes) {
  var out = [], cur = '', size = 0;
  for (var i = 0; i < text.length; i++) {
    var ch = text.charAt(i), code = text.charCodeAt(i);
    if (code >= 0xD800 && code <= 0xDBFF && i + 1 < text.length) { ch += text.charAt(i + 1); i++; }
    var b = ch.length === 2 ? 4 : code < 0x80 ? 1 : code < 0x800 ? 2 : 3;
    if (size + b > bytes) { out.push(cur); cur = ''; size = 0; }
    cur += ch; size += b;
  }
  if (cur || !out.length) out.push(cur);
  return out;
}

/** Stores the draft of one week, replacing it (stale chunks removed) in one write. Older weeks are dropped. */
function studioStoreDraft_(props, week, draft) {
  var base = studioKey_(week), body = JSON.stringify({ week: week, option: draft.option || '', portada: draft.portada || '', rows: draft.rows || [], savedAt: now_().toISOString() });
  var chunks = studioChunks_(body, STUDIO_CHUNK_BYTES), set = {};
  set[base + '.n'] = String(chunks.length);
  chunks.forEach(function (c, i) { set[base + '.' + i] = c; });
  props.setProperties(set, false);
  props.getKeys().forEach(function (k) {
    var m = /^studio\.draft\.(\d\d)(?:\.(n|\d+))?$/.exec(k);
    if (!m) return;
    if (Number(m[1]) === week ? !(k in set) : Number(m[1]) < week - STUDIO_KEEP_WEEKS) props.deleteProperty(k);
  });
}

function studioLoadDraft_(props, week) {
  var base = studioKey_(week), n = Number(props.getProperty(base + '.n'));
  if (!n) return null;
  var text = '';
  for (var i = 0; i < n; i++) { var c = props.getProperty(base + '.' + i); if (c == null) return null; text += c; }
  try { var d = JSON.parse(text); return d && d.week === week ? d : null; } catch (e) { return null; }
}

function webStudioDraft(week) { return studioLoadDraft_(PropertiesService.getUserProperties(), Number(week)); }

function webStudioSaveDraft(week, draft) {
  week = Number(week);
  if (!draft || !Array.isArray(draft.rows)) throw new Error('The draft has no rows.');
  var rows = draft.rows.map(function (r) {
    var o = { semana: String(r.semana == null ? week : r.semana), seccion: String(r.seccion), para: String(r.para || ''), titulo: String(r.titulo || ''), texto: String(r.texto || ''), opcion: String(r.opcion || '') };
    if (r.estilo) o.estilo = String(r.estilo);
    return o;
  });
  studioStoreDraft_(PropertiesService.getUserProperties(), week, { option: draft.option, portada: draft.portada, rows: rows });
  return { ok: true, week: week, rows: rows.length };
}

// ---------------------------------------------------------------------------
// Reading the workbooks (read only) and the status call
// ---------------------------------------------------------------------------

function studioEnv_() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('GITHUB_TOKEN'), repo = props.getProperty('GITHUB_REPO'), sheetId = props.getProperty('SHEET_ID');
  if (!token || !repo || !sheetId) throw new Error('Missing Script properties. Set GITHUB_TOKEN, GITHUB_REPO and SHEET_ID in Project Settings.');
  var ss = SpreadsheetApp.openById(String(sheetId).trim()), modelId = props.getProperty('MODEL_SHEET_ID');
  return { ss: ss, model: modelId ? SpreadsheetApp.openById(String(modelId).trim()) : ss, repo: repo, token: token };
}

/** Playoffs_Board as buildData_ reads it, without readPlayoffs_'s note writing. null until it has scores. */
function studioPlayoffs_(ss) {
  var sh = findTab_(ss, CFG.playoffsTab);
  if (!sh) return null;
  try { var t = readTable_(sh, CFG.playoffsTab, true); if (t.week > CFG.rounds) t.week = CFG.rounds; return t; } catch (e) { return null; }
}

/**
 * What the publisher would see, from the sheets as they stand. It reads the stored Picks_Log, so a Group Picks paste that has
 * not been published yet shows as open (Publicar stores it). It never calls buildData_, syncPicks_ or ensureNote_: no write.
 * Returns {data, scores, survivorWarn, editionWeeks, prevEdition, lastEditions}.
 */
function studioAssemble_(ss, model, repo, token, target) {
  var warn = [], cur = readFile_(repo, token, CFG.path), prev = cur ? cur.data : null;
  var board = readBoard_(ss), po = studioPlayoffs_(ss), scores = [];
  try { scores = readScores_(model || ss); } catch (e) { warn.push('Scores: ' + e); }
  var winners = settleWinners_(board, prev, warn, CFG.boardTab, 0);
  var week = po ? CFG.weeks + po.week : board.week, alive = {};
  var strikes = readStrikes_(model || ss, board.names, alive);
  var data = {
    season: CFG.season, week: week, weeks: CFG.weeks, pickem: board.rows, winners: winners, strikes: strikes,
    survivorOut: prev && prev.survivorOut ? prev.survivorOut : [], fans: readFans_(ss, board.names), apodos: readApodos_(ss, board.names),
    picks: readPicksLog_(ss),
  };
  if (po) {
    data.regularWeek = board.week;
    data.playoffs = { week: week, rounds: po.week,
      pickem: po.rows.map(function (p) { return { name: p.name, weeks: p.weeks, total: p.total != null ? p.total : p.weeks.reduce(function (x, y) { return x + y; }, 0) }; }),
      winners: settleWinners_(po, prev && prev.playoffs ? { winners: prev.playoffs.winners, pickem: prev.playoffs.pickem } : null, warn, CFG.playoffsTab, CFG.weeks) };
  }
  var svWarn = [], sv = readSurvivor_(model || ss, board.names, scores, strikes, svWarn, alive);
  if (sv) data.survivor = sv;
  // The edicts of the other weeks, as the next publish would lock them. Added only when there are any.
  var locked = edictoLedger_(findTab_(ss, CFG.tribuneTab), prev, target, []).ledger.filter(function (e) { return e.week !== target; });
  if (locked.length) data.edictos = locked;
  var idx = readFile_(repo, token, CFG.editionsDir + '/index.json'), listed = idx && idx.data && Array.isArray(idx.data.weeks) ? idx.data.weeks : [];
  var editionWeeks = [], last = [];
  for (var k = Math.max(5, target - 4); k < target; k++) {
    if (listed.indexOf(k) < 0) continue;
    var ed = readFile_(repo, token, editionPath_(k));
    if (ed && ed.data) { editionWeeks.push(k); last.push(ed.data); }
  }
  var prevEd = null;
  last.forEach(function (e) { if (e.week === target - 1) prevEd = e; });
  return { data: data, scores: scores, survivorWarn: svWarn, editionWeeks: editionWeeks, prevEdition: prevEd, lastEditions: last };
}

/** The slice of the data the page needs to run the lint itself. No emails, no tokens: call signs, scores and apodos. */
function studioLintData_(data) {
  var cut = function (rows) { return (rows || []).map(function (p) { return { name: p.name, weeks: p.weeks, total: p.total }; }); };
  var out = { week: data.week, apodos: data.apodos || {}, pickem: cut(data.pickem) };
  if (data.playoffs) out.playoffs = { week: data.playoffs.week, pickem: cut(data.playoffs.pickem) };
  return out;
}

function studioStatusOf_(a, target, draft) {
  var res = studioChecks_(a.data, { target: target, scores: a.scores, survivorWarn: a.survivorWarn, editionWeeks: a.editionWeeks, prevEdition: a.prevEdition, draft: draft });
  var first7 = res.checks.slice(0, 7).every(function (c) { return c.state === 'ok'; });
  res.brief = first7 ? studioBrief_(a.data, { target: target, prevEdition: a.prevEdition, lastEditions: a.lastEditions || [], facts: [] }) : null;
  res.lintData = studioLintData_(a.data);
  res.edictoNext = 1 + (a.data.edictos || []).reduce(function (m, e) { return e.week !== target ? Math.max(m, e.n) : m; }, 0);
  res.prev = a.prevEdition && a.prevEdition.tribune ? { tribune: a.prevEdition.tribune } : null;
  res.lastEditions = (a.lastEditions || []).map(function (e) { return { week: e.week, firma: e.tribune && e.tribune.firma ? e.tribune.firma : null }; });
  res.draft = draft;
  res.stamp = stamp_();
  return res;
}

/** How many Tribune rows of the week are ticked right now (the publish unticks them). Read only. */
function studioTicked_(ss, week) {
  var sh = findTab_(ss, CFG.tribuneTab);
  if (!sh) return 0;
  var values = sh.getDataRange().getValues(), head = (values[0] || []).map(plain_);
  var cW = head.indexOf('semana') >= 0 ? head.indexOf('semana') : 0, cK = head.indexOf('publicar') >= 0 ? head.indexOf('publicar') : 5, n = 0;
  for (var r = 1; r < values.length; r++) {
    if (semanaNum_(values[r][cW]) === week && /^(true|x|s[ií]|yes)$/i.test(String(values[r][cK] === true ? 'true' : values[r][cK]).trim())) n++;
  }
  return n;
}

/** The target week and the nine checks. Read only. */
function webStudioStatus() {
  var env = studioEnv_(), target = studioTarget_(now_());
  var a = studioAssemble_(env.ss, env.model, env.repo, env.token, target);
  var res = studioStatusOf_(a, target, studioLoadDraft_(PropertiesService.getUserProperties(), target));
  res.ticked = studioTicked_(env.ss, target);
  return res;
}

/** The brief again with the automatic facts the page printed (the page asks the Preview iframe, then calls this). */
function webStudioBrief(facts) {
  var env = studioEnv_(), target = studioTarget_(now_());
  var a = studioAssemble_(env.ss, env.model, env.repo, env.token, target);
  return studioBrief_(a.data, { target: target, prevEdition: a.prevEdition, lastEditions: a.lastEditions || [], facts: facts || [] });
}

function studioChatUrl_() { return PropertiesService.getScriptProperties().getProperty('STUDIO_CHAT_URL') || ''; }

/** The claude.ai project the brief opens. Kept in a script property, never in code. */
function webStudioChatUrl() { return studioChatUrl_(); }

// ---------------------------------------------------------------------------
// Publish
// ---------------------------------------------------------------------------

function studioRefusal_(week, message, open) { return { status: 'refused', week: week, commitSha: '', updatedAt: '', message: message, open: open || [], share: '' }; }

/**
 * Checks again on the server, writes the picked rows to the Tribune tab and runs the publisher. One script lock for the whole
 * sequence, so a trigger cannot change Picks_Log between the checks and the write. The old rows of the week are unticked, never
 * deleted. A script write does not fire onEdit, which is why the publisher runs here.
 */
function webStudioPublish(week, option, portada) {
  week = Number(week);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(MANUAL_LOCK_MS)) return { status: 'busy', week: week, commitSha: '', updatedAt: '', message: 'Another publish is running. Try again in a moment.', open: [], share: '' };
  try {
    var env = studioEnv_(), target = studioTarget_(now_());
    if (week !== target) return studioRefusal_(week, 'Refused: week ' + week + ' is not the target week (' + target + ').');
    var a = studioAssemble_(env.ss, env.model, env.repo, env.token, target);
    var saved = studioLoadDraft_(PropertiesService.getUserProperties(), week);
    var draft = saved ? { week: week, rows: saved.rows, option: option || saved.option, portada: portada == null ? saved.portada : portada } : null;
    var res = studioChecks_(a.data, { target: week, scores: a.scores, survivorWarn: a.survivorWarn, editionWeeks: a.editionWeeks, prevEdition: a.prevEdition, draft: draft });
    if (!res.ready) {
      var open = res.checks.filter(function (c) { return c.state !== 'ok'; });
      return studioRefusal_(week, 'Refused: ' + open.length + ' check' + (open.length > 1 ? 's' : '') + ' open. ' +
        open.map(function (c) { return c.title + ': ' + c.detail; }).join(' '), open.map(function (c) { return { key: c.key, title: c.title, detail: c.detail }; }));
    }
    var picked = studioPick_(draft.rows, draft.option, draft.portada);
    var w = studioWriteTribune_(env.ss, week, picked);
    var out;
    try { out = publishLeaderboard_(); } catch (e) {
      return { status: 'error', week: week, commitSha: '', updatedAt: '', message: 'The rows were written but the publish failed: ' + String(e && e.message ? e.message : e).slice(0, 200), open: [], share: '', rowsWritten: w.written, unticked: w.unticked };
    }
    out.share = STUDIO_SHARE + (week < 10 ? '0' : '') + week + '/';
    out.rowsWritten = w.written; out.unticked = w.unticked; out.open = [];
    return out;
  } catch (e) {
    return { status: 'error', week: week, commitSha: '', updatedAt: '', message: String(e && e.message ? e.message : e).slice(0, 220), open: [], share: '' };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Appends the picked rows after the last row with content and moves the week's ticks to them (Semana matched like the publisher
 * does). A row has content when Semana, Para, Título or Texto has text: the tab is full of rows holding only a prefilled Sección.
 * The new rows go in unticked, the ticks move once they are safely there, and any failure puts the cells back as they were.
 */
function studioWriteTribune_(ss, week, picked) {
  var sh = findTab_(ss, CFG.tribuneTab);
  if (!sh) throw new Error('The Tribune tab was not found.');
  var values = sh.getDataRange().getValues(), head = (values[0] || []).map(plain_);
  var at = function (name, fb) { var i = head.indexOf(name); return i >= 0 ? i : fb; };
  var cW = at('semana', 0), cK = at('publicar', 5), text = [cW, at('para', 2), at('titulo', 3), at('texto', 4)], old = [], lastRow = 1;
  for (var r = 1; r < values.length; r++) {
    var v = values[r];
    if (text.some(function (c) { return String(v[c] == null ? '' : v[c]).trim() !== ''; })) lastRow = r + 1;
    if (semanaNum_(v[cW]) === week && /^(true|x|s[ií]|yes)$/i.test(String(v[cK] === true ? 'true' : v[cK]).trim())) old.push({ row: r + 1, value: v[cK] });
  }
  var start = lastRow + 1, n = picked.length, short = start + n - 1 - sh.getMaxRows();
  if (short > 0) sh.insertRowsAfter(sh.getMaxRows(), short);
  var block = sh.getRange(start, 1, n, 6), before = block.getValues(), rules = block.getDataValidations(), ticks = sh.getRange(start, 6, n, 1);
  var all = function (value) { return picked.map(function () { return [value]; }); };
  try {
    sh.getRange(start, 2, n, 1).setDataValidation(sectionRule_());
    sh.getRange(start, 1, n, 5).setValues(picked.map(function (p) { return [week, p.seccion, p.para || '', p.titulo || '', p.texto || '']; }));
    ticks.insertCheckboxes();
    ticks.setValues(all(false));
    SpreadsheetApp.flush();
    ticks.setValues(all(true));
    old.forEach(function (o) { sh.getRange(o.row, cK + 1).setValue(false); });
    SpreadsheetApp.flush();
  } catch (e) {
    try {
      old.forEach(function (o) { sh.getRange(o.row, cK + 1).setValue(o.value); });
      block.clearDataValidations();   // the old values go back first: a rule must not refuse them
      block.setValues(before);
      block.setDataValidations(rules);
      SpreadsheetApp.flush();
    } catch (again) {
      throw new Error('The write failed and the Tribune tab could not be restored, check rows ' + start + ' to ' + (start + n - 1) + ': ' + (e && e.message ? e.message : e));
    }
    throw e;
  }
  return { written: n, unticked: old.length, start: start };
}
