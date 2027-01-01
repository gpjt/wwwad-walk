// The page exactly as published, for a site whose visitors walk: wwwad-core's checks of the published page, and between them
// real input on the walking controls: keys, the mouse, the touch joystick and the Full screen button.
//   node node_modules/wwwad-walk/test/tools/prod.cjs [desktop|touch]       (from a site's folder)
// What the page must provide is in this repository's docs/TESTING.md.
const { published } = require('wwwad-core/test/tools/prod.cjs');

const st = (page) => page.evaluate(() => { const c = document.getElementById('view'); return { mode: document.body.dataset.mode, canvas: [c.width, c.height], hint: document.getElementById('hint').className, lock: document.pointerLockElement === c }; });

async function started(page, { check, touch }) {
  let s = await st(page);
  check('it starts in walk mode', s.mode === 'walk', s);
  if (!touch) {
    await page.keyboard.down('KeyW'); await page.waitForTimeout(2000); await page.keyboard.up('KeyW');
    await page.mouse.move(400, 260); await page.mouse.down(); await page.mouse.move(480, 270, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(500);
    s = await st(page); console.log('after W and a drag on the view', JSON.stringify(s));
    check('dragging looks around without taking hold of the mouse (pointer lock)', s.lock === false, s);
    await page.mouse.click(450, 260); await page.waitForTimeout(800);
    s = await st(page); console.log('after a plain click on the view', JSON.stringify(s));
    check('a plain click does not take hold of the mouse either', s.lock === false, s);
    check('the hint fades once you move', /\bgone\b/.test(s.hint), s);
  } else {
    const fire = (type, id, x, y) => page.evaluate(([type, id, x, y]) => { document.getElementById('view').dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: id === 11 })); }, [type, id, x, y]);
    await fire('pointerdown', 11, 90, 640); await fire('pointermove', 11, 90, 590); await page.waitForTimeout(2500); await fire('pointerup', 11, 90, 590);
    s = await st(page); console.log('after joystick', JSON.stringify(s));
    check('the hint fades once the joystick is used', /\bgone\b/.test(s.hint), s);
    check('touch does not take hold of the mouse', s.lock === false, s);
    // A touch may be numbered below zero: an iPhone's are large numbers, some of them negative. The number says which touch it
    // is and nothing else, so a thumb numbered so holds the joystick as any other does, and a second thumb does not take it.
    const joyAt = () => page.evaluate(() => { const joy = document.getElementById('joy'); return joy.classList.contains('on') ? joy.style.left : 'off'; });
    await fire('pointerdown', -1073741822, 90, 640); await fire('pointermove', -1073741822, 90, 590);
    const held = await joyAt();
    await fire('pointerdown', -5, 130, 500);
    const second = await joyAt();
    await fire('pointerup', -5, 130, 500); await fire('pointerup', -1073741822, 90, 590);
    check('a thumb whose number is below zero holds the joystick, and a second thumb on that side does not take it', held === '90px' && second === '90px' && (await joyAt()) === 'off', { held, second });
  }
}

async function settled(page, { check, touch }) {
  const s = await st(page);
  check('still in walk mode after 6 s', s.mode === 'walk', s);
  if (touch) return;
  // The Full screen button stays lit for as long as the page is full screen.
  const lit = () => page.evaluate(() => ({ pressed: document.getElementById('fsBtn').getAttribute('aria-pressed'), full: !!document.fullscreenElement, border: getComputedStyle(document.getElementById('fsBtn')).borderTopColor }));
  const off = await lit();
  await page.click('#fsBtn'); await page.waitForFunction(() => !!document.fullscreenElement && document.getElementById('fsBtn').getAttribute('aria-pressed') === 'true', null, { timeout: 8000 }).catch(() => {});       // the page hears of the change a frame or so after it happens
  const on = await lit();
  await page.keyboard.press('KeyW'); await page.waitForTimeout(100);
  check('walking after clicking Full screen does not put the browser\'s focus ring on the button', await page.evaluate(() => document.activeElement.id === 'view' && !document.getElementById('fsBtn').matches(':focus-visible')));
  await page.evaluate(() => document.exitFullscreen()); await page.waitForFunction(() => !document.fullscreenElement && document.getElementById('fsBtn').getAttribute('aria-pressed') === 'false', null, { timeout: 8000 }).catch(() => {});
  const after = await lit();
  check('the Full screen button is lit while full screen and not otherwise', off.pressed === 'false' && on.full && on.pressed === 'true' && on.border !== off.border && after.pressed === 'false' && after.border === off.border, { off, on, after });
}

published({ started, settled }).catch((e) => { console.error(e); process.exit(1); });
