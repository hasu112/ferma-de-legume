'use strict';
/* Ferma de legume — tab Răsaduri: loturi semănate, jurnal, poze, microclimat (Arduino prin USB). */

const TIP_JURNAL = ['Udare', 'Tratament', 'Fertilizare', 'Repicat', 'Călire', 'Observație'];
const SUBSTRATURI = ['Turbă neutralizată', 'Turbă blondă', 'Turbă + perlit', 'Turbă + compost', 'Amestec propriu', 'Altul'];
const STARE_RASAD = ['în creștere', 'plantat', 'vândut', 'compromis'];
const R_UI = { arata: 'active', live: null, port: null, ultimaSalvare: 0, ore: 48 };

const rasad = id => S.rasaduri.find(r => r.id === id);
const germ = r => (nr(r.nrSemanate) && r.nrRasarite !== '' && r.nrRasarite != null ? nr(r.nrRasarite) / nr(r.nrSemanate) * 100 : null);
const ultimul = (r, tip) => (r.jurnal || []).filter(j => j.tip === tip).map(j => j.data).sort().pop();
const ora = ts => new Date(ts).toLocaleString('ro-RO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// ---------- Ecran ----------
ECRANE.rasaduri = function () {
  setTimeout(() => incarcaPoze($('#view')), 0);
  const list = S.rasaduri.filter(r => anVizibil(anAgr(r, 'rasaduri'))).filter(r => R_UI.arata === 'toate' || (R_UI.arata === 'active') === (r.stare === 'în creștere' || !r.stare))
    .sort((a, b) => (b.dataSemanat || '').localeCompare(a.dataSemanat || ''));
  return `<h2>Răsaduri</h2>
  ${cardMicroclimat()}
  <div class="actions"><button data-ra="nou">+ Lot semănat</button></div>
  <div class="seg">${[['active', 'În creștere'], ['gata', 'Plantate / încheiate'], ['toate', 'Toate']].map(([k, l]) => `<button data-ra-seg="${k}" class="${R_UI.arata === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="card">${list.length ? list.map(rowRasad).join('') : '<div class="empty">Niciun lot. Apasă „+ Lot semănat”.</div>'}</div>`;
};

function rowRasad(r) {
  const g = germ(r), zile = r.dataSemanat ? diffDays(azi(), r.dataSemanat) : null, ud = ultimul(r, 'Udare');
  const poza = (r.poze || []).slice(-1)[0];
  return `<div class="row click" data-ra-det="${r.id}">
    ${poza ? imgPoza(poza.id, 'width:52px;height:52px;object-fit:cover;border-radius:10px;flex:none') : '<div style="width:52px;height:52px;border-radius:10px;background:var(--verde-l);display:flex;align-items:center;justify-content:center;font-size:24px">🌱</div>'}
    <div class="main"><div class="t">${esc(r.produs)}${r.soi ? ' <span style="font-weight:400">' + esc(r.soi) + '</span>' : ''}</div>
      <div class="s">Semănat ${dataRo(r.dataSemanat)}${zile !== null ? ' (' + zile + ' zile)' : ''} · ${num(nr(r.nrSemanate), 0)} semințe${r.nrRasarite !== '' && r.nrRasarite != null ? ' · ' + num(nr(r.nrRasarite), 0) + ' răsărite' : ''}</div>
      <div class="s">${g !== null ? `<span class="chip ${g < 70 ? 'r' : g < 85 ? 'g' : ''}">germinație ${num(g, 0)}%</span>` : ''}${ud ? 'udat ' + (ud === azi() ? 'azi' : dataRo(ud)) : 'neudat'}${r.stare && r.stare !== 'în creștere' ? ' · ' + esc(r.stare) : ''}</div></div>
    <button class="mini sec" data-ra-uda="${r.id}" title="Notează udarea de azi">💧</button></div>`;
}

// ---------- Microclimat ----------
function citiriRecente(ore) { const lim = Date.now() - ore * 3600000; return S.senzori.filter(x => x.ts >= lim).sort((a, b) => a.ts - b.ts); }
function cardMicroclimat() {
  const ult = R_UI.live || [...S.senzori].sort((a, b) => b.ts - a.ts)[0];
  const rec = citiriRecente(R_UI.ore), z = azi(), deAzi = S.senzori.filter(x => isoDate(new Date(x.ts)) === z);
  const tmin = nr(cfg('tMin', 15)), tmax = nr(cfg('tMax', 30)), umin = nr(cfg('uMin', 50)), umax = nr(cfg('uMax', 85));
  const al = [];
  if (ult && ult.temp != null && ult.temp < tmin) al.push(['rosu', '🥶', `Temperatura e ${num(ult.temp)} °C, sub minimul de ${tmin} °C`]);
  if (ult && ult.temp != null && ult.temp > tmax) al.push(['rosu', '🔥', `Temperatura e ${num(ult.temp)} °C, peste maximul de ${tmax} °C. Aerisește.`]);
  if (ult && ult.umid != null && ult.umid < umin) al.push(['galben', '🏜️', `Umiditatea aerului e ${num(ult.umid, 0)}%, sub ${umin}%`]);
  if (ult && ult.umid != null && ult.umid > umax) al.push(['galben', '💦', `Umiditatea e ${num(ult.umid, 0)}%, peste ${umax}%. Risc de boli (căderea răsadurilor).`]);
  if (R_UI.port && ult && Date.now() - ult.ts > 15 * 60000) al.push(['galben', '📡', 'Arduino nu a mai trimis date de peste 15 minute.']);
  if (!R_UI.port && ult && ult.sursa === 'esp32' && Date.now() - ult.ts > 30 * 60000) al.push(['galben', '📡', 'Senzorul ESP32 nu a mai trimis date din ' + ora(ult.ts) + '. Verifică curentul și WiFi-ul.']);
  const mm = (arr, k) => { const v = arr.map(x => x[k]).filter(x => x != null); return v.length ? `${num(Math.min(...v))} / ${num(Math.max(...v))}` : '–'; };
  const serialOk = 'serial' in navigator;
  return `<div class="card"><h3 style="margin-top:0">Microclimat răsadniță</h3>
    <div class="grid">
      <div class="kpi" style="background:var(--fond)"><div class="l">Temperatură</div><div class="v">${ult && ult.temp != null ? num(ult.temp) + ' °C' : '–'}</div><div class="l">azi min/max: ${mm(deAzi, 'temp')}</div></div>
      <div class="kpi" style="background:var(--fond)"><div class="l">Umiditate aer</div><div class="v">${ult && ult.umid != null ? num(ult.umid, 0) + '%' : '–'}</div><div class="l">azi min/max: ${mm(deAzi, 'umid')}</div></div>
      ${ult && ult.sol != null ? `<div class="kpi" style="background:var(--fond)"><div class="l">Umiditate substrat</div><div class="v">${num(ult.sol, 0)}%</div></div>` : ''}
    </div>
    <div class="s" style="color:var(--gri);font-size:13px;margin-bottom:8px">${ult ? 'Ultima citire: ' + ora(ult.ts) + ({ arduino: ' · de la Arduino (USB)', esp32: ' · de la senzorul ESP32' }[ult.sursa] || ' · manuală') : 'Nicio citire încă.'}
      ${R_UI.port ? ' · <b style="color:var(--verde)">● Arduino conectat</b>' : ''}</div>
    ${al.map(([c, i, t]) => `<div class="alert ${c}"><span>${i}</span><div>${esc(t)}</div></div>`).join('')}
    ${rec.length > 1 ? graficSenzori(rec) : ''}
    <div class="actions" style="margin-top:8px">
      ${serialOk ? (R_UI.port ? '<button class="sec" data-ra="deconectare">Deconectează Arduino</button>' : '<button data-ra="conectare">🔌 Conectează Arduino (USB)</button>') : ''}
      <button class="sec" data-ra="manual">+ Citire manuală</button>
      <select id="raOre" style="width:auto">${opts([['24', 'Ultimele 24 h'], ['48', 'Ultimele 48 h'], ['168', 'Ultima săptămână'], ['720', 'Ultima lună']], String(R_UI.ore))}</select>
      <button class="sec" data-ra="praguri">Praguri alerte</button>
      <button class="sec" data-ra="import-senzori">Importă fișier de la Arduino</button>
    </div>
    ${serialOk ? '' : '<p style="color:var(--gri);font-size:13px">Conexiunea cu Arduino merge doar în Chrome sau Edge pe laptop.</p>'}
    <input type="file" id="fileSenzori" accept=".csv,.txt,text/plain" class="hidden"></div>`;
}

function graficSenzori(rec) {
  const W = 600, H = 170, pl = 30, pr = 30, pt = 10, pb = 22;
  const t0 = rec[0].ts, t1 = rec[rec.length - 1].ts || t0 + 1;
  const temps = rec.map(x => x.temp).filter(v => v != null), ums = rec.map(x => x.umid).filter(v => v != null);
  const tmn = Math.floor(Math.min(...temps, nr(cfg('tMin', 15))) - 1), tmx = Math.ceil(Math.max(...temps, nr(cfg('tMax', 30))) + 1);
  const X = ts => pl + (ts - t0) / Math.max(1, t1 - t0) * (W - pl - pr);
  const YT = v => pt + (1 - (v - tmn) / Math.max(1, tmx - tmn)) * (H - pt - pb);
  const YU = v => pt + (1 - v / 100) * (H - pt - pb);
  const linie = (k, Y) => rec.filter(x => x[k] != null).map(x => `${X(x.ts).toFixed(1)},${Y(x[k]).toFixed(1)}`).join(' ');
  const zona = (a, b) => `<rect x="${pl}" width="${W - pl - pr}" y="${YT(b)}" height="${Math.max(0, YT(a) - YT(b))}" fill="#e6f0e3" opacity=".6"/>`;
  return `<svg class="bar-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Temperatură și umiditate">
    ${zona(nr(cfg('tMin', 15)), nr(cfg('tMax', 30)))}
    ${ums.length ? `<polyline points="${linie('umid', YU)}" fill="none" stroke="#3b7dc4" stroke-width="1.5" opacity=".8"/>` : ''}
    ${temps.length ? `<polyline points="${linie('temp', YT)}" fill="none" stroke="#b3412e" stroke-width="2"/>` : ''}
    <text x="2" y="${pt + 8}" font-size="10" fill="#b3412e">${tmx}°</text><text x="2" y="${H - pb}" font-size="10" fill="#b3412e">${tmn}°</text>
    <text x="${W - 26}" y="${pt + 8}" font-size="10" fill="#3b7dc4">100%</text><text x="${W - 20}" y="${H - pb}" font-size="10" fill="#3b7dc4">0%</text>
    <text x="${pl}" y="${H - 5}" font-size="10" fill="#6b7368">${esc(ora(t0))}</text><text x="${W - pr}" y="${H - 5}" font-size="10" fill="#6b7368" text-anchor="end">${esc(ora(t1))}</text>
  </svg><div class="legend"><span><i style="background:#b3412e"></i>Temperatură</span><span><i style="background:#3b7dc4"></i>Umiditate</span><span><i style="background:#e6f0e3"></i>Interval bun</span></div>`;
}

/** Înțelege o linie trimisă de Arduino: JSON {"t":22.5,"h":60,"s":40} sau text „22.5,60” / „T:22.5 H:60”. */
function parseLinie(l) {
  l = l.trim(); if (!l) return null;
  if (l.startsWith('{')) {
    try {
      const o = JSON.parse(l), g = (...k) => { for (const x of k) if (o[x] != null && !isNaN(+o[x])) return +o[x]; return null; };
      const r = { temp: g('t', 'temp', 'temperatura'), umid: g('h', 'hum', 'umid', 'umiditate'), sol: g('s', 'sol', 'soil') };
      return r.temp != null || r.umid != null ? r : null;
    } catch { return null; }
  }
  // virgula e zecimală doar dacă valorile sunt separate cu ; sau tab
  const re = /[;\t]/.test(l) ? /-?\d+(?:[.,]\d+)?/g : /-?\d+(?:\.\d+)?/g;
  const n = (l.match(re) || []).map(x => +x.replace(',', '.'));
  return n.length ? { temp: n[0], umid: n[1] ?? null, sol: n[2] ?? null } : null;
}
async function adaugaCitire(c, sursa, ts = Date.now()) {
  await save('senzori', { ts, temp: c.temp, umid: c.umid, sol: c.sol, sursa });
}

async function conecteazaArduino(port) {
  try {
    if (!port) port = await navigator.serial.requestPort();
    await port.open({ baudRate: nr(cfg('baud', 9600)) || 9600 });
  } catch (e) { if (e.name !== 'NotFoundError') alert('Nu mă pot conecta la Arduino: ' + e.message); return; }
  R_UI.port = port; toast('Arduino conectat'); if (vedeRasaduri()) render();
  const dec = new TextDecoderStream(); port.readable.pipeTo(dec.writable).catch(() => {});
  const rd = dec.readable.getReader(); R_UI.reader = rd;
  let buf = '';
  try {
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      buf += value; const linii = buf.split(/\r?\n/); buf = linii.pop();
      for (const l of linii) {
        const c = parseLinie(l); if (!c) continue;
        R_UI.live = { ...c, ts: Date.now(), sursa: 'arduino' };
        // salvăm în baza de date cel mult o dată la N minute
        if (Date.now() - R_UI.ultimaSalvare >= nr(cfg('intervalMin', 10)) * 60000) { R_UI.ultimaSalvare = Date.now(); await adaugaCitire(c, 'arduino'); }
        if (vedeRasaduri() && !$('#dlg').open) render();
      }
    }
  } catch { /* cablul a fost scos */ }
  try { await port.close(); } catch { }
  R_UI.port = null; R_UI.live = null; toast('Arduino deconectat'); if (vedeRasaduri()) render();
}

async function importSenzori(file) {
  const linii = (await file.text()).split(/\r?\n/).filter(Boolean); let n = 0;
  for (const l of linii) {
    // format: data oră, temperatură, umiditate[, sol] — ex. „2026-03-01 08:00,21.5,62”
    const m = l.match(/^(\d{4}-\d{2}-\d{2}[ T]\d{1,2}:\d{2}(?::\d{2})?|\d{1,2}\.\d{1,2}\.\d{4} \d{1,2}:\d{2}(?::\d{2})?)[;,\t ]+(.*)$/);
    if (!m) continue;
    let d = m[1]; const ro = d.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4}) (.*)$/);
    if (ro) d = `${ro[3]}-${ro[2].padStart(2, '0')}-${ro[1].padStart(2, '0')}T${ro[4]}`;
    const ts = new Date(d.replace(' ', 'T')).getTime(), c = parseLinie(m[2]);
    if (!isNaN(ts) && c) { await adaugaCitire(c, 'arduino', ts); n++; }
  }
  toast(n ? `${n} citiri importate` : 'Nicio citire găsită. Format: 2026-03-01 08:00,21.5,62'); render();
}

// ---------- Loturi ----------
function seminteOpts(sel) {
  const l = S.seminte.filter(x => x.id === sel || !terminata(x)).sort((a, b) => numeSamanta(a).localeCompare(numeSamanta(b)))
    .map(x => [x.id, numeSamanta(x) + (ramase(x) !== null ? ` (${num(Math.max(ramase(x), 0), 0)} rămase)` : '')]);
  return opts(l, sel || '', S.seminte.length ? '— nu le-am trecut la Semințe —' : '— adaugă-le întâi în tab-ul Semințe —');
}
async function editRasad(r = {}) {
  const res = await formular(r.id ? 'Modifică lotul' : 'Lot nou semănat', [
    [{ k: 'produs', label: 'Legumă', req: true, ph: 'ex. Roșii', list: PRODUSE }, { k: 'soi', label: 'Soi', ph: 'ex. Inimă de bou' }],
    { k: 'seminteId', label: 'Din ce semințe (tab Semințe)', type: 'select', html: seminteOpts(r.seminteId) },
    [campAnAgricol(r.id ? anAgr(r, 'rasaduri') : ''), { k: 'culturaId', label: 'Pentru cultura', type: 'select', html: culturiOpts(r.culturaId, true) }],
    [{ k: 'dataSemanat', label: 'Data semănării', type: 'date', req: true }, { k: 'nrSemanate', label: 'Semințe semănate', type: 'number', req: true }],
    [{ k: 'dataRasarire', label: 'Data răsăririi', type: 'date' }, { k: 'nrRasarite', label: 'Semințe răsărite', type: 'number' }],
    [{ k: 'substrat', label: 'Substrat', type: 'select', options: SUBSTRATURI }, { k: 'tavi', label: 'Tăvi / alveole', ph: 'ex. 4 tăvi × 104' }],
    [{ k: 'locatie', label: 'Unde stau', ph: 'ex. Solar 1, răsadniță' }, { k: 'stare', label: 'Stare', type: 'select', options: STARE_RASAD }],
    { k: 'costSeminte', label: 'Alte costuri ale lotului: turbă, tăvi (lei, opțional)', type: 'number' },
    { k: 'note', label: 'Note', type: 'textarea' },
  ], { dataSemanat: azi(), substrat: SUBSTRATURI[0], stare: 'în creștere', ...r, anAgricol: r.id ? anAgr(r, 'rasaduri') : (r.anAgricol || anAgricolCurent()) }, {
    sterge: !!r.id,
    onChange: (form, v) => { // alegi semințele: completăm leguma și soiul
      const x = saminta(v.seminteId); if (!x) return;
      if (!form.elements.produs.value) form.elements.produs.value = x.produs || '';
      if (!form.elements.soi.value) form.elements.soi.value = x.soi || '';
    }
  });
  if (!res) return r.id && detaliuRasad(r.id);
  const legata = S.tranzactii.find(t => t.rasadId && t.rasadId === r.id);
  if (res._sterge) {
    await remove('rasaduri', r.id); if (legata) await remove('tranzactii', legata.id);
    await stergePozeCloud((r.poze || []).map(p => p.id));
    toast('Șters'); return render();
  }
  // produsul și soiul se iau din semințele alese, dacă nu sunt completate
  const sm = saminta(res.seminteId);
  if (sm && !res.soi) res.soi = sm.soi || '';
  if (nr(res.nrRasarite) > nr(res.nrSemanate)) { alert('Răsărite nu pot fi mai multe decât semănate.'); return editRasad({ ...r, ...res }); }
  const salvat = await save('rasaduri', { jurnal: [], poze: [], ...r, ...res });
  // Costul semințelor intră și la cheltuieli (categoria Semințe și răsaduri)
  if (nr(res.costSeminte) > 0) await save('tranzactii', { ...(legata || {}), tip: 'cheltuială', rasadId: salvat.id, data: res.dataSemanat, anAgricol: res.anAgricol, suma: nr(res.costSeminte), categorie: 'Semințe și răsaduri', produs: res.produs, parcelaId: legata?.parcelaId || '', descriere: 'Turbă, tăvi pentru răsaduri ' + res.produs + (res.soi ? ' ' + res.soi : '') });
  else if (legata) await remove('tranzactii', legata.id);
  toast('Salvat'); render(); detaliuRasad(salvat.id);
}

async function editJurnal(rid, j = {}) {
  const r = rasad(rid); if (!r) return;
  const res = await formular(j.id ? 'Modifică' : 'Adaugă în jurnal', [
    [{ k: 'data', label: 'Data', type: 'date', req: true }, { k: 'tip', label: 'Ce ai făcut', type: 'select', options: TIP_JURNAL }],
    [{ k: 'produs', label: 'Produs', ph: 'ex. Previcur, Proplant' }, { k: 'doza', label: 'Doză', ph: 'ex. 15 ml/10 l' }],
    { k: 'cantitate', label: 'Cantitate apă (litri)', type: 'number' },
    { k: 'note', label: 'Note', type: 'textarea' },
  ], { data: azi(), tip: 'Udare', ...j }, {
    sterge: !!j.id,
    onChange: (form, v) => {
      form.querySelector('.fld[data-k="produs"]').parentElement.classList.toggle('hidden', !['Tratament', 'Fertilizare'].includes(v.tip));
      arata(form, 'cantitate', v.tip === 'Udare');
    }
  });
  if (res) {
    let jur = (r.jurnal || []).filter(x => x.id !== j.id);
    if (!res._sterge) jur.push({ ...j, ...res, id: j.id || uid() });
    await save('rasaduri', { ...r, jurnal: jur }); toast(res._sterge ? 'Șters' : 'Salvat'); render();
  }
  detaliuRasad(rid);
}
async function udaAzi(rid) {
  const r = rasad(rid); if (!r) return;
  if ((r.jurnal || []).some(j => j.tip === 'Udare' && j.data === azi()) && !confirm('Ai notat deja o udare azi. Mai adaug una?')) return;
  await save('rasaduri', { ...r, jurnal: [...(r.jurnal || []), { id: uid(), data: azi(), tip: 'Udare' }] });
  toast('💧 Udare notată'); render();
}

// ---------- Poze pe etape (de la sămânță la fruct) ----------
// În lot se păstrează doar descrierea pozei (id, dată, etapă, notă). Imaginea stă în baza locală „poze”
// și se urcă în Supabase Storage (bucket „poze”, folderul utilizatorului), de unde o iau celelalte dispozitive.
const ETAPE = ['Sămânță', 'Răsărire', 'Răsad', 'Plantat', 'Înflorire', 'Fruct', 'Recoltă'];
const ETAPE_ICON = { 'Sămânță': '🫘', 'Răsărire': '🌱', 'Răsad': '🪴', 'Plantat': '🌿', 'Înflorire': '🌼', 'Fruct': '🍅', 'Recoltă': '🧺' };
const POZE = { cache: new Map(), eroare: '' };
const caleCloud = (id, u = SY.user.id) => `${u}/${id}.jpg`;
// cine a urcat poza (folderul ei în cloud); pozele vechi nu au autor, le căutăm la toți oamenii fermei
const autorPoza = id => { for (const r of S.rasaduri) { const p = (r.poze || []).find(x => x.id === id); if (p) return p.u; } };
const cloudPoze = () => typeof SY !== 'undefined' && SY.sb && SY.user && navigator.onLine;

/** Micșorează poza (max 1280 px, JPEG) ca să nu umple memoria și internetul. */
async function comprimaPoza(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}
const dataUrlInBlob = async u => (await fetch(u)).blob();
const blobInDataUrl = b => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(b); });

/** Imaginea unei poze: din memorie, din baza locală sau descărcată din cloud. */
async function srcPoza(id) {
  if (POZE.cache.has(id)) return POZE.cache.get(id);
  const loc = await DB.tx('poze', 'readonly', s => s.get(id));
  if (loc?.src) { POZE.cache.set(id, loc.src); return loc.src; }
  if (!cloudPoze()) return '';
  let data = null;
  for (const u of [...new Set([autorPoza(id), SY.user.id, ...(SY.colegi || [])].filter(Boolean))]) {
    const r = await SY.sb.storage.from('poze').download(caleCloud(id, u));
    if (!r.error && r.data) { data = r.data; break; }
  }
  if (!data) return '';
  const src = await blobInDataUrl(data);
  await DB.put('poze', { id, src, sus: true }); POZE.cache.set(id, src);
  return src;
}
/** Completează imaginile din pagină (elementele cu data-poza). */
function incarcaPoze(root) {
  root.querySelectorAll('img[data-poza]:not([src])').forEach(async img => {
    const src = await srcPoza(img.dataset.poza);
    if (src) img.src = src; else img.alt = '📷 nu e încă pe acest dispozitiv';
  });
}
const imgPoza = (id, stil, extra = '') => `<img data-poza="${id}" alt="" ${extra} style="${stil};background:var(--verde-l)">`;

/** Pozele vechi (păstrate în lot) se mută în baza locală, ca să nu încetinească sincronizarea. */
async function migreazaPoze() {
  faraBlocareAn = true; try { await migreazaPozeLot(); } finally { faraBlocareAn = false; }
}
async function migreazaPozeLot() {
  for (const r of S.rasaduri) {
    if (!(r.poze || []).some(p => p.src)) continue;
    for (const p of r.poze) if (p.src) { await DB.put('poze', { id: p.id, src: p.src, sus: false }); POZE.cache.set(p.id, p.src); }
    await save('rasaduri', { ...r, poze: r.poze.map(({ src, ...p }) => ({ etapa: 'Răsad', ...p })) });
  }
}
/** Urcă în cloud pozele noi. O apelează sincronizarea (sync.js). */
async function pozeSync() {
  await migreazaPoze();
  if (!cloudPoze()) return;
  const deUrcat = (await DB.all('poze')).filter(p => !p.sus);
  POZE.eroare = '';
  for (const p of deUrcat) {
    const { error } = await SY.sb.storage.from('poze').upload(caleCloud(p.id), await dataUrlInBlob(p.src), { upsert: true, contentType: 'image/jpeg' });
    if (error) { POZE.eroare = /bucket/i.test(error.message) ? 'Spațiul pentru poze nu e creat în Supabase (rulează SQL-ul pentru poze).' : error.message; return; }
    await DB.put('poze', { ...p, sus: true });
  }
}
async function stergePozeCloud(ids) {
  for (const id of ids) { await DB.del('poze', id); POZE.cache.delete(id); }
  if (cloudPoze() && ids.length) await SY.sb.storage.from('poze').remove(ids.map(caleCloud)).catch(() => {});
}
const etapaImplicita = r => (r.poze || []).slice(-1)[0]?.etapa || (r.stare === 'plantat' ? 'Plantat' : r.dataRasarire ? 'Răsad' : 'Sămânță');

/** Galeria pe etape. Poze = [{...poza, lot}] */
function galerieEtape(poze, cuLot) {
  if (!poze.length) return '<div class="empty">Nicio poză încă. Alege etapa și apasă „Adaugă poze”.</div>';
  return ETAPE.concat(['Altele']).map(et => {
    const l = poze.filter(p => (ETAPE.includes(p.etapa) ? p.etapa : 'Altele') === et).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
    if (!l.length) return '';
    return `<div style="margin:10px 0 4px;font-weight:600">${ETAPE_ICON[et] || '📷'} ${et} <span style="color:var(--gri);font-weight:400">(${l.length})</span></div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(90px,1fr));gap:6px">
      ${l.map(p => `<figure style="margin:0">${imgPoza(p.id, 'width:100%;aspect-ratio:1;object-fit:cover;border-radius:8px;cursor:pointer;display:block', `data-ra-zoom="${p.id}" data-lot="${p.lot.id}"`)}
        <figcaption style="font-size:11px;color:var(--gri)">${dataRo(p.data)}${p.lot.dataSemanat && p.data ? ' · ziua ' + diffDays(p.data, p.lot.dataSemanat) : ''}${cuLot ? '<br>lot ' + dataRo(p.lot.dataSemanat) : ''}${p.nota ? '<br>' + esc(p.nota) : ''}</figcaption></figure>`).join('')}
    </div>`;
  }).join('');
}
const loturiSoi = r => S.rasaduri.filter(x => fara(x.produs || '') === fara(r.produs || '') && fara(x.soi || '') === fara(r.soi || ''));

/** Toate pozele unui soi, din toate loturile, pe etape. */
function evolutieSoi(id) {
  const r = rasad(id); if (!r) return;
  const loturi = loturiSoi(r), poze = loturi.flatMap(l => (l.poze || []).map(p => ({ ...p, lot: l })));
  const form = $('#dlgForm');
  form.innerHTML = `<h2>${esc(r.produs)} ${esc(r.soi || '')}: evoluția soiului</h2>
    <div class="s" style="color:var(--gri)">${loturi.length} loturi · ${poze.length} poze, de la sămânță la fruct</div>
    ${galerieEtape(poze, true)}
    <div class="dlg-actions"><button type="button" data-a="inapoi">Înapoi la lot</button></div>`;
  form.onchange = null;
  form.onclick = e => {
    const t = e.target;
    if (t.dataset.a === 'inapoi') detaliuRasad(id);
    else if (t.dataset.raZoom) arataPoza(t.dataset.lot, t.dataset.raZoom, () => evolutieSoi(id));
  };
  incarcaPoze(form);
}

function detaliuRasad(id) {
  const r = rasad(id); if (!r) return;
  const g = germ(r), zileRas = r.dataRasarire && r.dataSemanat ? diffDays(r.dataRasarire, r.dataSemanat) : null;
  const jur = [...(r.jurnal || [])].sort(byDateDesc);
  const dlg = $('#dlg'), form = $('#dlgForm');
  form.innerHTML = `<h2>${esc(r.produs)} ${esc(r.soi || '')}</h2>
    <div class="s" style="color:var(--gri)">${[saminta(r.seminteId) ? '🫘 ' + numeSamanta(saminta(r.seminteId)) : [r.producator, r.lotSeminte && 'lot ' + r.lotSeminte].filter(Boolean).join(' · '), r.substrat, r.tavi, r.locatie].filter(Boolean).map(esc).join(' · ')}</div>
    <div class="grid" style="margin-top:12px">
      <div class="kpi" style="background:var(--fond)"><div class="l">Semănat</div><div class="v" style="font-size:18px">${dataRo(r.dataSemanat)}</div><div class="l">acum ${diffDays(azi(), r.dataSemanat)} zile</div></div>
      <div class="kpi" style="background:var(--fond)"><div class="l">Răsărite</div><div class="v" style="font-size:18px">${r.nrRasarite !== '' && r.nrRasarite != null ? num(nr(r.nrRasarite), 0) : '–'} / ${num(nr(r.nrSemanate), 0)}</div><div class="l">${g !== null ? 'germinație ' + num(g, 0) + '%' : 'necompletat'}${zileRas !== null ? ' · în ' + zileRas + ' zile' : ''}</div></div>
    </div>
    ${r.note ? `<p>${esc(r.note)}</p>` : ''}
    <h3>Poze pe etape (${(r.poze || []).length})</h3>
    <div class="actions" style="align-items:center">
      <select id="raEtapa" style="width:auto">${ETAPE.map(e => `<option ${e === etapaImplicita(r) ? 'selected' : ''}>${e}</option>`).join('')}</select>
      <label class="btn-like" style="margin:0;display:inline-flex;align-items:center;gap:4px;padding:8px 12px;border:2px dashed var(--linie);border-radius:8px;cursor:pointer;font-size:14px">📷 Adaugă poze<input type="file" accept="image/*" multiple data-ra-poza="${r.id}" class="hidden"></label>
      ${loturiSoi(r).length > 1 ? `<button type="button" class="mini sec" data-a="soi">Evoluția soiului (${loturiSoi(r).length} loturi)</button>` : ''}
    </div>
    ${POZE.eroare ? `<div class="s" style="color:#b33">⚠️ ${esc(POZE.eroare)}</div>` : ''}
    ${galerieEtape((r.poze || []).map(p => ({ ...p, lot: r })), false)}
    <h3>Jurnal: udări, tratamente, observații</h3>
    <div class="actions"><button type="button" class="mini sec" data-ra-jur="Udare">💧 Udare</button><button type="button" class="mini sec" data-ra-jur="Tratament">🧪 Tratament</button>
      <button type="button" class="mini sec" data-ra-jur="Fertilizare">Fertilizare</button><button type="button" class="mini sec" data-ra-jur="Observație">📝 Observație</button></div>
    ${jur.length ? jur.map(j => `<div class="row click" data-ra-jedit="${j.id}"><div class="main"><div class="t">${esc(j.tip)}</div>
      <div class="s">${dataRo(j.data)}${j.produs ? ' · ' + esc(j.produs) : ''}${j.doza ? ' (' + esc(j.doza) + ')' : ''}${j.cantitate ? ' · ' + num(j.cantitate) + ' l' : ''}${j.note ? ' · ' + esc(j.note) : ''}</div></div></div>`).join('') : '<div class="empty">Nimic notat încă.</div>'}
    <div class="dlg-actions"><button type="button" class="sec left" data-a="edit">Modifică lotul</button><button type="button" data-a="close">Închide</button></div>`;
  form.onsubmit = e => e.preventDefault(); form.oninput = null; dlg.onclose = null;
  form.onclick = e => {
    const t = e.target, a = t.closest('[data-a]')?.dataset.a;
    if (a === 'close') dlg.close();
    else if (a === 'edit') { dlg.close(); editRasad(r); }
    else if (t.dataset.raJur) { dlg.close(); editJurnal(id, { tip: t.dataset.raJur }); }
    else if (t.closest('[data-ra-jedit]')) { dlg.close(); editJurnal(id, r.jurnal.find(j => j.id === t.closest('[data-ra-jedit]').dataset.raJedit)); }
    else if (a === 'soi') evolutieSoi(id);
    else if (t.dataset.raZoom) arataPoza(id, t.dataset.raZoom);
  };
  form.onchange = async e => {
    if (!e.target.dataset.raPoza) return;
    const noi = [];
    const etapa = $('#raEtapa').value;
    for (const f of e.target.files) {
      try {
        const src = await comprimaPoza(f), pid = uid();
        await DB.put('poze', { id: pid, src, sus: false }); POZE.cache.set(pid, src);
        // data pozei = ziua în care a fost făcută (dacă telefonul o știe), altfel azi
        const zi = f.lastModified ? isoDate(new Date(f.lastModified)) : azi();
        noi.push({ id: pid, data: zi > azi() ? azi() : zi, etapa, ...(typeof SY !== 'undefined' && SY.user ? { u: SY.user.id } : {}) });
      } catch { alert('Nu pot citi poza ' + f.name); }
    }
    if (noi.length) { await save('rasaduri', { ...rasad(id), poze: [...(rasad(id).poze || []), ...noi] }); toast('Poză adăugată'); render(); detaliuRasad(id); }
  };
  if (!dlg.open) dlg.showModal();
  incarcaPoze(form);
}
function arataPoza(rid, pid, inapoi = () => detaliuRasad(rid)) {
  const r = rasad(rid), p = (r?.poze || []).find(x => x.id === pid); if (!p) return;
  const form = $('#dlgForm');
  form.innerHTML = `${imgPoza(p.id, 'width:100%;border-radius:10px;min-height:120px')}
    <div class="s" style="color:var(--gri)">${esc(r.produs)} ${esc(r.soi || '')} · ${dataRo(p.data)}${r.dataSemanat ? ' · ziua ' + diffDays(p.data, r.dataSemanat) + ' de la semănat' : ''}</div>
    <div class="two"><div class="fld"><label for="pzEtapa">Etapa</label><select id="pzEtapa">${ETAPE.map(e => `<option ${e === p.etapa ? 'selected' : ''}>${e}</option>`).join('')}</select></div>
      <div class="fld"><label for="pzData">Data</label><input type="date" id="pzData" value="${p.data || ''}"></div></div>
    <div class="fld"><label for="pzNota">Notă</label><input id="pzNota" value="${esc(p.nota || '')}" placeholder="ex. primele flori, fruct de 300 g"></div>
    <div class="dlg-actions"><button type="button" class="danger left" data-a="delpoza">Șterge poza</button><button type="button" class="sec" data-a="inapoi">Înapoi</button><button type="button" data-a="salv">Salvează</button></div>`;
  form.onchange = null;
  form.onclick = async e => {
    const a = e.target.dataset.a, rr = rasad(rid);
    if (a === 'inapoi') inapoi();
    if (a === 'salv') {
      await save('rasaduri', { ...rr, poze: rr.poze.map(x => x.id === pid ? { ...x, etapa: $('#pzEtapa').value, data: $('#pzData').value || x.data, nota: $('#pzNota').value.trim() } : x) });
      toast('Salvat'); render(); inapoi();
    }
    if (a === 'delpoza' && confirm('Ștergi poza?')) { await save('rasaduri', { ...rr, poze: rr.poze.filter(x => x.id !== pid) }); await stergePozeCloud([pid]); render(); inapoi(); }
  };
  incarcaPoze(form);
}

async function citireManuala() {
  const res = await formular('Citire manuală', [
    [{ k: 'data', label: 'Data', type: 'date', req: true }, { k: 'ora', label: 'Ora', type: 'time', req: true }],
    [{ k: 'temp', label: 'Temperatură (°C)', type: 'number' }, { k: 'umid', label: 'Umiditate aer (%)', type: 'number' }],
  ], { data: azi(), ora: new Date().toTimeString().slice(0, 5) });
  if (!res) return;
  if (res.temp === '' && res.umid === '') return toast('Nimic de salvat');
  await adaugaCitire({ temp: res.temp === '' ? null : res.temp, umid: res.umid === '' ? null : res.umid, sol: null }, 'manual', new Date(res.data + 'T' + res.ora).getTime());
  toast('Salvat'); render();
}
async function praguri() {
  const res = await formular('Praguri pentru alerte', [
    [{ k: 'tMin', label: 'Temperatură minimă (°C)', type: 'number' }, { k: 'tMax', label: 'Temperatură maximă (°C)', type: 'number' }],
    [{ k: 'uMin', label: 'Umiditate minimă (%)', type: 'number' }, { k: 'uMax', label: 'Umiditate maximă (%)', type: 'number' }],
    [{ k: 'intervalMin', label: 'Salvează o citire la fiecare (minute)', type: 'number' }, { k: 'baud', label: 'Viteză port serial (baud)', type: 'number' }],
  ], { tMin: cfg('tMin', 15), tMax: cfg('tMax', 30), uMin: cfg('uMin', 50), uMax: cfg('uMax', 85), intervalMin: cfg('intervalMin', 10), baud: cfg('baud', 9600) });
  if (!res) return;
  for (const [k, v] of Object.entries(res)) if (v !== '') await setare(k, v);
  toast('Salvat'); render();
}

// ---------- Evenimente ----------
$('#view').addEventListener('click', async e => {
  const el = e.target.closest('[data-ra],[data-ra-seg],[data-ra-det],[data-ra-uda]'); if (!el) return;
  const d = el.dataset;
  if (d.raUda) { e.stopPropagation(); return udaAzi(d.raUda); }
  if (d.raSeg) { R_UI.arata = d.raSeg; return render(); }
  if (d.raDet) return detaliuRasad(d.raDet);
  switch (d.ra) {
    case 'nou': return editRasad();
    case 'conectare': return conecteazaArduino();
    case 'deconectare': try { await R_UI.reader?.cancel(); } catch { } return;
    case 'manual': return citireManuala();
    case 'praguri': return praguri();
    case 'import-senzori': return $('#fileSenzori').click();
  }
});
$('#view').addEventListener('change', e => {
  if (e.target.id === 'raOre') { R_UI.ore = +e.target.value; render(); }
  if (e.target.id === 'fileSenzori' && e.target.files[0]) { importSenzori(e.target.files[0]); e.target.value = ''; }
});
// Reconectare automată la Arduino deja aprobat (fără să mai alegi portul)
if ('serial' in navigator) {
  navigator.serial.getPorts().then(p => { if (p[0]) setTimeout(() => conecteazaArduino(p[0]), 800); }).catch(() => {});
  navigator.serial.addEventListener('connect', e => { if (!R_UI.port) conecteazaArduino(e.target); });
}
// Pozele vechi se mută din lot în baza locală de poze
document.addEventListener('ferma-gata', () => migreazaPoze().catch(e => console.warn(e)));
// Reîmprospătează ecranul la fiecare minut (alerta „nu a mai trimis date”)
setInterval(() => { if (vedeRasaduri() && !$('#dlg').open) render(); }, 60000);
