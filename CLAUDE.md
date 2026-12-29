# wwwad-walk

The walking library for World-wide WAD sites whose visitors go on foot.
One file, `wwwad-walk.js`; the comment at its top says what a site gives
it and what it gives back. The project's design decisions are recorded
in `DESIGN.md` of the `world-wide-wad` repository (decision 16 is
why walking is shared and rendering is not).

## State of the repo

- Begun on 12 December 2026: `wwwad-walk.js` was moved here, with its
  history, from `walk/` in `world-wide-wad`. Giles chose a repository of
  its own over putting it in `wwwad-core`, because core must not assume
  how visitors move (Nerathis swims), and over a general "utils"
  repository, which would collect whatever had no other home.
- `test/tools/`: browser tests for a site that walks (`prod.cjs`,
  `live.cjs`, `presence.cjs`, `portal.cjs`), here since 14 December 2026;
  before that each walking site had a copy. They run from a site's
  folder, read its `test/site.cjs`, and are built on
  `wwwad-core/test/tools/`, which they find in the site's `node_modules`:
  so they cannot be run from this repository, and `npm test` here does
  not touch them. `docs/TESTING.md` lists what they need of a page.
  **That list is an interface**: change the note with any change to what
  a tool touches, and try the change in each walking site before
  pinning. The library itself still has no dependency and no network.
- `test/walk.test.cjs`: the body and its collisions, the keys and the
  Places menu, in a small invented world, in Node, with a stand-in for
  the few things of a page the library touches. It does not cover touch,
  the mouse or full screen, nor how walking feels. The
  sites' own walking routes and browser tests are still the real check:
  after a change here, run them in a site before pinning it to the new
  commit.
- **The keys** (Giles, 29 December 2026, at a visitor's asking): W, A,
  S and D walk, and the four arrow keys look, as dragging does. Until
  then the up and down arrows walked. The hint a visitor is shown
  says so.

## Commands

```
npm test
```

## Rules for working here

- **No network and no three.js.** The camera it is handed needs only
  `position.set` and `rotation.set`. Presence and chat are
  `wwwad-core`'s; this file must work on a page that has neither.
- **Nothing about any one site.** What is solid, what the ground is,
  where the water is and what the places are come from the site.
- **A change here changes how every walking site feels.** Speeds, the
  step height, the drop and the camera's bob are defaults a site may
  override; changing a default is a design decision for Giles.
- Phones matter as much as desktops. The comment about iPhones and
  touch events in `bindInput` records a fault a visitor found; do not
  undo it.

## Owner preferences

- Giles reviews design decisions.
- Say what a claim rests on: read in the source, shown by a test, or
  only plausible.
- Commit or push only when asked. Commit directly to `main`.
