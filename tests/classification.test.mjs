import test from 'node:test';
import assert from 'node:assert/strict';
import { aircraftName, typeOf } from '../src/aircraft.js';

test('Installed models match their actual families with only a broad AIRPLANE tag', () => {
    const examples = {
        Airliners: ['Boeing 307 Stratoliner', 'Airbus A330-300GE', 'Airbus A321LR', 'Airbus A350-900 ULR (No Cabin)'],
        Jets: ['Antonov AN-225', 'Boeing C-17A Globemaster III', 'Boom XB-1'],
        Turboprops: ['Cessna C408 SkyCourier', 'Cessna 408', 'DHC-6 Twin Otter', 'DHC-2 Turbo Beaver'],
        Pistons: ['Extra 330LT', 'Extra330LT', 'Beechcraft D18S Twin Beech', 'Cessna 404 Titan',
            'Cessna 188 AGtruck', 'Cessna 195 Businessliner', 'Cessna C400 Corvalis TT', 'Diamond Aircraft DV20',
            'De Havilland DHC-4 Caribou', 'Cessna 172 Skyhawk', 'Piper Archer'],
        Helicopters: ['Boeing CH-47D Chinook', 'Airbus Helicopters H225'],
        Other: ['Archer Midnight', 'Archer Aviation Midnight', 'Airship Industries Skyship 600']
    };
    for (const [type, models] of Object.entries(examples)) {
        for (const displayName of models) {
            assert.equal(typeOf({ category: 'AIRPLANE', modelName: 'Internal', displayName }), type, displayName);
        }
    }
});

test('0.1.3 QA aircraft use specific model matches when MSFS only supplies AIRPLANE', () => {
    const examples = {
        Pistons: ['Beechcraft D17 Staggerwing', 'D17S', 'Beechcraft Model 17 Staggerwing',
            'Cessna T207A Turbo Stationair 8 II', 'T-207A', 'CGS Hawk Arrow II', 'Hawk Arrow II',
            'Zivko Edge V2', 'Zivko Edge V3', 'Edge 540 V3', 'Zlin Aviation Shock Ultra',
            'Zlin Aviation Savage Cub', 'Zlin Aviation Norden'],
        Turboprops: ['Saab 340', 'Saab 340B', 'Short SC.7 Airliner', 'Shorts Skyvan',
            'Viking CL-415', 'Canadair CL415EAF'],
        Jets: ['BAe Hawk', 'Hawk T.1A', 'Hawk T2', 'Hawker 800XP'],
        Other: ['Hawker Hurricane', 'Hawking', 'D170', 'T2070', 'Saab 3400', 'SC.70',
            'CL-4150', 'Edge 5400', 'Zlin Aviation Prototype']
    };
    for (const [type, names] of Object.entries(examples)) {
        for (const displayName of names) {
            assert.equal(typeOf({ category: 'AIRPLANE', displayName, modelName: 'Internal' }), type, displayName);
        }
    }
    assert.equal(typeOf({ brandName: 'Saab', modelName: '340B' }), 'Turboprops');
    assert.equal(typeOf({ brandName: 'CGS', modelName: 'Hawk Arrow II' }), 'Pistons');
    assert.equal(typeOf({ category: 'AIRLINER', displayName: 'Saab 340B' }), 'Airliners');
    assert.equal(typeOf({ planeType: 'GLIDER', displayName: 'CGS Hawk Arrow II' }), 'Gliders');
});

test('word boundaries prevent embedded codes and longer numbers matching by accident', () => {
    for (const modelName of ['KA330', 'ETA320', 'CLASS172', 'CUSTOM-1729', 'A3300', 'PC-120', 'RV Surveyor']) {
        assert.equal(typeOf({ modelName, creator: 'Cessna', variation: 'Airbus A320' }), 'Other', modelName);
    }
    assert.equal(typeOf({ modelName: '404', brandName: 'Cessna' }), 'Pistons');
    assert.equal(typeOf({ modelName: 'Midnight', brandName: 'Archer' }), 'Other');
    assert.equal(typeOf({ modelName: 'Archer', displayName: 'Archer Midnight' }), 'Other');
    assert.equal(typeOf({ displayName: 'Cessna 404 Titan', category: 'PLANETYPE_TURBOPROP' }), 'Turboprops');
    assert.equal(typeOf({ displayName: 'Airbus A320', planeType: 'HELICOPTER' }), 'Helicopters');
});

test('the displayed aircraft name preserves accents, model suffixes and original store values', () => {
    const row = Object.freeze({ displayName: 'Companhia\u00a0Aerona\u0301utica Paulista CAP\u20114' });
    assert.equal(aircraftName(row), 'Companhia Aeronáutica Paulista CAP-4');
    assert.equal(row.displayName, 'Companhia\u00a0Aerona\u0301utica Paulista CAP\u20114');
    const entries = ['CFM | SL', 'CFM | WF', 'IAE | SL', 'IAE | WF'].map((suffix, aircraftId) => ({
        displayName: 'Airbus A320 | ' + suffix, aircraftId, variationDisplayName: 'Standard'
    }));
    assert.ok(entries.every(a => typeOf(a) === 'Airliners'));
    assert.equal(new Set(entries.map(aircraftName)).size, 4);
});
