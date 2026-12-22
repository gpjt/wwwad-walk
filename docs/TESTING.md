# Testing a site whose visitors walk

The tools in `test/tools/` here check a walking site in a real browser:
its controls, two visitors seeing each other, and its portals. They are
built on `wwwad-core`'s tools (`docs/TESTING.md` there, which says what
every site needs and what every page must provide). A site that depends
on both libraries runs these from `node_modules`. This note is what they
are and what else they need of a page.

Written on 14 December 2026, when the tools were drawn out of the three
walking sites, each of which had a copy. The lists below were made by
reading what the tools touch.

This repository's own test (`npm test`) is a different thing: the
library's logic in Node, with no browser. Nothing here runs the tools
below by itself, since that takes a site; they are exercised by the
sites that use them.

## The tools

Run from the site's folder, usually as npm scripts.

| Tool | What it does |
|---|---|
| `node node_modules/wwwad-walk/test/tools/prod.cjs [desktop\|touch]` | The page as published (core's checks), with real input between them: keys, the mouse, the touch joystick, the Full screen button. |
| `node node_modules/wwwad-walk/test/tools/live.cjs [desktop\|touch]` | The page running its own frame loop: walking by keys and by joystick, turning by drag, a jump from the Places menu. Also that `place.json` lists the page's places, each at the height the page puts it (since 18 December 2026: until then only the two slow tools below checked it). |
| `node node_modules/wwwad-walk/test/tools/presence.cjs` | Core's real server and two browsers, one desktop and one phone: watching, signing in, joining in, seeing each other move, names over heads, chat, a Places jump, leaving, and the server going away and coming back. |
| `node node_modules/wwwad-walk/test/tools/portal.cjs` | The site's own side of each portal, with plain web servers standing in for the other sites: what the page says on coming up to it, the link it takes, the Back button, where a visitor from there arrives, and what the site does with a link's name and colour. |

Walking routes need no tool of their own: they are expressions in a spec
for core's `shot.cjs` that call the site's `__dbg.walk`, each with the
end point it should reach. What a walk reports also has `y0`, the
height it set off from (since 18 December 2026): the highest floor at
its starting point, unless the route says which it means. A route
recorded before then has no `y0` in its expectation and is checked as
it always was.

## What a site says about itself

In `test/site.cjs`, beside what core's tools read (`name`, `flag`,
`quick`):

```js
called: 'the palace',                       // in the wording of checks
presence: {                                 // for presence.cjs
  front: [0.6, -3], behind: [1.0, 1.5],     // two spots a few metres apart on open floor; from the second, heading 0 looks at the first
  third: ['the great hall', [0, -27.2]],    // the third entry of the Places menu: what to call it, and where it is
  phoneDensity: 1,                          // the phone's pixel density; 1 for a heavy scene
  cfg: { q: { reflection: 128 } },          // optional: test settings that thin the scene out for two browsers at once
},
spots: { start: [0, 3.5], named: ['quay', [-1.5, 46.8]] },      // for portal.cjs: where a visitor with no link starts, and one place by its name in a link
portals: [                                  // for portal.cjs, one entry a portal
  { to: 'the street', key: 'amagasa',       // what to call the other site, and the name the page knows its address by
    start: { walk: [0.4, 24], yaw: 0 },     // where to stand to walk in, as __dbg.view takes it; or { place: 'Catwalk', yaw: 180 }
    sign: 'To Amagasa Street',              // what the page says on coming up to it
    asks: 'catwalk',                        // the place the link asks the other site for
    back: 'amagasa-door', at: [0, 18.5], y: 1.4 },      // the place here that the other site's portal asks for, and where it is
],
```

**When two copies of the scene are too much for the machine.**
`presence.cjs`, and core's `voice.cjs`, each run two browsers that
draw in software, and a heavy scene can leave them so short of time
that a press on "Sign in with Google" is not answered before the test
gives up. Each tool gives that press and its answer two minutes
(`presence.cjs` since 22 December 2026: thirty seconds until then).
If that is not enough, or the test is too slow to live with, what a
site can do, cheapest first:

- `phoneDensity: 1`, so that the phone draws a quarter of the pixels.
- Test settings in `cfg` that thin the scene out, as the palace's
  smaller reflection does above.
- A test setting of the site's own that makes the page draw less
  often and do everything else as usual. One site with a busy town
  found that a lower density made no difference on a slow machine,
  and that this did: its frame loop moves the visitor, plays its
  sound and talks to the server on every frame, and draws the scene
  only once every second and a half when the setting asks
  (`cfg: { drawInterval: 1500 }`, a name of its own choosing, read in
  its own frame loop). Ask for such a setting under `presence` and
  `voice` only. The other tools look at what is drawn, or drive the
  page a frame at a time, and must see the page as visitors have it.

## What a page must provide

Beside what core's tools need. This is an interface: a change to it is a
change to every walking site's tests.

**Elements**, most of which `wwwadWalk` is given anyway:

- `#view` the 3D view. It can take focus, never takes pointer lock (a
  drag with the mouse looks around; a plain click does nothing more
  than give it the keyboard), and takes touch pointer events: a touch
  on the left is the joystick, a drag on the right looks around.
  Until 22 December 2026 a plain click took pointer lock, and the
  tools checked that it did: a site's page and these tools must be of
  the same commit of this library, as they are when both come from
  `node_modules`.
- `#hint` gains the class `gone` once the visitor has moved.
- `#placesBtn` opens the menu `#places`, whose buttons are the places in
  order, less any the site leaves out of the menu (`offMenu`). The
  third button must be the third place: keep places that are out of
  the menu after the third.
- `#fsBtn` the Full screen button, with `aria-pressed`, looking
  different while pressed.
- `#fade` has the class `on` while the page is fading out to leave.
- `#door` says where a portal leads, as `To <label> · <host>`, and has
  the class `on` while it has something to say.
- `#who` with `#name`, `#swatches` (a button a colour) and a button
  `.wwwad-go`; `#chat` and `#labels`: what core's visitors code and chat
  box are given.
- No element `#enter` or `#intro`: there is no title card.

**On the body**: `data-mode` is `walk` while walking (wwwad-walk sets
it); `data-net` is `watch` or `on` (core's visitors code sets it).

**Test settings**, read from the site's flag:

- `manual: false` the page runs its own frame loop.
- `portals: true` a portal really leaves the page. Without it, under
  test, walking into one does not.
- `portalHref: { <key>: ':8766/' }` addresses for the portals, in place
  of the ones built into the page.

**`window.__dbg`**:

- `P` the body: `x`, `z`, `gy` (the height of the ground under it),
  `yaw` and `pitch` in radians.
- `PLACES` all the places, in the menu or not, each `[name, x, z, heading, pitch]`, with a sixth
  value for a place under a roof: the height to look for the floor
  below.
- `view({ place: i })` and `view({ walk: [x, z], yaw, pitch })` put the
  visitor there, walking. A site may take more (Hainmoor takes `under`).
- `walk(from, to, ...)` drives the body in a straight line and reports
  where it ends, and the height it set off from: for route specs.
- `floorAt(x, z, y)` the height of the ground there.
- `keys` the walking library's set of held keys.
- `net` what `wwwadVisitors` returned.
- `visitors()` the other people the page knows of, each with `id`,
  `name`, `colour`, `at`, `target` and `shown`.
- `camera` the three.js camera.
- `portalLeaving()` whether the page is on its way out through a portal
  (`leaving` of what `wwwadPortals` returned).

## What is not tested here

The tools drive one desktop-sized and one phone-sized headless Chromium.
Nothing here runs on a real phone, in another browser, or with more than
two visitors.
