# Tribune Studio, a phone web app for the Tribune (2026-12-20)

Status: commissioner decision 2026-12-20. Mockups approved on the claude.ai canvas "Tribune Studio phone app".
CLAUDE.md wins over this file. Nothing here deploys: every change ships through `deploy.bat`, which the commissioner approves.
The repo is public: no workbook IDs, emails, real names or tokens in code, tests, docs or commit messages.

Files next to this one:

| File | What it is |
|---|---|
| `mockups/Week-blocked.dc.html` | Week screen, publish locked (week 15 before MNF). The markup is the layout, `renderVals()` holds the sample data. |
| `mockups/Week-ready.dc.html` | Week screen, all checks green, the confirm sheet. |
| `mockups/Draft.dc.html` | The draft editor: Columna A/B/C switch, counters, row editor, clasificados with chips. |
| `mockups/Preview.dc.html` | The live page with the draft, and the automatic facts it prints. |
| `week14_block.csv` | The real week 14 Tribune rows in the paste-block format (section 3). Test input. |
| `week14_lint_expected.json` | What the lint must report for that block against the week 14 data.json. Test oracle. Names counted with the NAMES block. |

Move the mockups to `docs/mockups/studio/` and the two fixtures to `test/fixtures/` in this change.

## 1. What it is

A phone web app, served by the Apps Script project bound to the participants workbook (same project as Publish.js and Code.js), to
check that a week is ready, take Claude's Tribune draft, fine-tune it, preview it on the real page and publish it.
Claude keeps writing the copy in chat. The app never calls a model. The commissioner keeps pasting the Yahoo tables into the sheets.

Decisions (2026-12-20):
- Writer: chat. No Claude API.
- Handoff: the commissioner pastes Claude's block into the app. The app writes the Tribune tab. Claude never writes to a Sheet.
- Home: its own web app in this repo's Apps Script project, same look as the model's phone web app (iOS look, light and dark).
- Publish button: locked until every check in section 2 is green.

UI language: English, like the model app. Copy stays in Spanish.

## 2. The checks (Week tab)

`webStudioStatus()` returns the target week and nine checks, each `{key, group, state: ok|open|wait, title, detail, steps[]}`.
**Read only**: no cell, property or GitHub write in the call (prove it with a write spy, like the model's `webStatus`).

Target week: the most recent NFL calendar week whose first game has kicked off (reuse the calendar Publish.js already uses to
stamp `survivorOut`: week 1 opens Wed 2026-09-09). Playoff weeks (19 to 22) read Playoffs_Board and Playoffs_Picks instead of
PickEm_Board and Picks_Board.

| # | Group | Check | Green when |
|---|---|---|---|
| 1 | Pick'em | Weekly Performance, week N | PickEm_Board has a week N score for every player, and totals with the worst week dropped match Yahoo's Total. |
| 2 | Pick'em | Week winner marked | Week N has a green-font winner who scored the top score. A tie at the top is a note, not a fail (copy says "en el desempate"). |
| 3 | Pick'em | Group Picks, all players | Picks for week N for every player in PickEm_Board. |
| 4 | Pick'em | Results settled, scores add up | Every game of week N has F, U or P, and each player's correct confidence equals their Yahoo score. Reuse the solver: when games are open, `detail` lists them and what Picks_Log needs. |
| 5 | Games | Every week N game final | The model's Scores tab has every week N game final. `wait` until then. |
| 6 | Survivor | Survivor settled | `survivor.decidedWeek` set (green, "Decided in week X. <champion> won."), or Field strikes match Survivor_Grid settled against Scores through week N and every alive entrant has a week N pick. |
| 7 | Tribune | Last four editions archived | `editions/semana-NN.json` exists for the four weeks before N (weeks 5 and up). |
| 8 | Tribune | Draft pasted, Columna picked | A stored draft for week N with a Portada and one picked Columna option with its Firma. |
| 9 | Tribune | Copy passes the blocking checks | Lint (section 4) reports no blocking finding on the picked option. |

States: `ok` green, `wait` orange (the week is not over yet), `open` gray (something to do). Each non-green check carries the fix
steps from the tribune-semanal skill's BLOCK table, in the commissioner's order: PickEm_Board, Picks_Board, Picks_Log, Publicar.

Checks 1 to 7 are the same tests as the skill's preflight (`preflight.py`), ported to a pure JS function, e.g.
`studioChecks_(data, ctx)`, where `data` is what `buildData_` would produce and `ctx` holds Scores, Field, Survivor_Grid and the
edition index. Reuse the existing readers. Do not build or commit data.json in this call.

Summary card: "N/9", "Ready to publish" or "Not ready to publish" plus one line on the first open item.

## 3. The paste block and the draft

Claude's round-1 output becomes one block the commissioner copies from chat and pastes in the app (Draft tab, "Paste block").
CSV, comma separated, every field quoted, UTF-8, optional BOM, header row optional and ignored if it starts with `Semana`:

`Semana, Sección, Para, Título, Texto, Opción`

- Sección: Edición, Portada, Firma, Columna, Clasificado, Dato (exactly the publisher's `SECTIONS`).
- Opción: `A`, `B` or `C` on Firma and Columna rows. Blank on shared rows. On Portada rows: blank is the lead, `P2`, `P3` are the
  alternative portadas the app offers as a swap.
- Rows for another week: rejected with a message naming the week.
- Parse with the same CSV rules as the skill's engine.js (quotes, doubled quotes, CRLF).

Storage: the draft lives in `PropertiesService.getUserProperties()`, one key per week (`studio.draft.NN`), chunked under the 9 KB value
limit, holding the parsed rows, the picked option, the picked portada and the commissioner's edits. A new paste for the same week
asks first ("Replace the week N draft?"). Nothing is written to a sheet until Publish.

## 4. Lint (Draft tab)

A pure function, e.g. `studioLint_(rows, option, data, editions)`, run in the page on every edit and again on the server at publish.
Findings are `{rule, level: block|warn, row, text}`. Names come from the NAMES block (call signs plus apodos, as the page bolds them).

Blocking:
- A Para entry that is not a call sign in data.json.
- Portada headline over 45 characters, deck over 90. Any Columna or Clasificado sentence over 80. Calaverita line over 34.
- Columna: not 5 or 6 rows, a paragraph over 3 sentences, total words outside 150 to 180.
- Clasificados: fewer than 4 or more than 6. Empty Para.
- Any participant named in more than 2 rows (Firma rows count).
- Last place (all tied for last, golf rule) named in more than 1 row.
- No Portada, or no Firma for the picked option.
- An em dash or a semicolon anywhere.
- Andrea's Picks or Juan1768 in a row whose estilo is albur (only when the block carries estilo, see section 9).

Warning only:
- Clasificado Título not one of SE VENDE, SE RENTA, SE BUSCA, SE REGALA, SE TRASPASA, Q.E.P.D.
- More than 2 figures in a Columna or 1 in a Clasificado (digits inside call signs and apodos do not count, Cyber70 is a name).
- A spread-looking number (`3.5`, `-7`, `+2.5`).
- "raya" or "rayas" in Survivor context.
- Distinct names outside 10 to 12.
- KinkyKing's carne asada named in the last edition.
- A tie at the top with no "desempate" in the Portada deck.

Expected for the week 14 fixture: `week14_lint_expected.json` (172 words, 10 names, Rastaman in 2 rows, last place Steel Man in 0
rows, one warning: SE COMPRA). The tests assert the whole object.

## 5. Preview (Preview tab)

The real page renders the draft, so the preview and the automatic facts come from the shipped engine, never a copy of it.

index.html gains a preview mode:
- `?preview=1` loads data.json as usual, then waits for `postMessage({type: 'tribune-draft', tribune})` from the parent. It accepts
  messages only from the Apps Script web app origins (`*.googleusercontent.com`, `script.google.com`), validates the shape, and
  renders with `tribune` replacing data.json's. Nothing persists.
- It answers the parent with `{type: 'tribune-facts', printed, cifra, dropped, cut}` from the same `T.plan(M)` the skill's engine.js uses.
- No GoatCounter count in preview mode. No share meta changes.
- Text from the draft is escaped like every Tribune row today.

The app shows the page in an iframe (HtmlService `XFrameOptionsMode` and sandbox as needed), the six printed facts with their
style, la cifra, and the facts left out as repeats. A fact a draft row knocked out shows in orange with that row.

## 6. Publish

`webStudioPublish(week, option, portada)`:
1. Runs `webStudioStatus()` and `studioLint_` again on the server. Any non-green check or blocking finding: refuse with the reason.
2. Takes the script lock the publisher uses.
3. In the Tribune tab, unticks Publicar on existing rows for that week (does not delete them), then appends the picked rows in page
   order (Edición, Portada, Firma, Columna, Clasificado, Dato), Publicar ticked. Columns as `TRIBUNE_HEADER`, Opción is not written.
4. Calls `publishManual()` and returns its `{status, week, commitSha, updatedAt, message}` plus the share link
   `https://calakmul5.github.io/fourth-and-beers/s/NN/`.

A script write does not fire the installable onEdit trigger, which is why step 4 calls the publisher itself. The confirm sheet
(mockup 2) shows the counts before anything is written: rows written by Sección, older rows unticked, then Publicar.

## 7. The Brief (Week tab)

"Copy brief and open Claude", enabled when checks 1 to 7 are green. Plain text for the chat, in this order:
- Week N, winner, new first and last place if they changed.
- The portada ladder angles (port the skill's `portada.py` to JS: levels 1 to 6 with the numbers).
- Columna A narrator candidates by the skill's order, with the narrators of the last four editions (from their Firma Para).
- The six automatic facts the page prints with no hand rows (from the preview iframe).
- Last week KinkyKing's carne asada was named, if found in the last four editions.
- The preflight notes (ties, earlier weeks with blank results).
Then opens the claude.ai project URL stored in a script property `STUDIO_CHAT_URL` (not in code).

## 8. The app shell

- Served by `doGet` in a new `gas/Studio.js` with `gas/Studio.html` (one self-contained HtmlService page). Code.js keeps the
  Publicar button. Web app: execute as me, access only myself.
- Three tabs: Week, Draft, Preview. The publish bar sits above the tab bar on all three: locked (gray, lock glyph, "N checks open")
  or live (blue, "Publicar semana N").
- Look: copy the model phone app's tokens (the mockups use its dark values; build light and dark, `color-scheme: light dark`, every
  color a token in `:root`). Touch targets 44 px. iOS Safari home-screen friendly.
- Server calls: `webStudioStatus`, `webStudioDraft` (get), `webStudioSaveDraft`, `webStudioPublish`. Lint and parsing run in the page.

## 9. Not now

- Estilo and albur key word columns in the block (the albur guard and the key-word repeat check need them). Add when the skill emits them.
- Editing Survivor EXTRA editions in the app.
- Any model call.

## 10. Tests, versions, docs

- Regression tests (mock GAS + jsdom, the existing harness):
  - `studioChecks_` on the week 5 and week 14 fixtures: all green; with a week missing from PickEm_Board, Group Picks or Scores:
    the right check open or wait with its steps. Survivor decided: check 6 green.
  - `webStudioStatus()` makes no writes (write spy).
  - Block parser on `week14_block.csv` with and without BOM and header. A row for another week is refused.
  - `studioLint_` on `week14_block.csv` equals `week14_lint_expected.json`. One test per blocking rule.
  - `webStudioPublish`: refuses with a red check; on green writes the rows in page order, unticks old ones, calls `publishManual` once.
  - index.html preview mode: ignores messages from other origins, renders the draft, posts facts back, does not count the visit.
- Versions: bump index.html, Publish.js and the architecture doc. New Studio.js and Studio.html carry their own `v c` pair from v1.0.0 c1.0.0.
  CLAUDE.md "Current versions" updated.
- Architecture doc: the web app, its four server calls, the draft in user properties, the preview message flow.
- CLAUDE.md: the Studio in Layout and How it runs, and the weekly routine updated (Studio replaces the CSV step).
- Subagents: `spec-reviewer` on the whole diff, `page-qa` (index.html changes), `fact-auditor` (the preview reuses the engine).
- After deploy: the web app needs a deployment. Use `clasp deploy` with a fixed deployment id if clasp allows it on this project,
  otherwise give the commissioner the Manage deployments steps once.
