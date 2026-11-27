# Rules for every build lane

You are one of eight agents building Lantern Hour in parallel, all in ONE shared git worktree:
`/Users/nolanconnolly/gallery-game/.claude/worktrees/game-v1` (branch `game-v1`).
Read `docs/ARCHITECTURE.md` first, then your lane file in this folder, then `prototypes/memory-walk.html` if your lane touches looks, sound, the hand or the player (it is the approved art and feel reference; reuse its code freely).

## Files

- Edit only the files your lane owns (table in `docs/ARCHITECTURE.md`). Other lanes are editing theirs at the same time.
- Need a change in a file you do not own (`src/main.js`, `src/world/blocks.js`, `src/core/*`, `src/render/shared.js`, another lane's module)? Stop and ask the orchestrator: name the file and the exact change. Do not work around it by duplicating the code.
- Never modify `docs/`, `prototypes/`, `vendor/`.

## Git in a shared worktree

- Commit only your own paths, and commit as you go (one logical change per commit, tests in the same commit):
  `git add <your paths> && git commit -m "<message>" -- <your paths>`
- If git reports `index.lock` exists, wait 3 seconds and retry (another lane is committing). Never delete the lock file.
- Never run `git add -A`, `git add .`, `git commit -a`, `git stash`, `git reset`, `git checkout`, `git restore`, `git rebase`, `git merge`, or anything that rewrites history or touches other lanes' files.
- Commit messages: imperative subject that says why, no "WIP", no co-author or agent-name lines.

## Running things

- Your local server port is in your lane file. Smoke test: `node tests/smoke.mjs --lane <X> --port <port> --out <absolute dir>` (add `--eval <file>` to script the page). It manages the heavy slot itself. Never launch headless Chrome any other way, and never run two at once.
- Put screenshots and scratch output under `/private/tmp/claude-501/gallery-<lane>/`.
- Pure-logic tests go in `tests/<your-lane-prefix>*.test.js` and run with `node --test 'tests/*.test.js'`.
- Never change the Mac's system volume. Headless Chrome is launched muted.

## Quality bar

- The game must keep booting with your module in place: no `[boot] lane <you>` stub-fallback lines in the smoke output.
- Text the player sees: no em dash, warm plain wording, the vocabulary in `docs/ARCHITECTURE.md` ("Language").
- UI: no coloured strip on one edge of a card or row. Use `--paper`, `--ink`, `--font-hand`, `--font-body` from `styles/base.css`; never hard-code paper or ink colours (they change at night).
- Performance: the whole game must hold 60 fps on a MacBook Air M4 at 1280 x 800. Keep per-frame work in your lane cheap and say in your report how long it takes.
- When you see a bug or an ugly detail in your area, fix it; outside your area, report it to the orchestrator.

## Getting stuck

If you are stuck, hit an ambiguous decision, or need something from another lane, do NOT guess. Stop and return a short, specific question to the orchestrator, then wait.

## Finishing

1. All your work committed; `git status --porcelain -- <your paths>` is empty.
2. Write `.claude/lane-reports/<lane-letter>.md` (format in the Overseer manual: task, files touched, key decisions, dead ends, gotchas, useful for) and commit it.
3. Your final message: what works, what does not, the smoke-test numbers (boot ms, fps), and the absolute paths of your best screenshots.
