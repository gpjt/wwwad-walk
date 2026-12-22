// ===========================================================================
// World-wide WAD walking: a first-person body with a radius, a step height and
// a dislike of drops; keyboard, mouse and touch to move it; and the few
// controls around it (the Places menu, Full screen, the
// hint). Optional: a site with its own controls or physics does without it.
// It knows nothing of the network; it needs a page and a camera, and does not
// load three.js.
//
//   const walker = wwwadWalk({
//     view: canvas, camera,                 // the element the scene is drawn in (it takes the keyboard), and a three.js camera
//     colliders, floors,                    // what is solid and what can be stood on: see "The world" below
//     ground(x, z, y) { ... },              // the height to stand at here, for someone whose feet are at height y
//     stand(x, z, y) { ... },               // optional: the same while walking, or null where there is no standing (default: ground)
//     refuse(x, z, g) { ... },              // optional: true to forbid stepping to (x, z), where the ground is at g (water, the edge of the place)
//     body: { radius: 0.38, step: 0.5, drop: 0.95, eye: 1.68 },     // metres: how wide, how high a step up, how far a step down, and where the eyes are
//     speed: { walk: 2.7, run: 5.6 },       // metres a second
//     start: { x, z, yaw },                 // where the body is before anyone has entered (yaw in radians)
//     places: [[name, x, z, yawDegrees, pitchDegrees, under], ...],   // where a visitor can be put: the Places menu, and land(i). under: optional, a height to look for the floor beneath (a spot under a roof)
//     offMenu: ['Lake gate'],               // optional: names of places to leave out of the Places menu. They can still be landed at, so a link can lead to one.
//                                           // Whether a place by a portal is in the menu is the site's choice: in it, a portal is one click away; out of it, portals are found by walking.
//     elements: { placesBtn, places, fsBtn, hint, fade, joy, knob },   // see "The page" below
//     alsoButtons: [mapBtn],                // optional: other buttons of your own that should hand the keyboard back to the view after a
//                                           // click. Not wwwad-core's sound controls: they hand it back themselves (their `refocus`). An
//                                           // entry that is not an element is refused: a button taken out of the page must come out of here
//     reduced: false,                       // true to leave out the bob of the head (prefers-reduced-motion)
//     test: false,                          // true under a test: no fades, no pointer lock
//     canChat: () => false, openChat() {},  // optional: Enter or T opens the site's chat box while canChat() is true
//     onPlace(i) { ... },                   // the visitor has just been put at place i, before they are shown it
//     onMode() { ... },                     // the mode has changed (the site may want a different field of view)
//   });
//   walker.bind();                          // listen for input, fill the Places menu
//   walker.step(dt);                        // every frame while walker.mode === 'walk': move the body and put the camera in its head
//   walker.land(i);                         // once the scene is ready: put the visitor at place i, walking
//   walker.goTo(i);                         // the same behind a fade, as the Places menu does
//   walker.placeAt(x, z, yawDegrees, pitchDegrees, under);    // put the body somewhere at once
//   walker.P                                // the body: x, z, gy (the ground under it), y (eased toward gy), yaw, pitch (radians)
//                                           // P.bob drives the small rise and fall of the view. It is not a count of strides: it grows by 1.9 for each metre moved
//                                           // at the speed asked for, and the view dips once for every 2 of it. For anything that should keep time with the feet,
//                                           // add up the distance between P's positions from frame to frame.
//   walker.mode                             // 'walk', once land() has been called; before that 'intro'. setMode(m) changes it: a site may use 'intro' for a camera of its own
//   walker.tryMove(dx, dz), walker.resolve(x, z, y), walker.floorAt(x, z, y), walker.keys, walker.closePlaces(), walker.refreshHint()
//
// The world. A collider is a box { x0, x1, z0, z1, y0, y1 } or a post
// { cx, cz, r, y0, y1 }; the body is pushed out of any that overlaps its
// height. A floor is { x0, x1, z0, z1, y } where y is a height or a function
// (x, z) => height, with an optional in(x, z) for a floor that is not a
// rectangle. walker.floorAt(x, z, y) is the highest floor at (x, z) that a step
// up from y could reach, or -Infinity. What "the ground" is beyond that is
// the site's to say, in ground(): floors over terrain, floors only, and so on.
//
// The page: `placesBtn` opens the
// menu `places` (an empty, hidden element, filled here); `fsBtn` is the Full
// screen button, hidden where the browser has no full screen; `hint` shows
// how to walk until the visitor has; `fade` gets the class "on" to hide a
// jump; `joy` and `knob` are the touch joystick, shown where the left thumb
// lands. document.body.dataset.mode is the mode.
//
// Looks: places, hint, fade, joy and knob get classes ("wwwad-places" and so
// on) and a default layout written with :where(), so any rule of your own
// wins. When each shows is the page's business (the hint and the menu only
// while walking, say). Colours come from CSS variables, the first four shared
// with the chat box:
//   --wwwad-panel   background of the menu and the hint
//   --wwwad-edge    their borders
//   --wwwad-dim     the hint's text
//   --wwwad-accent  the menu's last entry
//   --wwwad-hover   a menu entry under the mouse
//   --wwwad-fade    the colour a jump fades through
//   --wwwad-joy, --wwwad-knob   the joystick's ring and its knob
// ===========================================================================

const WWWAD_WALK_CSS = `
:where(.wwwad-fade) { position: fixed; inset: 0; background: var(--wwwad-fade, #000); opacity: 0; pointer-events: none; transition: opacity 0.26s ease; }
:where(.wwwad-fade.on) { opacity: 1; }
:where(.wwwad-places) { position: fixed; top: 54px; right: 12px; display: grid; min-width: 13rem; padding: 6px; border: 1px solid var(--wwwad-edge, rgba(244, 244, 244, 0.25)); border-radius: 14px;
  background: var(--wwwad-panel, rgba(20, 20, 24, 0.72)); -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); max-height: calc(100% - 70px); overflow-y: auto; }
:where(.wwwad-places[hidden]) { display: none; }
:where(.wwwad-places) button { text-align: left; border: 0; background: none; padding: 9px 12px; border-radius: 9px; }
:where(.wwwad-places) button:hover { background: var(--wwwad-hover, rgba(244, 244, 244, 0.12)); }
:where(.wwwad-hint) { position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%); max-width: calc(100% - 32px); padding: 8px 14px; border-radius: 999px; background: var(--wwwad-panel, rgba(20, 20, 24, 0.72));
  color: var(--wwwad-dim, rgba(244, 244, 244, 0.75)); font-size: 13px; text-align: center; pointer-events: none; transition: opacity 0.8s ease; }
:where(.wwwad-hint.gone) { opacity: 0; }
:where(.wwwad-joy) { position: fixed; width: 112px; height: 112px; margin: -56px 0 0 -56px; border-radius: 50%; border: 1px solid var(--wwwad-edge, rgba(244, 244, 244, 0.25)); background: var(--wwwad-joy, rgba(20, 20, 24, 0.3)); display: none; pointer-events: none; }
:where(.wwwad-joy.on) { display: block; }
:where(.wwwad-knob) { position: absolute; left: 50%; top: 50%; width: 46px; height: 46px; border-radius: 50%; background: var(--wwwad-knob, rgba(244, 244, 244, 0.7)); transform: translate(-50%, -50%); }
`;

function wwwadWalk(o) {
  const view = o.view, camera = o.camera, colliders = o.colliders, floors = o.floors, el = o.elements, TEST = !!o.test;
  const body = Object.assign({ radius: 0.38, step: 0.5, drop: 0.95, eye: 1.68 }, o.body), speeds = Object.assign({ walk: 2.7, run: 5.6 }, o.speed);
  const BODY = body.radius, STEP = body.step, DROP = body.drop, EYE = body.eye, PI = Math.PI;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const start = o.start || {};
  const P = { x: start.x || 0, z: start.z || 0, gy: 0, y: 0, yaw: start.yaw || 0, pitch: 0, vx: 0, vz: 0, bob: 0 };
  const keys = new Set(), input = { moved: false };
  const stick = { id: -1, ox: 0, oy: 0, x: 0, y: 0 }, look = { id: -1, x: 0, y: 0, mouse: false, travel: 0 };
  const TOUCH = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches);
  const walker = { P, keys, input, mode: 'intro', startPlace: 0, hintGone: false, body };      // startPlace: where the visitor starts: the first place, unless the site says another
  const stand = o.stand || o.ground;
  if (!document.getElementById('wwwad-walk-css')) { const style = document.createElement('style'); style.id = 'wwwad-walk-css'; style.textContent = WWWAD_WALK_CSS; document.head.prepend(style); }       // first in the head, so the page's own rules come later
  // Give each its class with transitions off for that moment. Otherwise an
  // element the page has not styled goes from its plain look to ours by
  // our own transition: the fade sheet from opaque to clear, so that a
  // page that starts quickly shows its first view fading in from dark.
  for (const k of ['places', 'hint', 'fade', 'joy', 'knob']) {
    const e = el[k], was = e.style.transition;
    e.style.transition = 'none';
    e.classList.add('wwwad-' + k);
    void e.offsetWidth;                                    // reading this makes the browser take the new look in now, untransitioned
    e.style.transition = was;
  }

  // --- the body ----------------------------------------------------------------------
  function resolve(x, z, y) {                              // push the body out of anything solid at its height
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (c.y1 < y + 0.3 || c.y0 > y + 1.75) continue;
        if (c.r !== undefined) {
          const dx = x - c.cx, dz = z - c.cz, R = c.r + BODY, d2 = dx * dx + dz * dz;
          if (d2 < R * R) { const d = Math.sqrt(d2) || 1e-4; x = c.cx + dx / d * R; z = c.cz + dz / d * R; }
          continue;
        }
        if (x < c.x0 - BODY || x > c.x1 + BODY || z < c.z0 - BODY || z > c.z1 + BODY) continue;
        const nx = clamp(x, c.x0, c.x1), nz = clamp(z, c.z0, c.z1), dx = x - nx, dz = z - nz, d2 = dx * dx + dz * dz;
        if (d2 >= BODY * BODY) continue;
        if (d2 > 1e-8) { const d = Math.sqrt(d2); x = nx + dx / d * BODY; z = nz + dz / d * BODY; }
        else {                                             // centre is inside the box: leave by the nearest face
          const a = x - c.x0, b = c.x1 - x, e = z - c.z0, f = c.z1 - z, m = Math.min(a, b, e, f);
          if (m === a) x = c.x0 - BODY; else if (m === b) x = c.x1 + BODY; else if (m === e) z = c.z0 - BODY; else z = c.z1 + BODY;
        }
      }
    }
    return [x, z];
  }
  function floorAt(x, z, y) {                              // highest floor here that a step from height y could reach, or -Infinity
    let best = -Infinity;
    for (let i = 0; i < floors.length; i++) {
      const f = floors[i];
      if (x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1 || (f.in && !f.in(x, z))) continue;
      const h = typeof f.y === 'number' ? f.y : f.y(x, z);
      if (h <= y + STEP && h > best) best = h;
    }
    return best;
  }
  function tryMove(dx, dz) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.18)); dx /= n; dz /= n;
    for (let i = 0; i < n; i++) {
      for (const [mx, mz] of [[dx, dz], [dx, 0], [0, dz]]) {       // full step, else slide along one axis
        if (mx === 0 && mz === 0) continue;
        const [nx, nz] = resolve(P.x + mx, P.z + mz, P.gy), g = stand(nx, nz, P.gy);
        if (g === null || g - P.gy > STEP || P.gy - g > DROP || (o.refuse && o.refuse(nx, nz, g))) continue;
        P.x = nx; P.z = nz; P.gy = g; break;
      }
    }
  }
  function placeAt(x, z, yawDeg, pitchDeg = 0, under = 1e9) {
    P.x = x; P.z = z; P.gy = o.ground(x, z, under); P.y = P.gy; P.vx = P.vz = 0;
    P.yaw = yawDeg * PI / 180; P.pitch = pitchDeg * PI / 180;
  }
  function turn(dx, dy, k) { P.yaw -= dx * k; P.pitch = clamp(P.pitch - dy * k, -1.35, 1.35); input.moved = true; }

  // Called every frame while walking: move the body as the keys and the joystick ask, and put the camera in its head.
  function step(dt) {
    let mx = stick.x, mz = -stick.y;
    if (keys.has('KeyW') || keys.has('ArrowUp')) mz += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) mz -= 1;
    if (keys.has('KeyD')) mx += 1;
    if (keys.has('KeyA')) mx -= 1;
    if (keys.has('ArrowLeft')) P.yaw += dt * 1.9;
    if (keys.has('ArrowRight')) P.yaw -= dt * 1.9;
    const mag = Math.hypot(mx, mz); if (mag > 1) { mx /= mag; mz /= mag; }
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(stick.x, stick.y) > 0.92;
    const speed = run ? speeds.run : speeds.walk, sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
    const tx = (-sy * mz + cy * mx) * speed, tz = (-cy * mz - sy * mx) * speed, k = 1 - Math.exp(-dt * 9);
    P.vx += (tx - P.vx) * k; P.vz += (tz - P.vz) * k;
    const before = P.x * 31 + P.z;
    if (Math.abs(P.vx) + Math.abs(P.vz) > 0.01) tryMove(P.vx * dt, P.vz * dt);
    const v = Math.hypot(P.vx, P.vz);
    if (P.x * 31 + P.z !== before) { P.bob += v * dt * 1.9; if (mag > 0.2) input.moved = true; }
    P.y += (P.gy - P.y) * (1 - Math.exp(-dt * 14));
    const bob = o.reduced ? 0 : Math.sin(P.bob * PI) * 0.028 * Math.min(1, v / speeds.walk);
    camera.position.set(P.x, P.y + EYE + bob, P.z);
    camera.rotation.set(P.pitch, P.yaw, 0);
    if (input.moved && !walker.hintGone) { walker.hintGone = true; el.hint.classList.add('gone'); }
  }

  // --- input --------------------------------------------------------------------------
  function bindInput() {
    addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (walker.mode === 'walk' && o.canChat && o.canChat() && !e.repeat && (e.code === 'Enter' || e.code === 'KeyT') && (e.target === view || e.target === document.body)) { e.preventDefault(); o.openChat(); return; }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      keys.add(e.code);
      if (e.code === 'Escape') closePlaces();
    });
    addEventListener('keyup', (e) => keys.delete(e.code));
    // Let go of the keys when the page is left, and again when the browser brings it back: a key held while walking through a portal is let up on
    // another page, and the Back button can restore this one as it was, still walking.
    for (const type of ['blur', 'pagehide', 'pageshow']) addEventListener(type, () => keys.clear());

    const joy = el.joy, knob = el.knob;
    // A drag on the view is ours, never the browser's. iPhones turn a downward drag into a gesture of their own (pull to reload; in some
    // browsers, putting the page away), which made walking backwards impossible there (found by a friend on an iPhone, 10 December 2026, and confirmed cured there).
    // `touch-action: none` on the view and preventDefault on pointerdown do not stop that on iOS; refusing the touch events themselves does.
    // They must be registered as not passive, or preventDefault is ignored. Pointer events still arrive.
    for (const type of ['touchstart', 'touchmove']) view.addEventListener(type, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    view.addEventListener('pointerdown', (e) => {
      if (walker.mode !== 'walk') return;
      view.focus({ preventScroll: true }); closePlaces();
      if (e.pointerType === 'mouse') {
        look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; look.mouse = true; look.travel = 0;
      } else if (e.clientX < innerWidth * 0.45 && stick.id < 0) {
        stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; stick.x = stick.y = 0;
        joy.style.left = e.clientX + 'px'; joy.style.top = e.clientY + 'px'; joy.classList.add('on'); knob.style.transform = 'translate(-50%,-50%)';
      } else if (look.id < 0) { look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; look.mouse = false; }
      try { view.setPointerCapture(e.pointerId); } catch (err) { /* not capturable */ }
      e.preventDefault();
    });
    view.addEventListener('pointermove', (e) => {
      if (walker.mode !== 'walk') return;
      if (document.pointerLockElement === view) { turn(e.movementX, e.movementY, 0.0021); return; }
      if (e.pointerId === stick.id) {
        const R = 56; let dx = e.clientX - stick.ox, dy = e.clientY - stick.oy; const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; }
        stick.x = dx / R; stick.y = dy / R; knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      } else if (e.pointerId === look.id) {
        look.travel += Math.abs(e.clientX - look.x) + Math.abs(e.clientY - look.y);
        turn(e.clientX - look.x, e.clientY - look.y, e.pointerType === 'mouse' ? 0.0032 : 0.0046); look.x = e.clientX; look.y = e.clientY;
      }
    });
    const up = (e) => {
      if (e.pointerId === stick.id) { stick.id = -1; stick.x = stick.y = 0; joy.classList.remove('on'); }
      if (e.pointerId === look.id) look.id = -1;
    };
    view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
    view.addEventListener('click', () => {                 // a plain mouse click (not the end of a drag) captures the pointer for free looking; Esc lets go
      if (walker.mode !== 'walk' || !look.mouse || look.travel > 6 || TEST || !view.requestPointerLock || document.pointerLockElement === view) return;
      try { const r = view.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (err) { /* frame may refuse */ }
    });
    view.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // --- places and the controls around the view ---------------------------------------------
  function setMode(m) { walker.mode = m; document.body.dataset.mode = m; }
  function land(i) {                                       // put the visitor at a place, walking. A site calls this once the scene is ready.
    const p = o.places[i]; placeAt(p[1], p[2], p[3], p[4], p[5]); if (o.onPlace) o.onPlace(i); setMode('walk');
    if (o.onMode) o.onMode();
  }
  function goTo(i) {                                       // the same from the menu: behind a short fade
    el.fade.classList.add('on');
    setTimeout(() => { land(i); el.fade.classList.remove('on'); }, TEST ? 0 : 260);
    closePlaces();
  }
  function closePlaces() { el.places.hidden = true; el.placesBtn.setAttribute('aria-expanded', 'false'); }
  function refreshHint() {                                 // how to walk, until the visitor has; and how to chat, while they can
    if (walker.hintGone) return;
    el.hint.textContent = TOUCH ? 'Left thumb walks, right thumb looks' : 'W A S D or arrows to walk, drag to look (or click to hold the view), Shift to hurry' + (o.canChat && o.canChat() ? ', Enter to chat' : '');
  }
  function bindUI() {
    const menu = el.places;
    const offMenu = o.offMenu || [];
    for (const name of offMenu) if (!o.places.some((p) => p[0] === name)) throw new Error('wwwadWalk: offMenu names "' + name + '", which is not one of the places');
    o.places.forEach((p, i) => {                           // a button for each place in the menu; i is the place's number among all the places, in the menu or not
      if (offMenu.includes(p[0])) return;
      const b = document.createElement('button'); b.type = 'button'; b.textContent = p[0]; b.addEventListener('click', () => goTo(i)); menu.appendChild(b);
    });
    el.placesBtn.addEventListener('click', () => { menu.hidden = !menu.hidden; el.placesBtn.setAttribute('aria-expanded', String(!menu.hidden)); });
    const fs = el.fsBtn;
    if (!document.fullscreenEnabled) fs.hidden = true;
    const showFs = () => fs.setAttribute('aria-pressed', String(!!document.fullscreenElement)); showFs();      // the button stays lit while the page is full screen, however it got there or left
    document.addEventListener('fullscreenchange', showFs);
    // After a mouse click or a tap on one of these, give the keyboard back to the view. Otherwise the button keeps the focus, and the
    // browser rings it as soon as a walking key is pressed. Reached with Tab and pressed from the keyboard (detail 0), it keeps focus and its ring.
    // A button that has been taken out of the page leaves nothing here to listen to. Said in words, since the page would
    // otherwise stop as it starts with an error that names no button.
    for (const b of o.alsoButtons || []) if (!b || typeof b.addEventListener !== 'function') throw new Error('wwwadWalk: alsoButtons has an entry that is not an element of the page. If its button was removed, take it out of alsoButtons too');
    for (const b of [...(o.alsoButtons || []), fs]) b.addEventListener('click', (e) => { if (e.detail > 0) view.focus({ preventScroll: true }); });
    fs.addEventListener('click', () => { try { const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); if (p && p.catch) p.catch(() => {}); } catch (err) { /* frame may refuse */ } });
    refreshHint();
  }

  // For tests: drive the real body in a straight line and report where it ends up. y0 is the height it set off from: the highest
  // floor at `from`, unless `under` says to look below a height. A route recorded with it fails plainly, at y0, when a floor is
  // later built over its starting point.
  function walkLine(from, to, speed = speeds.walk, under, maxSteps = 4000) {
    placeAt(from[0], from[1], 0, 0, under); let steps = 0; const y0 = +P.gy.toFixed(2);
    for (; steps < maxSteps; steps++) { const dx = to[0] - P.x, dz = to[1] - P.z, d = Math.hypot(dx, dz); if (d < 0.25) break; const px = P.x, pz = P.z; tryMove(dx / d * speed / 60, dz / d * speed / 60); if (Math.hypot(P.x - px, P.z - pz) < 1e-4) break; }
    return { x: +P.x.toFixed(2), z: +P.z.toFixed(2), y: +P.gy.toFixed(2), reached: Math.hypot(to[0] - P.x, to[1] - P.z) < 0.3, y0 };
  }

  return Object.assign(walker, { resolve, floorAt, tryMove, placeAt, step, setMode, land, goTo, closePlaces, refreshHint, walkLine, bind() { bindInput(); bindUI(); } });
}

if (typeof module === 'object' && module.exports) module.exports = { wwwadWalk };
