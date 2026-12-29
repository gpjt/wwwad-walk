// The walking library on its own, in Node: the body and its collisions, the keys, and the Places menu, in a small invented
// world. The library is written for a page, so this file stands in for the few things of a page that it touches.
// It does not test how walking feels or looks, nor touch and the mouse: the sites' own browser tests do that.
//   node --test test/walk.test.cjs      (npm test)
const test = require('node:test');
const assert = require('node:assert/strict');

// --- a stand-in for the page ------------------------------------------------------------------------------------------------
function element(tag = 'div') {
  const classes = new Set(), listeners = {}, attrs = {};
  return { tagName: tag.toUpperCase(), children: [], hidden: false, style: {}, textContent: '', listeners,
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
    setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: (k) => attrs[k],
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    appendChild(child) { this.children.push(child); return child; }, prepend(child) { this.children.unshift(child); },
    focus() { this.focused = true; }, click(detail = 1) { for (const fn of listeners.click || []) fn({ detail }); } };
}
const windowListeners = {};
globalThis.addEventListener = (type, fn) => { (windowListeners[type] = windowListeners[type] || []).push(fn); };
const fire = (type, event = {}) => { for (const fn of windowListeners[type] || []) fn(Object.assign({ preventDefault() {} }, event)); };
globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { head: element('head'), body: Object.assign(element('body'), { dataset: {} }), fullscreenEnabled: true, fullscreenElement: null,
  getElementById(id) { return this.head.children.find((c) => c.id === id) || null; }, createElement: element, addEventListener() {} };
if (!globalThis.navigator) globalThis.navigator = { maxTouchPoints: 0 };

const { wwwadWalk } = require('../wwwad-walk.js');

// --- a small world -----------------------------------------------------------------------------------------------------------
// Flat ground at height 0. A wall across the north, a round post, a low step and a high block to the east, a platform with a
// drop to the west, a ramp, a round dais, and water in the south-east corner.
function world(extra = {}) {
  const colliders = [
    { x0: -20, x1: 20, z0: -10.5, z1: -10, y0: 0, y1: 3 },             // the wall
    { cx: 5, cz: 0, r: 0.5, y0: 0, y1: 3 },                            // the post
    { x0: -3, x1: -2, z0: 4, z1: 5, y0: 2.2, y1: 3 },                  // a beam overhead: too high to matter
    { x0: 12, x1: 14, z0: -2, z1: 2, y0: 0, y1: 1.2 },                 // the sides of the block. A floor is only somewhere to stand: what stops the body is a collider
  ];
  const floors = [
    { x0: 8, x1: 10, z0: -2, z1: 2, y: 0.4 },                          // a step that can be climbed
    { x0: 12, x1: 14, z0: -2, z1: 2, y: 1.2 },                         // a block that cannot
    { x0: -14, x1: -10, z0: -2, z1: 2, y: 2 },                         // a platform: too far to step down from
    { x0: -10, x1: -6, z0: -2, z1: 2, y: (x) => (-6 - x) * 0.5 },      // the ramp up to it, from 0 at x = −6 to 2 at x = −10
    { x0: -2, x1: 2, z0: 6, z1: 10, y: 0.3, in: (x, z) => Math.hypot(x, z - 8) < 2 },      // a round dais
  ];
  const camera = { position: { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { set(x, y, z) { this.x = x; this.y = y; this.z = z; } } };
  const el = { placesBtn: element('button'), places: element('nav'), fsBtn: element('button'), hint: element(), fade: element(), joy: element(), knob: element() };
  const view = element('canvas'), placed = [];
  let walker;
  walker = wwwadWalk(Object.assign({
    view, camera, colliders, floors, elements: el, test: true,
    ground: (x, z, y) => Math.max(0, walker.floorAt(x, z, y)),
    refuse: (x, z) => x > 15 && z > 15,                                // the water
    places: [['Start', 0, 0, 0, 0], ['On the platform', -12, 0, 90, -10], ['Under the platform', -12, 0, 90, 0, 0]],
    onPlace: (i) => placed.push(i),
  }, extra));
  return { walker, camera, el, view, placed };
}
const near = (a, b, tolerance = 0.02) => Math.abs(a - b) <= tolerance;

test('a line across open ground is walked to its end', () => {
  const { walker } = world();
  const end = walker.walkLine([0, 0], [0, 6]);
  assert.deepEqual([end.x, end.y, end.reached], [0, 0, true]);
  assert.ok(end.z > 5.7 && end.z <= 6, 'within a quarter of a metre counts as there: ' + end.z);
});

test('a wall stops the body a radius short of it', () => {
  const { walker } = world();
  const end = walker.walkLine([0, 0], [0, -14]);
  assert.equal(end.reached, false);
  assert.ok(near(end.z, -10 + 0.38), JSON.stringify(end));
});

test('walking into a wall at an angle slides along it', () => {
  const { walker } = world();
  walker.placeAt(0, -9, 0);
  for (let i = 0; i < 120; i++) walker.tryMove(0.04, -0.04);
  assert.ok(near(walker.P.z, -10 + 0.38) && walker.P.x > 4, JSON.stringify(walker.P));
});

test('a post is walked round, never through', () => {
  const { walker } = world();
  walker.placeAt(3, 0.1, 0);
  let closest = Infinity;
  for (let i = 0; i < 200; i++) { walker.tryMove(0.03, 0); closest = Math.min(closest, Math.hypot(walker.P.x - 5, walker.P.z)); }
  assert.ok(closest >= 0.5 + 0.38 - 1e-6, 'never nearer than its radius and the body\'s: ' + closest);
  assert.ok(walker.P.x > 6, 'and it got past: ' + JSON.stringify(walker.P));
});

test('a body put inside something solid is pushed out by the nearest face', () => {
  const { walker } = world();
  const [x, z] = walker.resolve(0, -10.1, 0);
  assert.ok(near(x, 0) && near(z, -10 + 0.38), [x, z].join());
});

test('what is overhead does not block', () => {
  const { walker } = world();
  assert.equal(walker.walkLine([-2.5, 2], [-2.5, 7]).reached, true);
});

test('a step no higher than the body can climb is climbed, and a higher one is not', () => {
  const { walker } = world();
  const up = walker.walkLine([6, 0], [9, 0]);
  assert.deepEqual([up.reached, up.y], [true, 0.4]);
  const blocked = walker.walkLine([9, 0], [13, 0]);        // from the step, the block is 0.8 higher
  assert.equal(blocked.reached, false);
  assert.ok(blocked.x < 12 && blocked.y === 0, JSON.stringify(blocked));
  walker.placeAt(13, 0, 0);
  assert.equal(walker.P.gy, 1.2, 'though a visitor put on top of it stands there');
});

test('a line says the height it set off from: the highest floor there, or the one below the height given', () => {
  const { walker } = world();
  const down = walker.walkLine([-12, 0], [-4, 0]);         // down the ramp
  assert.deepEqual([down.y0, down.y], [2, 0], 'on the platform, when the line does not say, wherever it ends');
  assert.equal(walker.walkLine([-12, 0], [-12, 1], undefined, 0).y0, 0, 'on the ground under it, when the line asks for that');
  assert.equal(walker.walkLine([0, 0], [0, 6]).y0, 0);
});

test('a ramp is climbed, and the drop at the top is refused', () => {
  const { walker } = world();
  const up = walker.walkLine([-4, 0], [-12, 0]);
  assert.deepEqual([up.reached, up.y], [true, 2]);
  const edge = walker.walkLine([-12, 0], [-12, 6]);        // off the side of the platform: two metres down
  assert.equal(edge.reached, false);
  assert.ok(edge.z <= 2 && edge.y === 2, JSON.stringify(edge));
});

test('a floor with a shape of its own is a floor only inside it', () => {
  const { walker } = world();
  assert.equal(walker.floorAt(0, 8, 0), 0.3);
  assert.equal(walker.floorAt(1.9, 9.9, 0), -Infinity);    // inside the rectangle, outside the circle
  assert.equal(walker.floorAt(-12, 0, 0), -Infinity);      // the platform is out of reach from the ground
  assert.equal(walker.floorAt(-12, 0, 1.6), 2);
});

test('what the site refuses is not stepped onto', () => {
  const { walker } = world();
  const end = walker.walkLine([12, 12], [18, 18]);
  assert.equal(end.reached, false);
  assert.ok(!(end.x > 15 && end.z > 15), JSON.stringify(end));
});

test('a place can be on top of something or under it', () => {
  const { walker, placed, camera } = world();
  walker.land(1);
  assert.deepEqual([walker.P.gy, walker.mode, document.body.dataset.mode, placed.at(-1)], [2, 'walk', 'walk', 1]);
  assert.ok(near(walker.P.yaw, Math.PI / 2) && near(walker.P.pitch, -10 * Math.PI / 180));
  walker.land(2);
  assert.equal(walker.P.gy, 0);
  walker.step(1 / 60);
  assert.ok(near(camera.position.y, 1.68), 'the camera is at eye height: ' + camera.position.y);
});

test('the keys walk the body the way it faces, and Shift hurries', () => {
  const { walker } = world();
  walker.bind(); walker.land(0);
  const run = (seconds) => { for (let i = 0; i < seconds * 60; i++) walker.step(1 / 60); };
  fire('keydown', { code: 'KeyW' }); run(2); fire('keyup', { code: 'KeyW' }); run(1);
  assert.ok(near(walker.P.x, 0) && walker.P.z < -4.5 && walker.P.z > -5.6, 'north at walking pace: ' + JSON.stringify(walker.P));
  assert.ok(Math.hypot(walker.P.vx, walker.P.vz) < 0.01, 'and it stops when the key is let go');
  walker.land(0); walker.P.yaw = -Math.PI / 2;             // facing east
  fire('keydown', { code: 'KeyW' }); fire('keydown', { code: 'ShiftLeft' }); run(0.5);
  assert.ok(walker.P.x > 2 && near(walker.P.z, 0), 'east, faster: ' + JSON.stringify(walker.P));
  assert.equal(walker.hintGone, true, 'the hint goes once the visitor has walked');
});

test('the arrow keys look, all four, and do not walk', () => {
  const { walker } = world();
  walker.bind(); walker.land(0); walker.P.pitch = 0;
  const run = (seconds) => { for (let i = 0; i < seconds * 60; i++) walker.step(1 / 60); };
  const held = (code, seconds) => { fire('keydown', { code }); run(seconds); fire('keyup', { code }); };
  const at = [walker.P.x, walker.P.z], yaw = walker.P.yaw;
  held('ArrowUp', 0.5);
  assert.ok(walker.P.pitch > 0.4 && walker.P.pitch < 0.8, 'up looks up: ' + walker.P.pitch);
  held('ArrowDown', 1);
  assert.ok(walker.P.pitch < -0.4 && walker.P.pitch > -0.8, 'down looks down: ' + walker.P.pitch);
  held('ArrowDown', 3);
  assert.ok(near(walker.P.pitch, -1.35), 'no further than a drag may: ' + walker.P.pitch);
  held('ArrowUp', 5);
  assert.ok(near(walker.P.pitch, 1.35), 'nor further up: ' + walker.P.pitch);
  assert.equal(walker.P.yaw, yaw, 'up and down do not turn');
  held('ArrowLeft', 0.5);
  assert.ok(walker.P.yaw > yaw + 0.8, 'left turns left: ' + walker.P.yaw);
  held('ArrowRight', 1);
  assert.ok(walker.P.yaw < yaw - 0.8, 'right turns right: ' + walker.P.yaw);
  assert.deepEqual([walker.P.x, walker.P.z], at, 'and none of the four has moved the body');
  assert.equal(walker.hintGone, true, 'the hint goes once the visitor has looked about, as when they drag');
});

test('held keys are let go when the page is left and when it is brought back', () => {
  const { walker } = world();
  walker.bind(); walker.land(0);
  for (const type of ['blur', 'pagehide', 'pageshow']) {
    fire('keydown', { code: 'KeyW' });
    assert.equal(walker.keys.has('KeyW'), true);
    fire(type);
    assert.equal(walker.keys.size, 0, type);
  }
});

test('a key typed into a text box is not a walking key, and Enter opens the chat only while it may', () => {
  let may = false, opened = 0;
  const { walker, view } = world({ canChat: () => may, openChat: () => { opened++; } });
  walker.bind(); walker.land(0);
  fire('keydown', { code: 'KeyW', target: { tagName: 'INPUT' } });
  assert.equal(walker.keys.size, 0);
  fire('keydown', { code: 'Enter', target: view }); assert.equal(opened, 0);
  may = true;
  fire('keydown', { code: 'Enter', target: view }); assert.equal(opened, 1);
  fire('keydown', { code: 'Enter', target: view, repeat: true }); assert.equal(opened, 1, 'a held key does not open it again');
});

test('the Places menu lists the places, opens and closes, and jumps', async () => {
  const { walker, el, placed } = world();
  walker.bind(); walker.land(0);
  assert.deepEqual(el.places.children.map((b) => b.textContent), ['Start', 'On the platform', 'Under the platform']);
  el.places.hidden = true;
  el.placesBtn.click(); assert.deepEqual([el.places.hidden, el.placesBtn.getAttribute('aria-expanded')], [false, 'true']);
  fire('keydown', { code: 'Escape' }); assert.deepEqual([el.places.hidden, el.placesBtn.getAttribute('aria-expanded')], [true, 'false']);
  el.placesBtn.click(); el.places.children[1].click();
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual([placed.at(-1), walker.P.x, walker.P.gy, el.places.hidden], [1, -12, 2, true]);
});

test('a place named in offMenu is left out of the menu but can still be landed at, and the menu still jumps to the right places', async () => {
  const { walker, el, placed } = world({ offMenu: ['On the platform'] });
  walker.bind(); walker.land(0);
  assert.deepEqual(el.places.children.map((b) => b.textContent), ['Start', 'Under the platform']);
  el.placesBtn.click(); el.places.children[1].click();                 // the second button is the third place
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual([placed.at(-1), walker.P.gy], [2, 0]);
  walker.land(1);                                                      // as a link that names the hidden place would
  assert.deepEqual([placed.at(-1), walker.P.x, walker.P.gy], [1, -12, 2]);
});

test('offMenu naming something that is not a place is refused, so that a misspelt name cannot put a place back in the menu unnoticed', () => {
  assert.throws(() => world({ offMenu: ['On the platfrom'] }).walker.bind(), /not one of the places/);
});

test('an entry of alsoButtons that is not an element is refused in words, as when its button has been taken out of the page', () => {
  assert.throws(() => world({ alsoButtons: [null] }).walker.bind(), /alsoButtons has an entry that is not an element/);
});
