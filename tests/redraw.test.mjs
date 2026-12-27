import test from 'node:test';
import assert from 'node:assert/strict';
import { createRedraw } from '../src/redraw.js';

function fixture(t) {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const frames = new Map(), events = new Map(), panel = {style:{}};
    const root = {
        style:{},
        addEventListener(name, fn) { events.set(name, fn); },
        removeEventListener(name, fn) { if (events.get(name) === fn) events.delete(name); }
    };
    let id = 0;
    globalThis.window = {
        requestAnimationFrame(fn) { frames.set(++id, fn); return id; },
        cancelAnimationFrame(key) { frames.delete(key); }
    };
    const shades = [];
    const paint = createRedraw(root, panel, color => shades.push(color));
    t.after(() => { paint.dispose(); delete globalThis.window; });
    const step = () => {
        assert.equal(frames.size, 1);
        frames.values().next().value();
        return panel.style.backgroundColor;
    };
    return {events, panel, shades, paint, frames, step};
}

test('opening and native resource completion repaint the complete backing on two separate frames, then idle', t => {
    const {paint, step, frames, shades, panel} = fixture(t);
    paint.redraw(true);
    for (let i = 0; i < 30; i++) paint.redraw();
    const first = step();
    assert.notEqual(step(), first);
    assert.ok(first);
    assert.equal(shades.length, 2);
    assert.notEqual(shades[0], shades[1]);
    assert.equal(frames.size, 0);
    assert.equal(panel.style.visibility, undefined);
    t.mock.timers.tick(1000);
    assert.equal(frames.size, 0);
});

test('typing and paging without pointer motion still refresh, input focus includes the surround', t => {
    const {paint, events, step, frames, shades} = fixture(t);
    events.get('input')({});
    const first = step();
    paint.redraw();
    assert.notEqual(step(), first);
    step();
    assert.equal(shades.length, 0);
    assert.equal(frames.size, 0);
    events.get('focus')();
    step(); step();
    assert.equal(shades.length, 2);
});

test('selection waits through the first frame, even with more events, and close cancels scheduled work', async t => {
    const {paint, events, step, frames} = fixture(t);
    let ready = false;
    const presented = paint.present().then(() => { ready = true; });
    step();
    await Promise.resolve();
    assert.equal(ready, false);
    events.get('mouseover')({});
    step();
    await presented;
    assert.equal(ready, true);
    const onClose = paint.present();
    paint.dispose();
    await onClose;
    assert.equal(frames.size, 0);
    assert.equal(events.size, 0);
});

test('a stalled animation clock cannot block store requests or run a late frame after disposal', async t => {
    const {paint, frames, panel} = fixture(t);
    const finish = paint.present();
    const late = frames.values().next().value;
    // Each fallback schedules the next relative to the current mock clock.
    t.mock.timers.tick(60);
    t.mock.timers.tick(60);
    assert.equal(frames.size, 0);
    await finish;
    const finalColor = panel.style.backgroundColor;
    assert.ok(finalColor);
    paint.dispose();
    late();
    assert.equal(panel.style.backgroundColor, finalColor);
    assert.equal(frames.size, 0);
});
