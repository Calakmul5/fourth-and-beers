# Publish retry and stale preview (2026-12-29)

Status: written for the commissioner's bug report of 2026-12-29. CLAUDE.md wins over this file. Ships only through `deploy.bat`, which the commissioner approves.
The repo is public: no IDs, emails, real names or tokens in code, tests, docs or commit messages.

`change.patch`, next to this file, holds the code and tests, made on main at 4591149. All 12 test scripts passed with it.

The shipped code went further than this file and `change.patch` after review: single-try reads inside a write retry, a last check for a landed commit, a reworded warning and a Retry brief that reloads the preview. CLAUDE.md describes what runs.

## 1. The bug

The week 16 publish of 2026-12-29 08:36 wrote `editions/semana-16.json`. GitHub then answered 500 to the write of `editions/index.json`, and the publisher stopped before `data.json`. The live page stayed on week 15.
The Studio preview loads the live `data.json`, so it drew the week 16 draft over the week 15 standings, and the brief carried week 15 automatic facts. The only hint was a line at the bottom of the Preview tab.

## 2. Publish.js

- `ghRetry_`: up to four tries, with pauses of 2, 5 and 10 seconds, on a 429, a 5xx or a network exception. Reads and writes both use it. Any other answer returns at once, so a 409 still fails loudly.
- `writeFile_` reads the file again before each new try. If the file already holds our text, the commit landed and counts as done. If its sha changed to something else, the write stops with an error. It never writes over another change.

## 3. StudioPage.html

- Preview tab: when the page is on another week, a warning opens the facts panel, names both weeks and says how to fix it. It replaces the line at the bottom.
- Brief: facts from another week never go into it. The button reads `Retry brief` and a toast gives the reason. After Publicar, Refresh loads the page again.

## 4. What does not change

The order of the commits (edition, index, data.json), the data.json contract, `index.html`, `Studio.js`, the nine checks and the locks.

## 5. Tests, in the patch

- `publish.test.js`: a 500 before the commit, a 500 after the commit landed (not repeated), and four failures in a row (error status).
- `studio_app.test.js`: the warning on top, the blocked brief, and no warning when the weeks match.

## 6. Docs and versions

- CLAUDE.md: the retry rule in the publisher notes, the stale rule in the Tribune Studio bullet.
- `docs/LEADERBOARD_ARCHITECTURE.html`: the same two facts where it covers `commitAll_` and the preview.
- Bump, from whatever main has: Publish.js to v3.8.2 (c stays), StudioPage.html to v1.1.1 c1.1.1, and the architecture doc by one bug step. index.html, Studio.js and Code.js keep theirs.
