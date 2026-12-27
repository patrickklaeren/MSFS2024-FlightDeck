import { createRedraw } from './redraw.js';

// The map can be inset, clipped and scaled independently of the main view.
// Use screen pixels to find the visible rectangle, then fit the UI in
// screen pixels. Cancel any inherited page zoom before compositing text.
function visibleBounds(root, rect) {
    const bounds = {
        left: Math.max(0, rect.left), top: Math.max(0, rect.top),
        right: Math.min(window.innerWidth, rect.right), bottom: Math.min(window.innerHeight, rect.bottom)
    };
    for (let p = root.parentElement; p && p !== document.body; p = p.parentElement) {
        const css = window.getComputedStyle(p);
        const clipX = /hidden|clip|auto|scroll/.test(css.overflowX || css.overflow);
        const clipY = /hidden|clip|auto|scroll/.test(css.overflowY || css.overflow);
        if (!clipX && !clipY) continue;
        const box = p.getBoundingClientRect();
        if (clipX && box.width) {
            bounds.left = Math.max(bounds.left, box.left);
            bounds.right = Math.min(bounds.right, box.right);
        }
        if (clipY && box.height) {
            bounds.top = Math.max(bounds.top, box.top);
            bounds.bottom = Math.min(bounds.bottom, box.bottom);
        }
    }
    return bounds;
}

// The native page clips its children on some ultrawide displays. Fill only
// the area outside it at document level. All picker controls remain on the
// active FreeFlightPage so they keep their simulator input routing.
function surround() {
    const strips = [];
    for (let i = 0; i < 4; i++) {
        const strip = document.createElement('div');
        strip.className = 'fd-shade';
        strip.setAttribute('aria-hidden', 'true');
        strip.setAttribute('data-input-group', 'inputLocker');
        document.body.appendChild(strip);
        strips.push(strip);
    }
    function place(node, x, y, w, h) {
        node.style.display = w > 0 && h > 0 ? 'block' : 'none';
        node.style.left = x + 'px';
        node.style.top = y + 'px';
        node.style.width = Math.max(0, w) + 'px';
        node.style.height = Math.max(0, h) + 'px';
    }
    return {
        fit(b) {
            const w = window.innerWidth, h = window.innerHeight;
            const top = Math.ceil(b.top), bottom = Math.floor(b.bottom);
            const left = Math.ceil(b.left), right = Math.floor(b.right);
            place(strips[0], 0, 0, w, top);
            place(strips[1], 0, bottom, w, h - bottom);
            place(strips[2], 0, top, left, bottom - top);
            place(strips[3], right, top, w - right, bottom - top);
        },
        paint(color) { strips.forEach(strip => { strip.style.backgroundColor = color; }); },
        remove() { strips.forEach(strip => strip.remove()); }
    };
}

export function fitPicker(root, panel, inSim, onDetach) {
    const mask = inSim ? surround() : null;
    const renderer = createRedraw(root, panel, mask && mask.paint);
    let last = '';
    function resize() {
        // MSFS can replace just the contents of the map. In that case the
        // document-level shades must go away with the original picker.
        if (!document.body.contains(root)) return onDetach();
        const rect = root.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const b = visibleBounds(root, rect);
        // offsetWidth rounds fractional page insets. A rounded denominator
        // would introduce a small rescale even on an unscaled page.
        const css = window.getComputedStyle(root);
        const localW = /px$/.test(css.width) && parseFloat(css.width);
        const localH = /px$/.test(css.height) && parseFloat(css.height);
        const sx = rect.width / (localW || root.offsetWidth || rect.width);
        const sy = rect.height / (localH || root.offsetHeight || rect.height);
        const wh = window.innerHeight;
        // The simulator's command strip can start at 87% of the view, even
        // when the DOM reports a taller page. Keep both native rails clear.
        const top = Math.ceil(Math.max(b.top, inSim ? wh * 0.115 : 0));
        const bottom = Math.floor(Math.min(b.bottom, inSim ? wh * 0.85 : wh));
        const left = Math.ceil(b.left);
        const right = Math.floor(b.right);
        const key = [left, top, right, bottom, rect.left, rect.top, sx, sy,
            b.left, b.top, b.right, b.bottom, window.innerWidth, wh].join(',');
        if (key === last || bottom <= top || right <= left) return;
        last = key;
        if (mask) mask.fit(b);
        const height = Math.floor(Math.min((bottom - top) * (inSim ? 0.97 : 0.91), (right - left) / 1.54));
        const width = Math.floor(Math.min((right - left) * 0.97, height * 1.96));
        const size = unit => Math.max(1, Math.round(unit * height / 752));
        const set = (name, value) => panel.style.setProperty('--fd-' + name, value + 'px');
        const x = left + Math.floor((right - left - width) / 2);
        const y = top + Math.floor((bottom - top - height) / 2);
        // One dedicated GT layer for the panel. rotateX(0) requests a backing
        // even at 100%. The page transform and inverse cancel on screen.
        const transform = 'rotateX(0deg) scale(' + (1 / sx) + ',' + (1 / sy) + ')';
        panel.style.webkitTransform = transform;
        panel.style.transform = transform;
        panel.style.left = ((x - rect.left) / sx) + 'px';
        panel.style.top = ((y - rect.top) / sy) + 'px';
        panel.style.width = width + 'px';
        panel.style.height = height + 'px';

        // Round each dimension once. The two columns share the same bottom
        // edge even when the screen dimensions aren't multiples of a row.
        const header = size(80), tabs = size(54), footer = size(66);
        const columns = height - header - tabs - footer - 2;
        const nav = size(48), row = Math.floor((columns - nav - size(39)) / 11);
        const paint = size(46), variant = size(50), paintHeader = size(56);
        const leftWidth = Math.round((width - 2) * 0.615);
        const rightWidth = width - 2 - leftWidth;
        const pad = size(20), tick = size(32), bar = size(3);
        const cellSpace = leftWidth - 2 * pad - tick - bar;
        const type = Math.max(size(112), Math.round(cellSpace * 0.17));
        const maker = Math.round((cellSpace - type) * 0.36);
        const dimensions = {
            header, tabs, footer, columns, nav, row, paint, variant, pad, tick, bar, type, maker,
            left: leftWidth, right: rightWidth, name: cellSpace - maker - type,
            table: columns - nav - 11 * row, planes: 11 * row, paints: 5 * paint,
            hero: columns - nav - 5 * paint - variant - paintHeader, 'paint-header': paintHeader,
            'body-size': Math.max(12, size(16)), 'small-size': Math.max(11, size(15)),
            'label-size': Math.max(10, size(13)), 'title-size': size(27), 'model-size': size(20),
            'line-height': size(20), 'icon-size': size(20), 'logo-size': size(38),
            'gutter': size(12), gap: size(8), 'step-w': size(36), 'step-h': size(33),
            'search-h': size(40), 'search-w': rightWidth - 2 * pad, 'paint-search-w': rightWidth - 2 * pad - size(105),
            'button-w': size(174), 'button-h': size(42), 'tab-pad': size(15)
        };
        Object.keys(dimensions).forEach(name => set(name, dimensions[name]));
        renderer.redraw(true);
    }
    try {
        resize();
    } catch (error) {
        renderer.dispose();
        if (mask) mask.remove();
        throw error;
    }
    window.addEventListener('resize', resize);
    // Native panels and safe-area preferences can change independently of
    // window.resize. Do no layout writes when the measured bounds are stable.
    const timer = setInterval(resize, 500);
    return {
        resize,
        redraw: renderer.redraw,
        present: renderer.present,
        dispose() {
            renderer.dispose();
            clearInterval(timer);
            window.removeEventListener('resize', resize);
            if (mask) mask.remove();
        }
    };
}
