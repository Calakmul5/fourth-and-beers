'use strict';
// jsdom tests for gas/StudioPage.html, the phone page of the Tribune Studio. google.script.run is wired to the real server functions
// of gas/Studio.js running in the mock Apps Script, so the page and the server agree on every shape.
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const A = require('./assert');
const { makeSheet, makeWorkbook, makeGithub, loadPublisher } = require('./mock_gas');

const FIX = f => path.join(__dirname, 'fixtures', f);
const W14 = JSON.parse(fs.readFileSync(FIX('week14.json'), 'utf8'));
const BLOCK = fs.readFileSync(FIX('week14_block.csv'), 'utf8');
const clone = x => JSON.parse(JSON.stringify(x));
const ORIGIN = 'https://calakmul5.github.io';
const HEAD = ['Semana', 'Sección', 'Para', 'Título', 'Texto', 'Publicar'];

function scoresOf(data, week) {
  const kick = new Date(Date.UTC(2026, 8, 9) + ((week - 1) * 7 + 4) * 86400000 + 18 * 3600000);
  return data.picks[week].g.map(g => {
    const sp = Number(g[1]), res = g[3];
    return { home: g[0], away: g[2], hp: 17 + (res === 'F' ? Math.floor(sp) + 1 : res === 'U' ? Math.ceil(sp) - 1 : sp), ap: 17, kick };
  });
}

/** A server for week 14: assembled data from the frozen edition, a real Tribune sheet and a publisher that only records. */
function server(o) {
  o = o || {};
  const tribune = makeSheet('Tribune', [HEAD, ['14', 'Portada', '', 'Borrador viejo', 'Texto', true]]);
  const parts = makeWorkbook('participants', [tribune]);
  const ctx = loadPublisher({ participants: parts, model: makeWorkbook('model', []), github: makeGithub(null), now: '2026-12-16T17:00:00Z' });
  const data = clone(W14);
  if (o.mutate) o.mutate(data);
  ctx.studioAssemble_ = () => ({ data: clone(data), scores: scoresOf(W14, 14), survivorWarn: [], editionWeeks: [5, 6, 7, 8, 9, 10, 11, 12, 13],
    prevEdition: null, lastEditions: [10, 11, 12, 13].map(w => require('../editions/semana-' + w + '.json')) });
  let published = 0;
  ctx.publishLeaderboard_ = () => { published++; return { status: 'published', week: 14, commitSha: 'abcdef0123', updatedAt: 'now', message: 'ok' }; };
  return { ctx, tribune, published: () => published };
}

async function load(o) {
  o = o || {};
  const s = server(o);
  if (o.draft) s.ctx.webStudioSaveDraft(14, o.draft);
  const html = s.ctx.HtmlService.createTemplateFromFile('StudioPage').evaluate().getContent();
  const errors = [], calls = [];
  // Server replies can be held back (net.hold) or made to fail (net.fail). clip records what execCommand copied.
  const net = { hold: new Set(o.hold || []), fail: new Set(o.fail || []), held: [] };
  const clip = { ok: true, copied: [], written: [], writes: 'ok', opened: [] };
  if (o.chat) s.ctx.webStudioChatUrl = () => o.chat;
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(String(e && e.stack || e).split('\n')[0]));
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', url: 'https://abc-script.googleusercontent.com/userCodeAppPanel', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      window.addEventListener('error', e => errors.push(String(e.message)));
      window.scrollTo = () => {};
      // jsdom never loads the preview frame: cut the wait for its facts short
      const later = window.setTimeout.bind(window);
      window.setTimeout = (fn, ms) => later(fn, ms === 6000 ? 20 : ms);
      window.open = url => { clip.opened.push(url); return null; };
      window.document.execCommand = cmd => { if (cmd !== 'copy' || !clip.ok) return false; const a = window.document.activeElement; clip.copied.push(a.value.slice(a.selectionStart, a.selectionEnd)); return true; };
      Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: t => { clip.written.push(t); return clip.writes === 'ok' ? Promise.resolve() : Promise.reject(new Error('blocked')); } } });
      const chain = (ok, bad) => new Proxy({}, { get: (t, name) => name === 'withSuccessHandler' ? f => chain(f, bad) : name === 'withFailureHandler' ? f => chain(ok, f)
        : (...args) => {
          calls.push(name);
          const run = () => { try { if (net.fail.has(name)) throw new Error('offline'); const r = s.ctx[name].apply(null, clone(args)); ok && ok(r === undefined ? null : clone(r)); } catch (e) { bad && bad(e); } };
          if (net.hold.has(name)) net.held.push({ name, run, reply: v => ok(v) }); else Promise.resolve().then(run);
        } });
      window.google = { script: { run: chain(null, null) } };
    },
  });
  const w = dom.window, doc = w.document;
  await wait(w, () => doc.querySelectorAll('#groups .check').length === 9);
  if (!o.hold && !o.fail) await wait(w, () => doc.querySelector('#brief-btn').textContent !== 'Preparing brief');
  return { s, dom, win: w, doc, errors, calls, net, clip };
}
const wait = async (w, fn) => { for (let i = 0; i < 100 && !fn(); i++) await new Promise(r => setTimeout(r, 20)); await new Promise(r => setTimeout(r, 20)); };
const tap = async (c, sel, ms) => { c.doc.querySelector(sel).click(); await new Promise(r => setTimeout(r, ms || 60)); };
const text = (c, sel) => (c.doc.querySelector(sel) || { textContent: '' }).textContent;

A.run('Tribune Studio page (StudioPage.html)', [
  ['edicts: the Draft card, the headline editor, the numbered preview, the confirm line and the rules doc warning', async () => {
    const rows = [{ semana: '14', seccion: 'Edicto', para: 'survivor', titulo: 'Titular del edicto', texto: 'Una frase.', opcion: '' }];
    const c = await load({ draft: { option: '', portada: '', rows } });
    await tap(c, 'nav button[data-tab="draft"]');
    A.match(text(c, '#draft-body'), /Edictos.*Titular del edicto.*Changes survivor/s);
    await tap(c, '#draft-body [data-edit="0"]');
    A.equal(c.doc.querySelector('#et0').value, 'Titular del edicto', 'the headline can be edited');
    c.win.__studio.S.status.edictoNext = 3;
    const sent = [];
    const frame = c.doc.querySelector('#prev-frame');
    Object.defineProperty(frame, 'contentWindow', { value: { postMessage: m => sent.push(m) }, configurable: true });
    c.win.__studio.S.ready = true;
    c.win.__studio.switchTab('prev');
    A.deep(clone(sent[sent.length - 1].tribune.edictos), [{ n: 3, regla: 'Survivor', titulo: 'Titular del edicto', texto: 'Una frase.' }]);
    c.doc.querySelector('#pub-btn').disabled = false;
    await tap(c, '#pub-btn');
    A.match(text(c, '#confirm-kv'), /Edicto1.*Also updates the official rules doc/s);
    c.s.ctx.webStudioPublish = () => ({ status: 'published', week: 14, commitSha: 'abc', rowsWritten: 1, unticked: 0, share: 'https://x/', aviso: 'El reglamento no se actualizó: x.' });
    await tap(c, '#confirm-go');
    A.match(text(c, '#result-body'), /El reglamento no se actualizó/);
    A.deep(c.errors, []);
  }],
  ['the Week tab lists the nine checks in four groups, the summary ring and a locked Publicar with the number of open checks', async () => {
    const c = await load();
    A.deep(c.errors, []);
    A.equal(c.doc.querySelectorAll('#groups .check').length, 9);
    A.deep([].map.call(c.doc.querySelectorAll('#groups h2'), h => h.firstChild.textContent), ['Pick\u2019em', 'Games', 'Survivor', 'Tribune']);
    A.equal(text(c, '#summary b'), 'Not ready to publish');
    A.equal(text(c, '#summary .ring'), '7/9', 'seven green, the draft and its lint are open');
    const b = c.doc.querySelector('#pub-btn');
    A.equal(b.disabled, true); A.match(b.textContent, /Publicar semana 14/);
    A.match(text(c, '#pub-why'), /2 checks open\. The button unlocks when all 9 are green\./);
    A.equal(c.doc.querySelector('#brief-btn').disabled, false, 'checks 1 to 7 are green, so the brief is open');
    A.match(text(c, '#week-sub'), /Week 14/);
  }],
  ['tapping an open check shows its numbered fix steps, tapping again hides them', async () => {
    const c = await load();
    await tap(c, '[data-key="draft"]');
    A.match(text(c, '.fix'), /HOW TO FIX/);
    A.match(text(c, '.fix'), /Paste block/);
    A.equal(c.doc.querySelectorAll('.fix div').length, 3);
    await tap(c, '[data-key="draft"]');
    A.equal(c.doc.querySelectorAll('.fix').length, 0);
    A.equal(c.doc.querySelector('[data-key="arch"]').getAttribute('tabindex'), '-1', 'a green check has nothing to open');
  }],
  ['Paste block imports the real week 14 block, shows the counters, saves the draft and unlocks Publicar', async () => {
    const c = await load();
    await tap(c, '[data-tab="draft"]');
    await tap(c, '#paste-btn');
    A.equal(c.doc.querySelector('#sheet-paste').hidden, false);
    c.doc.querySelector('#paste-text').value = BLOCK;
    await tap(c, '#paste-go', 200);
    A.equal(c.doc.querySelector('#sheet-paste').hidden, true);
    A.equal(c.doc.querySelector('#v-draft').hidden, false);
    A.match(text(c, '.headline'), /Sin Vaqueros, cobran los de Dallas/);
    const m = [].map.call(c.doc.querySelectorAll('.meter strong'), e => e.textContent);
    A.deep(m, ['172', '10', '2', '0'], 'words, names, most rows, last place');
    A.equal(c.doc.querySelectorAll('[data-edit]').length >= 7, true, 'paragraphs and clasificados are tappable');
    A.ok(c.calls.indexOf('webStudioSaveDraft') >= 0, 'saved to the server');
    A.equal(c.s.ctx.webStudioDraft(14).rows.length, 14, 'and it is there');
    await wait(c.win, () => !c.doc.querySelector('#pub-btn').disabled);
    A.equal(c.doc.querySelector('#pub-btn').disabled, false, 'the nine checks are green');
    A.match(text(c, '#pub-why'), /0 blocking \u00B7 1 note/, 'the SE COMPRA note');
    A.match(text(c, '#summary b'), /Ready to publish/);
    A.match(text(c, '.note'), /Clasificado type/);
  }],
  ['a block for another week is refused with the message on the sheet and no draft is saved', async () => {
    const c = await load();
    await tap(c, '[data-tab="draft"]'); await tap(c, '#paste-btn');
    c.doc.querySelector('#paste-text').value = BLOCK.replace(/"14"/g, '"15"');
    await tap(c, '#paste-go');
    A.equal(c.doc.querySelector('#paste-err').hidden, false);
    A.match(text(c, '#paste-err'), /week 15, not week 14/);
    A.equal(c.doc.querySelector('#sheet-paste').hidden, false, 'the sheet stays open');
    A.equal(c.s.ctx.webStudioDraft(14), null);
  }],
  ['a second paste for the same week asks first, and Keep mine leaves the draft alone', async () => {
    const c = await load({ draft: { week: 14, option: 'A', portada: '', rows: require('./studio_rows')() } });
    await tap(c, '[data-tab="draft"]'); await tap(c, '#paste-btn');
    c.doc.querySelector('#paste-text').value = BLOCK.replace('Sin Vaqueros, cobran los de Dallas', 'Titular nuevo');
    await tap(c, '#paste-go');
    A.equal(c.doc.querySelector('#sheet-replace').hidden, false);
    A.match(text(c, '#replace-title'), /Replace the week 14 draft\?/);
    await tap(c, '#replace-cancel');
    A.match(text(c, '.headline'), /Sin Vaqueros/);
    await tap(c, '#paste-go'); await tap(c, '#replace-go', 200);
    A.match(text(c, '.headline'), /Titular nuevo/);
  }],
  ['editing a paragraph updates the sentence chips live and the lint, and saves after a pause', async () => {
    const c = await load({ draft: { week: 14, option: 'A', portada: '', rows: require('./studio_rows')() } });
    await tap(c, '[data-tab="draft"]');
    const first = [].filter.call(c.doc.querySelectorAll('[data-edit]'), b => /PARAGRAPH 1/.test(b.textContent))[0];
    first.click(); await new Promise(r => setTimeout(r, 40));
    const ta = c.doc.querySelector('textarea[data-ta]');
    A.ok(ta, 'the editor opened');
    ta.value = 'x'.repeat(90) + '. Corta.';
    ta.dispatchEvent(new c.win.Event('input', { bubbles: true }));
    A.match(text(c, '.sents'), /Sentence 1: 91 \/ 80/);
    A.ok(c.doc.querySelector('.sents .bad'), 'over 80 is red');
    A.equal(c.doc.querySelector('#pub-btn').disabled, true, 'the button locks while the edit is unsaved');
    await wait(c.win, () => c.calls.filter(x => x === 'webStudioSaveDraft').length > 0 && /open/.test(text(c, '#pub-why')));
    A.match(text(c, '#pub-why'), /check open/);
    A.match(text(c, '#summary'), /Copy passes the blocking checks/);
  }],
  ['switching the Columna option changes the Firma and the paragraphs', async () => {
    const rows = require('./studio_rows')().concat([
      { semana: '14', seccion: 'Firma', para: '', titulo: 'Don Beto', texto: 'tamalero', opcion: 'B' },
      { semana: '14', seccion: 'Columna', para: '', titulo: '', texto: 'Doña Chela dice que no paga.', opcion: 'B' }]);
    const c = await load({ draft: { week: 14, option: 'A', portada: '', rows } });
    await tap(c, '[data-tab="draft"]');
    A.deep([].map.call(c.doc.querySelectorAll('[data-opt]'), b => b.getAttribute('data-opt')), ['A', 'B']);
    A.match(text(c, '[data-opt="A"]'), /El Rastas/);
    await tap(c, '[data-opt="B"]', 120);
    A.match(text(c, '.card .pad.line'), /Don Beto/);
    A.equal(c.s.ctx.webStudioDraft(14).option, 'B', 'the option is stored');
  }],
  ['Publicar opens the confirm sheet with the counts, publishes once and shows the commit and the share link', async () => {
    const c = await load({ draft: { week: 14, option: 'A', portada: '', rows: require('./studio_rows')() } });
    await wait(c.win, () => !c.doc.querySelector('#pub-btn').disabled);
    await tap(c, '#pub-btn');
    A.equal(c.doc.querySelector('#sheet-confirm').hidden, false);
    const kv = text(c, '#confirm-kv');
    A.match(kv, /Rows written, Publicar ticked14/);
    A.match(kv, /Portada1/); A.match(kv, /Firma1/); A.match(kv, /Columna6/); A.match(kv, /Clasificado6/);
    A.match(kv, /Older week 14 rows unticked1/);
    A.equal(c.s.published(), 0, 'nothing is written before the confirmation');
    A.equal(c.s.tribune.rows().length, 2);
    await tap(c, '#confirm-go', 250);
    A.equal(c.s.published(), 1);
    A.equal(c.doc.querySelector('#sheet-result').hidden, false);
    A.equal(text(c, '#result-title'), 'Published');
    A.match(text(c, '#result-body'), /commit abcdef0/);
    A.match(text(c, '#result-body'), /https:\/\/calakmul5\.github\.io\/fourth-and-beers\/s\/14\//);
    A.equal(c.s.tribune.rows().length, 2 + 14);
  }],
  ['a refused publish shows the server\'s reasons, a busy lock shows Busy', async () => {
    const c = await load({ draft: { week: 14, option: 'A', portada: '', rows: require('./studio_rows')() } });
    await wait(c.win, () => !c.doc.querySelector('#pub-btn').disabled);
    c.s.ctx._lock.busy = true;
    await tap(c, '#pub-btn'); await tap(c, '#confirm-go', 250);
    A.equal(text(c, '#result-title'), 'Busy');
    A.equal(c.s.published(), 0);
  }],
  ['Copy brief copies and opens the chat inside the tap itself, with no server call after it', async () => {
    const c = await load({ chat: 'https://claude.ai/new' });
    const before = c.calls.length;
    c.doc.querySelector('#brief-btn').click();
    // No await between the click and these: the user activation of iOS Safari is gone after one
    A.equal(c.clip.copied.length, 1, 'copied before click() returned');
    A.match(c.clip.copied[0], /^Week 14 Tribune brief/);
    A.match(c.clip.copied[0], /Portada ladder/); A.match(c.clip.copied[0], /Columna A narrators/);
    A.deep(c.clip.opened, ['https://claude.ai/new'], 'the chat opened in the same tap');
    A.equal(c.calls.length, before, 'no server call in the tap');
    await new Promise(r => setTimeout(r, 60));
    A.equal(c.calls.length, before, 'and none after it');
    A.equal(c.clip.written.length, 0);
    A.equal(c.doc.querySelector('#sheet-copy').hidden, true);
    A.equal(text(c, '#toast'), 'Copied');
    A.equal(c.doc.querySelectorAll('textarea.clip').length, 0, 'the helper textarea is removed');
    c.doc.querySelector('#brief2-btn').click();
    A.equal(c.clip.copied.length, 2, 'the Draft tab button does the same');
    A.deep(c.errors, []);
  }],
  ['both brief buttons read Preparing brief and stay disabled until the text has arrived', async () => {
    const c = await load({ hold: ['webStudioBrief'] });
    await wait(c.win, () => c.net.held.length === 1);
    for (const id of ['#brief-btn', '#brief2-btn']) { A.equal(c.doc.querySelector(id).disabled, true, id); A.equal(text(c, id), 'Preparing brief'); }
    c.doc.querySelector('#brief-btn').click();
    A.equal(c.clip.copied.length, 0);
    c.net.held[0].run();
    await wait(c.win, () => !c.doc.querySelector('#brief-btn').disabled);
    A.equal(c.doc.querySelector('#brief2-btn').disabled, false);
    A.equal(text(c, '#brief-btn'), 'Copy brief and open Claude');
    A.equal(text(c, '#brief2-btn'), 'Copy brief');
  }],
  ['a status refresh drops the old brief and a late reply from the older refresh is ignored', async () => {
    const c = await load();
    c.net.hold.add('webStudioBrief');
    await tap(c, '#refresh', 120);
    A.equal(c.doc.querySelector('#brief-btn').disabled, true, 'the old brief is gone');
    A.equal(text(c, '#brief-btn'), 'Preparing brief');
    await tap(c, '#refresh', 120);
    A.equal(c.net.held.length, 2);
    c.net.held[0].reply('OLD BRIEF');
    await new Promise(r => setTimeout(r, 40));
    A.equal(c.doc.querySelector('#brief-btn').disabled, true, 'the older reply unlocks nothing');
    c.net.held[1].reply('NEW BRIEF');
    await new Promise(r => setTimeout(r, 40));
    c.doc.querySelector('#brief-btn').click();
    A.deep(c.clip.copied, ['NEW BRIEF']);
  }],
  ['a prefetch that fails shows Retry brief, and Retry fetches it again', async () => {
    const c = await load({ fail: ['webStudioBrief'] });
    await wait(c.win, () => text(c, '#brief-btn') === 'Retry brief');
    A.equal(text(c, '#brief2-btn'), 'Retry brief');
    A.equal(c.doc.querySelector('#brief-btn').disabled, false);
    c.net.fail.clear();
    await tap(c, '#brief-btn', 120);
    A.equal(c.clip.copied.length, 0, 'the retry tap only fetches');
    A.equal(text(c, '#brief-btn'), 'Copy brief and open Claude');
  }],
  ['facts that arrive after the wait ran out rebuild the brief with them', async () => {
    const c = await load();
    const got = [], real = c.s.ctx.webStudioBrief;
    c.s.ctx.webStudioBrief = f => { got.push(f.length); return real(f); };
    const f = c.doc.querySelector('#prev-frame');
    c.win.dispatchEvent(new c.win.MessageEvent('message', { data: { type: 'tribune-facts', empty: true, printed: [{ rule: 'nunca', titulo: 'T', texto: 'X' }] }, origin: ORIGIN, source: f.contentWindow }));
    await wait(c.win, () => got.length === 1);
    A.deep(got, [1]);
  }],
  ['facts that arrive while a brief without them is still being written are not dropped', async () => {
    const c = await load({ hold: ['webStudioBrief'] });
    await wait(c.win, () => c.net.held.length === 1);
    const f = c.doc.querySelector('#prev-frame');
    c.win.dispatchEvent(new c.win.MessageEvent('message', { data: { type: 'tribune-facts', empty: true, printed: [{ rule: 'nunca', titulo: 'T', texto: 'X' }] }, origin: ORIGIN, source: f.contentWindow }));
    c.net.held[0].reply('BARE BRIEF');
    await wait(c.win, () => c.net.held.length === 2);
    A.equal(c.doc.querySelector('#brief-btn').disabled, true, 'the bare text is never offered');
    c.net.held[1].reply('FULL BRIEF');
    await new Promise(r => setTimeout(r, 40));
    c.doc.querySelector('#brief-btn').click();
    A.deep(c.clip.copied, ['FULL BRIEF']);
  }],
  ['a late status reply from an older refresh is ignored', async () => {
    const c = await load();
    c.net.hold.add('webStudioStatus');
    await tap(c, '#refresh'); await tap(c, '#refresh');
    const st = c.s.ctx.webStudioStatus();
    c.net.held[1].reply(clone(Object.assign({}, st, { stamp: 'NEW' })));
    c.net.held[0].reply(clone(Object.assign({}, st, { stamp: 'OLD' })));
    await new Promise(r => setTimeout(r, 40));
    A.match(text(c, '#week-sub'), /NEW/);
  }],
  ['Refresh checks reloads the preview page so its facts are read again', async () => {
    const c = await load();
    const src = () => c.doc.querySelector('#prev-frame').getAttribute('src');
    const first = src();
    await new Promise(r => setTimeout(r, 5));
    await tap(c, '#refresh', 120);
    A.ok(src() && src() !== first, 'a fresh load');
  }],
  ['with no way to copy at all the sheet opens and the chat stays closed', async () => {
    const c = await load({ chat: 'https://claude.ai/new' });
    c.clip.ok = false; c.win.navigator.clipboard.writeText = undefined;
    await tap(c, '#brief-btn');
    A.equal(c.doc.querySelector('#sheet-copy').hidden, false);
    A.equal(c.doc.querySelector('#copy-open').hidden, false);
    A.equal(c.clip.opened.length, 0);
  }],
  ['when execCommand refuses, the copy goes to clipboard.writeText', async () => {
    const c = await load({ chat: 'https://claude.ai/new' });
    c.clip.ok = false;
    c.doc.querySelector('#brief-btn').click();
    A.equal(c.clip.written.length, 1, 'writeText is called inside the tap');
    A.match(c.clip.written[0], /^Week 14 Tribune brief/);
    A.equal(c.clip.opened.length, 1);
    await new Promise(r => setTimeout(r, 40));
    A.equal(c.doc.querySelector('#sheet-copy').hidden, true);
    A.equal(text(c, '#toast'), 'Copied');
  }],
  ['when both refuse, the sheet opens with the brief and its Copy button copies it', async () => {
    const c = await load();
    c.clip.ok = false; c.clip.writes = 'no';
    await tap(c, '#brief-btn');
    A.equal(c.doc.querySelector('#sheet-copy').hidden, false);
    A.match(c.doc.querySelector('#copy-text').value, /^Week 14 Tribune brief/);
    A.equal(c.doc.querySelector('#copy-open').hidden, true, 'no chat URL property, no link');
    A.equal(c.clip.opened.length, 0);
    A.match(text(c, '#sheet-copy .hint'), /press and hold/);
    c.doc.querySelector('#copy-again').click();
    A.equal(text(c, '#copy-again'), 'Copy', 'still refused: it does not claim a copy');
    c.clip.ok = true;
    c.doc.querySelector('#copy-again').click();
    A.equal(c.clip.copied.length, 1, 'copied inside the tap');
    A.match(c.clip.copied[0], /^Week 14 Tribune brief/);
    A.equal(text(c, '#copy-again'), 'Copied');
  }],
  ['Ask Claude copies and opens the chat inside its own tap', async () => {
    const c = await load({ chat: 'https://claude.ai/new', draft: { week: 14, option: 'A', portada: '', rows: require('./studio_rows')() } });
    await tap(c, '[data-tab="draft"]');
    [].filter.call(c.doc.querySelectorAll('[data-edit]'), b => /PARAGRAPH 1/.test(b.textContent))[0].click();
    const before = c.calls.length;
    c.doc.querySelector('[data-ask]').click();
    A.equal(c.clip.copied.length, 1);
    A.match(c.clip.copied[0], /^Week 14, Columna[\s\S]*Rule results:[\s\S]*My note: $/);
    A.deep(c.clip.opened, ['https://claude.ai/new']);
    A.equal(c.calls.length, before, 'no server call in the tap');
  }],
  ['Copy link after a publish copies inside its own tap', async () => {
    const c = await load({ draft: { week: 14, option: 'A', portada: '', rows: require('./studio_rows')() } });
    await wait(c.win, () => !c.doc.querySelector('#pub-btn').disabled);
    await tap(c, '#pub-btn'); await tap(c, '#confirm-go', 250);
    c.doc.querySelector('#share-copy').click();
    A.deep(c.clip.copied, ['https://calakmul5.github.io/fourth-and-beers/s/14/']);
  }],
  ['Preview frames the live page in preview mode, sends the draft after the ready message and shows the facts it gets back', async () => {
    const c = await load({ draft: { week: 14, option: 'A', portada: '', rows: require('./studio_rows')() } });
    await tap(c, '[data-tab="prev"]');
    const f = c.doc.querySelector('#prev-frame');
    A.match(f.getAttribute('src'), /^https:\/\/calakmul5\.github\.io\/fourth-and-beers\/\?preview=1&t=\d+$/);
    const sent = [];
    f.contentWindow.postMessage = (m, o) => sent.push([m, o]);
    const say = (data, origin, source) => { c.win.dispatchEvent(new c.win.MessageEvent('message', { data, origin, source })); return new Promise(r => setTimeout(r, 30)); };
    await say({ type: 'tribune-ready', week: 14 }, 'https://evil.example', f.contentWindow);
    await say({ type: 'tribune-ready', week: 14 }, ORIGIN, c.win);
    A.equal(sent.length, 0, 'wrong origin or wrong window: nothing is sent');
    await say({ type: 'tribune-ready', week: 14 }, ORIGIN, f.contentWindow);
    A.equal(sent.length, 1);
    A.equal(sent[0][1], ORIGIN, 'posted to the page origin, never *');
    A.equal(sent[0][0].type, 'tribune-draft'); A.equal(sent[0][0].week, 14);
    A.equal(sent[0][0].tribune.portada.titulo, 'Sin Vaqueros, cobran los de Dallas');
    A.equal(sent[0][0].tribune.columna.length, 6);
    A.equal(sent[0][0].tribune.firma.para, 'Rastaman');
    A.equal(sent[0][0].tribune.clasificados[3].para, 'Manolito’s winning picks', 'Para goes out as the exact call sign');
    await say({ type: 'tribune-facts', week: 14, stale: false, empty: false, printed: [{ rule: 'nunca', titulo: 'Cría cuervos', texto: 'La liga apostó.', estilo: 'nunca' }], cifra: { rule: 'nunca', titulo: 'Cría cuervos' }, dropped: [{ rule: 'llanero', por: 'Steel Man\u2019s Tus picks already shows it' }], cut: [], handCut: [] }, ORIGIN, f.contentWindow);
    A.match(text(c, '#prev-facts'), /Cría cuervos/);
    A.match(text(c, '#prev-facts'), /Left out as repeats/);
    A.match(text(c, '#prev-facts'), /llanero/);
    A.deep(c.errors, []);
  }],
  ['a live page on another week warns on top of the Preview and never feeds the brief', async () => {
    const c = await load({ draft: { week: 14, option: 'A', portada: '', rows: require('./studio_rows')() } });
    await tap(c, '[data-tab="prev"]');
    const f = c.doc.querySelector('#prev-frame'), S = c.win.__studio.S;
    f.contentWindow.postMessage = () => {};
    const say = data => { c.win.dispatchEvent(new c.win.MessageEvent('message', { data, origin: ORIGIN, source: f.contentWindow })); return new Promise(r => setTimeout(r, 30)); };
    const facts = (week, empty) => ({ type: 'tribune-facts', week, stale: week !== 14, empty, printed: [], cifra: null, dropped: [], cut: [], handCut: [] });
    await say(facts(13, false));
    A.match(text(c, '#prev-facts'), /^This preview shows week 13 standings, not week 14/);
    S.brief = null;
    await say(facts(13, true));
    c.win.__studio.loadStatus(true); await new Promise(r => setTimeout(r, 60));
    A.equal(S.brief.state, 'failed'); A.match(text(c, '#brief-btn'), /Retry brief/);
    // Retry brief loads the page again, so it can succeed once the page has caught up
    await tap(c, '#brief-btn');
    await say(facts(14, true)); await new Promise(r => setTimeout(r, 80));
    A.equal(S.brief.state, 'ready');
    await say(facts(14, false));
    A.noMatch(text(c, '#prev-facts'), /not week 14/);
  }],
  ['every color of StudioPage.html is a token in :root, light and dark, and the page asks for both schemes', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'gas', 'StudioPage.html'), 'utf8');
    A.match(html, /<meta name="color-scheme" content="light dark">/);
    const css = /<style>([\s\S]*?)<\/style>/.exec(html)[1];
    const tokens = css.replace(/:root\s*\{[^}]*\}/g, '');
    A.noMatch(tokens, /#[0-9a-fA-F]{3,8}\b/, 'no hex color outside the :root blocks');
    A.noMatch(tokens, /rgba?\(/, 'no rgb color outside the :root blocks');
    A.match(css, /@media \(prefers-color-scheme: dark\)/);
    ['--bg', '--card', '--label', '--tint', '--good', '--warn', '--crit'].forEach(t => A.match(css, new RegExp(t + ':')));
    A.noMatch(html.replace(/<style>[\s\S]*?<\/style>/, ''), /style="[^"]*#[0-9a-fA-F]{3,8}/, 'no inline hex color');
    A.deep((html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<\?!=[^?]*\?>/g, '').match(/[A-Za-z0-9_-]{40,}/g) || []).filter(x => /[A-Za-z]/.test(x)), [], 'no id, token or URL secret in the page (comment rules of dashes are not words)');
  }],
  ['touch targets are 44 px and the shell has the three tabs and the publish bar on all of them', async () => {
    const c = await load();
    const css = fs.readFileSync(path.join(__dirname, '..', 'gas', 'StudioPage.html'), 'utf8');
    A.match(css, /\.btn \{ min-height: 44px/);
    A.match(css, /nav button \{[^}]*min-height: 49px/);
    A.deep([].map.call(c.doc.querySelectorAll('nav button'), b => b.getAttribute('data-tab')), ['week', 'draft', 'prev']);
    for (const t of ['draft', 'prev', 'week']) { await tap(c, '[data-tab="' + t + '"]'); A.ok(c.doc.querySelector('.pub #pub-btn'), 'the publish bar stays on the ' + t + ' tab'); }
    A.equal(c.doc.querySelector('main #pub-btn'), null);
  }],
]);
