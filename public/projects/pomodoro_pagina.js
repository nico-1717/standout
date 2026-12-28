/* =====================================================================
   STANDOUT — POMODORO_PAGINA.JS
   La pagina pomodoro: disegna quello che dice il motore (pomodoro_core.js) e gli passa le azioni. I conti
   stanno nel motore e in pomodoro_pagina_logica.js.
   La pagina e' una schermata sola del colore del progetto e cambia con la fase (body[data-phase]):
     idle          il tempo grande, Start, «ho iniziato prima», cosa c'e' da fare oggi, la riga di oggi
     running       una delle tre viste (body[data-vista]): cerchio, clessidra (senza il tempo), tempo grande
     paused_task   la stessa vista, ferma; dopo un quarto d'ora chiede com'e' andata (body.pp-dimenticata)
     pausa_*       l'anello verde-acqua e la scena che si muove
     completed     la schermata finale: il tempo in piu' si aggiunge con un tocco
   ===================================================================== */
(function () {
'use strict';
var STATE0 = window.STATE0, P = window.PomoPagina, Core = window.PomoCore;
var $ = function (id) { return document.getElementById(id); };

var mode = STATE0.settings.ultima_modalita;               // 0 timer, 1 cronometro
var stile = STATE0.settings.stile;                         // cerchio | clessidra | tempo
var soliti = { f: STATE0.settings.ultima_durata_pomodoro_min, b: STATE0.settings.ultima_durata_pausa_min };
var durF = soliti.f, durB = soliti.b;
var finoMs = null;                                         // «fino alle»: vince su durF, finche' non passa
var projectId = 0, projectName = '', projectColor = '';
var giornata = STATE0.giornata || { oggi: [], settimana: {}, recenti: [], fare: [] };
var phase = 'idle';        // idle | running | paused_task | completed | pausa_running | pausa_done
var activeSessionId = null, activeMode = 0, activeDurataMin = null;
var inizioMs = null;                                       // quando e' cominciata (per «dalle 14:28» e la fine)
var segmentStartMs = null, accumulatedSec = 0, completedEndMs = null, pausaDaMs = null;
var pausaStartMs = null, pausaDurataMin = null;
var tickTimer = null, notifiedEnd = false, notifiedPausaEnd = false;
var DIMENTICATA_SEC = 900;
var VISTE = ['cerchio', 'clessidra', 'tempo'];

/* lo storico, aprendo «Aggiungi», parte dal progetto scelto qui */
window.pomoProgettoScelto = function () { return { id: parseInt(projectId, 10) || 0, name: projectName || '', color: projectColor || '' }; };

/* Le preferenze (obiettivo, promemoria, durate dei progetti). Una copia resta nel browser: serve finche' la
   colonna nel database non c'e'. */
var prefs = P.preferenze(STATE0.prefs || (function () { try { return JSON.parse(localStorage.getItem('standout_pomo_prefs') || 'null'); } catch (e) { return null; } })());
function salvaPrefs() {
    try { localStorage.setItem('standout_pomo_prefs', JSON.stringify(prefs)); } catch (e) {}
    post('salva_prefs', { prefs: JSON.stringify(prefs) }).catch(function () {});
}
function uuidDi(id) { return (STATE0.project_uuids && STATE0.project_uuids[id]) || ''; }
function durataDi(id) { return prefs.len[uuidDi(id)] || null; }

/* applica:false perche' questa pagina ha il suo bootstrap: la strada che porta allo stato resta una sola */
Core.init({ stato: STATE0, endpoint: 'pomodoro.php', limite: STATE0.limite, applica: false });

function sincronizzaMotore() {
    Core.imposta({
        fase: phase, modo: phase === 'idle' ? mode : activeMode, sessioneId: activeSessionId, durataMin: activeDurataMin,
        accumulati: accumulatedSec, inizioSegmentoMs: segmentStartMs, fineCompletatoMs: completedEndMs,
        pausaInizioMs: pausaStartMs, pausaDurataMin: pausaDurataMin, durataSceltaMin: minuti(), durataPausaMin: durB,
        progettoId: projectId, progettoNome: projectName, progettoColore: projectColor, stile: stile
    });
}
function post(nome, dati) { return Core.azione(nome, dati || {}); }
function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }
function toast(msg) {
    var t = $('pomoToast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(t._tm); t._tm = setTimeout(function () { t.classList.remove('show'); }, 2200);
}
function notify(titolo, testo) {
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification(titolo, { body: testo }); } catch (e) {}
}
function chiediNotifiche() { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch (e) {} }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

/* la durata del prossimo timer: quella scelta, o i minuti che mancano all'ora scelta */
function minuti() {
    if (finoMs && finoMs - Date.now() < 60000) finoMs = null;
    return finoMs ? P.minutiA(finoMs, Date.now()) : durF;
}

/* ---------------- il colore ---------------- */
function colora() {
    var pausa = phase === 'pausa_running' || phase === 'pausa_done';
    var t = P.tinte(pausa ? '#40C8E0' : projectColor), s = document.body.style;
    s.setProperty('--pp-a', t.a); s.setProperty('--pp-b', t.b); s.setProperty('--pp-c', t.c);
    s.setProperty('--pp-tenue', t.tenue); s.setProperty('--pp-scritta', t.scritta);
    s.setProperty('--pp-punto', projectColor || '#8E8E93');
    if (projectColor) s.setProperty('--pomo-accent', projectColor); else s.removeProperty('--pomo-accent');
}

/* ---------------- la fase: tutto passa da qui ---------------- */
function fase(nuova) {
    phase = nuova;
    document.body.classList.toggle('pausa-mode', nuova === 'pausa_running' || nuova === 'pausa_done');
    document.body.classList.toggle('pomo-locked', nuova !== 'idle');
    document.body.setAttribute('data-phase', nuova);
    document.body.classList.remove('pp-dimenticata');
    sincronizzaMotore(); colora(); disegnaModo(); vista(); disegna(); granelli(); sveglia();
}
function vista() {
    document.body.setAttribute('data-vista', phase === 'running' || phase === 'paused_task' ? stile : phase === 'idle' ? 'tempo' : 'cerchio');
    var dopo = VISTE[(VISTE.indexOf(stile) + 1) % 3], b = $('ppVista');
    b.querySelectorAll('svg').forEach(function (s) { s.style.display = s.getAttribute('data-v') === dopo ? '' : 'none'; });
    var nome = T(dopo === 'cerchio' ? 'pomodoro.pp_vedi_anello' : dopo === 'clessidra' ? 'pomodoro.pp_vedi_clessidra' : 'pomodoro.pp_vedi_tempo');
    b.setAttribute('aria-label', nome); b.title = nome;
}
$('ppVista').addEventListener('click', function () {
    stile = VISTE[(VISTE.indexOf(stile) + 1) % 3];
    post('set_display_style', { stile: stile });
    sincronizzaMotore(); vista(); disegna(); granelli(); sveglia();
});

/* Nel tempo grande i pulsanti se ne vanno dopo qualche secondo: resta solo il tempo. Un tocco (o il mouse) li riporta. */
var sonno = null;
function sveglia() {
    clearTimeout(sonno); document.body.classList.remove('pp-quieto');
    if (phase === 'running' && stile === 'tempo') sonno = setTimeout(function () {
        if ($('pp').contains(document.activeElement) && document.activeElement.matches(':focus-visible')) return sveglia();
        document.body.classList.add('pp-quieto');
    }, 5000);
}
$('pp').addEventListener('pointerdown', function (e) {
    // il tocco che li riporta non deve anche premere quello che c'era sotto
    if (document.body.classList.contains('pp-quieto')) { e.preventDefault(); e.stopPropagation(); }
    sveglia();
}, true);
$('pp').addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse') sveglia(); });
document.addEventListener('keydown', sveglia);

/* ---------------- timer / cronometro ---------------- */
function disegnaModo() {
    document.querySelectorAll('#modeSwitch button').forEach(function (b) {
        var si = parseInt(b.getAttribute('data-mode'), 10) === mode;
        b.classList.toggle('active', si); b.setAttribute('aria-pressed', si ? 'true' : 'false');
    });
}
document.querySelectorAll('#modeSwitch button').forEach(function (b) {
    b.addEventListener('click', function () { if (phase !== 'idle') return; mode = parseInt(b.getAttribute('data-mode'), 10); disegnaModo(); disegna(); });
});

/* ---------------- progetto ---------------- */
function disegnaProgetto() {
    var el = $('ps-trigger-text-pomo'); if (!el) return;
    var via = projectId ? ((STATE0.project_paths && STATE0.project_paths[projectId]) || [projectName]) : [T('pomodoro.nessun_progetto')];
    el.innerHTML = '<span class="pp-nome">' + esc(via[via.length - 1]) + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span>'
        + (via.length > 1 ? '<span class="pp-via">' + via.slice(0, -1).map(esc).join(' · ') + '</span>' : '');
}
function usaProgetto(id, nome, colore, nelSelettore) {
    projectId = parseInt(id, 10) || 0; projectName = nome || ''; projectColor = colore || '';
    if (nelSelettore && window.psSetValue) window.psSetValue('ps-modal-pomo', projectId, projectName, projectColor);
    // ogni progetto si porta la sua durata, se ne ha una; se no quella solita
    var sua = projectId ? durataDi(projectId) : null;
    durF = sua ? sua[0] : soliti.f; durB = sua ? sua[1] : soliti.b;
    disegnaProgetto(); colora();
}
document.addEventListener('projectselected', function (e) {
    if (e.detail.uid !== 'pomo') return;
    usaProgetto(e.detail.id, e.detail.name, e.detail.color, false);
    if (phase === 'running' || phase === 'paused_task') post('set_project', { session_id: activeSessionId, project_id: projectId || 0 });
    disegna();
});

/* ---------------- disegnare ---------------- */
var CIRC = 2 * Math.PI * 100;
function anello(f) { $('ringProgress').style.strokeDashoffset = CIRC * (1 - Math.max(0, Math.min(1, f))); $('ringProgress').style.opacity = f > 0 ? 1 : 0; }
function scrivi(id, testo) {
    var e = $(id); if (e.textContent === testo) return;
    e.textContent = testo; if (id === 'ringTime' || id === 'ppGrande') e.setAttribute('data-n', testo.length);
}
var girata = false;
function sabbia(f, capovolta) {
    if (!window.Clessidra) return;
    if (!!capovolta !== girata) { girata = !!capovolta; window.Clessidra.playStartFlip(); }
    if (stile === 'clessidra') window.Clessidra.setFraction(Math.max(0, Math.min(1, f)));
}
function granelli() { if (window.Clessidra) window.Clessidra.setRunning(phase === 'running' && stile === 'clessidra'); }

function disegna() {
    sincronizzaMotore();
    var t = Core.tempi(), ora = Date.now();
    scrivi('ringTime', t.testo); scrivi('ppGrande', t.testo);
    var sotto = '';
    if (phase === 'idle') {
        sotto = mode === 0 && finoMs ? T('pomodoro.la_fino', { ora: P.ora(finoMs) }) : '';
        $('ppGrande').disabled = mode !== 0;
    } else if (phase === 'running') {
        sotto = activeMode === 0 ? T('pomodoro.la_fino', { ora: P.ora(ora + Math.max(0, activeDurataMin * 60 - t.reale) * 1000) })
            : T('pomodoro.pp_dalle', { ora: P.ora(inizioMs || ora) });
        anello(t.frazione); sabbia(t.frazione, activeMode === 1 && t.capovolta);
        $('ppFiloDentro').style.width = Math.max(0, Math.min(100, t.frazione * 100)) + '%';
    } else if (phase === 'paused_task') {
        sotto = pausaDaMs ? T('pomodoro.pp_in_pausa_alle', { ora: P.ora(pausaDaMs) }) : T('pomodoro.sessione_in_pausa');
        anello(t.frazione); sabbia(t.frazione, activeMode === 1 && t.capovolta);
        $('ppFiloDentro').style.width = Math.max(0, Math.min(100, t.frazione * 100)) + '%';
        dimenticata(ora);
    } else if (phase === 'pausa_running') {
        sotto = T('pomodoro.la_fino', { ora: P.ora(pausaStartMs + pausaDurataMin * 60000) });
        anello(t.frazione);
    } else if (phase === 'pausa_done') {
        sotto = T('pomodoro.pausa_conclusa'); anello(1);
    } else if (phase === 'completed') {
        disegnaFine(t);
    }
    scrivi('ringSub', sotto); scrivi('ppSotto', sotto);
    if (phase === 'idle') disegnaBasso();
}

/* ---- la pausa dimenticata ---- */
function dimenticata(ora) {
    var sec = pausaDaMs ? Math.floor((ora - pausaDaMs) / 1000) : 0, si = sec >= DIMENTICATA_SEC;
    document.body.classList.toggle('pp-dimenticata', si);
    if (!si) return;
    var t = Core.tempi(), alle = P.ora(pausaDaMs), min = Math.floor(sec / 60) * 60;
    scrivi('ppDimT', T('pomodoro.pp_pausa_da', { dur: P.breve(min) }));
    scrivi('ppDimS', T('pomodoro.pp_pausa_dal', { ora: alle }));
    scrivi('ppDim1', activeMode === 0 ? T('pomodoro.pp_vai_s', { dur: P.breve(t.mancante) }) : T('pomodoro.pp_vai_c', { dur: P.breve(accumulatedSec) }));
    scrivi('ppDim2T', T('pomodoro.pp_finito', { ora: alle })); scrivi('ppDim2', T('pomodoro.pp_finito_s', { dur: P.esatta(accumulatedSec) }));
    scrivi('ppDim3', T('pomodoro.pp_conta_s', { dur: P.breve(min) }));
}
$('ppDimVai').addEventListener('click', riprendi);
$('ppDimFine').addEventListener('click', function () { chiudiSessione(accumulatedSec < 60); });
$('ppDimConta').addEventListener('click', function () {
    var sec = pausaDaMs ? Math.max(0, Math.round((Date.now() - pausaDaMs) / 1000)) : 0;
    post('conta_pausa', { session_id: activeSessionId, secondi: sec });
    accumulatedSec += sec; segmentStartMs = Date.now(); pausaDaMs = null;
    fase('running'); batti();
});

/* ---- in basso: cosa c'e' da fare oggi (si ripete, o e' sul calendario) e la riga di oggi ----
   Senza niente da fare restano gli ultimi due progetti studiati, da riprendere con un tocco. */
var bassoFirma = '', tuttiFare = false, FARE_VISTI = window.innerHeight < 700 ? 2 : 3;
function viaDi(id, nome) { return (STATE0.project_paths && STATE0.project_paths[id]) || [nome]; }
function nomiGiorni(sett) {
    var q = P.qualiGiorni(sett);
    return q === 'tutti' ? T('pomodoro.pp_ogni_giorno') : q === 'feriali' ? T('pomodoro.pp_feriali') : elencoGiorni(q);
}
var LINGUA = !T.lingua || T.lingua === 'en' ? 'en-GB' : T.lingua;   // «28 January», «Mon, Wed and Fri»
function giorno(i, come) { return new Date(2024, 0, 1 + i).toLocaleDateString(LINGUA, { weekday: come }); }   // il primo gennaio 2024 era lunedi'
function elencoGiorni(l) {
    var n = l.map(function (i) { return giorno(i, l.length > 2 ? 'short' : 'long'); });
    return n.length > 1 ? T('pomodoro.pp_e', { a: n.slice(0, -1).join(', '), b: n[n.length - 1] }) : n[0];
}
function quanto(r) {
    var quando = r.ripete && r.settimana ? nomiGiorni(r.settimana) : T('pomodoro.pp_calendario');
    if (!r.manca) return quando + ', ' + T('pomodoro.pp_fatta');
    if (!r.fatti) return quando;
    return quando + ', ' + (r.min < 60 ? T('pomodoro.pp_di_min', { d: r.fatti, g: r.min }) : T('pomodoro.pp_di', { d: P.breve(r.fatti * 60), g: P.breve(r.min * 60) }));
}
var VIA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>', FATTO = '<svg class="l" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.6 4.6L19 7.4"/></svg>';
function rigaFare(r) {
    var m = P.breve(r.manca * 60), f = r.manca ? Math.min(1, r.fatti / r.min) : 1;
    return '<li' + (r.manca ? '' : ' class="fatta"') + '><button type="button" class="pp-rec" data-f="ob" data-id="' + r.id + '" title="' + esc(T('pomodoro.pp_cambia_ob', { nome: r.nome })) + '"><i style="background:' + P.tinte(r.colore).punto + '"></i><span class="c"><b>' + esc(r.nome) + '</b><small>' + esc(quanto(r)) + '</small></span>' + (r.manca ? '<em>' + m + '</em>' : '') + '</button>'
        + (r.manca ? '<button type="button" class="pp-giri" data-f="via" data-id="' + r.id + '" aria-label="' + esc(T('pomodoro.pp_avvia', { nome: r.nome, dur: mode === 0 ? m : T('pomodoro.cronometro') })) + '"><svg class="a" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.2"/><circle class="v" cx="20" cy="20" r="18.2" pathLength="100" stroke-dasharray="' + (f * 100).toFixed(1) + ' 100"' + (f ? '' : ' style="opacity:0"') + ' transform="rotate(-90 20 20)"/></svg>' + VIA + '</button>'
            : '<span class="pp-giri si">' + FATTO + '</span>') + '</li>';
}
function rigaRecente(r) {
    var m = P.breve(durataRecente(r) * 60);
    return '<li><button type="button" class="pp-rec" data-f="scegli" data-id="' + r.id + '"><i style="background:' + P.tinte(r.colore).punto + '"></i><span class="c"><b>' + esc(r.nome) + '</b><small>' + esc(viaDi(r.id, r.nome).slice(0, -1).join(' · ')) + '</small></span>' + (mode === 0 ? '<em>' + m + '</em>' : '') + '</button>'
        + '<button type="button" class="pp-giri" data-f="via" data-id="' + r.id + '" aria-label="' + esc(T('pomodoro.pp_avvia', { nome: r.nome, dur: mode === 0 ? m : T('pomodoro.cronometro') })) + '"><svg class="a" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.2"/></svg>' + VIA + '</button></li>';
}
function proposte() { return (giornata.fare || []).length ? giornata.fare : giornata.recenti.filter(function (r) { return r.id !== projectId; }).slice(0, 2); }
function disegnaBasso() {
    var fare = giornata.fare || [], lista = proposte();
    var oggi = giornata.oggi.map(function (p) { return { ms: Core.msDa(p.da), sec: p.sec, colore: p.colore || '#8E8E93' }; });
    var firma = JSON.stringify([lista, oggi, prefs.len, mode, Math.floor(Date.now() / 60000), soliti.f, tuttiFare]);
    if (firma === bassoFirma) return; bassoFirma = firma;
    $('ppFareT').textContent = fare.length || !lista.length ? T('pomodoro.pp_da_fare') : T('pomodoro.pp_riprendi');
    // una riga sola nascosta non vale un tasto
    var visti = fare.length && !tuttiFare && lista.length > FARE_VISTI + 1 ? lista.slice(0, FARE_VISTI) : lista;
    $('ppRecenti').innerHTML = visti.map(fare.length ? rigaFare : rigaRecente).join('')
        + (visti.length < lista.length ? '<li><button type="button" class="pp-altri" data-f="altri">' + esc(T('pomodoro.pp_altri', { n: lista.length - visti.length })) + '</button></li>' : '');
    var riga = P.rigaDiOggi(oggi, Date.now()), tot = oggi.reduce(function (n, p) { return n + p.sec; }, 0);
    $('ppOggiTot').textContent = P.breve(Math.floor(tot / 60) * 60).replace(/^0s$/, '0m');
    $('ppOggiRiga').innerHTML = riga.blocchi.map(function (b) { return '<i style="left:' + b.x.toFixed(2) + '%;width:' + b.w.toFixed(2) + '%;background:' + esc(b.colore) + '"></i>'; }).join('') + '<u style="left:' + riga.adesso.toFixed(2) + '%"></u>';
}
function durataRecente(r) { if (r.manca) return r.manca; var sua = durataDi(r.id); return sua ? sua[0] : (r.min || soliti.f); }
$('ppRecenti').addEventListener('click', function (e) {
    var b = e.target.closest('[data-f]'); if (!b) return;
    var cosa = b.getAttribute('data-f');
    if (cosa === 'altri') { tuttiFare = true; disegna(); return; }
    var r = proposte().filter(function (x) { return String(x.id) === b.getAttribute('data-id'); })[0]; if (!r) return;
    if (cosa === 'ob') { if (r.ripete) apriRipete(r.id); else foglioDiOggi(r); return; }
    var m = durataRecente(r);
    finoMs = null; usaProgetto(r.id, r.nome, r.colore, true); durF = m; disegna();
    if (cosa === 'via') { chiediNotifiche(); avvia({ ricorda: 0 }); }
});
function rileggiGiornata() {
    fetch('pomodoro.php?ajax=giornata', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
        if (d && d.success) { giornata = d.giornata; bassoFirma = ''; disegna(); }
    }).catch(function () {});
}
Core.on('allineato', function () { ripeto = null; rileggiGiornata(); });
document.addEventListener('visibilitychange', function () { if (!document.hidden) rileggiGiornata(); });
/* chiudendo lo storico i numeri possono essere cambiati */
(function () { var c = window.closePomodoroStorico; if (typeof c === 'function') window.closePomodoroStorico = function () { var r = c.apply(this, arguments); rileggiGiornata(); return r; }; })();
$('ppOggi').addEventListener('click', function () { if (window.openPomodoroStorico) window.openPomodoroStorico({ scope: 'all' }); });

/* ---- la schermata finale ---- */
function disegnaFine(t) {
    var fine = completedEndMs || Date.now();
    scrivi('ppFineDur', P.breve(Math.floor(accumulatedSec / 60) * 60));
    scrivi('ppFineNome', projectId ? projectName : T('pomodoro.nessun_progetto'));
    scrivi('ppFineOre', (inizioMs ? P.ora(inizioMs) : P.ora(fine - accumulatedSec * 1000)) + ' – ' + P.ora(fine));
    scrivi('overtimeValue', '+ ' + Core.fmtHMS(t.fuoritempo));
    var oggi = giornata.oggi.reduce(function (n, p) { return n + p.sec; }, 0), sett = giornata.settimana[projectId] || 0;
    scrivi('ppFineOggi', P.breve(Math.floor(oggi / 60) * 60)); scrivi('ppFineSett', P.breve(Math.floor(sett / 60) * 60));
    scrivi('ppFineSettN', T('pomodoro.pp_settimana', { nome: projectId ? projectName : T('pomodoro.nessun_progetto') }));
    scrivi('ppFinePausa', T('pomodoro.nt_b_pausa', { n: durB }));
}
$('overtimeChip').addEventListener('click', function () {
    var extra = completedEndMs ? Math.max(0, Math.floor((Date.now() - completedEndMs) / 1000)) : 0;
    accumulatedSec += extra; completedEndMs = Date.now(); buzz(15); disegna();
    post('estendi', { session_id: activeSessionId }).then(function (d) {
        if (d && d.durata_secondi && !d.inCoda) accumulatedSec = d.durata_secondi;
        toast(T('pomodoro.tempo_esteso')); rileggiGiornata();
    }).catch(function () { toast(T('comune.errore_rete')); });
});
$('ppFineChiudi').addEventListener('click', function () { post('archivia_completato', { session_id: activeSessionId }); riposo(); });
$('ppFinePausa').addEventListener('click', avviaPausa);

/* ---------------- le azioni ---------------- */
$('startBtn').addEventListener('click', function () { chiediNotifiche(); avvia({ ricorda: finoMs || durataDi(projectId) ? 0 : 1 }); });

function avvia(o) {
    var prima = o.prima || 0, m = minuti();
    activeMode = mode;
    post('start', { mode: mode, durata_minuti: m, project_id: projectId || 0, prima_sec: prima, ricorda: o.ricorda }).then(function (d) {
        if (!d.success) { if (!d.conflitto) toast(T('comune.errore_generico')); return; }
        activeSessionId = d.session_id;
        inizioMs = Date.now() - prima * 1000;
        segmentStartMs = Date.now() + 500 - prima * 1000;   // mezzo secondo fermo: il numero non sfarfalla mentre la pagina cambia
        accumulatedSec = 0; activeDurataMin = mode === 0 ? m : null; notifiedEnd = false; finoMs = null; girata = false;
        if (mode === 0 && o.ricorda) soliti.f = m;
        fase('running');
        if (window.Clessidra) { window.Clessidra.playStartFlip(); setTimeout(granelli, 850); }
        batti();
    }).catch(function () { toast(T('comune.errore_rete')); });
}

$('midPauseBtn').addEventListener('click', function () {
    sincronizzaMotore();
    var sec = Core.tempoDaCongelare();
    fermaBattito(); accumulatedSec = sec; pausaDaMs = Date.now();
    post('pausa_task', { session_id: activeSessionId, tempo_esatto: sec });
    fase('paused_task'); batti();
});
function riprendi() {
    post('riprendi_task', { session_id: activeSessionId });
    segmentStartMs = Date.now(); pausaDaMs = null; fase('running'); batti();
}
$('resumeBtn').addEventListener('click', riprendi);

function onInterrompi() {
    sincronizzaMotore();
    var sec = Core.tempi().trascorso;
    if (sec < 60) { chiudiSessione(true); return; }   // sotto il minuto non c'e' niente da salvare
    showChoice(T('pomodoro.scelta_stop_titolo'), T('pomodoro.scelta_stop_testo'), [
        { chiave: 'pausa', testo: T('pomodoro.scelta_pausa'), icona: IC_PAUSA, primaria: true },
        { chiave: 'chiudi', testo: T('pomodoro.scelta_chiudi'), icona: IC_STOP },
        { chiave: 'scarta', testo: T('pomodoro.scelta_scarta'), icona: IC_CESTINO }
    ], function (scelta) {
        if (!scelta) return;
        if (scelta === 'scarta') {   // non si puo' disfare: si chiede
            showChoice(T('pomodoro.scarta_titolo'), T('pomodoro.scarta_testo'), [
                { chiave: 'annulla', testo: T('comune.annulla'), icona: IC_INDIETRO, primaria: true },
                { chiave: 'si', testo: T('pomodoro.scarta_si'), icona: IC_CESTINO }
            ], function (c) { if (c === 'si') chiudiSessione(true); });
            return;
        }
        var poi = scelta === 'pausa' ? avviaPausa : null;
        if (sec < 300) showConfirm(T('pomodoro.molto_breve'), T('pomodoro.molto_breve_testo'), function (tieni) { chiudiSessione(!tieni, poi); });
        else chiudiSessione(false, poi);
    });
}
document.querySelectorAll('.pp-ferma').forEach(function (b) { b.addEventListener('click', onInterrompi); });

function chiudiSessione(elimina, poi) {
    post('interrompi', { session_id: activeSessionId, elimina: elimina ? 1 : 0 });
    riposo();
    toast(T(elimina ? 'pomodoro.sessione_scartata' : 'pomodoro.sessione_salvata'));
    if (poi) poi();
}
function riposo() {
    fermaBattito();
    activeSessionId = null; accumulatedSec = 0; segmentStartMs = null; completedEndMs = null; pausaDaMs = null; inizioMs = null;
    pausaStartMs = null; pausaDurataMin = null; girata = false;
    if (window.Clessidra) window.Clessidra.idle();
    fase('idle');
}

function finito() {
    if (notifiedEnd) return;
    notifiedEnd = true; buzz([80, 40, 80]); fermaBattito();
    if (prefs.nEnd) notify(T('pomodoro.concluso'), projectId ? T('pomodoro.hai_completato', { progetto: projectName }) : T('pomodoro.ottimo_lavoro'));
    if (window.Clessidra) window.Clessidra.finish();
    post('segna_completato', { session_id: activeSessionId }).then(function (d) {
        completedEndMs = Core.msDa(d.data_fine) || Date.now();
        accumulatedSec = (activeDurataMin || 0) * 60;
        fase('completed'); batti(); rileggiGiornata();
        if (window.pomoTodoAskOnFinish) window.pomoTodoAskOnFinish();
    }).catch(function () { notifiedEnd = false; batti(); });
}

function avviaPausa() {
    if (phase === 'completed') post('archivia_completato', { session_id: activeSessionId });
    post('avvia_pausa', { project_id: projectId || 0, durata_minuti: durB });
    pausaStartMs = Date.now() + 500; pausaDurataMin = durB; notifiedPausaEnd = false;
    fase('pausa_running'); batti();
}
function finePausa(riparti) {
    post('fine_pausa');
    riposo();
    if (riparti) { mode = 0; disegnaModo(); disegna(); avvia({ ricorda: durataDi(projectId) ? 0 : 1 }); }
}
$('ppPausaVia').addEventListener('click', function () { finePausa(true); });
$('ppPausaBasta').addEventListener('click', function () { finePausa(false); });

/* ---------------- il battito ---------------- */
function batti() { fermaBattito(); battito(); tickTimer = setInterval(battito, 250); }
function fermaBattito() { if (tickTimer) { clearInterval(tickTimer); tickTimer = null; } }
function battito() {
    sincronizzaMotore();
    var t = Core.tempi();
    if (phase === 'running') {
        if (t.finito) { finito(); return; }
        if (t.oltreIlLimite) { toast(T('pomodoro.limite_raggiunto')); chiudiSessione(false); return; }
    } else if (phase === 'pausa_running' && t.finito) {
        if (!notifiedPausaEnd) {
            notifiedPausaEnd = true; buzz([60, 30, 60]);
            if (prefs.nBreak) notify(T('pomodoro.pausa_finita'), T('pomodoro.torna_al_lavoro'));
        }
        fase('pausa_done'); return;
    }
    disegna();
}
setInterval(function () { if (phase === 'idle' && !document.hidden) disegna(); }, 20000);   // «fino alle» e la riga di oggi vanno avanti

/* ==========================================================================
   I FOGLI: durata, una durata con l'anello, «ho iniziato prima», obiettivo e promemoria
   ========================================================================== */
var velo = $('ppVelo'), foglio = $('ppFoglio'), focusPrima = null, chiudendo = null;
function apri(html, nome) {
    if (!velo.classList.contains('show')) focusPrima = document.activeElement;
    foglio.classList.remove('alto'); foglio.innerHTML = '<span class="pp-presa" aria-hidden="true"></span>' + html; foglio.setAttribute('aria-label', nome || '');
    velo.classList.add('show'); document.body.classList.add('pp-aperto'); foglio.scrollTop = 0; chiudendo = null;
}
/* `chiudendo`: cosa fare quando il foglio aperto si chiude, in qualunque modo (i minuti dei giorni si salvano cosi') */
function chiudi() {
    var c = chiudendo; chiudendo = null; if (c) c();
    velo.classList.remove('show'); document.body.classList.remove('pp-aperto');
    if (focusPrima && focusPrima.focus) try { focusPrima.focus({ preventScroll: true }); } catch (e) {}
}
velo.addEventListener('click', function (e) { if (e.target === velo) chiudi(); });
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && velo.classList.contains('show')) chiudi(); });
/* cosa fanno i pulsanti del foglio aperto: data-f = nome, data-v = valore */
var fa = {};
foglio.addEventListener('click', function (e) { var b = e.target.closest('[data-f]'); if (b && fa[b.getAttribute('data-f')]) fa[b.getAttribute('data-f')](b.getAttribute('data-v'), b); });
/* il titolo grande con sotto una riga, e un tasto a destra; il tasto bianco in fondo e' quello che fa */
function testa(titolo, sotto, tasto, f, icona) {
    return '<div class="pp-testa"><div><h2>' + esc(titolo) + '</h2>' + (sotto ? '<p>' + esc(sotto) + '</p>' : '') + '</div>' + (tasto ? '<button type="button" class="pp-pill" data-f="' + f + '">' + (icona || '') + esc(tasto) + '</button>' : '') + '</div>';
}
function fondo(testo, spento) { return '<button type="button" class="pp-bianco" data-f="dx"' + (spento ? ' disabled' : '') + '>' + esc(testo) + '</button>'; }
function interruttore(f, acceso, nome) { return '<button type="button" class="pp-int" role="switch" aria-checked="' + (acceso ? 'true' : 'false') + '" aria-label="' + esc(nome) + '" data-f="' + f + '"><i></i></button>'; }

/* ---- durata ---- */
var FABBRICA = { f: [25, 50], b: [5, 10] };
var bozza = null;   // la scelta nel foglio: vale solo con «Fatto»
function durate(k) {
    var via = k === 'f' ? prefs.hideF : prefs.hideB, l = (k === 'f' ? STATE0.presets_pomodoro : STATE0.presets_pausa).filter(function (m) { return via.indexOf(m) < 0; });
    return l.length ? l : [FABBRICA[k][0]];
}
$('ppGrande').addEventListener('click', function () { if (phase === 'idle' && mode === 0) { bozza = { f: durF, b: durB, fino: finoMs, sempre: !!durataDi(projectId) }; foglioDurata(); } });
function foglioDurata() {
    var cella = function (k, m, on) { return '<button type="button" class="pp-cella' + (on ? ' on' : '') + (k === 'b' ? ' pausa' : '') + '" data-f="scegli" data-v="' + k + m + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + P.breve(m * 60) + '</button>'; };
    var piu = function (k) { return '<button type="button" class="pp-cella piu" data-f="nuova" data-v="' + k + '" aria-label="' + esc(T('pomodoro.aggiungi_durata')) + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>'; };
    // la durata scelta si vede sempre, anche se non e' fra le salvate (arriva da un'attivita' o da un progetto)
    var con = function (l, m) { return l.indexOf(m) < 0 ? l.concat(m).sort(function (a, b) { return a - b; }) : l; };
    var F = bozza.fino ? durate('f') : con(durate('f'), bozza.f);
    apri(testa(T('pomodoro.st_lunghezza'), projectId ? projectName : '', T('comune.annulla'), 'sx')
        + '<div class="pp-et"><span>' + esc(T('pomodoro.pp_focus')) + '</span><small>' + esc(T('pomodoro.pp_tieni')) + '</small></div><div class="pp-griglia">' + F.map(function (m) { return cella('f', m, !bozza.fino && m === bozza.f); }).join('') + piu('f') + '</div>'
        + '<div class="pp-et"><span>' + esc(T('pomodoro.pp_o_fino')) + '</span></div><div class="pp-griglia quattro">' + P.finoAlle(Date.now()).map(function (x) {
            var on = bozza.fino === x.ms; return '<button type="button" class="pp-cella due' + (on ? ' on' : '') + '" data-f="fino" data-v="' + x.ms + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + P.ora(x.ms) + '<small>' + P.breve(x.min * 60) + '</small></button>';
        }).join('') + '</div>'
        + '<div class="pp-et"><span>' + esc(T('pomodoro.pausa')) + '</span></div><div class="pp-griglia">' + con(durate('b'), bozza.b).map(function (m) { return cella('b', m, m === bozza.b); }).join('') + piu('b') + '</div>'
        + (projectId && uuidDi(projectId) ? '<div class="pp-riga su"><div><b>' + esc(T('pomodoro.pp_sempre', { nome: projectName })) + '</b></div>' + interruttore('sempre', bozza.sempre, T('pomodoro.pp_sempre', { nome: projectName })) + '</div>' : '') + fondo(T('pomodoro.storico_fatto')), T('pomodoro.st_lunghezza'));
    fa = {
        sx: chiudi, dx: usaDurata,
        scegli: function (v) { if (tenuto) { tenuto = false; return; } if (v[0] === 'f') { bozza.f = +v.slice(1); bozza.fino = null; } else bozza.b = +v.slice(1); foglioDurata(); },
        fino: function (v) { bozza.fino = +v; foglioDurata(); },
        nuova: function (v) { foglioAnello(v, null); },
        sempre: function () { bozza.sempre = !bozza.sempre; foglioDurata(); }
    };
}
/* tenere premuta una durata (o il tasto destro) apre l'anello */
var tenuto = false, presa = null;
foglio.addEventListener('pointerdown', function (e) {
    var b = e.target.closest('[data-f="scegli"]'); tenuto = false; clearTimeout(presa); if (!b) return;
    var x = e.clientX, y = e.clientY, v = b.getAttribute('data-v');
    presa = setTimeout(function () { tenuto = true; buzz(15); foglioAnello(v[0], +v.slice(1)); }, 480);
    var via = function (ev) { if (ev.type === 'pointermove' && Math.abs(ev.clientX - x) + Math.abs(ev.clientY - y) < 12) return; clearTimeout(presa); ['pointermove', 'pointerup', 'pointercancel'].forEach(function (n) { document.removeEventListener(n, via); }); };
    ['pointermove', 'pointerup', 'pointercancel'].forEach(function (n) { document.addEventListener(n, via); });
});
foglio.addEventListener('contextmenu', function (e) { var b = e.target.closest('[data-f="scegli"]'); if (!b) return; e.preventDefault(); clearTimeout(presa); if (!foglio.querySelector('.pp-giro')) foglioAnello(b.getAttribute('data-v')[0], +b.getAttribute('data-v').slice(1)); });

function usaDurata() {
    durF = bozza.f; durB = bozza.b; finoMs = bozza.fino;
    var u = uuidDi(projectId), prima = JSON.stringify(prefs.len);
    if (u && bozza.sempre) prefs.len[u] = [bozza.f, bozza.b]; else if (u) delete prefs.len[u];
    if (JSON.stringify(prefs.len) !== prima) salvaPrefs();
    if (!(u && bozza.sempre)) {   // la durata di un progetto non cambia quella solita
        if (!finoMs && soliti.f !== durF) { soliti.f = durF; post('set_last_duration', { tipo: 'pomodoro', minuti: durF }); }
        if (soliti.b !== durB) { soliti.b = durB; post('set_last_duration', { tipo: 'pausa', minuti: durB }); }
    }
    bassoFirma = ''; chiudi(); disegna();
}

/* ---- una durata, girando l'anello ---- */
function foglioAnello(k, vecchia) {
    tenuto = false;
    var min = vecchia || (k === 'f' ? 30 : 15), tacche = '';
    for (var i = 0; i < 12; i++) tacche += '<line x1="125" y1="1" x2="125" y2="8" transform="rotate(' + i * 30 + ' 125 125)"' + (i % 3 ? ' class="t"' : '') + '/>';
    var titolo = vecchia ? T('pomodoro.pp_cambia', { dur: P.breve(vecchia * 60) }) : T('pomodoro.pp_nuova');
    var l = k === 'f' ? STATE0.presets_pomodoro : STATE0.presets_pausa, salvata = vecchia && durate(k).indexOf(vecchia) >= 0;
    apri(testa(titolo, T('pomodoro.pp_gira'), T('comune.indietro'), 'sx')
        + '<div class="pp-giro' + (k === 'b' ? ' pausa' : '') + '" role="slider" tabindex="0" aria-label="' + esc(titolo) + '" aria-valuemin="1" aria-valuemax="600"><svg viewBox="0 0 250 250" aria-hidden="true">' + tacche + '<circle class="p" cx="125" cy="125" r="111"/><circle class="v" cx="125" cy="125" r="111" transform="rotate(-90 125 125)"/><circle class="m" r="13"/></svg><div><b></b><span></span></div></div>'
        + fondo(T('pomodoro.st_salva'))
        + (salvata && durate(k).length > 1 ? '<button type="button" class="pp-togli" data-f="togli">' + esc(T('pomodoro.st_togli', { nome: P.breve(vecchia * 60) })) + '</button>' : ''), titolo);
    var g = foglio.querySelector('.pp-giro'), arco = g.querySelector('.v'), palla = g.querySelector('.m'), L = 2 * Math.PI * 111;
    function mostra() {
        var m = Math.round(min), f = m % 60 === 0 ? 1 : (m % 60) / 60, a = f * 2 * Math.PI - Math.PI / 2;
        arco.style.strokeDasharray = (L * f).toFixed(1) + ' ' + L.toFixed(1); palla.setAttribute('cx', (125 + 111 * Math.cos(a)).toFixed(1)); palla.setAttribute('cy', (125 + 111 * Math.sin(a)).toFixed(1));
        g.querySelector('b').textContent = P.breve(m * 60); g.querySelector('span').textContent = T('pomodoro.la_fino', { ora: P.ora(Date.now() + m * 60000) });
        g.setAttribute('aria-valuenow', m); g.setAttribute('aria-valuetext', P.breve(m * 60));
    }
    var ang = function (e) { var r = g.getBoundingClientRect(); return (Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180 / Math.PI + 450) % 360; }, da = null, passo = Math.round(min);
    g.addEventListener('pointerdown', function (e) {
        var r = g.getBoundingClientRect(), d = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) / (r.width / 2);
        if (d < 0.5) return;   // il centro non gira
        da = ang(e); try { g.setPointerCapture(e.pointerId); } catch (x) {}
        // un tocco lontano dalla pallina ce la porta, dalla parte piu' vicina
        var ora = (min % 60) * 6; min = P.gira(min, ora, da); mostra(); e.preventDefault();
    });
    g.addEventListener('pointermove', function (e) { if (da === null) return; var a = ang(e); min = P.gira(min, da, a); da = a; if (Math.round(min) !== passo) { passo = Math.round(min); if (passo % 5 === 0) buzz(5); } mostra(); });
    ['pointerup', 'pointercancel'].forEach(function (n) { g.addEventListener(n, function () { da = null; min = Math.round(min); }); });
    g.addEventListener('keydown', function (e) { var d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key]; if (!d) return; e.preventDefault(); min = Math.max(1, Math.min(600, Math.round(min) + d)); mostra(); });
    mostra();
    fa = {
        sx: foglioDurata,
        dx: function () { var m = Math.round(min); if (salvata && m !== vecchia) togliDurata(k, vecchia); mettiDurata(k, m); bozza[k] = m; if (k === 'f') bozza.fino = null; foglioDurata(); },
        togli: function () { togliDurata(k, vecchia); if (bozza[k] === vecchia) bozza[k] = durate(k)[0]; foglioDurata(); }
    };
    function mettiDurata(q, m) {
        var via = q === 'f' ? 'hideF' : 'hideB';
        if (prefs[via].indexOf(m) >= 0) { prefs[via] = prefs[via].filter(function (x) { return x !== m; }); salvaPrefs(); }
        if (l.indexOf(m) < 0) { l.push(m); l.sort(function (a, b) { return a - b; }); post('salva_preset', { tipo: q === 'f' ? 'pomodoro' : 'pausa', minuti: m }); }
    }
    function togliDurata(q, m) {
        if (FABBRICA[q].indexOf(m) >= 0) { prefs[q === 'f' ? 'hideF' : 'hideB'].push(m); salvaPrefs(); }
        else { l.splice(l.indexOf(m), 1); post('elimina_preset', { tipo: q === 'f' ? 'pomodoro' : 'pausa', minuti: m }); }
        // se era la durata solita, si torna a una che c'e' (il server fa lo stesso con quella di fabbrica)
        if (soliti[q] === m) { soliti[q] = durate(q)[0]; post('set_last_duration', { tipo: q === 'f' ? 'pomodoro' : 'pausa', minuti: soliti[q] }); }
        if (durF === m && q === 'f') durF = soliti.f; if (durB === m && q === 'b') durB = soliti.b;
    }
}

/* ---- ho iniziato prima ---- */
$('ppPrima').addEventListener('click', function () {
    var m = minuti(), max = mode === 0 ? Math.max(1, m - 1) : 600, fa_ = Math.min(10, max);
    (function mostra() {
        apri(testa(T('pomodoro.pp_prima'), '', T('comune.annulla'), 'sx')
            + '<div class="pp-prima"><b>' + esc(T('pomodoro.pp_fa', { dur: P.breve(fa_ * 60) })) + '</b><div><button type="button" class="pp-cinque" data-f="meno" aria-label="' + esc(T('pomodoro.pp_meno')) + '"' + (fa_ <= 1 ? ' disabled' : '') + '>−5</button><span>' + esc(T('pomodoro.pp_alle', { ora: P.ora(Date.now() - fa_ * 60000) })) + '</span><button type="button" class="pp-cinque" data-f="piu" aria-label="' + esc(T('pomodoro.pp_piu')) + '"' + (fa_ >= max ? ' disabled' : '') + '>+5</button></div></div>'
            + '<p class="pp-nota">' + esc(mode === 0 ? T('pomodoro.pp_prima_timer', { n: m - fa_, m: m }) : T('pomodoro.pp_prima_crono', { dur: P.breve(fa_ * 60) })) + '</p>' + fondo(T('pomodoro.start')), T('pomodoro.pp_prima'));
        fa = {
            sx: chiudi, dx: function () { chiudi(); chiediNotifiche(); avvia({ prima: fa_ * 60, ricorda: finoMs || durataDi(projectId) ? 0 : 1 }); },
            meno: function () { fa_ = Math.max(1, fa_ % 5 ? Math.floor(fa_ / 5) * 5 : fa_ - 5); mostra(); }, piu: function () { fa_ = Math.min(max, fa_ < 5 ? 5 : fa_ + 5); mostra(); }
        };
    })();
});

/* ---- obiettivo e promemoria ---- */
$('ppCampana').addEventListener('click', function foglioObiettivo() {
    var riga = function (nome, sotto, dx) { return '<div class="pp-riga"><div><b>' + esc(nome) + '</b>' + (sotto ? '<small>' + esc(sotto) + '</small>' : '') + '</div>' + dx + '</div>'; };
    apri(testa(T('pomodoro.pp_promemoria'), '', T('pomodoro.storico_fatto'), 'dx')
        + riga(T('pomodoro.pp_obiettivo'), '', '<span class="pp-passi"><button type="button" class="pp-cinque" data-f="meno" aria-label="' + esc(T('pomodoro.pp_meno')) + '"' + (prefs.goal ? '' : ' disabled') + '>−</button><b>' + esc(prefs.goal ? P.breve(prefs.goal * 60) : T('pomodoro.pp_nessuno')) + '</b><button type="button" class="pp-cinque" data-f="piu" aria-label="' + esc(T('pomodoro.pp_piu')) + '">+</button></span>')
        + (prefs.goal ? riga(T('pomodoro.pp_ricorda'), T('pomodoro.pp_ricorda_s'), '<input type="time" class="pp-ora" value="' + prefs.remind + '" aria-label="' + esc(T('pomodoro.pp_ricorda')) + '">') : '')
        + riga(T('pomodoro.pp_n_fine'), T('pomodoro.pp_n_fine_s'), interruttore('nEnd', prefs.nEnd, T('pomodoro.pp_n_fine')))
        + riga(T('pomodoro.pp_n_ancora'), T('pomodoro.pp_n_ancora_s'), interruttore('nStill', prefs.nStill, T('pomodoro.pp_n_ancora')))
        + riga(T('pomodoro.pp_n_pausa'), '', interruttore('nBreak', prefs.nBreak, T('pomodoro.pp_n_pausa')))
        + '<p class="pp-nota">' + esc(T('pomodoro.pp_n_dove')) + '</p>', T('pomodoro.pp_promemoria'));
    var o = foglio.querySelector('.pp-ora'); if (o) o.addEventListener('change', function () { if (/^\d\d:\d\d$/.test(o.value)) { prefs.remind = o.value; salvaPrefs(); } });
    var cambia = function (k) { return function () { prefs[k] = !prefs[k]; salvaPrefs(); foglioObiettivo(); }; };
    fa = {
        dx: chiudi, meno: function () { prefs.goal = P.obiettivo(prefs.goal, -1); salvaPrefs(); foglioObiettivo(); }, piu: function () { prefs.goal = P.obiettivo(prefs.goal, 1); salvaPrefs(); foglioObiettivo(); },
        nEnd: cambia('nEnd'), nStill: cambia('nStill'), nBreak: cambia('nBreak')
    };
});

/* ---- quello che si ripete ----
   Tre fogli: i giorni di un progetto (una colonna per giorno, si trascina), la scelta del progetto da aggiungere e
   l'elenco di tutto. `ripeto` si legge la prima volta che serve e dopo ogni salvataggio. */
var ripeto = null;
function leggiRipeto(poi) {
    if (ripeto) { poi(); return; }
    fetch('pomodoro.php?ajax=ripeti', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
        if (d && d.success) { ripeto = d.ripeto; poi(); } else toast(T('comune.errore_generico'));
    }).catch(function () { toast(T('comune.errore_rete')); });
}
function salvaRipete(nome, dati, poi) {
    post(nome, dati).then(function (d) {
        if (d && d.success) { if (d.giornata) { giornata = d.giornata; ripeto = d.ripeto; bassoFirma = ''; disegna(); } if (poi) poi(); return; }
        ripeto = null; rileggiGiornata(); toast(T(d && d.sql ? 'pomodoro.pp_sql' : 'comune.errore_generico'));
    }).catch(function () { ripeto = null; toast(T('comune.errore_rete')); });
}
function oggiISO() { var d = new Date(); return d.getFullYear() + '-' + P.due(d.getMonth() + 1) + '-' + P.due(d.getDate()); }
function dataLunga(iso) { var d = new Date(iso + 'T12:00:00'); return d.toLocaleDateString(LINGUA, { day: 'numeric', month: 'long', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); }
var PIU = '<svg class="l" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>', AVANTI = '<svg class="l" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
function voce(f, nome, valore, freccia, classe) { return '<button type="button" class="pp-voce' + (classe ? ' ' + classe : '') + '" data-f="' + f + '"><b>' + esc(nome) + '</b><span>' + esc(valore || '') + '</span>' + (freccia ? AVANTI : '') + '</button>'; }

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
function doveSta(id, nome) { return viaDi(id, nome).slice(0, -1).join(', '); }
function tuttiZero(l) { return !l.some(function (m) { return m > 0; }); }

/* 1. cambiare: si salva chiudendo, in qualunque modo */
function apriRipete(id, torna) {
    leggiRipeto(function () {
        var r = ripeto.filter(function (x) { return x.id === id; })[0]; if (!r) { rileggiGiornata(); return; }
        foglioRipete({ id: r.id, nome: r.nome, colore: r.colore, settimana: r.settimana.slice(), fino: r.fino, salta: r.salta === oggiISO() ? r.salta : null }, r, torna);
    });
}
function foglioRipete(b, prima, torna) {
    var dove = doveSta(b.id, b.nome), oggi = P.giornoDellaSettimana(Date.now()), sempre = P.qualiGiorni(b.settimana) === 'tutti';
    apri(testa(b.nome, (dove ? dove + '. ' : '') + T('pomodoro.pp_trascina'), T('pomodoro.storico_fatto'), 'dx') + colonne()
        + '<div class="pp-voci">' + voce('fino', T('pomodoro.pp_fino_a'), b.fino ? dataLunga(b.fino) : T('pomodoro.pp_lo_tolgo'), true)
        + (b.settimana[oggi] || b.salta ? voce('no', T('pomodoro.pp_oggi_no'), T(b.salta ? 'pomodoro.pp_saltato' : 'pomodoro.pp_salta'), false) : '')
        + voce('via', T(sempre ? 'pomodoro.pp_smetti' : 'pomodoro.pp_smetti2'), '', false, 'via') + '</div>', b.nome);
    viviColonne(b.settimana, function () { return Math.max.apply(null, prima.settimana); });
    function salva() {
        var vuota = tuttiZero(b.settimana);
        if (!vuota && b.settimana.join() === prima.settimana.join() && b.fino === prima.fino && b.salta === (prima.salta === oggiISO() ? prima.salta : null)) return;
        salvaRipete('ripeti_salva', { project_id: b.id, settimana: vuota ? '' : b.settimana.join(), fino: b.fino || '', salta: b.salta || '' }, torna);
        return true;
    }
    function finito() { if (!torna) { chiudi(); return; } chiudendo = null; if (!salva()) torna(); }   // dall'elenco si torna all'elenco
    chiudendo = salva;
    fa = {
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
    chiudendo = salva;
    var i = foglio.querySelector('input');
    i.addEventListener('click', function () { try { i.showPicker(); } catch (e) {} });
    i.addEventListener('change', function () { if (/^\d{4}-\d\d-\d\d$/.test(i.value) && i.value >= oggiISO()) { b.fino = i.value; indietro(); } });
    fa = { sx: indietro, mai: function () { b.fino = null; indietro(); }, mese: function () { b.fino = fra; indietro(); } };
}

/* un blocco del calendario, solo per oggi */
function foglioDiOggi(r) {
    var m = r.min;
    (function mostra() {
        apri(testa(r.nome, T('pomodoro.pp_oggi_cal'), T('pomodoro.storico_fatto'), 'dx')
            + '<div class="pp-prima"><b>' + P.breve(m * 60) + '</b><div><button type="button" class="pp-cinque" data-f="meno" aria-label="' + esc(T('pomodoro.pp_meno')) + '"' + (m <= 5 ? ' disabled' : '') + '>−</button><button type="button" class="pp-cinque" data-f="piu" aria-label="' + esc(T('pomodoro.pp_piu')) + '">+</button></div></div>'
            + '<div class="pp-voci">' + voce('ripeti', T('pomodoro.pp_ripetilo'), '', true) + voce('no', T('pomodoro.pp_oggi_no'), T('pomodoro.pp_via_oggi'), false) + '</div>', r.nome);
        chiudendo = function () { if (m !== r.min) salvaRipete('oggi_min', { project_id: r.id, minuti: m }); };
        fa = {
            dx: chiudi, meno: function () { m = Math.max(5, P.sposta(m, -1)); mostra(); }, piu: function () { m = P.sposta(m, 1); mostra(); },
            ripeti: function () { chiudendo = null; foglioGiorni(r); },
            no: function () { m = 0; chiudi(); }
        };
    })();
}

/* 2. aggiungere: quale progetto */
var aperti = {};
function foglioQuale(torna) {
    var figli = {}, colore = {}, chiuso = {};
    (STATE0.progetti || []).forEach(function (p) { (figli[p[1]] = figli[p[1]] || []).push(p[0]); colore[p[0]] = p[2]; if (p[3]) chiuso[p[0]] = true; });
    var nome = function (id) { var v = viaDi(id, ''); return v[v.length - 1]; }, scelto = null;
    var riga = function (id, liv, dove) {
        var ha = liv !== null && (figli[id] || []).some(function (f) { return !chiuso[f]; }), c = P.tinte(colore[id]).punto;
        return '<div class="pp-scelta" style="--c1:' + c + ';padding-left:' + (liv || 0) * 22 + 'px"><button type="button" data-f="prendi" data-v="' + id + '" class="' + (scelto === id ? 'on' : '') + '"><i>' + FATTO + '</i><span class="c"><b>' + esc(nome(id)) + '</b>' + (dove ? '<small>' + esc(dove) + '</small>' : '') + '</span></button>'
            + (ha ? '<button type="button" class="pp-apri' + (aperti[id] ? ' giu' : '') + '" data-f="apri" data-v="' + id + '" aria-expanded="' + (aperti[id] ? 'true' : 'false') + '" aria-label="' + esc(T('pomodoro.pp_apri_sotto', { nome: nome(id) })) + '">' + AVANTI + '</button>' : '') + '</div>';
    };
    function albero(padre, liv) { return (figli[padre] || []).filter(function (id) { return !chiuso[id]; }).map(function (id) { return riga(id, liv, '') + (aperti[id] ? albero(id, liv + 1) : ''); }).join(''); }
    apri(testa(T('pomodoro.pp_quale'), T('pomodoro.pp_quale_s'), T('comune.annulla'), 'sx')
        + '<label class="pp-cerca"><svg class="l" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" placeholder="' + esc(T('pomodoro.pp_cerca')) + '" aria-label="' + esc(T('pomodoro.pp_cerca')) + '" autocomplete="off" enterkeyhint="search"></label><div class="pp-lista"></div>', T('pomodoro.pp_quale'));
    foglio.classList.add('alto');
    var q = foglio.querySelector('.pp-cerca input'), box = foglio.querySelector('.pp-lista');
    function lista() {
        var t = q.value.trim().toLowerCase(), h = '';
        if (t) {
            var trovati = (STATE0.progetti || []).map(function (p) { return p[0]; }).filter(function (id) { return !chiuso[id] && nome(id).toLowerCase().indexOf(t) >= 0; });
            trovati.sort(function (a, b) { return (nome(a).toLowerCase().indexOf(t) === 0 ? 0 : 1) - (nome(b).toLowerCase().indexOf(t) === 0 ? 0 : 1); });
            h = trovati.slice(0, 60).map(function (id) { return riga(id, null, doveSta(id, '')); }).join('') || '<p class="pp-nota">' + esc(T('pomodoro.pp_nessuno_t')) + '</p>';
        } else {
            var ultimi = giornata.recenti.slice(0, 3).filter(function (r) { return colore[r.id] !== undefined; });
            h = (ultimi.length ? '<div class="pp-et"><span>' + esc(T('pomodoro.pp_ultimi')) + '</span></div>' + ultimi.map(function (r) { return riga(r.id, null, doveSta(r.id, r.nome)); }).join('') : '')
                + '<div class="pp-et"><span>' + esc(T('pomodoro.pp_tutti')) + '</span></div>' + albero(0, 0);
        }
        box.innerHTML = h;
    }
    lista(); q.addEventListener('input', lista);
    fa = {
        sx: torna || chiudi,
        apri: function (v) { aperti[v] = !aperti[v]; lista(); },
        prendi: function (v) {
            scelto = +v; lista(); buzz(8);
            setTimeout(function () {
                if (scelto !== +v || !velo.classList.contains('show')) return;
                leggiRipeto(function () { if (ripeto.some(function (r) { return r.id === scelto; })) apriRipete(scelto, torna); else foglioGiorni({ id: scelto, nome: nome(scelto), colore: colore[scelto] }, torna); });
            }, 180);
        }
    };
}
/* 3. aggiungere: in quali giorni */
function foglioGiorni(r, torna) {
    var sett = [0, 0, 0, 0, 0, 0, 0], dove = doveSta(r.id, r.nome), sua = durataDi(r.id), base = r.min || (sua ? sua[0] : soliti.f);
    apri(testa(r.nome, (dove ? dove + '. ' : '') + T('pomodoro.pp_tocca_g'), T('comune.annulla'), 'sx') + colonne()
        + '<div class="pp-detto"><b></b><button type="button" class="pp-pill" data-f="uguali">' + esc(T('pomodoro.pp_stessi')) + '</button></div>' + fondo(T('comune.aggiungi'), true), r.nome);
    var detto = foglio.querySelector('.pp-detto b'), ok = foglio.querySelector('.pp-bianco');
    var mostra = viviColonne(sett, function () { return Math.max.apply(null, sett) || base; }, function () {
        var q = P.qualiGiorni(sett), no = tuttiZero(sett), dur = no ? '' : P.minutiSettimana(sett); ok.disabled = no;
        detto.textContent = no ? T('pomodoro.pp_scegli_g') : q === 'tutti' ? T('pomodoro.pp_ogni_g', { dur: dur }) : q === 'feriali' ? T('pomodoro.pp_feriali') + ', ' + dur : T('pomodoro.pp_ogni', { giorni: elencoGiorni(q), dur: dur });
    });
    fa = {
        sx: torna || chiudi,
        uguali: function () { var m = Math.max.apply(null, sett) || base; for (var i = 0; i < 7; i++) sett[i] = m; buzz(8); mostra(); },
        dx: function () { salvaRipete('ripeti_salva', { project_id: r.id, settimana: sett.join(), fino: '', salta: '' }, torna); if (!torna) chiudi(); }
    };
}
/* 4. tutto quello che ripeto */
function foglioRipeto() {
    leggiRipeto(function () {
        apri(testa(T('pomodoro.pp_ripeto'), '', T('comune.aggiungi'), 'piu', PIU)
            + (ripeto.length ? '<div class="pp-voci">' + ripeto.map(function (r) {
                return '<button type="button" class="pp-voce tanta" data-f="uno" data-v="' + r.id + '"><i style="background:' + P.tinte(r.colore).punto + '"></i><span class="c"><b>' + esc(r.nome) + '</b><small>' + esc(nomiGiorni(r.settimana)) + '</small></span><em>' + P.minutiSettimana(r.settimana) + '</em>' + AVANTI + '</button>';
            }).join('') + '</div>' : '<p class="pp-nota">' + esc(T('pomodoro.pp_ripeto_vuoto')) + '</p>'), T('pomodoro.pp_ripeto'));
        fa = { piu: function () { foglioQuale(foglioRipeto); }, uno: function (v) { apriRipete(+v, foglioRipeto); } };
    });
}
$('ppFareT').addEventListener('click', foglioRipeto);
$('ppFarePiu').addEventListener('click', function () { foglioQuale(null); });

/* ---------------- domande ---------------- */
var confirmCallback = null;
function showConfirm(title, msg, cb) { $('confirmTitle').textContent = title; $('confirmMsg').textContent = msg; confirmCallback = cb; $('confirmOverlay').classList.add('show'); }
window.closeConfirm = function (r) { $('confirmOverlay').classList.remove('show'); if (confirmCallback) { var cb = confirmCallback; confirmCallback = null; cb(r); } };
var choiceCallback = null;
function showChoice(title, msg, voci, cb) {
    $('choiceTitle').textContent = title; $('choiceMsg').textContent = msg || '';
    var box = $('choiceActions'); box.innerHTML = ''; choiceCallback = cb;
    voci.forEach(function (v) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'choice-btn' + (v.primaria ? ' choice-btn-primary' : '');
        b.innerHTML = '<span class="choice-ic">' + v.icona + '</span><span>' + esc(v.testo) + '</span>';
        b.addEventListener('click', function () { chiudiScelta(v.chiave); }); box.appendChild(b);
    });
    $('choiceOverlay').classList.add('show');
}
function chiudiScelta(s) { $('choiceOverlay').classList.remove('show'); if (choiceCallback) { var cb = choiceCallback; choiceCallback = null; cb(s); } }
$('choiceOverlay').addEventListener('click', function (e) { if (e.target === this) chiudiScelta(null); });
var IC_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12.5-7.5z"/></svg>';
var IC_STOP = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2.4"/></svg>';
var IC_PAUSA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 10.5h2.2a2.4 2.4 0 0 1 0 4.8H16"/><path d="M8 2.5v2.6M12 2.5v2.6"/></svg>';
var IC_CESTINO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5h16"/><path d="M9.5 6.5V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v1.5"/><path d="M6.5 6.5l.9 12a2 2 0 0 0 2 1.9h5.2a2 2 0 0 0 2-1.9l.9-12"/></svg>';
var IC_INDIETRO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m14 6-6 6 6 6"/></svg>';

/* ---------------- dallo stato del server alla pagina ---------------- */
function bootstrap() {
    if (STATE0.active) {
        var a = STATE0.active;
        activeSessionId = a.id; activeMode = a.mode; mode = a.mode; activeDurataMin = a.durata_prevista_minuti;
        accumulatedSec = a.durata_secondi || 0; inizioMs = Core.msDa(a.data_inizio);
        usaProgetto(a.project_id, a.progetto_nome, a.progetto_colore, true);
        if (a.esito === 'pausa') { pausaDaMs = Core.msDa(a.data_ripresa); fase('paused_task'); }
        else { segmentStartMs = Core.msDa(a.data_ripresa) || inizioMs || Date.now(); fase('running'); }
        batti();
    } else if (STATE0.pausa) {
        var p = STATE0.pausa;
        pausaStartMs = Core.msDa(p.data_inizio) || Date.now(); pausaDurataMin = p.durata_prevista_minuti;
        if (p.project_id) usaProgetto(p.project_id, p.progetto_nome, p.progetto_colore, true);
        var finita = (Date.now() - pausaStartMs) / 1000 >= pausaDurataMin * 60;
        if (finita) notifiedPausaEnd = true;   // scaduta a pagina chiusa: niente notifica in ritardo
        fase(finita ? 'pausa_done' : 'pausa_running'); batti();
    } else if (STATE0.last && STATE0.last.esito === 'completato') {
        var c = STATE0.last;
        activeSessionId = c.id; activeMode = c.mode; mode = c.mode; activeDurataMin = c.durata_prevista_minuti;
        inizioMs = Core.msDa(c.data_inizio); completedEndMs = Core.msDa(c.data_fine) || Date.now();
        accumulatedSec = c.durata_secondi || (c.durata_prevista_minuti * 60) || 0;
        usaProgetto(c.project_id, c.progetto_nome, c.progetto_colore, true);
        fase('completed'); batti();
    } else fase('idle');
}
if (STATE0.preselect && !STATE0.active) usaProgetto(STATE0.preselect.id, STATE0.preselect.name, STATE0.preselect.color, true);
else { disegnaProgetto(); colora(); }
if (window.Clessidra) window.Clessidra.idle();
bootstrap();

/* Arrivo da un'attività «ogni giorno» (?min=30&auto=1): un timer di quella durata, che se richiesto parte da
   solo; senza minuti (?auto=1, il tasto di un progetto) parte com'era l'ultima volta. L'indirizzo viene ripulito perché un ricaricamento non faccia ripartire un'altra sessione. */
(function () {
    var q = new URLSearchParams(location.search), min = parseInt(q.get('min'), 10);
    var auto = q.get('auto') === '1', durata = min > 0 && min <= 600;
    if (!(durata || auto) || STATE0.active) return;
    if (durata) { mode = 0; durF = min; disegnaModo(); disegna(); }
    q.delete('min'); q.delete('auto');
    var resto = q.toString(); history.replaceState(null, '', location.pathname + (resto ? '?' + resto : ''));
    if (auto) avvia(durata ? { ricorda: 1 } : {});
})();

/* Lo stesso pomodoro su piu' dispositivi: si sostituisce lo stato di partenza e si rifa' l'idratazione. */
Core.on('cambiato', function (st) {
    fermaBattito();
    STATE0.active = st.active; STATE0.pausa = st.pausa; STATE0.last = st.last;
    activeSessionId = null; activeDurataMin = null; accumulatedSec = 0; segmentStartMs = null; completedEndMs = null; pausaDaMs = null; inizioMs = null;
    pausaStartMs = null; pausaDurataMin = null; notifiedEnd = false; notifiedPausaEnd = false; girata = false;
    if (window.Clessidra) window.Clessidra.idle();
    bootstrap(); rileggiGiornata();
    if (!st.dallaCoda) toast(T('pomodoro.altro_dispositivo'));
});
Core.on('id', function (x) { if (activeSessionId === x.provvisorio) activeSessionId = x.vero; });
Core.on('conflitto', function () { toast(T('pomodoro.gia_attivo_altrove')); });

/* Senza rete le azioni valgono subito e aspettano in coda: lo dice una riga piccola. */
(function () {
    var spia = $('pomoCoda'), testo = spia.querySelector('.pomo-coda-testo'), attesa = null;
    Core.on('coda', function (c) {
        clearTimeout(attesa);
        if (!c.n) { spia.classList.remove('is-aperta'); attesa = setTimeout(function () { spia.hidden = true; }, 300); return; }
        testo.textContent = T(c.offline ? 'pomodoro.coda_offline' : 'pomodoro.coda_invio');
        spia.classList.toggle('is-offline', !!c.offline); spia.hidden = false;
        attesa = setTimeout(function () { spia.classList.add('is-aperta'); }, c.offline ? 0 : 900);
    });
})();
Core.avviaControllo();

if (!apriModificaUltimoNonChiuso()) mostraAvvisoAbbandono();
proponiArgomentoDiOggi();

/* ---------------- l'argomento che stai studiando oggi ----------------
   Se nella pagina «da studiare» oggi c'è un argomento solo, il progetto si sceglie da sé (e lo si dice); se
   ce n'è più di uno si chiede. */
function proponiArgomentoDiOggi() {
    if (phase !== 'idle' || projectId) return;
    fetch('../planner/study_api.php', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'st_ajax=oggi' }).then(function (r) { return r.json(); }).then(function (d) {
        if (!d || !d.ok || !d.argomenti || phase !== 'idle' || projectId) return;
        var lista = d.argomenti.filter(function (a) { return a.materia_id; });
        var scegli = function (a) { usaProgetto(a.id, a.name, a.color || '', true); disegna(); toast(T('pomodoro.scelto_da_studiare', { nome: a.name })); };
        if (!lista.length) return;
        if (lista.length === 1) { scegli(lista[0]); return; }
        var voci = lista.slice(0, 4).map(function (a) { return { chiave: String(a.id), testo: a.name + (a.materia ? ' · ' + a.materia : ''), icona: IC_PLAY }; });
        voci.push({ chiave: '', testo: T('comune.no'), icona: IC_STOP });
        showChoice(T('pomodoro.studi_oggi'), T('pomodoro.studi_oggi_testo'), voci, function (s) { lista.forEach(function (a) { if (s && String(a.id) === s) scegli(a); }); });
    }).catch(function () { /* il to study può non esserci: la pagina resta com'è */ });
}

/* ---------------- l'ultimo pomodoro chiuso d'ufficio ----------------
   Gli orari sono una nostra stima (is_manual=2): si apre subito la correzione, una volta sola; se non si può,
   resta l'avviso in basso. */
function apriModificaUltimoNonChiuso() {
    var a = STATE0.avviso;
    if (!a || STATE0.active || STATE0.pausa || !window.openPomodoroStorico) return false;
    post('chiudi_avviso', { session_id: a.id }); STATE0.avviso = null;
    setTimeout(function () { try { window.openPomodoroStorico({ scope: 'all', editSessionId: a.id }); } catch (e) { if (window.console) console.error('[pomo]', e); } }, 350);
    return true;
}
function mostraAvvisoAbbandono() {
    var a = STATE0.avviso, box = $('pomoAvviso'); if (!a || !box) return;
    var ms = Core.msDa(a.data_inizio), quando = ms ? new Date(ms).toLocaleDateString(T.lingua || 'it', { day: 'numeric', month: 'long' }) + ' ' + T('pomodoro.avviso_alle') + ' ' + P.ora(ms) : '';
    $('pomoAvvisoTesto').textContent = T('pomodoro.avviso_non_terminato', { quando: quando, durata: P.breve(a.durata_secondi) });
    box.style.display = 'flex'; requestAnimationFrame(function () { box.classList.add('show'); });
    function spegni() { box.classList.remove('show'); setTimeout(function () { box.style.display = 'none'; }, 300); post('chiudi_avviso', { session_id: a.id }); }
    $('pomoAvvisoX').addEventListener('click', spegni);
    $('pomoAvvisoBody').addEventListener('click', function () { spegni(); if (window.openPomodoroStorico) window.openPomodoroStorico({ scope: 'all', editSessionId: a.id }); });
}
})();
