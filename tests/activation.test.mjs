import test from 'node:test';
import assert from 'node:assert/strict';
import { bindActivation } from '../src/activation.js';

function fixture(t, deferClose = false) {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const capture = new Map(), listeners = new Map();
    const button = {
        title: 'Next page', clicks: 0, attached: true, disabled: false,
        addEventListener(type, fn) { listeners.set(type, fn); },
        contains(target) { return target === button; },
        getAttribute(name) { return name === 'aria-disabled' ? String(this.disabled) : null; }
    };
    globalThis.window = {
        addEventListener(type, fn, useCapture) {
            if (type.startsWith('mouse')) assert.equal(useCapture, true);
            capture.set(type, fn);
        },
        removeEventListener(type, fn) { if (capture.get(type) === fn) capture.delete(type); }
    };
    globalThis.document = {
        body: { contains: node => node === button && node.attached },
        elementFromPoint: x => x === 10 ? button : null
    };
    t.after(() => {
        delete globalThis.window;
        delete globalThis.document;
    });
    bindActivation(button, () => button.clicks++, deferClose);
    function send(type, props) {
        const e = { target: button, button: 0, stopPropagation() {},
            preventDefault() { this.prevented = true; }, ...props };
        capture.get(type)?.(e);
        if (e.target === button) listeners.get(type)?.(e);
        return e;
    }
    return { button, send, capture, tick: (ms = 0) => t.mock.timers.tick(ms) };
}

test('captured release handles focus-only clicks without removing the picker mid-gesture', t => {
    const { button, send, capture, tick } = fixture(t, true);
    const search = { closest: s => s === '.fd-search', blur() { this.blurred = true; } };
    document.activeElement = search;
    send('mousedown');
    assert.equal(search.blurred, true);
    send('mouseup', { target: search, clientX: 10, clientY: 20 });
    assert.equal(capture.size, 0);
    assert.equal(button.clicks, 0);
    tick(50);
    assert.equal(button.clicks, 1);
    send('click');
    assert.equal(button.clicks, 1);
});

test('repeated Next gestures count once each even with a missing, retargeted or duplicate click', t => {
    const { button, send, tick } = fixture(t);
    send('mousedown'); send('mouseup'); send('click'); send('click');
    assert.equal(button.clicks, 1);
    tick();
    assert.equal(button.clicks, 1);
    send('mousedown'); send('mouseup');
    send('mousedown'); send('mouseup'); send('click');
    tick();
    assert.equal(button.clicks, 3);
    send('mousedown'); send('click'); send('mouseup');
    tick();
    assert.equal(button.clicks, 4);
});

test('click-only commands, Enter and Space work without activating from key repeats', t => {
    const { button, send } = fixture(t);
    send('click'); send('click');
    assert.equal(button.clicks, 2);
    assert.equal(send('keydown', { key: 'Enter' }).prevented, true);
    send('click');
    send('keydown', { keyCode: 13, repeat: true });
    send('keydown', { keyCode: 32 });
    send('keydown', { key: 'Escape' });
    assert.equal(button.clicks, 4);
});

test('dragging off, secondary buttons and lost releases cancel without leaking window listeners', t => {
    const { button, send, capture, tick } = fixture(t);
    for (const type of ['mousedown', 'mouseup', 'click']) send(type, { button: 2 });
    send('mousedown'); send('mouseup', { clientX: 300 }); send('click');
    send('mousedown'); send('blur', { target: window }); send('mouseup');
    assert.equal(capture.size, 0);
    send('mousedown');
    tick(10001);
    assert.equal(capture.size, 0);
    assert.equal(button.clicks, 0);
});

test('a press never activates a disabled, replaced or removed row', t => {
    const { button, send, tick } = fixture(t);
    button.disabled = true;
    send('click'); send('keydown', { key: ' ' });
    send('mousedown');
    button.disabled = false;
    send('mouseup'); send('click');
    button.fdItem = { id: 1, name: 'Same title' };
    send('mousedown');
    button.fdItem = { id: 2, name: 'Same title' };
    send('mouseup'); send('click');
    tick();
    send('mousedown');
    button.attached = false;
    send('mouseup');
    tick(300);
    send('click');
    assert.equal(button.clicks, 0);
});
