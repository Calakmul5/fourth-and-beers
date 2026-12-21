# Tribune Studio and skill: loose ends (2026-12-21)

The skill audit before the first live run (week 15) passed. These items close everything still open from the Studio build and the skill contract. Close them in one change. Nothing here is urgent enough to block the live run.

## What changed in this branch
- `SKILL.md` now matches the saved chat skill after the audit: a `gracias` Edición mode, playoff briefs read "Week 19" to "Week 22", the week 14 sample is a format reference only, and in a tie week every Portada deck (P2 and P3 too) says "en el desempate".
- `brief14_real.txt`: the brief the Studio generated from the live week 14 data (real, already public data: call signs and points).
- `block14_realbrief.csv`: the block the skill produced from that brief after its self-check. Expected: parses with 29 rows. Lint with the lead Portada for A, B and C gives no finding (A 151 words and 10 names, B 159 and 10, C 152 and 11, max 2 rows, last place Steel Man in 0 rows). With P2 or P3 picked, the one finding is the `empate_sin_desempate` warning. That warning is correct app behavior, and the skill now writes "en el desempate" on every deck, so no app change is needed.

## To do
1. **CLAUDE.md, "Weekly Tribune batch":** add `gracias` to the Edición modes (normal, gracias, muertos-previa or muertos), and say playoff briefs read "Week 19" to "Week 22". Publish.js already accepts gracias in `THEMES_KNOWN`.
2. **Brief vs skill:** confirm `studioBrief_` titles playoff weeks "Week 19" to "Week 22" (never a round name), as the skill now says. If it does not, change the app.
3. **Fixtures and tests:** add `brief14_real.txt` and `block14_realbrief.csv` to `test/fixtures/`, with a test that the block parses and lints as described above, including the P2 and P3 tie warning. Add a test that `studioBrief_` on the week 14 fixture reproduces `brief14_real.txt` line for line, so the skill's input format cannot drift without a failing test.
4. **README items 1 to 7** in this folder: confirm each is closed in your last report. List any that is not, with what is left.
5. **Branches:** `spec/tribune-studio` is still on the remote. Run the housekeeping rule on it and on this branch once main has their files.
6. **Roadmap in CLAUDE.md:** add nothing for this work once it is closed. If anything stays open, add one Roadmap line for it.
