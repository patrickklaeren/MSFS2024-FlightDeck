// GT can reuse parts of the menu texture even after a row's click target
// has changed. Give the whole picker one opaque backing (see fitPicker).
// Changing one colour channel by one level invalidates that entire surface
// without scaling text, hiding controls or replacing a focused native input.
export function createRedraw(root, panel, shade) {
    let closed = false, remaining = 0, backdrop = 0;
    let lighter = false, darker = false;
    let pending = null;
    const waiters = [];

    function schedule() {
        if (pending) return;
        const job = {};
        pending = job;
        const run = () => {
            if (pending !== job) return;
            cancel();
            lighter = !lighter;
            panel.style.backgroundColor = lighter ? '#101e2c' : '#101e2b';
            if (backdrop) {
                backdrop--;
                darker = !darker;
                const color = darker ? '#07131f' : '#07131e';
                root.style.backgroundColor = color;
                if (shade) shade(color);
            }
            // A pending selection needs a frame of its own before a store
            // request can block the menu thread. Other redraws can coalesce
            // without making that request wait for the mouse to stop.
            for (let i = waiters.length - 1; i >= 0; i--) {
                const waiter = waiters[i];
                if (--waiter.frames === 0) {
                    waiters.splice(i, 1);
                    waiter.resolve();
                }
            }
            if (--remaining > 0) schedule();
        };
        // A menu transition can suspend requestAnimationFrame.
        job.timer = setTimeout(run, window.requestAnimationFrame ? 60 : 16);
        if (window.requestAnimationFrame) job.frame = window.requestAnimationFrame(run);
    }

    function cancel() {
        if (!pending) return;
        clearTimeout(pending.timer);
        if (pending.frame != null && window.cancelAnimationFrame) window.cancelAnimationFrame(pending.frame);
        pending = null;
    }

    function redraw(entireMap) {
        if (closed) return;
        remaining = 2;
        if (entireMap === true) backdrop = 2;
        schedule();
    }
    function focusChanged() { redraw(true); }
    // Capture also sees non-bubbling native events. Do not animate while idle
    // or queue a full refresh on every pixel of mouse movement.
    const events = ['mouseover', 'mouseout', 'mousedown', 'mouseup', 'input', 'keyup'];
    events.forEach(type => root.addEventListener(type, redraw, true));
    root.addEventListener('focus', focusChanged, true);
    root.addEventListener('blur', focusChanged, true);

    return {
        redraw,
        present() {
            if (closed) return Promise.resolve();
            return new Promise(resolve => {
                waiters.push({ frames: 2, resolve });
                redraw();
            });
        },
        dispose() {
            closed = true;
            cancel();
            events.forEach(type => root.removeEventListener(type, redraw, true));
            root.removeEventListener('focus', focusChanged, true);
            root.removeEventListener('blur', focusChanged, true);
            waiters.splice(0).forEach(waiter => waiter.resolve());
        }
    };
}
