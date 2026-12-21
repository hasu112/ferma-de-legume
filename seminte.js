'use strict';
/* Ferma de legume — tab Semințe: stocul de semințe cumpărate. Prețul intră automat la cheltuieli. */

const UNITATI_SEM = ['semințe', 'grame', 'plicuri'];
const SEM_UI = { arata: 'stoc' };
const saminta = id => S.seminte.find(x => x.id === id);
const numeSamanta = x => x ? [x.produs, x.soi].filter(Boolean).join(' ') + (x.producator ? ' · ' + x.producator : '') + (x.lot ? ' · lot ' + x.lot : '') : '';
const loturiDinSamanta = id => S.rasaduri.filter(r => r.seminteId === id);
/** Câte au rămas (doar când cantitatea e în semințe). */
function ramase(x) {
  if (x.unitate !== 'semințe' || x.cantitate === '' || x.cantitate == null) return null;
  return nr(x.cantitate) - loturiDinSamanta(x.id).reduce((a, r) => a + nr(r.nrSemanate), 0);
}
function germSamanta(x) {
  const l = loturiDinSamanta(x.id).filter(r => germ(r) !== null);
  if (!l.length) return null;
  const sem = l.reduce((a, r) => a + nr(r.nrSemanate), 0), ras = l.reduce((a, r) => a + nr(r.nrRasarite), 0);
  return sem ? ras / sem * 100 : null;
}
const expirata = x => x.valabil && x.valabil < azi();
const terminata = x => x.terminat || (ramase(x) !== null && ramase(x) <= 0);

ECRANE.seminte = function () {
  const an = anAgricolCurent();
  const toate = [...S.seminte].sort((a, b) => (a.produs || '').localeCompare(b.produs || '') || (a.soi || '').localeCompare(b.soi || ''));
  const list = toate.filter(x => SEM_UI.arata === 'stoc' ? !terminata(x) : anVizibil(anAgr(x, 'seminte')) && (SEM_UI.arata === 'toate' || terminata(x)));
  const costAn = S.seminte.filter(x => anAgr(x, 'seminte') === an).reduce((a, x) => a + nr(x.pret), 0);
  return `<h2>Semințe</h2>
  <div class="grid">
    <div class="kpi"><div class="l">Pachete în stoc</div><div class="v">${S.seminte.filter(x => !terminata(x)).length}</div></div>
    <div class="kpi"><div class="l">Semințe pentru anul agricol ${an}</div><div class="v neg">${lei(costAn)}</div></div>
  </div>
  <div class="actions"><button data-sem="nou">+ Semințe cumpărate</button></div>
  <div class="seg">${[['stoc', 'În stoc'], ['gata', 'Terminate'], ['toate', 'Toate']].map(([k, l]) => `<button data-sem-seg="${k}" class="${SEM_UI.arata === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="card">${list.length ? list.map(rowSamanta).join('') : '<div class="empty">Nimic aici. Apasă „+ Semințe cumpărate”.</div>'}</div>`;
};

function rowSamanta(x) {
  const r = ramase(x), g = germSamanta(x), n = loturiDinSamanta(x.id).length;
  return `<div class="row click" data-sem-edit="${x.id}">
    <div class="main"><div class="t">${esc(x.produs)}${x.soi ? ' <span style="font-weight:400">' + esc(x.soi) + '</span>' : ''}</div>
      <div class="s">${[x.producator, x.lot && 'lot ' + x.lot, x.furnizor && 'de la ' + x.furnizor, x.dataCumparare && 'cumpărat ' + dataRo(x.dataCumparare), anAgr(x, 'seminte') !== (x.dataCumparare || '').slice(0, 4) && 'pentru ' + anAgr(x, 'seminte')].filter(Boolean).map(esc).join(' · ')}</div>
      <div class="s">${x.cantitate !== '' && x.cantitate != null ? num(nr(x.cantitate), 0) + ' ' + esc(x.unitate || '') : ''}${r !== null ? ` · <b>${num(Math.max(r, 0), 0)} rămase</b>` : ''}${n ? ` · ${n} ${n === 1 ? 'lot semănat' : 'loturi semănate'}` : ''}
        ${g !== null ? `<span class="chip ${g < 70 ? 'r' : g < 85 ? 'g' : ''}">germinație ${num(g, 0)}%</span>` : ''}
        ${x.valabil ? `<span class="chip ${expirata(x) ? 'r' : ''}">${expirata(x) ? 'expirate ' : 'valabile până '}${dataRo(x.valabil)}</span>` : ''}</div></div>
    <div style="text-align:right"><div class="t">${nr(x.pret) ? lei(nr(x.pret)) : ''}</div>
      <button class="mini sec" data-sem-seamana="${x.id}" title="Lot nou de răsaduri din aceste semințe">🌱 Seamănă</button></div></div>`;
}

async function editSamanta(x = {}) {
  const res = await formular(x.id ? 'Modifică semințele' : 'Semințe cumpărate', [
    [{ k: 'produs', label: 'Legumă', req: true, ph: 'ex. Roșii', list: PRODUSE }, { k: 'soi', label: 'Soi', ph: 'ex. Inimă de bou' }],
    [{ k: 'producator', label: 'Producător', ph: 'ex. Agrosel' }, { k: 'lot', label: 'Lot / nr. plic', ph: 'de pe plic' }],
    [{ k: 'cantitate', label: 'Cantitate', type: 'number' }, { k: 'unitate', label: 'Unitate', type: 'select', options: UNITATI_SEM }],
    [{ k: 'dataCumparare', label: 'Data cumpărării', type: 'date', req: true }, { k: 'pret', label: 'Preț de achiziție (lei)', type: 'number' }],
    { ...campAnAgricol(x.id ? anAgr(x, 'seminte') : ''), label: 'Pentru anul agricol' },
    [{ k: 'furnizor', label: 'De unde', ph: 'ex. magazin, online' }, { k: 'valabil', label: 'Valabile până la', type: 'date' }],
    { k: 'terminat', label: 'Stare', type: 'select', options: [['', 'În stoc'], ['da', 'Terminate / aruncate']] },
    { k: 'note', label: 'Note', type: 'textarea' },
  ], { dataCumparare: azi(), unitate: 'semințe', ...x, anAgricol: x.id ? anAgr(x, 'seminte') : (x.anAgricol || anAgricolCurent()) }, { sterge: !!x.id, inca: !x.id });
  if (!res) return;
  const legata = x.id && S.tranzactii.find(t => t.semintaId === x.id);
  if (res._sterge) {
    if (loturiDinSamanta(x.id).length && !confirm('Din aceste semințe ai loturi de răsaduri. Loturile rămân, doar legătura se pierde. Continui?')) return;
    await remove('seminte', x.id); if (legata) await remove('tranzactii', legata.id);
    toast('Șters'); return render();
  }
  const inca = res._inca; delete res._inca;
  const salvat = await save('seminte', { ...x, ...res });
  // Prețul intră automat la cheltuieli (Semințe și răsaduri). Se actualizează sau se șterge împreună cu semințele.
  if (nr(res.pret) > 0) await save('tranzactii', { ...(legata || {}), tip: 'cheltuială', semintaId: salvat.id, data: res.dataCumparare, anAgricol: res.anAgricol, suma: nr(res.pret),
    categorie: 'Semințe și răsaduri', produs: res.produs, parcelaId: legata?.parcelaId || '', descriere: 'Semințe ' + [res.produs, res.soi, res.producator].filter(Boolean).join(' ') });
  else if (legata) await remove('tranzactii', legata.id);
  toast(nr(res.pret) > 0 ? 'Salvat · trecut la cheltuieli' : 'Salvat'); render();
  if (inca) editSamanta({ dataCumparare: res.dataCumparare, anAgricol: res.anAgricol, furnizor: res.furnizor, unitate: res.unitate });
}

$('#view').addEventListener('click', e => {
  const el = e.target.closest('[data-sem],[data-sem-seg],[data-sem-edit],[data-sem-seamana]'); if (!el) return;
  const d = el.dataset;
  if (d.semSeamana) { e.stopPropagation(); const x = saminta(d.semSeamana); return editRasad({ seminteId: x.id, produs: x.produs, soi: x.soi }); }
  if (d.semSeg) { SEM_UI.arata = d.semSeg; return render(); }
  if (d.semEdit) return editSamanta(saminta(d.semEdit));
  if (d.sem === 'nou') return editSamanta();
});

// ---------- Tab „Culturi”: Semințe și Răsaduri ca sub-taburi ----------
const SUBTABURI = [['sezon', '📋 Pe an'], ['seminte', '🫘 Semințe'], ['rasaduri', '🌱 Răsaduri']];
const vedeRasaduri = () => tab === 'plante' && cfg('subCulturi', 'sezon') === 'rasaduri';
ECRANE.plante = function () {
  const sub = cfg('subCulturi', 'sezon');
  const continut = ECRANE[sub]().replace(/^\s*<h2>[^<]*<\/h2>/, '');
  return `<h2>Culturi</h2>
  <div class="seg">${SUBTABURI.map(([k, l]) => `<button data-sub="${k}" class="${sub === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  ${continut}`;
};
$('#view').addEventListener('click', async e => {
  const el = e.target.closest('[data-sub]'); if (!el) return;
  await setare('subCulturi', el.dataset.sub); render(); scrollTo(0, 0);
});
