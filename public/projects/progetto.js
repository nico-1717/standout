/* =====================================================================
   STANDOUT — PROGETTO.JS: la pagina di un progetto
     - l'onda tagliata in un pezzo per sotto-progetto e alta quanto le sue ore, col punto dove si e' arrivati (senza
       sotto-progetti: le ultime dodici settimane); di lato si scorrono i fratelli
     - la finestra Nota · Attivita'
     - il menu dei tre puntini: colore, preferito, attivita', nota, flashcard; le date; spostare, ordinare, eliminare
   I dati arrivano con la pagina (progetto_capo.php, window.PG). La lista dei sotto-progetti sta in progetti.php.
   ===================================================================== */
(function () {
'use strict';
var D = window.PG, C = window.StandoutColori, capo = document.getElementById('pgCapo');
if (!D || !C || !capo) return;
function t(k, v) { return window.T('prima.' + k, v); }
var esc = C.esc;
function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (e) {} }
function toast(m) { if (window.prToast) window.prToast(m); }
function manda(az, corpo) { return fetch('progetti.php?ajax=' + az, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(corpo).toString() }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }); }

/* ---------------- ogni giorno ----------------
   Se il progetto si ripete, sotto l'onda c'e' questa settimana: una colonna per giorno che si riempie con quello che si e' fatto,
   e quanto manca oggi. Un tocco apre la finestra dei giorni, la stessa del pomodoro (ripete.js). Se non si ripete non c'e' niente:
   si aggiunge dal menu dei tre puntini. */
var P = window.PomoPagina, giri = null;
function ripete() {
    if (giri) return giri;
    var v = document.createElement('div'), x = P.tinte(D.colore); v.className = 'pp-velo pieno'; v.setAttribute('data-sb-popup', ''); v.innerHTML = '<div class="pp-foglio" role="dialog" aria-modal="true"></div>'; document.body.appendChild(v);
    [['a', x.a], ['b', x.b], ['c', x.c], ['tenue', x.tenue], ['scritta', x.scritta]].forEach(function (k) { v.style.setProperty('--pp-' + k[0], k[1]); });
    return giri = window.Ripete({
        velo: v, foglio: v.firstChild, dove: function () { return D.padre ? D.padre.nome : ''; }, base: function () { return 60; },
        salva: function (dati) {
            fetch('pomodoro.php?ajax=ripeti_salva', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(dati).toString() }).then(function (r) { return r.json(); })
                .then(function (d) { if (d && d.success) location.reload(); else toast(window.T(d && d.sql ? 'pomodoro.pp_sql' : 'comune.errore_generico')); }).catch(function () { toast(window.T('comune.errore_rete')); });
        }
    });
}
function apriRipete() {
    var r = D.ripete, R = ripete(), oggi = R.oggiISO(); if (!r) { R.giorni({ id: D.id, nome: D.nome, tutti: true }); return; }
    R.cambia({ id: D.id, nome: D.nome, settimana: r.settimana.slice(), fino: r.fino, salta: r.salta === oggi ? r.salta : null }, r);
}
/* «1h ogni giorno», «1h, dal lunedi' al venerdi'» */
function quantoRipete(r) { var d = P.minutiSettimana(r.settimana); return P.qualiGiorni(r.settimana) === 'tutti' ? window.T('cal.ogni_giorno', { h: d }) : d + ', ' + ripete().nomiGiorni(r.settimana); }
(function () {
    var e = document.getElementById('pgSette'), r = D.ripete; if (!e || !r) return;
    var o = r.oggi, w = r.riposi[o] || r.salta === r.giorni[o] || (r.fino && r.fino < r.giorni[o]) ? 0 : r.settimana[o], manca = w - r.fatti[o];
    var sotto = !w ? t('non_oggi') : r.fatti[o] >= w * 0.9 ? t('oggi_fatta') : t('oggi_manca', { h: P.breve(manca * 60) });
    e.innerHTML = '<span class="g">' + r.settimana.map(function (m, i) {
        var no = !m || r.riposi[i], q = no ? 0 : r.fatti[i] >= m * 0.9 ? 1 : Math.max(r.fatti[i] ? 0.14 : 0, r.fatti[i] / m);
        return '<span class="' + (no ? 'no' : '') + (i === o ? ' oggi' : '') + '"><i><b style="height:' + Math.round(q * 100) + '%"></b></i><small>' + esc(ripete().giorno(i, 'narrow')) + '</small></span>';
    }).join('') + '</span><span class="q"><b>' + esc(quantoRipete(r)) + '</b><small>' + esc(sotto) + '</small></span>';
    e.addEventListener('click', apriRipete);
})();

/* ---------------- la testa ---------------- */
var S = true, largo = 0, nome = document.getElementById('prHeroName'), fila = document.getElementById('pgFila'), io = document.getElementById('pgIo');
var posto = D.fila.map(function (x) { return x.id; }).indexOf(D.id), ME = D.fila[posto], ora = posto;
/* l'onda di uno della fila: 146 come nella prima pagina se ha i nomi sotto; senza sotto-progetti 104; piu' bassa nel calendario
   (lo spazio serve al mese) e per chi non e' mai stato studiato */
function disegnaOnda(o, x, W) {
    var cal = document.body.getAttribute('data-pp') === 'cal', mai = !Math.max.apply(null, x.pezzi.length ? x.pezzi.map(function (y) { return y[3]; }) : x.w), nomi = x.pezzi.length > 0 && !cal, H = mai ? (nomi ? 62 : 46) : cal ? 60 : nomi ? 146 : 104;
    var c = C.campo({ id: x.id, nome: x.nome, colore: x.colore, fatto: x.stato === 'completed', w: x.w, pezzi: x.pezzi }, W, H, nomi ? 46 : H < 80 ? 12 : 20, S, nomi); o.style.height = H + 'px';
    o.innerHTML = c.html + '<span class="pf-punto" style="left:' + Math.max(14, Math.min(W - 14, W * c.f)) + 'px;top:' + c.y + 'px;--c:' + x.colore + '" role="img" aria-label="' + esc(t('n_di_m', { n: c.fatti, m: c.n })) + '"><i></i></span>';
}
var ANELLO = { completed: '<circle cx="12" cy="12" r="10.5" fill="currentColor"/><path d="M7.6 12.4l3 3 5.8-6.3" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    planned: '<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 7.5v4.8l3 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>', '': '<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2.4"/>' };
/* un fratello: la stessa testa, da guardare soltanto; quando ci si ferma sopra si apre la sua pagina */
function fratello(x) {
    var e = document.createElement('section'), sett = x.w[11], fatto = x.stato === 'completed'; e.className = 'pf-uno'; e.setAttribute('aria-hidden', 'true'); e.inert = true;
    e.innerHTML = '<div class="pf-nome"><div class="pg-testi"><span class="pr-hero-name' + (fatto ? ' fatto' : '') + '" style="color:' + C.nome(x.colore, S) + '">' + esc(x.nome) + '</span><div class="pg-sotto"><svg class="pg-anello" viewBox="0 0 24 24" style="color:' + x.colore + '">' + (ANELLO[x.stato] || ANELLO['']) + '</svg><span class="pg-tempo">'
        + esc(x.sec ? sett ? t('in_tutto_sett', { a: C.hm(x.sec), b: C.hm(sett) }) : t('in_tutto', { a: C.hm(x.sec) }) : t('mai')) + '</span></div></div><span class="pf-via" style="background:' + C.tinta(x.colore).pieno + '"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M7 4.5v15l12.5-7.5z"/></svg></span></div><div class="pf-campo"></div>';
    return e;
}
function alza(piano) { if (D.fila.length < 2) return; var u = fila.children[ora]; fila.style.transition = piano ? 'height .25s' : 'none'; fila.style.height = u.offsetHeight + 'px'; }
/* i nomi dei fratelli: acceso quello che si guarda, e in vista */
var tab = document.getElementById('pgTab');
function nomi(piano) {
    if (!tab) return;
    tab.querySelectorAll('a').forEach(function (a, i) { if (i === posto) { a.textContent = nome.textContent.trim() || a.textContent; a.style.setProperty('--c', D.colore); } if (i === ora) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    var u = tab.children[ora]; tab.scrollTo({ left: u.offsetLeft - (tab.clientWidth - u.offsetWidth) / 2, behavior: piano ? 'smooth' : 'instant' });
}
function testa() {
    S = C.scuro(); var W = fila.clientWidth; largo = W; ME.colore = D.colore;
    if (D.fila.length > 1) {
        fila.querySelectorAll('.pf-uno:not(#pgIo)').forEach(function (e) { e.remove(); });
        D.fila.forEach(function (x, i) { if (i < posto) fila.insertBefore(fratello(x), io); else if (i > posto) fila.appendChild(fratello(x)); });
        D.fila.forEach(function (x, i) { if (i === posto) return; var e = fila.children[i], b = e.querySelector('.pr-hero-name'); disegnaOnda(e.querySelector('.pf-campo'), x, W); C.adatta(b, b.parentNode.clientWidth, 54, 34); });
    }
    disegnaOnda(document.getElementById('pgOnda'), ME, W);
    nome.style.color = C.nome(D.colore, S); capo.style.setProperty('--accent', D.colore); capo.style.setProperty('--row-color', D.colore);
    var T_ = C.tinta(D.colore), B = document.body.style;   // i colori del progetto per le altre schede e le finestre
    B.setProperty('--accent', D.colore); B.setProperty('--acc-pieno', T_.pieno); B.setProperty('--acc-scuro', S ? C.mix(D.colore, '#000000', 0.3) : C.mix(D.colore, '#ffffff', 0.18)); B.setProperty('--acc-segno', S ? '#fff' : T_.pieno);
    io.querySelectorAll('.pf-via').forEach(function (v) { v.style.background = T_.pieno; });
    if (document.activeElement !== nome) C.adatta(nome, nome.parentNode.clientWidth, 54, 34);
    fila.scrollLeft = ora * W; alza(false); nomi(false);
}
testa();
/* i sotto-progetti sono cambiati e la lista si e' rifatta da sola (trascina.js): l'onda li segue */
window.pgRifai = function (N) { D.fila.forEach(function (x) { var n = N.fila.filter(function (y) { return y.id === x.id; })[0]; if (n) ['pezzi', 'w', 'sec', 'stato'].forEach(function (k) { x[k] = n[k]; }); }); testa(); maniglie(); };
window.pgVista = testa;   // nel calendario l'onda e' piu' bassa: lo spazio serve al mese e alle penne
/* di lato: ci si ferma su un fratello e si apre la sua pagina, al posto di questa (indietro torna da dove si era arrivati) */
var fermo = null, via = false;
function arrivato() { if (via || ora === posto) return; via = true; buzz(5); var pp = document.body.getAttribute('data-pp'); location.replace('progetti.php?id=' + D.fila[ora].id + (pp && pp !== 'list' ? '&pp=' + pp : '')); }
fila.addEventListener('scroll', function () {
    if (via || !largo) return; var i = Math.max(0, Math.min(D.fila.length - 1, Math.round(fila.scrollLeft / largo)));
    if (i !== ora) { ora = i; nomi(true); alza(true); }
    clearTimeout(fermo); fermo = setTimeout(function () { if (Math.abs(fila.scrollLeft - ora * largo) < 2) arrivato(); }, 130);
}, { passive: true });
window.addEventListener('pageshow', function (e) { if (e.persisted) { via = false; ora = posto; testa(); } });
if (tab) tab.addEventListener('click', function (e) { var a = e.target.closest('a'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); if (+a.dataset.v !== ora) { buzz(5); fila.scrollTo({ left: +a.dataset.v * largo, behavior: 'smooth' }); } });
fila.addEventListener('click', function (e) { if (e.target.closest('.pf-altri')) document.getElementById('prList').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
nome.addEventListener('input', function () { nome.classList.add('lungo'); nome.style.fontSize = '34px'; alza(false); });
nome.addEventListener('blur', function () { setTimeout(testa, 0); });
var att = null;
window.addEventListener('resize', function () { clearTimeout(att); att = setTimeout(function () { if (fila.clientWidth !== largo) testa(); }, 90); });
try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', testa); document.fonts.ready.then(testa); } catch (e) {}
/* le spunte (la sua, accanto al tempo, e quelle dei sotto-progetti): la pagina cambia lo stato da sola, qui segue l'onda */
document.addEventListener('click', function (e) {
    var c = e.target.closest && e.target.closest('.pr-check'); if (!c) return;
    setTimeout(function () {
        var stato = function (b) { return b.classList.contains('pr-check-completed') ? 'completed' : b.classList.contains('pr-check-planned') ? 'planned' : 'in_progress'; };
        ME.stato = stato(io.querySelector('.pr-check')); nome.classList.toggle('fatto', ME.stato === 'completed');
        ME.pezzi.forEach(function (x) { var b = document.querySelector('#prList .pr-check[data-id="' + x[0] + '"]'); if (b) x[2] = stato(b) === 'completed' ? 1 : 0; });
        testa();
    }, 450);
});

/* =====================================================================
   LA FINESTRA: LA NOTA E LE ATTIVITA'
   ===================================================================== */
var velo = document.getElementById('pgVelo'), quale = null;
function apri(w) {
    if (quale === w) return;
    var prima = quale; quale = w; velo.hidden = false; requestAnimationFrame(function () { velo.classList.add('su'); });
    document.documentElement.classList.add('sb-locked');
    velo.querySelectorAll('[data-w]').forEach(function (b) { if (b.dataset.w !== 'fine') b.setAttribute('aria-pressed', b.dataset.w === w); });
    velo.querySelectorAll('[data-c]').forEach(function (c) { c.hidden = c.dataset.c !== w; });
    if (prima === 'nota' && window.prNotaChiudi) window.prNotaChiudi(true);
    if (w === 'nota' && window.prNotaApri) window.prNotaApri(true);
    if (w === 'att') {
        var b = document.getElementById('prTodoBtn'); if (!b.classList.contains('is-on')) b.click();
        var i = velo.querySelector('.tn-in'); if (i) i.placeholder = t('scrivi_att');
    }
    tastiera();
}
/* con la tastiera aperta la finestra sta nello spazio che resta: la barra per scrivere non finisce dietro i tasti */
var vv = window.visualViewport;
function tastiera() { if (!vv) return; var su = quale && window.innerHeight - vv.height > 80; velo.style.height = su ? vv.height + 'px' : ''; velo.style.top = su ? vv.offsetTop + 'px' : ''; velo.style.bottom = su ? 'auto' : ''; velo.classList.toggle('tasti', !!su); }
if (vv) { vv.addEventListener('resize', tastiera); vv.addEventListener('scroll', tastiera); }
function chiudi() {
    if (!quale) return; var era = quale; quale = null; if (era === 'nota' && window.prNotaChiudi) window.prNotaChiudi(true);
    velo.classList.remove('su'); document.documentElement.classList.remove('sb-locked');
    if (cambiato) { cambiato = false; setTimeout(function () { location.reload(); }, 900); }   // dal menu era cambiato un colore o una data
    setTimeout(function () { if (!quale) { velo.hidden = true; tastiera(); } }, 300); conta();
}
window.pgApri = apri; window.pgChiudi = chiudi;
velo.addEventListener('click', function (e) { if (e.target === velo) { chiudi(); return; } var b = e.target.closest('[data-w]'); if (b) { if (b.dataset.w === 'fine') chiudi(); else apri(b.dataset.w); } });
document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-pg]'); if (b) { buzz(5); apri(b.dataset.pg); } });
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && quale === 'att') chiudi(); });
/* quante attivita' restano: si contano quelle che la finestra ha in mano */
function conta() {
    var box = document.getElementById('prHeroTodo'), tasto = document.getElementById('pgAtt'), on = document.getElementById('prTodoBtn').classList.contains('is-on');
    fetch('../planner/todo_api.php?ajax=list&scope=project&project_id=' + D.id, { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (d) {
        if (!d || !d.ok) return; D.att = d.todos.filter(function (x) { return !(x.is_done || x.done); }).length;
        document.getElementById('pgNAtt').textContent = D.att || ''; tasto.querySelector('span').textContent = D.att === 1 ? t('una_att') : D.att ? t('n_att', { n: D.att }) : t('attivita');
        if (on && !d.todos.length && box) { document.getElementById('prTodoBtn').click(); on = false; }   // nessuna attivita': la riga torna pulita
        tasto.hidden = !D.att && !on;
    }).catch(function () {});
}
/* la nota e' cambiata: il riquadro e la voce ci sono solo se c'e' qualcosa da leggere */
window.pgNotaCambiata = function (vuota) { document.getElementById('pgNota').hidden = vuota; document.getElementById('pgNotaTasto').hidden = vuota; };

/* =====================================================================
   IL MENU DEI TRE PUNTINI
   ===================================================================== */
var IC = {
    giri: '<path d="M17 2.500 20.500 6 17 9.500"/><path d="M3.500 11.500V10a4 4 0 0 1 4-4h13M7 21.500 3.500 18 7 14.500"/><path d="M20.500 12.500V14a4 4 0 0 1-4 4h-13"/>',
    stella: '<path d="M12 3.4l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>', att: '<path d="M4 6.5l1.6 1.6L8.5 5M4 12.5l1.6 1.6 2.9-3.1M4 18.5l1.6 1.6 2.9-3.1M12 7h8M12 13h8M12 19h8"/>', nota: '<path d="M15 3.5H6A2.5 2.5 0 0 0 3.5 6v12A2.5 2.5 0 0 0 6 20.5h8.5l6-6V6A2.5 2.5 0 0 0 18 3.5zM14.5 20.5V17a2.5 2.5 0 0 1 2.5-2.5h3.5"/>',
    carte: '<path d="M8 8h12v12H8zM16 8V4H4v12h4"/>', cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>', mira: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12h.01"/>', sposta: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 13h6.5M13 10.5l2.5 2.5-2.5 2.5"/>',
    ordina: '<path d="M8 6.5h12M8 12h12M8 17.5h12M4 6.5h.01M4 12h.01M4 17.5h.01"/>', via: '<path d="M3.5 6h17M8.5 6V4.5A1.5 1.5 0 0 1 10 3h4a1.5 1.5 0 0 1 1.5 1.5V6M18.5 6l-.9 13a2 2 0 0 1-2 1.9H8.4a2 2 0 0 1-2-1.9L5.5 6M10 10.5v6M14 10.5v6"/>', cartella: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', sx: '<path d="m15 18-6-6 6-6"/>', ok: '<path d="M5 12.5l4.6 4.6L19 7.4"/>'
};
function ic(n, s, w, pieno) { return '<svg aria-hidden="true" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="' + (pieno ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="' + (w || 1.9) + '" stroke-linecap="round" stroke-linejoin="round">' + IC[n] + '</svg>'; }
var COLORI = ['#0A84FF', '#30D158', '#FFD60A', '#FF9F0A', '#FF453A', '#FF375F', '#BF5AF2', '#5E5CE6', '#64D2FF', '#66D4CF', '#B3946B', '#8E8E93'];
var LOC = !window.T.lingua || window.T.lingua === 'en' ? 'en-GB' : window.T.lingua;
function data(d) { var x = new Date(d + 'T12:00:00'); return x.toLocaleDateString(LOC, Math.abs(x - Date.now()) < 330 * 864e5 ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' }); }
var m = null, vista = '', cambiato = false, info = null;
function menuChiudi() { if (!m) return; var x = m; m = null; x.classList.remove('su'); setTimeout(function () { x.remove(); }, 200); document.removeEventListener('keydown', esc_); if (cambiato) { cambiato = false; location.reload(); } }
function esc_(e) { if (e.key === 'Escape') menuChiudi(); }
function menu(v) {
    vista = v || '';
    if (!m) {
        var b = document.getElementById('pgPiu').getBoundingClientRect();
        m = document.createElement('div'); m.className = 'pg-mvelo'; m.setAttribute('data-sb-popup', ''); m.innerHTML = '<div class="pg-menu" role="dialog" aria-modal="true" aria-label="' + esc(t('altro')) + '"></div>'; document.body.appendChild(m);
        m.firstChild.style.top = (b.bottom + 4) + 'px'; m.firstChild.style.right = Math.max(12, window.innerWidth - b.right - 2) + 'px';
        requestAnimationFrame(function () { if (m) m.classList.add('su'); }); document.addEventListener('keydown', esc_);
        m.addEventListener('click', function (e) { if (e.target === m) { menuChiudi(); return; } var x = e.target.closest('[data-m]'); if (x && AZ[x.dataset.m]) { buzz(5); AZ[x.dataset.m](x.dataset.v, x); } });
        m.addEventListener('change', function (e) { if (e.target.type === 'date') salvaData(e.target.dataset.campo, e.target.value); });
        m.addEventListener('input', function (e) { if (e.target.type === 'color') { clearTimeout(att2); var v = e.target.value.toUpperCase(); D.colore = v; D.suo = true; testa(); att2 = setTimeout(function () { salvaColore(v); }, 350); } });
    }
    m.firstChild.innerHTML = vista === 'colore' ? pagColore() : vista === 'mazzo' ? pagMazzo() : pagMenu();
}
var att2 = null;
function tondo(az, dentro, nome_, cls, stile) { return '<button type="button" class="pg-q ' + (cls || '') + '" data-m="' + az + '"><i style="' + (stile || '') + '">' + dentro + '</i><span>' + esc(nome_) + '</span></button>'; }
function voce(az, icona, nome_, dx, cls) { return '<button type="button" class="pg-v ' + (cls || '') + '" data-m="' + az + '">' + ic(icona, 20) + '<b>' + esc(nome_) + '</b>' + (dx ? '<em>' + esc(dx) + '</em>' : '') + '</button>'; }
function giorno(campo, icona) {
    var v = D[campo], c = C.nome(D.colore, S);
    return '<label class="pg-g"' + (v ? ' style="--v:' + c + '"' : '') + '>' + ic(icona, 20) + '<span><b>' + esc(t(campo)) + '</b><small>' + esc(v ? data(v) : t('aggiungi')) + '</small></span><input type="date" data-campo="' + campo + '" value="' + (v || '') + '" aria-label="' + esc(t(campo)) + '"></label>' + (v ? '<button type="button" class="pg-gx" data-m="nodata" data-v="' + campo + '" aria-label="' + esc(t('togli_data') + ', ' + t(campo)) + '"></button>' : '');
}
function pagMenu() {
    var T_ = C.tinta(D.colore), z = D.mazzo, mz = z && z.nome ? tondo('mazzo', ic('carte', 21, 2), z.nome, 'pieno', 'background:' + T_.pieno).replace('<span>', '<span style="color:' + C.nome(D.colore, S) + '">') : tondo('mazzo', ic('carte', 21, 2), t('manca'), 'manca');
    return '<div class="pg-qq">' + tondo('colore', '<u style="background:' + D.colore + '"></u>', t('colore')) + tondo('pref', ic('stella', 21, 1.8, D.pref), t('preferito'), D.pref ? 'stella' : '') + tondo('att', ic('att', 21), t('attivita')) + tondo('nota', ic('nota', 21), t('nota')) + mz + '</div>'
        + '<div class="pg-gg"><div>' + giorno('scadenza', 'cal') + '</div><div>' + giorno('obiettivo', 'mira') + '</div></div>'
        + '<div class="pg-vv">' + voce('ripete', 'giri', D.ripete ? ripete().nomiGiorni(D.ripete.settimana).replace(/^./, function (x) { return x.toUpperCase(); }) : t('ogni_g'), D.ripete ? P.minutiSettimana(D.ripete.settimana) : t('aggiungi')) + voce('sposta', 'sposta', t('sposta'), D.padre ? D.padre.nome : t('livello')) + (D.figli && document.querySelectorAll('#prList .pr-row-wrap').length > 1 ? voce('ordina', 'ordina', t('trascina')) : '') + voce('elimina', 'via', t('elimina'), '', 'rosso') + '</div>';
}
function testata(n) { return '<div class="pg-ht"><button type="button" data-m="su">' + ic('sx', 20, 2.4) + '<b>' + esc(n) + '</b></button><button type="button" data-m="fine">' + esc(t('fine')) + '</button></div>'; }
function pagColore() {
    var c = D.colore.toUpperCase();
    return testata(t('colore')) + '<div class="pg-cc">' + COLORI.map(function (x) { return '<button type="button" data-m="col" data-v="' + x + '" style="background:' + x + '" aria-label="' + x + '" aria-pressed="' + (x === c) + '">' + (x === c ? ic('ok', 19, 3.2) : '') + '</button>'; }).join('') + '</div><div class="pg-vv">'
        + (D.padre ? '<button type="button" class="pg-v" data-m="come" role="switch" aria-checked="' + !D.suo + '"><b>' + esc(t('come_sopra')) + '</b><span class="cl-int-pg"><i></i></span></button>' : '')
        + '<label class="pg-v"><b>' + esc(t('altro_colore')) + '</b><span class="pg-ruota"></span><input type="color" value="' + c + '" aria-label="' + esc(t('altro_colore')) + '"></label></div>';
}
function pagMazzo() {
    var z = D.mazzo, c = C.nome(D.colore, S);
    if (!info) { info = {}; manda('mazzo_conta', z.corso ? { corso: z.corso } : { id: z.id }).then(function (d) { if (d && d.ok) { info = d; if (m && vista === 'mazzo') menu('mazzo'); } }).catch(function () {}); }
    return testata(t('mazzi')) + '<div class="pg-mz"><div><b style="color:' + c + '">' + esc(z.nome) + '</b><small>' + esc(info.carte !== undefined ? t((z.corso ? 'parole_n' : 'mazzo_n') + (info.ripasso ? '' : '0'), { n: info.carte, r: info.ripasso }) : ' ') + '</small></div><a class="pf-via" href="../fc/' + (z.corso ? 'fc_decks.php?course=' + z.corso + '&new=1' : 'fc_game_setup.php?preselect_category=' + z.id) + '" style="background:' + C.tinta(D.colore).pieno + '" aria-label="' + esc(t('avvia', { n: z.nome })) + '"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12.5-7.5z"/></svg></a></div>'
        + '<div class="pg-vv"><a class="pg-v" href="../fc/' + (z.corso ? 'fc_decks.php?course=' + z.corso : 'fc_view.php?category_id=' + z.id) + '">' + ic('cartella', 20) + '<b>' + esc(t(z.corso ? 'apri_parole' : 'apri_mazzo')) + '</b></a>' + voce('mazzo2', 'sposta', t('altro_mazzo')) + voce('nomazzo', 'via', t('togli_mazzo'), '', 'rosso') + '</div>';
}
function salvaColore(v) {
    var f = new FormData(); f.set('action', 'bulk_set_color'); f.set('project_ids', D.id); f.set('color', v); f.set('redirect_id', D.id);
    fetch('progetti.php', { method: 'POST', body: f, credentials: 'same-origin', redirect: 'manual' }).then(function (r) { if (r.type !== 'opaqueredirect' && !r.ok) throw 0; cambiato = true; }).catch(function () { toast(t('errore')); });
}
function salvaData(campo, v) {
    var era = D[campo]; D[campo] = v || null; menu(''); cambiato = true;
    manda('salva_data', { project_id: D.id, campo: campo, valore: v || '' }).then(function (d) { if (!d || !d.ok) throw 0; }).catch(function () { D[campo] = era; if (m) menu(''); toast(t('errore')); });
}
function pref() {
    D.pref = !D.pref; if (m) menu(vista); stella();
    manda('toggle_favorite', { project_id: D.id, value: D.pref ? 1 : 0 }).then(function (d) { if (!d || !d.ok) throw 0; }).catch(function () { D.pref = !D.pref; if (m) menu(vista); stella(); toast(t('errore')); });
}
function stella() { var b = document.getElementById('pgStella'); b.setAttribute('aria-pressed', D.pref); b.innerHTML = ic('stella', 21, 1.8, D.pref); }
var AZ = {
    colore: function () { menu('colore'); }, su: function () { menu(''); }, fine: menuChiudi,
    col: function (v) { D.colore = v; D.suo = true; testa(); menu('colore'); salvaColore(v); },
    come: function () { if (!D.suo) return; D.suo = false; D.colore = /^#[0-9a-f]{6}$/i.test(D.padre.colore || '') ? D.padre.colore : D.colore; testa(); menu('colore'); salvaColore('auto'); },
    pref: pref, att: function () { var c = cambiato; cambiato = false; menuChiudi(); cambiato = c; apri('att'); }, nota: function () { var c = cambiato; cambiato = false; menuChiudi(); cambiato = c; apri('nota'); },
    mazzo: function () { var z = D.mazzo; var fg = !!(z && z.figli); if (fg && !document.querySelector('#cs-modal-category .cs-flag')) { toast(window.T('progetti.deck_nei_figli')); return; } if (z && !fg) { menu('mazzo'); return; } cambiato = false; menuChiudi(); window.prScegliDeck(D.id, 0, fg); },
    mazzo2: function () { cambiato = false; menuChiudi(); window.prScegliDeck(D.id, D.mazzo.id); },
    nomazzo: function () { manda('collega_deck', { project_id: D.id, fc_category_id: 0 }).then(function () { location.reload(); }).catch(function () { toast(t('errore')); }); },
    nodata: function (v) { salvaData(v, ''); },
    ripete: function () { cambiato = false; menuChiudi(); apriRipete(); },
    sposta: function () { cambiato = false; menuChiudi(); window.prSpostaIn(D.id); }, ordina: function () { cambiato = false; menuChiudi(); riordina(true); },
    elimina: function () { cambiato = false; menuChiudi(); window.prConfirmDelete(D.id, D.figli); }
};
document.getElementById('pgPiu').addEventListener('click', function () { menu(''); });
document.getElementById('pgStella').addEventListener('click', function () { buzz(8); pref(); });
stella();

/* =====================================================================
   ORDINARE: ogni riga ha le sue tre linee, si trascina subito
   ===================================================================== */
function maniglie() {
    var si = document.body.classList.contains('pg-riordina');
    document.querySelectorAll('#prList .pr-row-content').forEach(function (r) { var p = r.querySelector('.pg-tre'); if (si && !p) { p = document.createElement('span'); p.className = 'pg-tre'; p.innerHTML = '<i></i><i></i><i></i>'; r.appendChild(p); } if (!si && p) p.remove(); });
}
function riordina(si) {
    if (si && window.PR_OPZ && PR_OPZ.ordine !== 'manuale') {   // l'elenco era in un altro ordine: si torna a quello fatto a mano
        PR_OPZ.ordine = 'manuale';
        manda('salva_opzioni', { opzioni: JSON.stringify(PR_OPZ) }).then(function () { location.hash = 'riordina'; location.reload(); }).catch(function () { toast(t('errore')); });
        return;
    }
    if (window.ppVai) window.ppVai('list'); if (window.prSetViewMode) window.prSetViewMode('list');
    document.body.classList.toggle('pg-riordina', si);
    maniglie();
    var l = document.querySelector('.pr-lab'), f = l && l.querySelector('.pg-fine');
    if (si && l && !f) { f = document.createElement('button'); f.type = 'button'; f.className = 'pg-fine'; f.textContent = t('fine'); f.addEventListener('click', function () { riordina(false); }); l.appendChild(f); } else if (!si && f) f.remove();
    if (si) { toast(t('trascina_ora')); if (l) l.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
}
if (location.hash === '#riordina') { history.replaceState(null, '', location.pathname + location.search); setTimeout(function () { riordina(true); }, 300); }
})();
