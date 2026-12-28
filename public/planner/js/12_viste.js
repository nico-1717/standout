/* planner/js/12_viste.js — vista mese, settimana a tabella, menu delle viste, elenco degli eventi.
   NON e' un file a se': e' un pezzo della funzione unica del planner, che
   apre in 01_stato_e_server.js e chiude in 13_avvio.js. planner_js.php li
   unisce in ordine e li manda al browser come un file solo. */
/* ------------------------------------------------------------------ */
/* Vista mese                                                          */
/* ------------------------------------------------------------------ */

function setView(v) {
    if (S.sez === 'planner') S.piuGiorni = v === 'days';
    if (v === 'days') v = 'day';
    S.view = v;
    applicaGiorni();
    disarmaSeFuoriPosto();
    document.body.classList.toggle('pl-view-month', v === 'month');
    document.body.classList.toggle('pl-view-week', v === 'week');
    var vb = $('plViewBtn');
    vb.classList.toggle('pl-on', v === 'month');
    vb.setAttribute('aria-label', T('planner.scegli_la_vista'));
    scriviVista();
    if (v === 'week') {
        closeMonthAgenda();
        $('plMonthsBar').classList.remove('pl-open');
        renderWeek();
        renderAllDay();
    } else if (v === 'month') {
        S.monthCursor = S.focusDate.slice(0, 7) + '-01';
        renderMonth();
        renderAllDay();
    } else {
        closeMonthAgenda();
        $('plMonthsBar').classList.remove('pl-open');
        buildTrack();
        renderWeekBits();
        renderPrio();
        ensureStartScroll();
    }
    syncScrollerTop();
    applyAmbient();
    applySky();
    renderWeekBits();
}

/* Sul tasto delle viste c'e' scritto dove si e': Mese, Settimana, Giorno, «3 giorni». */
function nomeVista(v) {
    return v === 'month' ? T('planner.mese') : v === 'week' ? T('planner.settimana_2')
        : v === 'days' ? T('planner.n_giorni_vista', { n: schermoLargo() ? Math.max(2, Math.min(7, S.settings.days_visible || 3)) : 3 })
        : T('planner.giorno');
}
function scriviVista() {
    var lab = $('plViewLab');
    if (lab) lab.textContent = nomeVista(vistaAdesso());
}

/* ------------------------------------------------------------------ */
/* La settimana del calendario                                         */
/* ------------------------------------------------------------------ */
/* Sette colonne, da lunedi' a domenica, e sotto ogni giorno i suoi eventi uno
   sotto l'altro, senza griglia delle ore: qui si guarda «che cosa ho questa
   settimana», gli orari li ha scritti ogni evento. Quello che dura piu' giorni
   e' una striscia sola che attraversa le colonne (la stessa geometria del
   mese: corsieDellaSettimana). */
function renderWeek() {
    var heads = $('plWeekHeads'), corpo = $('plWeekCorpo');
    if (!heads || !corpo) return;
    var inizio = monday(S.focusDate);
    if (!S.weekCache[inizio]) loadWeek(inizio).then(function () {
        if (S.view === 'week' && monday(S.focusDate) === inizio) renderWeek();
    });

    heads.innerHTML = '';
    for (var i = 0; i < 7; i++) {
        var date = addDays(inizio, i);
        var head = el('button', 'pl-wk-head' + (date === S.today ? ' pl-oggi' : '') + (date === S.focusDate ? ' pl-scelto' : ''));
        head.type = 'button';
        head.dataset.date = date;
        head.appendChild(el('span', 'pl-wk-dow', GIORNI[dowIndex(date)].slice(0, 3)));
        var riga = el('span', 'pl-wk-riga');
        riga.appendChild(el('span', 'pl-wk-num', String(parseIso(date).getDate())));
        var g = WX.on ? WX.giorni[date] : null;
        if (g) {
            var nome = wxIconaNome(g.icon, date, null, g.tmax);
            var ic = el('span', 'pl-wx pl-wk-wx' + wxClasse(nome));
            ic.innerHTML = WX_ICONE[nome] || WX_ICONE.nubi;
            ic.setAttribute('aria-label', g.label);
            riga.appendChild(ic);
        }
        head.appendChild(riga);
        head.addEventListener('click', function () { entraNelGiorno(this.dataset.date, null); });
        heads.appendChild(head);
    }

    var sett = corsieDellaSettimana(inizio);
    var su = corpo.scrollTop;
    corpo.innerHTML = '';
    var tavola = el('div', 'pl-wk-tavola');
    for (var k = 0; k < 7; k++) tavola.appendChild(wkColonna(addDays(inizio, k), k, sett));
    if (sett.corsie.length) {
        var strato = stricheDellaSettimana(inizio, sett.corsie);
        strato.classList.add('pl-wk-strisce');
        Array.prototype.forEach.call(strato.querySelectorAll('.pl-mspan'), function (b) {
            b.addEventListener('click', function (e) {
                e.stopPropagation();
                var ev = trovaEvento(+b.dataset.id || b.dataset.id, b.dataset.date);
                if (ev) openEventSheet(ev, null);
            });
        });
        tavola.appendChild(strato);
    }
    corpo.appendChild(tavola);
    corpo.scrollTop = su;
}

function wkColonna(date, k, sett) {
    var col = el('div', 'pl-wk-col' + (date === S.today ? ' pl-oggi' : '') + (date < S.today ? ' pl-passato' : ''));
    col.dataset.date = date;
    /* il posto delle strisce che passano di qui: solo in questa colonna, cosi'
       un viaggio di sabato non spinge giu' gli eventi del lunedi' */
    var quante = 0;
    sett.corsie.forEach(function (corsia, n) {
        corsia.forEach(function (p) { if (k >= p.col && k < p.col + p.lung) quante = Math.max(quante, n + 1); });
    });
    if (quante) {
        var vuoto = el('div', 'pl-wk-vuoto');
        vuoto.style.height = 'calc(' + quante + ' * var(--wk-corsia))';
        col.appendChild(vuoto);
    }
    eventsOf(date).forEach(function (ev) {
        if (ev.giorno_tot > 1 && sett.conBarra[ev.id]) return;
        var b = el('button', 'pl-wk-ev' + (ev.done ? ' pl-done' : '')
            + (ev.importance === 'high' ? ' pl-ev-high' : '') + (ev.importance === 'highest' ? ' pl-ev-highest' : ''));
        b.type = 'button';
        b.style.setProperty('--ev', evColor(ev));
        if (S.inAttesa && (S.inAttesa[ev.id] || (ev.uid && S.inAttesa[ev.uid]))) b.classList.add('pl-attesa');
        if (!ev.all_day) b.appendChild(el('span', 'pl-wk-ev-h', ev.start));
        b.appendChild(el('span', 'pl-wk-ev-t', ev.title || T('planner.senza_titolo')));
        b.title = (ev.all_day ? '' : ev.start + ' – ' + ev.end + ' · ') + (ev.title || '');
        b.addEventListener('click', function (e) { e.stopPropagation(); openEventSheet(ev, null); });
        col.appendChild(b);
    });
    col.addEventListener('click', function () {
        if (Date.now() - wkMossoA < 400) return;
        openEventSheet(null, { date: date, start: '09:00', end: '10:00' });
    });
    return col;
}

/* Avanti e indietro di una settimana, con lo stesso scivolo del mese. */
var wkMossoA = 0;
function settimanaPasso(verso) {
    var v = $('plWeekView'), cls = verso > 0 ? 'pl-slide-left' : 'pl-slide-right';
    v.classList.add(cls);
    setTimeout(function () {
        v.classList.remove(cls);
        goToDate(addDays(S.focusDate, 7 * verso), false);
    }, 160);
}
(function wkSfoglia() {
    var v = $('plWeekView');
    if (!v) return;
    var x0 = null, y0 = 0;
    v.addEventListener('touchstart', function (e) {
        if (e.touches.length !== 1) { x0 = null; return; }
        x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
    }, { passive: true });
    v.addEventListener('touchend', function (e) {
        if (x0 === null) return;
        var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
        x0 = null;
        if (Math.abs(dx) < 46 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
        wkMossoA = Date.now();
        haptic(8);
        settimanaPasso(dx < 0 ? 1 : -1);
    }, { passive: true });
    var fermo = 0;
    v.addEventListener('wheel', function (e) {
        if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 6) return;
        e.preventDefault();
        if (Date.now() - fermo < 420) return;
        fermo = Date.now();
        settimanaPasso(e.deltaX > 0 ? 1 : -1);
    }, { passive: false });
})();

/* ------------------------------------------------------------------ */
/* Il menu delle viste                                                 */
/* ------------------------------------------------------------------ */
/* Il pulsante apre un menu con le viste della sezione in cui si e' (VISTE, in
   12_sezioni.js): mese, settimana e giorno nel calendario; un giorno o piu'
   giorni nel planner. La voce di adesso e' tinta del colore della pagina. */
(function menuViste() {
    var btn = $('plViewBtn'), menu = $('plViewMenu');
    if (!btn || !menu) return;
    /* Il menu vive nel body e non nell'intestazione: la barra in alto ha il
       vetro (backdrop-filter), che per un figlio `fixed` diventa il riquadro
       di riferimento e lo ritaglia. Con il pulsante nella seconda riga il
       menu usciva dal fondo della barra e se ne vedeva solo metà. */
    document.body.appendChild(menu);

    function chiudi() {
        if (!menu.classList.contains('pl-open')) return;
        menu.classList.remove('pl-open');
        menu.setAttribute('aria-hidden', 'true');
        /* in vista mese il tastino resta acceso di suo: chiudendo il menu
           non gli si spegne addosso il segno che non era nostro */
        btn.classList.toggle('pl-on', S.view === 'month');
    }

    function apri() {
        menu.innerHTML = '';
        (VISTE[S.sez] || []).forEach(function (v) {
            var b = el('button', v === vistaAdesso() ? 'pl-on' : '', nomeVista(v));
            b.type = 'button';
            b.setAttribute('role', 'menuitem');
            b.dataset.v = v;
            menu.appendChild(b);
        });
        menu.classList.add('pl-open');
        menu.setAttribute('aria-hidden', 'false');
        /* il tastino resta premuto: è da lì che il menu è sceso, e senza
           quel segno sembra comparso da nessuna parte */
        btn.classList.add('pl-on');

        /* La posizione si prende dal tastino, una volta sola all'apertura.
           Serve `fixed` perché dentro la barra in alto il menu veniva
           ritagliato, e perché deve passare sopra la fascia delle priorità. */
        var r = btn.getBoundingClientRect();
        menu.style.top = (r.bottom + 6) + 'px';
        menu.style.left = '0px';
        var w = menu.getBoundingClientRect().width;
        var x = r.left + r.width / 2 - w / 2;
        menu.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x)) + 'px';
    }

    btn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (menu.classList.contains('pl-open')) chiudi();
        else apri();
    });

    menu.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button') : null;
        if (!b) return;
        e.stopPropagation();
        chiudi();
        setView(b.dataset.v);
    });

    /* Qualunque altra cosa lo chiude: un tocco altrove, uno scorrimento, la
       rotella. Il menu è appeso al tastino, e appena si guarda da un'altra
       parte non ha più motivo di stare lì. Si ascolta in fase di cattura per
       arrivare prima di chi si ferma il gesto per sé. */
    function altrove(e) {
        if (!menu.classList.contains('pl-open')) return;
        var t = e && e.target;
        if (t && t.closest && (t.closest('#plViewMenu') || t.closest('#plViewBtn'))) return;
        chiudi();
    }
    document.addEventListener('pointerdown', altrove, true);
    document.addEventListener('wheel', function () { chiudi(); }, { passive: true, capture: true });
    document.addEventListener('touchmove', function () { chiudi(); }, { passive: true, capture: true });
    document.addEventListener('scroll', function () { chiudi(); }, true);
    window.addEventListener('resize', chiudi);
})();

function renderMonth() {
    var cursor = parseIso(S.monthCursor);
    var bar = $('plMonthsBar');
    var wasOpen = bar.classList.contains('pl-open');
    bar.innerHTML = '';
    for (var m = -18; m <= 18; m++) {   // tre anni di mesi: la barra scorre
        var dd = new Date(cursor.getFullYear(), cursor.getMonth() + m, 1);
        var chip = el('button', 'pl-mchip' + (m === 0 ? ' pl-on' : ''), MESI[dd.getMonth()].slice(0, 3) + (dd.getFullYear() !== cursor.getFullYear() ? ' ' + String(dd.getFullYear()).slice(2) : ''));
        chip.type = 'button';
        chip.dataset.month = iso(dd);
        chip.addEventListener('click', function () {
            S.monthCursor = this.dataset.month;
            bar.classList.remove('pl-open');
            renderMonth();
            syncScrollerTopAnimated();
        });
        bar.appendChild(chip);
    }
    if (wasOpen) bar.classList.add('pl-open');
    setTimeout(function () {
        var onChip = bar.querySelector('.pl-mchip.pl-on');
        if (onChip) bar.scrollLeft = onChip.offsetLeft - bar.clientWidth / 2 + onChip.clientWidth / 2;
    }, 30);

    $('plMonthName').textContent = MESI[cursor.getMonth()];
    $('plMonthYear').textContent = cursor.getFullYear();
    applyAmbient();

    var grid = $('plMonthGrid');
    grid.innerHTML = '';
    var wd = el('div', 'pl-mwd');
    GIORNI_S.forEach(function (g) { wd.appendChild(el('span', null, g)); });
    grid.appendChild(wd);

    var start = monday(iso(new Date(cursor.getFullYear(), cursor.getMonth(), 1)));
    var need = [];
    for (var i = 0; i < 42; i++) need.push(addDays(start, i));
    var missing = {};
    need.forEach(function (d) { if (!S.events[d]) missing[monday(d)] = true; });
    Object.keys(missing).forEach(function (w) { loadWeek(w); });

    for (var r = 0; r < 6; r++) {
        var row = el('div', 'pl-mrow');
        var inizioRiga = addDays(start, r * 7);
        var sett = corsieDellaSettimana(inizioRiga);
        for (var c = 0; c < 7; c++) {
            var ds = addDays(start, r * 7 + c);
            row.appendChild(monthCell(ds, parseIso(ds).getMonth() === cursor.getMonth(),
                                      sett.corsie.length, sett.conBarra));
        }
        if (sett.corsie.length) row.appendChild(stricheDellaSettimana(inizioRiga, sett.corsie));
        grid.appendChild(row);
    }
}

/* Quante barre servono in questa settimana e su che corsia sta ognuna.
   Un evento lungo non può stare dentro una casella — le caselle hanno il
   taglio ai bordi e il testo sparirebbe al primo giorno — quindi le barre si
   disegnano su uno strato sopra la riga, che è largo tutta la settimana.
   Qui si decide solo la geometria; il disegno lo fa la funzione dopo. */
var PL_MAX_CORSIE = 3;

function corsieDellaSettimana(inizioRiga) {
    var fineRiga = addDays(inizioRiga, 6);

    /* Gli eventi lunghi stanno in tutte le giornate che coprono (li mette lì
       indexEvents), quindi la stessa riga si incontra fino a sette volte:
       si tiene una volta sola, per id. */
    var visti = {}, pezzi = [];
    for (var i = 0; i < 7; i++) {
        eventsOf(addDays(inizioRiga, i)).forEach(function (ev) {
            if (!ev.giorno_tot || ev.giorno_tot < 2 || visti[ev.id]) return;
            visti[ev.id] = true;
            /* Il pezzo di questa settimana: un evento dal 28 al 3 si spezza in
               due, e ogni metà viene ritagliata sui bordi della sua riga. */
            var da = ev.date > inizioRiga ? ev.date : inizioRiga;
            var a  = (ev.end_date || ev.date) < fineRiga ? (ev.end_date || ev.date) : fineRiga;
            pezzi.push({
                ev: ev,
                col: giorniFra(inizioRiga, da) - 1,
                lung: giorniFra(da, a),
                apre:  da === ev.date,                       // il vero primo giorno
                chiude: a === (ev.end_date || ev.date)       // il vero ultimo
            });
        });
    }
    if (!pezzi.length) return { corsie: [], conBarra: {} };

    /* Chi comincia prima sta più in alto; a parità, il più lungo — così le
       barre lunghe fanno da base e le corte si infilano sopra, invece di
       spezzare una lunga in mezzo alla settimana. */
    pezzi.sort(function (a, b) {
        if (a.col !== b.col) return a.col - b.col;
        if (a.lung !== b.lung) return b.lung - a.lung;
        return a.ev.id - b.ev.id;
    });

    var corsie = [], conBarra = {};
    pezzi.forEach(function (p) {
        for (var k = 0; k < corsie.length; k++) {
            if (corsiaLibera(corsie[k], p)) { corsie[k].push(p); conBarra[p.ev.id] = true; return; }
        }
        if (corsie.length < PL_MAX_CORSIE) { corsie.push([p]); conBarra[p.ev.id] = true; }
        /* Oltre il massimo non si aggiungono corsie. `conBarra` resta senza
           questo id apposta: la casella lo rimetterà nel suo elenco come una
           riga qualsiasi, e finirà nel "+N" come tutti gli altri.
           Prima veniva tolto dalla casella perché "è disegnato come barra" e
           poi non disegnato perché le corsie erano finite: spariva e basta. */
    });
    return { corsie: corsie, conBarra: conBarra };
}

function corsiaLibera(corsia, p) {
    for (var i = 0; i < corsia.length; i++) {
        var q = corsia[i];
        if (p.col < q.col + q.lung && q.col < p.col + p.lung) return false;
    }
    return true;
}

function stricheDellaSettimana(inizioRiga, corsie) {
    var strato = el('div', 'pl-mspans');
    corsie.forEach(function (corsia, k) {
        corsia.forEach(function (p) {
            var b = el('div', 'pl-mspan'
                + (p.apre ? ' pl-msp-apre' : '')
                + (p.chiude ? ' pl-msp-chiude' : ''));
            b.style.gridColumn = (p.col + 1) + ' / span ' + p.lung;
            b.style.gridRow = (k + 1);
            b.style.setProperty('--ev', evColor(p.ev));
            b.dataset.id = p.ev.id;
            b.dataset.date = p.ev.date;
            /* Il titolo si scrive all'inizio del pezzo, quindi anche a capo
               settimana: una barra che entra da lunedì senza nome non si
               saprebbe di cosa è la continuazione. */
            b.textContent = p.apre ? p.ev.title : ('… ' + p.ev.title);
            strato.appendChild(b);
        });
    });
    return strato;
}

function monthCell(date, inMonth, corsie, conBarra) {
    var cell = el('div', 'pl-mcell' + (inMonth ? '' : ' pl-out')
        + (date < S.today ? ' pl-past-d' : '') + (date === S.today ? ' pl-today-d' : ''));
    cell.dataset.date = date;   // serve a "tieni premuto e trascina" (MP, piu' sotto)
    var wtag = wxTag(date);
    if (wtag) cell.appendChild(wtag);   // sta nell'angolo, fuori dal flusso
    cell.appendChild(el('div', 'pl-mcell-n pl-serif', String(parseIso(date).getDate())));

    /* Lo spazio che le barre occupano sopra la casella. Le barre stanno su uno
       strato a parte, quindi non spingono niente da sole: senza questo vuoto
       si stamperebbero sopra i primi eventi della casella. Tutte le caselle
       della stessa riga ricevono lo stesso numero di corsie, così i giorni
       restano allineati anche dove la barra non passa. */
    if (corsie > 0) {
        var vuoto = el('div', 'pl-mcell-corsie');
        /* L'altezza di una corsia sta nel CSS (--pl-corsia): scriverla anche
           qui vorrebbe dire due numeri da tenere d'accordo, e il giorno che
           uno dei due cambia le barre finiscono sopra agli eventi. */
        vuoto.style.height = 'calc(' + corsie + ' * var(--pl-corsia, 15px))';
        cell.appendChild(vuoto);
    }

    /* nella casella del mese contano prima gli importantissimi, poi gli
       importanti, e all'interno di ciascun gruppo l'ordine dell'orario */
    var rank = { highest: 0, high: 1, normal: 2 };
    var list = eventsOf(date).slice()
        /* Gli eventi di più giorni che hanno ottenuto una barra sono già
           disegnati sopra: qui tornerebbero una seconda volta, una per ogni
           giornata coperta. Quelli rimasti fuori dalle corsie invece restano,
           altrimenti sparirebbero da entrambe le parti. */
        .filter(function (e) { return !(e.giorno_tot > 1 && conBarra && conBarra[e.id]); })
        .sort(function (a, b) {
        var ra = rank[a.importance] !== undefined ? rank[a.importance] : 2;
        var rb = rank[b.importance] !== undefined ? rank[b.importance] : 2;
        if (ra !== rb) return ra - rb;
        if (a.all_day !== b.all_day) return a.all_day ? -1 : 1;
        return toMin(a.start) - toMin(b.start);
    });
    list.slice(0, 3).forEach(function (ev) {
        var e = el('div', 'pl-mev', ev.title);
        e.style.setProperty('--ev', evColor(ev));
        cell.appendChild(e);
    });
    if (list.length > 3) cell.appendChild(el('div', 'pl-mmore', '+' + (list.length - 3)));

    var dj = S.diary[date];
    if (dj && (dj.has_text || dj.has_lists)) {
        var foot = el('div', 'pl-mcell-foot');
        var tag2 = el('button', 'pl-mtag');
        tag2.type = 'button';
        tag2.setAttribute('aria-label', T('planner.leggi_il_diario_di_questo'));
        tag2.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 4h12v16H8a2 2 0 01-2-2z"/></svg>';
        tag2.addEventListener('click', function (e) {
            e.stopPropagation();
            if (window.standoutDiaryPeek) window.standoutDiaryPeek(date);
        });
        foot.appendChild(tag2);
        cell.appendChild(foot);
    }
    /* Un tocco entra nel giorno, e basta: è l'unica cosa che ci si aspetta
       toccando una casella del calendario. L'elenco degli eventi ha adesso la
       sua maniglia sotto la griglia, così i due gesti non si contendono più
       lo stesso tocco. */
    cell.addEventListener('click', function () {
        /* Con l'elenco aperto, toccare fuori vuol dire "chiudi" e basta: è il
           primo gesto che viene in mente per far sparire un pannello. */
        if (monthAgendaAperta()) { closeMonthAgenda(); return; }
        if (Date.now() - magendaChiusaA < 400) return;
        /* il tocco che chiude un "tieni premuto" non e' un tocco per entrare */
        if (MP.attivo || Date.now() - MP.finitoA < 500) return;
        entraNelGiorno(date, cell);
    });
    return cell;
}

/* Da quanto il pannello è stato chiuso. Serve perché sul telefono la
   chiusura avviene già al `pointerdown` sulla griglia, e il `click` che
   arriva subito dopo trovava il pannello chiuso: apriva il giorno su cui il
   dito si era appoggiato per chiudere, che non è quello che si voleva. */
var magendaChiusaA = 0;

function monthAgendaAperta() {
    var box = $('plMonthAgenda');
    return !!(box && box.classList.contains('pl-open'));
}

/* Dal mese al giorno: l'elenco si chiude, la casella fa la sua animazione e
   poi si passa alla vista settimanale su quel giorno. */
function entraNelGiorno(date, cell) {
    closeMonthAgenda();
    if (cell) cell.classList.add('pl-anim-open');
    setTimeout(function () {
        S.focusDate = date;
        setView('day');
        renderWeekBits();
        renderPrio();
        loadWeek(monday(date));
    }, 140);
}

/* ------------------------------------------------------------------ */
/* Elenco degli eventi dal giorno scelto in avanti                     */
/* ------------------------------------------------------------------ */
function closeMonthAgenda() {
    var box = $('plMonthAgenda');
    if (!box) return;
    box.classList.remove('pl-open');
    box.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('pl-magenda-open');
    magendaChiusaA = Date.now();
    var pull = $('plMonthPull');
    if (pull) pull.classList.remove('pl-aperto');
}

/* La maniglia sotto il calendario tira su l'elenco. Parte da oggi se oggi è
   nel mese che si sta guardando, se no dal suo primo giorno: è il punto da cui
   uno si aspetta che l'elenco cominci. */
(function maniglia() {
    var b = $('plMonthPull');
    if (!b) return;
    b.addEventListener('click', function (e) {
        e.stopPropagation();
        if (monthAgendaAperta()) { closeMonthAgenda(); return; }
        var c = parseIso(S.monthCursor);
        var primo = iso(new Date(c.getFullYear(), c.getMonth(), 1));
        var oggiQui = parseIso(S.today).getMonth() === c.getMonth()
                   && parseIso(S.today).getFullYear() === c.getFullYear();
        openMonthAgenda(oggiQui ? S.today : primo);
    });
})();

/* Toccare fuori dal pannello lo chiude, non solo sulle caselle: il dito può
   finire anche sullo sfondo della griglia o sull'intestazione del mese. */
(function chiudiMeseFuori() {
    var mv = $('plMonthView');
    if (!mv) return;
    mv.addEventListener('click', function (e) {
        if (!monthAgendaAperta()) return;
        if (e.target.closest && e.target.closest('#plMonthAgenda')) return;
        closeMonthAgenda();
    });
})();

function openMonthAgenda(fromDate) {
    var box = $('plMonthAgenda'), body = $('plMagendaBody');
    if (!box || !body) return;
    S.agendaFrom = fromDate;
    body.innerHTML = '';
    body.scrollTop = 0;

    /* trenta giorni in avanti: quanto basta per farsi un'idea senza
       trascinare in memoria mesi interi */
    var giorni = 30, trovati = 0, mancanti = {};
    for (var i = 0; i < giorni; i++) {
        var ds = addDays(fromDate, i);
        if (!S.events[ds]) mancanti[monday(ds)] = true;
    }
    Object.keys(mancanti).forEach(function (w) { loadWeek(w); });

    for (var k = 0; k < giorni; k++) {
        var d2 = addDays(fromDate, k);
        var lista = eventsOf(d2);
        if (!lista.length) continue;
        body.appendChild(agendaDayHeader(d2));
        lista.sort(function (a, b) {
            if (a.all_day !== b.all_day) return a.all_day ? -1 : 1;
            return toMin(a.start) - toMin(b.start);
        }).forEach(function (ev) { body.appendChild(agendaRow(ev)); });
        trovati++;
    }
    if (!trovati) {
        body.appendChild(agendaDayHeader(fromDate));
        body.appendChild(el('div', 'pl-ma-empty', T('planner.niente_in_programma_nei_prossimi')));
    }

    box.classList.add('pl-open');
    box.setAttribute('aria-hidden', 'false');
    document.body.classList.add('pl-magenda-open');
    var pull = $('plMonthPull');
    if (pull) pull.classList.add('pl-aperto');
}

/* "OGGI 15/9", "DOMANI 16/9", poi il giorno della settimana */
function agendaDayHeader(date) {
    var d = parseIso(date);
    var head = el('div', 'pl-ma-day');
    var etichetta;
    if (date === S.today) etichetta = T('comune.oggi');
    else if (date === addDays(S.today, 1)) etichetta = T('comune.domani');
    else if (date === addDays(S.today, -1)) etichetta = T('planner.ieri_t');
    else etichetta = GIORNI[dowIndex(date)];

    /* Il nome del giorno è un pulsante: toccandolo si va a vedere quel giorno
       nella vista settimanale. Il tag del meteo resta fuori, che ha già il
       suo tocco e aprirebbe due cose insieme. */
    var vai = el('button', 'pl-ma-goto');
    vai.type = 'button';
    vai.setAttribute('aria-label', T('planner.vai_a', {giorno: etichetta + ' ' + d.getDate() + '/' + (d.getMonth() + 1)}));
    vai.appendChild(el('span', 'pl-ma-when' + (date < S.today ? ' pl-ma-past' : ''), etichetta));
    vai.appendChild(el('span', 'pl-ma-date', d.getDate() + '/' + (d.getMonth() + 1)));
    vai.addEventListener('click', function (e) {
        e.stopPropagation();
        entraNelGiorno(date, null);
    });
    head.appendChild(vai);
    var wt = wxTag(date);
    if (wt) head.appendChild(wt);
    return head;
}

function agendaRow(ev) {
    var row = el('button', 'pl-ma-ev' + (ev.done ? ' pl-ma-done' : ''));
    row.type = 'button';
    var dot = el('span', 'pl-ma-dot');
    dot.style.background = evColor(ev);
    row.appendChild(dot);

    var mid = el('div');
    mid.style.cssText = 'flex:1;min-width:0;display:flex;gap:10px;align-items:flex-start';
    if (ev.all_day) {
        var chip = el('span', 'pl-ma-allday', T('planner.tutto_il_giorno_l'));
        chip.style.flexShrink = '0';
        mid.appendChild(chip);
    } else {
        mid.appendChild(el('span', 'pl-ma-hours', ev.start + ' – ' + ev.end
            + (ev.giorno_tot > 1 ? ' (' + ev.giorno_num + '/' + ev.giorno_tot + ')' : '')));
    }
    var txt = el('div');
    txt.style.cssText = 'flex:1;min-width:0';
    txt.appendChild(el('div', 'pl-ma-t', ev.title));
    var sotto = [];
    if (ev.project_name) sotto.push(ev.project_name);
    if (ev.category_id) { var c = catById(ev.category_id); if (c) sotto.push(c.name); }
    if (sotto.length) txt.appendChild(el('div', 'pl-ma-sub', sotto.join(' · ')));
    mid.appendChild(txt);
    row.appendChild(mid);

    row.addEventListener('click', function () { openEventSheet(ev, null); });
    return row;
}

$('plMagendaClose').addEventListener('click', closeMonthAgenda);

/* Si chiude anche trascinando la maniglia verso il basso, o toccando la
   griglia del mese sopra: prima l'unico modo era centrare quel trattino
   sottile, e da telefono era una piccola tortura. */
(function magendaClose() {
    var grab = $('plMagendaClose'), box = $('plMonthAgenda');
    if (!grab || !box) return;
    var y0 = null;
    grab.addEventListener('touchstart', function (e) {
        if (e.touches.length === 1) y0 = e.touches[0].clientY;
    }, { passive: true });
    grab.addEventListener('touchmove', function (e) {
        if (y0 === null) return;
        if (e.touches[0].clientY - y0 > 40) { y0 = null; closeMonthAgenda(); }
    }, { passive: true });
    grab.addEventListener('touchend', function () { y0 = null; }, { passive: true });

    /* un tocco sulla griglia del mese, sopra al pannello, lo richiude */
    var grid = $('plMonthGrid');
    if (grid) grid.addEventListener('pointerdown', function () {
        if (box.classList.contains('pl-open')) closeMonthAgenda();
    }, true);
})();

/* su e giù cambia mese, destra e sinistra cambia anno */
function monthStep(months, years, dir) {
    var c = parseIso(S.monthCursor);
    var next = new Date(c.getFullYear() + years, c.getMonth() + months, 1);
    var mv = $('plMonthView');
    var cls = 'pl-slide-' + dir;
    mv.classList.add(cls);
    setTimeout(function () {
        S.monthCursor = iso(next);
        renderMonth();
        mv.classList.remove(cls);
        if ($('plMonthAgenda').classList.contains('pl-open')) closeMonthAgenda();
    }, 210);
}

(function monthSwipe() {
    var mv = $('plMonthView');
    if (!mv) return;
    var x0 = 0, y0 = 0, t0 = 0, on = false;
    mv.addEventListener('touchstart', function (e) {
        if (e.touches.length !== 1) return;
        x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); on = true;
    }, { passive: true });
    mv.addEventListener('touchend', function (e) {
        if (!on) return;
        on = false;
        /* il dito stava allungando un evento nuovo, non sfogliando i mesi */
        if (MP.attivo || Date.now() - MP.finitoA < 500) return;
        if (Date.now() - t0 > 900) return;
        var t = e.changedTouches[0];
        var dx = t.clientX - x0, dy = t.clientY - y0;
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 42) {
            if (dy < 0) monthStep(1, 0, 'up');      // dito verso l'alto: mese successivo
            else monthStep(-1, 0, 'down');
            haptic(8);
        } else if (Math.abs(dx) > 48) {
            // dito da destra verso sinistra (dx negativo): anno successivo
            if (dx < 0) monthStep(0, 1, 'left');
            else monthStep(0, -1, 'right');
            haptic(8);
        }
    }, { passive: true });

    /* rotella del mouse: verticale cambia mese, orizzontale cambia anno
       (stessa direzione invertita dello swipe: verso sinistra = avanti). */
    var wheelLock = 0;
    mv.addEventListener('wheel', function (e) {
        var adx = Math.abs(e.deltaX), ady = Math.abs(e.deltaY);
        if (adx < 3 && ady < 3) return;
        e.preventDefault();
        var now = Date.now();
        if (now - wheelLock < 320) return;
        wheelLock = now;
        if (ady >= adx) {
            if (e.deltaY > 0) monthStep(1, 0, 'up'); else monthStep(-1, 0, 'down');
        } else {
            if (e.deltaX < 0) monthStep(0, 1, 'left'); else monthStep(0, -1, 'right');
        }
        haptic(6);
    }, { passive: false });
})();


/* ------------------------------------------------------------------ */
/* Tenere premuto un giorno del mese crea un evento                    */
/* ------------------------------------------------------------------ */
/* Il dito si appoggia su un giorno e ci resta: dopo un attimo compare il
   blocco del nuovo evento in quel giorno. Muovendo il dito il blocco si
   allunga fino al giorno sotto il dito (anche all'indietro, e anche su piu'
   settimane): alzandolo si apre il popup del nuovo evento, gia' con quei
   giorni. Un giorno solo resta un evento con orario; piu' giorni diventano
   un evento "tutto il giorno", che e' quello che di solito si vuole quando
   si segna una vacanza o un viaggio.
   Prima dello scatto basta muovere il dito di poco per tornare ai gesti di
   sempre: tocco per entrare nel giorno, scorrimento per cambiare mese. */
var MP = { timer: null, attivo: false, da: null, a: null, x0: 0, y0: 0, id: null, finitoA: 0 };
var MP_ATTESA = 380, MP_TOLLERANZA = 9;

(function pressioneMese() {
    var grid = $('plMonthGrid');
    if (!grid) return;

    function cellaSotto(x, y) {
        var t = document.elementFromPoint(x, y);
        return t && t.closest ? t.closest('.pl-mcell') : null;
    }
    function intervallo() {
        return MP.da <= MP.a ? [MP.da, MP.a] : [MP.a, MP.da];
    }
    function pulisci() {
        Array.prototype.forEach.call(grid.querySelectorAll('.pl-mprev'), function (n) { n.remove(); });
        Array.prototype.forEach.call(grid.querySelectorAll('.pl-msel'), function (n) { n.classList.remove('pl-msel'); });
    }
    /* Il blocco si disegna riga per riga, come le barre degli eventi lunghi
       (stricheDellaSettimana): uno strato sopra la settimana, largo quanto i
       giorni scelti, arrotondato solo dove l'evento comincia e finisce. */
    function disegna(primo) {
        pulisci();
        var r = intervallo(), n = giorniFra(r[0], r[1]);
        Array.prototype.forEach.call(grid.querySelectorAll('.pl-mrow'), function (row) {
            var celle = row.querySelectorAll('.pl-mcell');
            var c0 = -1, c1 = -1;
            for (var i = 0; i < celle.length; i++) {
                var d = celle[i].dataset.date;
                if (d >= r[0] && d <= r[1]) {
                    celle[i].classList.add('pl-msel');
                    if (c0 < 0) c0 = i;
                    c1 = i;
                }
            }
            if (c0 < 0) return;
            var strato = el('div', 'pl-mprev');
            var apre = celle[c0].dataset.date === r[0], chiude = celle[c1].dataset.date === r[1];
            var b = el('div', 'pl-mprev-bar' + (primo ? ' pl-anim' : '') + (apre ? ' pl-msp-apre' : '') + (chiude ? ' pl-msp-chiude' : ''));
            b.style.gridColumn = (c0 + 1) + ' / span ' + (c1 - c0 + 1);
            var testo = T('planner.nuovo_evento');
            if (n > 1) testo += ' · ' + T('planner.mp_n_giorni', {n: n});
            b.textContent = apre ? testo : ('… ' + T('planner.nuovo_evento'));
            strato.appendChild(b);
            row.appendChild(strato);
        });
    }
    function fermaAttesa() {
        if (MP.timer) { clearTimeout(MP.timer); MP.timer = null; }
    }
    function annulla() {
        fermaAttesa();
        if (MP.attivo) { MP.attivo = false; MP.finitoA = Date.now(); pulisci(); }
        document.body.classList.remove('pl-mpress');
        MP.id = null;
    }
    function apriNuovo(da, a) {
        var piuGiorni = a > da;
        var slot = (zoomCfg(S.zoom) || {}).slot || 30;
        var inizio = 9 * 60, durata = Math.max(60, slot);
        openEventSheet(null, {
            date: da, end_date: a, all_day: piuGiorni,
            start: toHM(inizio), end: toHM(Math.min(1439, inizio + durata))
        });
    }

    grid.addEventListener('pointerdown', function (e) {
        if (e.button) return;                       // solo il tasto principale / il dito
        if (MP.id !== null) { annulla(); return; }  // un secondo dito annulla
        if (monthAgendaAperta()) return;
        var c = e.target.closest ? e.target.closest('.pl-mcell') : null;
        if (!c || !c.dataset.date) return;
        if (e.target.closest('.pl-mtag, .pl-wx')) return;   // i tastini della casella fanno altro
        MP.id = e.pointerId; MP.x0 = e.clientX; MP.y0 = e.clientY;
        MP.da = MP.a = c.dataset.date;
        MP.timer = setTimeout(function () {
            MP.timer = null;
            MP.attivo = true;
            document.body.classList.add('pl-mpress');
            haptic(14);
            disegna(true);
        }, MP_ATTESA);
    });

    window.addEventListener('pointermove', function (e) {
        if (MP.id === null || e.pointerId !== MP.id) return;
        if (!MP.attivo) {
            /* il dito si e' mosso prima dello scatto: e' uno scorrimento */
            if (Math.abs(e.clientX - MP.x0) > MP_TOLLERANZA || Math.abs(e.clientY - MP.y0) > MP_TOLLERANZA) {
                fermaAttesa(); MP.id = null;
            }
            return;
        }
        var c = cellaSotto(e.clientX, e.clientY);
        if (c && c.dataset.date && c.dataset.date !== MP.a) {
            MP.a = c.dataset.date;
            haptic(5);
            disegna();
        }
    });

    window.addEventListener('pointerup', function (e) {
        if (MP.id === null || e.pointerId !== MP.id) return;
        if (!MP.attivo) { fermaAttesa(); MP.id = null; return; }
        var r = intervallo();
        MP.attivo = false; MP.id = null; MP.finitoA = Date.now();
        document.body.classList.remove('pl-mpress');
        apriNuovo(r[0], r[1]);
        /* il blocco resta un attimo, mentre sale il popup: poi va via */
        setTimeout(pulisci, 320);
    });

    window.addEventListener('pointercancel', function (e) {
        if (MP.id !== null && e.pointerId === MP.id) annulla();
    });
    /* su telefono il tieni-premuto aprirebbe il menu del browser */
    grid.addEventListener('contextmenu', function (e) { e.preventDefault(); });
})();
