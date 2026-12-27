// Optional end-to-end test. Requires Windows and Playwright with Chromium.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const { checkPickerPixels } = require('./pixels.cjs');
const project = path.resolve(__dirname, '..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flight-deck-browser-'));
const ui = path.join(root, 'fs-base-ui');
const community = path.join(root, 'Community2024');
const pkg = path.join(community, 'z-flight-deck-menu');
const master = 'cookedcomps/{7DA60FBA-EF32-48F2-974D-F8BEA35337A4}';

function build() {
    fs.mkdirSync(path.join(ui, 'cookedcomps'), { recursive: true });
    fs.mkdirSync(community);
    fs.writeFileSync(path.join(ui, master + '.html'), '<ui-resource-element name="MasterPage"></ui-resource-element>');
    fs.writeFileSync(path.join(ui, master + '.json'), '{}');
    execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
        path.join(project, 'Install.ps1'), '-BaseUI', ui, '-Community', community]);
}

function menu() {
    return '<!doctype html><meta charset="utf-8">' + fs.readFileSync(path.join(pkg, master + '.html')) +
        '<div name="Startpage"><button name="TileButton_Start_Special">Start</button></div>' +
        '<div name="Homepage" hidden><button name="Home_TileRegular_Freeflight">Free Flight</button></div>' +
        '<div name="FreeFlightPage" hidden style="position:absolute;inset:0;pointer-events:none"><div name="FreeFlight_AircraftButton" style="position:absolute;top:100px;left:25px;width:350px;height:170px;pointer-events:auto">Stock</div></div>' +
        '<script>const [start, home, map] = document.querySelectorAll("body>div");' +
        'start.onclick = () => { start.hidden = true; home.hidden = false; };' +
        'home.onclick = () => { home.hidden = true; map.hidden = false; };' +
        // A handler in the stock card can consume events before its children.
        'map.firstChild.addEventListener("click", e => { window.stock = true; e.stopPropagation(); }, true);</script>';
}

async function verify(browser) {
    const page = await browser.newPage({viewport:{width:1366, height:768}});
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    // Emulate Coherent input groups. A passive panel swallows clicks, and
    // button clicks go directly to the hit element without bubbling up.
    await page.addInitScript(() => {
        window.addEventListener('click', e => {
            const target = e.target;
            if (!e.isTrusted || !target.closest('.fd-card,.fd-wrap')) return;
            if (target.tagName === 'INPUT') return;
            e.stopImmediatePropagation();
            if (target.getAttribute('data-input-group') === 'generic-button') {
                target.dispatchEvent(new MouseEvent('click', {bubbles:false}));
            }
        }, true);
    });
    const files = new Map([
        ['/Global/mainUI.html', {contentType:'text/html', body:menu()}],
        ['/Global/shared/store.js', {contentType:'application/javascript', body:'export class ReadableStore {}'}],
        ['/Global/shared/utils.js', {contentType:'application/javascript',
            body:fs.readFileSync(path.join(__dirname, 'store.js'), 'utf8') +
                '\n export const UniversalProxy = () => ({Game: {Aircraft: window.aircraft = mockAircraft()}});'}]
    ]);
    const layout = JSON.parse(fs.readFileSync(path.join(pkg, 'layout.json')));
    for (const {path:file} of layout.content) {
        if (file.startsWith('html_ui/')) files.set(file.slice(7), {path:path.join(pkg, file)});
    }
    // Only serve resources mounted by the generated layout and the local sim fixture.
    await page.route('**/*', route => {
        const part = new URL(route.request().url()).pathname;
        return route.fulfill(files.get(part) || {status:404});
    });
    await page.goto('https://sim.invalid/Global/mainUI.html');
    await page.waitForSelector('.fd-open');
    const card = page.locator('[name=FreeFlight_AircraftButton]');
    const rect = await card.boundingBox();
    // A normal click in the middle of the sim's card should open the aircraft list.
    await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
    assert.equal(await page.evaluate(() => window.stock), undefined);
    await page.waitForSelector('.fd-row');
    assert.equal(await page.locator('[name=FreeFlightPage] > .fd-wrap').count(), 1);
    assert.equal(await page.locator('.fd-open').isVisible(), false);
    assert.equal(await page.locator('.fd-version').textContent(), 'FlightDeck MSFS 2024 Menu UI 0.1.4');
    assert.ok(await page.locator('.fd-control').evaluateAll(nodes => nodes.every(node =>
        node.getAttribute('data-input-group') === 'generic-button' && node.getAttribute('role') === 'button')));
    const text = sel => page.locator(sel).textContent();
    const settled = () => page.waitForSelector('.fd-panel[aria-busy=false]');
    for (const [width, height] of [[1280,720],[1920,1080],[3440,1440],[3840,2160],[5120,1440]]) {
        await page.setViewportSize({width, height});
        await page.evaluate(() => window.dispatchEvent(new Event('resize')));
        const size = await page.locator('.fd-panel').boundingBox();
        assert.ok(size.x >= 0 && size.y >= 0 && size.x + size.width <= width && size.y + size.height <= height);
        assert.ok(await page.locator('.fd-panel').evaluate(p => p.scrollWidth <= p.clientWidth && p.scrollHeight <= p.clientHeight));
        if (process.env.FD_CAPTURES && [1280,1920,5120].includes(width)) {
            fs.mkdirSync(process.env.FD_CAPTURES, {recursive:true});
            await page.screenshot({path:path.join(process.env.FD_CAPTURES, 'map-'+width+'.png')});
            await page.locator('.fd-panel').screenshot({path:path.join(process.env.FD_CAPTURES, 'panel-'+width+'.png')});
        }
        if (width === 5120) {
            await checkPickerPixels(page);
            console.log('Rendered header, solid hover fill and keyboard-only searches passed.');
        }
    }
    await page.setViewportSize({width:1366,height:768});
    assert.match(await text('.fd-row[aria-pressed="true"]'), /A320neo/);
    await page.locator('.fd-left .fd-step').last().click();
    assert.match(await text('.fd-left'), /balloon/);
    await page.getByText('Turboprops', { exact: false }).first().click();
    assert.equal(await page.locator('.fd-row').count(), 4);
    await page.fill('.fd-header input', 'pilatus');
    assert.equal(await page.locator('.fd-row').count(), 1);
    await page.click('.fd-row');
    await settled();
    assert.match(await text('.fd-current'), /PC-12/);
    await page.click('[title="Next variant"]');
    await settled();
    assert.equal(await text('.fd-model'), 'Extended range');
    await page.fill('.fd-paint-head input', 'night');
    await page.click('.fd-paint');
    await settled();
    assert.match(await text('.fd-paint[aria-pressed="true"]'), /Nightfall/);
    await page.click('.fd-done');
    await page.keyboard.press('Control+Shift+L');
    await page.waitForSelector('.fd-row');
    assert.match(await text('.fd-current'), /PC-12/);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.fd-panel').count(), 0);
    // If the simulator removes the picker while rebuilding the map, the
    // document-level shades must not block access to the stock card.
    await page.waitForSelector('.fd-open');
    await page.keyboard.press('Control+Shift+L');
    await page.waitForSelector('.fd-row');
    await page.locator('.fd-wrap').evaluate(root => root.remove());
    await page.waitForSelector('.fd-shade', {state:'detached'});
    await page.waitForSelector('.fd-open');
    const original = await page.locator('.fd-original').boundingBox();
    await page.mouse.click(original.x + original.width / 2, original.y + original.height / 2);
    assert.ok(await page.evaluate(() => window.stock));

    // Simulate native Search_Input on the next open, including Enter callbacks.
    await page.evaluate(() => {
        window.deactivated = 0;
        window.ResourcesManager = {
            createElementFromGuid(id, factory) {
                const node = factory.createElementFromName();
                const input = node.appendChild(document.createElement('input'));
                node.loadingList = {whenAllLoaded: Promise.resolve()};
                node.setExposedAttribute = (_, placeholder) => { input.placeholder = placeholder; };
                node.manipulator = {
                    activate() {},
                    deactivate() { window.deactivated++; },
                    // Simulate a native change callback missing the final Backspace.
                    addChangeCallback(fn) { input.oninput = e => { if (input.value) fn(e); }; },
                    addSubmitCallback(fn) { input.onkeydown = e => { if (e.key === 'Enter') fn(); }; },
                    setSearchValue(value) { input.value = value; }
                };
                return node;
            }
        };
    });
    const label = await page.locator('.fd-open > span').boundingBox();
    await page.mouse.click(label.x + label.width / 2, label.y + label.height / 2);
    await page.waitForSelector('.fd-row');
    const search = page.locator('.fd-header ui-resource-element input');
    await search.fill('Skyhawk');
    await search.press('Enter');
    await settled();
    await page.waitForSelector('.fd-current:has-text("Skyhawk")');
    const livery = page.locator('.fd-paint-head ui-resource-element input');
    await livery.fill('solstice');
    await livery.press('Enter');
    await page.waitForSelector('.fd-paint[aria-pressed="true"]:has-text("Solstice")');
    await page.click('.fd-done');
    assert.equal(await page.evaluate(() => window.deactivated), 2);
    // A resource can declare itself loaded without having rendered a field.
    // The picker must keep a functional search available in that case.
    await page.evaluate(() => {
        const manager = window.ResourcesManager;
        const create = manager.createElementFromGuid;
        manager.createElementFromGuid = (...args) => {
            const node = create(...args);
            node.firstElementChild.remove();
            return node;
        };
        window.restoreSearch = () => { manager.createElementFromGuid = create; };
    });
    await page.keyboard.press('Control+Shift+L');
    await page.waitForSelector('.fd-row');
    assert.equal(await page.locator('.fd-native').count(), 0);
    assert.equal(await page.locator('.fd-search > input:visible').count(), 2);
    await page.fill('.fd-header input', '172');
    assert.equal(await page.locator('.fd-row').count(), 1);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.fd-open');
    await page.evaluate(() => window.restoreSearch());
    await verifyLargeLibrary(page);
    assert.deepEqual(errors, []);
    console.log('Installed menu, navigation, 5 resolutions, aircraft, variant, livery, close and stock picker passed.');
}

// Vary the parent transform while keeping the same on-screen map rectangle.
// At 1.10x the previous picker lost 84px, including the Back button hit target.
async function verifyGeometry(page, width, height) {
    const map = page.locator('[name=FreeFlightPage]');
    const bounds = await map.boundingBox();
    const original = await map.getAttribute('style');
    for (const scale of [1,1.05,1.10,0.9]) {
        await map.evaluate((node,{scale,b}) => {
            Object.assign(node.style, {inset:'auto',left:b.x+'px',top:b.y+'px',
                width:b.width/scale+'px',height:b.height/scale+'px',transformOrigin:'0 0',transform:'scale('+scale+')'});
            window.dispatchEvent(new Event('resize'));
        }, {scale,b:bounds});
        const metrics = await page.evaluate(() => {
            const get = s => document.querySelector(s);
            const rect = s => get(s).getBoundingClientRect();
            const panel = rect('.fd-panel'), area = rect('.fd-wrap');
            const elements = Array.from(document.querySelectorAll('.fd-header,.fd-tabs,.fd-left,.fd-right,.fd-footer,.fd-control,.fd-search'))
                .filter(n => n.closest('.fd-panel') && n.getBoundingClientRect().width && getComputedStyle(n).visibility !== 'hidden');
            const overflow = elements.filter(n => {
                const r = n.getBoundingClientRect();
                return r.top < panel.top-0.1 || r.bottom > panel.bottom+0.1 || r.left < panel.left-0.1 || r.right > panel.right+0.1;
            }).map(n => n.className);
            const misses = elements.filter(n => {
                if (!n.classList.contains('fd-control') || n.getAttribute('aria-disabled') === 'true') return false;
                const r = n.getBoundingClientRect();
                return document.elementFromPoint((r.left+r.right)/2, (r.top+r.bottom)/2) !== n;
            }).map(n => n.className);
            const fonts = ['.fd-row','.fd-maker','.fd-pages','.fd-done','.fd-version','.fd-paint .fd-name'].map(s=>parseFloat(getComputedStyle(get(s)).fontSize));
            // Measure physical text and control sizing after parent scale and
            // our inverse cancel. A fractional layer scale must not survive.
            const noZoom = ['.fd-panel','.fd-left','.fd-right','.fd-row','.fd-done'].every(s => {
                const r = rect(s), element = get(s);
                return Math.abs(r.width - element.offsetWidth) < 1 && Math.abs(r.height - element.offsetHeight) < 1;
            });
            const inside = panel.left > area.left && panel.top > area.top && panel.right < area.right && panel.bottom < area.bottom;
            return {inside,misses,overflow,noZoom,fonts,y:panel.bottom, h:panel.height,w:panel.width,
                bottom:rect('.fd-done').bottom, footer:rect('.fd-footer').bottom,
                overlay:document.elementFromPoint(4,4).className};
        });
        const diagnostic = JSON.stringify({width,height,scale,metrics});
        assert.ok(metrics.inside && !metrics.misses.length && !metrics.overflow.length, diagnostic);
        assert.ok(metrics.noZoom && metrics.fonts.every(n=>Number.isInteger(n) && n>10), diagnostic);
        assert.ok(metrics.y < height * 0.85 && metrics.bottom < metrics.footer && metrics.footer <= metrics.y, diagnostic);
        assert.equal(metrics.overlay, 'fd-shade', diagnostic);
        if (scale === 1) console.log(diagnostic);
    }
    await map.evaluate((node,style) => {
        node.setAttribute('style',style);
        window.dispatchEvent(new Event('resize'));
    }, original);
}

// Reproduce a large aircraft library without distributing simulator assets.
async function verifyLargeLibrary(page) {
    await page.evaluate(() => {
        const data = window.aircraft;
        const categories = {AIRLINER:19, JET:11, TURBO:15, PISTON:31, HELICOPTER:11, GLIDER:5, OTHER:56};
        const rows = [];
        for (const [category, count] of Object.entries(categories)) {
            for (let i = 0; i < count; i++) {
                const id = rows.length;
                rows.push({aircraftId:id, variationId:'v' + id, variationIndex:0, category,
                    displayName:category + ' sample ' + String(i+1).padStart(2, '0')});
            }
        }
        const models = ['Airbus A310-300', 'Airbus A320 | CFM | SL', 'Airbus A320 | CFM | WF',
            'Airbus A320 | IAE | SL', 'Airbus A320 | IAE | WF'];
        models.forEach((model, i) => {
            rows[i].displayName = model;
            rows[i].creator = i ? 'FenixSim' : 'Microsoft / iniBuilds';
        });
        rows[45].displayName = 'Cessna 172 Skyhawk';
        rows[45].creator = 'Asobo Studio';
        rows[46].displayName = 'Viking Air Limited, a De Havilland Canada company aircraft with a very long name';
        rows[46].creator = 'Blackbird Simulations with a very long publisher label';
        let current = rows[4];
        const list = get => ({requestRange:async () => get().length, getElement:async i => get()[i]});
        const names = ["BA Euroflyer 'Standard' G-GATK (2023)", "British Airways 'Standard' G-EUUU (2023)",
            "Fenix House Colors", "LATAM Airlines Brasil 'Aviao Solidario' PR-MAG (2023)", "Spirit Airlines 'Modern-Scratched' N604NK (2024)"];
        window.selections = [];
        data.AircraftList = list(() => rows);
        data.CurrentAircraft = data.Configurator.Details = async () => current;
        const cessna = rows[45];
        cessna.variationDisplayName = 'G1000';
        data.Configurator.Items = list(() => current === cessna ?
            ['G1000','Cargo'].map((title,i) => ({id:i ? 'cargo-choice' : 'v45', title, isSelected:current.variationIndex === i})) :
            [{id:current.variationId, isSelected:true, title:current === rows[4] ? 'Standard' : 'Regional'}]);
        window.variantWrites = 0;
        data.Configurator.SelectItem.request = async id => {
            window.variantWrites++;
            const cargo = id === 'cargo-choice';
            Object.assign(cessna,{aircraftId:cargo ? 302 : 45,variationId:cargo ? 'cargo-native' : 'v45',
                variationIndex:cargo ? 1 : 0, variationDisplayName:cargo ? 'Cargo' : 'G1000'});
            if (!cargo) throw new Error('Lost response after the sim accepted the variant');
        };
        data.Configurator.Liveries = list(() => (current === rows[4] ? names :
            current === cessna ? Array.from({length:current.variationIndex ? 7 : 16},
                (_,i) => (current.variationIndex ? 'Cargo ' : 'Official ') + String(i+1).padStart(2,'0')) :
            current === rows[1] ? ['Fenix House Colors','Lufthansa D-AIUM (2025)','easyJet G-EZOM (2024)'] : ['Blue', 'Green']).map((title,i) => ({
            title, id:current.variationId + ':' + i, isSelected:i===(current === rows[1] ? 2 : current === cessna ? 0 : 1),
            imageUrl:'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><title>' + current.variationId + '</title></svg>')
        })));
        data.Configurator.SetAircraftForConfigurator.request = async ref => {
            window.selections.push(ref);
            if (ref === '0||0') await new Promise(resolve => { window.finishSwitch = resolve; });
            current = rows[Number(ref.split('|')[0])];
        };
        // Simulate a partial DOM implementation where clearing text doesn't
        // dispose of interactive children, and a first click is focus-only.
        const descriptor = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
        Object.defineProperty(Node.prototype, 'textContent', {...descriptor, set(value) {
            if (value === '' && this.childElementCount && this.closest('.fd-wrap')) return;
            descriptor.set.call(this, value);
        }});
        window.addEventListener('click', e => {
            if (e.target.closest('.fd-tabs, .fd-open, .fd-done, .fd-clear, .fd-row, .fd-step')) e.stopImmediatePropagation();
        }, true);
    });
    await page.setViewportSize({width:5120, height:1440});
    await page.evaluate(() => {
        const map = document.querySelector('[name=FreeFlightPage]');
        map.style.inset = '10.14% 26.17% 7.78%';
        map.style.overflow = 'hidden';
    });
    await page.waitForFunction(() => {
        const card = document.querySelector('[name=FreeFlight_AircraftButton]').getBoundingClientRect();
        return Math.abs(card.left - document.querySelector('.fd-card').getBoundingClientRect().left) < 2;
    });
    const caption = page.locator('.fd-open > span');
    const rect = await caption.boundingBox();
    await page.mouse.move(rect.x + rect.width/2, rect.y + rect.height/2);
    await page.mouse.down();
    assert.match(await caption.textContent(), /Loading aircraft/);
    await page.mouse.up();
    await page.waitForSelector('.fd-row');
    await page.evaluate(() => { window.firstSlots = Array.from(document.querySelectorAll('.fd-list .fd-control')); });
    const aircraftSearch = page.locator('.fd-header ui-resource-element input');
    const liverySearch = page.locator('.fd-paint-head ui-resource-element input');
    const firstPage = page.locator('.fd-left .fd-pages > span');
    const paintPage = page.locator('.fd-right .fd-pages > span');
    const previous = page.locator('.fd-left .fd-step').first();
    const next = page.locator('.fd-left .fd-step').last();
    const settled = () => page.waitForSelector('.fd-panel[aria-busy=false]');
    assert.equal(await page.locator('.fd-open').isVisible(), false);
    const check = async (name, count, type) => {
        assert.equal(await page.locator('.fd-tabs .fd-active').count(), 1);
        assert.equal(await page.locator('.fd-tabs [aria-pressed=true]').textContent(), name + count);
        assert.equal(await page.locator('.fd-left .fd-pages > span').textContent(), '1-11 of ' + count);
        assert.deepEqual(await page.locator('.fd-row .fd-type').allTextContents(), Array(11).fill(type));
    };
    await check('All',148,'Airliners');
    const tab = name => page.locator('.fd-tabs .fd-control').filter({hasText:name});
    for (const [name, count] of [['Other',56],['Helicopters',11]]) {
        await tab(name).click();
        await check(name, count, name);
        await tab('All').click();
        await check('All',148,'Airliners');
    }
    await tab('Other').click();
    // Identical press/release coordinates. No movements between presses.
    const button = await next.boundingBox();
    await page.mouse.move(button.x + button.width / 2, button.y + button.height / 2);
    for (const start of [12,23,34,45,56]) {
        await page.mouse.down();
        await page.mouse.up();
        assert.equal(await firstPage.textContent(), start + '-' + Math.min(56,start+10) + ' of 56');
        assert.equal(await page.locator('.fd-row .fd-name').first().textContent(), 'OTHER sample ' + start);
        assert.equal(await page.locator('.fd-row.fd-active').count(), 0);
    }
    await tab('Helicopters').click();
    await check('Helicopters',11,'Helicopters');
    assert.equal(await page.locator('.fd-row.fd-active').count(), 0);
    assert.equal(await next.getAttribute('aria-disabled'), 'true');
    await tab('Airliners').click();
    await check('Airliners',19,'Airliners');
    await next.click();
    assert.equal(await firstPage.textContent(), '12-19 of 19');
    assert.equal(await page.locator('.fd-row').count(), 8);
    assert.equal(await page.locator('.fd-row.fd-active').count(),0);
    const roll = () => page.locator('.fd-left .fd-list').dispatchEvent('wheel',{deltaY:-100});
    await roll();
    await roll();
    await check('Airliners',19,'Airliners');
    assert.match(await page.locator('.fd-row.fd-active').textContent(), /IAE \| WF/);
    await next.click();
    await previous.click();
    await check('Airliners',19,'Airliners');
    await tab('Turboprops').click();
    await next.click();
    assert.equal(await firstPage.textContent(), '12-15 of 15');
    assert.equal(await page.locator('.fd-row').count(), 4);
    await tab('Turboprops').click();
    await check('Turboprops',15,'Turboprops');
    await tab('Pistons').click();
    await check('Pistons',31,'Pistons');
    await next.click();
    await next.click();
    assert.equal(await firstPage.textContent(), '23-31 of 31');
    const long = page.locator('.fd-row').filter({hasText:'Viking Air'});
    await long.hover();
    assert.match(await page.locator('.fd-status').textContent(), /very long name.*Blackbird Simulations/);
    assert.ok(await long.evaluate(r => {
        const cells = Array.from(r.querySelectorAll('.fd-cell > span'));
        const rects = cells.map(c=>c.getBoundingClientRect());
        return cells.every(c=>getComputedStyle(c).overflow==='hidden') &&
            rects[0].right < rects[1].left && rects[1].right < rects[2].left;
    }));
    await tab('All').click();
    await aircraftSearch.fill('172');
    assert.equal(await firstPage.textContent(), '1-1 of 1');
    for (let i=0; i<3; i++) await aircraftSearch.press('Backspace');
    await check('All',148,'Airliners');
    await aircraftSearch.fill('172');
    await page.click('.fd-header .fd-clear');
    assert.equal(await aircraftSearch.inputValue(), '');
    await check('All',148,'Airliners');
    await page.locator('.fd-row').filter({hasText:'CFM | SL'}).click();
    await settled();
    await liverySearch.fill('Luft');
    assert.equal(await paintPage.textContent(), '1-1 of 1');
    assert.deepEqual(await page.locator('.fd-paint .fd-name').allTextContents(), ['Lufthansa D-AIUM (2025)']);
    assert.equal(await page.locator('.fd-paint.fd-active').count(), 0);
    for (let i=0; i<4; i++) await liverySearch.press('Backspace');
    assert.equal(await paintPage.textContent(), '1-3 of 3');
    assert.match(await page.locator('.fd-paint.fd-active').textContent(), /easyJet/);
    assert.equal(await page.locator('.fd-paint .fd-tick svg:visible').count(), 1);
    await liverySearch.fill('Luft');
    await page.click('.fd-paint-head .fd-clear');
    assert.equal(await liverySearch.inputValue(), '');
    assert.deepEqual(await page.locator('.fd-paint .fd-name').allTextContents(),
        ['Fenix House Colors','Lufthansa D-AIUM (2025)','easyJet G-EZOM (2024)']);
    assert.equal(await paintPage.textContent(), '1-3 of 3');
    await page.locator('.fd-row').filter({hasText:'IAE | WF'}).click();
    await settled();
    assert.ok(await page.evaluate(() => window.firstSlots.length === 16 &&
        Array.from(document.querySelectorAll('.fd-list .fd-control')).every((node,i) => node === window.firstSlots[i])));
    await page.evaluate(() => { window.selections.length = 0; });
    await tab('All').click();
    assert.equal(await page.locator('.fd-tabs .fd-control').count(), 8);
    for (const [width,height] of [[5120,1440],[1920,1080]]) {
        if (width === 1920) {
            await page.evaluate(() => { document.querySelector('[name=FreeFlightPage]').style.inset = '10% 2% 8%'; });
            await page.setViewportSize({width,height});
        }
        await page.waitForFunction(() => {
            const parent = document.querySelector('.fd-wrap').getBoundingClientRect();
            return ['.fd-panel','.fd-header','.fd-search','.fd-footer','.fd-done'].every(selector => {
                const r = document.querySelector(selector).getBoundingClientRect();
                return r.top > parent.top && r.left > parent.left && r.bottom < parent.bottom && r.right < parent.right;
            });
        });
        assert.equal(await page.locator('.fd-header').evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(16, 30, 43)');
        await verifyGeometry(page, width, height);
        const labels = await page.locator('.fd-paint .fd-name').evaluateAll(nodes => nodes.map(node => ({
            name:node.textContent, width:node.clientWidth, height:node.clientHeight,
            textWidth:node.scrollWidth, textHeight:node.scrollHeight
        })));
        assert.ok(labels.length === 5 && labels.every(l => l.textWidth <= l.width && l.textHeight <= l.height), JSON.stringify(labels));
        assert.equal(await page.locator('.fd-step svg:visible, .fd-tick svg:visible, .fd-done svg:visible').count(),7);
    }
    const row = name => page.locator('.fd-row').filter({hasText:name});
    const a = row('IAE | WF'), b = row('A310');
    await page.fill('.fd-paint-head ui-resource-element input', 'LATAM');
    await b.click();
    assert.match(await page.locator('.fd-current').textContent(), /A310/);
    assert.match(await page.locator('.fd-row.fd-pending').textContent(), /A310/);
    assert.equal(await page.locator('.fd-row.fd-active, .fd-row .fd-tick svg:visible').count(), 0);
    assert.equal(await page.locator('.fd-paint,.fd-preview img').count(), 0);
    assert.equal(await page.inputValue('.fd-paint-head ui-resource-element input'), '');
    await page.waitForFunction(() => window.selections.length === 1);
    await page.evaluate(() => window.finishSwitch());
    await page.waitForSelector('.fd-paint.fd-active:has-text("Green")');
    assert.equal(await page.locator('.fd-model').textContent(), 'Regional');
    assert.equal(await page.locator('.fd-right .fd-pages > span').textContent(), '1-2 of 2');
    await a.click();
    await page.waitForSelector('.fd-paint.fd-active:has-text("British Airways")');
    await b.click();
    await page.waitForFunction(() => window.selections.length === 3);
    await row('CFM | WF').click();
    await a.click();
    assert.equal(await page.locator('.fd-paint,.fd-preview img').count(), 0);
    await page.evaluate(() => window.finishSwitch());
    await page.waitForSelector('.fd-paint.fd-active:has-text("British Airways")');
    assert.deepEqual(await page.evaluate(() => window.selections), ['0||0','4||0','0||0','4||0']);
    assert.match(await page.locator('.fd-row.fd-active').textContent(), /IAE \| WF/);
    assert.match(await page.locator('.fd-current').textContent(), /IAE \| WF/);
    assert.equal(await page.locator('.fd-model').textContent(),'Standard');
    assert.match(await page.locator('.fd-preview img').getAttribute('src'), /v4/);
    assert.equal(await page.locator('.fd-right .fd-pages > span').textContent(),'1-5 of 5');
    await aircraftSearch.fill('172');
    await row('Skyhawk').click();
    await settled();
    assert.equal(await paintPage.textContent(), '1-5 of 16');
    await page.click('[title="Next variant"]');
    await settled();
    assert.equal(await page.locator('.fd-model').textContent(), 'Cargo');
    assert.equal(await paintPage.textContent(), '1-5 of 7');
    assert.equal(await page.locator('.fd-paint.fd-active').textContent(), 'Cargo 01');
    await page.click('[title="Previous variant"]');
    await settled();
    assert.equal(await page.locator('.fd-model').textContent(), 'G1000');
    assert.equal(await paintPage.textContent(), '1-5 of 16');
    assert.equal(await page.locator('.fd-paint.fd-active').textContent(), 'Official 01');
    assert.equal(await page.evaluate(() => window.variantWrites), 2);
    await aircraftSearch.fill('');
    await row('CFM | SL').click();
    await settled();
    assert.equal(await paintPage.textContent(), '1-3 of 3');
    assert.match(await page.locator('.fd-paint.fd-active').textContent(), /easyJet/);
    assert.equal(await page.locator('.fd-right .fd-pages .fd-step').last().getAttribute('aria-disabled'), 'true');
    await liverySearch.focus();
    await page.click('.fd-done');
    await page.waitForSelector('.fd-wrap, .fd-shade', {state:'detached'});
    console.log('Large library: 148 rows, persistent slots, focus-only controls, search clearing, non-overlapping pages, scaled geometry and rapid B-C-A passed.');
}

(async () => {
    let browser;
    try {
        build();
        browser = await chromium.launch();
        await verify(browser);
    } finally {
        if (browser) await browser.close();
        if (path.dirname(root) === path.resolve(os.tmpdir()) && path.basename(root).startsWith('flight-deck-browser-')) {
            fs.rmSync(root, {recursive:true});
        }
    }
})().catch(e => { console.error(e); process.exitCode = 1; });
