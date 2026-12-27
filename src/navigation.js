function visible(node) {
    if (!node || node.closest('.disabled')) return false;
    const rect = node.getBoundingClientRect();
    const style = window.getComputedStyle(node);
    return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && Number(style.opacity) > 0.05;
}

// Use the active, unobstructed control. This works with translated menu text
// and prevents clicks through a prompt, an account dialog or the settings page.
function press(button) {
    if (!visible(button)) return false;
    const rect = button.getBoundingClientRect();
    const x = Math.round(rect.left + rect.width / 2);
    const y = Math.round(rect.top + rect.height / 2);
    const hit = document.elementFromPoint(x, y);
    if (!hit || !button.contains(hit)) return false;
    for (const type of ['mouseover', 'mousedown', 'mouseup', 'click']) {
        const event = document.createEvent('MouseEvents');
        event.initMouseEvent(type, true, true, window, 1, x, y, x, y,
            false, false, false, false, 0, null);
        hit.dispatchEvent(event);
    }
    return true;
}

export function watchMenu(skip, onMap, position) {
    const start = '[name="Startpage"] [name="TileButton_Start_Special"]';
    const home = '[name="Homepage"] [name="Home_TileRegular_Freeflight"]';
    const map = '[name="FreeFlightPage"] [name="FreeFlight_AircraftButton"]';
    const end = Date.now() + 600000;
    let started = false;
    let previous = null;
    let candidate = null;
    let stable = 0;
    const stop = () => {
        skip = false;
        window.removeEventListener('mousedown', cancel, true);
        window.removeEventListener('keydown', cancel, true);
    };
    function cancel(e) {
        if (e.isTrusted) stop();
    }
    if (skip) {
        window.addEventListener('mousedown', cancel, true);
        window.addEventListener('keydown', cancel, true);
    }
    // mainUi stays alive in flight. Observe only these few elements and never
    // navigate a second time when Back takes the pilot to the home screen.
    setInterval(() => {
        const flying = document.querySelector('[name="MasterPage_InGame"], [name="MasterPage_Pause"]');
        const button = flying ? null : document.querySelector(map);
        const active = visible(button) ? button : null;
        if (active !== previous) {
            previous = active;
            onMap(active);
        }
        if (active && position) position(active);
        if (!skip) return;
        if (flying || Date.now() > end) return stop();
        const tile = document.querySelector(home);
        const next = visible(tile) ? tile : started ? null : document.querySelector(start);
        if (!visible(next)) {
            // MSFS can briefly instantiate the map behind the splash screen.
            if (active && ++stable >= 6) stop();
            if (!active) stable = 0;
            candidate = null;
            return;
        }
        stable = 0;
        if (candidate !== next) { candidate = next; return; }
        if (press(next)) {
            if (next === tile) stop();
            else started = true;
        }
    }, 400);
}
