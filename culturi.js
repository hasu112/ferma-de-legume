'use strict';
/* Ferma de legume — Culturi pe an: înființezi cultura pentru un an (ex. Roșii 2026 în Solar 1),
   îi adaugi cheltuieli, venituri, lucrări și loturi de răsaduri, iar aplicația calculează statisticile. */

const anCultura = c => String(c.an || (c.dataPlantare || '').slice(0, 4) || azi().slice(0, 4));
const loturiCultura = id => S.rasaduri.filter(r => r.culturaId === id);
// Anii agricoli: cei deschiși cu „Deschide anul agricol” și cei care au deja date.
function aniCulturi() {
  const ani = new Set([...S.ani.map(a => a.id), ...S.culturi.map(anCultura), ...S.tranzactii.map(t => anAgr(t)),
    ...S.seminte.map(x => anAgr(x, 'seminte')), ...S.rasaduri.map(x => anAgr(x, 'rasaduri')), ...S.lucrari.map(x => anAgr(x, 'lucrari'))].filter(a => /^\d{4}$/.test(a)));
  if (!ani.size) ani.add(azi().slice(0, 4));
  return [...ani].sort().reverse();
}
async function deschideAnNou() {
  const an = String(+aniCulturi()[0] + 1);
  if (!confirm(`Deschizi anul agricol ${an}?\n\nÎn Bani, Semințe și Răsaduri vei vedea doar ${an}. Anii anteriori rămân în Statistici și aici, în Culturi → Pe an, de unde îi poți redeschide.`)) return;
  for (const a of S.ani.filter(a => a.redeschis)) await save('ani', { ...a, redeschis: false });
  await save('ani', { ...(S.ani.find(a => a.id === an) || { id: an }), inchis: false, deschisLa: new Date().toISOString() });
  await setare('culturiAn', an); toast(`Anul agricol ${an} e deschis`); render();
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
  const ani = aniCulturi(); let an = anCulturiAles(); if (!ani.includes(an)) an = ani.includes(azi().slice(0, 4)) ? azi().slice(0, 4) : ani[0];
  const cs = S.culturi.filter(c => anCultura(c) === an).sort((a, b) => (a.nume || '').localeCompare(b.nume || ''));
  const st = cs.map(c => [c, statsCultura(c)]);
  const V = st.reduce((s, [, x]) => s + x.v, 0), C = st.reduce((s, [, x]) => s + x.ch, 0);
  const T = S.tranzactii.filter(t => anAgr(t) === an);
  const generale = sum(T.filter(t => t.tip === 'cheltuială' && !t.culturaId && !t.rasadId));
  return `<h2>Culturi</h2>
  <div class="filters"><select id="fAnCult">${opts(ani, an)}</select></div>
  ${!anInchis(an) && !anVizibil(an) ? `<div class="card" style="border:2px solid var(--verde)"><b>🗄 Anul ${an} e arhivat:</b> nu mai apare în Bani, Semințe și Răsaduri, doar în Statistici și aici.
    ${eAdmin() ? `<div class="actions" style="margin-top:8px"><button class="sec" data-cu="redeschide">Redeschide anul ${an}</button></div>` : ''}</div>` : ''}
  ${anInchis(an) ? `<div class="card" style="border:2px solid var(--verde)"><b>🔒 Anul ${an} este închis.</b> Poți vedea tot, dar nu mai poți adăuga sau modifica nimic în ${an}.
    ${eAdmin() ? `<div class="actions" style="margin-top:8px"><button class="sec" data-cu="redeschide">Redeschide anul ${an}</button></div>` : ''}</div>` : ''}
  <div class="actions">${anInchis(an) ? '' : '<button data-cu="nou">+ Înființează cultura</button>'}${S.culturi.some(c => anCultura(c) === String(+an - 1)) ? `<button class="sec" data-cu="copiaza">Copiază culturile din ${+an - 1}</button>` : ''}</div>
  ${eAdmin() && deReparat().length ? `<div class="card" style="border:2px solid var(--rosu)"><b>Datele unor înregistrări au fost schimbate din 2025 în 2026.</b> Le pun înapoi cu data reală, socotite la anul agricol 2026.
    <div class="actions" style="margin-top:8px"><button data-cu="repara">Pune înapoi datele reale</button><button class="sec" data-cu="nu-repara">Nu e cazul</button></div></div>` : ''}
  ${eAdmin() && !anInchis(an) && deAtribuit(String(+an - 1)).length ? `<div class="card">Ai ${deAtribuit(String(+an - 1)).length} înregistrări din ${+an - 1}. Ce ai cumpărat sau făcut atunci pentru sezonul ${an} poți trece la anul agricol ${an}, fără să schimbi datele.
    <div class="actions" style="margin-top:8px"><button class="sec" data-cu="muta">Trece la anul agricol ${an}</button></div></div>` : ''}
  ${!anInchis(an) && cs.length && potrivireCulturi(an).length ? `<div class="card"><b>${potrivireCulturi(an).length} înregistrări din ${an}</b> (bani, loturi de răsaduri) nu sunt legate de nicio cultură, dar se potrivesc după legumă și parcelă.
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
  </table></div></div>` : ''}
  ${!eAdmin() ? `<div class="s" style="color:var(--gri);margin-top:24px">Doar adminul fermei deschide și închide anii agricoli.</div>` : `<div class="actions" style="margin-top:24px;padding-top:12px;border-top:1px solid var(--linie)">
    <button class="sec" data-cu="an-nou">📅 Deschide anul agricol ${+ani[0] + 1}</button>
    ${!anInchis(an) && an <= azi().slice(0, 4) ? `<button class="sec" data-cu="inchide">🔒 Închide anul ${an}</button>` : ''}</div>`}`;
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
    ${anInchis(an) ? `<div class="s" style="margin-top:8px">🔒 Anul ${an} este închis.</div>` : ''}
    <div class="actions${anInchis(an) ? ' hidden' : ''}" style="margin-top:10px"><button type="button" class="mini" data-a="ch">+ Cheltuială</button><button type="button" class="mini" data-a="ve">+ Venit</button>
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
    if (t.culturaId || t.rasadId || t.semintaId || anAgr(t) !== an || !t.produs) continue;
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

// ---------- Anul agricol: înregistrări cu data dintr-un an, folosite în anul următor (ex. semințe cumpărate în dec 2025 pentru 2026) ----------
function deAtribuit(din) {
  const e = (o, st) => anAgr(o, st) === din;
  return [
    ...S.culturi.filter(o => e(o, 'culturi')).map(o => ['culturi', o, '🌿 Cultură', `${o.nume} ${o.soi || ''} · ${numeParcela(o.parcelaId)}`]),
    ...S.seminte.filter(o => e(o, 'seminte')).map(o => ['seminte', o, '🫘 Semințe', `${dataRo(o.dataCumparare)} · ${o.produs} ${o.soi || ''}${nr(o.pret) ? ' · ' + lei(nr(o.pret)) : ''}`]),
    ...S.rasaduri.filter(o => e(o, 'rasaduri')).map(o => ['rasaduri', o, '🌱 Răsaduri', `${dataRo(o.dataSemanat)} · ${o.produs} ${o.soi || ''}`]),
    ...S.tranzactii.filter(o => e(o) && !o.semintaId && !o.rasadId && !o.lucrareId).sort(byDateDesc).map(o => ['tranzactii', o, o.tip === 'venit' ? '💰 Venit' : '💸 Cheltuială', `${dataRo(o.data)} · ${o.categorie}${o.descriere ? ' – ' + o.descriere : ''} · ${lei(nr(o.suma))}`]),
    ...S.lucrari.filter(o => e(o, 'lucrari')).map(o => ['lucrari', o, '🛠 Lucrare', `${dataRo(o.data)} · ${o.tip}`]),
  ];
}
/** Dialog cu bife. lista = [[store, obj, tip, text, bifat?]] */
function dialogBife(titlu, explicatie, lista, buton, laConfirmare) {
  const dlg = $('#dlg'), form = $('#dlgForm');
  form.innerHTML = `<h2>${titlu}</h2><p class="s" style="color:var(--gri)">${explicatie}</p>
    <div class="actions"><button type="button" class="mini sec" data-a="tot">Bifează tot</button><button type="button" class="mini sec" data-a="nimic">Debifează tot</button></div>
    <div style="max-height:50vh;overflow:auto">${lista.map(([st, o, tip, txt, bif], i) => `<label class="row" style="gap:10px;cursor:pointer"><input type="checkbox" data-i="${i}" ${bif === false ? '' : 'checked'} style="width:20px;height:20px;flex:none">
      <div class="main"><div class="t" style="font-size:13px">${tip}</div><div class="s">${esc(txt)}</div></div></label>`).join('')}</div>
    <div class="dlg-actions"><button type="button" class="sec" data-a="close">Renunță</button><button type="button" data-a="ok">${buton}</button></div>`;
  form.onsubmit = e => e.preventDefault(); form.oninput = null; form.onchange = null; dlg.onclose = null;
  form.onclick = async e => {
    const a = e.target.dataset.a; if (!a) return;
    const boxes = [...form.querySelectorAll('[data-i]')];
    if (a === 'tot' || a === 'nimic') return boxes.forEach(b => b.checked = a === 'tot');
    if (a === 'close') return dlg.close();
    const alese = boxes.filter(b => b.checked).map(b => lista[+b.dataset.i]);
    if (!alese.length) return;
    dlg.close(); await laConfirmare(alese); render();
  };
  dlg.showModal();
}
function atribuieDialog(din, spre) {
  const l = deAtribuit(din); if (!l.length) return toast(`Nu sunt înregistrări în ${din}`);
  dialogBife(`Din ${din} la anul agricol ${spre}`, `Bifează ce ai cumpărat sau făcut în ${din} pentru sezonul ${spre} (de ex. semințe luate în decembrie). <b>Datele rămân neschimbate</b>; se schimbă doar anul agricol în care se socotesc.`,
    l, `Trec la ${spre}`, async alese => {
      const legate = async (camp, id) => { for (const t of S.tranzactii.filter(t => t[camp] === id)) await save('tranzactii', { ...t, anAgricol: spre }); };
      for (const [st, o] of alese) {
        await save(st, st === 'culturi' ? { ...o, an: spre } : { ...o, anAgricol: spre });
        if (st === 'seminte') await legate('semintaId', o.id);
        if (st === 'rasaduri') await legate('rasadId', o.id);
        if (st === 'lucrari') await legate('lucrareId', o.id);
      }
      await setare('culturiAn', spre); toast(`${alese.length} înregistrări trecute la anul agricol ${spre}`);
    });
}

// ---------- Reparație: unealta veche „Mută din 2025 în 2026” schimba datele cu un an. Le punem înapoi. ----------
const MUTARE_DE_LA = '2026-12-21T14:08:00Z';
function deReparat() {
  if (cfg('reparatMutare', false)) return [];
  const c = [];
  for (const st of ['seminte', 'rasaduri', 'tranzactii', 'lucrari'])
    for (const o of S[st]) if (!o.anAgricol && (o.modificat || '') >= MUTARE_DE_LA && (o[DATA_CAMP[st]] || '').startsWith('2026')) c.push([st, o]);
  // cele salvate în aceeași secundă (în grup) sunt aproape sigur din mutare
  const t = c.map(([, o]) => Date.parse(o.modificat));
  return c.map(([st, o], i) => {
    const grup = t.some((x, j) => j !== i && Math.abs(x - t[i]) < 5000);
    const d = o[DATA_CAMP[st]];
    const nume = st === 'tranzactii' ? `${o.categorie}${o.descriere ? ' – ' + o.descriere : ''} · ${lei(nr(o.suma))}` : st === 'lucrari' ? o.tip : `${o.produs} ${o.soi || ''}`;
    return [st, o, { seminte: '🫘 Semințe', rasaduri: '🌱 Răsaduri', tranzactii: '💸 Bani', lucrari: '🛠 Lucrare' }[st], `${dataRo(d)} → ${dataRo(anNou(d, '2026', '2025'))} · ${nume}`, grup];
  });
}
const anNou = (d, din, spre) => {
  if (!d || !d.startsWith(din)) return d;
  const r = spre + d.slice(4);
  return r.endsWith('-02-29') && +spre % 4 ? spre + '-02-28' : r;
};
function reparaDialog() {
  const l = deReparat(); if (!l.length) return;
  dialogBife('Pune înapoi datele reale', 'Acestea par mutate de unealta de mai devreme (data a fost schimbată din 2025 în 2026). Cele bifate primesc înapoi data reală din 2025 și rămân socotite la <b>anul agricol 2026</b>. Debifează ce ai introdus tu cu data corectă.',
    l, 'Repară bifatele', async alese => {
      const m = d => anNou(d, '2026', '2025');
      for (const [st, o] of alese) {
        const n = { ...o, anAgricol: '2026', [DATA_CAMP[st]]: m(o[DATA_CAMP[st]]) };
        if (st === 'rasaduri') Object.assign(n, { dataRasarire: m(o.dataRasarire), jurnal: (o.jurnal || []).map(j => ({ ...j, data: m(j.data) })), poze: (o.poze || []).map(p => ({ ...p, data: m(p.data) })) });
        await save(st, n);
      }
      await setare('reparatMutare', true); toast(`${alese.length} date puse înapoi`);
    });
}

async function inchideAn(an) {
  const cs = S.culturi.filter(c => anCultura(c) === an), T = S.tranzactii.filter(t => anAgr(t) === an);
  const V = sum(T.filter(t => t.tip === 'venit')), C = sum(T.filter(t => t.tip === 'cheltuială'));
  if (!confirm(`Închizi anul ${an}?\n\n${cs.length} culturi · venituri ${lei(V)} · cheltuieli ${lei(C)} · profit ${lei(V - C)}\n\nDupă închidere nu mai poți adăuga, modifica sau șterge nimic din ${an} (bani, lucrări, semințe, răsaduri, culturi). Statisticile rămân. Îl poți redeschide oricând.`)) return;
  await save('ani', { ...(S.ani.find(a => a.id === an) || { id: an }), inchis: true, redeschis: false, inchisLa: new Date().toISOString() });
  for (const c of cs) if (c.status !== 'încheiată') { faraBlocareAn = true; try { await save('culturi', { ...c, status: 'încheiată' }); } finally { faraBlocareAn = false; } }
  if (aniCulturi().includes(String(+an + 1))) await setare('culturiAn', String(+an + 1));
  toast(`Anul ${an} a fost închis`); render();
}
async function redeschideAn(an) {
  if (!confirm(`Redeschizi anul ${an}? Va apărea din nou în Bani, Semințe și Răsaduri și vei putea adăuga și modifica date în el.`)) return;
  await save('ani', { ...(S.ani.find(a => a.id === an) || { id: an }), inchis: false, redeschis: true });
  toast(`Anul ${an} e deschis`); render();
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
  if (['an-nou', 'inchide', 'redeschide', 'muta', 'repara', 'nu-repara'].includes(el.dataset.cu) && !eAdmin()) return alert('Doar adminul fermei poate face asta.');
  if (el.dataset.cu === 'nou') editCultura({ an: anCulturiAles() }).then(async () => {
    // după înființare, arată anul culturii noi
    const ultima = [...S.culturi].sort((a, b) => (b.modificat || '').localeCompare(a.modificat || ''))[0];
    if (ultima && anCultura(ultima) !== anCulturiAles()) { await setare('culturiAn', anCultura(ultima)); render(); }
  });
  if (el.dataset.cu === 'an-nou') deschideAnNou();
  if (el.dataset.cu === 'inchide') inchideAn(anCulturiAles());
  if (el.dataset.cu === 'redeschide') redeschideAn(anCulturiAles());
  if (el.dataset.cu === 'muta') atribuieDialog(String(+anCulturiAles() - 1), anCulturiAles());
  if (el.dataset.cu === 'repara') reparaDialog();
  if (el.dataset.cu === 'nu-repara') setare('reparatMutare', true).then(render);
  if (el.dataset.cu === 'leaga') leagaAutomat(anCulturiAles());
  if (el.dataset.cu === 'copiaza') copiazaCulturi(anCulturiAles());
});
$('#view').addEventListener('change', async e => { if (e.target.id === 'fAnCult') { await setare('culturiAn', e.target.value); render(); } });
