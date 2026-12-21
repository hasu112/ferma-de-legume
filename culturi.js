'use strict';
/* Ferma de legume — Culturi pe an: înființezi cultura pentru un an (ex. Roșii 2026 în Solar 1),
   îi adaugi cheltuieli, venituri, lucrări și loturi de răsaduri, iar aplicația calculează statisticile. */

const anCultura = c => String(c.an || (c.dataPlantare || '').slice(0, 4) || azi().slice(0, 4));
const loturiCultura = id => S.rasaduri.filter(r => r.culturaId === id);
function aniCulturi() {
  const acum = +azi().slice(0, 4);
  return [...new Set([String(acum + 1), String(acum), ...S.culturi.map(anCultura), ...S.tranzactii.map(t => (t.data || '').slice(0, 4))])].filter(Boolean).sort().reverse();
}
const anCulturiAles = () => cfg('culturiAn', azi().slice(0, 4));

/** Toate cifrele unei culturi. Include costurile loturilor de răsaduri și partea de semințe folosită. */
function statsCultura(c) {
  const loturi = loturiCultura(c.id), lIds = new Set(loturi.map(r => r.id));
  const T = S.tranzactii.filter(t => t.culturaId === c.id || (t.rasadId && lIds.has(t.rasadId)));
  const L = S.lucrari.filter(l => l.culturaId === c.id);
  // semințe: prețul pachetului împărțit la câte semințe s-au folosit pentru loturile acestei culturi
  let seminte = 0;
  for (const r of loturi) {
    const p = typeof saminta === 'function' && saminta(r.seminteId);
    if (!p || !nr(p.pret) || T.some(t => t.semintaId === p.id)) continue;
    seminte += p.unitate === 'semințe' && nr(p.cantitate) ? nr(p.pret) * Math.min(1, nr(r.nrSemanate) / nr(p.cantitate)) : 0;
  }
  const v = sum(T.filter(t => t.tip === 'venit')), ch = sum(T.filter(t => t.tip === 'cheltuială')) + seminte;
  const kgRec = L.filter(l => l.tip === 'Recoltat').reduce((s, l) => s + nr(l.cantitateKg), 0);
  const kgVand = T.filter(t => t.tip === 'venit').reduce((s, t) => s + nr(t.cantitateKg), 0);
  const lv = Array(12).fill(0), lc = Array(12).fill(0), cat = {};
  T.forEach(t => {
    const m = +(t.data || '').slice(5, 7) - 1;
    if (m >= 0) (t.tip === 'venit' ? lv : lc)[m] += nr(t.suma);
    if (t.tip === 'cheltuială') cat[t.categorie] = (cat[t.categorie] || 0) + nr(t.suma);
  });
  if (seminte) cat['Semințe (partea folosită)'] = (cat['Semințe (partea folosită)'] || 0) + seminte;
  return { T, L, loturi, v, ch, profit: v - ch, seminte, kgRec, kgVand, kg: kgRec || kgVand, m2: suprafataCultura(c), lv, lc, cat };
}

ECRANE.sezon = function () {
  const ani = aniCulturi(); let an = anCulturiAles(); if (!ani.includes(an)) an = ani[1] || ani[0];
  const cs = S.culturi.filter(c => anCultura(c) === an).sort((a, b) => (a.nume || '').localeCompare(b.nume || ''));
  const st = cs.map(c => [c, statsCultura(c)]);
  const V = st.reduce((s, [, x]) => s + x.v, 0), C = st.reduce((s, [, x]) => s + x.ch, 0);
  const T = S.tranzactii.filter(t => (t.data || '').startsWith(an));
  const generale = sum(T.filter(t => t.tip === 'cheltuială' && !t.culturaId && !t.rasadId));
  return `<h2>Culturi</h2>
  <div class="filters"><select id="fAnCult">${opts(ani, an)}</select></div>
  <div class="actions"><button data-cu="nou">+ Înființează cultura</button>${S.culturi.some(c => anCultura(c) === String(+an - 1)) ? `<button class="sec" data-cu="copiaza">Copiază culturile din ${+an - 1}</button>` : ''}</div>
  ${deMutat(String(+an - 1)).length ? `<div class="card">Ai ${deMutat(String(+an - 1)).length} înregistrări cu data din ${+an - 1}. Dacă unele sunt de fapt din ${an}:
    <div class="actions" style="margin-top:8px"><button class="sec" data-cu="muta">Mută din ${+an - 1} în ${an}</button></div></div>` : ''}
  ${cs.length && potrivireCulturi(an).length ? `<div class="card"><b>${potrivireCulturi(an).length} înregistrări din ${an}</b> (bani, loturi de răsaduri) nu sunt legate de nicio cultură, dar se potrivesc după legumă și parcelă.
    <div class="actions" style="margin-top:8px"><button data-cu="leaga">Leagă-le de culturi</button></div></div>` : ''}
  ${cs.length ? `<div class="grid">
    <div class="kpi"><div class="l">Venituri culturi ${an}</div><div class="v pos">${lei(V)}</div></div>
    <div class="kpi"><div class="l">Cheltuieli culturi ${an}</div><div class="v neg">${lei(C)}</div></div>
    <div class="kpi"><div class="l">Profit culturi ${an}</div><div class="v ${V - C >= 0 ? 'pos' : 'neg'}">${lei(V - C)}</div></div>
    <div class="kpi"><div class="l">Cheltuieli generale ${an}</div><div class="v neg">${lei(generale)}</div><div class="l">nelegate de o cultură</div></div>
  </div>` : ''}
  <div class="card">${cs.length ? st.map(([c, x]) => `<div class="row click" data-det-c="${c.id}"><div class="main">
      <div class="t">${esc(c.nume)}${c.soi ? ' <span style="font-weight:400">' + esc(c.soi) + '</span>' : ''}${c.status === 'încheiată' ? ' <span class="chip g">încheiată</span>' : ''}</div>
      <div class="s">${esc(numeParcela(c.parcelaId))}${x.m2 ? ' · ' + num(x.m2, 0) + ' m²' : ''}${c.nrPlante ? ' · ' + num(nr(c.nrPlante), 0) + ' plante' : ''}</div>
      <div class="s">${lei(x.v)} venit · ${lei(x.ch)} cheltuieli${x.kg ? ' · ' + num(x.kg, 0) + ' kg' : ''}</div></div>
      <div class="amt ${x.profit >= 0 ? 'pos' : 'neg'}">${lei(x.profit)}</div></div>`).join('')
    : `<div class="empty">Nicio cultură în ${an}. Apasă „+ Înființează cultura” (ex. Roșii Inimă de bou în Solar 1).</div>`}</div>
  ${cs.length > 1 ? `<div class="card"><h3 style="margin-top:0">Comparație ${an}</h3><div style="overflow-x:auto"><table>
    <tr><th>Cultura</th><th class="n">Profit</th><th class="n">lei/m²</th><th class="n">kg</th><th class="n">kg/m²</th><th class="n">Cost/kg</th></tr>
    ${st.sort((a, b) => b[1].profit - a[1].profit).map(([c, x]) => `<tr><td>${esc(c.nume)} ${esc(c.soi || '')}</td><td class="n ${x.profit >= 0 ? 'pos' : 'neg'}">${lei(x.profit)}</td>
      <td class="n">${x.m2 ? num(x.profit / x.m2, 1) : '–'}</td><td class="n">${x.kg ? num(x.kg, 0) : '–'}</td><td class="n">${x.m2 && x.kg ? num(x.kg / x.m2, 1) : '–'}</td><td class="n">${x.kg ? lei(x.ch / x.kg) : '–'}</td></tr>`).join('')}
  </table></div></div>` : ''}`;
};

/** Fișa culturii: statistici + tot ce ține de ea în anul respectiv. */
async function detaliuCultura(id) {
  const c = cultura(id); if (!c) return;
  const x = statsCultura(c), an = anCultura(c);
  const catArr = Object.entries(x.cat).sort((a, b) => b[1] - a[1]), maxCat = catArr[0]?.[1] || 1;
  const rand = (l, v) => v ? `<div class="kpi" style="background:var(--fond)"><div class="l">${l}</div><div class="v" style="font-size:18px">${v}</div></div>` : '';
  const dlg = $('#dlg'), form = $('#dlgForm');
  form.innerHTML = `<h2>${esc(c.nume)} ${esc(c.soi || '')} · ${an}</h2>
    <div class="s" style="color:var(--gri)">${esc(numeParcela(c.parcelaId))}${x.m2 ? ' · ' + num(x.m2, 0) + ' m²' : ''}${c.nrPlante ? ' · ' + num(nr(c.nrPlante), 0) + ' plante' : ''} · <span class="chip ${c.status === 'încheiată' ? 'g' : ''}">${esc(c.status || 'activă')}</span>
      ${c.dataPlantare ? '<br>Plantat ' + dataRo(c.dataPlantare) : ''}${c.dataRecolta ? ' · recoltare estimată ' + dataRo(c.dataRecolta) : ''}</div>
    <div class="actions" style="margin-top:10px"><button type="button" class="mini" data-a="ch">+ Cheltuială</button><button type="button" class="mini" data-a="ve">+ Venit</button>
      <button type="button" class="mini sec" data-a="lucr">+ Lucrare / recoltă</button><button type="button" class="mini sec" data-a="lot">+ Lot răsaduri</button></div>
    <div class="grid" style="margin-top:8px">
      <div class="kpi" style="background:var(--fond)"><div class="l">Venituri</div><div class="v pos" style="font-size:18px">${lei(x.v)}</div></div>
      <div class="kpi" style="background:var(--fond)"><div class="l">Cheltuieli</div><div class="v neg" style="font-size:18px">${lei(x.ch)}</div></div>
      <div class="kpi" style="background:var(--fond)"><div class="l">Profit</div><div class="v ${x.profit >= 0 ? 'pos' : 'neg'}" style="font-size:18px">${lei(x.profit)}</div></div>
      ${rand('Recoltat', x.kgRec ? num(x.kgRec, 0) + ' kg' : '')}${rand('Vândut', x.kgVand ? num(x.kgVand, 0) + ' kg' : '')}
      ${rand('Profit / m²', x.m2 && (x.v || x.ch) ? lei(x.profit / x.m2) : '')}${rand('Producție / m²', x.m2 && x.kg ? num(x.kg / x.m2, 1) + ' kg' : '')}
      ${rand('Cost / kg', x.kg && x.ch ? lei(x.ch / x.kg) : '')}${rand('Preț mediu vânzare', x.kgVand ? lei(x.v / x.kgVand) + '/kg' : '')}
      ${rand('Profit / plantă', nr(c.nrPlante) && (x.v || x.ch) ? lei(x.profit / nr(c.nrPlante)) : '')}
    </div>
    ${x.v || x.ch ? `<h3>Pe luni</h3>${graficLuni(x.lv, x.lc)}<div class="legend"><span><i style="background:var(--verde)"></i>Venituri</span><span><i style="background:var(--rosu)"></i>Cheltuieli</span></div>` : ''}
    ${catArr.length ? `<h3>Cheltuieli pe categorii</h3>${catArr.map(([k, v]) => `<div class="hbar"><span class="n" title="${esc(k)}">${esc(k)}</span><span class="b"><i class="r" style="width:${(v / maxCat * 100).toFixed(1)}%"></i></span><span class="v">${lei(v)}</span></div>`).join('')}` : ''}
    ${c.note ? `<p>${esc(c.note)}</p>` : ''}
    ${x.loturi.length ? `<h3>Loturi de răsaduri (${x.loturi.length})</h3>${x.loturi.map(r => `<div class="row click" data-a-lot="${r.id}"><div class="main"><div class="t">${esc(r.produs)} ${esc(r.soi || '')}</div>
      <div class="s">semănat ${dataRo(r.dataSemanat)} · ${num(nr(r.nrSemanate), 0)} semințe${germ(r) !== null ? ' · germinație ' + num(germ(r), 0) + '%' : ''}</div></div></div>`).join('')}` : ''}
    <h3>Bani (${x.T.length})</h3>${x.T.length ? [...x.T].sort(byDateDesc).map(rowTranz).join('') : '<div class="empty">Nimic încă. Apasă „+ Cheltuială” sau „+ Venit”.</div>'}
    <h3>Lucrări (${x.L.length})</h3>${x.L.length ? [...x.L].sort(byDateDesc).map(rowLucr).join('') : '<div class="empty">Nicio lucrare.</div>'}
    <div class="dlg-actions"><button type="button" class="sec left" data-a="edit">Modifică cultura</button><button type="button" data-a="close">Închide</button></div>`;
  form.onsubmit = e => e.preventDefault(); form.oninput = null; form.onchange = null; dlg.onclose = null;
  const apoi = async p => { await p; if (cultura(id)) detaliuCultura(id); };
  const baza = { culturaId: id, parcelaId: c.parcelaId, produs: c.nume, data: an === azi().slice(0, 4) ? azi() : an + '-' + azi().slice(5) };
  form.onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a, r = e.target.closest('[data-edit-l],[data-edit-t],[data-a-lot]');
    if (a === 'close') return dlg.close();
    if (r?.dataset.aLot) return detaliuRasad(r.dataset.aLot);
    if (!a && !r) return;
    dlg.close();
    if (a === 'edit') apoi(editCultura(c));
    else if (a === 'ch') apoi(editTranzactie({ ...baza, tip: 'cheltuială' }));
    else if (a === 've') apoi(editTranzactie({ ...baza, tip: 'venit' }));
    else if (a === 'lucr') apoi(editLucrare({ culturaId: id, data: baza.data }));
    else if (a === 'lot') editRasad({ culturaId: id, produs: c.nume, soi: c.soi || '' });
    else if (r.dataset.editL) apoi(editLucrare(S.lucrari.find(y => y.id === r.dataset.editL)));
    else apoi(editTranzactie(S.tranzactii.find(y => y.id === r.dataset.editT)));
  };
  incarcaPoze(form);
  if (!dlg.open) dlg.showModal();
}

/** Ce se poate lega automat de culturile anului: bani și loturi de răsaduri fără cultură, după legumă (și parcelă / soi). */
function potrivireCulturi(an) {
  const cs = S.culturi.filter(c => anCultura(c) === an), g = [];
  const alege = (lista) => lista.length === 1 ? lista[0] : null;
  for (const t of S.tranzactii) {
    if (t.culturaId || t.rasadId || t.semintaId || !(t.data || '').startsWith(an) || !t.produs) continue;
    const dupaProdus = cs.filter(c => fara(c.nume) === fara(t.produs));
    const c = alege(t.parcelaId ? dupaProdus.filter(c => c.parcelaId === t.parcelaId) : dupaProdus);
    if (c) g.push(['tranzactii', t, c]);
  }
  for (const r of S.rasaduri) {
    if (r.culturaId) continue;
    const ok = cs.filter(c => fara(c.nume) === fara(r.produs));
    const c = alege(ok.filter(c => fara(c.soi) === fara(r.soi))) || alege(ok);
    if (c) g.push(['rasaduri', r, c]);
  }
  return g;
}
async function leagaAutomat(an) {
  const g = potrivireCulturi(an);
  if (!g.length) return alert('Nu am găsit nimic de legat. Banii se leagă după produs (ex. „Roșii”) și parcelă, iar loturile după legumă și soi.');
  const nt = g.filter(x => x[0] === 'tranzactii').length;
  if (!confirm(`Leg de culturile din ${an}: ${nt} cheltuieli/venituri și ${g.length - nt} loturi de răsaduri, după legumă și parcelă. Le poți schimba oricând din fiecare înregistrare. Continui?`)) return;
  for (const [store, o, c] of g) await save(store, { ...o, culturaId: c.id, ...(store === 'tranzactii' && !o.parcelaId ? { parcelaId: c.parcelaId } : {}) });
  toast(`${g.length} înregistrări legate`); render();
}

// ---------- Mutare înregistrări dintr-un an în altul (ex. trecute din greșeală pe 2025) ----------
const anNou = (d, din, spre) => {
  if (!d || !d.startsWith(din)) return d;
  const r = spre + d.slice(4);
  return r.endsWith('-02-29') && +spre % 4 ? spre + '-02-28' : r;
};
function deMutat(din) {
  const e = d => (d || '').startsWith(din);
  return [
    ...S.culturi.filter(c => anCultura(c) === din).map(o => ['culturi', o, '🌿 Cultură', `${o.nume} ${o.soi || ''} · ${numeParcela(o.parcelaId)}`]),
    ...S.seminte.filter(o => e(o.dataCumparare)).map(o => ['seminte', o, '🫘 Semințe', `${dataRo(o.dataCumparare)} · ${o.produs} ${o.soi || ''}${nr(o.pret) ? ' · ' + lei(nr(o.pret)) : ''}`]),
    ...S.rasaduri.filter(o => e(o.dataSemanat)).map(o => ['rasaduri', o, '🌱 Răsaduri', `${dataRo(o.dataSemanat)} · ${o.produs} ${o.soi || ''}`]),
    ...S.tranzactii.filter(o => e(o.data) && !o.semintaId && !o.rasadId && !o.lucrareId).sort(byDateDesc).map(o => ['tranzactii', o, o.tip === 'venit' ? '💰 Venit' : '💸 Cheltuială', `${dataRo(o.data)} · ${o.categorie}${o.descriere ? ' – ' + o.descriere : ''} · ${lei(nr(o.suma))}`]),
    ...S.lucrari.filter(o => e(o.data)).map(o => ['lucrari', o, '🛠 Lucrare', `${dataRo(o.data)} · ${o.tip}`]),
  ];
}
function mutaAnDialog(din, spre) {
  const l = deMutat(din); if (!l.length) return toast(`Nu sunt înregistrări în ${din}`);
  const dlg = $('#dlg'), form = $('#dlgForm');
  form.innerHTML = `<h2>Mută din ${din} în ${spre}</h2>
    <p class="s" style="color:var(--gri)">Bifează ce e de fapt din ${spre}. Se schimbă doar anul: ziua și luna rămân. Cheltuielile legate (prețul semințelor, costul loturilor și al lucrărilor) se mută împreună cu ele.</p>
    <div class="actions"><button type="button" class="mini sec" data-a="tot">Bifează tot</button><button type="button" class="mini sec" data-a="nimic">Debifează tot</button></div>
    <div style="max-height:50vh;overflow:auto">${l.map(([st, o, tip, txt], i) => `<label class="row" style="gap:10px;cursor:pointer"><input type="checkbox" data-i="${i}" checked style="width:20px;height:20px;flex:none">
      <div class="main"><div class="t" style="font-size:13px">${tip}</div><div class="s">${esc(txt)}</div></div></label>`).join('')}</div>
    <div class="dlg-actions"><button type="button" class="sec" data-a="close">Renunță</button><button type="button" data-a="muta">Mută bifatele</button></div>`;
  form.onsubmit = e => e.preventDefault(); form.oninput = null; form.onchange = null; dlg.onclose = null;
  form.onclick = async e => {
    const a = e.target.dataset.a; if (!a) return;
    const boxes = [...form.querySelectorAll('[data-i]')];
    if (a === 'tot' || a === 'nimic') return boxes.forEach(b => b.checked = a === 'tot');
    if (a === 'close') return dlg.close();
    const alese = boxes.filter(b => b.checked).map(b => l[+b.dataset.i]);
    if (!alese.length) return;
    if (!confirm(`Mut ${alese.length} înregistrări din ${din} în ${spre}?`)) return;
    dlg.close();
    const n = await mutaAn(alese, din, spre);
    await setare('culturiAn', spre); toast(`${n} înregistrări mutate în ${spre}`); render();
  };
  dlg.showModal();
}
async function mutaAn(alese, din, spre) {
  const m = d => anNou(d, din, spre); let n = 0;
  const legate = async (camp, id) => { for (const t of S.tranzactii.filter(t => t[camp] === id && (t.data || '').startsWith(din))) { await save('tranzactii', { ...t, data: m(t.data) }); n++; } };
  for (const [st, o] of alese) {
    if (st === 'culturi') await save('culturi', { ...o, an: spre, dataPlantare: m(o.dataPlantare), dataRecolta: m(o.dataRecolta) });
    if (st === 'seminte') { await save('seminte', { ...o, dataCumparare: m(o.dataCumparare) }); await legate('semintaId', o.id); }
    if (st === 'rasaduri') {
      await save('rasaduri', { ...o, dataSemanat: m(o.dataSemanat), dataRasarire: m(o.dataRasarire),
        jurnal: (o.jurnal || []).map(j => ({ ...j, data: m(j.data) })), poze: (o.poze || []).map(p => ({ ...p, data: m(p.data) })) });
      await legate('rasadId', o.id);
    }
    if (st === 'tranzactii') await save('tranzactii', { ...o, data: m(o.data) });
    if (st === 'lucrari') { await save('lucrari', { ...o, data: m(o.data) }); await legate('lucrareId', o.id); }
    n++;
  }
  return n;
}

/** Culturile anului trecut, refăcute pentru anul ales (fără bani și lucrări). */
async function copiazaCulturi(an) {
  const vechi = S.culturi.filter(c => anCultura(c) === String(+an - 1));
  if (!confirm(`Creez în ${an} aceleași ${vechi.length} culturi ca în ${+an - 1} (aceeași legumă, soi, parcelă, suprafață)? Banii și lucrările nu se copiază.`)) return;
  for (const c of vechi) await save('culturi', { nume: c.nume, soi: c.soi || '', parcelaId: c.parcelaId, suprafata: c.suprafata || '', nrPlante: c.nrPlante || '', an, status: 'activă', dataPlantare: '', dataRecolta: '', note: '' });
  toast(`${vechi.length} culturi create pentru ${an}`); render();
}

$('#view').addEventListener('click', e => {
  const el = e.target.closest('[data-cu]'); if (!el) return;
  if (el.dataset.cu === 'nou') editCultura({ an: anCulturiAles() }).then(async () => {
    // după înființare, arată anul culturii noi
    const ultima = [...S.culturi].sort((a, b) => (b.modificat || '').localeCompare(a.modificat || ''))[0];
    if (ultima && anCultura(ultima) !== anCulturiAles()) { await setare('culturiAn', anCultura(ultima)); render(); }
  });
  if (el.dataset.cu === 'muta') mutaAnDialog(String(+anCulturiAles() - 1), anCulturiAles());
  if (el.dataset.cu === 'leaga') leagaAutomat(anCulturiAles());
  if (el.dataset.cu === 'copiaza') copiazaCulturi(anCulturiAles());
});
$('#view').addEventListener('change', async e => { if (e.target.id === 'fAnCult') { await setare('culturiAn', e.target.value); render(); } });
