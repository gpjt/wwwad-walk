// Live-loop check: the page runs its own frame loop; we press the real button and feed real input events. No server.
//   node node_modules/wwwad-walk/test/tools/live.cjs [desktop|touch] ['{"extra": "test settings"}']       (from a site's folder)
// What the page must provide is in this repository's docs/TESTING.md.
const fs = require('fs');
const path = require('path');
const { site, launch, serve, watch, checker } = require('wwwad-core/test/tools/browser.cjs');
(async () => {
  const scene = site(), touch = scene.rest[0] === 'touch';
  const browser = await launch();
  const ctx = await browser.newContext(touch ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1024, height: 576 } });
  const page = await ctx.newPage(); const errs = [];
  const { check, finish } = checker();
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), turn = (a, b) => Math.abs(((a.yaw - b.yaw + 540) % 360) - 180);
  watch(page, errs);
  await serve(page, scene);
  await page.addInitScript(([flag, cfg]) => { window[flag] = cfg; }, [scene.flag, Object.assign({ manual: false }, scene.quick, JSON.parse(scene.rest[1] || '{}'))]);
  await page.goto(scene.origin + 'index.html');
  await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
  const state = () => page.evaluate(() => ({ t: +performance.now().toFixed(0), mode: document.body.dataset.mode, x: +__dbg.P.x.toFixed(2), z: +__dbg.P.z.toFixed(2), yaw: +(__dbg.P.yaw * 180 / Math.PI).toFixed(1), pitch: +(__dbg.P.pitch * 180 / Math.PI).toFixed(1), hint: document.getElementById('hint').className }));
  let s = await state(), prev; console.log('after load', JSON.stringify(s));
  check('loads straight into walking, with no title card', s.mode === 'walk' && !(await page.evaluate(() => !!document.getElementById('enter') || !!document.getElementById('intro'))), s);
  // The same check as presence.cjs and portal.cjs make, here as well because this tool is quick and those are not: a floor built
  // over a place moves the place up to it, unless the place says which floor it means, and place.json is then wrong.
  const arrivals = JSON.parse(fs.readFileSync(scene.place, 'utf8')).arrivals;
  const places = await page.evaluate(() => __dbg.PLACES.map((p) => ({ name: p[0], x: p[1], z: p[2], yaw: p[3], y: __dbg.floorAt(p[1], p[2], p[5] === undefined ? 1e9 : p[5]) })));
  const wrong = places.map((p, i) => { const a = arrivals[i]; return a && a.name === p.name && a.p[0] === p.x && a.p[2] === p.z && Math.abs(a.p[1] - p.y) < 0.05 && a.yaw === p.yaw ? null : { place: p, 'place.json': a || 'nothing' }; }).filter(Boolean);
  check('place.json lists the same arrival points as the page has places, in the menu or not', arrivals.length === places.length && !wrong.length, wrong.length ? wrong : { 'place.json': arrivals.length, page: places.length });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(scene.shots, touch ? 'live_touch_start.jpg' : 'live_start.jpg'), type: 'jpeg', quality: 85 });
  await page.waitForTimeout(1200);
  s = await state(); console.log('after a moment', JSON.stringify(s));
  check('Enter starts walk mode', s.mode === 'walk', s);
  if (!touch) {
    await page.keyboard.down('KeyW'); await page.waitForTimeout(2500); await page.keyboard.up('KeyW');
    prev = s; s = await state(); console.log('after W 2.5s', JSON.stringify(s));
    check('W walks forward', dist(s, prev) > 0.05, { moved: dist(s, prev) });   // software rendering is slow: a few frames is all we get
    check('the hint fades once you move', /\bgone\b/.test(s.hint), s);
    await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(620, 330, { steps: 6 }); await page.mouse.up();
    await page.waitForTimeout(400);
    prev = s; s = await state(); console.log('after drag right/down', JSON.stringify(s));
    check('dragging turns the view', turn(s, prev) > 5 && Math.abs(s.pitch - prev.pitch) > 1, { from: prev, to: s });
    await page.click('#placesBtn'); await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(scene.shots, 'live_menu.jpg'), type: 'jpeg', quality: 85 });
    await page.click('#places button:nth-child(3)'); await page.waitForTimeout(1500);
    prev = s; s = await state(); console.log('after Places > third entry', JSON.stringify(s));
    check('a Places entry jumps somewhere else, still walking', dist(s, prev) > 5 && s.mode === 'walk', { from: prev, to: s });
  } else {
    // synthetic touch pointers: a left-thumb joystick push forward, then a right-thumb look drag
    const fire = (type, id, x, y) => page.evaluate(([type, id, x, y]) => { document.getElementById('view').dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: id === 11 })); }, [type, id, x, y]);
    await fire('pointerdown', 11, 150, 280); await fire('pointermove', 11, 150, 230);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(scene.shots, 'live_touch_walk.jpg'), type: 'jpeg', quality: 85 });
    await page.waitForTimeout(2000);
    prev = s; s = await state(); console.log('after joystick forward 2.4s', JSON.stringify(s));
    check('the joystick walks forward', dist(s, prev) > 0.05, { moved: dist(s, prev) });
    await fire('pointerdown', 12, 600, 200); await fire('pointermove', 12, 660, 200); await fire('pointerup', 12, 660, 200);
    await fire('pointerup', 11, 150, 230);
    await page.waitForTimeout(300);
    prev = s; s = await state(); console.log('after look drag', JSON.stringify(s));
    check('a right-thumb drag turns the view', turn(s, prev) > 2, { from: prev, to: s });
  }
  const fps = await page.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 > 3000) res(+(n / 3).toFixed(1)); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
  console.log('software-rendered fps (not representative of a GPU):', fps);
  check('the frame loop is running', fps > 0, fps);
  check('no page errors or warnings', errs.length === 0, errs);
  await browser.close();
  finish();
})().catch((e) => { console.error(e); process.exit(1); });
