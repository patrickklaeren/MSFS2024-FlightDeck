import test from 'node:test';
import assert from 'node:assert/strict';
import { watchMenu } from '../src/navigation.js';

function menu(t, skip = true) {
    const clicks = [], events = [], changes = [], listeners = new Map();
    let poll, now = 0;
    t.mock.method(globalThis, 'setInterval', fn => { poll = fn; });
    t.mock.method(Date, 'now', () => now);
    const input = (type, isTrusted = true) => listeners.get(type)?.({ type, isTrusted });
    function control(name) {
        return {
            name, opacity: 1,
            closest() { return this.disabled; },
            getBoundingClientRect: () => ({ left: 10, top: 20, width: 60, height: 30 }),
            contains(hit) { return hit === this; },
            dispatchEvent({ type }) {
                events.push(type);
                input(type, false);
                if (type === 'click') clicks.push(name);
            }
        };
    }
    const start = control('Start'), home = control('Free Flight'), map = control('Aircraft');
    const selectors = {
        '[name="Startpage"] [name="TileButton_Start_Special"]': start,
        '[name="Homepage"] [name="Home_TileRegular_Freeflight"]': home,
        '[name="FreeFlightPage"] [name="FreeFlight_AircraftButton"]': map
    };
    const state = { start, home, map, clicks, events, changes, input, listeners };
    globalThis.window = {
        getComputedStyle: node => node,
        addEventListener: (type, fn) => listeners.set(type, fn),
        removeEventListener: type => listeners.delete(type)
    };
    globalThis.document = {
        querySelector(selector) {
            if (selector.includes('MasterPage_InGame')) return state.flying;
            return selectors[selector] === state.page ? state.page : null;
        },
        elementFromPoint: (x, y) => x === 40 && y === 35 ? state.hit : null,
        createEvent: () => ({ initMouseEvent(type) { this.type = type; } })
    };
    t.after(() => { delete globalThis.document; delete globalThis.window; });
    watchMenu(skip, button => changes.push(button));
    state.show = (page, count = 3, hit = page) => {
        Object.assign(state, { page, hit });
        for (let i = 0; i < count; i++) { now += 400; poll(); }
    };
    return state;
}

test('startup presses only Start and Free Flight once, then Back stays on Home', t => {
    const m = menu(t);
    m.show(m.start, 1);
    assert.deepEqual(m.clicks, []);
    m.show(m.start);
    assert.deepEqual(m.events, ['mouseover', 'mousedown', 'mouseup', 'click']);
    m.show(m.home);
    m.show(m.map);
    m.show(m.home);
    assert.deepEqual(m.clicks, ['Start', 'Free Flight']);
    assert.deepEqual(m.changes, [m.map, null]);
    assert.equal(m.listeners.size, 0);
});

test('skip off still tracks map entry, flight, return and hidden aircraft button', t => {
    const m = menu(t, false);
    m.show(m.start);
    m.show(m.home);
    m.show(m.map);
    m.flying = true;
    m.show(m.map);
    m.flying = false;
    m.show(m.map);
    m.map.opacity = 0;
    m.show(m.map);
    assert.deepEqual(m.changes, [m.map, null, m.map, null]);
    assert.deepEqual(m.clicks, []);
});

test('a disabled or covered tile cannot receive a click or click through a prompt', t => {
    const m = menu(t);
    m.home.disabled = true;
    m.show(m.home);
    m.home.disabled = false;
    m.show(m.home, 3, m.start);
    assert.deepEqual(m.events, []);
    m.show(m.home);
    assert.deepEqual(m.clicks, ['Free Flight']);
});

test('a map already open at startup disarms the shortcut', t => {
    const m = menu(t);
    m.show(m.map, 6);
    m.show(m.home);
    assert.deepEqual(m.clicks, []);
});

test('the startup shortcut expires after ten minutes', t => {
    const m = menu(t);
    m.show(null, 1501);
    m.show(m.start);
    assert.deepEqual(m.clicks, []);
});

for (const type of ['keydown', 'mousedown']) {
    test(`manual ${type} cancels automatic navigation only`, t => {
        const m = menu(t);
        m.show(m.start, 1);
        m.input(type);
        m.show(m.start);
        m.show(m.home);
        m.show(m.map);
        assert.deepEqual(m.clicks, []);
        assert.deepEqual(m.changes, [m.map]);
        assert.equal(m.listeners.size, 0);
    });
}
