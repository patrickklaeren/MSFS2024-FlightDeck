import { ReadableStore } from '/Global/shared/store.js';
import { UniversalProxy } from '/Global/shared/utils.js';
import settings from './preferences.js';
import { watchMenu } from './navigation.js';
import { Fleet } from './aircraft.js';
import { control, icon, showPicker } from './picker.js';

const style = document.createElement('link');
style.rel = 'stylesheet';
style.href = '/flight-deck-menu/menu.css';
style.onload = start;
document.head.appendChild(style);

function start() {
    const store = UniversalProxy(new ReadableStore());
    const overlay = document.createElement('div');
    overlay.className = 'fd-card';
    // The left edge has no hit target. A click there reaches the real MSFS
    // aircraft card, preserving access to the full configuration screen.
    const original = document.createElement('span');
    original.className = 'fd-original';
    original.textContent = 'Original';
    overlay.appendChild(original);
    const trigger = control(overlay, '', open, 'fd-open');
    trigger.title = 'Aircraft list (Ctrl+Shift+L)';
    const label = document.createElement('span');
    trigger.appendChild(label);
    icon(label, 'list', '#062532');
    const caption = document.createElement('span');
    label.appendChild(caption);
    function reset() {
        caption.textContent = 'Aircraft list';
        trigger.removeAttribute('aria-busy');
        overlay.style.display = '';
    }
    let picker;
    let pressTimer;
    function cancelPress() {
        clearTimeout(pressTimer);
        pressTimer = null;
        window.removeEventListener('mouseup', release, true);
    }
    function release(event) {
        if (event.button > 0) return;
        cancelPress();
        // Leave the launcher in place for the rest of this mouse gesture.
        // If the simulator consumes click for focus, open on the next tick.
        pressTimer = setTimeout(open, 0);
    }
    function press(event) {
        if (picker || pressTimer != null || event.button > 0 || !trigger.contains(event.target)) return;
        event.stopPropagation();
        event.preventDefault();
        caption.textContent = 'Loading aircraft...';
        trigger.setAttribute('aria-busy', 'true');
        window.addEventListener('mouseup', release, true);
        // Coherent can route both release and click to the focused control.
        pressTimer = setTimeout(open, 250);
    }
    trigger.addEventListener('mousedown', press);
    function shortcut(event) {
        if (picker || event.repeat || !event.ctrlKey || !event.shiftKey || event.altKey ||
            (event.keyCode !== 76 && event.code !== 'KeyL')) return;
        event.preventDefault();
        event.stopPropagation();
        open();
    }
    function open() {
        cancelPress();
        const page = overlay.parentNode;
        if (!page || picker) return;
        try {
            picker = showPicker(new Fleet(store.Game.Aircraft), () => {
                picker = null;
                reset();
            }, page);
            overlay.style.display = 'none';
            trigger.removeAttribute('aria-busy');
            caption.textContent = 'Aircraft list';
        } catch (error) {
            const partial = page.querySelector('.fd-wrap');
            if (partial) partial.remove();
            console.error('FlightDeck MSFS 2024 Menu UI could not open the aircraft list. ' + error);
            reset();
            caption.textContent = 'List unavailable - Retry';
        }
    }

    // Keep the control outside the native card. Its input handlers can capture
    // a press on a nested button before our click handler gets it.
    function position(card) {
        const page = overlay.parentNode;
        if (!page) return;
        const from = page.getBoundingClientRect();
        const to = card.getBoundingClientRect();
        // Both rects are screen-space measurements. The overlay's pixels
        // already inherit any scale applied to the native page.
        const sx = (from.width / (page.offsetWidth || from.width)) || 1;
        const sy = (from.height / (page.offsetHeight || from.height)) || 1;
        const left = Math.round((to.left - from.left) / sx) - (page.clientLeft || 0);
        const top = Math.round((to.top - from.top) / sy) - (page.clientTop || 0);
        const width = Math.round(to.width / sx);
        const height = Math.round(to.height / sy);
        overlay.style.left = left + 'px';
        overlay.style.top = top + 'px';
        overlay.style.width = width + 'px';
        overlay.style.height = height + 'px';
        overlay.style.fontSize = Math.max(11, Math.round(Math.min(width / 22, height / 10))) + 'px';
    }
    watchMenu(settings.skipToFreeFlight, card => {
        const page = card && card.closest('[name="FreeFlightPage"]');
        if (page && overlay.parentNode === page) return;
        cancelPress();
        window.removeEventListener('mousedown', press, true);
        window.removeEventListener('keydown', shortcut, true);
        overlay.remove();
        if (picker) picker.close();
        if (page) {
            reset();
            page.appendChild(overlay);
            window.addEventListener('mousedown', press, true);
            window.addEventListener('keydown', shortcut, true);
        }
    }, position);
}
