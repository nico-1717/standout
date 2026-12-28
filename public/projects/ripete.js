/* =====================================================================
   ripete.js — i giorni in cui un progetto si ripete («1h ogni giorno»), nel foglio in vetro (foglio_vetro.css).
   La stessa finestra per la pagina pomodoro (pomodoro_pagina.js) e per la pagina di un progetto (progetto.js).
     var R = window.Ripete({ velo, foglio, dove(id, nome), base(r), salva(dati, poi) });
     R.cambia(ripetizione, torna)   la finestra di uno che si ripete gia'
     R.giorni(progetto, torna)      la finestra di uno nuovo: in quali giorni e quanto
     R.apri(html, nome), R.chiudi(), R.fa = { nome: funzione }, R.chiudendo   il foglio, anche per altro
   Si salva chiudendo, in qualunque modo. Le stesse regole nell'app: src/features/pomodoro/RepeatWindow.tsx.
   ===================================================================== */
window.Ripete = function (o) {
'use strict';
var P = window.PomoPagina, R = { fa: {}, chiudendo: null };
var LINGUA = !T.lingua || T.lingua === 'en' ? 'en-GB' : T.lingua;   // «28 January», «Mon, Wed and Fri»
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }
var FATTO = '<svg class="l" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.6 4.6L19 7.4"/></svg>';

/* ---- il foglio ---- */
var velo = o.velo, foglio = o.foglio, focusPrima = null;
function apri(html, nome) {
    if (!velo.classList.contains('show')) focusPrima = document.activeElement;
    foglio.classList.remove('alto'); foglio.innerHTML = '<span class="pp-presa" aria-hidden="true"></span>' + html; foglio.setAttribute('aria-label', nome || '');
    velo.classList.add('show'); document.body.classList.add('pp-aperto'); foglio.scrollTop = 0; R.chiudendo = null;
}
/* `chiudendo`: cosa fare quando il foglio aperto si chiude, in qualunque modo (i minuti dei giorni si salvano cosi') */
function chiudi() {
    var c = R.chiudendo; R.chiudendo = null; if (c) c();
    velo.classList.remove('show'); document.body.classList.remove('pp-aperto');
    if (focusPrima && focusPrima.focus) try { focusPrima.focus({ preventScroll: true }); } catch (e) {}
}
velo.addEventListener('click', function (e) { if (e.target === velo) chiudi(); });
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && velo.classList.contains('show')) chiudi(); });
/* cosa fanno i pulsanti del foglio aperto: data-f = nome, data-v = valore */
foglio.addEventListener('click', function (e) { var b = e.target.closest('[data-f]'); if (b && R.fa[b.getAttribute('data-f')]) R.fa[b.getAttribute('data-f')](b.getAttribute('data-v'), b); });
/* il titolo grande con sotto una riga, e un tasto a destra; il tasto bianco in fondo e' quello che fa */
function testa(titolo, sotto, tasto, f, icona) {
    return '<div class="pp-testa"><div><h2>' + esc(titolo) + '</h2>' + (sotto ? '<p>' + esc(sotto) + '</p>' : '') + '</div>' + (tasto ? '<button type="button" class="pp-pill" data-f="' + f + '">' + (icona || '') + esc(tasto) + '</button>' : '') + '</div>';
}
function fondo(testo, spento) { return '<button type="button" class="pp-bianco" data-f="dx"' + (spento ? ' disabled' : '') + '>' + esc(testo) + '</button>'; }

/* ---- le parole ---- */
function nomiGiorni(sett) {
    var q = P.qualiGiorni(sett);
    return q === 'tutti' ? T('pomodoro.pp_ogni_giorno') : q === 'feriali' ? T('pomodoro.pp_feriali') : elencoGiorni(q);
}
function giorno(i, come) { return new Date(2024, 0, 1 + i).toLocaleDateString(LINGUA, { weekday: come }); }   // il primo gennaio 2024 era lunedi'
function elencoGiorni(l) {
    var n = l.map(function (i) { return giorno(i, l.length > 2 ? 'short' : 'long'); });
    return n.length > 1 ? T('pomodoro.pp_e', { a: n.slice(0, -1).join(', '), b: n[n.length - 1] }) : n[0];
}
function oggiISO() { var d = new Date(); return d.getFullYear() + '-' + P.due(d.getMonth() + 1) + '-' + P.due(d.getDate()); }
function dataLunga(iso) { var d = new Date(iso + 'T12:00:00'); return d.toLocaleDateString(LINGUA, { day: 'numeric', month: 'long', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); }
var PIU = '<svg class="l" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>', AVANTI = '<svg class="l" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
function voce(f, nome, valore, freccia, classe) { return '<button type="button" class="pp-voce' + (classe ? ' ' + classe : '') + '" data-f="' + f + '"><b>' + esc(nome) + '</b><span>' + esc(valore || '') + '</span>' + (freccia ? AVANTI : '') + '</button>'; }

function tuttiZero(l) { return !l.some(function (m) { return m > 0; }); }

/* le sette colonne: si trascinano, si toccano (mette e toglie il giorno), o con le frecce */
function colonne() {
    var oggi = P.giornoDellaSettimana(Date.now()), h = '';
    for (var i = 0; i < 7; i++) h += '<div class="pp-col' + (i === oggi ? ' oggi' : '') + '" role="slider" tabindex="0" data-i="' + i + '" aria-valuemin="0" aria-valuemax="600" aria-label="' + esc(T('pomodoro.pp_minuti_di', { giorno: giorno(i, 'long') })) + '"><em></em><i>' + PIU + '</i><span>' + esc(giorno(i, 'short').replace('.', '')) + '</span></div>';
    return '<div class="pp-colonne">' + h + '</div>';
}
function viviColonne(sett, base, cambiato) {
    var box = foglio.querySelector('.pp-colonne'), cc = [].slice.call(box.children), tolti = [];
    function mostra() {
        var max = Math.max(60, Math.max.apply(null, sett));
        cc.forEach(function (c, i) {
            var m = sett[i]; c.classList.toggle('vuota', !m);
            c.querySelector('i').style.height = m ? Math.max(20, Math.round(m / max * 164)) + 'px' : '';
            c.querySelector('em').textContent = m ? P.breve(m * 60) : '';
            c.setAttribute('aria-valuenow', m); c.setAttribute('aria-valuetext', m ? P.breve(m * 60) : '0');
        });
        if (cambiato) cambiato();
    }
    function tocca(i) { if (sett[i]) { tolti[i] = sett[i]; sett[i] = 0; } else sett[i] = tolti[i] || base(); buzz(8); mostra(); }
    var presa_ = null;
    box.addEventListener('pointerdown', function (e) {
        var c = e.target.closest('.pp-col'); if (!c || (e.button && e.button > 0)) return;
        presa_ = { i: +c.getAttribute('data-i'), y: e.clientY, da: sett[+c.getAttribute('data-i')], mossa: false };
        try { box.setPointerCapture(e.pointerId); } catch (x) {} c.classList.add('presa');
    });
    box.addEventListener('pointermove', function (e) {
        if (!presa_) return; var dy = presa_.y - e.clientY;
        if (!presa_.mossa && Math.abs(dy) < 6) return; presa_.mossa = true;
        var m = P.sposta(presa_.da, Math.round(dy / 13)); if (m === sett[presa_.i]) return;
        sett[presa_.i] = m; buzz(5); mostra();
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { box.addEventListener(n, function () { if (!presa_) return; var p = presa_; presa_ = null; cc[p.i].classList.remove('presa'); if (n === 'pointerup' && !p.mossa) tocca(p.i); }); });
    box.addEventListener('keydown', function (e) {
        var c = e.target.closest('.pp-col'); if (!c) return; var i = +c.getAttribute('data-i');
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tocca(i); return; }
        var d = { ArrowUp: 1, ArrowDown: -1, PageUp: 3, PageDown: -3 }[e.key]; if (d) { e.preventDefault(); sett[i] = P.sposta(sett[i], d); mostra(); return; }
        d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); cc[(i + d + 7) % 7].focus(); }
    });
    mostra(); return mostra;
}

/* cambiare: si salva chiudendo, in qualunque modo */
function foglioRipete(b, prima, torna) {
    var dove = o.dove(b.id, b.nome), oggi = P.giornoDellaSettimana(Date.now()), sempre = P.qualiGiorni(b.settimana) === 'tutti';
    apri(testa(b.nome, (dove ? dove + '. ' : '') + T('pomodoro.pp_trascina'), T('pomodoro.storico_fatto'), 'dx') + colonne()
        + '<div class="pp-voci">' + voce('fino', T('pomodoro.pp_fino_a'), b.fino ? dataLunga(b.fino) : T('pomodoro.pp_lo_tolgo'), true)
        + (b.settimana[oggi] || b.salta ? voce('no', T('pomodoro.pp_oggi_no'), T(b.salta ? 'pomodoro.pp_saltato' : 'pomodoro.pp_salta'), false) : '')
        + voce('via', T(sempre ? 'pomodoro.pp_smetti' : 'pomodoro.pp_smetti2'), '', false, 'via') + '</div>', b.nome);
    viviColonne(b.settimana, function () { return Math.max.apply(null, prima.settimana); });
    function salva() {
        var vuota = tuttiZero(b.settimana);
        if (!vuota && b.settimana.join() === prima.settimana.join() && b.fino === prima.fino && b.salta === (prima.salta === oggiISO() ? prima.salta : null)) return;
        o.salva({ project_id: b.id, settimana: vuota ? '' : b.settimana.join(), fino: b.fino || '', salta: b.salta || '' }, torna);
        return true;
    }
    function finito() { if (!torna) { chiudi(); return; } R.chiudendo = null; if (!salva()) torna(); }   // dall'elenco si torna all'elenco
    R.chiudendo = salva;
    R.fa = {
        dx: finito,
        fino: function () { foglioFino(b, function () { foglioRipete(b, prima, torna); }, salva); },
        no: function () { b.salta = b.salta ? null : oggiISO(); buzz(8); if (b.salta) finito(); else foglioRipete(b, prima, torna); },
        via: function () { b.settimana = [0, 0, 0, 0, 0, 0, 0]; finito(); }
    };
}
/* fino a quando */
function foglioFino(b, indietro, salva) {
    var mese = new Date(); mese.setMonth(mese.getMonth() + 1); var fra = mese.getFullYear() + '-' + P.due(mese.getMonth() + 1) + '-' + P.due(mese.getDate());
    var riga = function (f, nome, valore, on) { return '<button type="button" class="pp-voce" data-f="' + f + '" aria-pressed="' + (on ? 'true' : 'false') + '"><b>' + esc(nome) + '</b><span>' + esc(valore) + '</span>' + (on ? FATTO : '') + '</button>'; };
    apri(testa(T('pomodoro.pp_fino_a'), b.nome, T('comune.indietro'), 'sx') + '<div class="pp-voci">'
        + riga('mai', T('pomodoro.pp_lo_tolgo').replace(/^./, function (c) { return c.toUpperCase(); }), T('pomodoro.pp_lo_tolgo_s'), !b.fino) + riga('mese', T('pomodoro.pp_un_mese'), dataLunga(fra), b.fino === fra)
        + '<label class="pp-voce"><b>' + esc(T('pomodoro.pp_un_giorno')) + '</b><span>' + esc(b.fino && b.fino !== fra ? dataLunga(b.fino) : '') + '</span>' + (b.fino && b.fino !== fra ? FATTO : AVANTI) + '<input type="date" min="' + oggiISO() + '" value="' + (b.fino || '') + '" aria-label="' + esc(T('pomodoro.pp_un_giorno')) + '"></label></div>', T('pomodoro.pp_fino_a'));
    R.chiudendo = salva;
    var i = foglio.querySelector('input');
    i.addEventListener('click', function () { try { i.showPicker(); } catch (e) {} });
    i.addEventListener('change', function () { if (/^\d{4}-\d\d-\d\d$/.test(i.value) && i.value >= oggiISO()) { b.fino = i.value; indietro(); } });
    R.fa = { sx: indietro, mai: function () { b.fino = null; indietro(); }, mese: function () { b.fino = fra; indietro(); } };
}

/* uno nuovo: in quali giorni (con r.tutti ci sono gia' tutti e sette, da cambiare) */
function foglioGiorni(r, torna) {
    var base = o.base(r), sett = [0, 0, 0, 0, 0, 0, 0].map(function () { return r.tutti ? base : 0; }), dove = o.dove(r.id, r.nome);
    apri(testa(r.nome, (dove ? dove + '. ' : '') + T('pomodoro.pp_tocca_g'), T('comune.annulla'), 'sx') + colonne()
        + '<div class="pp-detto"><b></b><button type="button" class="pp-pill" data-f="uguali">' + esc(T('pomodoro.pp_stessi')) + '</button></div>' + fondo(T('comune.aggiungi'), true), r.nome);
    var detto = foglio.querySelector('.pp-detto b'), ok = foglio.querySelector('.pp-bianco');
    var mostra = viviColonne(sett, function () { return Math.max.apply(null, sett) || base; }, function () {
        var q = P.qualiGiorni(sett), no = tuttiZero(sett), dur = no ? '' : P.minutiSettimana(sett); ok.disabled = no;
        detto.textContent = no ? T('pomodoro.pp_scegli_g') : q === 'tutti' ? T('pomodoro.pp_ogni_g', { dur: dur }) : q === 'feriali' ? T('pomodoro.pp_feriali') + ', ' + dur : T('pomodoro.pp_ogni', { giorni: elencoGiorni(q), dur: dur });
    });
    R.fa = {
        sx: torna || chiudi,
        uguali: function () { var m = Math.max.apply(null, sett) || base; for (var i = 0; i < 7; i++) sett[i] = m; buzz(8); mostra(); },
        dx: function () { o.salva({ project_id: r.id, settimana: sett.join(), fino: '', salta: '' }, torna); if (!torna) chiudi(); }
    };
}

R.apri = apri; R.chiudi = chiudi; R.testa = testa; R.fondo = fondo; R.voce = voce; R.PIU = PIU; R.AVANTI = AVANTI; R.FATTO = FATTO; R.nomiGiorni = nomiGiorni; R.oggiISO = oggiISO; R.dataLunga = dataLunga;
R.elencoGiorni = elencoGiorni; R.giorno = giorno; R.cambia = foglioRipete; R.giorni = foglioGiorni;
return R;
};
