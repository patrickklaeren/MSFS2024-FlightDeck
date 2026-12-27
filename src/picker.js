import { aircraftName, typeOf, types } from './aircraft.js';
import { bindActivation } from './activation.js';
import { fitPicker } from './layout.js';

function el(tag, className, parent, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text != null) node.textContent = text;
    parent.appendChild(node);
    return node;
}

// The menu font on Windows doesn't include the Unicode arrows or check mark.
const icons = {
    search: 'M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0M15 15l6 6',
    previous: 'M15 5l-7 7 7 7',
    next: 'M9 5l7 7-7 7',
    back: 'M10 5l-7 7 7 7M3 12h18',
    check: 'M4 12l5 5L20 6',
    clear: 'M6 6l12 12M6 18L18 6',
    list: 'M4 6h1M9 6h11M4 12h1M9 12h11M4 18h1M9 18h11'
};
export function icon(parent, name, color) {
    const node = el('span', 'fd-icon', parent);
    node.setAttribute('aria-hidden', 'true');
    node.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24">' +
        '<path fill="none" stroke="' + (color || '#e3f5ff') + '" stroke-width="2.4" ' +
        'stroke-linecap="round" stroke-linejoin="round" d="' + icons[name] + '"/></svg>';
}

// Coherent routes events by input group. An inputLocker shields a panel
// from the map, while a generic-button is itself a selectable target.
export function control(parent, label, action, className) {
    const button = el('div', 'fd-control' + (className ? ' ' + className : ''), parent, label);
    button.setAttribute('role', 'button');
    button.setAttribute('data-input-group', 'generic-button');
    button.tabIndex = 0;
    bindActivation(button, action, className === 'fd-done');
    return button;
}

function disable(button, disabled) {
    button.setAttribute('aria-disabled', String(disabled));
    button.tabIndex = disabled ? -1 : 0;
}

// The native field handles the sim's keyboard shortcuts and virtual keyboard.
// Keep the HTML input available in the preview and on incompatible sim builds.
async function useNativeField(box, input, submit, redraw) {
    if (!window.ResourcesManager) return;
    let node, field;
    try {
        node = window.ResourcesManager.createElementFromGuid('{996A0E75-BA4D-4EB4-BD27-683B1013B42C}', {
            createElementFromName: tag => document.createElement(tag || 'ui-resource-element')
        });
        if (!node) return;
        node.style.cssText += ';position:absolute;left:0;top:0;width:100%;height:100%;visibility:hidden;';
        ['--h-anchor', '--v-anchor', '--pivot-x', '--pivot-y'].forEach(key => node.style.setProperty(key, '0%'));
        box.appendChild(node);
        await node.loadingList.whenAllLoaded;
        field = node.manipulator;
        if (field.refLoadingPromise) await field.refLoadingPromise.whenAllLoaded;
        if (!document.body.contains(box) || document.activeElement === input || input.value) return node.remove();
        field.activate();
        node.setExposedAttribute('Placeholder', input.placeholder);
        // Keep the HTML search usable until the resource has real content.
        const bounds = node.getBoundingClientRect();
        if (!node.firstElementChild || !bounds.width || !bounds.height) {
            throw new Error('Empty native search resource');
        }
        function changed(event) {
            if (!document.body.contains(box) || input.disabled) return;
            const inner = node.querySelector('input');
            const value = event && event.target && typeof event.target.value === 'string' ? event.target.value :
                typeof event === 'string' ? event : inner ? inner.value : field.searchValue || '';
            if (input.value === value) return;
            input.value = value;
            input.oninput();
        }
        field.addChangeCallback(changed);
        // Backspace can also come from the native field's internal input.
        node.addEventListener('input', changed, true);
        field.addSubmitCallback(submit);
        input.native = field;
        input.resource = node;
        box.classList.add('fd-native');
        node.style.visibility = 'visible';
        redraw(true);
    } catch (error) {
        if (field && field.deactivate) {
            try { field.deactivate(); } catch (_) { /* The resource failed to initialise. */ }
        }
        if (node) node.remove();
        redraw(true);
        console.warn('FlightDeck MSFS 2024 Menu UI using HTML search. ' + error);
    }
}

function field(parent, placeholder, update, submit) {
    const box = el('div', 'fd-search', parent);
    icon(box, 'search', '#a3b7c8');
    const input = el('input', '', box);
    input.type = 'text';
    input.placeholder = placeholder;
    input.setAttribute('aria-label', placeholder);
    input.setAttribute('data-input-group', 'inputLocker');
    const clear = control(box, '', () => {
        if (input.disabled) return;
        input.resetSearch();
        if (!input.native) input.focus();
    }, 'fd-clear');
    icon(clear, 'clear');
    clear.setAttribute('aria-label', 'Clear ' + placeholder.toLowerCase());
    clear.style.visibility = 'hidden';
    disable(clear, true);
    input.resetSearch = () => {
        input.value = '';
        try {
            if (input.native && input.native.setSearchValue) input.native.setSearchValue('');
            const inner = input.resource && input.resource.querySelector('input');
            if (inner) inner.value = '';
        } catch (error) { console.warn('FlightDeck MSFS 2024 Menu UI search reset: ' + error); }
        input.oninput();
    };
    input.oninput = () => {
        disable(clear, !input.value || input.disabled);
        clear.style.visibility = input.value ? 'visible' : 'hidden';
        update();
    };
    input.onkeydown = event => {
        if (event.key === 'Enter' || event.keyCode === 13) {
            event.preventDefault();
            submit();
        }
    };
    input.connectNative = redraw => useNativeField(box, input, submit, redraw);
    return input;
}

// One fixed set of input targets per column. A slot's current item is also
// its click target. A blank slot has neither an item nor a focusable control.
function pages(parent, count, paint, activate, describe, redraw, empty) {
    const surface = el('div', 'fd-results', parent);
    const list = el('div', 'fd-list', surface);
    const notice = el('div', 'fd-empty', list);
    const nav = el('div', 'fd-pages', surface);
    const label = el('span', '', nav);
    const back = control(nav, '', () => move(-1), 'fd-step');
    const next = control(nav, '', () => move(1), 'fd-step');
    icon(back, 'previous');
    icon(next, 'next');
    back.setAttribute('aria-label', 'Previous page');
    next.setAttribute('aria-label', 'Next page');
    const slots = [];
    let first = 0;
    let items = [];

    for (let i = 0; i < count; i++) {
        const slot = {};
        const row = control(list, '', () => {
            if (row.fdItem) activate(row.fdItem);
        }, 'fd-unused');
        slot.row = row;
        disable(row, true);
        icon(el('span', 'fd-tick', row), 'check', '#73dcff');
        function cell(name) {
            return el('span', '', el('span', 'fd-cell ' + name, row));
        }
        slot.name = paint ? el('span', 'fd-name', row) : cell('fd-name');
        if (!paint) {
            slot.creator = cell('fd-maker');
            slot.type = cell('fd-type');
        }
        const show = () => { if (row.fdItem) describe(row.title); };
        row.addEventListener('mouseenter', show);
        row.addEventListener('focus', show);
        row.addEventListener('mouseleave', () => describe(''));
        row.addEventListener('blur', () => describe(''));
        slots.push(slot);
    }

    function draw() {
        describe('');
        slots.forEach((slot, i) => {
            const index = first + i;
            const data = items[index];
            const row = slot.row;
            // Disarm the old target before changing anything on screen.
            row.fdItem = null;
            const selected = !!(data && data.selected);
            row.setAttribute('aria-pressed', String(selected));
            disable(row, !data || data.disabled);
            row.title = data ? data.title : '';
            slot.name.textContent = data ? data.name : '';
            if (!paint) {
                slot.creator.textContent = data ? data.creator : '';
                slot.type.textContent = data ? data.type : '';
            }
            const group = !paint && data && index && data.category !== items[index - 1].category;
            row.className = 'fd-control ' + (!data ? 'fd-unused' : paint ? 'fd-paint' : 'fd-row') +
                (group ? ' fd-group' : '') + (selected ? ' fd-active' : '') +
                (data && data.pending ? ' fd-pending' : '');
            if (data && !data.disabled) row.fdItem = data.item;
        });
        notice.style.display = items.length ? 'none' : 'block';
        notice.textContent = items.length ? '' : empty();
        const last = Math.min(items.length, first + count);
        label.textContent = items.length ? (first + 1) + '-' + last + ' of ' + items.length : '';
        disable(back, first === 0);
        disable(next, last >= items.length);
        redraw();
    }

    function move(direction) {
        const start = first + direction * count;
        if (start < 0 || start >= items.length) return;
        first = start;
        draw();
    }
    list.addEventListener('wheel', event => {
        event.preventDefault();
        if (event.deltaY) move(event.deltaY < 0 ? -1 : 1);
    });
    return (rows, focus) => {
        items = rows;
        if (focus !== undefined) {
            const position = focus ? items.findIndex(row => row.item === focus) : 0;
            first = Math.floor(Math.max(0, position) / count) * count;
        }
        if (first >= items.length) first = 0;
        draw();
    };
}

export function showPicker(fleet, onClose, page = document.body) {
    let busy = false;
    let closing = false;
    let opening = true;
    let pendingRow = null;
    let queued = null;
    let filter = 'All';
    const categories = new Map();
    const buttons = [];
    const root = el('div', 'fd-wrap', page);
    root.setAttribute('data-input-group', 'inputLocker');
    const panel = el('div', 'fd-panel', root);
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Free Flight aircraft');
    panel.setAttribute('aria-modal', 'true');
    // Set final dimensions before attaching search resources and icons.
    const layout = fitPicker(root, panel, page !== document.body, close);
    const redraw = layout.redraw;
    const header = el('div', 'fd-header', panel);
    const logo = el('div', 'fd-logo', header);
    logo.innerHTML = '<svg width="38" height="38" viewBox="0 0 128 128">' +
        '<path fill="#2392bd" d="M16 58h24l8 5-3 4H16zM61 83l4-3 5 8v24h-9z"/>' +
        '<path fill="#f3fbff" d="M108 20c-5-5-16 1-23 8L70 43l-42-9-9 9 34 18-14 16-15-1-7 7 18 10z"/>' +
        '<path fill="#73dcff" d="M108 20c5 5-1 16-8 23L85 58l9 42-9 9-18-34-16 14 1 15-7 7-10-18z"/>' +
        '<path fill="#73dcff" d="M14 109l12-12 5 5-12 12h-5z"/>' +
        '</svg>';
    const title = el('div', 'fd-title', header);
    el('div', 'fd-label', title, 'FREE FLIGHT');
    el('div', 'fd-heading', title, 'Aircraft list');
    const search = field(header, 'Search aircraft or developer', () => renderList(null), () => {
        if (search.value.trim() && matches.length === 1) selectAircraft(matches[0]);
    });
    const tabs = el('div', 'fd-tabs', panel);
    const body = el('div', 'fd-columns', panel);
    const left = el('div', 'fd-left', body);
    const right = el('div', 'fd-right', body);
    const footer = el('div', 'fd-footer', panel);
    const status = el('span', 'fd-status', footer);
    status.setAttribute('role', 'status');
    el('span', 'fd-version', footer, 'FlightDeck MSFS 2024 Menu UI 0.1.4');
    const done = control(footer, '', close, 'fd-done');
    el('span', 'fd-hover-fill', done).setAttribute('aria-hidden', 'true');
    icon(done, 'back', '#092534');
    el('span', '', done, 'Back to map');

    const ready = 'Changes apply immediately.';
    let message = ready;
    let matches = [], filteredPaints = [];
    const statusText = text => {
        const next = !busy && text ? text : message;
        if (closing || status.textContent === next) return;
        status.textContent = next;
        redraw();
    };
    const errorText = error => (error && error.message) || 'Selection unavailable. Try Original.';
    const table = el('div', 'fd-table', left);
    el('span', '', table, 'AIRCRAFT');
    el('span', '', table, 'DEVELOPER');
    el('span', '', table, 'TYPE');
    const planes = pages(left, 11, false, selectAircraft, statusText, redraw,
        () => opening ? 'Loading aircraft...' : 'No matching aircraft');

    const hero = el('div', 'fd-hero', right);
    const preview = el('div', 'fd-preview', hero);
    const current = el('div', 'fd-current', hero);
    const variants = el('div', 'fd-variants', right);
    el('span', 'fd-label', variants, 'VARIANT');
    const model = el('span', 'fd-model', variants);
    let choices = [], variantIndex = -1;
    const variantButtons = ['previous', 'next'].map((name, i) => {
        const button = control(variants, '', () => {
            if (busy || variantIndex < 0 || choices.length < 2) return;
            const choice = choices[(variantIndex + (i ? 1 : -1) + choices.length) % choices.length];
            run('Changing variant...', () => fleet.choose(choice, true), fleet.row, true);
        }, 'fd-step');
        button.title = i ? 'Next variant' : 'Previous variant';
        button.setAttribute('aria-label', button.title);
        icon(button, name);
        return button;
    });
    const paintHeader = el('div', 'fd-paint-head', right);
    el('div', 'fd-label', paintHeader, 'LIVERY');
    const paintSearch = field(paintHeader, 'Filter liveries', () => renderPaints(null), () => {
        if (paintSearch.value.trim() && filteredPaints.length === 1) applyPaint(filteredPaints[0]);
    });
    const paints = pages(right, 5, true, applyPaint, statusText, redraw,
        () => busy ? 'Loading liveries...' : fleet.current ? 'No matching liveries' : 'Select an aircraft');

    function renderList(focus) {
        const words = search.value.trim().toLowerCase().split(/\s+/);
        matches = opening ? [] : fleet.planes.filter(a => {
            const category = categories.get(a);
            if (filter !== 'All' && category !== filter) return false;
            const text = [aircraftName(a), a.creator, a.variation, a.variationDisplayName, category].join(' ').toLowerCase();
            return words.every(word => text.indexOf(word) >= 0);
        });
        planes(matches.map(a => {
            const name = aircraftName(a);
            return {
                item: a, name, creator: a.creator || '-', category: categories.get(a),
                type: a.isUsable === false ? 'Unavailable' : categories.get(a),
                selected: !busy && a === fleet.row, pending: busy && a === pendingRow,
                disabled: a.isUsable === false,
                title: [name, a.variationDisplayName, a.creator].filter(Boolean).join(' / ')
            };
        }), focus);
    }

    function renderPaints(focus) {
        const text = paintSearch.value.toLowerCase().trim();
        filteredPaints = busy ? [] : fleet.paints.filter(p => (p.title || p.id).toLowerCase().indexOf(text) >= 0);
        paints(filteredPaints.map(p => ({
            item: p, name: p.title || p.id, title: p.title || p.id,
            disabled: !!p.isDisabled, selected: !!p.isSelected
        })), focus);
    }

    function filterBy(type, focus) {
        filter = type;
        buttons.forEach(tab => {
            const selected = tab.type === type;
            tab.button.setAttribute('aria-pressed', String(selected));
            tab.button.className = selected ? 'fd-control fd-active' : 'fd-control';
        });
        renderList(focus);
    }

    function buildTabs() {
        const totals = { All: fleet.planes.length };
        fleet.planes.forEach(a => {
            const type = typeOf(a);
            categories.set(a, type);
            totals[type] = (totals[type] || 0) + 1;
        });
        ['All'].concat(types).forEach(type => {
            if (!totals[type] && type !== 'All') return;
            const choose = () => filterBy(type, null);
            const btn = control(tabs, type, choose);
            el('span', '', btn, totals[type]);
            buttons.push({ button: btn, type });
        });
    }

    function details() {
        const a = busy ? null : fleet.current;
        current.textContent = busy ? (pendingRow ? aircraftName(pendingRow) : message) :
            a ? aircraftName(a) : 'Select an aircraft';
        current.title = current.textContent;
        const selected = a && fleet.paints.find(p => p.isSelected);
        const path = (selected && selected.imageUrl) || (a && a.thumbnailPath);
        if (preview.firstChild) preview.removeChild(preview.firstChild);
        if (path) {
            const image = el('img', '', preview);
            image.alt = '';
            image.onload = () => {
                if (!closing && image.parentNode === preview) {
                    image.style.visibility = 'visible';
                    redraw();
                }
            };
            image.src = path;
        }
        choices = a ? fleet.variants.filter(item => !item.isDisabled) : [];
        variantIndex = choices.findIndex(v => v.id === a.variationId);
        if (variantIndex < 0) variantIndex = choices.findIndex(v => v.isSelected);
        const label = busy ? 'Loading...' : (choices[variantIndex] && choices[variantIndex].title) ||
            (a && (a.variationDisplayName || 'Default')) || '-';
        model.textContent = model.title = label;
        variantButtons.forEach(button => {
            const unavailable = variantIndex < 0 || choices.length < 2;
            disable(button, unavailable);
            button.style.display = unavailable ? 'none' : 'flex';
        });
        paintSearch.disabled = busy || !a;
        renderPaints(selected || null);
    }

    function applyPaint(paint) {
        if (busy || !paint || paint.isDisabled || paint.isSelected || fleet.paints.indexOf(paint) < 0) return;
        run('Applying livery...', () => fleet.choose(paint, false), fleet.row, false);
    }

    function showPending(text, row, resetSearch) {
        pendingRow = row;
        panel.classList.add('fd-busy');
        panel.setAttribute('aria-busy', 'true');
        status.classList.remove('fd-error');
        status.textContent = message = text;
        paintSearch.disabled = true;
        if (resetSearch && paintSearch.value) paintSearch.resetSearch();
        details();
        renderList();
        redraw();
    }

    function selectAircraft(row) {
        if (closing || opening || row.isUsable === false || row === pendingRow) return;
        if (busy) {
            // Serialize simulator mutations. Keep only the latest pending
            // aircraft and never publish an intervening selection's details.
            queued = row;
            showPending('Selecting aircraft...', row, true);
            return;
        }
        if (row === fleet.row && fleet.current && fleet.paints.length) {
            renderList();
            details();
            return;
        }
        run('Selecting aircraft...', () => fleet.select(row), row, true);
    }

    async function run(text, action, row, resetSearch) {
        if (busy || closing) return;
        busy = true;
        showPending(text, row, resetSearch);
        // Present the empty/disabled paint list before the store can block
        // the UI thread and before the native map changes its aircraft.
        await layout.present();
        if (closing) return;
        if (opening) {
            search.connectNative(redraw);
            paintSearch.connectNative(redraw);
        }
        let failure, recovered = false;
        try {
            if (!queued) await action();
        } catch (error) {
            if (!closing && !queued) {
                status.textContent = message = 'Checking the current MSFS selection...';
                redraw();
                console.warn('FlightDeck MSFS 2024 Menu UI selection: ' + errorText(error));
                try {
                    recovered = await fleet.recover();
                } catch (retryError) {
                    fleet.clearSelection();
                    failure = errorText(retryError);
                }
            }
        }
        if (closing) return;
        busy = false;
        pendingRow = null;
        if (queued) {
            const next = queued;
            queued = null;
            return run('Selecting aircraft...', () => fleet.select(next), next, true);
        }
        const initial = opening;
        opening = false;
        if (initial) buildTabs();
        panel.classList.remove('fd-busy');
        panel.setAttribute('aria-busy', 'false');
        message = failure || (recovered ? 'Showing the current MSFS selection.' : ready);
        status.textContent = message;
        if (failure) status.classList.add('fd-error');
        filterBy(filter, initial ? fleet.row : undefined);
        details();
        layout.resize();
        redraw(initial);
    }

    async function close() {
        if (closing) return;
        closing = true;
        queued = null;
        disable(done, true);
        window.removeEventListener('keydown', key, true);
        [search, paintSearch].forEach(input => {
            try {
                if (input.native) input.native.deactivate();
            } catch (error) { console.warn('FlightDeck MSFS 2024 Menu UI search closed. ' + error); }
        });
        layout.dispose();
        root.remove();
        try { await fleet.close(); }
        catch (error) { console.warn('FlightDeck MSFS 2024 Menu UI could not restore the aircraft tab. ' + error); }
        onClose();
    }
    function key(event) {
        if (event.key === 'Escape' || event.keyCode === 27) {
            event.preventDefault();
            event.stopPropagation();
            close();
        }
    }
    window.addEventListener('keydown', key, true);
    ['click', 'mousedown', 'mouseup', 'wheel', 'keydown', 'keyup'].forEach(name =>
        root.addEventListener(name, event => event.stopPropagation()));
    run('Loading aircraft...', () => fleet.open(), null, false);
    return { close };
}
