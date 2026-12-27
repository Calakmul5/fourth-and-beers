'use strict';
// Minimal mock of the Apps Script services that gas/Publish.js touches, plus a fake
// GitHub Contents API. No live Google or GitHub access.
const fs = require('fs');
const vm = require('vm');
const path = require('path');

function pad(rows) {
  const w = Math.max.apply(null, rows.map(r => r.length).concat([1]));
  return rows.map(r => { const o = r.slice(); while (o.length < w) o.push(''); return o; });
}

/** A sheet backed by a plain array of rows. Writes are kept, formatting calls are recorded on sheet.log. */
function makeSheet(name, rows) {
  const data = rows.map(r => r.slice());
  const log = { bold: [], checkboxes: [], frozen: 0, widths: {}, wrap: [], validations: [], cleared: [], writes: 0, inserted: [], mut: [] };   // mut: every call that changes the sheet, for the read-only spies
  let maxCols = 0, grid = Math.max(rows.length, 1000);   // the sheet has this many rows: a range past them is an error, as in Sheets
  const bgs = {};
  const fcs = {};                   // 'row,col' -> font color
  const vmap = {};                 // 'row,col' -> data validation (a checkbox is 'checkbox')
  const each = (row, col, nr, nc, fn) => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) fn((row + i) + ',' + (col + j), row + i, col + j); };
  function range(row, col, nr, nc) {
    const self = {
      setValues(vals) { log.mut.push('setValues');
        log.writes++;
        for (let i = 0; i < vals.length; i++) {
          while (data.length < row + i) data.push([]);
          const line = data[row + i - 1];
          for (let j = 0; j < vals[i].length; j++) {
            // A strict dropdown rejects the value, and the cells written before it stay written
            const rule = vmap[(row + i) + ',' + (col + j)], v = vals[i][j];
            if (rule && rule.list && rule.allowInvalid === false && v !== '' && v != null && rule.list.indexOf(v) < 0) {
              throw new Error('The data you entered in cell ' + String.fromCharCode(64 + col + j) + (row + i) + ' violates the data validation rules set on this cell.');
            }
            while (line.length < col + j) line.push(''); line[col + j - 1] = v;
          }
        }
        return self;
      },
      getValue() { const line = data[row - 1]; return line && line[col - 1] != null ? line[col - 1] : ''; },
      setValue(v) { return self.setValues([[v]]); },
      setBackground(c) { log.mut.push('setBackground'); for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) { const k = (row + i) + ',' + (col + j); if (c == null) delete bgs[k]; else bgs[k] = c; } return self; },
      getBackgrounds() { const out = []; for (let i = 0; i < nr; i++) { const l = []; for (let j = 0; j < nc; j++) l.push(bgs[(row + i) + ',' + (col + j)] || '#ffffff'); out.push(l); } return out; },
      setFontColor(c) { log.mut.push('setFontColor'); for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) fcs[(row + i) + ',' + (col + j)] = c; return self; },
      setFontWeight(w) { log.mut.push('setFontWeight'); log.bold.push([row, col, nr, nc, w]); return self; },
      insertCheckboxes() { log.mut.push('insertCheckboxes'); log.checkboxes.push('r' + row + 'c' + col); each(row, col, nr, nc, (k, r, c) => { vmap[k] = 'checkbox'; while (data.length < r) data.push([]); while (data[r - 1].length < c) data[r - 1].push(''); data[r - 1][c - 1] = false; }); return self; },
      getValues() { const out = []; for (let i = 0; i < nr; i++) { const l = []; for (let j = 0; j < nc; j++) { const line = data[row + i - 1]; l.push(line && line[col + j - 1] != null ? line[col + j - 1] : ''); } out.push(l); } return out; },
      getDataValidations() { const out = []; for (let i = 0; i < nr; i++) { const l = []; for (let j = 0; j < nc; j++) l.push(vmap[(row + i) + ',' + (col + j)] || null); out.push(l); } return out; },
      setDataValidations(rules) { log.mut.push('setDataValidations'); each(row, col, nr, nc, (k, r, c) => { const v = rules[r - row][c - col]; if (v) vmap[k] = v; else delete vmap[k]; }); return self; },
      clearDataValidations() { log.mut.push('clearDataValidations'); each(row, col, nr, nc, k => { delete vmap[k]; }); return self; },
      setWrap() { log.mut.push('setWrap'); log.wrap.push('r' + row + 'c' + col); return self; },
      setDataValidation(rule) { log.mut.push('setDataValidation'); log.validations.push({ at: 'r' + row + 'c' + col, rule }); each(row, col, nr, nc, k => { vmap[k] = rule; }); return self; },
      clearContent() { log.mut.push('clearContent');
        log.cleared.push([row, col, nr, nc]);
        for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) { const line = data[row + i - 1]; if (line && col + j - 1 < line.length) line[col + j - 1] = ''; }
        return self;
      },
    };
    return self;
  }
  const sheet = {
    log,
    getName: () => name,
    setName(n) { name = n; log.mut.push('setName'); },
    getMaxColumns: () => Math.max(maxCols || 0, ...data.map(r => r.length), 1),
    getMaxRows: () => Math.max(data.length, grid),
    vmap: (r, c) => vmap[r + ',' + c] || null,
    insertRowsBefore(r, n) {
      log.mut.push('insertRowsBefore');
      [bgs, vmap, fcs].forEach(m => { Object.keys(m).map(k => k.split(',').map(Number)).filter(p => p[0] >= r).sort((a, b) => b[0] - a[0]).forEach(p => { m[(p[0] + n) + ',' + p[1]] = m[p[0] + ',' + p[1]]; delete m[p[0] + ',' + p[1]]; }); });
      for (let i = 0; i < n; i++) data.splice(r - 1, 0, []);
      grid += n;
    },
    insertRowsAfter(r, n) { log.mut.push('insertRowsAfter'); for (let i = 0; i < n; i++) data.splice(r, 0, []); grid += n; },
    insertColumnAfter(c) {
      log.inserted.push(c); log.mut.push('insertColumnAfter');
      // Like Sheets: columns right of c shift, and the new column copies the format (background, validation) of column c.
      [bgs, vmap].forEach(m => {
        Object.keys(m).map(k => k.split(',').map(Number)).filter(p => p[1] > c).sort((a, b) => b[1] - a[1]).forEach(p => { m[p[0] + ',' + (p[1] + 1)] = m[p[0] + ',' + p[1]]; delete m[p[0] + ',' + p[1]]; });
        Object.keys(m).map(k => k.split(',').map(Number)).filter(p => p[1] === c).forEach(p => { m[p[0] + ',' + (c + 1)] = m[p[0] + ',' + c]; });
      }); data.forEach(r => { while (r.length < c) r.push(''); r.splice(c, 0, ''); }); maxCols = Math.max(maxCols || 0, ...data.map(r => r.length)); },
    getDataRange: () => ({
      getDisplayValues: () => pad(data).map(r => r.map(String)),
      getValues: () => pad(data),
      getFontColors: () => pad(data).map((r, i) => r.map((c, j) => fcs[(i + 1) + ',' + (j + 1)] || '#000000')),
    }),
    getRange(a, b, c, d) {
      if (typeof a === 'string') { const m = /^([A-Z])(\d+)/.exec(a); return range(Number(m[2]), m[1].charCodeAt(0) - 64, 1, 1); }
      if (a < 1 || b < 1 || a + (c || 1) - 1 > sheet.getMaxRows()) throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
      return range(a, b, c || 1, d || 1);
    },
    setFrozenRows(n) { log.frozen = n; log.mut.push('setFrozenRows'); },
    setColumnWidth(c, w) { log.widths[c] = w; log.mut.push('setColumnWidth'); },
    fc: (r, c) => fcs[r + ',' + c] || null,
    bg: (r, c) => bgs[r + ',' + (c || 1)] || null,
    rows: () => data,
  };
  return sheet;
}

function makeWorkbook(name, sheets) {
  return {
    getName: () => name,
    getUrl: () => 'https://example.test/' + name,
    toasts: [],
    muts: [],
    active: null,
    setActiveSheet(sh) { this.muts.push('setActiveSheet'); this.active = sh; },
    moveActiveSheet(pos) { this.muts.push('moveActiveSheet'); const i = sheets.indexOf(this.active); sheets.splice(i, 1); sheets.splice(pos - 1, 0, this.active); },
    toast(m) { this.muts.push('toast'); this.toasts.push(m); },
    getSheets: () => sheets,
    insertSheet(n) { this.muts.push('insertSheet'); const sh = makeSheet(n, []); sheets.push(sh); return sh; },
    deleteSheet(sh) { this.muts.push('deleteSheet'); const i = sheets.indexOf(sh); if (i >= 0) sheets.splice(i, 1); },
  };
}

/**
 * A fake repo. state.files maps a repo path to {text, sha}. state.file is data.json, kept for short tests.
 * state.puts records every commit, in order, with its path.
 */
function makeGithub(initialText, extra) {
  const state = { files: {}, puts: [], gets: 0, n: 0 };
  if (initialText != null) state.files['data.json'] = { text: initialText, sha: 'sha0' };
  Object.keys(extra || {}).forEach(p => { state.files[p] = { text: extra[p], sha: 'sha-' + p }; });
  Object.defineProperty(state, 'file', { get: () => state.files['data.json'] || null });
  function reply(code, obj) { return { getResponseCode: () => code, getContentText: () => JSON.stringify(obj) }; }
  function fetch(url, opts) {
    opts = opts || {};
    const path = /\/contents\/([^?]+)/.exec(url)[1];
    const cur = state.files[path] || null;
    if (String(opts.method || 'get').toLowerCase() === 'put') {
      const body = JSON.parse(opts.payload);
      if (cur && body.sha !== cur.sha) return reply(409, { message: 'sha mismatch' });
      if (!cur && body.sha) return reply(422, { message: 'unexpected sha' });
      state.files[path] = { text: Buffer.from(body.content, 'base64').toString('utf8'), sha: 'sha' + (++state.n) };
      state.puts.push({ path, message: body.message, branch: body.branch, hadSha: !!body.sha, text: state.files[path].text, auth: opts.headers && opts.headers.Authorization });
      return reply(cur ? 200 : 201, { commit: { sha: 'commit' + state.n } });
    }
    state.gets++;
    if (!cur) return reply(404, { message: 'Not Found' });
    // The real API wraps base64 every 60 characters with newlines.
    const b64 = Buffer.from(cur.text, 'utf8').toString('base64').replace(/(.{60})/g, '$1\n');
    return reply(200, { sha: cur.sha, content: b64 });
  }
  return { state, fetch };
}

/**
 * Builds a vm context with Publish.js loaded.
 * opts: participants and model (workbooks), github (makeGithub result), props (extra script properties), now (ISO time, default week 3)
 */
function loadPublisher(opts) {
  const logs = [];
  const lock = { busy: !!opts.lockBusy, held: false, waits: 0, tries: [], releases: 0 };
  const props = Object.assign({ GITHUB_TOKEN: 'test-token', GITHUB_REPO: 'owner/repo', SHEET_ID: 'participants', MODEL_SHEET_ID: 'model' }, opts.props || {});
  const books = { participants: opts.participants, model: opts.model };
  const userProps = Object.assign({}, opts.userProps || {});   // the executing user's properties (the Studio draft lives here)
  const propWrites = [];                                         // every write to script or user properties, for the read-only spies
  const context = {
    Logger: { log: m => logs.push(String(m)) },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { propWrites.push('script:' + k); props[k] = String(v); }, deleteProperty: k => { propWrites.push('script:-' + k); delete props[k]; } }),
      getUserProperties: () => ({
        getProperty: k => (k in userProps ? userProps[k] : null),
        getKeys: () => Object.keys(userProps),
        setProperty: (k, v) => { propWrites.push('user:' + k); userProps[k] = String(v); },
        setProperties: (o, del) => { propWrites.push('user:*'); if (del) Object.keys(userProps).forEach(k => delete userProps[k]); Object.keys(o).forEach(k => { userProps[k] = String(o[k]); }); },
        deleteProperty: k => { propWrites.push('user:-' + k); delete userProps[k]; },
      }),
    },
    HtmlService: {
      XFrameOptionsMode: { DEFAULT: 'DEFAULT', ALLOWALL: 'ALLOWALL' },
      createTemplateFromFile: name => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'gas', name + '.html'), 'utf8');
        return { evaluate() {
          const html = src.replace(/<\?!=([\s\S]*?)\?>/g, (m, e) => String(vm.runInContext(e, context)));
          const out = { html, title: '', frame: 'DEFAULT', meta: [], setTitle(t) { out.title = t; return out; }, setXFrameOptionsMode(m) { out.frame = m; return out; }, addMetaTag(n, c) { out.meta.push([n, c]); return out; }, getContent: () => html };
          return out;
        } };
      },
    },
    LockService: {
      getScriptLock: () => ({
        waitLock() { lock.waits++; lock.held = true; },
        tryLock(ms) { lock.tries.push(ms); if (lock.busy) return false; lock.held = true; return true; },
        releaseLock() { lock.held = false; lock.releases++; },
      }),
    },
    SpreadsheetApp: {
      flush() {},
      openById: id => { if (!books[id]) throw new Error('unknown workbook ' + id); return books[id]; },
      newDataValidation: () => {
        const rule = {};
        const b = { requireValueInList(list, dropdown) { rule.list = list; rule.dropdown = dropdown; return b; }, setAllowInvalid(v) { rule.allowInvalid = v; return b; }, build: () => rule };
        return b;
      },
    },
    UrlFetchApp: { fetch: opts.github.fetch },
    Utilities: {
      Charset: { UTF_8: 'UTF-8' },
      DigestAlgorithm: { MD5: 'md5' },
      computeDigest: (alg, text) => Array.from(require('crypto').createHash(alg).update(String(text), 'utf8').digest()),
      base64Encode: s => (typeof s === 'string' ? Buffer.from(s, 'utf8') : Buffer.from(Array.from(s))).toString('base64'),
      base64Decode: s => Buffer.from(s, 'base64'),
      newBlob: bytes => ({ getDataAsString: () => Buffer.from(bytes).toString('utf8') }),
      sleep() {},
      formatDate: (d, tz, f) => {
        const p = {};
        new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
          .formatToParts(d).forEach(x => { p[x.type] = x.value; });
        return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute);
      },
    },
    ScriptApp: {},
    Docs: opts.docs,            // the advanced Docs service (docs_fake.js), absent unless a test gives one
  };
  vm.createContext(context);
  const file = path.join(__dirname, '..', 'gas', 'Publish.js');
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: 'Publish.js' });
  // Studio.js is the same Apps Script project, so it shares the global scope with Publish.js.
  const studio = path.join(__dirname, '..', 'gas', 'Studio.js');
  if (fs.existsSync(studio)) vm.runInContext(fs.readFileSync(studio, 'utf8'), context, { filename: 'Studio.js' });
  // The publisher reads the clock through now_(). Tests run on a Thursday of NFL week 3 unless they say otherwise.
  context.now_ = () => new Date(opts.now || '2026-09-24T17:00:00Z');
  context._props = props;
  context._logs = logs;
  context._lock = lock;
  context._userProps = userProps;
  context._propWrites = propWrites;
  return context;
}

module.exports = { makeSheet, makeWorkbook, makeGithub, loadPublisher };
