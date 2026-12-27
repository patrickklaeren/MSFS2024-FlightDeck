const assert = require('node:assert/strict');

// Sample actual Chromium screenshots. Use DOM coordinates only for cropping,
// so a correctly updated class or row count cannot hide missing/stale pixels.
async function sample(page, selector, regions = [['', 1]]) {
    const target = page.locator(selector);
    const png = await target.screenshot({scale:'css'});
    return target.evaluate(async (node, {url, regions}) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        const origin = node.getBoundingClientRect();
        return regions.flatMap(([child, bands = 1]) => {
            const rect = child ? node.querySelector(child).getBoundingClientRect() : origin;
            const height = rect.height / bands;
            return Array.from({length:bands}, (_, i) => {
                const {data} = ctx.getImageData(Math.round(rect.left - origin.left) + 2,
                    Math.round(rect.top - origin.top + i * height) + 2,
                    Math.floor(rect.width) - 4, Math.floor(height) - 4);
                let white = 0, cyan = 0, ink = 0;
                for (let j = 0; j < data.length; j += 4) {
                    const r = data[j], g = data[j+1], b = data[j+2];
                    if (r > 248 && g > 248 && b > 248) white++;
                    if (Math.abs(r - 115) < 6 && Math.abs(g - 220) < 6 && b > 249) cyan++;
                    if (g > 145 && b > 155) ink++;
                }
                return {white, cyan, ink, total:data.length / 4};
            });
        });
    }, {url:'data:image/png;base64,' + png.toString('base64'), regions});
}

// Start and finish on All with A320neo and Northstar selected in the sample store.
async function checkPickerPixels(page) {
    await page.mouse.move(2, 2);
    const header = await sample(page, '.fd-header', [
        ['.fd-logo'], ['.fd-heading'], ['.fd-search .fd-icon'], ['.fd-search input']
    ]);
    assert.ok(header.every(area => area.ink > 30), 'Missing plane, title, magnifier or placeholder');

    const done = page.locator('.fd-done');
    const checkButton = async hover => {
        const [p] = await sample(page, '.fd-done');
        assert.ok(hover ? p.white > p.total * 0.75 && !p.cyan : p.cyan > p.total * 0.75 && !p.white,
            'Incomplete Back to map fill ' + JSON.stringify({hover, ...p}));
    };
    await checkButton(false);
    await done.hover();
    await checkButton(true);
    await done.hover({position:{x:3,y:3}});
    await checkButton(true);
    await page.mouse.move(2, 2);
    await checkButton(false);

    // Never move over either list. Old selection ticks and text must disappear
    // even when every search event arrives from the keyboard alone.
    for (const [side, field, query, count] of [
        ['.fd-left', '.fd-header', '172', 11], ['.fd-right', '.fd-paint-head', 'night', 5]
    ]) {
        const read = () => sample(page, side, [['.fd-list', count]]);
        const original = await read();
        assert.ok(original.every(row => row.ink > 80) && original[1].cyan > 15, 'Missing initial rows or tick');
        const input = page.locator(field + ' input');
        await input.focus();
        await page.keyboard.type(query);
        const filtered = await read();
        assert.ok(filtered[0].ink > 80 && filtered[0].cyan === 0 &&
            filtered.slice(1).every(row => !row.ink), 'Stale rows or tick after ' + query);
        for (const ch of query) await page.keyboard.press('Backspace');
        const restored = await read();
        assert.ok(restored.every((r, i) => Math.abs(r.ink - original[i].ink) < 20) && restored[1].cyan > 15,
            'List did not repaint after clearing ' + query);
        await input.blur();
    }
}

module.exports = {checkPickerPixels};
