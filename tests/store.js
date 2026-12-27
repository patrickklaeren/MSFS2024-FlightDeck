// A small simulated menu store for the offline preview and browser smoke test only.
export function mockAircraft() {
    const planes = [
        ['Airbus A220-300', 'Synaptic Simulations'],
        ['Airbus A320neo', 'iniBuilds'],
        ['Airbus A350-900', 'iniBuilds'],
        ['Boeing 737 MAX 8', 'Asobo Studio'],
        ['Boeing 787-10', 'Asobo Studio'],
        ['Cessna Citation CJ4', 'Working Title'],
        ['Cirrus Vision Jet', 'FlightFX'],
        ['Embraer Phenom 100', 'Demo collection'],
        ['ATR 72-600', 'Microsoft'],
        ['Beechcraft King Air 350i', 'Asobo Studio'],
        ['Daher TBM 930', 'Asobo Studio'],
        ['Pilatus PC-12', 'Carenado'],
        ['Cessna 172 Skyhawk', 'Asobo Studio'],
        ['Diamond DA40 NG', 'Asobo Studio'],
        ['Piper PA-28 Warrior', 'Just Flight'],
        ['Alouette III', 'Demo collection', 'HELICOPTER'],
        ['Bell 407', 'Nemeth Designs', 'HELICOPTER'],
        ['DG Aviation DG-1001', 'Demo collection', 'GLIDER'],
        ['Hot air balloon', 'Demo collection', 'BALLOON']
    ].map(([displayName, creator, category], index) => ({
        aircraftId: index, variationIndex: 0, variationId: 'v' + index + '.0',
        displayName, creator, category: category || 'AIRPLANE', isValid: true
    }));
    const colors = [
        ['Factory white', '#7399b4'], ['Northstar', '#156bc3'], ['Coastal', '#00a5a2'],
        ['Solstice', '#e8802a'], ['Meridian', '#6539ac'], ['Crimson', '#aa354a'], ['Nightfall', '#233044']
    ];
    let a = planes[1], paint = 1;
    const list = items => ({
        requestRange: async () => items().length,
        getElement: async i => items()[i]
    });
    const paints = () => colors.map(([title, color], i) => ({
        id: a.variationId + ':' + i, title, isSelected: i === paint,
        imageUrl: illustration(a.displayName, color, a.category)
    }));
    return {
        FilteredCategory: async () => 'PLANETYPE_ALL',
        UpdateAircraftList: { request: async () => {} },
        AircraftList: list(() => planes.map(p => ({ ...p }))),
        CurrentAircraft: async () => ({ ...a }),
        Configurator: {
            Details: async () => a,
            SetAircraftForConfigurator: { request: async ref => {
                const [index, variant] = ref.split('||').map(Number);
                if (index !== a.aircraftId) paint = 0;
                a = planes[index];
                a.variationIndex = variant;
                a.variationId = 'v' + index + '.' + variant;
            } },
            Items: list(() => ['Standard', 'Extended range'].map((title, index) => ({
                id: 'v' + a.aircraftId + '.' + index, title, isSelected: a.variationIndex === index
            }))),
            SelectItem: { request: async id => {
                a.variationId = id;
                a.variationIndex = Number(id.split('.')[1]);
                paint = 0;
            } },
            Liveries: list(paints),
            SaveVariationId: { request: async id => { paint = Number(id.split(':')[1]); } }
        }
    };
}

// Original generic schematic in place of the sim's selected livery thumbnail.
function illustration(name, color, category) {
    const fuselage = `<g transform="translate(37,17) rotate(-6 190 80)">
        <path fill="#c2d0d9" d="M156 62L231 16H247L205 72Z"/>
        <path fill="url(#body)" d="M12 82Q19 74 32 72Q43 61 61 61H297L350 66L360 73Q323 92 271 94H55Q10 95 12 82Z"/>
        <path fill="${color}" d="M28 89Q121 98 232 80L298 65L358 68Q271 98 213 95H61Z"/>
        <path fill="${color}" d="M306 65L324 5H342L352 69Z"/>
        <path fill="white" d="M320 47L332 18L335 41L326 38Z"/>
        <path fill="#52687a" d="M36 70L47 64H61L58 71Z"/>
        <path stroke="#304556" stroke-width="4" stroke-dasharray="2 4" d="M74 72H284"/>
        <path fill="#8298ae" d="M306 76L353 57H366L344 74Z"/>
        <path fill="url(#body)" d="M139 85L244 103L266 99L257 108L182 105Z"/>
        <path fill="${color}" d="M123 92H153Q170 100 159 107L121 109Q115 102 123 92Z"/>
        <ellipse cx="123" cy="100" rx="4" ry="8" fill="#182b38"/>
        </g>`;
    const other = `<path d="M90 109L230 35L365 109L230 68Z" fill="${color}"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 456 185">
        <defs>
        <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#385976"/><stop offset="1" stop-color="#b7d5e7"/></linearGradient>
        <linearGradient id="body" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".58" stop-color="#eaf3f7"/><stop offset="1" stop-color="#889aac"/></linearGradient>
        </defs>
        <path fill="url(#sky)" d="M0 0H456V185H0Z"/>
        <path fill="#e3edf3" opacity=".45" d="M0 112L43 116L98 131L125 120L170 140L221 114L251 121L320 96L357 107L418 78L456 90V185H0Z"/>
        <path fill="#6489a7" d="M0 133L50 127L72 137L99 139L184 117L206 129L241 128L285 109L362 133L408 103L456 114V185H0Z"/>
        ${category === 'AIRPLANE' && /Airbus|Boeing|Embraer|Citation/.test(name) ? fuselage : other}
        </svg>`;
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
