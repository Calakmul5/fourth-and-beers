# Edictos del Comish (2026-12-27)

Status: commissioner request 2026-12-27. CLAUDE.md wins over this file. Ships only through `deploy.bat`, which the commissioner approves.
The repo is public: no document or workbook IDs, emails, real names or tokens in code, tests, docs or commit messages.

`mockup.html`, next to this file, is the approved look: the section at the top, the rules doc section below it. Its two edicts are samples, never publish them.

## 1. What it is

A new Tribune section. The commissioner issues edicts that change a league rule or add one. They are written in jest, and they are official: every published edict is also added to the rules Google Doc, and the section links to that doc.

Decisions:
- An edict is a Tribune row with a new Sección value, `Edicto`. Same tab, same Studio, same publish button. No new tab.
- Up to 2 edicts a week, most weeks none. With none, the section does not render.
- Numbers are Roman, run through the whole season and are never reused.
- The original rules text is never edited by code. Edicts live in their own section at the end of the doc.
- An edict is text only. It never changes `PRIZES`, strikes, standings or any computed number. An edict that changes money or scoring needs its own code change.

## 2. The row

| Column | Edicto |
|---|---|
| Semana | The week, 19 to 22 in the playoffs, like every row |
| Sección | `Edicto` |
| Para | The rule it changes, or blank for a new rule. NOT a call sign |
| Título | Headline, up to 45 characters |
| Texto | 1 to 3 sentences of up to 80 characters |
| Opción (Studio block) | Blank |

`REGLAS` in Publish.js is the closed list for Para, shared with the Studio through `studioClientSource_()`:
`La Feria`, `Premios Semanales`, `Reparto`, `Empates`, `Quiniela Regular`, `Survivor`, `Quiniela de Playoffs`. Match with `plain_`, publish the canonical spelling. The label is `Regla nueva` when blank, else `Reforma a <regla>`.

Add `Edicto` to `SECTIONS`. In `STUDIO_ORDER` and `studioPick_` it goes after Columna and before Clasificado.

## 3. Publisher (gas/Publish.js)

`readTribune_`: collect checked Edicto rows in sheet order into `tribune.edictos[] {n, regla, titulo, texto}`. Do not run Para through `resolvePara_`.

**Add the `edictos` key only when the list is not empty**, both in `tribune` and at the top level. An always-present empty array would make `sameExtra_` and `sameNumbers_` see a change and rewrite the archived Survivor EXTRA.

Ledger, top-level `edictos[] {n, week, regla, titulo, texto}`, the whole season:
1. Locked entries: everything in the previous data.json's `edictos` with `week` other than `data.week`. Copied as is, never renumbered, even if the sheet row was unticked or edited.
2. Current entries: this week's checked rows, numbered from the highest locked number plus 1. Recomputed on every publish, so a typo or a withdrawal is fixable until the week moves on.
3. No previous data.json: rebuild the locked part from the checked Edicto rows of earlier weeks, by week and then row.

`reglas`: the rules link, built from the script property `RULES_DOC_ID` as `https://docs.google.com/document/d/<id>/preview`. Published only when there are edicts in the ledger. The ID stays out of the code. It does become public through data.json, which the commissioner knows (the doc is already "anyone with the link can view").

Warnings, in Spanish, through the usual table:
- Edicto without Título or Texto: not published.
- Para not in `REGLAS`: published as `Regla nueva`, with a warning naming the row.
- More than 2 checked edicts in the week: all published, warned.
- A checked Edicto row for an earlier week that is not in the ledger: not numbered, "ponlo en la semana actual".
- Edicto row with Semana = Survivor: the EXTRA does not take edicts, ignored.
- No `RULES_DOC_ID`: the edict prints without the link, and the warning says so.

Last place: an Edicto that names the last place counts in `reviewTribune_` like any other row.

## 4. The rules doc

`syncReglas_(edictos)` runs in `publishLeaderboard_` after `commitAll_`, inside its own try/catch. A failure never blocks or undoes a publish. It adds a warning to the Estado line (`El reglamento no se actualizó: <reason>. Se reintenta en la próxima publicación.`).

- Use the advanced Docs service (`Docs.Documents.get` and `Docs.Documents.batchUpdate`): paragraph borders do not exist in DocumentApp. In `appsscript.json` enable `Docs` v1 under `dependencies.enabledAdvancedServices` and add the scope `https://www.googleapis.com/auth/documents`.
- The section is one block at the end of the doc, held by the named range `edictos-comish`. It is rendered whole from the ledger. If the ledger is empty and there is no named range, do nothing, not even open the doc.
- Skip the call when a hash of the doc ID plus the rendered section equals the script property `REGLAS_HASH`. Set the hash only after a successful write, so the daily 7am run retries a failure.
- First time: append after the last paragraph. Later: delete the named range's content, write it again in the same `batchUpdate`, recreate the named range. If the ledger goes back to empty, delete the section.
- Safety, all required:
  - `reglasPlan_(doc, edictos)` is a pure function that returns the requests. It throws if any request would touch an index before the section start.
  - Send `writeControl.requiredRevisionId` from the read, so a simultaneous hand edit makes it fail and retry later.
  - If the heading `Edictos del Comish` exists in the doc and the named range does not, refuse and warn. Never guess where the section starts.
  - After the write, read again and compare the text before the section with what it was. A difference is a loud warning that points to the doc's version history.
- Hand edits inside the section are overwritten by the next change. Say so in CLAUDE.md. Hand edits above it are the commissioner's and are never touched.

Section content, in ledger order:
1. Heading (HEADING_2): `📜 Edictos del Comish`
2. Intro: `Decretados por el Comisionado con la temporada en marcha. Si un edicto y una regla se pelean, gana el edicto.`
3. Per edict: (HEADING_3) `Edicto I. <Título>`, then `Regla nueva, semana 17` or `Reforma a Survivor, semana 17` (round name in the playoffs), then Texto.

Styles. Set every field explicitly, because appended text inherits the closing line's centered italic and top border:

| Paragraph | Style |
|---|---|
| Heading | Libre Franklin 800, bold, small caps, 15 pt, centered, space 18 above and 10 below, top border 3 pt and bottom border 1 pt #151617 with 5 pt padding, keep with next |
| Intro | Source Serif 4 italic 12 pt #3A3C3E, centered, no borders |
| Edict title | Playfair Display 900, 16 pt, #151617, left, 12 above and 2 below, keep with next |
| Edict label | Libre Franklin 700, 9.5 pt, #A3191F, left, keep with next |
| Edict text | Source Serif 4, 12 pt, #151617, left, line spacing 118, 6 below, not italic, no borders |

## 5. The page (index.html)

Section order and the "Rúbrica" line are replaced by `docs/specs/2026-12-29_edictos_first_signature/SPEC.md`.

Between the Portada section and Clasificados:

```html
<section id="edictos" hidden><div class="sec">Edictos del Comish</div><div class="edictos">
  <div id="edicts"></div>
  <div class="edfirma">Lo escribió el Comish, lo leyó el Comish y al Comish le gustó.<b>Rúbrica</b></div>
  <a class="edlink" id="reglas" rel="noopener" hidden>Leer el reglamento oficial</a>
</div></section>
```

One edict:

```html
<div class="edicto"><div class="en">Edicto I<span>Regla nueva</span></div><h3>Título</h3><p>Texto</p></div>
```

```css
/* Edictos del Comish */
.edictos{border:3px double var(--ink);padding:14px 14px 4px}
.edicto+.edicto{border-top:1px solid var(--hair);margin-top:14px;padding-top:14px}
.edicto .en{display:flex;justify-content:space-between;align-items:baseline;gap:10px;font:800 11px var(--sans);letter-spacing:.12em;text-transform:uppercase;color:var(--accent)}
.edicto .en span{font-weight:700;letter-spacing:.04em;color:var(--muted);text-align:right}
.edicto h3{font:900 25px/1.08 var(--head);margin:5px 0 6px;overflow-wrap:anywhere}
.edicto p{font:16px/1.42 var(--body);margin:0}
.edfirma{margin-top:14px;padding-top:10px;border-top:1px solid var(--rule);text-align:center;font:italic 14.5px/1.4 var(--body);color:var(--ink2);text-wrap:balance}
.edfirma b{display:block;font:400 25px/1.2 var(--black);color:var(--ink)}
.edlink{display:flex;align-items:center;justify-content:center;min-height:44px;font:700 13px var(--sans);color:var(--ink);text-underline-offset:3px}
```

- Only that edition's edicts (`tribune.edictos`), so `?ed=N` shows week N's.
- Título and Texto go through the same escape and name bolding as the other rows. `regla` is escaped.
- The link shows only when `reglas` starts with `https://docs.google.com/document/d/`. It opens in the same tab.
- `T.printed`: edicts are never cut by the last-place budget, but naming the last place spends it, like the Portada. Add them to `rows` as kind `Edicto`, so the fact engine does not repeat their names and numbers.
- `normalize` step, seed, old editions: a missing `edictos` hides the section. Hidden on `?ed=survivor`.
- Themes need no change, everything is a token.
- `previewTribune` accepts `edictos` (list of at most 5, `n` a positive integer, `regla` a string) and stays backward compatible when the key is missing.

## 6. Tribune Studio

- Parser: `Edicto` is a valid Sección, Opción must be blank.
- Lint. Blocking: `edicto_titulo` (over 45), `edicto_oraciones` (over 3 sentences, or none), `oracion_larga` applies, `edicto_regla` (Para not blank and not in `REGLAS`), `edicto_cantidad` (over 2). Em dash and semicolon already apply. Warning: `edicto_dinero` when the text has a `$` or `%` figure ("This edict states money. The page's prizes do not change by themselves.").
- An Edicto's Para skips `para_desconocido` and the name count. Names in Título and Texto count toward the 2-row cap and the last-place rule.
- A block with no Edicto row must give exactly today's lint output. `week14_lint_expected.json` does not change.
- The previous edition's edicts join the text used for the repeat checks.
- Draft tab: an "Edictos" card between Columna and Clasificados with the same row editor, only when the draft has edicts.
- `webStudioStatus` (still read only) returns `edictoNext`, the number the first edict of the target week gets. `toTribune` uses it so the preview shows the right Roman numeral.
- Publish confirm sheet: count Edicto rows, and add "Also updates the official rules doc" when there are any.
- Brief: one section, `Edictos so far`, with number, title and rule of each, and the next number. `none, next is I` when empty.

## 7. Setup, once

`setupReglas()` in Publish.js: checks `RULES_DOC_ID`, opens the doc read only, logs its title and whether the section exists, and refreshes the Sección dropdown so it offers `Edicto`. It writes nothing to the doc.

The new scope needs one approval. Until it is given, the triggers and the web app can fail, so it happens right after the deploy:
1. Script property `RULES_DOC_ID` = the ID of the commissioner's rehearsal copy of the rules.
2. Run `setupReglas` in the editor and accept the permission.
3. Open the Studio once and accept if it asks.
4. Rehearse by running `ensayoReglas()`, which writes two made-up edicts to the doc in `RULES_DOC_ID` and refuses unless the doc title starts with `PRUEBA`. It must not set `REGLAS_HASH`.
5. The commissioner looks at the copy. Then `RULES_DOC_ID` changes to the official doc.

## 8. Tests

- No edicts: data.json, the archived editions and the EXTRA are byte-identical to today's output, and Docs is never called.
- Numbering: I and II in week 17, III in week 18. Republish week 18 with a fixed typo, still III. Untick it, gone. Untick a week 17 row in week 18, II stands. No previous data.json, the same numbers.
- Roman numerals 1 to 40, one helper in Publish.js and the same in the page, with a test that they agree.
- `reglasPlan_`: first append, replace, removal, an unchanged hash makes no call, refusal when the heading has no named range, no request before the section start, inherited style fully reset. Fixture: a small made-up doc JSON ending in a centered italic paragraph with a top border.
- A Docs failure leaves the publish `published`, with the warning, and no hash.
- Lint: one test per new rule, plus week 14 unchanged.
- Page: section hidden with none, order, link rules, escaping of HTML in Título, 320 px and 390 px with no side scroll, never cut by the last-place budget, preview with and without `edictos`.
- `webStudioStatus` still makes no writes.

## 9. Docs and versions

- CLAUDE.md: Sección list and row meaning, `edictos` and `reglas` in the data.json fields, the ledger rule, the doc sync and its safety rules, `RULES_DOC_ID` and `REGLAS_HASH`, the new scope, and the "Weekly Tribune batch" bullet (row order: Edictos after Columna and before Clasificado).
- Architecture doc: the section, the Docs flow, the new properties and the scope.
- Bump index.html, Publish.js, Studio.js, StudioPage.html and the architecture doc: minor on v, minor on c where text was added.
