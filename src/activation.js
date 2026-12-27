// A native search can consume click while it releases keyboard focus.
// Commit on release so another input can't overtake a delayed click. Only
// closing the picker needs to leave the button in place through click.
export function bindActivation(button, action, deferClose = false) {
    let pressed = null, released = null, ignoreClickUntil = 0;
    const enabled = () => document.body.contains(button) && button.getAttribute('aria-disabled') !== 'true';
    function activate(gesture) {
        // A slot may have been rebound to a different aircraft during a press.
        if (enabled() && (!gesture || (gesture.enabled && gesture.item === button.fdItem))) action();
    }
    function disarm() {
        if (!pressed) return;
        clearTimeout(pressed.timeout);
        pressed = null;
        window.removeEventListener('mouseup', release, true);
        window.removeEventListener('mousedown', disarm, true);
        window.removeEventListener('blur', disarm);
        // A late synthetic click must not advance the same page twice.
        // A new physical press always starts a fresh gesture immediately.
        ignoreClickUntil = Date.now() + 250;
    }
    function release(event) {
        if (!pressed || event.button > 0) return;
        const gesture = pressed;
        disarm();
        // A focused native control can capture mouseup over another button.
        const hit = event.clientX || event.clientY ?
            document.elementFromPoint(event.clientX, event.clientY) : event.target;
        if (!hit || hit === window || !button.contains(hit)) return;
        if (!deferClose) return activate(gesture);
        released = gesture;
        setTimeout(() => {
            if (released !== gesture) return;
            released = null;
            activate(gesture);
        }, 0);
    }
    button.addEventListener('mousedown', event => {
        if (event.button > 0) return;
        if (released) {
            const previous = released;
            released = null;
            activate(previous);
        }
        disarm();
        if (!document.body.contains(button)) return;
        pressed = { enabled: enabled(), item: button.fdItem, timeout: setTimeout(disarm, 10000) };
        window.addEventListener('mouseup', release, true);
        window.addEventListener('mousedown', disarm, true);
        window.addEventListener('blur', disarm);
        const active = document.activeElement;
        if (pressed.enabled && active && active.closest && active.closest('.fd-search') && active.blur) active.blur();
    }, true);
    button.addEventListener('mouseup', release);
    button.addEventListener('click', event => {
        event.stopPropagation();
        if (event.button > 0) return;
        const gesture = pressed || released;
        if (!gesture && Date.now() < ignoreClickUntil) return;
        disarm();
        released = null;
        activate(gesture);
    });
    button.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ' && event.keyCode !== 13 && event.keyCode !== 32) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.repeat) return;
        ignoreClickUntil = Date.now() + 250;
        activate();
    });
}
