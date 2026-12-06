# Ring Studio for Atlas VTT

An Obsidian plugin (id `ring-studio-atlas-vtt`) that bakes Atlas VTT token images with a ring, a background and a pop-out subject. Read `docs/design.md` before changing behaviour; decisions are in `docs/adr/`.

- Every reach into Atlas (DOM names, internals) lives in `src/atlas/`. `npm test` fails on one outside it (`src/reach-boundary.test.ts`).
- Prefer Atlas' official API where it has a call for the job.
- `npm test` runs the unit tests; `npm run build` type-checks and builds `main.js`.

## Checking a change in Obsidian

The test vault (`../test-vault`, stock Atlas, this repo linked in as `.obsidian/plugins/ring-studio-atlas-vtt`) runs in the owner's Obsidian. Drive it with the Obsidian CLI; every command takes `vault=test-vault`.

1. Before reloading, check no Ring Studio or token creator is open: `obsidian vault=test-vault eval code="!!document.querySelector('.atlas-token-creator, .ring-studio')"`. If one is, ask the owner.
2. `npm run reload`: type-checks, builds and reloads the plugin.
3. Exercise the change with `obsidian vault=test-vault eval code="(async()=>{ …; return result })()"` (an expression; top-level `return` is a syntax error).
4. Screenshots: `npm run shot -- <absolute path>.png` brings Obsidian to the front, takes the shot and gives focus back. Look at it before any scripted click: the owner may be using Obsidian.

Public screenshots show only Atlas' starter tokens, the Atlas ring, the plain band and `docs/example-ring-set/`. Never third-party ring sets.

## Where planning lives

Issues, milestones, plans and decisions for this plugin live in the private repository `v3rt1go/tabletop-suite` (local `../atlas-extensions`, start at `docs/HANDOFF.md`). File issues there: `gh … -R v3rt1go/tabletop-suite`, never on this repository. Commit here as you work; push this repository only when publishing a release.
