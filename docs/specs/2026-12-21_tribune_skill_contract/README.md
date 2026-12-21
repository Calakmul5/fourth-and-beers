# Tribune skill contract check (2026-12-21)

The chat skill `tribune-semanal` was rewritten to the input/output contract Claude Code wrote after the Studio deploy.
This folder lets you check that the skill and the deployed Studio agree, both ways. Nothing here deploys.

| File | What it is |
|---|---|
| `SKILL.md` | The rewritten skill, as proposed in chat. Steps 1 and 2 are its input, 6 its self-check, 7 its output. |
| `brief15_madeup.txt` | The brief the skill was tested against. **Made up**, not real data. It follows the section list in the contract, written by hand, not by the app. |
| `block15_madeup.csv` | What the skill produced from that brief: header row, six columns, Columnas A, B and C, Portadas P2 and P3. |
| `check_block.js` | The chat-side self-check. Run from the repo root: `node docs/specs/2026-12-21_tribune_skill_contract/check_block.js <block.csv> "<last place call signs, separated by pipes>"`. It reads the NAMES block from `gas/Publish.js` and the call signs and apodos from `data.json`. On `test/fixtures/week14_block.csv` (with a header added) it gives 172 words, 10 names, 2 max rows, SE COMPRA warned, the same as `week14_lint_expected.json`. |

## What to verify

1. **Parser.** The Studio's block parser imports `block15_madeup.csv` with no error: the header row, the six columns, Opción `A`, `B`, `C`, `P2`, `P3`, curly apostrophes in Para, doubled quotes inside text.
2. **Lint.** `studioLint_` on that block, for each of A, B and C with the lead Portada, reports no blocking finding and no warning. Compare its counts with `check_block.js` (A 159 words and 11 names, B 158 and 11, C 154 and 10, 2 max rows, last place Steel Man in 0 rows). Any difference is a mismatch to report, with which side is right per SPEC.md section 4.
3. **Brief.** The brief the app actually generates (`Copy brief`, SPEC.md section 7) against the skill's step 1: the section titles and order, whether it carries a call-sign list (the skill falls back to `data.json` when it does not), the Winner, First place and Last place lines, the "Columna A narrators" list with the last four narrators, the automatic facts, the last carne asada, Notes, and how a playoff week reads. Paste one real generated brief (any week) into the report.
4. **Rules the skill assumes the app enforces.** Check each against `studioLint_` and say which differ:
   - Para: an exact call sign, a comma separated list of them, or `Todos`. Blank allowed on Columna rows, a character's Firma and the Portada. Is `Todos` accepted?
   - Every sentence at most 80 characters in every section, Portada deck included. Sentence end: `.`, `!` or `?` followed by a space.
   - Columna 5 or 6 rows per option, at most 3 sentences each, 150 to 180 words. Clasificados 4 to 6 with a Para.
   - No participant in more than 2 rows, last place in at most 1 row: counted per picked option with the lead Portada, or across the whole block including the P2 and P3 rows? The skill assumes per picked option.
   - No em dash, no semicolon anywhere (blocking).
   - No albur in a row that names Andrea’s Picks or Juan1768: the block has no estilo column, so the app cannot check it today (SPEC.md section 9). Confirm.
   - Edición theme keys accepted: the skill writes `muertos` or `gracias`.
   - Semana: the week number only, playoffs 19 to 22. The publisher also accepts round names: does the Studio?
5. **Ask Claude and a second paste.** The skill sends the whole block again after a rewrite, assuming a new paste replaces the week's draft (after the "Replace the week N draft?" prompt). Confirm that is how the app behaves, or say what it expects instead.
6. **Regression fixture.** Add `block15_madeup.csv` as a parser and lint fixture (the expected result is all green), so a future lint change that would reject the skill's normal output fails a test.

7. **CLAUDE.md.** The "Weekly Tribune batch" rule still says the chat reads data.json and the last four editions for numbers and drafts a CSV file. The skill now takes every number from the brief, reads the repo only for names and past copy, and always sends a header row with Opción. Bring that bullet in line with `SKILL.md` steps 1, 2 and 7, or report why not.

Where things live on main: server `gas/Studio.js` (`webStudioStatus`, `webStudioPublish`, `studioClientSource_` with the shared parser, lint and NAMES), page `gas/StudioPage.html`, tests `test/studio.test.js`, `test/studio_app.test.js`, `test/studio_page.test.js`, fixtures `test/fixtures/week14_block.csv` and `week14_lint_expected.json`, spec `docs/specs/2026-12-20_tribune_studio/SPEC.md` (or wherever this change moved it).

## Report

One table: item, what the skill does, what the app does, match or mismatch, and which side should change. Fix nothing in the app where the skill is wrong, report it so the skill is changed in chat. Fix the app only where it breaks SPEC.md, through the normal test and deploy path.
