'use strict';
// A small stand-in for the advanced Docs service. The document is a list of characters (UTF-16 units, as the API counts
// them), each with a text style, and every line break carries its paragraph's style. Index 0 is the section break, so the
// text starts at 1. It copies the API's inheritance (new paragraphs take the style of the paragraph written into, new text
// takes the style of the text before it) and its refusals (the last line break cannot be deleted, a stale revision).
const clone = x => JSON.parse(JSON.stringify(x));

function makeDoc(title, paragraphs) {
  const chars = [];
  paragraphs.forEach(p => {
    const line = p.text + '\n';
    for (let i = 0; i < line.length; i++) {
      const c = { c: line[i], t: clone(p.textStyle || {}) };
      if (line[i] === '\n') c.p = clone(p.style || { namedStyleType: 'NORMAL_TEXT' });
      chars.push(c);
    }
  });
  const doc = { title, chars, named: {}, rev: 1, gets: 0, batches: [], fail: null };

  /** [{start, end, text, style}] */
  doc.paragraphs = () => {
    const out = [];
    let start = 1, text = '';
    chars.forEach((c, i) => {
      text += c.c;
      if (c.c === '\n') { out.push({ start, end: i + 2, text: text.slice(0, -1), style: c.p, textStyle: chars[start - 1].t }); start = i + 2; text = ''; }
    });
    return out;
  };
  doc.text = () => chars.map(c => c.c).join('');

  doc.json = () => {
    const content = [{ startIndex: 0, endIndex: 1, sectionBreak: {} }].concat(doc.paragraphs().map(p => ({
      startIndex: p.start, endIndex: p.end,
      paragraph: { paragraphStyle: clone(p.style), elements: [{ startIndex: p.start, endIndex: p.end, textRun: { content: p.text + '\n' } }] },
    })));
    const namedRanges = {};
    Object.keys(doc.named).forEach(n => { namedRanges[n] = { name: n, namedRanges: [{ name: n, ranges: [clone(doc.named[n])] }] }; });
    return { title: doc.title, revisionId: 'rev' + doc.rev, body: { content }, namedRanges };
  };

  const shift = (at, n) => {       // n > 0 characters inserted at index at
    Object.keys(doc.named).forEach(k => {
      const r = doc.named[k];
      if (at <= r.startIndex) { r.startIndex += n; r.endIndex += n; } else if (at < r.endIndex) r.endIndex += n;
    });
  };
  const apply = req => {
    const kind = Object.keys(req)[0], x = req[kind], end = chars.length + 1;
    const within = r => { if (!(r.startIndex >= 1 && r.endIndex <= end && r.startIndex < r.endIndex)) throw new Error('Invalid range ' + JSON.stringify(r) + ' for ' + kind); };
    if (kind === 'insertText') {
      const at = x.location.index;
      if (at < 1 || at >= end) throw new Error('Invalid insert index ' + at);
      let j = at - 1; while (chars[j].c !== '\n') j++;
      const pstyle = chars[j].p, tstyle = at > 1 ? chars[at - 2].t : {};
      const add = x.text.split('').map(c => c === '\n' ? { c, t: clone(tstyle), p: clone(pstyle) } : { c, t: clone(tstyle) });
      chars.splice(at - 1, 0, ...add);
      shift(at, add.length);
    } else if (kind === 'deleteContentRange') {
      const r = x.range; within(r);
      if (r.endIndex >= end) throw new Error('Cannot delete the last newline of the body');
      const n = r.endIndex - r.startIndex;
      chars.splice(r.startIndex - 1, n);
      const map = i => i <= r.startIndex ? i : i >= r.endIndex ? i - n : r.startIndex;
      Object.keys(doc.named).forEach(k => { const o = doc.named[k]; o.startIndex = map(o.startIndex); o.endIndex = map(o.endIndex); if (o.startIndex >= o.endIndex) delete doc.named[k]; });
    } else if (kind === 'deleteNamedRange') {
      delete doc.named[x.name];
    } else if (kind === 'createNamedRange') {
      within(x.range); doc.named[x.name] = clone(x.range);
    } else if (kind === 'deleteParagraphBullets') {
      within(x.range);
      doc.paragraphs().filter(p => p.start < x.range.endIndex && p.end > x.range.startIndex).forEach(p => { delete p.style.bullet; });
    } else if (kind === 'updateParagraphStyle') {
      within(x.range);
      doc.paragraphs().filter(p => p.start < x.range.endIndex && p.end > x.range.startIndex).forEach(p => {
        x.fields.split(',').forEach(f => { if (x.paragraphStyle[f] === undefined) delete p.style[f]; else p.style[f] = clone(x.paragraphStyle[f]); });
      });
    } else if (kind === 'updateTextStyle') {
      within(x.range);
      for (let i = x.range.startIndex; i < x.range.endIndex; i++) {
        x.fields.split(',').forEach(f => { if (x.textStyle[f] === undefined) delete chars[i - 1].t[f]; else chars[i - 1].t[f] = clone(x.textStyle[f]); });
      }
    } else throw new Error('Unknown request ' + kind);
  };

  doc.apply = body => {
    if (body.writeControl && body.writeControl.requiredRevisionId !== 'rev' + doc.rev) throw new Error('The required revision is not the latest');
    const before = { chars: clone(chars), named: clone(doc.named) };
    try { body.requests.forEach(apply); } catch (e) { chars.splice(0, chars.length, ...before.chars); doc.named = before.named; throw e; }
    doc.rev++;
    doc.batches.push(clone(body));
  };
  return doc;
}

/** The Docs global, over {id: doc}. doc.fail makes every call on that doc throw. */
function makeDocs(docs) {
  const get = id => { const d = docs[id]; if (!d) throw new Error('Requested entity was not found.'); if (d.fail) throw new Error(d.fail); return d; };
  return { Documents: {
    get: id => { const d = get(id); d.gets++; return d.json(); },
    batchUpdate: (body, id) => { get(id).apply(body); return {}; },
  } };
}

/** The made-up rules doc: two plain lines and a closing line, centered, italic, with a top border. */
function rulesDoc(title) {
  return makeDoc(title || 'Reglamento de mentiras', [
    { text: 'Reglamento', style: { namedStyleType: 'HEADING_1', alignment: 'CENTER' } },
    { text: 'Regla uno. Todos pagan su chela.' },
    { text: 'Fin del reglamento 🍺', style: { namedStyleType: 'NORMAL_TEXT', alignment: 'CENTER', borderTop: { width: { magnitude: 2, unit: 'PT' } }, spaceAbove: { magnitude: 20, unit: 'PT' } }, textStyle: { italic: true } },
  ]);
}

module.exports = { makeDoc, makeDocs, rulesDoc };
