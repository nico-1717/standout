/* =====================================================================
   STANDOUT — NUOVO.JS: la pagina «Nuovo progetto» (e «Nuovo sotto-progetto»)
     - il nome grande, la forma del lavoro (esame, ogni giorno, entro una data, libero), la data, il tempo, il mazzo
     - le parti, scritte una per riga coi loro livelli; oppure copiate da un altro progetto, incollate, lette da una foto
   StandoutNuovo.apri({ padre: id, nome: '…' }) — salva tutto insieme con progetti.php?ajax=crea_albero.
   Incollare un elenco lo legge elenco.js, senza IA; la foto la legge l'IA del server.
   ===================================================================== */
window.StandoutNuovo = (function () {
'use strict';
var C = window.StandoutColori;
function t(k, v) { return window.T('nuovo.' + k, v); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms || 6); } catch (e) {} }
function toast(m) { if (window.prToast) window.prToast(m); }
function manda(az, corpo) {
    return fetch('progetti.php?ajax=' + az, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
        .then(function (r) { return r.json().catch(function () { return null; }); }).then(function (d) { if (!d || !d.ok) { var e = new Error(d && d.message || t('errore')); throw e; } return d; });
}
var IC = {
    data: '<path d="M5 21V4h13l-3 4 3 4H5"/>', tempo: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.4 1.6M9.5 2.8h5"/>', carte: '<path d="M8 8h12v12H8zM16 8V4H4v12h4"/>', cartella: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    sx: '<path d="m15 18-6-6 6-6"/>', dx: '<path d="m9 18 6-6-6-6"/>', incolla: '<path d="M8 5H6a1.5 1.5 0 0 0-1.5 1.5v12.5A1.5 1.5 0 0 0 6 20.5h12a1.5 1.5 0 0 0 1.5-1.5V6.5A1.5 1.5 0 0 0 18 5h-2M9 3h6v4H9zM9 12h6M9 16h4"/>', foto: '<path d="M4.5 8H8l1.5-2.5h5L16 8h3.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-8A1.5 1.5 0 0 1 4.5 8z"/><circle cx="12" cy="13" r="3.4"/>',
    piu: '<path d="M12 5v14M5 12h14"/>', meno: '<path d="M5 12h14"/>', ok: '<path d="M5 12.5l4.6 4.6L19 7.4"/>', x: '<path d="M7 7l10 10M17 7L7 17"/>'
};
function ic(n, s, w) { return '<svg aria-hidden="true" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 2.2) + '" stroke-linecap="round" stroke-linejoin="round">' + IC[n] + '</svg>'; }
var COLORI = ['#0A84FF', '#30D158', '#FFD60A', '#FF9F0A', '#FF453A', '#FF375F', '#BF5AF2', '#5E5CE6', '#64D2FF', '#66D4CF', '#B3946B', '#8E8E93'];
var LOC = !window.T || !window.T.lingua || window.T.lingua === 'en' ? 'en-GB' : window.T.lingua;
function dataLunga(d) { var x = new Date(d + 'T12:00:00'); return x.toLocaleDateString(LOC, Math.abs(x - Date.now()) < 330 * 864e5 ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'short', year: 'numeric' }); }
function dataCorta(d) { return new Date(d + 'T12:00:00').toLocaleDateString(LOC, { day: 'numeric', month: 'short' }); }
function hm(m) { var h = Math.floor(m / 60), x = m % 60; return h ? h + 'h' + (x ? ' ' + x + 'm' : '') : x + 'm'; }
function tempi(o) { return [o.giorno ? t('al_giorno', { t: hm(o.giorno) }) : '', o.tutto ? hm(o.tutto) : ''].filter(Boolean).join(' · '); }
function sposta(d, n) { var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
function giorni(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }

var N = null, el = null, S = true, uno = 0;
function P(id) { return typeof PROJ_LOOKUP !== 'undefined' && PROJ_LOOKUP[id] || null; }
function parte(o) { return { id: ++uno, nome: o.nome || '', liv: o.liv || 1, colore: o.colore || null, data: o.data || null, giorno: o.giorno || 0, tutto: o.tutto || 0, nota: o.nota || '' }; }
function col() { return N.colore || N.base; }
function chi() { return N.cur ? N.parti.filter(function (p) { return p.id === N.cur; })[0] || N : N; }   // la parte che si sta scrivendo, o il progetto
function coloreDi(p) { if (p === N) return col(); if (p.colore) return p.colore; for (var i = N.parti.indexOf(p) - 1, l = p.liv; i >= 0; i--) if (N.parti[i].liv < l) { if (N.parti[i].colore) return N.parti[i].colore; l = N.parti[i].liv; } return col(); }

/* =====================================================================
   aprire e chiudere
   ===================================================================== */
function apri(o) {
    if (el) return; o = o || {}; S = C.scuro();
    var p = o.padre ? P(o.padre) : null, base = p && /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#8E8E93';
    N = { padre: p ? +o.padre : 0, nome: o.nome || '', base: base, colore: p ? null : (window.prColoreLibero ? window.prColoreLibero() : COLORI[0]), tipo: 'libero', data: null, giorno: 0, tutto: 0, mazzo: null, parti: [parte({})], cur: 0 };
    el = document.createElement('div'); el.className = 'nv'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', t(p ? 'nuovo_sotto' : 'nuovo')); el.setAttribute('data-sb-popup', '');
    el.innerHTML = '<div class="nv-p" data-p="main"><header><button type="button" data-n="esci">' + esc(t('annulla')) + '</button><b>' + esc(t(p ? 'nuovo_sotto' : 'nuovo')) + '</b><button type="button" class="si" data-n="fatto">' + esc(t('fine')) + '</button></header>'
        + '<div class="nv-c"><div class="nv-nome"><input type="text" maxlength="200" autocomplete="off" enterkeyhint="next" placeholder="' + esc(t('nome')) + '" aria-label="' + esc(t('nome')) + '"><button type="button" class="nv-col" data-n="colore" data-v="0" aria-label="' + esc(t('colore')) + '"><i></i></button></div>'
        + '<div class="nv-tipi" role="radiogroup"></div><div class="nv-campi"></div><div class="nv-parti"></div></div><div class="nv-barra"></div></div>';
    document.body.appendChild(el); document.documentElement.classList.add('sb-locked');
    el.addEventListener('click', tocco); el.addEventListener('input', scritto); el.addEventListener('keydown', tasti); el.addEventListener('focusin', fuoco); el.addEventListener('change', cambiato); el.addEventListener('paste', incollato);
    /* i comandi della barra lavorano su quello che si sta scrivendo: toccarli non deve chiudere la tastiera */
    el.addEventListener('pointerdown', function (e) { if (e.target.closest('.nv-barra button')) e.preventDefault(); });
    var n = nome(); n.value = N.nome; disegna(); requestAnimationFrame(function () { if (el) el.classList.add('su'); }); n.focus();
    if (vv) { vv.addEventListener('resize', tastiera); vv.addEventListener('scroll', tastiera); } tastiera();
}
function via() {
    if (!el) return; var x = el; el = null; N = null; x.classList.remove('su'); setTimeout(function () { x.remove(); }, 260);
    document.documentElement.classList.remove('sb-locked'); if (vv) { vv.removeEventListener('resize', tastiera); vv.removeEventListener('scroll', tastiera); }
}
var vv = window.visualViewport;
function tastiera() { if (!el || !vv) return; var su = window.innerHeight - vv.height > 80; el.style.height = su ? vv.height + 'px' : ''; el.style.top = su ? vv.offsetTop + 'px' : ''; el.classList.toggle('tasti', su); }
function esci() {
    var qualcosa = N.nome.trim() || N.parti.some(function (p) { return p.nome.trim(); });
    if (!qualcosa) { via(); return; }
    foglio('<p class="nv-chiedi">' + esc(t('lascia')) + '</p><div class="nv-due"><button type="button" data-n="chiudiFoglio">' + esc(t('resta')) + '</button><button type="button" class="rosso" data-n="via">' + esc(t('lascia_si')) + '</button></div>');
}

/* =====================================================================
   disegnare
   ===================================================================== */
function nome() { return el.querySelector('.nv-nome input'); }
function disegna() { testaD(); partiD(); barra(); }
/* la forma del lavoro: sale fino all'esame, uguale ogni giorno, un'onda fino alla bandierina, un'onda e basta */
function forma(j, on) {
    var w = 70, h = 40, c = col(), a = on ? C.nome(c, S) : 'var(--nv-spento)', f = on ? C.tinta(c).pieno : 'var(--nv-spento)', p, x = '';
    if (j === 1) { for (var i = 0; i < 7; i++) x += '<rect x="' + (i * 64 / 6).toFixed(1) + '" y="20" width="6" height="18" rx="3" fill="' + a + '"/>'; return '<svg aria-hidden="true" width="70" height="40">' + x + '</svg>'; }
    if (j === 0) { p = 'M0 37 C28 37 42 30 64 7'; x = '<circle cx="64" cy="7" r="4.5" fill="' + (S || !on ? '#fff' : a) + '"' + (S ? '' : ' stroke="' + a + '" stroke-width="2"') + '/>'; }
    if (j === 2) { p = 'M0 24 C14 14 24.5 32 38.5 22 S63 18 61 26'; x = '<path d="M61 38 V6 h8 l-3 4 3 4 h-8" fill="none" stroke="' + (on ? '#FF9F0A' : a) + '" stroke-width="2.4" stroke-linejoin="round"/>'; }
    if (j === 3) p = 'M0 30 C17.5 16 28 38 42 26 S63 20 70 32';
    return '<svg aria-hidden="true" width="70" height="40"><path d="' + p + ' L' + (j === 2 ? 61 : j ? 70 : 64) + ' 40 L0 40 Z" fill="' + f + '" opacity="' + (on ? 0.45 : 0.22) + '"/><path d="' + p + '" fill="none" stroke="' + a + '" stroke-width="2.6" stroke-linecap="round"/>' + x + '</svg>';
}
var TIPI = ['esame', 'ogni', 'entro', 'libero'];
function campo(az, icona, testo, pieno, col_, dentro) { return '<' + (dentro ? 'label' : 'button type="button" data-n="' + az + '"') + ' class="nv-f' + (pieno ? '' : ' no') + '"><span style="color:' + (col_ || '') + '">' + ic(icona, 18, 2.3) + '</span><b>' + esc(testo) + '</b>' + (dentro || '') + '</' + (dentro ? 'label' : 'button') + '>'; }
function dataIn(v, di) { return '<input type="date" data-di="' + di + '" value="' + (v || '') + '" aria-label="' + esc(t('data')) + '">'; }
function mazzo() { return N.mazzo === null ? (N.tipo === 'esame' && !N.padre ? 'nuovo' : 0) : N.mazzo; }   // un esame porta con se' il suo mazzo, se non si dice altro
function testaD() {
    var c = col(), n = nome(); n.style.color = C.nome(c, S); el.style.setProperty('--c', c); el.style.setProperty('--pieno', C.tinta(c).pieno); el.style.setProperty('--nomec', C.nome(c, S)); el.style.setProperty('--filo', C.mix(c, S ? '#000000' : '#ffffff', S ? 0.45 : 0.5)); el.style.setProperty('--tenue', S ? C.mix(c, '#000000', 0.27) : C.mix(c, '#ffffff', 0.18));
    grande();
    el.querySelector('.nv-tipi').innerHTML = TIPI.map(function (k, j) { return '<button type="button" role="radio" aria-checked="' + (N.tipo === k) + '" data-n="tipo" data-v="' + k + '">' + forma(j, N.tipo === k) + '<b>' + esc(t(k)) + '</b></button>'; }).join('');
    var z = mazzo(), con = N.tipo === 'esame' || N.tipo === 'entro', p = N.padre ? P(N.padre) : null, or = S ? '#FFB340' : '#C77700';
    el.querySelector('.nv-campi').innerHTML = (p ? '<span class="nv-f"><span style="color:' + C.nome(N.base, S) + '">' + ic('cartella', 18, 2.1) + '</span><b>' + esc(t('dentro', { n: p.name })) + '</b></span>' : '')
        + (con ? campo('', 'data', N.data ? dataLunga(N.data) : t('data'), N.data, N.data ? or : '', dataIn(N.data, 0)) : '')
        + campo('tempo', 'tempo', tempi(N) || t('tempo'), N.giorno || N.tutto)
        + campo('mazzo', 'carte', z === 'nuovo' ? t('mazzo_nuovo') : z ? z.nome : t('mazzo_no'), z);
}
/* un nome lungo si rimpicciolisce finche' ci sta */
function grande() { var n = nome(); for (var z = 50; z >= 26; z -= 2) { n.style.fontSize = z + 'px'; if (n.scrollWidth <= n.clientWidth + 1) break; } }
function rigaD(p) {
    var c = coloreDi(p), f = ''; for (var i = 1; i <= p.liv; i++) f += '<i class="f" style="left:' + ((i - 1) * 22) + 'px"></i>';
    return '<div class="nv-r' + (p.liv === 1 ? ' l1' : '') + (p.id === N.cur ? ' on' : '') + '" data-id="' + p.id + '" style="padding-left:' + (p.liv * 22 - 1) + 'px;--rc:' + C.nome(c, S) + '">' + f
        + '<input type="text" maxlength="200" autocomplete="off" enterkeyhint="next" value="' + esc(p.nome) + '" placeholder="' + esc(N.parti.length > 1 ? t('parte') : t(N.parti[0].nome ? 'prima_parte_sola' : 'prima_parte')) + '" aria-label="' + esc(t('parte')) + '">'
        + (p.data || p.giorno || p.tutto ? '<button type="button" class="nv-det" data-n="tempo" data-v="' + p.id + '">' + (p.data ? '<span>' + ic('data', 13, 2.6) + '</span>' + esc(dataCorta(p.data)) : '') + (tempi(p) ? '<em>' + esc(tempi(p)) + '</em>' : '') + '</button>' : '') + '</div>';
}
function offerta(az, i, a, b) { return '<button type="button" class="nv-o" data-n="' + az + '"><i>' + ic(i, 22, 2) + '</i><span><b>' + esc(a) + '</b><small>' + esc(b) + '</small></span>' + ic('dx', 17, 2.5) + '</button>'; }
function vuoto() { return N.parti.length === 1 && !N.parti[0].nome.trim(); }
function partiD() {
    var v = vuoto(), h = el.querySelector('.nv-parti');
    h.innerHTML = N.parti.map(rigaD).join('') + (v ? '<div class="nv-oo">' + offerta('copia', 'carte', t('copia_da'), t('copia_sub')) + offerta('incolla', 'incolla', t('incolla'), t('incolla_sub')) + offerta('foto', 'foto', t('foto'), t('foto_sub')) + '</div>'
        : '<button type="button" class="nv-altra" data-n="altra">' + ic('piu', 20, 2.6) + esc(t('altra_parte')) + '</button>');
}
function barra() {
    var p = chi(), q = function (az, i, l, s, spento) { return '<button type="button" data-n="' + az + '" aria-label="' + esc(l) + '"' + (spento ? ' disabled' : '') + '>' + ic(i, s || 20, 2.3) + '</button>'; }, parte_ = p !== N;
    el.querySelector('.nv-barra').innerHTML = q('fuori', 'sx', t('fuori'), 20, !parte_ || p.liv < 2) + q('dentro', 'dx', t('dentro_liv'), 20, !parte_ || !puoEntrare(p))
        + '<button type="button" data-n="colore" data-v="' + (N.cur || 0) + '" aria-label="' + esc(t('colore')) + '"><u style="background:' + coloreDi(p) + '"></u></button>'
        + '<label aria-label="' + esc(t('data')) + '">' + ic('data', 20, 2.3) + dataIn(p.data, N.cur || 0) + '</label>' + q('tempo', 'tempo', t('tempo')) + '<s></s>' + q('copia', 'carte', t('copia_da'), 19) + q('incolla', 'incolla', t('incolla')) + q('foto', 'foto', t('foto'), 21);
}
function puoEntrare(p) { var i = N.parti.indexOf(p); return i > 0 && p.liv <= N.parti[i - 1].liv && p.liv < 5; }
function vaiA(id, fine) {
    N.cur = id; partiD(); barra(); var i = el.querySelector('.nv-r[data-id="' + id + '"] input'); if (!i) return; i.focus({ preventScroll: true }); if (fine !== false) i.setSelectionRange(i.value.length, i.value.length);
    i.closest('.nv-r').scrollIntoView({ block: 'nearest' });
}

/* =====================================================================
   scrivere
   ===================================================================== */
function scritto(e) {
    var i = e.target; if (i.closest('.nv-nome')) { N.nome = i.value; grande(); return; }
    if (i.type === 'color') { colora(i.value.toUpperCase()); return; }
    var r = i.closest('.nv-r'); if (!r) return; var v0 = vuoto(), p = N.parti.filter(function (x) { return x.id === +r.dataset.id; })[0]; p.nome = i.value;
    if (v0 !== vuoto()) { var a = i.selectionStart; vaiA(p.id, false); var n = el.querySelector('.nv-r[data-id="' + p.id + '"] input'); n.setSelectionRange(a, a); }
}
function fuoco(e) {
    var r = e.target.closest('.nv-r'), id = r ? +r.dataset.id : e.target.closest('.nv-nome input') ? 0 : null; if (id === null || id === N.cur) return;
    N.cur = id; el.querySelectorAll('.nv-r').forEach(function (x) { x.classList.toggle('on', +x.dataset.id === id); }); barra();
}
/* una parte porta con se' quelle che ha dentro quando cambia livello */
function livello(p, d) { var i = N.parti.indexOf(p), l = p.liv; p.liv += d; for (var j = i + 1; j < N.parti.length && N.parti[j].liv > l; j++) N.parti[j].liv = Math.max(1, Math.min(5, N.parti[j].liv + d)); }
function tasti(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (el.querySelector('.nv-fog')) chiudiFoglio(); else if (pagina) indietro(); else esci(); return; }
    var i = e.target, r = i.closest && i.closest('.nv-r');
    if (e.key === 'Enter' && i.closest('.nv-nome')) { e.preventDefault(); vaiA(N.parti[0].id); return; }
    if (!r || e.isComposing) return;
    var p = N.parti.filter(function (x) { return x.id === +r.dataset.id; })[0], k = N.parti.indexOf(p);
    if (e.key === 'Enter') {
        e.preventDefault();
        if (!p.nome.trim()) { if (p.liv > 1) { livello(p, -1); vaiA(p.id); } return; }
        var n = parte({ liv: N.parti[k + 1] && N.parti[k + 1].liv > p.liv ? p.liv + 1 : p.liv }); N.parti.splice(k + 1, 0, n); vaiA(n.id);
    } else if (e.key === 'Backspace' && !i.value) {
        e.preventDefault(); if (p.liv > 1 && !(N.parti[k + 1] && N.parti[k + 1].liv > p.liv)) { livello(p, -1); vaiA(p.id); return; }
        if (N.parti.length === 1) { N.cur = 0; nome().focus(); return; }
        N.parti.splice(k, 1); sistema(); vaiA(N.parti[Math.max(0, k - 1)].id);
    } else if (e.key === 'Tab') { e.preventDefault(); if (e.shiftKey ? p.liv > 1 : puoEntrare(p)) { livello(p, e.shiftKey ? -1 : 1); sistema(); vaiA(p.id); } }
    else if (e.key === 'ArrowDown' && N.parti[k + 1]) { e.preventDefault(); vaiA(N.parti[k + 1].id); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (k) vaiA(N.parti[k - 1].id); else nome().focus(); }
}
/* nessuno puo' stare due livelli piu' dentro di chi lo precede */
function sistema() { var l = 0; N.parti.forEach(function (p) { p.liv = Math.max(1, Math.min(p.liv, l + 1)); l = p.liv; }); }
/* incollare piu' righe in una parte: diventano tante parti */
function incollato(e) {
    if (!e.target.closest('.nv-r')) return; var x = (e.clipboardData || window.clipboardData).getData('text'); if (!/\n\s*\S/.test(x)) return;
    var l = window.StandoutElenco.leggi(x); if (l.length < 2) return; e.preventDefault(); aggiungi(l, chi() === N ? 1 : chi().liv);
}
function aggiungi(l, liv) {
    var p = chi() === N ? null : chi(), k = p ? N.parti.indexOf(p) : N.parti.length - 1, nuove = l.map(function (x) { x = parte(x); x.liv += (liv || 1) - 1; return x; });
    if (k >= 0 && !N.parti[k].nome.trim()) N.parti.splice(k, 1); else k++;
    Array.prototype.splice.apply(N.parti, [k, 0].concat(nuove)); if (N.parti.length > 300) { N.parti.length = 300; } sistema(); N.cur = 0; partiD(); barra();
    var r = el.querySelector('.nv-r[data-id="' + nuove[0].id + '"]'); if (r) r.scrollIntoView({ block: 'center' });
}
function cambiato(e) {
    var i = e.target;
    if (i.type === 'date') { var id = +i.dataset.di, p = id ? N.parti.filter(function (x) { return x.id === id; })[0] : N; if (!p) return; p.data = i.value || null; if (p === N && p.data && N.tipo !== 'esame' && N.tipo !== 'entro') N.tipo = 'entro'; testaD(); partiD(); barra(); }
    if (i.type === 'file') { var f = Array.prototype.slice.call(i.files || [], 0, 6); i.value = ''; if (f.length) leggiFoto(f); }
}

/* =====================================================================
   i fogli in basso: tempo, colore, mazzo
   ===================================================================== */
function foglio(html, dopo) {
    chiudiFoglio(true); if (document.activeElement && el.contains(document.activeElement)) document.activeElement.blur();
    var f = document.createElement('div'); f.className = 'nv-fog'; f.innerHTML = '<div role="dialog" aria-modal="true">' + html + '</div>'; f.addEventListener('click', function (e) { if (e.target === f) chiudiFoglio(); }); el.appendChild(f);
    requestAnimationFrame(function () { f.classList.add('su'); }); f._dopo = dopo; return f;
}
function chiudiFoglio(subito) { var f = el && el.querySelector('.nv-fog'); if (!f) return; f.classList.remove('su'); if (subito === true) f.remove(); else setTimeout(function () { f.remove(); }, 260); if (f._dopo) f._dopo(); }
function capo(n) { return '<div class="nv-ft"><b>' + esc(n) + '</b><button type="button" data-n="chiudiFoglio">' + esc(t('fine')) + '</button></div>'; }
var chiT = null;
function fTempo(p) {
    chiT = p; var g = [10, 15, 20, 25, 30, 40, 45, 60, 90, 120], h = [60, 120, 300, 600, 1200, 2400];
    var blocco = function (k, tit, l) { return '<div class="nv-tt"><span>' + esc(tit) + '</span><div><button type="button" data-n="passo" data-v="' + k + ',-1" aria-label="' + esc(t('meno')) + '">' + ic('meno', 19, 2.6) + '</button><b>' + (p[k] ? hm(p[k]) : '–') + '</b><button type="button" class="pi" data-n="passo" data-v="' + k + ',1" aria-label="' + esc(t('piu')) + '">' + ic('piu', 19, 2.6) + '</button></div><p>' + [0].concat(l).map(function (m) { return '<button type="button" data-n="metti" data-v="' + k + ',' + m + '" aria-pressed="' + (p[k] === m) + '">' + (m ? hm(m) : esc(t('nessuno'))) + '</button>'; }).join('') + '</p></div>'; };
    var d = capo(t('tempo_di', { n: (p.nome || '').trim() || t(p === N ? 'nuovo' : 'parte') })) + blocco('giorno', t('ogni_giorno'), g) + blocco('tutto', t('tutto'), h), f = el.querySelector('.nv-fog');
    if (f && f._t) { var s = Array.prototype.map.call(f.querySelectorAll('p'), function (x) { return x.scrollLeft; }); f.firstChild.innerHTML = d; f.querySelectorAll('p').forEach(function (x, i) { x.scrollLeft = s[i]; }); } else { f = foglio(d, function () { testaD(); partiD(); barra(); }); f._t = true; }
}
var chiC = null;
function fColore(p) {
    chiC = p; var c = coloreDi(p).toUpperCase(), f = el.querySelector('.nv-fog'), suo = p === N ? !!N.colore : !!p.colore;
    var d = capo(t('colore')) + '<div class="nv-cc">' + COLORI.map(function (x) { return '<button type="button" data-n="col" data-v="' + x + '" style="background:' + x + '" aria-label="' + x + '" aria-pressed="' + (x === c) + '">' + (x === c ? ic('ok', 20, 3.2) : '') + '</button>'; }).join('') + '</div>'
        + (p !== N || N.padre ? '<button type="button" class="nv-v" data-n="come"><b>' + esc(t('come_sopra')) + '</b>' + (suo ? '' : ic('ok', 20, 2.8)) + '</button>' : '') + '<label class="nv-v"><b>' + esc(t('altro_colore')) + '</b><i></i><input type="color" value="' + c + '" aria-label="' + esc(t('altro_colore')) + '"></label>';
    if (f && f._c) f.firstChild.innerHTML = d; else { f = foglio(d); f._c = true; }
}
function colora(v) { if (chiC) chiC.colore = v; testaD(); partiD(); barra(); }
function fMazzo() {
    var z = mazzo(), r = function (v, n, on) { return '<button type="button" class="nv-v" data-n="mazzoE" data-v="' + v + '"><b>' + esc(n) + '</b>' + (on ? ic('ok', 20, 2.8) : v === 'scegli' ? ic('dx', 17, 2.5) : '') + '</button>'; };
    foglio(capo(t('mazzo')) + r('nuovo', t('mazzo_nuovo'), z === 'nuovo') + (window.csOpen ? r('scegli', z && z.nome ? z.nome : t('mazzo_scegli'), z && z.nome) : '') + r('no', t('mazzo_senza'), !z));
}
var ascolta = null;
function scegliMazzo() {
    var m = document.getElementById('cs-modal-category'); if (!m) return; if (ascolta) document.removeEventListener('categoryselected', ascolta);
    if (window.prScegliDeck && window.prScegliDeck.ascolta) document.removeEventListener('categoryselected', window.prScegliDeck.ascolta);
    ascolta = function (e) {
        document.removeEventListener('categoryselected', ascolta); ascolta = null; if (!N) return;
        var id = e.detail ? +e.detail.id : 0, gia = id && window.prMazzoPreso ? window.prMazzoPreso(id) : null;
        var prendi = function () { if (!N) return; N.mazzo = id ? { id: id, nome: e.detail.name || '', sposta: !!gia } : 0; testaD(); };
        if (!gia) prendi(); else if (gia.tipo !== 'lui') window.prToast(gia.frase); else window.prMazzoChiedi(gia, function () { window.prCloseConfirm(); prendi(); });
    };
    document.addEventListener('categoryselected', ascolta); window.csOpen(m);
}

/* =====================================================================
   le altre pagine: copiare, incollare, la foto
   ===================================================================== */
var pagina = null;
function apriPagina(k, titolo, dx, corpo, sotto, sx) {
    var v = el.querySelector('.nv-p[data-p="due"]'), c = document.createElement('div'); c.className = 'nv-p'; c.dataset.p = 'due';
    c.innerHTML = '<header><button type="button" data-n="' + (sx ? 'indietro' : 'chiudiP') + '">' + esc(t(sx ? 'indietro' : 'annulla')) + '</button><b>' + esc(titolo) + '</b>' + (dx || '<span></span>') + '</header><div class="nv-c">' + corpo + '</div>' + (sotto || '');
    if (v) v.remove(); el.appendChild(c); pagina = k; el.classList.add('due'); if (k !== 'incolla' && document.activeElement && el.contains(document.activeElement)) document.activeElement.blur(); return c;
}
function chiudiP() { var v = el.querySelector('.nv-p[data-p="due"]'); if (v) v.remove(); pagina = null; L = null; el.classList.remove('due'); }
function indietro() { if (pagina === 'trovate' && testoIncollato !== null) { fIncolla(); return; } var era = pagina; chiudiP(); if (era === 'copia') fCopia(); }

/* --- una lista con le spunte: togliere un padre toglie anche le sue parti --- */
var L = null;   // { parti, on:{}, … }
function quante() { return L.parti.filter(function (p, i) { return L.on[i]; }).length; }
function spunte() {
    var c = col();
    return '<div class="nv-sp">' + L.parti.map(function (p, i) {
        var on = L.on[i], g = L.min === false ? 0 : p.giorno, h = L.min === false ? 0 : p.tutto, d = L.date === false ? null : L.sposta && p.data ? sposta(p.data, L.sposta) : p.data;
        return '<button type="button" role="checkbox" aria-checked="' + !!on + '" class="' + (p.liv === 1 ? 'l1' : '') + '" data-n="spunta" data-v="' + i + '" style="padding-left:' + ((p.liv - 1) * 26) + 'px;--rc:' + C.nome(p.colore || c, S) + '"><i>' + (on ? ic('ok', 14, 3.8) : '') + '</i><b>' + esc(p.nome) + '</b><span>' + (d ? '<u>' + ic('data', 13, 2.6) + '</u>' + esc(dataCorta(d)) : '') + (g || h ? '<em>' + esc(tempi({ giorno: g, tutto: h })) + '</em>' : '') + '</span></button>';
    }).join('') + '</div>';
}
function bottone() { var n = quante(); return '<div class="nv-giu"><button type="button" data-n="aggiungiL"' + (n ? '' : ' disabled') + '>' + esc(n === 1 ? t('aggiungi_1') : t('aggiungi_n', { n: n })) + '</button></div>'; }
function rifaiL() { var v = el.querySelector('.nv-p[data-p="due"]'), s = v.querySelector('.nv-sp'), g = v.querySelector('.nv-giu'), q = v.querySelector('.nv-quante'); s.outerHTML = spunte(); g.outerHTML = bottone(); if (q) q.textContent = t('n_di_m', { n: quante(), m: L.parti.length }); }
function trovate(l, titolo, sotto, prima) {
    L = { parti: l, on: {} }; l.forEach(function (p, i) { L.on[i] = true; });
    apriPagina('trovate', titolo, '', (prima || '') + '<h2>' + esc(l.length === 1 ? t('trovata_1') : t('trovate_n', { n: l.length })) + '</h2><p class="nv-sub">' + esc(sotto) + '</p>' + spunte(), bottone(), true);
}

/* --- copiare --- */
function fCopia() {
    var m = document.getElementById('ps-modal-copia'); if (!m || !window.psOpen) return; var tutti = Object.keys(typeof PROJ_LOOKUP === 'undefined' ? {} : PROJ_LOOKUP).map(Number), figli = {};
    tutti.forEach(function (id) { var p = P(id); if (p.parent_id) figli[p.parent_id] = (figli[p.parent_id] || 0) + 1; });
    /* simili: i fratelli che hanno delle parti; per un progetto nuovo, quelli che ne hanno di piu' */
    var s = tutti.filter(function (id) { return figli[id] && (+P(id).parent_id || 0) === N.padre && id !== N.padre; }).sort(function (a, b) { return figli[b] - figli[a]; }).slice(0, 2);
    m._simili = { testo: t('simili'), id: s }; m.setAttribute('data-ps-current', '0'); window.psOpen(m);
}
document.addEventListener('projectselected', function (e) {
    if (!el || !e.detail || e.detail.uid !== 'copia' || !e.detail.id) return; var id = e.detail.id, p = P(id) || { name: e.detail.name, color: e.detail.color };
    var m = document.getElementById('ps-modal-copia'); if (m && window.psClose) window.psClose(m);
    fetch('progetti.php?ajax=parti_di', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'id=' + id }).then(function (r) { return r.json(); }).then(function (d) {
        if (!el) return; if (!d || !d.ok) throw 0; if (!d.parti.length) { toast(t('senza_parti')); return; }
        /* le date si spostano insieme: la scadenza del vecchio va su quella del nuovo */
        var date = d.parti.map(function (x) { return x.data; }).filter(Boolean).sort(), da = p.data_scadenza || date[date.length - 1] || null, note = d.parti.some(function (x) { return x.nota; }), mm = d.parti.some(function (x) { return x.giorno || x.tutto; });
        L = { parti: d.parti, on: {}, min: mm, date: date.length > 0, note: false, sposta: da && N.data && date.length ? giorni(da, N.data) : 0 }; d.parti.forEach(function (x, i) { L.on[i] = true; });
        var sw = function (k, n) { return '<button type="button" class="nv-sw" role="switch" aria-checked="' + !!L[k] + '" data-n="sw" data-v="' + k + '"><b>' + esc(n) + '</b><i></i></button>'; };
        var ore = d.parti.some(function (x) { return x.tutto; }) && !d.parti.some(function (x) { return x.giorno; });
        apriPagina('copia', t('copia_da'), '', '<h2 style="color:' + C.nome(/^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#8E8E93', S) + '">' + esc(p.name) + '</h2><p class="nv-sub">' + esc(t('va_in', { n: N.nome.trim() || t('nuovo') })) + '</p><div class="nv-lab"><span>' + esc(t('che_copiare')) + '</span><b class="nv-quante">' + esc(t('n_di_m', { n: quante(), m: L.parti.length })) + '</b></div>' + spunte()
            + (mm || date.length || note ? '<div class="nv-sws">' + (mm ? sw('min', t(ore ? 'copia_ore' : 'copia_min')) : '') + (date.length ? sw('date', L.sposta ? t('copia_date_a', { d: dataLunga(N.data) }) : t('copia_date')) : '') + (note ? sw('note', t('copia_note')) : '') + '</div>' : ''), bottone(), true);
    }).catch(function () { toast(t('errore')); });
});

/* --- incollare --- */
var testoIncollato = null;
function fIncolla() {
    var c = apriPagina('incolla', t('incolla'), '<button type="button" class="si" data-n="leggi">' + esc(t('leggi')) + '</button>', '<textarea class="nv-ta" spellcheck="false" autocapitalize="sentences" placeholder="' + esc(t('incolla_ph')) + '" aria-label="' + esc(t('incolla')) + '"></textarea><p class="nv-aiuto">' + esc(t('incolla_aiuto')) + '</p>'), a = c.querySelector('textarea');
    a.value = testoIncollato || ''; a.focus();
}

/* --- la foto --- */
function fFoto() { var i = el.querySelector('input[type=file]'); if (!i) { i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.multiple = true; i.hidden = true; el.appendChild(i); } i.click(); }
/* rimpicciolita prima di partire: 1600 pixel bastano per leggere, e il telefono non manda 10 MB */
function piccola(f) {
    return new Promise(function (si, no) {
        var u = URL.createObjectURL(f), m = new Image(); m.onload = function () { var q = Math.min(1, 1600 / Math.max(m.naturalWidth, m.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(m.naturalWidth * q); c.height = Math.round(m.naturalHeight * q); c.getContext('2d').drawImage(m, 0, 0, c.width, c.height); URL.revokeObjectURL(u); si(c.toDataURL('image/jpeg', 0.82)); };
        m.onerror = no; m.src = u;
    });
}
function leggiFoto(files) {
    testoIncollato = null;
    Promise.all(files.map(piccola)).then(function (l) {
        if (!el) return; var foto = '<div class="nv-foto">' + l.map(function (x) { return '<img alt="" src="' + x + '">'; }).join('') + '</div>';
        var c = apriPagina('foto', t('foto'), '', foto + '<div class="nv-attesa"><i></i><span>' + esc(t('leggo')) + '</span></div>');
        return manda('leggi_foto', { foto: l.map(function (x) { return x.slice(x.indexOf(',') + 1); }) }).then(function (d) {
            if (!el || !c.isConnected) return; if (!N.nome.trim() && d.titolo) { N.nome = d.titolo; nome().value = d.titolo; grande(); }
            trovate(d.parti, t('foto'), t(d.parti.some(function (p) { return p.tutto; }) ? 'ore_corso' : 'togli'), foto);
        }).catch(function (e) { if (!el || !c.isConnected) return; c.querySelector('.nv-attesa').outerHTML = '<div class="nv-attesa"><span>' + esc(e.message || t('foto_no')) + '</span><button type="button" data-n="foto">' + esc(t('altra_foto')) + '</button></div>'; });
    }).catch(function () { toast(t('foto_no')); });
}

/* =====================================================================
   i tocchi
   ===================================================================== */
function trova(v) { return +v ? N.parti.filter(function (p) { return p.id === +v; })[0] || N : N; }
var AZ = {
    esci: esci, via: function () { via(); }, chiudiFoglio: chiudiFoglio, chiudiP: chiudiP, indietro: indietro, fatto: salva,
    tipo: function (v) { N.tipo = v; if (v === 'ogni' && !N.giorno) N.giorno = 30; testaD(); },
    tempo: function (v) { fTempo(v !== undefined ? trova(v) : chi()); }, colore: function (v) { fColore(v !== undefined ? trova(v) : chi()); }, mazzo: fMazzo,
    mazzoE: function (v) { chiudiFoglio(); if (v === 'scegli') { scegliMazzo(); return; } N.mazzo = v === 'nuovo' ? 'nuovo' : 0; testaD(); },
    col: function (v) { colora(v); fColore(chiC); }, come: function () { chiC.colore = null; colora(null); fColore(chiC); },
    metti: function (v) { v = v.split(','); chiT[v[0]] = +v[1]; fTempo(chiT); },
    passo: function (v) { v = v.split(','); var k = v[0], d = +v[1], m = chiT[k], p = k === 'giorno' ? 5 : m + (d < 0 ? -1 : 0) < 120 ? 30 : 60; chiT[k] = Math.max(0, Math.min(k === 'giorno' ? 600 : 600000, m + d * p)); fTempo(chiT); },
    fuori: function () { var p = chi(); if (p !== N && p.liv > 1) { livello(p, -1); sistema(); vaiA(p.id); } }, dentro: function () { var p = chi(); if (p !== N && puoEntrare(p)) { livello(p, 1); sistema(); vaiA(p.id); } },
    altra: function () { var u = N.parti[N.parti.length - 1]; if (u.nome.trim()) { u = parte({ liv: u.liv }); N.parti.push(u); } vaiA(u.id); },
    copia: fCopia, incolla: function () { fIncolla(); }, foto: fFoto,
    leggi: function () { var a = el.querySelector('.nv-ta'), l = window.StandoutElenco.leggi(a.value); testoIncollato = a.value; if (!l.length) { a.focus(); return; } trovate(l, t('incolla'), t('togli')); },
    spunta: function (v) { v = +v; var on = !L.on[v], l = L.parti[v].liv; L.on[v] = on; for (var j = v + 1; j < L.parti.length && L.parti[j].liv > l; j++) L.on[j] = on; if (on) for (j = v - 1; j >= 0 && l > 1; j--) if (L.parti[j].liv < l) { L.on[j] = true; l = L.parti[j].liv; } rifaiL(); },
    sw: function (v, b) { L[v] = !L[v]; b.setAttribute('aria-checked', L[v]); rifaiL(); },
    aggiungiL: function () {
        var l = L.parti.filter(function (p, i) { return L.on[i]; }).map(function (p) { return { nome: p.nome, liv: p.liv, colore: p.colore, data: L.date === false || !p.data ? null : L.sposta ? sposta(p.data, L.sposta) : p.data, giorno: L.min === false ? 0 : p.giorno, tutto: L.min === false ? 0 : p.tutto, nota: L.note ? p.nota : '' }; });
        testoIncollato = null; chiudiP(); aggiungi(l, chi() === N ? 1 : chi().nome.trim() ? chi().liv : 1);
    }
};
function tocco(e) { var b = e.target.closest('[data-n]'); if (!b || b.disabled || !AZ[b.dataset.n]) return; buzz(5); AZ[b.dataset.n](b.dataset.v, b); }

/* ---------------- salvare ---------------- */
function salva() {
    if (!N.nome.trim()) { toast(t('serve_nome')); nome().focus(); return; }
    var b = el.querySelector('[data-n=fatto]'), z = mazzo(), con = N.tipo === 'esame' || N.tipo === 'entro'; b.disabled = true;
    manda('crea_albero', { nome: N.nome.trim(), colore: N.colore, padre: N.padre, data: con ? N.data : null, esame: N.tipo === 'esame', giorno: N.giorno, tutto: N.tutto, mazzo: z && z.id ? z.id : z, sposta: !!(z && z.sposta),
        parti: N.parti.filter(function (p) { return p.nome.trim(); }).map(function (p) { return { nome: p.nome.trim(), liv: p.liv, colore: p.colore, data: p.data, giorno: p.giorno, tutto: p.tutto, nota: p.nota }; }) })
        .then(function (d) {
            var qui = window.PG ? window.PG.id : 0;
            if (N && N.padre && qui) { if (N.padre !== qui) { try { sessionStorage.setItem('pr_ramo_nuovo', String(N.padre)); } catch (e) {} } location.reload(); }   // un sotto-progetto: si resta dove si era
            else location.href = 'progetti.php?id=' + d.id;
        })
        .catch(function (e) { b.disabled = false; toast(e.message || t('errore')); });
}
return { apri: apri };
})();
