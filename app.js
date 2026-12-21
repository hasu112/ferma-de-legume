'use strict';
/* Ferma de legume — aplicație PWA, datele stau în IndexedDB pe dispozitiv. */

// ---------- Constante ----------
const CAT_CHELT = ['Semințe și răsaduri', 'Alveole, ghivece, pahare', 'Substrat, turbă, perlit', 'Îngrășăminte', 'Pesticide (tratamente fitosanitare)', 'Insecticide', 'Fungicide', 'Material săditor (pomi, stoloni)',
  'Irigații și apă', 'Folie și structură solar', 'Încălzire', 'Combustibil', 'Manoperă', 'Utilaje și reparații', 'Ambalaje',
  'Transport', 'Chirie teren', 'Energie electrică', 'Taxe și impozite', 'Altele'];
const CAT_VENIT = ['Vânzare piață', 'Vânzare angro', 'Vânzare la poartă', 'Vânzare magazine', 'Subvenții (APIA)', 'Altele'];
const PRODUSE = ['Roșii', 'Castraveți', 'Ardei', 'Vinete', 'Varză', 'Salată', 'Ceapă', 'Cartofi', 'Căpșuni', 'Mere', 'Pere',
  'Prune', 'Cireșe', 'Caise', 'Piersici', 'Dovlecei', 'Fasole', 'Morcovi', 'Ridichi', 'Verdețuri'];
// Parcelele fermei, create la prima pornire (se pot redenumi în „Parcele și date”)
const PARCELE_IMPLICITE = [['Solar 1', 'Solar'], ['Solar 2', 'Solar'], ['Solar 3', 'Solar'], ['Căpșuni', 'Câmp'], ['Pomi', 'Livadă'], ['Parcela mare', 'Câmp']];
const TIP_LUCR = ['Arat / discuit', 'Semănat', 'Plantat răsaduri', 'Irigat', 'Fertilizat', 'Tratament fitosanitar',
  'Prășit / erbicidat', 'Palisat / copilit', 'Recoltat', 'Altele'];
const LUNI = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'noi', 'dec'];
const STORES = ['parcele', 'culturi', 'tranzactii', 'lucrari', 'remindere', 'setari', 'rasaduri', 'senzori', 'seminte', 'ani'];

// ---------- Baza de date (IndexedDB) ----------
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('ferma-de-legume', 6);
      r.onupgradeneeded = () => {
        const d = r.result;
        for (const s of [...STORES, 'coada', 'poze']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
      };
      r.onsuccess = () => { DB.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = DB.db.transaction(store, mode);
      const out = fn(t.objectStore(store));
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  },
  all(store) { return DB.tx(store, 'readonly', s => s.getAll()); },
  put(store, obj) { return DB.tx(store, 'readwrite', s => s.put(obj)); },
  del(store, id) { return DB.tx(store, 'readwrite', s => s.delete(id)); },
  clear(store) { return DB.tx(store, 'readwrite', s => s.clear()); },
};

// Starea în memorie (copie a bazei de date)
const S = { parcele: [], culturi: [], tranzactii: [], lucrari: [], remindere: [], setari: {}, rasaduri: [], senzori: [], seminte: [], ani: [] };
let tab = 'bani';
// Apelată la fiecare salvare/ștergere; sync.js o înlocuiește ca să trimită schimbările în Supabase.
let laSchimbare = () => {};
const UI = { baniTip: 'toate', baniAn: '', baniLuna: '', baniParcela: '', lucrCult: '', statAn: '', culturiArata: 'active', ultimaData: '' };

async function loadAll() {
  for (const s of STORES) {
    const rows = await DB.all(s);
    if (s === 'setari') { S.setari = {}; rows.forEach(r => S.setari[r.id] = r.v); }
    else S[s] = rows;
  }
}
// ---------- Ani închiși: nu se mai adaugă, modifică sau șterge nimic în ei până la redeschidere ----------
let faraBlocareAn = false;
// Anul agricol: o cumpărare din dec 2025 pentru sezonul 2026 are data 2025, dar anAgricol 2026.
const DATA_CAMP = { tranzactii: 'data', lucrari: 'data', seminte: 'dataCumparare', rasaduri: 'dataSemanat' };
function anAgr(o, store = 'tranzactii') {
  if (!o) return '';
  if (store === 'culturi') return String(o.an || (o.dataPlantare || '').slice(0, 4));
  return String(o.anAgricol || (o[DATA_CAMP[store]] || '').slice(0, 4));
}
const anAgricolCurent = () => { const a = cfg('culturiAn', ''); return a && anVizibil(a) ? a : anCurentDeLucru() || azi().slice(0, 4); };
// Anii vizibili în Bani, Semințe, Răsaduri și formulare: anul agricol curent (ultimul deschis) și anii redeschiși.
// Anii anteriori se văd doar în Statistici și în Culturi → Pe an.
function anCurentDeLucru() {
  const deschise = S.ani.filter(a => a.deschisLa).map(a => a.id).sort();
  return deschise.pop() || ''; // până deschizi primul an nou, se văd toți anii
}
const anVizibil = an => !!an && !anInchis(an) && (String(an) >= anCurentDeLucru() || S.ani.some(a => a.id === String(an) && a.redeschis));
const campAnAgricol = (v = '') => ({ k: 'anAgricol', label: 'An agricol', type: 'select', options: aniCulturi().filter(a => anVizibil(a) || a === v) });
const anInchis = an => !!an && S.ani.some(a => a.id === String(an) && a.inchis);
function anulInregistrarii(store, o) { return DATA_CAMP[store] || store === 'culturi' ? anAgr(o, store) : ''; }
function verificaAn(store, nou, vechi) {
  if (faraBlocareAn) return;
  const an = [anulInregistrarii(store, vechi), anulInregistrarii(store, nou)].find(anInchis);
  if (an) { alert(`Anul ${an} este închis, nu se mai pot adăuga sau modifica date în el.\n\nAlege altă dată, sau redeschide anul din Culturi → Pe an.`); throw new Error('an închis'); }
}
async function save(store, obj) {
  verificaAn(store, obj, obj.id && S[store]?.find(x => x.id === obj.id));
  if (!obj.id) obj.id = uid();
  obj.modificat = new Date().toISOString();
  await DB.put(store, obj);
  laSchimbare(store, obj.id, false);
  const i = S[store].findIndex(x => x.id === obj.id);
  if (i >= 0) S[store][i] = obj; else S[store].push(obj);
  return obj;
}
async function remove(store, id) {
  verificaAn(store, null, S[store]?.find(x => x.id === id));
  await DB.del(store, id);
  laSchimbare(store, id, true);
  S[store] = S[store].filter(x => x.id !== id);
}
async function setare(k, v) { S.setari[k] = v; await DB.put('setari', { id: k, v }); }
const cfg = (k, def) => (S.setari[k] !== undefined ? S.setari[k] : def);

// ---------- Utilitare ----------
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const $ = (q, el = document) => el.querySelector(q);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nr = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isNaN(n) ? 0 : n; };
const lei = v => new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 2, minimumFractionDigits: Math.round(v * 100) % 100 ? 2 : 0 }).format(v) + ' lei';
const num = (v, d = 1) => new Intl.NumberFormat('ro-RO', { maximumFractionDigits: d }).format(v);
const azi = () => isoDate(new Date());
function isoDate(d) { const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; }
function addDays(iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoDate(d); }
function diffDays(a, b) { return Math.round((new Date(a + 'T12:00:00') - new Date(b + 'T12:00:00')) / 86400000); }
function dataRo(iso) { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${+d} ${LUNI[+m - 1]} ${y}`; }
const byDateDesc = (a, b) => (b.data || '').localeCompare(a.data || '');
const cultura = id => S.culturi.find(c => c.id === id);
const parcela = id => S.parcele.find(p => p.id === id);
function numeCultura(id) {
  const c = cultura(id); if (!c) return '';
  const p = parcela(c.parcelaId);
  return c.nume + (c.soi ? ' ' + c.soi : '') + (p ? ' · ' + p.nume : '') + ' · ' + anCultura(c);
}
function suprafataCultura(c) { return nr(c.suprafata) || nr(parcela(c.parcelaId)?.suprafata); }
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2200); }

// ---------- Formulare (dialog generic) ----------
function opts(list, sel, gol) {
  return (gol !== undefined ? `<option value="">${esc(gol)}</option>` : '') +
    list.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(l)}</option>`; }).join('');
}
function culturiOpts(sel, doarActive) {
  const list = S.culturi.filter(c => c.id === sel || (anVizibil(anCultura(c)) && (!doarActive || c.status !== 'încheiată')))
    .sort((a, b) => a.nume.localeCompare(b.nume)).map(c => [c.id, numeCultura(c.id)]);
  return opts(list, sel, '— fără cultură (general) —');
}
function field(f, v) {
  const id = 'f_' + f.k;
  const req = f.req ? ' required' : '';
  let inp;
  if (f.type === 'select') inp = `<select id="${id}" name="${f.k}"${req}>${f.html || opts(f.options, v ?? '', f.gol)}</select>`;
  else if (f.type === 'textarea') inp = `<textarea id="${id}" name="${f.k}">${esc(v)}</textarea>`;
  else inp = `<input id="${id}" name="${f.k}" type="${f.type || 'text'}"${f.type === 'number' ? ' step="any" inputmode="decimal" min="0"' : ''} value="${esc(v)}"${req}${f.ph ? ` placeholder="${esc(f.ph)}"` : ''}${f.list ? ` list="dl_${f.k}" autocomplete="off"` : ''}>` +
    (f.list ? `<datalist id="dl_${f.k}">${f.list.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : '');
  return `<div class="fld" data-k="${f.k}"><label for="${id}">${esc(f.label)}</label>${inp}</div>`;
}
/** Deschide un formular; returnează obiectul completat sau null (anulat) sau {_sterge:true}. */
function formular(titlu, campuri, obj = {}, { sterge = false, onChange, inca = false } = {}) {
  return new Promise(res => {
    const dlg = $('#dlg'), form = $('#dlgForm');
    const rows = campuri.map(f => Array.isArray(f) ? `<div class="two">${f.map(x => field(x, obj[x.k])).join('')}</div>` : field(f, obj[f.k])).join('');
    form.innerHTML = `<h2>${esc(titlu)}</h2>${rows}
      <div class="dlg-actions">${sterge ? '<button type="button" class="danger left" data-a="del">Șterge</button>' : ''}
      <button type="button" class="sec" data-a="cancel">Renunță</button>${inca ? '<button type="button" class="sec" data-a="inca">Salvează și încă una</button>' : ''}<button type="submit" value="ok">Salvează</button></div>`;
    const flat = campuri.flat();
    const read = () => { const o = {}; flat.forEach(f => { const el = form.elements[f.k]; o[f.k] = f.type === 'number' ? (el.value === '' ? '' : nr(el.value)) : el.value.trim(); }); return o; };
    const upd = () => onChange && onChange(form, read());
    form.oninput = upd; upd();
    let done = false;
    const fin = v => { if (done) return; done = true; dlg.close(); res(v); };
    form.onclick = e => {
      const a = e.target.dataset.a;
      if (a === 'cancel') fin(null);
      if (a === 'del' && confirm('Sigur ștergi această înregistrare?')) fin({ _sterge: true });
      if (a === 'inca' && form.reportValidity()) fin({ ...read(), _inca: true });
    };
    form.onsubmit = e => { e.preventDefault(); fin(read()); };
    dlg.onclose = () => { if (!dlg.open) fin(null); };
    dlg.showModal();
  });
}
const arata = (form, k, on) => { const el = form.querySelector(`.fld[data-k="${k}"]`); if (el) el.classList.toggle('hidden', !on); };

// ---------- Editoare ----------
function parceleOpts(sel) { return opts(S.parcele.map(p => [p.id, p.nume]), sel, '— general (toată ferma) —'); }
function produseCunoscute() { return [...new Set([...S.tranzactii.map(t => t.produs).filter(Boolean), ...PRODUSE])]; }
const numeParcela = id => parcela(id)?.nume || '';

async function editTranzactie(t = {}, tipImplicit = 'cheltuială') {
  const tip = t.tip || tipImplicit;
  const e = tip === 'cheltuială';
  const campuri = [
    [{ k: 'data', label: 'Data', type: 'date', req: true }, { k: 'suma', label: 'Suma (lei)', type: 'number', req: true }],
    campAnAgricol(t.id ? anAgr(t) : ''),
    { k: 'categorie', label: 'Categorie', type: 'select', options: e ? CAT_CHELT : CAT_VENIT },
    [{ k: 'parcelaId', label: 'Parcela', type: 'select', html: parceleOpts(t.parcelaId) }, { k: 'produs', label: 'Produs', ph: 'ex. Roșii', list: produseCunoscute() }],    { k: 'culturaId', label: 'Cultura (pentru statistici pe cultură)', type: 'select', html: culturiOpts(t.culturaId, true) },
  ];
  if (!e) campuri.push([{ k: 'cantitateKg', label: 'Cantitate vândută (kg)', type: 'number' }, { k: 'pretKg', label: 'Preț / kg (lei)', type: 'number' }]);
  campuri.push({ k: 'descriere', label: 'Descriere', ph: e ? 'ex. 2 saci NPK 16-16-16' : 'ex. la piața Obor' });
  const r = await formular((t.id ? 'Modifică ' : 'Adaugă ') + (e ? 'cheltuială' : 'venit'), campuri,
    { data: UI.ultimaData || azi(), categorie: e ? CAT_CHELT[0] : CAT_VENIT[0], ...t, anAgricol: t.id ? anAgr(t) : (t.anAgricol || anAgricolCurent()) }, {
      sterge: !!t.id, inca: !t.id,
      onChange: (form, v) => { // alegi cultura: completăm parcela și produsul
        const c = cultura(v.culturaId);
        if (c && !form.elements.parcelaId.value) form.elements.parcelaId.value = c.parcelaId || '';
        if (c && !form.elements.produs.value) form.elements.produs.value = c.nume || '';
        // calcul automat sumă = kg × preț
        if (!e && v.cantitateKg && v.pretKg && document.activeElement !== form.elements.suma) form.elements.suma.value = +(v.cantitateKg * v.pretKg).toFixed(2);
      }
    });
  if (!r) return;
  if (r._sterge) { await remove('tranzactii', t.id); toast('Șters'); return render(); }
  const inca = r._inca; delete r._inca;
  await save('tranzactii', { ...t, ...r, tip });
  UI.ultimaData = r.data;
  toast('Salvat'); render();
  // „Salvează și încă una”: păstrează data, categoria și parcela
  if (inca) editTranzactie({ tip, data: r.data, anAgricol: r.anAgricol, categorie: r.categorie, parcelaId: r.parcelaId, produs: r.produs, culturaId: r.culturaId });
}

async function editLucrare(l = {}) {
  const campuri = [
    [{ k: 'data', label: 'Data', type: 'date', req: true }, { k: 'tip', label: 'Lucrare', type: 'select', options: TIP_LUCR }],
    [campAnAgricol(l.id ? anAgr(l, 'lucrari') : ''), { k: 'culturaId', label: 'Cultura', type: 'select', html: culturiOpts(l.culturaId, true) }],
    [{ k: 'ore', label: 'Ore lucrate', type: 'number' }, { k: 'cost', label: 'Cost (lei)', type: 'number' }],
    [{ k: 'produs', label: 'Produs folosit', ph: 'ex. Topaz, azotat' }, { k: 'doza', label: 'Doză', ph: 'ex. 0,5 l/ha' }],
    { k: 'pauzaZile', label: 'Pauză până la recoltare (zile)', type: 'number' },
    { k: 'cantitateKg', label: 'Cantitate recoltată (kg)', type: 'number' },
    { k: 'note', label: 'Note', type: 'textarea' },
  ];
  const r = await formular(l.id ? 'Modifică lucrarea' : 'Adaugă lucrare', campuri, { data: azi(), tip: TIP_LUCR[0], ...l, anAgricol: l.id ? anAgr(l, 'lucrari') : (l.anAgricol || anAgricolCurent()) }, {
    sterge: !!l.id,
    onChange: (form, v) => {
      arata(form, 'pauzaZile', v.tip === 'Tratament fitosanitar');
      arata(form, 'cantitateKg', v.tip === 'Recoltat');
      const p = ['Fertilizat', 'Tratament fitosanitar', 'Prășit / erbicidat', 'Semănat', 'Plantat răsaduri'].includes(v.tip);
      form.querySelector('.fld[data-k="produs"]').parentElement.classList.toggle('hidden', !p);
    }
  });
  if (!r) return;
  const legata = S.tranzactii.find(t => t.lucrareId && t.lucrareId === l.id);
  if (r._sterge) {
    await remove('lucrari', l.id);
    if (legata) await remove('tranzactii', legata.id);
    toast('Șters'); return render();
  }
  const salvata = await save('lucrari', { ...l, ...r });
  // Presupunere: costul unei lucrări intră automat și la cheltuieli
  if (nr(r.cost) > 0) {
    await save('tranzactii', {
      ...(legata || {}), tip: 'cheltuială', lucrareId: salvata.id, data: r.data, anAgricol: r.anAgricol, suma: nr(r.cost),
      categorie: categoriePentru(r.tip), culturaId: r.culturaId, descriere: r.tip + (r.produs ? ' – ' + r.produs : ''),
    });
  } else if (legata) await remove('tranzactii', legata.id);
  toast('Salvat'); render();
}
function categoriePentru(tip) {
  return ({ 'Fertilizat': 'Îngrășăminte', 'Tratament fitosanitar': 'Pesticide (tratamente fitosanitare)', 'Irigat': 'Irigații și apă',
    'Semănat': 'Semințe și răsaduri', 'Plantat răsaduri': 'Semințe și răsaduri', 'Arat / discuit': 'Combustibil' })[tip] || 'Manoperă';
}

async function editParcela(p = {}) {
  const r = await formular(p.id ? 'Modifică parcela' : 'Adaugă parcelă', [
    { k: 'nume', label: 'Nume parcelă', req: true, ph: 'ex. Solar 1, Grădina de jos' },
    [{ k: 'suprafata', label: 'Suprafață (m²)', type: 'number' }, { k: 'tip', label: 'Tip', type: 'select', options: ['Câmp', 'Solar', 'Seră', 'Livadă'] }],
    { k: 'note', label: 'Note', type: 'textarea' },
  ], { tip: 'Câmp', ...p }, { sterge: !!p.id });
  if (!r) return;
  if (r._sterge) {
    if (S.culturi.some(c => c.parcelaId === p.id)) return alert('Parcela are culturi. Mută sau șterge întâi culturile.');
    const n = S.tranzactii.filter(t => t.parcelaId === p.id).length;
    if (n && !confirm(`Parcela are ${n} înregistrări. Ele rămân, dar trec la „general”. Continui?`)) return;
    for (const t of S.tranzactii.filter(t => t.parcelaId === p.id)) await save('tranzactii', { ...t, parcelaId: '' });
    await remove('parcele', p.id); return render();
  }
  await save('parcele', { ...p, ...r }); toast('Salvat'); render();
}

async function editCultura(c = {}) {
  if (!S.parcele.length) { toast('Adaugă întâi o parcelă'); return editParcela(); }
  const r = await formular(c.id ? 'Modifică cultura' : 'Înființează cultura', [
    { k: 'an', label: 'Anul', type: 'select', options: aniCulturi() },
    [{ k: 'nume', label: 'Legumă', req: true, ph: 'ex. Roșii', list: PRODUSE }, { k: 'soi', label: 'Soi', ph: 'ex. Inimă de bou' }],
    { k: 'parcelaId', label: 'Parcela', type: 'select', html: opts(S.parcele.map(p => [p.id, p.nume]), c.parcelaId) },
    [{ k: 'suprafata', label: 'Suprafață (m²)', type: 'number', ph: 'gol = toată parcela' }, { k: 'nrPlante', label: 'Nr. plante', type: 'number' }],
    [{ k: 'dataPlantare', label: 'Data plantării', type: 'date' }, { k: 'dataRecolta', label: 'Recoltare estimată', type: 'date' }],
    { k: 'status', label: 'Stare', type: 'select', options: ['activă', 'încheiată'] },
    { k: 'note', label: 'Note', type: 'textarea' },
  ], { status: 'activă', parcelaId: S.parcele[0].id, ...c, an: c.an || (c.dataPlantare || '').slice(0, 4) || anCulturiAles() }, { sterge: !!c.id });
  if (!r) return;
  if (r._sterge) {
    await remove('culturi', c.id);
    for (const t of S.tranzactii.filter(x => x.culturaId === c.id)) await save('tranzactii', { ...t, culturaId: '' });
    for (const l of S.lucrari.filter(x => x.culturaId === c.id)) await save('lucrari', { ...l, culturaId: '' });
    for (const l of S.rasaduri.filter(x => x.culturaId === c.id)) await save('rasaduri', { ...l, culturaId: '' });
    return render();
  }
  await save('culturi', { ...c, ...r }); toast('Salvat'); render();
}

async function editReminder(m = {}) {
  const r = await formular(m.id ? 'Modifică memento' : 'Memento nou', [
    { k: 'titlu', label: 'Ce trebuie făcut', req: true, ph: 'ex. Tratament mană la roșii' },
    [{ k: 'data', label: 'Data', type: 'date', req: true }, { k: 'repetaZile', label: 'Repetă la (zile)', type: 'number', ph: 'gol = o dată' }],
    { k: 'culturaId', label: 'Cultura', type: 'select', html: culturiOpts(m.culturaId, true) },
  ], { data: addDays(azi(), 1), ...m }, { sterge: !!m.id });
  if (!r) return;
  if (r._sterge) { await remove('remindere', m.id); return render(); }
  await save('remindere', { ...m, ...r, facut: false }); toast('Salvat'); render();
}
async function bifeazaReminder(id) {
  const m = S.remindere.find(x => x.id === id); if (!m) return;
  if (nr(m.repetaZile) > 0) {
    let d = m.data; while (d <= azi()) d = addDays(d, nr(m.repetaZile));
    await save('remindere', { ...m, data: d });
    toast('Următorul: ' + dataRo(d));
  } else await save('remindere', { ...m, facut: true });
  render();
}

// ---------- Alerte (monitorizare) ----------
function alerte() {
  const A = [], z = azi();
  for (const m of S.remindere.filter(m => !m.facut)) {
    const d = diffDays(m.data, z);
    if (d <= 3) A.push({ cls: d < 0 ? 'rosu' : 'galben', ico: '⏰', txt: `<b>${esc(m.titlu)}</b>${m.culturaId ? ' · ' + esc(numeCultura(m.culturaId)) : ''}<br><small>${d < 0 ? 'Întârziat ' + -d + ' zile' : d === 0 ? 'Azi' : 'În ' + d + ' zile'} (${dataRo(m.data)})</small>`, rem: m.id });
  }
  for (const l of S.lucrari.filter(l => l.tip === 'Tratament fitosanitar' && nr(l.pauzaZile) > 0)) {
    const pana = addDays(l.data, nr(l.pauzaZile));
    if (pana > z && l.data <= z) A.push({ cls: 'rosu', ico: '🚫', txt: `<b>Nu recolta ${esc(numeCultura(l.culturaId) || 'cultura tratată')}</b> până la ${dataRo(pana)}<br><small>Pauză după ${esc(l.produs || 'tratament')} din ${dataRo(l.data)}</small>` });
  }
  const zileIrig = nr(cfg('zileIrigare', 4)), luna = new Date().getMonth() + 1;
  if (zileIrig > 0 && luna >= 4 && luna <= 9) {
    for (const c of S.culturi.filter(c => c.status !== 'încheiată')) {
      const ult = S.lucrari.filter(l => l.culturaId === c.id && l.tip === 'Irigat').map(l => l.data).sort().pop();
      const de = ult ? diffDays(z, ult) : null;
      if (de === null ? (c.dataPlantare && diffDays(z, c.dataPlantare) >= zileIrig) : de >= zileIrig)
        A.push({ cls: 'galben', ico: '💧', txt: `<b>${esc(numeCultura(c.id))}</b> nu a fost irigată ${de === null ? 'deloc' : 'de ' + de + ' zile'}` });
    }
  }
  for (const c of S.culturi.filter(c => c.status !== 'încheiată' && c.dataRecolta)) {
    const d = diffDays(c.dataRecolta, z);
    if (d >= 0 && d <= 7) A.push({ cls: 'verde', ico: '🧺', txt: `<b>${esc(numeCultura(c.id))}</b>: recoltare estimată ${d === 0 ? 'azi' : 'în ' + d + ' zile'}` });
  }
  const lunaCur = z.slice(0, 7), tl = S.tranzactii.filter(t => (t.data || '').startsWith(lunaCur));
  const bal = sum(tl.filter(t => t.tip === 'venit')) - sum(tl.filter(t => t.tip === 'cheltuială'));
  if (tl.length && bal < 0) A.push({ cls: 'galben', ico: '📉', txt: `Luna aceasta cheltuielile depășesc veniturile cu <b>${lei(-bal)}</b>` });
  const ultBackup = cfg('ultimBackup', null), nrInreg = S.tranzactii.length + S.lucrari.length;
  if (nrInreg >= 10 && (!ultBackup || diffDays(z, ultBackup) > 30))
    A.push({ cls: 'galben', ico: '💾', txt: `Fă o copie de siguranță a datelor${ultBackup ? ' (ultima: ' + dataRo(ultBackup) + ')' : ''}. <a href="#" data-go="backup">Acum</a>` });
  return A;
}
const sum = arr => arr.reduce((s, t) => s + nr(t.suma), 0);

// ---------- Ecrane ----------
function rowTranz(t) {
  const v = t.tip === 'venit';
  const sub = [dataRo(t.data), numeParcela(t.parcelaId), t.produs, t.culturaId ? numeCultura(t.culturaId) : '', t.cantitateKg ? num(t.cantitateKg) + ' kg' + (t.pretKg ? ' × ' + lei(t.pretKg) : '') : ''].filter(Boolean).join(' · ');
  return `<div class="row click" data-edit-t="${t.id}"><div class="main"><div class="t">${esc(t.categorie)}${t.descriere ? ' – <span style="font-weight:400">' + esc(t.descriere) + '</span>' : ''}</div>
    <div class="s">${esc(sub)}${t.lucrareId ? ' <span class="chip">din lucrare</span>' : ''}</div></div>
    <div class="amt ${v ? 'pos' : 'neg'}">${v ? '+' : '−'}${lei(nr(t.suma))}</div></div>`;
}
function rowLucr(l) {
  const extra = [l.produs && l.produs + (l.doza ? ' (' + l.doza + ')' : ''), l.ore && num(l.ore) + ' h', l.cantitateKg && num(l.cantitateKg) + ' kg', l.cost && lei(l.cost)].filter(Boolean).join(' · ');
  return `<div class="row click" data-edit-l="${l.id}"><div class="main"><div class="t">${esc(l.tip)}</div>
    <div class="s">${esc(dataRo(l.data))}${l.culturaId ? ' · ' + esc(numeCultura(l.culturaId)) : ''}${extra ? ' · ' + esc(extra) : ''}</div>
    ${l.note ? `<div class="s">${esc(l.note)}</div>` : ''}</div></div>`;
}

const ECRANE = {
  acasa() {
    const z = azi(), luna = z.slice(0, 7), an = z.slice(0, 4);
    const tl = S.tranzactii.filter(t => (t.data || '').startsWith(luna)), ta = S.tranzactii.filter(t => anAgr(t) === an);
    const vL = sum(tl.filter(t => t.tip === 'venit')), cL = sum(tl.filter(t => t.tip === 'cheltuială'));
    const vA = sum(ta.filter(t => t.tip === 'venit')), cA = sum(ta.filter(t => t.tip === 'cheltuială'));
    const A = alerte();
    const urm = S.remindere.filter(m => !m.facut).sort((a, b) => a.data.localeCompare(b.data));
    const ultime = [...S.lucrari].sort(byDateDesc).slice(0, 5);
    const gol = !S.parcele.length && !S.tranzactii.length;
    return `
    ${gol ? `<div class="card"><h2>Bun venit! 👋</h2><p>Începe prin a adăuga parcelele (câmp, solar) și culturile, apoi notează cheltuielile, veniturile și lucrările.</p>
      <div class="actions"><button data-act="parcela">+ Parcelă</button></div></div>` : ''}
    <div class="grid">
      <div class="kpi"><div class="l">Venituri ${LUNI[+luna.slice(5) - 1]}</div><div class="v pos">${lei(vL)}</div></div>
      <div class="kpi"><div class="l">Cheltuieli ${LUNI[+luna.slice(5) - 1]}</div><div class="v neg">${lei(cL)}</div></div>
      <div class="kpi"><div class="l">Profit ${an}</div><div class="v ${vA - cA >= 0 ? 'pos' : 'neg'}">${lei(vA - cA)}</div></div>
      <div class="kpi"><div class="l">Culturi active</div><div class="v">${S.culturi.filter(c => c.status !== 'încheiată').length}</div></div>
    </div>
    <div class="actions">
      <button data-act="chelt">− Cheltuială</button><button data-act="venit">+ Venit</button>
      <button class="sec" data-act="lucrare">+ Lucrare</button><button class="sec" data-act="reminder">+ Memento</button>
    </div>
    <div class="card"><h3 style="margin-top:0">Alerte și monitorizare</h3>
      ${A.length ? A.map(a => `<div class="alert ${a.cls}"><span>${a.ico}</span><div>${a.txt}</div>${a.rem ? `<button class="mini x sec" data-done="${a.rem}">✓ Făcut</button>` : ''}</div>`).join('') : '<div class="empty">Nicio alertă. Totul e în regulă 🌿</div>'}
    </div>
    <div class="card"><h3 style="margin-top:0">Mementouri programate</h3>
      ${urm.length ? urm.slice(0, 8).map(m => `<div class="row click" data-edit-r="${m.id}"><div class="main"><div class="t">${esc(m.titlu)}</div>
        <div class="s">${dataRo(m.data)}${nr(m.repetaZile) ? ' · la fiecare ' + num(m.repetaZile) + ' zile' : ''}${m.culturaId ? ' · ' + esc(numeCultura(m.culturaId)) : ''}</div></div>
        <button class="mini sec" data-done="${m.id}">✓</button></div>`).join('') : '<div class="empty">Niciun memento.</div>'}
    </div>
    <div class="card"><h3 style="margin-top:0">Ultimele lucrări</h3>${ultime.length ? ultime.map(rowLucr).join('') : '<div class="empty">Nicio lucrare încă.</div>'}</div>
    <div class="card" id="backup"><h3 style="margin-top:0">Date și setări</h3>
      <p class="s" style="color:var(--gri);font-size:14px">Datele sunt salvate în baza de date a acestui dispozitiv${cfg('persistent', false) ? ' (protejate de ștergere automată)' : ''}. Pentru a le muta pe alt telefon sau laptop, exportă o copie și import-o acolo.</p>
      <div class="actions"><button class="sec" data-act="export">⬇ Exportă copie (JSON)</button><button class="sec" data-act="import">⬆ Importă copie</button>
      <button class="sec" data-act="csv">Exportă tranzacții (CSV)</button></div>
      <label for="zileIrig">Alertă de irigare după câte zile fără udare (0 = oprită)</label>
      <input id="zileIrig" type="number" min="0" value="${esc(cfg('zileIrigare', 4))}" style="max-width:120px">
      <div class="actions" style="margin-top:12px"><button class="danger" data-act="sterge-tot">Șterge toate datele</button></div>
      <input type="file" id="fileImport" accept="application/json,.json" class="hidden">
    </div>`;
  },

  bani() {
    const ani = aniCuDate().filter(anVizibil);
    if (UI.baniAn && !ani.includes(UI.baniAn)) { UI.baniAn = ''; UI.baniLuna = ''; }
    const demo = nrDemo(gasesteDemo());
    const altele = S.tranzactii.filter(t => t.tip === 'cheltuială' && t.categorie === 'Altele' && !anInchis(anAgr(t))).length;
    let list = S.tranzactii.filter(t => anVizibil(anAgr(t)));
    const ascunse = S.tranzactii.length - list.length;
    if (UI.baniTip !== 'toate') list = list.filter(t => t.tip === UI.baniTip);
    if (UI.baniAn) list = list.filter(t => anAgr(t) === UI.baniAn);
    if (UI.baniAn && UI.baniLuna) list = list.filter(t => (t.data || '').slice(5, 7) === UI.baniLuna);
    if (UI.baniParcela) list = list.filter(t => (UI.baniParcela === '-' ? !t.parcelaId : t.parcelaId === UI.baniParcela));
    list.sort(byDateDesc);
    const v = sum(list.filter(t => t.tip === 'venit')), c = sum(list.filter(t => t.tip === 'cheltuială'));
    const gol = !S.tranzactii.length;
    return `
    ${ascunse ? `<div class="s" style="color:var(--gri);margin-bottom:8px">Anul agricol ${anCurentDeLucru() || ani[0]}${ani.length > 1 ? ' (și anii redeschiși)' : ''}. Cele ${ascunse} înregistrări din anii anteriori sunt în <a href="#" data-tabgo="statistici">Statistici</a>.</div>` : ''}
    ${altele && !cfg('alteleMutat', false) ? `<div class="card">Ai ${altele} cheltuieli la „Altele”. Am adăugat categoria <b>Alveole, ghivece, pahare</b>.
      <div class="actions" style="margin-top:8px"><button data-act="muta-altele">Mută-le la Alveole, ghivece, pahare</button><button class="sec" data-act="altele-nu">Lasă așa</button></div></div>` : ''}
    ${demo ? `<div class="card"><h2>Date de probă</h2><p>Am găsit ${demo} înregistrări de probă (exemplele cu roșii, ardei și castraveți). Datele tale reale nu se ating.</p><div class="actions"><button data-act="sterge-demo">Șterge datele de probă</button></div></div>` : ''}
    ${gol ? `<div class="card"><h2>Bun venit! 👋</h2><p>Adaugă cheltuielile și veniturile de anul trecut cu butoanele de mai jos. Dacă le ai deja într-un tabel Excel,
      le poți importa din <a href="#" data-tabgo="setari">Parcele și date</a>.</p></div>` : ''}
    <div class="seg">${[['toate', 'Toate'], ['cheltuială', 'Cheltuieli'], ['venit', 'Venituri']].map(([k, l]) => `<button data-seg="${k}" class="${UI.baniTip === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="filters">
      <select id="fAnB">${opts(ani.map(a => [a, 'An agricol ' + a]), UI.baniAn, ani.length > 1 ? 'Anii deschiși' : 'An agricol ' + (ani[0] || anAgricolCurent()))}</select>
      ${UI.baniAn ? `<select id="fLuna">${opts(LUNI.map((l, i) => [String(i + 1).padStart(2, '0'), l]), UI.baniLuna, 'Tot anul')}</select>` : ''}
      <select id="fParc">${opts([...S.parcele.map(p => [p.id, p.nume]), ['-', 'General (fără parcelă)']], UI.baniParcela, 'Toate parcelele')}</select>
    </div>
    <div class="grid"><div class="kpi"><div class="l">Venituri</div><div class="v pos">${lei(v)}</div></div>
      <div class="kpi"><div class="l">Cheltuieli</div><div class="v neg">${lei(c)}</div></div>
      <div class="kpi"><div class="l">Profit</div><div class="v ${v - c >= 0 ? 'pos' : 'neg'}">${lei(v - c)}</div></div></div>
    <div class="actions"><button data-act="chelt">− Cheltuială</button><button data-act="venit">+ Venit</button></div>
    <div class="card">${list.length ? list.map(rowTranz).join('') : '<div class="empty">Nicio înregistrare.</div>'}
      ${list.length ? `<div class="s" style="color:var(--gri);font-size:13px;padding-top:8px">${list.length} înregistrări</div>` : ''}</div>`;
  },

  setari() {
    return `<h2>Parcele și date</h2>
    <div class="card"><h3 style="margin-top:0">Parcelele fermei</h3>
      ${S.parcele.map(p => { const T = S.tranzactii.filter(t => t.parcelaId === p.id);
        return `<div class="row click" data-edit-p="${p.id}"><div class="main"><div class="t">${esc(p.nume)}</div>
        <div class="s">${esc(p.tip || '')}${p.suprafata ? ' · ' + num(p.suprafata, 0) + ' m²' : ' · suprafață necompletată'} · ${T.length} înregistrări</div></div><span class="s">✎</span></div>`; }).join('') || '<div class="empty">Nicio parcelă.</div>'}
      <div class="actions" style="margin-top:10px"><button class="sec" data-act="parcela">+ Parcelă</button></div>
      <p style="color:var(--gri);font-size:13px">Completează suprafața ca să vezi profitul pe m². Când împarți parcela mare, adaugă bucățile ca parcele noi.</p></div>
    <div class="card"><h3 style="margin-top:0">Import din Excel</h3>
      <p style="color:var(--gri);font-size:14px">Descarcă modelul, completează-l în Excel (un rând pe cheltuială sau venit), salvează-l ca <b>CSV</b> și importă-l aici.
      Coloane: Data, Tip (cheltuială/venit), Categorie, Suma, Parcela, Produs, Cantitate (kg), Descriere.</p>
      <div class="actions"><button class="sec" data-act="model">⬇ Descarcă modelul</button><button data-act="import-csv">⬆ Importă CSV</button></div></div>
    <div class="card" id="backup"><h3 style="margin-top:0">Copie de siguranță</h3>
      <p style="color:var(--gri);font-size:14px">Datele sunt salvate în browserul de pe acest laptop${cfg('ultimBackup', null) ? '. Ultima copie: ' + dataRo(cfg('ultimBackup')) : ''}. Folosește mereu același browser și fă din când în când o copie.</p>
      <div class="actions"><button class="sec" data-act="export">⬇ Exportă copie (JSON)</button><button class="sec" data-act="import">⬆ Restaurează copie</button>
      <button class="sec" data-act="csv">Exportă tranzacții (CSV)</button></div>
      <div class="actions" style="margin-top:12px"><button class="danger" data-act="sterge-tot">Șterge toate datele</button></div></div>
    <input type="file" id="fileImport" accept="application/json,.json" class="hidden">
    <input type="file" id="fileCSV" accept=".csv,text/csv,text/plain" class="hidden">`;
  },

  lucrari() {
    let list = [...S.lucrari];
    if (UI.lucrCult) list = list.filter(l => l.culturaId === UI.lucrCult);
    list.sort(byDateDesc);
    return `<h2>Jurnal de lucrări</h2>
    <div class="filters"><select id="fCult">${opts(S.culturi.map(c => [c.id, numeCultura(c.id)]), UI.lucrCult, 'Toate culturile')}</select></div>
    <div class="actions"><button data-act="lucrare">+ Lucrare</button><button class="sec" data-act="reminder">+ Memento</button></div>
    <div class="card">${list.length ? list.map(rowLucr).join('') : '<div class="empty">Nicio lucrare înregistrată.</div>'}</div>`;
  },

  culturi() {
    const cs = S.culturi.filter(c => UI.culturiArata === 'toate' || (UI.culturiArata === 'active') === (c.status !== 'încheiată'))
      .sort((a, b) => (b.dataPlantare || '').localeCompare(a.dataPlantare || ''));
    return `<h2>Culturi și parcele</h2>
    <div class="actions"><button data-act="cultura">+ Cultură</button><button class="sec" data-act="parcela">+ Parcelă</button></div>
    <div class="seg">${[['active', 'Active'], ['încheiate', 'Încheiate'], ['toate', 'Toate']].map(([k, l]) => `<button data-segc="${k}" class="${UI.culturiArata === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="card">${cs.length ? cs.map(c => {
      const st = statCultura(c);
      return `<div class="row click" data-det-c="${c.id}"><div class="main"><div class="t">${esc(c.nume)}${c.soi ? ' <span style="font-weight:400">' + esc(c.soi) + '</span>' : ''}</div>
        <div class="s">${esc(parcela(c.parcelaId)?.nume || '')}${suprafataCultura(c) ? ' · ' + num(suprafataCultura(c), 0) + ' m²' : ''}${c.dataPlantare ? ' · plantat ' + dataRo(c.dataPlantare) : ''}</div>
        <div class="s">${st.kg ? num(st.kg) + ' kg recoltat · ' : ''}${st.nrLucr} lucrări</div></div>
        <div class="amt ${st.profit >= 0 ? 'pos' : 'neg'}">${lei(st.profit)}</div></div>`;
    }).join('') : '<div class="empty">Nicio cultură.</div>'}</div>
    <h3>Parcele</h3>
    <div class="card">${S.parcele.length ? S.parcele.map(p => `<div class="row click" data-edit-p="${p.id}"><div class="main"><div class="t">${esc(p.nume)}</div>
      <div class="s">${esc(p.tip || '')}${p.suprafata ? ' · ' + num(p.suprafata, 0) + ' m²' : ''} · ${S.culturi.filter(c => c.parcelaId === p.id && c.status !== 'încheiată').length} culturi active</div></div></div>`).join('') : '<div class="empty">Nicio parcelă.</div>'}</div>`;
  },

  statistici() {
    const ani = aniCuDate();
    if (!UI.statAn || !ani.includes(UI.statAn)) UI.statAn = ani.find(a => S.tranzactii.some(t => anAgr(t) === a)) || ani[0];
    const an = UI.statAn, anPrec = String(+an - 1);
    const T = S.tranzactii.filter(t => anAgr(t) === an), TP = S.tranzactii.filter(t => anAgr(t) === anPrec);
    const V = sum(T.filter(t => t.tip === 'venit')), C = sum(T.filter(t => t.tip === 'cheltuială'));
    const VP = sum(TP.filter(t => t.tip === 'venit')), CP = sum(TP.filter(t => t.tip === 'cheltuială'));
    const kg = T.filter(t => t.tip === 'venit').reduce((s, t) => s + nr(t.cantitateKg), 0);
    const delta = (a, b) => TP.length && b ? `<div class="l">${a >= b ? '▲' : '▼'} ${num(Math.abs(a - b) / b * 100, 0)}% față de ${anPrec}</div>` : '';
    const lv = Array(12).fill(0), lc = Array(12).fill(0);
    T.forEach(t => { const m = +t.data.slice(5, 7) - 1; (t.tip === 'venit' ? lv : lc)[m] += nr(t.suma); });
    const grup = (cheie) => { const g = {}; T.forEach(t => { const k = cheie(t); g[k] = g[k] || { v: 0, c: 0, kg: 0 }; if (t.tip === 'venit') { g[k].v += nr(t.suma); g[k].kg += nr(t.cantitateKg); } else g[k].c += nr(t.suma); }); return g; };
    const pp = grup(t => t.parcelaId || ''), pr = grup(t => t.produs || '');
    const cat = {}; T.filter(t => t.tip === 'cheltuială').forEach(t => cat[t.categorie] = (cat[t.categorie] || 0) + nr(t.suma));
    const catArr = Object.entries(cat).sort((a, b) => b[1] - a[1]), maxCat = catArr[0]?.[1] || 1;
    const catV = {}; T.filter(t => t.tip === 'venit').forEach(t => catV[t.categorie] = (catV[t.categorie] || 0) + nr(t.suma));
    const catVArr = Object.entries(catV).sort((a, b) => b[1] - a[1]), maxCatV = catVArr[0]?.[1] || 1;
    const rand = (nume, x, m2) => `<tr><td>${nume}</td><td class="n">${lei(x.v)}</td><td class="n">${lei(x.c)}</td><td class="n ${x.v - x.c >= 0 ? 'pos' : 'neg'}">${lei(x.v - x.c)}</td>${m2 !== undefined ? `<td class="n">${m2 ? num((x.v - x.c) / m2, 2) : '–'}</td>` : `<td class="n">${x.kg ? num(x.kg, 0) : '–'}</td><td class="n">${x.kg ? lei(x.v / x.kg) : '–'}</td>`}</tr>`;
    const parcRows = [...S.parcele.filter(p => pp[p.id]).map(p => rand(esc(p.nume), pp[p.id], nr(p.suprafata))), pp[''] ? rand('<i>General (toată ferma)</i>', pp[''], 0) : ''].join('');
    const prodRows = Object.entries(pr).filter(([k]) => k).sort((a, b) => b[1].v - a[1].v).map(([k, x]) => rand(esc(k), x)).join('') + (pr[''] ? rand('<i>Fără produs</i>', pr['']) : '');
    return `<h2>Statistici</h2>
    <div class="filters"><select id="fAn">${opts(ani, an)}</select></div>
    ${!T.length ? '<div class="card empty">Nu sunt date pentru acest an.</div>' : `
    <div class="grid">
      <div class="kpi"><div class="l">Venituri ${an}</div><div class="v pos">${lei(V)}</div>${delta(V, VP)}</div>
      <div class="kpi"><div class="l">Cheltuieli ${an}</div><div class="v neg">${lei(C)}</div>${delta(C, CP)}</div>
      <div class="kpi"><div class="l">Profit ${an}</div><div class="v ${V - C >= 0 ? 'pos' : 'neg'}">${lei(V - C)}</div>${TP.length ? `<div class="l">${anPrec}: ${lei(VP - CP)}</div>` : ''}</div>
      <div class="kpi"><div class="l">Marjă de profit</div><div class="v">${V ? num((V - C) / V * 100, 0) + '%' : '–'}</div></div>
      ${kg ? `<div class="kpi"><div class="l">Vândut</div><div class="v">${num(kg, 0)} kg</div></div>` : ''}
    </div>
    <div class="card"><h3 style="margin-top:0">Venituri și cheltuieli pe luni</h3>${graficLuni(lv, lc)}
      <div class="legend"><span><i style="background:var(--verde)"></i>Venituri</span><span><i style="background:var(--rosu)"></i>Cheltuieli</span></div></div>
    <div class="card"><h3 style="margin-top:0">Profit pe parcele</h3>
      <div style="overflow-x:auto"><table><tr><th>Parcela</th><th class="n">Venit</th><th class="n">Cheltuieli</th><th class="n">Profit</th><th class="n">lei/m²</th></tr>${parcRows}</table></div>
      ${pp[''] && pp[''].c ? '<p style="color:var(--gri);font-size:13px">Cheltuielile generale (ex. motorină, manoperă comună) nu sunt împărțite pe parcele.</p>' : ''}</div>
    <div class="card"><h3 style="margin-top:0">Pe produse</h3>
      <div style="overflow-x:auto"><table><tr><th>Produs</th><th class="n">Venit</th><th class="n">Cheltuieli</th><th class="n">Profit</th><th class="n">kg</th><th class="n">Preț mediu/kg</th></tr>${prodRows}</table></div></div>
    <div class="card"><h3 style="margin-top:0">Cheltuieli pe categorii</h3>
      ${catArr.length ? catArr.map(([k, v]) => `<div class="hbar"><span class="n" title="${esc(k)}">${esc(k)}</span><span class="b"><i class="r" style="width:${(v / maxCat * 100).toFixed(1)}%"></i></span><span class="v">${lei(v)}</span></div>`).join('') : '<div class="empty">Nicio cheltuială.</div>'}</div>
    <div class="card"><h3 style="margin-top:0">Venituri pe canale de vânzare</h3>
      ${catVArr.length ? catVArr.map(([k, v]) => `<div class="hbar"><span class="n" title="${esc(k)}">${esc(k)}</span><span class="b"><i style="width:${(v / maxCatV * 100).toFixed(1)}%"></i></span><span class="v">${lei(v)}</span></div>`).join('') : '<div class="empty">Niciun venit.</div>'}</div>`}`;
  },
};

function aniCuDate() {
  return [...new Set([String(new Date().getFullYear()), ...S.tranzactii.map(t => anAgr(t))])].filter(Boolean).sort().reverse();
}

function statCultura(c, an) {
  const f = x => x.culturaId === c.id && (!an || (x.data || '').startsWith(an));
  const T = S.tranzactii.filter(f), L = S.lucrari.filter(f);
  const v = sum(T.filter(t => t.tip === 'venit')), ch = sum(T.filter(t => t.tip === 'cheltuială'));
  const kg = L.filter(l => l.tip === 'Recoltat').reduce((s, l) => s + nr(l.cantitateKg), 0);
  return { v, ch, profit: v - ch, kg, nrLucr: L.length, m2: suprafataCultura(c) };
}

function graficLuni(lv, lc) {
  const max = Math.max(1, ...lv, ...lc), W = 600, H = 200, pad = 24, bw = (W - pad) / 12;
  let bars = '';
  for (let i = 0; i < 12; i++) {
    const x = pad + i * bw, hv = lv[i] / max * (H - 30), hc = lc[i] / max * (H - 30);
    bars += `<rect x="${x + bw * .15}" y="${H - 20 - hv}" width="${bw * .33}" height="${hv}" rx="3" fill="#2f6b3a"><title>${LUNI[i]}: venituri ${lei(lv[i])}</title></rect>
      <rect x="${x + bw * .52}" y="${H - 20 - hc}" width="${bw * .33}" height="${hc}" rx="3" fill="#b3412e"><title>${LUNI[i]}: cheltuieli ${lei(lc[i])}</title></rect>
      <text x="${x + bw / 2}" y="${H - 5}" font-size="11" text-anchor="middle" fill="#6b7368">${LUNI[i]}</text>`;
  }
  return `<svg class="bar-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafic lunar"><line x1="${pad}" x2="${W}" y1="${H - 20}" y2="${H - 20}" stroke="#e1ded6"/>
    <text x="0" y="12" font-size="10" fill="#6b7368">${esc(num(max, 0))}</text>${bars}</svg>`;
}

// ---------- Copie de siguranță ----------
function descarca(nume, continut, tip) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([continut], { type: tip }));
  a.download = nume; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
async function exportJSON() {
  const data = { aplicatie: 'ferma-de-legume', versiune: 1, exportat: new Date().toISOString() };
  for (const s of STORES) data[s] = s === 'setari' ? Object.entries(S.setari).map(([id, v]) => ({ id, v })) : S[s];
  descarca(`ferma-de-legume-${azi()}.json`, JSON.stringify(data, null, 1), 'application/json');
  await setare('ultimBackup', azi()); render();
}
async function importJSON(file) {
  try {
    const data = JSON.parse(await file.text());
    if (data.aplicatie !== 'ferma-de-legume') throw new Error('Fișierul nu este o copie Ferma de legume.');
    if (!confirm('Importul înlocuiește toate datele de pe acest dispozitiv cu cele din fișier. Continui?')) return;
    for (const s of STORES) { await DB.clear(s); for (const o of (data[s] || [])) { await DB.put(s, o); laSchimbare(s, o.id, false); } }
    await loadAll(); toast('Date importate'); go('bani');
  } catch (e) { alert('Import eșuat: ' + e.message); }
}
function exportCSV() {
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const dRo = iso => { const [y, m, d] = (iso || '').split('-'); return d ? `${d}.${m}.${y}` : ''; };
  const zec = v => (v === '' || v == null ? '' : String(nr(v)).replace('.', ','));
  const rows = [COL_CSV.map(q).join(';')];
  [...S.tranzactii].sort(byDateDesc).forEach(t => rows.push([dRo(t.data), t.tip, t.categorie, zec(t.suma), numeParcela(t.parcelaId), t.produs, zec(t.cantitateKg), t.descriere].map(q).join(';')));
  descarca(`tranzactii-${azi()}.csv`, '\ufeff' + rows.join('\r\n'), 'text/csv');
}

// ---------- Import din Excel (CSV) ----------
const COL_CSV = ['Data', 'Tip', 'Categorie', 'Suma (lei)', 'Parcela', 'Produs', 'Cantitate (kg)', 'Descriere'];
function descarcaModel() {
  const an = new Date().getFullYear() - 1;
  const r = [COL_CSV, [`15.03.${an}`, 'cheltuială', 'Semințe și răsaduri', '1200', 'Solar 1', 'Roșii', '', 'Răsaduri altoite'],
    [`10.07.${an}`, 'venit', 'Vânzare piață', '850,50', 'Solar 1', 'Roșii', '170', 'Piața centrală'],
    [`20.07.${an}`, 'cheltuială', 'Combustibil', '300', '', '', '', 'Motorină (general)']];
  descarca('model-ferma-de-legume.csv', '\ufeff' + r.map(x => x.map(v => '"' + v + '"').join(';')).join('\r\n'), 'text/csv');
}
function parseCSV(text) {
  text = text.replace(/^\ufeff/, '');
  const prima = text.split(/\r?\n/)[0];
  const sep = [';', '\t', ','].sort((a, b) => prima.split(b).length - prima.split(a).length)[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}
function dataDinText(v) {
  v = String(v || '').trim();
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = v.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return null;
}
function sumaDinText(v) {
  let s = String(v || '').replace(/lei|ron|\s/gi, '');
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // 1.200 = o mie două sute
  else s = s.replace(',', '.');
  const n = parseFloat(s); return isNaN(n) ? null : Math.abs(n);
}
const fara = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
async function importCSV(file) {
  const rows = parseCSV(await file.text());
  if (!rows.length) return alert('Fișierul e gol.');
  const cap = rows[0].map(fara), idx = n => cap.findIndex(c => c.startsWith(n));
  const I = { data: idx('data'), tip: idx('tip'), cat: idx('categ'), suma: idx('suma'), parc: idx('parcel'), prod: idx('produs'), kg: idx('cantit'), desc: idx('descr') };
  if (I.data < 0 || I.suma < 0) return alert('Nu găsesc coloanele „Data” și „Suma” pe primul rând. Folosește modelul.');
  const noi = [], erori = [], parceleNoi = new Map();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i], g = k => (I[k] >= 0 ? (r[I[k]] || '').trim() : '');
    const data = dataDinText(g('data')), suma = sumaDinText(g('suma'));
    if (!data || suma === null) { erori.push(i + 1); continue; }
    const tipTxt = fara(g('tip')), venit = tipTxt.startsWith('v') || tipTxt.startsWith('inc');
    const lista = venit ? CAT_VENIT : CAT_CHELT, catTxt = g('cat');
    const categorie = lista.find(c => fara(c) === fara(catTxt)) || lista.find(c => catTxt && fara(c).includes(fara(catTxt))) || lista.find(c => catTxt && fara(c).startsWith(fara(catTxt).slice(0, 5))) || catTxt || 'Altele';
    let parcelaId = '';
    const pn = g('parc');
    if (pn && !/^gener/i.test(fara(pn))) {
      const p = S.parcele.find(p => fara(p.nume) === fara(pn));
      if (p) parcelaId = p.id;
      else { if (!parceleNoi.has(fara(pn))) parceleNoi.set(fara(pn), { id: uid(), nume: pn, tip: 'Câmp' }); parcelaId = parceleNoi.get(fara(pn)).id; }
    }
    noi.push({ tip: venit ? 'venit' : 'cheltuială', data, suma, categorie, parcelaId, produs: g('prod'), cantitateKg: sumaDinText(g('kg')) || '', descriere: g('desc'), importat: true });
  }
  if (!noi.length) return alert('Niciun rând valid. Verifică data (zz.ll.aaaa) și suma.');
  const msg = `Import: ${noi.length} rânduri (${noi.filter(t => t.tip === 'venit').length} venituri, ${noi.filter(t => t.tip !== 'venit').length} cheltuieli).` +
    (parceleNoi.size ? `\nParcele noi: ${[...parceleNoi.values()].map(p => p.nume).join(', ')}.` : '') +
    (erori.length ? `\nRânduri sărite (dată sau sumă lipsă): ${erori.slice(0, 15).join(', ')}${erori.length > 15 ? '…' : ''}.` : '') + '\n\nContinui?';
  if (!confirm(msg)) return;
  for (const p of parceleNoi.values()) await save('parcele', p);
  for (const t of noi) await save('tranzactii', t);
  UI.baniAn = ''; toast(`${noi.length} înregistrări importate`); go('bani');
}

async function parceleImplicite() {
  if (S.parcele.length || cfg('parceleCreate', false)) return;
  for (const [nume, tip] of PARCELE_IMPLICITE) await save('parcele', { nume, tip, suprafata: '' });
  await setare('parceleCreate', true);
}

// Datele de probă (fostul buton „Încarcă date de probă”) se recunosc după valorile lor exacte.
const DEMO_CULTURI = ['Roșii|Inimă de bou', 'Ardei gras|Kaptur', 'Castraveți|Cornichon'];
const DEMO_TRANZ = ['cheltuială|Semințe și răsaduri|1350|900 răsaduri altoite', 'cheltuială|Îngrășăminte|620|Gunoi de grajd + NPK',
  'cheltuială|Semințe și răsaduri|800|Răsaduri ardei', 'cheltuială|Semințe și răsaduri|240|Semințe', 'cheltuială|Irigații și apă|950|Bandă picurare',
  'cheltuială|Pesticide (tratamente fitosanitare)|310|Fungicid', 'cheltuială|Manoperă|1200|Zilieri iunie', 'cheltuială|Ambalaje|280|Lăzi',
  'cheltuială|Combustibil|420|Motorină', 'cheltuială|Manoperă|1500|Zilieri august', 'venit|Vânzare piață|1800|Castraveți',
  'venit|Vânzare piață|3200|Roșii', 'venit|Vânzare angro|4100|Roșii la depozit', 'venit|Vânzare piață|2600|Ardei',
  'venit|Vânzare angro|3000|Ardei', 'venit|Vânzare la poartă|1450|Roșii'];
const DEMO_LUCRARI = ['04-15|Plantat răsaduri', '05-05|Plantat răsaduri', '05-10|Semănat', '06-01|Tratament fitosanitar', '06-10|Irigat',
  '06-12|Prășit / erbicidat', '06-28|Recoltat', '07-08|Recoltat', '07-22|Recoltat', '08-03|Recoltat', '08-25|Recoltat', '09-10|Recoltat'];

function gasesteDemo() {
  const culturi = S.culturi.filter(c => DEMO_CULTURI.includes(`${c.nume}|${c.soi}`));
  const cIds = new Set(culturi.map(c => c.id));
  const tranzactii = S.tranzactii.filter(t => !t.parcelaId && !t.importat && typeof t.suma === 'number' &&
    DEMO_TRANZ.includes(`${t.tip}|${t.categorie}|${t.suma}|${t.descriere}`) && (!t.culturaId || cIds.has(t.culturaId)));
  const lucrari = S.lucrari.filter(l => cIds.has(l.culturaId) && DEMO_LUCRARI.includes(`${(l.data || '').slice(5)}|${l.tip}`));
  const remindere = S.remindere.filter(m => m.titlu === 'Comandă răsaduri pentru sezonul nou' && !m.culturaId);
  // Parcelele de probă se șterg doar dacă nu mai e legat nimic real de ele.
  const tIds = new Set(tranzactii.map(t => t.id));
  const folosita = id => S.tranzactii.some(t => t.parcelaId === id && !tIds.has(t.id)) || S.culturi.some(c => c.parcelaId === id && !cIds.has(c.id));
  const parcele = S.parcele.filter(p => ((p.nume === 'Solar 1' && p.tip === 'Solar' && p.suprafata === 300) ||
    (p.nume === 'Câmp de jos' && p.tip === 'Câmp' && p.suprafata === 2000)) && !folosita(p.id));
  // Culturile de probă care au lucrări sau tranzacții reale legate de ele rămân.
  const lIds = new Set(lucrari.map(l => l.id));
  const culturiSterse = culturi.filter(c => !S.tranzactii.some(t => t.culturaId === c.id && !tIds.has(t.id)) && !S.lucrari.some(l => l.culturaId === c.id && !lIds.has(l.id)));
  return { tranzactii, lucrari, remindere, culturi: culturiSterse, parcele };
}
const nrDemo = g => Object.values(g).reduce((a, l) => a + l.length, 0);

async function stergeDemo() {
  const g = gasesteDemo(), n = nrDemo(g);
  if (!n) return toast('Nu mai sunt date de probă');
  if (!confirm(`Șterg datele de probă: ${g.tranzactii.length} cheltuieli/venituri, ${g.culturi.length} culturi, ${g.lucrari.length} lucrări, ${g.parcele.length} parcele, ${g.remindere.length} amintiri.\nDatele tale reale rămân. Continui?`)) return;
  for (const [store, list] of Object.entries(g)) for (const o of list) await remove(store, o.id);
  toast(`${n} înregistrări de probă șterse`); render();
}

addEventListener('unhandledrejection', e => { if (e.reason?.message === 'an închis') { e.preventDefault(); render(); } });

// ---------- Randare și evenimente ----------
function render() {
  $('#view').innerHTML = ECRANE[tab]();
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
}
function go(t) { tab = t; render(); scrollTo(0, 0); }

document.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) go(b.dataset.tab); });
$('#view').addEventListener('click', async e => {
  const el = e.target.closest('[data-act],[data-edit-t],[data-edit-l],[data-edit-p],[data-edit-r],[data-det-c],[data-done],[data-seg],[data-segc],[data-go],[data-tabgo]');
  if (!el) return;
  const d = el.dataset;
  if (d.done) { e.stopPropagation(); return bifeazaReminder(d.done); }
  if (d.tabgo) { e.preventDefault(); return go(d.tabgo); }
  if (d.go) { e.preventDefault(); return document.getElementById(d.go)?.scrollIntoView({ behavior: 'smooth' }); }
  if (d.seg) { UI.baniTip = d.seg; return render(); }
  if (d.segc) { UI.culturiArata = d.segc; return render(); }
  if (d.editT) return editTranzactie(S.tranzactii.find(x => x.id === d.editT));
  if (d.editL) return editLucrare(S.lucrari.find(x => x.id === d.editL));
  if (d.editP) return editParcela(S.parcele.find(x => x.id === d.editP));
  if (d.editR) return editReminder(S.remindere.find(x => x.id === d.editR));
  if (d.detC) return detaliuCultura(d.detC);
  switch (d.act) {
    case 'chelt': return editTranzactie({}, 'cheltuială');
    case 'venit': return editTranzactie({}, 'venit');
    case 'lucrare': return editLucrare({ culturaId: UI.lucrCult || '' });
    case 'reminder': return editReminder();
    case 'parcela': return editParcela();
    case 'cultura': return editCultura();
    case 'sterge-demo': return stergeDemo();
    case 'altele-nu': await setare('alteleMutat', true); return render();
    case 'muta-altele': {
      const l = S.tranzactii.filter(t => t.tip === 'cheltuială' && t.categorie === 'Altele' && !anInchis(anAgr(t))).sort(byDateDesc)
        .map(t => ['tranzactii', t, '💸 Altele', `${dataRo(t.data)}${t.descriere ? ' · ' + t.descriere : ''}${t.produs ? ' · ' + t.produs : ''} · ${lei(nr(t.suma))}`]);
      return dialogBife('Mută la „Alveole, ghivece, pahare”', 'Bifează cheltuielile care sunt alveole, ghivece sau pahare. Datele și sumele rămân la fel.', l, 'Mută bifatele', async alese => {
        for (const [, t] of alese) await save('tranzactii', { ...t, categorie: 'Alveole, ghivece, pahare' });
        await setare('alteleMutat', true); toast(`${alese.length} cheltuieli mutate`);
      });
    }
    case 'export': return exportJSON();
    case 'csv': return exportCSV();
    case 'import': if (typeof eAdmin === 'function' && !eAdmin()) return alert('Doar adminul fermei poate restaura o copie.'); return $('#fileImport').click();
    case 'import-csv': return $('#fileCSV').click();
    case 'model': return descarcaModel();
    case 'sterge-tot': if (typeof eAdmin === 'function' && !eAdmin()) return alert('Doar adminul fermei poate șterge toate datele.');
      if (confirm('Ștergi TOATE datele de pe acest dispozitiv? Fă înainte o copie de siguranță.') && confirm('Ultima confirmare: ștergi totul?')) {
        for (const s of STORES) { for (const o of S[s] || []) laSchimbare(s, o.id, true); await DB.clear(s); }
        await loadAll(); await parceleImplicite(); render(); toast('Toate datele au fost șterse');
      }
  }
});
$('#view').addEventListener('change', async e => {
  const id = e.target.id;
  if (id === 'fLuna') { UI.baniLuna = e.target.value; render(); }
  if (id === 'fAnB') { UI.baniAn = e.target.value; UI.baniLuna = ''; render(); }
  if (id === 'fParc') { UI.baniParcela = e.target.value; render(); }
  if (id === 'fileCSV' && e.target.files[0]) { importCSV(e.target.files[0]); e.target.value = ''; }
  if (id === 'fCult') { UI.lucrCult = e.target.value; render(); }
  if (id === 'fAn') { UI.statAn = e.target.value; render(); }
  if (id === 'zileIrig') { await setare('zileIrigare', nr(e.target.value)); toast('Salvat'); }
  if (id === 'fileImport' && e.target.files[0]) { importJSON(e.target.files[0]); e.target.value = ''; }
});

// Instalare (PWA)
let promptInstalare = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); promptInstalare = e; $('#btnInstall').classList.remove('hidden'); });
$('#btnInstall').addEventListener('click', async () => {
  if (!promptInstalare) return;
  promptInstalare.prompt(); await promptInstalare.userChoice; promptInstalare = null;
  $('#btnInstall').classList.add('hidden');
});
addEventListener('appinstalled', () => toast('Aplicația a fost instalată'));

(async function start() {
  try {
    await DB.open(); await loadAll(); await parceleImplicite();
    if (navigator.storage?.persist) { const p = await navigator.storage.persist(); if (p !== cfg('persistent', false)) await setare('persistent', p); }
  } catch (e) {
    $('#view').innerHTML = `<div class="card"><h2>Baza de date nu poate fi deschisă</h2><p>${esc(e.message || e)}</p><p>Verifică dacă browserul nu e în modul privat.</p></div>`;
    return;
  }
  // categoria veche „Tratamente fitosanitare” se numește acum „Pesticide (tratamente fitosanitare)”
  faraBlocareAn = true;
  try { for (const t of S.tranzactii.filter(t => t.categorie === 'Tratamente fitosanitare')) await save('tranzactii', { ...t, categorie: 'Pesticide (tratamente fitosanitare)' }); } finally { faraBlocareAn = false; }
  render();
  document.dispatchEvent(new Event('ferma-gata'));
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // Actualizare automată: verifică versiunea nouă la fiecare revenire în aplicație și reîncarcă o singură dată.
    const aveaVersiune = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(() => {});
    let reincarcat = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!aveaVersiune || reincarcat || $('#dlg').open) return;
      reincarcat = true; location.reload();
    });
  }
})();
