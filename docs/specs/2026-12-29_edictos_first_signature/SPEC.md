# Edictos first, and signed (2026-12-29)

Status: approved by the commissioner on 2026-12-29. CLAUDE.md wins over this file. Ships only through `deploy.bat`, which the commissioner approves.
The repo is public: no IDs, emails, real names, tokens or unpublished Tribune copy in code, tests, docs or commit messages.

Files next to this one:
- `mockup.png`: the approved look at 390 px, with sample text.
- `change.patch`: the code and test change, made on main at cd9c5a4. The full suite passed with it (12 of 12 scripts). It holds the drawn signature, so nothing has to be redrawn.

This replaces the section order and the "Rúbrica" line of `docs/specs/2026-12-27_edictos_del_comish/SPEC.md`, section 5. Everything else there stands.

## 1. What changes, index.html only

1. **Order.** `<section id="edictos">` moves to right before `<section id="portada">`, so an edict opens the edition, below the name selector. With no edicts the section stays hidden and the Portada opens the page, as today.
2. **Closing line**, in three fixed lines with `<br>`:
   - Lo escribió el Comish,
   - lo leyó el Comish
   - y al Comish le gustó.
3. **Signature.** `<b>Rúbrica</b>` goes away. In its place an inline SVG, class `edsig`, `role="img"`, `aria-label="The Comish"`: outlined paths, no font to load. Ink color is a new token in `:root`, `--tinta:#1D3F8A`, because `check_palette.js` allows no hex outside `:root`.
4. **Subline** under the signature, class `edsub`: `Que se publique, que se cumpla y ahora destápate otra.` (text changed by the commissioner on 2026-12-29)
5. The `.edfirma b` rule is removed, nothing uses it.

The link to the official rules stays last in the box.

## 2. What does not change

- `Publish.js`, `Studio.js`, `StudioPage.html`, the data.json contract, the edict ledger and the rules doc sync.
- The row order in the paste block and in `STUDIO_ORDER`: Edicto still goes after Columna and before Clasificado. Only the page order changes.
- The last-place budget: edicts are never cut, naming the last place spends it.
- The section stays hidden on `?ed=survivor`. Archived editions (`?ed=N`) use the same page, so their edicts also come first.

## 3. Tests, in the patch

- `test/edictos.test.js`: the order case now expects `edictos` first and `portada` second. A new case checks the three lines, the signature, the subline and that "Rúbrica" is gone.
- By eye or with `page-qa`: 320 px and 390 px with no side scroll, with and without edicts, and the gracias and muertos themes.

## 4. Docs and versions

- CLAUDE.md: wherever it says the section sits between the Portada and Clasificados, it now opens the page. Add `--tinta` if the tokens are listed.
- `docs/LEADERBOARD_ARCHITECTURE.html`: the `page` and `edictos` sections, same correction.
- The 2026-12-27 SPEC: one line at the top of section 5 that points here.
- Bump index.html (minor on v and c) and the architecture doc. The other files keep their versions.
