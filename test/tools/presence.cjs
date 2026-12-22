// Presence and chat, end to end, for a site whose visitors walk: wwwad-core's real server, and two real pages of the site, one desktop-sized with keyboard
// and mouse, one phone-sized with touch. Each must see the other arrive, move, talk and leave, and both must carry
// on alone when the server goes away and find each other again when it comes back.
//   node node_modules/wwwad-walk/test/tools/presence.cjs       (from a site's folder, after building it)
// What the page must provide is in this repository's docs/TESTING.md.
const fs = require('fs');
const path = require('path');
const { startServer, asUser } = require('wwwad-core/test/server.cjs');
const { site, launch, serveLibrary, watch, checker } = require('wwwad-core/test/tools/browser.cjs');

// The site says where things are, as `presence` in its test/site.cjs:
//   front, behind   two spots a few metres apart on open floor, the first further along -Z, so that from the second, heading 0 looks at it
//   third           what the third entry of the Places menu is called in a check's wording, and where it is: ['the great hall', [0, -27.2]]
//   phoneDensity    the phone's pixel density (1 for a heavy scene: two software-rendered copies of it are slow)
//   cfg             test settings that thin the scene out for this test, if it needs them
const SITE = site(), AT = SITE.presence;
if (!AT) { console.error('test/site.cjs has no "presence" entry'); process.exit(1); }
const PLACE = SITE.place, PAGE = SITE.page;
const SHOTS = SITE.shots;
const HOSTILE_NAME = '<img src=x onerror="window.__xss=1">';
const LINE = "let's head over to the palazzo";

const { check, fails } = checker();
const near = (a, b, tol) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  let server = await startServer({ place: PLACE, page: PAGE });
  // One browser each, as two people would have. (Two software-rendered pages in one browser also starve each other.)
  const browsers = [], errs = [];

  async function visitor(label, email, contextOptions) {
    const browser = await launch(); browsers.push(browser);
    const context = await browser.newContext(contextOptions), page = await context.newPage();
    await asUser(context, email);                           // who this browser will be when it is sent to sign in
    watch(page, errs, label + ' ');
    await serveLibrary(page);
    await page.addInitScript(([flag, cfg]) => { window[flag] = cfg; }, [SITE.flag, Object.assign({ manual: false }, AT.cfg)]);
    await page.goto(server.http);
    await page.waitForFunction('window.__ready === true', null, { timeout: 120000 });
    return page;
  }
  // What one page knows: where it is, and who else it can see.
  const see = (page) => page.evaluate(() => ({ mode: document.body.dataset.mode, net: document.body.dataset.net, me: [+__dbg.P.x.toFixed(2), +__dbg.P.z.toFixed(2)], others: __dbg.visitors(), drawn: __dbg.net.drawn,
    chatShown: getComputedStyle(document.getElementById('chat')).display !== 'none', chatOpen: document.getElementById('chat').classList.contains('open'),
    lines: [...document.querySelectorAll('#chat .wwwad-line')].map((l) => l.textContent), focus: document.activeElement && (document.activeElement.id || document.activeElement.className) }));
  const until = (page, js, ms = 20000) => page.waitForFunction(js, null, { timeout: ms }).then(() => true, () => false);
  const fire = (page, type, id, x, y) => page.evaluate(([type, id, x, y]) => { document.getElementById('view').dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true })); }, [type, id, x, y]);

  const desk = await visitor('desktop', 'ada@example.com', { viewport: { width: 1024, height: 576 } });
  const phone = await visitor('phone', 'ben@example.com', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: AT.phoneDensity });

  console.log('--- loading');
  check('desktop: a server answered, and nothing asks for a name yet', (await until(desk, 'document.body.dataset.net === "watch"')) && (await desk.evaluate(() => document.getElementById('who').hidden)));
  check('phone: a server answered, and nothing asks for a name yet', (await until(phone, 'document.body.dataset.net === "watch"')) && (await phone.evaluate(() => document.getElementById('who').hidden)));
  const arrivals = JSON.parse(fs.readFileSync(PLACE, 'utf8')).arrivals;
  const places = await desk.evaluate(() => __dbg.PLACES.map((p) => ({ name: p[0], x: p[1], z: p[2], yaw: p[3], y: __dbg.floorAt(p[1], p[2], p[5] === undefined ? 1e9 : p[5]) })));       // p[5]: for a place under a roof (Hainmoor's barrow), the height to look for the floor below
  check('place.json lists the same arrival points as the page has places, in the menu or not', arrivals.length === places.length && arrivals.every((a, i) => a.name === places[i].name && a.p[0] === places[i].x && a.p[2] === places[i].z && Math.abs(a.p[1] - places[i].y) < 0.05 && a.yaw === places[i].yaw), { arrivals, places });
  await phone.screenshot({ path: path.join(SHOTS, 'presence_phone_title.jpg'), type: 'jpeg', quality: 85 });

  console.log('--- watching');
  // What a watcher's page shows: the buttons by the chat, and whether the panel that asks for a name is up.
  const shown = (page, sel) => page.evaluate((sel) => { const el = document.querySelector(sel); return !!el && el.getClientRects().length > 0; }, sel);
  check('both walk in as watchers', (await until(desk, 'document.body.dataset.mode === "walk"')) && (await until(phone, 'document.body.dataset.mode === "walk"')) && (await see(desk)).net === 'watch' && (await see(phone)).net === 'watch');
  check('a watcher is offered a way to sign in, and no Chat button', (await shown(desk, '#chat .wwwad-join')) && (await desk.textContent('#chat .wwwad-join')) === 'Sign in with Google' && !(await shown(desk, '#chat .wwwad-button')) && !(await shown(desk, '#who')));
  // Press the button and wait to be back: to this site's server, to the stand-in for Google, back to the server, and the page loads again.
  // (Signing out is the same trip without Google: pass it as the third argument.)
  // Leaving a heavy scene can take a browser that draws in software a good while, with two of them at it: the press (LONG,
  // where signIn is called) and the answer are each given as long as the page is given to come back.
  const LONG = { timeout: 120000 };
  async function signIn(page, press, pressToSignOut) {
    await page.evaluate(() => { window.__before = true; });
    const back = page.waitForResponse((r) => r.url().includes(pressToSignOut ? '/auth/signout' : '/auth/google/callback'), LONG);
    await (pressToSignOut || press)(); await back;
    for (let tries = 0; ; tries++) {
      try { await page.waitForFunction('window.__ready === true && !window.__before', null, { timeout: 120000 }); return; }
      catch (err) { if (tries > 5 || !/context|navigat/i.test(err.message)) throw err; }       // the old page went away while we were asking it
    }
  }
  check('two watchers do not see each other', (await see(desk)).others.length === 0 && (await see(phone)).others.length === 0);
  await desk.focus('#view'); await desk.keyboard.press('Enter');
  check('desktop: Enter does not open a chat box for a watcher', !(await see(desk)).chatOpen);

  console.log('--- joining in');
  await desk.evaluate((at) => __dbg.view({ walk: at, yaw: 90 }), AT.behind);       // somewhere other than where the page starts her
  await signIn(desk, () => desk.click('#chat .wwwad-join', LONG));
  check('desktop: back from signing in, and the address says nothing of it', await until(desk, 'document.body.dataset.net === "watch"') && (await desk.evaluate(() => location.hash)) === '', await desk.evaluate(() => location.href));
  let d = await see(desk);
  check('desktop: she is put back where she stood', near(d.me, AT.behind, 0.05), d.me);
  check('desktop: and is asked for a name, with her first name from Google offered and the cursor in the box', (await until(desk, '!document.getElementById("who").hidden')) && (await desk.inputValue('#name')) === 'Ada' && (await see(desk)).focus === 'name' && !(await shown(desk, '#chat .wwwad-join')), await see(desk));
  d = await see(desk);
  const stood = d.me;
  await desk.keyboard.type('wasd', { delay: 15 }); await desk.waitForTimeout(500);
  check('desktop: typing W A S D into the name box does not walk', near((await see(desk)).me, stood, 0.01));
  await desk.fill('#name', 'Ada'); await desk.click('#swatches button:nth-child(2)');
  await desk.press('#name', 'Enter');                       // Enter in the name box joins
  check('desktop: Enter in the name box joins in', await until(desk, 'document.body.dataset.net === "on"'));
  d = await see(desk);
  check('desktop: alone at first, and told so', d.others.length === 0 && d.lines.includes('Nobody else is here yet.'), d);
  check('desktop: the panel has gone, there is a Chat button, and the keys are back with the view', !(await shown(desk, '#who')) && (await shown(desk, '#chat .wwwad-button')) && !(await shown(desk, '#chat .wwwad-join')) && d.focus === 'view', d);
  check('desktop is told one is watching', await until(desk, 'document.querySelector("#chat .wwwad-watchers").textContent === "1 watcher"'), await desk.evaluate(() => document.querySelector('#chat .wwwad-watchers').textContent));

  console.log('--- what a watcher is shown of a denizen');
  check('phone sees a figure arrive', (await until(phone, '__dbg.visitors().length === 1')) && (await until(phone, '__dbg.net.drawn === 1')));
  let p = await see(phone);
  check('phone is not told her name', /^Denizen [1-9][0-9]{0,2}$/.test(p.others[0].name) && !JSON.stringify(p).includes('Ada'), p);
  check('phone sees her where she is', near(p.others[0].target.filter((_, i) => i !== 1), (await see(desk)).me, 0.05), p.others);
  await desk.evaluate(() => __dbg.net.client.say('a secret'));
  check('phone sees that something was said, and not what', await until(phone, `[...document.querySelectorAll('#chat .wwwad-line')].some((l) => l.textContent === __dbg.visitors()[0].name + '…')`), (await see(phone)).lines);
  check('phone: and over her head', (await phone.evaluate(() => document.querySelector('#labels .wwwad-said').textContent)) === '…');
  check('phone: nothing of what was said reached the page', !(await phone.evaluate(() => document.body.textContent.includes('secret'))));
  check('phone: a watcher cannot speak', (await phone.evaluate(() => __dbg.net.client.say('hello?'))) === false && !(await shown(phone, '#chat .wwwad-button')));
  await phone.screenshot({ path: path.join(SHOTS, 'presence_phone_watching.jpg'), type: 'jpeg', quality: 88 });

  console.log('--- the phone joins in');
  await signIn(phone, () => phone.tap('#chat .wwwad-join', LONG));
  check('phone: back from signing in, the panel is up', await until(phone, '!document.getElementById("who").hidden'));
  await phone.screenshot({ path: path.join(SHOTS, 'presence_phone_join.jpg'), type: 'jpeg', quality: 88 });
  await phone.fill('#name', HOSTILE_NAME); await phone.tap('#swatches button:nth-child(4)');
  await phone.tap('#who .wwwad-go');
  check('phone: the button joins in', await until(phone, 'document.body.dataset.net === "on"'));
  check('desktop: no one is watching any more', await until(desk, 'document.querySelector("#chat .wwwad-watchers").textContent === ""'));
  check('desktop sees the phone arrive', await until(desk, '__dbg.visitors().length === 1'));
  check('phone sees the desktop as she is', await until(phone, '__dbg.visitors().length === 1 && __dbg.visitors()[0].name === "Ada"'));
  d = await see(desk); p = await see(phone);
  check('phone knows the desktop as Ada, in the colour she chose', p.others[0].name === 'Ada' && p.others[0].colour === '#ff2e88', p.others);
  check('phone is told one other person is here, and not that a figure left', p.lines.includes('One other person is here.') && !p.lines.some((l) => l.endsWith(' left')), p.lines);
  check('desktop is told who arrived', d.lines.some((l) => l.endsWith(' arrived')), d.lines);
  check('each sees the other where the other says it is', near(d.others[0].target.filter((_, i) => i !== 1), p.me, 0.05) && near(p.others[0].target.filter((_, i) => i !== 1), d.me, 0.05), { d, p });
  check('the two did not arrive on exactly the same spot', !near(d.me, p.me, 0.02), { desktop: d.me, phone: p.me });       // each steps aside at random, so now and then they land close: only the very same spot is a failure
  check('a figure is drawn for the other on each page', (await until(desk, '__dbg.net.drawn === 1')) && (await until(phone, '__dbg.net.drawn === 1')), { desktop: (await see(desk)).drawn, phone: (await see(phone)).drawn });

  console.log('--- a hostile name is only ever text');
  const hostile = await desk.evaluate(() => ({ xss: window.__xss, tags: document.querySelectorAll('#labels img, #chat .wwwad-log img, #labels script, #chat .wwwad-log script').length, label: document.querySelector('#labels .wwwad-name').textContent }));
  check('the name is shown as text, cut to 24 characters, and nothing in it ran', hostile.xss === undefined && hostile.tags === 0 && hostile.label === HOSTILE_NAME.slice(0, 24), hostile);

  check('phone: a drag on the view is refused to the browser, so that a downward drag cannot become its gesture', await phone.evaluate(() => ['touchstart', 'touchmove'].every((type) => {
    const e = new TouchEvent(type, { cancelable: true, bubbles: true }); document.getElementById('view').dispatchEvent(e); return e.defaultPrevented;
  })));
  check('phone: and one on a button is not', await phone.evaluate(() => { const e = new TouchEvent('touchstart', { cancelable: true, bubbles: true }); document.querySelector('#chat .wwwad-button').dispatchEvent(e); return !e.defaultPrevented; }));

  console.log('--- moving');
  await desk.keyboard.down('KeyW'); await desk.waitForTimeout(3000); await desk.keyboard.up('KeyW'); await desk.waitForTimeout(1500);
  const d2 = await see(desk); p = await see(phone);
  check('desktop walked', !near(d2.me, d.me, 0.3), { from: d.me, to: d2.me });
  check('phone sees the desktop where it walked to', near([p.others[0].target[0], p.others[0].target[2]], d2.me, 0.1), { seen: p.others[0].target, actual: d2.me });
  check('the figure on the phone glided there and did not stay behind', near([p.others[0].at[0], p.others[0].at[2]], d2.me, 0.5), { drawnAt: p.others[0].at, actual: d2.me });
  await fire(phone, 'pointerdown', 11, 90, 640); await fire(phone, 'pointermove', 11, 90, 590); await phone.waitForTimeout(2500); await fire(phone, 'pointerup', 11, 90, 590); await phone.waitForTimeout(1500);
  const p2 = await see(phone); d = await see(desk);
  check('phone walked with the joystick', !near(p2.me, p.me, 0.3), { from: p.me, to: p2.me });
  check('desktop sees the phone where it walked to', near([d.others[0].target[0], d.others[0].target[2]], p2.me, 0.1), { seen: d.others[0].target, actual: p2.me });

  console.log('--- seeing each other');
  // Stand the phone a few metres behind the desktop visitor, looking at her back.
  await desk.evaluate((at) => __dbg.view({ walk: at, yaw: 0 }), AT.front); await phone.evaluate((at) => __dbg.view({ walk: at, yaw: 5, pitch: 2 }), AT.behind);
  await phone.waitForTimeout(2500);
  const tag = await phone.evaluate(() => { const v = __dbg.visitors()[0], r = document.querySelector('#labels .wwwad-tag').getBoundingClientRect(); return { shown: v.shown, box: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] }; });
  check("the desktop visitor's name is on the phone's screen", tag.shown && tag.box[0] >= 0 && tag.box[2] <= 390 && tag.box[1] >= 0 && tag.box[3] <= 844, tag);
  await phone.screenshot({ path: path.join(SHOTS, 'presence_phone_sees_desktop.jpg'), type: 'jpeg', quality: 88 });
  await desk.evaluate((at) => __dbg.view({ walk: at, yaw: 180, pitch: 2 }), AT.front); await desk.waitForTimeout(2500);
  await desk.screenshot({ path: path.join(SHOTS, 'presence_desktop_sees_phone.jpg'), type: 'jpeg', quality: 88 });
  // A name is drawn to scale with its owner: 13 cm lettering, 12.5 px in the CSS, so its size on screen follows the distance and the height of the view.
  const tagScale = (page) => page.evaluate(() => { const nm = document.querySelector('#labels .wwwad-name'), v = __dbg.visitors()[0], c = __dbg.camera;
    const depth = Math.hypot(v.at[0] - c.position.x, v.at[2] - c.position.z), want = 0.13 * c.projectionMatrix.elements[5] * innerHeight / 2 / depth / 12.5;
    return { got: +(nm.getBoundingClientRect().height / nm.offsetHeight).toFixed(2), want: +Math.min(2.6, Math.max(0.8, want)).toFixed(2), depth: +depth.toFixed(1) }; });
  const ds = await tagScale(desk), ps = await tagScale(phone);
  check('names are sized to scale with the figure under them', Math.abs(ds.got - ds.want) < 0.12 && Math.abs(ps.got - ps.want) < 0.12 && ds.got !== 1 && ps.got !== ds.got, { desktop: ds, phone: ps });

  console.log('--- talking, from a keyboard');
  await desk.focus('#view');
  const before = (await see(desk)).me;
  await desk.keyboard.press('Enter');
  d = await see(desk);
  check('desktop: Enter opens the chat box and puts the cursor in it', d.chatOpen && d.focus === 'wwwad-input', d);
  await desk.keyboard.type(LINE + ' wasd', { delay: 15 });
  await desk.waitForTimeout(600);
  check('desktop: typing W A S D into the chat does not walk', near((await see(desk)).me, before, 0.01), { before, after: (await see(desk)).me });
  await desk.keyboard.press('Enter');
  check('phone hears it', await until(phone, `[...document.querySelectorAll('#chat .wwwad-line')].some((l) => l.textContent === ${JSON.stringify('Ada' + LINE + ' wasd')})`));
  check('desktop sees its own line come back', await until(desk, `[...document.querySelectorAll('#chat .wwwad-line')].some((l) => l.textContent === ${JSON.stringify('Ada' + LINE + ' wasd')})`));
  d = await see(desk);
  check('desktop: sending closes the chat box and hands the keys back to walking', !d.chatOpen && d.focus === 'view', d);
  check("phone: what she said shows over the desktop visitor's head", (await phone.evaluate(() => document.querySelector('#labels .wwwad-said').textContent)) === LINE + ' wasd');
  await phone.screenshot({ path: path.join(SHOTS, 'presence_phone_hears.jpg'), type: 'jpeg', quality: 88 });
  await desk.keyboard.down('KeyW'); await desk.waitForTimeout(1500); await desk.keyboard.up('KeyW');
  check('desktop: W walks again after chatting', !near((await see(desk)).me, before, 0.05));

  console.log('--- talking, from a phone');
  await phone.tap('#chat .wwwad-button');
  p = await see(phone);
  check('phone: the Chat button opens the text box', p.chatOpen && p.focus === 'wwwad-input', p);
  await phone.screenshot({ path: path.join(SHOTS, 'presence_phone_chat_open.jpg'), type: 'jpeg', quality: 88 });
  await phone.fill('#chat .wwwad-input', '<b>sure</b> & see you there');
  await phone.tap('#chat .wwwad-send');
  const reply = HOSTILE_NAME.slice(0, 24) + '<b>sure</b> & see you there';
  check('desktop hears the phone, markup and all, as plain text', await until(desk, `[...document.querySelectorAll('#chat .wwwad-line')].some((l) => l.textContent === ${JSON.stringify(reply)})`), (await see(desk)).lines);
  check('nothing typed into chat became an element', (await desk.evaluate(() => document.querySelectorAll('#chat .wwwad-line b').length === document.querySelectorAll('#chat .wwwad-line:not(.sys)').length && window.__xss === undefined)));
  check('phone: sending closes the text box', !(await see(phone)).chatOpen);

  console.log('--- the Places menu');
  await desk.click('#placesBtn'); await desk.click('#places button:nth-child(3)'); await desk.waitForTimeout(1500);
  d = await see(desk);
  check('desktop jumped to ' + AT.third[0], near(d.me, AT.third[1], 1.3), d.me);
  check('phone sees the desktop there: the server allowed the jump', await until(phone, `(() => { const t = __dbg.visitors()[0].target; return Math.hypot(t[0] - ${d.me[0]}, t[2] - ${d.me[1]}) < 0.1; })()`), (await see(phone)).others);

  console.log('--- leaving and coming back');
  await desk.reload(); await desk.waitForFunction('window.__ready === true', null, { timeout: 120000 });
  check('phone is told who left', await until(phone, `[...document.querySelectorAll('#chat .wwwad-line')].some((l) => l.textContent === 'Ada left')`), (await see(phone)).lines);
  check('desktop: still signed in and remembered, she is a denizen again without being asked', (await until(desk, 'document.body.dataset.net === "on"')) && !(await shown(desk, '#who')) && (await see(desk)).mode === 'walk', await see(desk));
  check('and the phone sees her, under the same name and colour', await until(phone, '__dbg.visitors().length === 1 && __dbg.visitors()[0].name === "Ada" && __dbg.visitors()[0].colour === "#ff2e88"'), (await see(phone)).others);

  console.log('--- changing name, and signing out');
  check('desktop: a denizen has a You button beside Chat', (await shown(desk, '#chat .wwwad-me')) && (await shown(desk, '#chat .wwwad-button')));
  await desk.click('#chat .wwwad-me');
  check('desktop: it opens the panel with her name, to change it or to sign out', (await shown(desk, '#who')) && (await desk.inputValue('#name')) === 'Ada' && (await desk.textContent('#who .wwwad-go')) === 'Change' && (await shown(desk, '#who .wwwad-out')), await see(desk));
  await desk.screenshot({ path: path.join(SHOTS, 'presence_desktop_you.jpg'), type: 'jpeg', quality: 88 });
  await desk.fill('#name', 'Countess'); await desk.click('#swatches button:nth-child(3)'); await desk.click('#who .wwwad-go');
  check('phone sees her under the new name and colour', await until(phone, '__dbg.visitors().length === 1 && __dbg.visitors()[0].name === "Countess" && __dbg.visitors()[0].colour === "#b06bff"'), (await see(phone)).others);
  check('desktop: and she is still a denizen', await until(desk, 'document.body.dataset.net === "on" && __dbg.visitors().length === 1'));
  d = await see(desk);
  await desk.click('#chat .wwwad-me');
  await signIn(desk, null, () => desk.click('#who .wwwad-out', LONG));
  check('desktop: signing out brings her back a watcher, where she stood, with sign-in on offer', (await until(desk, 'document.body.dataset.net === "watch" && document.querySelector("#chat .wwwad-join").textContent === "Sign in with Google"')) && near((await see(desk)).me, d.me, 0.05), await see(desk));
  check('phone sees her go', await until(phone, '__dbg.visitors().length === 0'));
  await signIn(desk, () => desk.click('#chat .wwwad-join', LONG));
  check('desktop: signing in again asks who she wants to be', await until(desk, '!document.getElementById("who").hidden'));
  await desk.fill('#name', 'Ada'); await desk.press('#name', 'Enter');
  check('desktop joins in again and the phone sees her', await until(phone, '__dbg.visitors().length === 1 && __dbg.visitors()[0].name === "Ada"'));
  check('desktop sees the phone again', await until(desk, '__dbg.visitors().length === 1'));

  console.log('--- the server goes away');
  const port = server.port;
  await server.stop();
  check('desktop: everyone vanishes and the chat goes', await until(desk, '__dbg.visitors().length === 0 && document.body.dataset.net === "off" && getComputedStyle(document.getElementById("chat")).display === "none"'));
  check('phone: everyone vanishes and the chat goes', await until(phone, '__dbg.visitors().length === 0 && document.body.dataset.net === "off" && getComputedStyle(document.getElementById("chat")).display === "none"'));
  await desk.focus('#view');
  const alone = (await see(desk)).me;
  await desk.keyboard.down('KeyW');                         // she reloaded not long ago, and a software-rendered page is slow for its first seconds: wait for the walk, not for a fixed time
  const walkedAlone = await until(desk, `Math.hypot(__dbg.P.x - ${alone[0]}, __dbg.P.z - ${alone[1]}) > 0.3`);
  await desk.keyboard.up('KeyW');
  d = await see(desk);
  check('desktop: still walking, alone', d.mode === 'walk' && walkedAlone, { from: alone, to: d.me });

  console.log('--- and comes back');
  server = await startServer({ place: PLACE, page: PAGE, port });
  check('desktop finds the phone again without reloading', await until(desk, '__dbg.visitors().length === 1 && document.body.dataset.net === "on"', 60000));
  check('phone finds the desktop again without reloading', await until(phone, '__dbg.visitors().length === 1 && document.body.dataset.net === "on"', 60000));

  check('no page errors or warnings on either page', errs.length === 0, errs);
  for (const browser of browsers) await browser.close();
  await server.stop();
  if (fails.length) { console.log(fails.length + ' check(s) FAILED: ' + fails.join('; ')); process.exit(1); }
  console.log('all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
