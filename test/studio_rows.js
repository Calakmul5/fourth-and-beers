'use strict';
// The rows of the real week 14 block (test/fixtures/week14_block.csv), parsed by the Studio's own parser.
const fs = require('fs');
const path = require('path');
const { makeWorkbook, makeGithub, loadPublisher } = require('./mock_gas');

module.exports = function rows() {
  const ctx = loadPublisher({ participants: makeWorkbook('p', []), model: makeWorkbook('m', []), github: makeGithub(null) });
  const r = ctx.studioParseBlock_(fs.readFileSync(path.join(__dirname, 'fixtures', 'week14_block.csv'), 'utf8'), 14);
  if (!r.ok) throw new Error(r.error);
  return JSON.parse(JSON.stringify(r.rows));
};
