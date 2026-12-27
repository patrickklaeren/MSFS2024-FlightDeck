import test from 'node:test';
import assert from 'node:assert/strict';
import { Fleet, aircraftName, typeOf } from '../src/aircraft.js';

// Coherent's list nodes return a total size, then expose items by absolute index.
function list(read) {
    let rows;
    let start, end;
    return {
        async requestRange(offset, count) {
            rows = read();
            start = offset;
            end = offset + count;
            return rows.length;
        },
        async getElement(index) {
            assert.ok(index >= start && index < end, 'Index outside the loaded range');
            return rows[index];
        }
    };
}

function simulator(category = 'PLANETYPE_ALL') {
    const cessna = { aircraftId: 0, variationId: 'land', variationIndex: 0, displayName: 'Cessna 172', category: 'AIRPLANE' };
    const floats = { ...cessna, variationId: 'floats', variationIndex: 1 };
    const jet = { aircraftId: 42, variationId: 'neo', variationIndex: 2, displayName: 'A320neo', category: 'AIRPLANE' };
    const locked = { aircraftId: 7, variationId: 'bell', variationIndex: 0, category: 'HELICOPTER', isUsable: false };
    const state = {
        category, current: cessna, details: cessna, paint: 'land:0',
        rows: [locked, null, cessna, jet], calls: []
    };
    function action(name, apply = () => {}) {
        return { async request(value) {
            state.calls.push([name, value]);
            apply(value);
        } };
    }
    function load(row) {
        assert.ok(row, 'Simulator received an unknown aircraft or variant');
        state.current = state.details = row;
        state.paint = row.variationId + ':0';
    }
    const config = {
        Details: async () => state.details,
        SetAircraftForConfigurator: action('aircraft', key => {
            load([cessna, floats, jet].find(row => row.aircraftId + '||' + row.variationIndex === key));
        }),
        Items: list(() => state.details === jet ? [] : [cessna, floats].map(row => ({
            id: row.variationId, isSelected: row === state.details
        }))),
        SelectItem: action('variant', id => load([cessna, floats].find(row => row.variationId === id))),
        Liveries: list(() => [0, 1, 2].map(n => {
            const id = state.details.variationId + ':' + n;
            return { id, isSelected: id === state.paint, isDisabled: n === 2 };
        })),
        SaveVariationId: action('paint', id => { state.paint = id; })
    };
    const api = {
        FilteredCategory: async () => state.category,
        SetAircraftCategoryFilter: action('filter', value => { state.category = value; }),
        UpdateAircraftList: action('update'),
        AircraftList: list(() => state.rows.map(row => row && { ...row })),
        CurrentAircraft: async () => state.current,
        Configurator: config
    };
    return { api, config, state, fleet: new Fleet(api) };
}

test('native category, role and model group aircraft without relying on livery or publisher', () => {
    for (const [code, expected] of Object.entries({
        AIRLINER: 'Airliners', JET: 'Jets', TURBO: 'Turboprops', PROPELLER: 'Pistons',
        ROTORCRAFT: 'Helicopters', GLIDER: 'Gliders', OTHER: 'Other'
    })) {
        assert.equal(typeOf({ category: 'PLANETYPE_' + code }), expected, code);
    }
    for (const [modelName, expected] of Object.entries({
        'A320neo': 'Airliners', 'Citation CJ4': 'Jets', 'ATR 72-600': 'Turboprops',
        'Skyhawk': 'Pistons', 'DHC-2 Beaver': 'Pistons', 'Unlisted': 'Other'
    })) {
        assert.equal(typeOf({ category: 'AIRPLANE', modelName, creator: 'Citation', variation: 'A320' }), expected, modelName);
    }
    assert.equal(typeOf({ category: 'AIRPLANE', uiTypeRole: 'Twin Engine TurboProp' }), 'Turboprops');
    assert.equal(aircraftName({ brandName: 'Cessna', modelName: '172' }), 'Cessna 172');
});

test('a generic model code can fall back to the display name without merging configurations', () => {
    for (const suffix of ['CFM | SL', 'CFM | WF', 'IAE | SL', 'IAE | WF']) {
        assert.equal(typeOf({ category: 'AIRPLANE', modelName: 'FNX', displayName: 'Airbus A320 | ' + suffix }), 'Airliners');
    }
    assert.equal(typeOf({ modelName: 'Generic', displayName: 'Bell 407' }), 'Helicopters');
    assert.equal(typeOf({ category: 'UNKNOWN', displayName: 'DG Aviation DG-1001' }), 'Gliders');
    assert.equal(typeOf({ category: 'TURBOJET', displayName: 'Jet' }), 'Jets');
    assert.equal(typeOf({ modelName: 'Generic', displayName: 'Custom', creator: 'Airbus A320' }), 'Other');
});

test('open lists all types in order and close restores the native tab', async () => {
    const { fleet, state } = simulator('PLANETYPE_ROTORCRAFT');
    state.rows.push({ category: 'PLANETYPE_PROPELLER', displayName: 'Archer' });
    await fleet.open();
    assert.deepEqual(state.calls.slice(0, 2), [['filter', 'PLANETYPE_ALL'], ['update', '']]);
    assert.deepEqual(fleet.planes.map(p => p.displayName || p.category), ['A320neo', 'Archer', 'Cessna 172', 'HELICOPTER']);
    assert.equal(fleet.current.variationId, 'land');
    assert.equal(fleet.paints[0].isSelected, true);
    await fleet.close();
    assert.deepEqual(state.calls.slice(-2), [['filter', 'PLANETYPE_ROTORCRAFT'], ['update', '']]);
    const count = state.calls.length;
    await fleet.select(fleet.planes[0]);
    assert.equal(state.calls.length, count);
});

test('reopening with an active configurator preserves the livery', async () => {
    const { fleet, state } = simulator();
    state.paint = 'land:1';
    await fleet.open();
    assert.equal(fleet.paints[1].isSelected, true);
    assert.deepEqual(state.calls, [['update', '']]);
});

test('only selectable rows and enabled, unselected paints are sent', async () => {
    const { fleet, state } = simulator();
    await fleet.open();
    state.calls.length = 0;
    await fleet.select(fleet.planes.find(p => p.isUsable === false));
    await fleet.select({ ...fleet.planes[0] });
    await fleet.select(fleet.planes[0]);
    assert.equal(fleet.current.variationId, 'neo');
    await fleet.choose(fleet.paints[0], false);
    await fleet.choose(fleet.paints[2], false);
    await fleet.choose(fleet.paints[1], false);
    assert.equal(fleet.paints.find(p => p.isSelected).id, 'neo:1');
    await fleet.close();
    assert.deepEqual(state.calls, [['aircraft', '42||2'], ['paint', 'neo:1']]);
});

test('a large library can select a paint beyond the first range and wait for confirmation', async () => {
    const { fleet, config, state } = simulator();
    const rows = Array.from({ length: 503 }, (_, i) => ({ id: 'land:' + i, isSelected: i === 0 }));
    let readsSinceChange = 0;
    config.Liveries = list(() => {
        if (state.paint === 'land:0' || ++readsSinceChange <= 2) return rows;
        return rows.map(p => ({ ...p, isSelected: p.id === state.paint }));
    });
    await fleet.open();
    await fleet.choose(fleet.paints[502], false);
    assert.equal(fleet.paints.find(p => p.isSelected).id, 'land:502');
});

test('changing variant replaces paints and keeps the new variant on reselect', async () => {
    const { fleet, state } = simulator();
    await fleet.open();
    const oldPaint = fleet.paints[1];
    const original = fleet.row;
    await fleet.choose(fleet.variants[1], true);
    assert.equal(fleet.current.variationId, 'floats');
    assert.equal(fleet.paints[1].id, 'floats:1');
    await fleet.choose(oldPaint, false);
    assert.equal(state.paint, 'floats:0');
    await fleet.select(fleet.planes[0]);
    await fleet.select(original);
    assert.deepEqual(state.calls.at(-1), ['aircraft', '0||1']);
    assert.equal(fleet.current.variationId, 'floats');
});

test('a released configurator or externally changed aircraft blocks stale choices', async () => {
    const { fleet, state } = simulator();
    await fleet.open();
    state.calls.length = 0;
    state.details = null;
    await assert.rejects(fleet.choose(fleet.paints[1], false), /Aircraft changed/);
    state.details = state.current;
    state.current = { variationId: 'another' };
    await assert.rejects(fleet.choose(fleet.variants[1], true), /Aircraft changed/);
    assert.deepEqual(state.calls, []);
});

test('a failed refresh cannot apply a paint from the last aircraft to the new one', async () => {
    const { fleet, config, state } = simulator();
    await fleet.open();
    const oldPaint = fleet.paints[1];
    config.Liveries = list(() => { throw new Error('Liveries unavailable'); });
    await assert.rejects(fleet.select(fleet.planes[0]), /Liveries unavailable/);
    assert.equal(state.current.variationId, 'neo');
    await fleet.choose(oldPaint, false);
    assert.equal(state.paint, 'neo:0');
    assert.ok(!fleet.paints.includes(oldPaint));
});

test('confirming a livery excludes unrelated paints returned in the same frame', async () => {
    const { fleet, config } = simulator();
    await fleet.open();
    config.Liveries = list(() => [{ id: 'land:1', isSelected: true }, { id: 'neo:0' }]);
    await fleet.choose(fleet.paints[1], false);
    assert.deepEqual(fleet.paints.map(p => p.id), ['land:1']);
});

test('closing while MSFS checks the current aircraft cancels a pending paint choice', async () => {
    const { fleet, config, state } = simulator('PLANETYPE_JET');
    await fleet.open();
    const pending = Promise.withResolvers();
    config.Details = () => pending.promise;
    const choice = fleet.choose(fleet.paints[1], false);
    await fleet.close();
    pending.resolve(state.details);
    await assert.rejects(choice, /Aircraft changed/);
    assert.equal(state.category, 'PLANETYPE_JET');
    assert.equal(state.paint, 'land:0');
});

test('opening waits for the fleet and filters out paints still published for the previous aircraft', async () => {
    const { fleet, api, config, state } = simulator();
    let first = true;
    api.AircraftList = list(() => {
        if (!first) return state.rows;
        first = false;
        return [];
    });
    const frames = [[], [{ id: 'neo:0' }], [{ id: 'neo:0' }, { id: 'land:1' }]];
    config.Liveries = list(() => frames.shift() || [{ id: 'land:1' }]);
    await fleet.open();
    assert.deepEqual(fleet.paints.map(p => p.id), ['land:1']);
});

test('a late B response cannot overwrite A after a rapid A to B to A switch', async () => {
    const { fleet, config, state } = simulator();
    await fleet.open();
    const original = fleet.row;
    const oldPaint = fleet.paints[1];
    const started = Promise.withResolvers();
    const late = Promise.withResolvers();
    config.Liveries = {
        async requestRange() { return 1; },
        async getElement() {
            const id = state.details.variationId;
            if (id === 'neo') {
                started.resolve();
                await late.promise;
            }
            return { id: id + ':0', isSelected: true, imageUrl: id + '.jpg' };
        }
    };
    const pending = fleet.select(fleet.planes[0]);
    assert.equal(fleet.current, null);
    assert.equal(fleet.row, null);
    assert.deepEqual(fleet.paints, []);
    assert.deepEqual(fleet.variants, []);
    await started.promise;
    await fleet.choose(oldPaint, false);
    await fleet.select(original);
    late.resolve();
    await assert.rejects(pending, /Aircraft changed/);
    assert.equal(fleet.row, original);
    assert.equal(fleet.current.variationId, 'land');
    assert.equal(fleet.variants.find(v => v.isSelected).id, 'land');
    assert.deepEqual(fleet.paints, [{ id: 'land:0', isSelected: true, imageUrl: 'land.jpg' }]);
    assert.deepEqual(state.calls.slice(1), [['aircraft', '42||2'], ['aircraft', '0||0']]);
});

test('a previous variant list and a partially populated livery frame are retried together', async () => {
    const { fleet, config } = simulator();
    await fleet.open();
    const variants = [[{ id: 'land', isSelected: true }], [{ id: 'neo', isSelected: true }]];
    const paints = [[{ id: 'land:0' }], [{ id: 'land:0' }, { id: 'neo:0' }]];
    config.Items = list(() => variants.shift() || [{ id: 'neo', isSelected: true }, { id: 'neo-freighter' }]);
    config.Liveries = list(() => paints.shift() || [{ id: 'neo:0' }, { id: 'neo:1', isSelected: true }]);
    await fleet.select(fleet.planes[0]);
    assert.deepEqual(fleet.variants.map(v => v.id), ['neo', 'neo-freighter']);
    assert.deepEqual(fleet.paints.map(p => p.id), ['neo:0', 'neo:1']);
    assert.equal(fleet.paints[1].isSelected, true);
});

test('aircraft changes keep polling through a long empty livery interval', async () => {
    const { fleet, config } = simulator();
    await fleet.open();
    const start = Date.now();
    config.Liveries = list(() => Date.now() - start < 1400 ? [] : [{id: 'neo:3', isSelected: true}]);
    await fleet.select(fleet.planes[0]);
    assert.deepEqual(fleet.paints.map(p => p.id), ['neo:3']);
});

test('shared variation IDs still require the right aircraft and fresh liveries', async () => {
    const { fleet, config, state } = simulator();
    const original = state.current;
    state.rows[3].variationId = 'land';
    let reads = 0;
    config.Liveries = list(() => {
        if (state.current === original || ++reads === 1) {
            return [{ id: 'land:0', title: 'Cessna white', isSelected: true }];
        }
        return [
            { id: 'land:0', title: 'Cessna white' },
            { id: 'land:0', title: 'Jet blue', isSelected: state.paint === 'land:0' },
            { id: 'land:1', title: 'Jet red', isSelected: state.paint === 'land:1' }
        ];
    });
    await fleet.open();
    assert.equal(fleet.row.aircraftId, 0);
    let stale = true;
    config.Details = async () => {
        if (!stale) return state.details;
        stale = false;
        return original;
    };
    await fleet.select(fleet.planes[0]);
    assert.equal(fleet.current.aircraftId, 42);
    assert.deepEqual(fleet.paints.map(p => p.title), ['Jet blue', 'Jet red']);
    await fleet.choose(fleet.paints[1], false);
    assert.deepEqual(fleet.paints.map(p => p.title), ['Jet blue', 'Jet red']);
    state.current = original;
    await assert.rejects(fleet.choose(fleet.paints[0], false), /Aircraft changed/);
    assert.deepEqual(state.calls.slice(1), [['aircraft', '42||2'], ['paint', 'land:1']]);
});

test('the aircraft is checked again after loading the livery list', async () => {
    const { fleet, config, state } = simulator();
    await fleet.open();
    const original = state.current;
    config.Liveries = list(() => {
        state.current = original;
        return [{ id: 'neo:0', isSelected: true }];
    });
    await assert.rejects(fleet.select(fleet.planes[0]), /Aircraft changed/);
    assert.equal(fleet.current, null);
    assert.deepEqual(fleet.paints, []);
    assert.deepEqual(fleet.variants, []);
});

test('unrecognised variant IDs hide variant controls without blocking confirmed liveries', async () => {
    const { fleet, config, state } = simulator();
    config.Items = list(() => [{ id: 'unrelated', isSelected: true }, { id: 'other' }]);
    await fleet.open();
    assert.deepEqual(fleet.variants, []);
    assert.equal(fleet.current.variationId, 'land');
    assert.equal(fleet.paints.length, 3);
    await fleet.choose(fleet.paints[1], false);
    assert.equal(state.paint, 'land:1');
    assert.equal(fleet.paints[1].isSelected, true);
});

test('opening an ambiguous variation without aircraft IDs cannot select a different aircraft', async () => {
    const { fleet, state } = simulator();
    state.rows[3].variationId = 'land';
    state.current = state.details = { variationId: 'land' };
    await fleet.open();
    assert.deepEqual(state.calls, [['update', '']]);
    assert.equal(fleet.current, null);
    assert.deepEqual(fleet.paints, []);
});

// In a live simulator test, switching the C172 from G1000 to Cargo succeeded on the
// map even when the selector could no longer confirm its original row.
function modularCessna(owner, cargoId) {
    const sim = simulator();
    const { config, state } = sim;
    const g1000 = state.current;
    g1000.variationDisplayName = 'G1000';
    const cargo = { ...g1000, aircraftId: owner, variationId: cargoId,
        variationIndex: 1, variationDisplayName: 'Cargo' };
    config.Items = list(() => [
        { id: 'land', title: 'G1000', isSelected: state.current === g1000 },
        { id: 'cargo', title: 'Cargo', isSelected: state.current === cargo }
    ]);
    config.SelectItem.request = async id => {
        state.calls.push(['variant', id]);
        state.current = state.details = state.rows[2] = id === 'cargo' ? cargo : g1000;
        state.paint = state.current.variationId + ':0';
    };
    config.Liveries = list(() => Array.from({ length: state.current === cargo ? 7 : 16 }, (_, i) => {
        const id = state.current.variationId + ':' + i;
        return { id, title: state.current.variationDisplayName + ' ' + i, isSelected: state.paint === id };
    }));
    return sim;
}

test('C172 owner changes keep the original slot and recover sixteen G1000 and seven Cargo paints', async () => {
    const { fleet, state } = modularCessna(93, 'cargo');
    await fleet.open();
    const original = fleet.row;
    const oldPaint = fleet.paints[1];
    await fleet.choose(fleet.variants[1], true);
    assert.equal(fleet.row, original);
    assert.equal(fleet.row.aircraftId, 93);
    assert.equal(fleet.row.variationIndex, 1);
    assert.equal(fleet.paints.length, 7);
    assert.equal(fleet.variants.find(item => item.isSelected).title, 'Cargo');
    await fleet.choose(oldPaint, false);
    assert.equal(state.paint, 'cargo:0');
    await fleet.choose(fleet.variants[0], true);
    assert.equal(fleet.row, original);
    assert.equal(fleet.row.aircraftId, 0);
    assert.equal(fleet.row.variationIndex, 0);
    assert.equal(fleet.paints.length, 16);
    assert.equal(fleet.variants.find(item => item.isSelected).title, 'G1000');
    assert.deepEqual(state.calls.filter(([name]) => name !== 'update'), [['variant', 'cargo'], ['variant', 'land']]);
});

test('configurator IDs can differ from native variant IDs without relabelling a previous livery', async () => {
    const { fleet, state } = modularCessna(0, 'cargo-native');
    await fleet.open();
    await fleet.choose(fleet.variants[1], true);
    assert.equal(fleet.row.variationId, 'cargo-native');
    assert.equal(fleet.variants.find(item => item.isSelected).id, 'cargo');
    assert.equal(fleet.paints.length, 7);
    assert.ok(fleet.paints.every(p => p.id.startsWith('cargo-native:')));
    await fleet.choose(fleet.paints[6], false);
    assert.equal(state.paint, 'cargo-native:6');
    assert.equal(fleet.variants.find(item => item.isSelected).id, 'cargo');
    await fleet.choose(fleet.variants[0], true);
    assert.equal(fleet.row.variationId, 'land');
    assert.equal(fleet.paints.length, 16);
});

test('read-only recovery after a lost command response verifies the new owner without repeating the write', async () => {
    const { fleet, config, state } = modularCessna(93, 'cargo');
    await fleet.open();
    const original = fleet.row;
    const apply = config.SelectItem.request;
    config.SelectItem.request = async id => {
        await apply(id);
        throw new Error('Lost response');
    };
    await assert.rejects(fleet.choose(fleet.variants[1], true), /Lost response/);
    assert.equal(fleet.paints.length, 0);
    assert.equal(await fleet.recover(), true);
    assert.equal(fleet.row, original);
    assert.equal(fleet.row.aircraftId, 93);
    assert.equal(fleet.paints[0].id, 'cargo:0');
    assert.deepEqual(state.calls, [['update', ''], ['variant', 'cargo'], ['update', '']]);
});

test('closing during a recovery read cannot repopulate the selector or change an aircraft', async () => {
    const { fleet, state, api } = simulator();
    await fleet.open();
    const wait = Promise.withResolvers();
    const read = Promise.withResolvers();
    api.CurrentAircraft = () => { read.resolve(); return wait.promise; };
    const recovery = fleet.recover();
    await read.promise;
    await fleet.close();
    wait.resolve(state.current);
    await assert.rejects(recovery, /Aircraft changed/);
    assert.equal(fleet.row, null);
    assert.deepEqual(fleet.paints, []);
    assert.deepEqual(state.calls, [['update', ''], ['update', '']]);
});

test('refreshing the inventory reacquires a released configurator and preserves a read-only aircraft row', async () => {
    const { fleet, config, state, api } = modularCessna(93, 'cargo-native');
    api.AircraftList = list(() => state.rows.map(row => row && Object.freeze(Object.create(row))));
    await fleet.open();
    const original = fleet.row;
    assert.equal(original.displayName, 'Cessna 172');
    const apply = config.SelectItem.request;
    config.SelectItem.request = async id => {
        await apply(id);
        api.Configurator = { ...config };
        config.Details = async () => null;
    };
    await fleet.choose(fleet.variants[1], true);
    assert.equal(fleet.row, original);
    assert.equal(fleet.row.aircraftId, 93);
    assert.equal(fleet.row.variationId, 'cargo-native');
    assert.equal(fleet.paints.length, 7);
    assert.equal(fleet.variants.find(v => v.isSelected).id, 'cargo');
    assert.deepEqual(state.calls, [['update', ''], ['variant', 'cargo'], ['update', '']]);
});
