// MSFS mainUi uses Coherent GT. Keep the installed scripts compatible with ES2017.
export const types = ['Airliners', 'Jets', 'Turboprops', 'Pistons', 'Helicopters', 'Gliders', 'Other'];

export function typeOf(a) {
    const tag = [a.category, a.uiTypeRole, a.planeType].join(' ').toUpperCase();
    if (a.isGlider || /GLIDER|SAILPLANE/.test(tag)) return 'Gliders';
    if (/HELICOPTER|ROTORCRAFT/.test(tag)) return 'Helicopters';
    if (/AIRLINER/.test(tag)) return 'Airliners';
    if (/JET|TURBOFAN/.test(tag)) return 'Jets';
    if (/TURBO/.test(tag)) return 'Turboprops';
    if (/EVTOL|AIRSHIP|BALLOON/.test(tag)) return 'Other';
    if (/PROPELLER|PISTON|ENGINE PROP/.test(tag)) return 'Pistons';

    // Most fixed-wing AircraftInfo records just say AIRPLANE. Classify common
    // families by model, never by livery, publisher or an assumed engine speed.
    // Some packages use an internal model code and put the recognizable
    // family only in displayName. Keep separate aircraft IDs as separate rows.
    return modelType(a.displayName) || modelType(a.modelName, a.brandName) || 'Other';
}

function modelType(name, brand) {
    if (!name) return;
    // Keep word boundaries. Removing every separator turned EXTRA 330LT into
    // a spurious A330. Optional spaces accept e.g. C-17A, C 17A and C17A.
    const model = [brand, name].join(' ').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
    if (/\b(ARCHER ?(?:AVIATION )?MIDNIGHT|EVTOL|AIRSHIP|BALLOON)\b/.test(model)) return 'Other';
    if (/\b(HELICOPTERS?|ROTORCRAFT|CHINOOK)\b/.test(model) ||
        /\b(BELL ?(206|407|429)|ROBINSON ?R ?(22|44|66)|CABRI ?G2|CH ?47|H ?225)(?!\d)/.test(model)) return 'Helicopters';
    if (/\b(GLIDER|SAILPLANE|DG ?1001|LS ?8)(?!\d)/.test(model)) return 'Gliders';

    if (/\b(?:AIRBUS ?)?A ?(2[12]0|3(00|10|1[89]|2[01]|3[01]|4[056]|5[09]|80))(?!\d)/.test(model)) return 'Airliners';
    if (/\b(BOEING ?307|B307|STRATOLINER|(?:BOEING ?)?B?7[0-8]7)(?!\d)/.test(model) ||
        /\b(MD ?([89]\d|11)|DC ?(8|9|10)|E ?1[79][05]|BAE ?146|CONCORDE)(?!\d)/.test(model) ||
        /\b(CRJ|ERJ)(?:\d|\b)/.test(model)) return 'Airliners';

    if (/\b(ATR ?(42|72)|DHC ?[68]|DASH ?8|Q400|B350|C?208|(?:C|CESSNA) ?408|PC ?(6|12))(?!\d)/.test(model) ||
        /\b(SAAB ?340[AB]?|SC ?7|SKY ?VAN|CL ?415(?:EAF)?)\b/.test(model) ||
        /\b(C ?130|A400M|MU ?2|BN ?2T|AT ?802)(?!\d)/.test(model) ||
        /\b(TBM|TURBOPROP|TURBO ?BEAVER|KING ?AIR|SKY ?COURIER|CARAVAN|KODIAK|TWIN ?OTTER|TURBO ?PORTER)/.test(model)) return 'Turboprops';

    // A bare HAWK prefix also matches the CGS ultralight and every Hawker.
    if (/\b(AN ?225|C ?17|XB ?1|CJ ?[1-4]|SF ?50|PC ?24|F ?(14|15|16|18|22|35)|F ?A ?18|L ?39|A ?10C)(?!\d)/.test(model) ||
        /\b((?:BAE|HAWKER SIDDELEY) HAWK|HAWK T ?[12]A?)\b/.test(model) ||
        /\bHAWKER ?(4000?|[6789]00)(?!\d)/.test(model) ||
        /\b(CITATION|LONGITUDE|LEAR ?JET|VISION ?JET|HONDA ?JET|PHENOM|CHALLENGER|GULFSTREAM|EUROFIGHTER|TYPHOON|FALCON)/.test(model)) return 'Jets';

    if (/\b(?:CESSNA ?|C ?)?(1[57]2|18[025]|20[67]|310|414)(?!\d)/.test(model) ||
        /\b(D ?17[A-GS]?|STAGGERWING|T ?207A?|CGS ?HAWK|HAWK ?ARROW)\b/.test(model) ||
        /\b(ZIVKO ?EDGE|EDGE ?540|SHOCK ?(?:ULTRA|CUB)|ZLIN (?:AVIATION )?NORDEN)\b/.test(model) ||
        /\b(?:CESSNA|C) ?(188|195|400|404)(?!\d)/.test(model) ||
        /\b(D ?18S|DHC ?[24]|D[AV] ?20|DA ?(40|42|50|62)|SR ?2[02]|J ?3|PA ?(18|24|28|34|44))(?!\d)/.test(model) ||
        /\b(DR ?400|DC ?3|VL ?3|P ?51|EXTRA ?330|ICON ?A5|RV ?\d\d?)(?!\d)/.test(model) ||
        /\b(SKYHAWK|SKYLANE|BONANZA|BARON|TWIN ?BEECH|CORVALIS|(?:NX|X|SUPER)?CUB|ARCHER|WARRIOR)\b/.test(model) ||
        /\b(SENECA|SEMINOLE|CHEROKEE|MOONEY|BEAVER|SAVAGE|SPITFIRE|PITTS)\b/.test(model)) return 'Pistons';
}

export function aircraftName(a) {
    const raw = a.displayName || [a.brandName, a.modelName].join(' ').trim() || a.variation || 'Unnamed aircraft';
    // Prefer a single accented glyph when available. Keep the original MSFS
    // record intact and use basic spacing and dash characters for the UI.
    const name = String(raw).replace(/[\u00a0\u202f]/g, ' ').replace(/[\u2010-\u2015\u2212]/g, '-');
    return name.normalize ? name.normalize('NFC') : name;
}

function bounded(answer, deadline, message) {
    const remaining = deadline == null ? 5000 : Math.max(0, deadline - Date.now());
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(message || 'Simulator did not respond in time.')), remaining);
        Promise.resolve(answer).then(value => {
            clearTimeout(timer);
            resolve(value);
        }, error => {
            clearTimeout(timer);
            reject(error);
        });
    });
}

async function readList(node, deadline) {
    const items = [];
    let size = 0;
    for (let i = 0; i === 0 || i < size; i += 500) {
        size = await bounded(node.requestRange(i, 500), deadline);
        // Keep only one range active per node. Read its elements in small
        // batches so a library of 148 aircraft doesn't cost 148 round trips.
        const end = Math.min(i + 500, size);
        for (let j = i; j < end; j += 16) {
            const batch = [];
            for (let k = j; k < Math.min(j + 16, end); k++) batch.push(node.getElement(k));
            const rows = await bounded(Promise.all(batch), deadline);
            rows.forEach(item => { if (item) items.push(item); });
        }
    }
    return items;
}

// AircraftInfo and configurator items don't all expose aircraftId. Use it
// whenever present because different aircraft can share a variant name.
function sameOwner(item, row) {
    return item.aircraftId == null || row.aircraftId == null ||
        String(item.aircraftId) === String(row.aircraftId);
}

function matchesAircraft(item, row, id) {
    return item && item.isValid !== false && item.variationId === id && sameOwner(item, row);
}

function matchesPaint(item, row, id) {
    return sameOwner(item, row) && String(item.id).indexOf(id + ':') === 0;
}

function paintKey(item) {
    return JSON.stringify([item.id, item.title, item.imageUrl]);
}

function sortedPlanes(rows) {
    // Keep stable, mutable picker rows separate from the native store. A
    // variant can replace the simulator's record while we're awaiting Details.
    // Read fields explicitly since store accessors need not be enumerable.
    const fields = ['aircraftId', 'variationId', 'variationIndex', 'variationDisplayName',
        'isUsable', 'isValid', 'displayName', 'modelName', 'brandName', 'creator', 'variation',
        'category', 'uiTypeRole', 'planeType', 'isGlider', 'thumbnailPath'];
    const planes = rows.map(a => {
        const copy = {};
        fields.forEach(key => { copy[key] = a[key]; });
        return copy;
    });
    const groups = new Map();
    planes.forEach(a => groups.set(a, types.indexOf(typeOf(a))));
    return planes.sort((a, b) => groups.get(a) - groups.get(b) ||
        aircraftName(a).localeCompare(aircraftName(b)));
}

function findRow(rows, current) {
    const usable = rows.filter(r => r.isUsable !== false && sameOwner(r, current));
    const exact = usable.filter(r => r.variationId === current.variationId);
    if (exact.length === 1) return exact[0];
    // The library can retain the previous variant on a modular aircraft.
    if (current.aircraftId != null && usable.length === 1 &&
        usable[0].aircraftId != null) return usable[0];
}

function sameModel(a, b) {
    return a.displayName && a.displayName === b.displayName &&
        (!a.creator || !b.creator || a.creator === b.creator);
}

// One instance per opening. The sim releases the configurator on some page
// changes. Never send a variant or paint to a different or released aircraft.
export class Fleet {
    constructor(aircraft) {
        this.api = aircraft;
        this.config = aircraft.Configurator;
        this.planes = [];
        this.closed = false;
        this.revision = 0;
        this.clearSelection();
    }

    clearSelection() {
        this.row = this.current = null;
        this.variants = [];
        this.paints = [];
    }

    check(revision) {
        if (this.closed || revision !== this.revision) throw new Error('Aircraft changed. Select it again.');
    }

    async until(read, message, revision, end) {
        while (!this.closed) {
            this.check(revision);
            if (Date.now() >= end) break;
            const result = await bounded(read(), end, message);
            this.check(revision);
            if (result) return result;
            await new Promise(resolve => setTimeout(resolve, Math.min(120, end - Date.now())));
        }
        throw new Error(message);
    }

    async readAircraft(revision, end) {
        this.check(revision);
        await bounded(this.api.UpdateAircraftList.request(''), end);
        this.check(revision);
        this.config = this.api.Configurator;
        return this.until(async () => {
            const list = await readList(this.api.AircraftList, end);
            return list.length && list;
        }, 'No aircraft loaded. Try the stock picker.', revision, end);
    }

    async open() {
        const revision = ++this.revision;
        const category = await bounded(this.api.FilteredCategory());
        if (this.closed) return;
        // The sim can invalidate an aircraft selected outside its last native tab.
        if (category && category !== 'PLANETYPE_ALL') {
            this.restore = category;
            await bounded(this.api.SetAircraftCategoryFilter.request('PLANETYPE_ALL'));
        }
        if (this.closed) return;
        this.planes = sortedPlanes(await this.readAircraft(revision, Date.now() + 5000));
        const current = await bounded(this.api.CurrentAircraft());
        this.check(revision);
        const candidates = this.planes.filter(a => matchesAircraft(current, a, a.variationId) && a.isUsable !== false);
        if (candidates.length) {
            // Don't reset the chosen livery just by reopening the list.
            const details = await bounded(this.config.Details());
            this.check(revision);
            // If CurrentAircraft omitted its aircraftId, never send an
            // arbitrary first match to the simulator just by opening the UI.
            if (candidates.length > 1 && (!details || details.aircraftId == null)) return;
            const row = candidates.length === 1 ? candidates[0] :
                candidates.find(a => matchesAircraft(details, a, a.variationId));
            if (!row) return;
            if (matchesAircraft(details, row, row.variationId)) {
                await this.refresh(row, revision, { alreadyLoaded: true });
            } else {
                await this.select(row);
            }
        }
    }

    async close() {
        this.closed = true;
        this.clearSelection();
        if (this.restore) {
            await bounded(this.api.SetAircraftCategoryFilter.request(this.restore));
            await bounded(this.api.UpdateAircraftList.request(''));
        }
    }

    async nativeAircraft(end) {
        const [current, details] = await bounded(Promise.all([
            this.api.CurrentAircraft(), this.config.Details()
        ]), end);
        if (!current || current.isValid === false || !current.variationId ||
            !matchesAircraft(details, current, current.variationId)) return null;
        // Snapshot identity before another store read can mutate the proxy.
        return {
            aircraftId: current.aircraftId == null ? details.aircraftId : current.aircraftId,
            variationId: current.variationId,
            variationIndex: current.variationIndex == null ? details.variationIndex : current.variationIndex,
            current
        };
    }

    async confirmed(row, id, end) {
        const live = await this.nativeAircraft(end);
        if (!matchesAircraft(live, row, id)) return false;
        if (live.aircraftId == null &&
            this.planes.some(a => a.variationId === id && !sameOwner(a, row))) return false;
        return live;
    }

    // Refresh the native inventory as reopening the picker would, without
    // issuing a second selection or resetting a livery MSFS already accepted.
    async recover() {
        if (this.closed) throw new Error('Aircraft list closed.');
        const revision = ++this.revision;
        const end = Date.now() + 3500;
        this.clearSelection();
        const fresh = await this.readAircraft(revision, end);
        this.check(revision);
        if (!this.planes.length) this.planes = sortedPlanes(fresh);
        const target = await this.until(async () => {
            const live = await this.nativeAircraft(end);
            if (!live) return;
            const source = findRow(fresh, live);
            if (!source) return;
            let row = findRow(this.planes, live);
            if (!row) {
                // An owner ID can change with the variant. Only reuse a unique
                // existing model if the freshly read inventory confirms it.
                const models = this.planes.filter(a => a.isUsable !== false && sameModel(a, source));
                if (models.length !== 1) return;
                row = models[0];
            }
            if (live.variationIndex == null && source.variationId === live.variationId) {
                live.variationIndex = source.variationIndex;
            }
            return { row, live };
        }, 'Could not confirm the current aircraft.', revision, end);
        await this.refresh(target.row, revision, { end, live: target.live, alreadyLoaded: true });
        return true;
    }

    // SelectItem takes a configurator ID. A modular aircraft can return a
    // different canonical variationId or change owner after that operation.
    async changedVariant(row, requested, revision, end) {
        let fresh;
        const reread = Date.now() + 350;
        return this.until(async () => {
            const live = await this.nativeAircraft(end);
            this.check(revision);
            if (live && matchesAircraft(live, row, requested)) return live;
            const changed = live && (live.variationId !== row.variationId || !sameOwner(live, row));
            if (!fresh && (changed || Date.now() >= reread)) {
                fresh = await this.readAircraft(revision, end);
                return;
            }
            if (!changed || !fresh) return;
            const source = findRow(fresh, live);
            if (!sameOwner(live, row)) {
                // Don't follow an unrelated external aircraft change or
                // reassign another visible model's owner to this row.
                if (findRow(this.planes, live) || !sameModel(row, source || live.current)) return;
            }
            if (live.variationId !== requested) {
                // An alias is valid only if the native rows agree on the
                // canonical ID or the configurator marks our choice selected.
                if (!source || source.variationId !== live.variationId) {
                    const items = await readList(this.config.Items, end);
                    if (!items.some(v => sameOwner(v, live) && v.id === requested && v.isSelected)) return;
                }
            }
            if (live.variationIndex == null && source && source.variationId === live.variationId) {
                live.variationIndex = source.variationIndex;
            }
            return live;
        }, 'Variant not confirmed.', revision, end);
    }

    async select(row) {
        if (this.closed || this.planes.indexOf(row) < 0 || row.isUsable === false ||
            row.aircraftId == null || row.aircraftId < 0 || row.variationIndex == null || !row.variationId) return;
        const revision = ++this.revision;
        const end = Date.now() + 5000;
        this.clearSelection();
        await bounded(this.config.SetAircraftForConfigurator.request(row.aircraftId + '||' + row.variationIndex), end);
        await this.refresh(row, revision, { end });
    }

    async refresh(row, revision, options) {
        const { end = Date.now() + 5000, paintId, alreadyLoaded, requested } = options;
        const target = options.live || row;
        const id = target.variationId;
        const owner = target.aircraftId == null ? row : target;
        const confirmed = await this.until(() => this.confirmed(owner, id, end), 'Aircraft change not confirmed.', revision, end);
        // Details can switch first, followed by the two lists in different
        // frames. Read them together and publish only one confirmed snapshot.
        const settle = Date.now() + 350;
        // During an actual switch an empty list can persist for several
        // seconds. Don't permanently publish it after the first blank frame.
        const grace = Date.now() + (alreadyLoaded ? 1100 : 3600);
        const previous = this.last && this.last.variationId === id &&
            (!sameOwner(this.last, owner) ? this.last.keys : this.last.excluded);
        const alias = requested || (this.last && matchesAircraft(this.last, owner, id) && this.last.alias);
        const snapshot = await this.until(async () => {
            const lists = await Promise.all([readList(this.config.Items, end), readList(this.config.Liveries, end)]);
            this.check(revision);
            let variants = lists[0].filter(v => sameOwner(v, owner));
            // A shared variationId makes the prefix ambiguous. Discard
            // untagged entries replayed from the previous aircraft.
            const paints = lists[1].filter(p => matchesPaint(p, owner, id) &&
                (!previous || p.aircraftId != null || !previous.has(paintKey(p))));
            const marked = variants.find(v => v.isSelected);
            const displayed = confirmed.current.variationDisplayName;
            const active = marked && (marked.id === alias || (displayed && marked.title === displayed)) ? marked.id : id;
            if (lists[0].length && (!variants.some(v => v.id === active) ||
                variants.some(v => v.isSelected && v.id !== active))) {
                // Some configurators use unrelated IDs in Items. Let stale
                // frames settle, then omit ambiguous variant controls only.
                if (Date.now() < settle) return;
                variants = [];
            }
            if (!paints.length && (lists[1].length || Date.now() < grace)) return;
            const selected = paints.filter(p => p.isSelected);
            if (selected.length > 1 || (paintId && (!selected.length || selected[0].id !== paintId))) return;
            // A mixed list can contain just the first row of the new aircraft.
            // Allow persistent unrelated entries, but never expose them.
            if (Date.now() < settle && (paints.length !== lists[1].length ||
                (!selected.length && paints.some(p => p.isSelected === false)))) return;
            const live = await this.confirmed(owner, id, end);
            if (!live) throw new Error('Aircraft changed. Select it again.');
            return { live, variants, paints };
        }, paintId ? 'Livery not confirmed. Check the stock picker.' :
            'Variants or liveries are still loading. Select the aircraft again.', revision, end);
        this.check(revision);
        const live = snapshot.live;
        if (live.aircraftId != null) row.aircraftId = live.aircraftId;
        const index = live.variationIndex == null ? target.variationIndex : live.variationIndex;
        if (index != null) row.variationIndex = index;
        row.variationId = id;
        if (live.current.variationDisplayName) row.variationDisplayName = live.current.variationDisplayName;
        this.row = row;
        this.current = live.current;
        this.variants = snapshot.variants;
        this.paints = snapshot.paints;
        this.last = { aircraftId: row.aircraftId, variationId: id, alias,
            keys: new Set(this.paints.map(paintKey)), excluded: previous };
    }

    async choose(item, variant) {
        const options = variant ? this.variants : this.paints;
        if (!this.current || options.indexOf(item) < 0 || item.isDisabled || item.isSelected) return;
        const row = this.row;
        const id = this.current.variationId;
        if (!sameOwner(item, row) || (!variant && !matchesPaint(item, row, id))) return;
        const requested = item.id;
        const revision = ++this.revision;
        const end = Date.now() + 5000;
        const valid = await this.confirmed(row, id, end);
        this.check(revision);
        if (!valid || requested !== item.id) throw new Error('Aircraft changed. Select it again.');
        this.clearSelection();
        if (variant) {
            await bounded(this.config.SelectItem.request(requested), end);
            const live = await this.changedVariant(row, requested, revision, end);
            await this.refresh(row, revision, { end, live, requested });
        } else {
            await bounded(this.config.SaveVariationId.request(requested), end);
            await this.refresh(row, revision, { end, paintId: requested });
        }
    }
}
