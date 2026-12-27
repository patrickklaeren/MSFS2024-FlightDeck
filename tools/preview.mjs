// Package the real picker with sample data so Preview.html works over file://.
import { readFileSync, writeFileSync } from 'node:fs';
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const modules = ['src/aircraft.js', 'src/activation.js', 'src/redraw.js', 'src/layout.js', 'src/picker.js', 'tests/store.js']
    .map(file => read(file).replace(/^import .*$/gm, '').replace(/^export /gm, '')).join('\n');
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>FlightDeck MSFS 2024 Menu UI · Aircraft list preview</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(read('assets/logo.svg'))}">
<style>
html,body { margin:0; height:100%; overflow:hidden; font:16px "Segoe UI",sans-serif; }
body { display:flex; align-items:center; justify-content:center; color:white;
       background:radial-gradient(ellipse at 68% 80%, #4c94aa, #1b455c 63%, #082136); }
#preview { text-align:center; }
#preview button { background:#73dcff; color:#061526; padding:14px 28px; border:0; font:inherit; cursor:pointer; }
small { z-index:100001; position:absolute; bottom:0.75vh; font-size:1.45vh; letter-spacing:1px; color:#bdccda; }
${read('src/menu.css')}
</style></head><body>
<div id="preview"><div style="width:88px;margin:auto">${read('assets/logo.svg').replace('width="256" height="256"', 'width="88" height="88"')}</div><h1>FlightDeck MSFS 2024 Menu UI</h1><button type="button">Open aircraft list</button></div>
<small>OFFLINE PREVIEW &nbsp; / &nbsp; SAMPLE AIRCRAFT AND LIVERIES</small>
<script>
'use strict';
${modules}
const store = mockAircraft();
const preview = document.querySelector('#preview');
function openList() {
    preview.style.display = 'none';
    showPicker(new Fleet(store), () => { preview.style.display = 'block'; });
}
preview.querySelector('button').onclick = openList;
openList();
</script></body></html>`;
writeFileSync(new URL('../Preview.html', import.meta.url), html);
