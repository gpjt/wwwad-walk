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
  colliders.push(...(extra.more || []));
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
// The same world with something more that is solid: a sheet a millimetre thick across z, and a passage a metre wide along z at x = 40.
const wwwadSheet = (z) => world({ more: [{ x0: -20, x1: 20, z0: z - 0.0005, z1: z + 0.0005, y0: 0, y1: 3 }] });
const wwwadPassage = () => world({ more: [{ x0: 38, x1: 39.5, z0: -20, z1: 20, y0: 0, y1: 3 }, { x0: 40.5, x1: 42, z0: -20, z1: 20, y0: 0, y1: 3 }] });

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

// --- a body of another shape: setBody -------------------------------------------------------------------------------------------
// The cat of these tests is 1.3 m long, with its eyes 0.5 m ahead of its middle and 0.57 m up. North is -z, the way yaw 0 faces.
const CAT = { eye: [0, 0.57, 0.5], fore: 0.65, aft: 0.65 };
const frames = (walker, seconds) => { for (let i = 0; i < seconds * 60; i++) walker.step(1 / 60); };

test('the view is from as high as the site says, never lower than 0.35 m, and back where it was when nothing is said', () => {
  const { walker, camera } = world();
  walker.land(0); walker.step(1 / 60);
  assert.ok(near(camera.position.y, 1.68, 1e-9), 'the height the site began with: ' + camera.position.y);
  walker.setBody({ eye: 1.5 }); walker.step(1 / 60);
  assert.deepEqual([camera.position.x, camera.position.y, camera.position.z], [0, 1.5, 0]);
  walker.setBody({ eye: 0.1 }); walker.step(1 / 60);
  assert.equal(camera.position.y, 0.35);
  for (const nonsense of [NaN, 'tall', -3, null]) { walker.setBody({ eye: nonsense }); walker.step(1 / 60); assert.ok(camera.position.y >= 0.35 && camera.position.y <= 2.5, String(nonsense) + ': ' + camera.position.y); }
  walker.setBody(); walker.step(1 / 60);
  assert.ok(near(camera.position.y, 1.68, 1e-9));
});

test('on a page that is not under test, the view moves to a new height over a moment', () => {
  const { walker, camera } = world({ test: false });
  walker.land(0); walker.step(1 / 60);
  walker.setBody({ eye: 0.6 }); walker.step(1 / 60);
  assert.ok(camera.position.y < 1.68 && camera.position.y > 1.5, 'begun, and not there: ' + camera.position.y);
  frames(walker, 2);
  assert.ok(near(camera.position.y, 0.6, 0.01), 'there within two seconds: ' + camera.position.y);
});

test('the view is from the eyes: ahead of the middle the way the body faces, and to its left', () => {
  const { walker, camera } = world();
  walker.setBody(CAT);
  walker.placeAt(0, 0, 0); walker.step(1 / 60);
  assert.ok(near(camera.position.x, 0, 1e-9) && near(camera.position.z, -0.5, 1e-9) && near(camera.position.y, 0.57, 1e-9), 'facing north: ' + JSON.stringify(camera.position));
  walker.placeAt(0, 0, 90); walker.step(1 / 60);
  assert.ok(near(camera.position.x, -0.5, 1e-9) && near(camera.position.z, 0, 1e-9), 'facing west: ' + JSON.stringify(camera.position));
  walker.setBody({ eye: [0.2, 1, 0], fore: 0.65, aft: 0.65 }); walker.placeAt(0, 0, 0); walker.step(1 / 60);
  assert.ok(near(camera.position.x, -0.2, 1e-9) && near(camera.position.z, 0, 1e-9), 'to the left of one facing north is west: ' + JSON.stringify(camera.position));
  assert.deepEqual(walker.P.x, 0, 'and the body is where it was put');
});

test('the eyes are never further ahead or behind than the figure reaches', () => {
  const { walker, camera } = world();
  walker.setBody({ eye: [0, 1, 0.9], fore: 0.5, aft: 0.3 }); walker.placeAt(0, 0, 0); walker.step(1 / 60);
  assert.ok(near(camera.position.z, -0.5, 1e-9), String(camera.position.z));
  walker.setBody({ eye: [0, 1, -0.9], fore: 0.5, aft: 0.3 }); walker.step(1 / 60);
  assert.ok(near(camera.position.z, 0.3, 1e-9), String(camera.position.z));
  walker.setBody({ eye: [0, 1, 0.9] }); walker.step(1 / 60);
  assert.ok(near(camera.position.z, 0, 1e-9), 'a figure said to reach nowhere has its eyes in its middle: ' + camera.position.z);
});

test('a long body stops with its nose at the wall, and the view is no nearer the wall than a body may be', () => {
  const { walker, camera } = world();
  walker.bind(); walker.land(0); walker.P.pitch = 0; walker.setBody(CAT);
  fire('keydown', { code: 'KeyW' }); frames(walker, 6); fire('keyup', { code: 'KeyW' }); frames(walker, 1);
  assert.ok(near(walker.P.z, -10 + 0.65, 0.01), 'its middle is its own reach from the wall: ' + walker.P.z);
  assert.ok(camera.position.z >= -10 + 0.37 - 1e-9 && camera.position.z < -10 + 0.4, 'and the view is held back from its eyes: ' + camera.position.z);
  // Without a long body the same walk ends a radius from the wall, as it always has.
  walker.setBody(); walker.land(0); walker.P.pitch = 0;
  fire('keydown', { code: 'KeyW' }); frames(walker, 6); fire('keyup', { code: 'KeyW' }); frames(walker, 1);
  assert.ok(near(walker.P.z, -10 + 0.38, 0.01), String(walker.P.z));
});

test('a long body turning beside a wall is moved away from it, and one beside water is not moved into the water', () => {
  const { walker } = world();
  walker.land(0); walker.setBody(CAT);
  walker.placeAt(0, -10 + 0.38, 90); walker.step(1 / 60);             // along the wall, as close as a body goes
  assert.ok(near(walker.P.z, -10 + 0.38, 1e-6), 'lying along a wall, it is not moved: ' + walker.P.z);
  for (let i = 0; i < 90; i++) { walker.P.yaw -= Math.PI / 180; walker.step(1 / 60); }       // round to face the wall
  assert.ok(near(walker.P.yaw, 0, 1e-6) && near(walker.P.z, -10 + 0.65, 0.01) && near(walker.P.x, 0, 0.01), 'facing it, its nose is at it: ' + JSON.stringify(walker.P));
  // A wall at z = 20 with the cat facing it from 0.45 m: its nose is in the wall, and the way out is 0.2 m back.
  const wall = [{ x0: -35, x1: -25, z0: 19.5, z1: 20, y0: 0, y1: 3 }];
  const dry = world({ more: wall });
  dry.walker.land(0); dry.walker.setBody(CAT); dry.walker.P.x = -30; dry.walker.P.z = 20.45; dry.walker.P.yaw = 0; dry.walker.step(1 / 60);
  assert.ok(near(dry.walker.P.z, 20.65, 1e-6), 'it is moved back: ' + dry.walker.P.z);
  const wet = world({ more: wall, refuse: (x, z) => z > 20.5 });     // the same with water behind it
  wet.walker.land(0); wet.walker.setBody(CAT); wet.walker.P.x = -30; wet.walker.P.z = 20.45; wet.walker.P.yaw = 0; wet.walker.step(1 / 60);
  assert.equal(wet.walker.P.z, 20.45, 'where that would put it in the water, it stays');
});

test('a long body does not put its nose or its tail through a wall as thin as paper, from either side, walking or running', () => {
  for (const hurry of [false, true]) for (const backwards of [false, true]) for (const side of [-1, 1]) {
    const sheet = 30, made = wwwadSheet(sheet);                        // a sheet at z = 30, a millimetre thick
    made.walker.bind(); made.walker.land(0); made.walker.setBody(CAT);
    made.walker.placeAt(0, sheet + side * 3, side > 0 ? (backwards ? 180 : 0) : (backwards ? 0 : 180));
    const key = backwards ? 'KeyS' : 'KeyW';
    fire('keydown', { code: key }); if (hurry) fire('keydown', { code: 'ShiftLeft' });
    for (let i = 0; i < 240; i++) {
      made.walker.step(1 / 60);
      const far = side * (made.walker.P.z - sheet);
      assert.ok(far >= 0.65 - 0.01, `its middle stays its own reach from the sheet (hurry ${hurry}, backwards ${backwards}, side ${side}): ${far} at frame ${i}`);
      assert.ok(side * (made.camera.position.z - sheet) >= 0.37 - 1e-6, 'and the view stays on its own side: ' + made.camera.position.z);
    }
    fire('keyup', { code: key }); fire('keyup', { code: 'ShiftLeft' });
    assert.ok(near(side * (made.walker.P.z - sheet), 0.65, 0.011), 'and it did reach the sheet');
  }
});

test('a long body goes round a post and does not put its nose in it', () => {
  const { walker } = world();
  walker.bind(); walker.land(0); walker.setBody(CAT);
  walker.placeAt(0, 0.12, -90);                                         // facing east, toward the post at (5, 0), a little to one side of it
  fire('keydown', { code: 'KeyW' });
  for (let i = 0; i < 300; i++) {
    walker.step(1 / 60);
    const nose = [walker.P.x - Math.sin(walker.P.yaw) * 0.45, walker.P.z - Math.cos(walker.P.yaw) * 0.45];
    assert.ok(Math.hypot(nose[0] - 5, nose[1]) >= 0.5 + 0.2 - 1e-6, 'the nose keeps clear of the post: ' + JSON.stringify(nose));
  }
  fire('keyup', { code: 'KeyW' });
  assert.ok(walker.P.x > 7, 'and it got past: ' + walker.P.x);
});

test('in a passage narrower than the figure is long it can still turn right round, and the view never leaves the passage', () => {
  const made = wwwadPassage();
  made.walker.land(0); made.walker.setBody(CAT);
  made.walker.placeAt(40, 0, 0);
  for (let i = 0; i < 360; i++) {
    made.walker.P.yaw += Math.PI / 180; made.walker.step(1 / 60);
    assert.ok(Math.abs(made.walker.P.x - 40) <= 0.5 - 0.38 + 1e-6, 'the middle keeps a radius from both walls: ' + made.walker.P.x);
    assert.ok(Math.abs(made.camera.position.x - 40) <= 0.5 - 0.37 + 1e-6, `the view keeps clear of both walls: ${made.camera.position.x} at ${i} degrees`);
    assert.ok(Math.abs(made.walker.P.z) < 0.5, 'and turning does not carry it along the passage: ' + made.walker.P.z);
  }
  assert.ok(near(made.walker.P.yaw, 2 * Math.PI, 1e-6), 'it turned the whole way round');
  // Along the passage there is room, and the view is from the eyes.
  made.walker.P.yaw = 0; made.walker.step(1 / 60);
  assert.ok(near(made.camera.position.z, made.walker.P.z - 0.5, 1e-6), String(made.camera.position.z));
});

test('the view is not put into a slope the eyes are over', () => {
  const { walker, camera } = world();
  walker.land(0); walker.setBody({ eye: [0, 0.4, 0.5], fore: 0.65, aft: 0.65 });
  walker.placeAt(-8, 0, 90); walker.step(1 / 60);                    // on the ramp, facing up it: it rises 1 in 2, so 0.25 m between middle and eyes
  assert.ok(near(walker.P.gy, 1, 1e-9));
  assert.ok(near(camera.position.x, -8.5, 1e-9) && near(camera.position.y, 1.25 + 0.35, 1e-9), 'lifted to 0.35 m over the ramp under the eyes: ' + JSON.stringify(camera.position));
  walker.placeAt(-8, 0, -90); walker.step(1 / 60);                   // facing down it, the ground under the eyes is lower, and nothing is needed
  assert.ok(near(camera.position.y, 1 + 0.4, 1e-9), String(camera.position.y));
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
