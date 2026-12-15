# wwwad-walk

Walking, for World-wide WAD sites whose visitors go on foot: a
first-person body with a radius, a step height and a dislike of drops;
keyboard, mouse and touch to move it; and the few controls round the view
(the Places menu, Full screen, the hint, the touch joystick).

It is one file, `wwwad-walk.js`, with no dependencies. It knows nothing of
the network and does not load three.js: a site gives it a canvas, a
camera, what is solid, what can be stood on, and its places. The comment
at the top of the file is the documentation.

It is optional. A World-wide WAD site is any page that keeps to the
protocol in [wwwad-core](https://github.com/gpjt/wwwad-core); how its
visitors move is its own business, and one of the sites swims. This
repository is for the ones that walk.

## Using it

A site depends on this repository by a git address pinned to a commit,
and joins `wwwad-walk.js` into its page when it builds, as it does core's
client files:

```
npm install "git+https://github.com/gpjt/wwwad-walk.git#<commit>"
```

Under npm 12 the site needs `allow-git=all` in its `.npmrc`.

No GitHub account or SSH key is needed: the repository is public. npm
records the address in the site's `package.json` as
`github:gpjt/wwwad-walk#<commit>` and in its lock file as an SSH
address, and fetches over HTTPS all the same (tried on 15 December
2026 with npm 11.8, a clean cache and SSH made to fail).

## Status

Begun on 12 December 2026 by moving the library here, with its history,
from the `world-wide-wad` repository, where it was written for three
sites (a street, a palace and a moor). Those sites now have repositories
of their own that depend on this one.

## Testing a site that walks

`test/tools/` holds browser tests that a walking site runs against
itself: the controls under real input, two visitors seeing each other,
and the site's own side of its portals. They are built on wwwad-core's
test tools, so a site that uses them depends on both. `docs/TESTING.md`
says how to use them and what a page must provide.

## Commands

```
npm test        # a syntax check, then the library in a small invented world, in Node
```

Node 22 or later. There is nothing to install.

## Licence

Apache 2.0; see `LICENSE`.
