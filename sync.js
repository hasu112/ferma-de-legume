'use strict';
/* Ferma de legume — sincronizare cu Supabase.
   Datele stau întâi în baza de date locală (merge fără internet), apoi se trimit în Supabase.
   Fiecare schimbare intră într-o „coadă” locală care se golește când există internet. */

const SYNC_STORES = ['parcele', 'culturi', 'tranzactii', 'lucrari', 'remindere', 'rasaduri', 'senzori', 'seminte', 'ani'];
const SY = { sb: null, user: null, ruleaza: false, eroare: '', inAsteptare: 0, timer: null, mesaj: '' };
const configurat = () => typeof SUPABASE_URL === 'string' && /^(https:\/\/|http:\/\/localhost)/.test(SUPABASE_URL) && typeof SUPABASE_KEY === 'string' && SUPABASE_KEY.length > 20;

// ---------- Coada locală de schimbări ----------
laSchimbare = (store, id, sters) => {
  if (!SYNC_STORES.includes(store) || String(id).startsWith('esp-')) return;
  DB.put('coada', { id: store + '|' + id, store, rid: id, sters, ts: Date.now() }).then(numaraCoada);
  programeaza(2500);
};
async function numaraCoada() { SY.inAsteptare = (await DB.all('coada')).length; stareSync(); }
function programeaza(ms) { clearTimeout(SY.timer); SY.timer = setTimeout(sincronizeaza, ms); }

// ---------- Sincronizare ----------
async function sincronizeaza() {
  if (!SY.sb || !SY.user || SY.ruleaza || !navigator.onLine) return stareSync();
  SY.ruleaza = true; SY.eroare = ''; stareSync();
  try {
    await trimite();
    // pozele (Supabase Storage) merg separat: o problemă la ele nu oprește restul
    try { await pozeSync(); } catch (e) { console.warn('Poze:', e); }
    const schimbat = (await primeste()) + (await primesteCitiri());
    await setare('ultimaSync', new Date().toISOString());
    if (schimbat && !$('#dlg').open) render();
  } catch (e) {
    SY.eroare = e.message || String(e);
    console.warn('Sincronizare eșuată:', e);
  }
  SY.ruleaza = false; await numaraCoada();
  if (tab === 'setari' && !$('#dlg').open) render();
}

async function trimite() {
  const coada = await DB.all('coada');
  for (let i = 0; i < coada.length; i += 200) {
    const bucata = coada.slice(i, i + 200), randuri = [];
    for (const c of bucata) {
      const obj = c.sters ? null : await DB.tx(c.store, 'readonly', s => s.get(c.rid));
      randuri.push({ user_id: SY.user.id, colectie: c.store, id: c.rid, data: obj || null, sters: !obj, modificat: new Date(obj?.modificat || c.ts).toISOString() });
    }
    const { error } = await SY.sb.from('inregistrari').upsert(randuri, { onConflict: 'user_id,colectie,id' });
    if (error) throw new Error(error.message);
    // scoatem din coadă doar ce nu s-a schimbat între timp
    for (const c of bucata) {
      const acum = await DB.tx('coada', 'readonly', s => s.get(c.id));
      if (acum && acum.ts === c.ts) await DB.del('coada', c.id);
    }
  }
}

async function primeste() {
  const de = cfg('syncDe', '1970-01-01T00:00:00Z');
  const asteapta = new Set((await DB.all('coada')).map(c => c.id));
  let n = 0, max = de;
  for (let start = 0; ; start += 1000) {
    const { data, error } = await SY.sb.from('inregistrari').select('colectie,id,data,sters,actualizat')
      .gte('actualizat', de).order('actualizat', { ascending: true }).range(start, start + 999);
    if (error) throw new Error(error.message);
    for (const r of data) {
      if (r.actualizat > max) max = r.actualizat;
      if (!SYNC_STORES.includes(r.colectie) || asteapta.has(r.colectie + '|' + r.id)) continue; // schimbarea locală câștigă
      const local = S[r.colectie].find(x => x.id === r.id);
      if (r.sters || !r.data) {
        if (local) { await DB.del(r.colectie, r.id); S[r.colectie] = S[r.colectie].filter(x => x.id !== r.id); n++; }
      } else if (!local || (local.modificat || '') !== (r.data.modificat || '')) {
        await DB.put(r.colectie, r.data);
        const i = S[r.colectie].findIndex(x => x.id === r.id);
        if (i >= 0) S[r.colectie][i] = r.data; else S[r.colectie].push(r.data);
        n++;
      }
    }
    if (data.length < 1000) break;
  }
  await setare('syncDe', max);
  return n;
}

async function primesteCitiri() {
  let ultim = nr(cfg('citiriDe', 0)), n = 0;
  for (;;) {
    const { data, error } = await SY.sb.from('citiri').select('id,ts,temp,umid,sol').gt('id', ultim).order('id').limit(1000);
    if (error) throw new Error(error.message);
    for (const c of data) {
      const o = { id: 'esp-' + c.id, ts: new Date(c.ts).getTime(), temp: c.temp, umid: c.umid, sol: c.sol, sursa: 'esp32' };
      await DB.put('senzori', o); S.senzori.push(o); ultim = c.id; n++;
    }
    if (data.length < 1000) break;
  }
  await setare('citiriDe', ultim);
  return n;
}

/** La prima conectare a acestui dispozitiv: trimite tot ce e local și ia tot ce e în cloud. */
async function primaConectare() {
  if (cfg('syncUser', null) === SY.user.id) return;
  const alt = cfg('syncUser', null);
  if (alt && !confirm('Pe acest dispozitiv sunt date ale altui cont. Le trimit și în contul în care tocmai ai intrat?')) {
    await setare('syncUser', SY.user.id); return;
  }
  const { count, error } = await SY.sb.from('inregistrari').select('id', { count: 'exact', head: true });
  if (error) { SY.eroare = error.message; return; }
  // date „reale” = altceva decât cele 6 parcele create automat la prima pornire
  const implicita = p => PARCELE_IMPLICITE.some(([n]) => n === p.nume) && !p.suprafata;
  const localReal = S.parcele.some(p => !implicita(p)) || SYNC_STORES.some(s => s !== 'parcele' && S[s].some(o => !String(o.id).startsWith('esp-')));
  const golesteLocal = async () => {
    for (const s of SYNC_STORES) { for (const o of S[s]) await DB.del(s, o.id); S[s] = []; }
    await DB.clear('coada');
  };
  if (count > 0 && !localReal) await golesteLocal(); // telefon nou: ia totul din cont
  else if (count > 0 && !confirm('În cont există deja date.\n\nOK = adaug și datele de pe acest dispozitiv\nAnulează = păstrez doar datele din cont (cele de aici se șterg)')) await golesteLocal();
  else for (const s of SYNC_STORES) for (const o of S[s]) if (!String(o.id).startsWith('esp-')) await DB.put('coada', { id: s + '|' + o.id, store: s, rid: o.id, sters: false, ts: Date.now() });
  await setare('syncDe', '1970-01-01T00:00:00Z'); await setare('citiriDe', 0);
  await setare('syncUser', SY.user.id);
}

// ---------- Stare în antet ----------
function stareSync() {
  const el = $('#syncStare'); if (!el) return;
  let t = '';
  if (!configurat()) t = '';
  else if (!SY.user) t = '☁️ neconectat';
  else if (!navigator.onLine) t = '📴 offline' + (SY.inAsteptare ? ` · ${SY.inAsteptare} de trimis` : '');
  else if (SY.ruleaza) t = '🔄 sincronizez…';
  else if (SY.eroare) t = '⚠️ eroare sincronizare';
  else if (SY.inAsteptare) t = `⏳ ${SY.inAsteptare} de trimis`;
  else t = '☁️ sincronizat';
  el.textContent = t; el.title = SY.eroare || '';
}

// ---------- Card „Cont și sincronizare” ----------
function cardCont() {
  if (!configurat()) return `<div class="card"><h3 style="margin-top:0">Cont și sincronizare</h3>
    <p style="color:var(--gri);font-size:14px">Baza de date online nu e configurată încă. Datele stau doar pe acest dispozitiv.</p></div>`;
  if (!SY.user) return `<div class="card"><h3 style="margin-top:0">Cont și sincronizare</h3>
    <p style="color:var(--gri);font-size:14px">Intră în cont ca datele să se salveze online și să apară pe telefon și pe laptop.</p>
    <label for="syEmail">Email</label><input id="syEmail" type="email" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false">
    <label for="syParola">Parolă (minim 8 caractere)</label><input id="syParola" type="password" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false">
    <label style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="syArata" style="width:auto"> Arată parola</label>
    ${SY.mesaj ? `<div class="alert galben" style="margin-top:10px"><span>ℹ️</span><div>${esc(SY.mesaj)}</div></div>` : ''}
    <div class="actions" style="margin-top:12px"><button data-sy="intra">Intră</button><button class="sec" data-sy="cont-nou">Creează cont</button><button class="sec" data-sy="uitat">Am uitat parola</button></div></div>`;
  const u = cfg('ultimaSync', null);
  return `<div class="card"><h3 style="margin-top:0">Cont și sincronizare</h3>
    <p style="font-size:14px">Conectat ca <b>${esc(SY.user.email)}</b>.<br><span style="color:var(--gri)">${u ? 'Ultima sincronizare: ' + ora(u) : 'Nesincronizat încă'}${SY.inAsteptare ? ' · ' + SY.inAsteptare + ' schimbări de trimis' : ''}</span></p>
    ${SY.eroare ? `<div class="alert rosu"><span>⚠️</span><div>${esc(SY.eroare)}</div></div>` : ''}
    <div class="actions"><button class="sec" data-sy="acum">🔄 Sincronizează acum</button><button class="sec" data-sy="parola">Schimbă parola</button><button class="sec" data-sy="iesi">Ieși din cont</button></div>
    <h3>Senzori ESP32 din solar</h3><div id="syDisp"><div class="empty">Se încarcă…</div></div>
    <div class="actions"><button class="sec" data-sy="senzor-nou">+ Senzor ESP32</button></div></div>`;
}
async function listaDispozitive() {
  const el = $('#syDisp'); if (!el || !SY.user) return;
  const { data, error } = await SY.sb.from('dispozitive').select('token,nume,creat').order('creat');
  if (error) { el.innerHTML = `<div class="empty">${esc(error.message)}</div>`; return; }
  el.innerHTML = data.length ? data.map(d => `<div class="row"><div class="main"><div class="t">${esc(d.nume)}</div>
    <div class="s">Cod pentru program: <code style="user-select:all">${esc(d.token)}</code></div></div>
    <button class="mini danger" data-sy-del="${esc(d.token)}">Șterge</button></div>`).join('')
    : '<div class="empty">Niciun senzor. Adaugă unul ca să primești codul pentru programul ESP32.</div>';
}

const setariOriginal = ECRANE.setari;
ECRANE.setari = function () {
  setTimeout(listaDispozitive, 0);
  return setariOriginal().replace('<h2>Parcele și date</h2>', '<h2>Parcele și date</h2>' + cardCont());
};

$('#view').addEventListener('click', async e => {
  const el = e.target.closest('[data-sy],[data-sy-del]'); if (!el) return;
  const a = el.dataset.sy;
  if (el.dataset.syDel) {
    if (!confirm('Ștergi senzorul? Citirile lui se șterg și ele, iar ESP32 nu mai poate trimite.')) return;
    const { error } = await SY.sb.from('dispozitive').delete().eq('token', el.dataset.syDel);
    return error ? alert(error.message) : listaDispozitive();
  }
  if (a === 'intra' || a === 'cont-nou') {
    const email = $('#syEmail').value.trim().toLowerCase(), password = $('#syParola').value;
    if (!email || password.length < 8) return alert('Completează emailul și o parolă de minim 8 caractere.');
    el.disabled = true; SY.mesaj = '';
    const { data, error } = a === 'intra' ? await SY.sb.auth.signInWithPassword({ email, password }) : await SY.sb.auth.signUp({ email, password });
    el.disabled = false;
    if (error) {
      SY.mesaj = error.message === 'Invalid login credentials' ? 'Email sau parolă greșită. Dacă ai uitat parola, apasă „Am uitat parola”.'
        : /not confirmed/i.test(error.message) ? 'Adresa de email nu e confirmată. Caută emailul de la Supabase și apasă linkul din el.' : error.message;
      return render();
    }
    if (a === 'cont-nou' && !data.session) { SY.mesaj = 'Cont creat. Deschide emailul primit și confirmă adresa, apoi apasă „Intră”.'; return render(); }
  }
  if (a === 'uitat') {
    const email = $('#syEmail').value.trim().toLowerCase();
    if (!email) return alert('Scrie întâi emailul contului.');
    const { error } = await SY.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    SY.mesaj = error ? error.message : 'Ți-am trimis un email de la Supabase. Deschide linkul din el pe acest dispozitiv și alege o parolă nouă.';
    return render();
  }
  if (a === 'parola') return parolaNoua();
  if (a === 'acum') { await numaraCoada(); return sincronizeaza(); }
  if (a === 'iesi') {
    if (SY.inAsteptare && !confirm(`Mai sunt ${SY.inAsteptare} schimbări netrimise. Ieși oricum? (rămân pe acest dispozitiv)`)) return;
    await SY.sb.auth.signOut();
  }
  if (a === 'senzor-nou') {
    const nume = prompt('Numele senzorului (ex. Solar 1, Răsadniță):', 'Răsadniță'); if (!nume) return;
    const { error } = await SY.sb.from('dispozitive').insert({ nume });
    if (error) return alert(error.message);
    listaDispozitive();
  }
});
$('#view').addEventListener('change', e => { if (e.target.id === 'syArata') $('#syParola').type = e.target.checked ? 'text' : 'password'; });
$('#syncStare').addEventListener('click', () => go('setari'));

async function parolaNoua() {
  const r = await formular('Parolă nouă', [{ k: 'p1', label: 'Parola nouă (minim 8 caractere)', type: 'password', req: true }, { k: 'p2', label: 'Scrie-o din nou', type: 'password', req: true }]);
  if (!r) return;
  if (r.p1.length < 8) { alert('Parola trebuie să aibă minim 8 caractere.'); return parolaNoua(); }
  if (r.p1 !== r.p2) { alert('Cele două parole nu sunt la fel.'); return parolaNoua(); }
  const { error } = await SY.sb.auth.updateUser({ password: r.p1 });
  if (error) return alert('Nu am putut schimba parola: ' + error.message);
  toast('Parola a fost schimbată');
}

// ---------- Pornire ----------
if (configurat() && window.supabase) {
  SY.sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'ferma-auth' } });
  const pornit = new Promise(r => document.addEventListener('ferma-gata', r, { once: true }));
  SY.sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'PASSWORD_RECOVERY') setTimeout(async () => { await pornit; go('setari'); parolaNoua(); }, 0);
    const u = session?.user || null, schimbat = (u?.id || null) !== (SY.user?.id || null);
    SY.user = u; stareSync();
    if (!schimbat) return;
    // nu apelăm Supabase direct din acest callback (recomandarea bibliotecii)
    setTimeout(async () => {
      await pornit;
      if (SY.user) { await primaConectare(); await numaraCoada(); sincronizeaza(); }
      if (tab === 'setari' && !$('#dlg').open) render();
    }, 0);
  });
  addEventListener('online', () => programeaza(500));
  addEventListener('offline', stareSync);
  setInterval(() => sincronizeaza(), 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') programeaza(300); });
}
