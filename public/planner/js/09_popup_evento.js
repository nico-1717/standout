/* planner/js/09_popup_evento.js — il popup dell'evento.
   NON e' un file a se': e' un pezzo della funzione unica del planner, che
   apre in 01_stato_e_server.js e chiude in 13_avvio.js. planner_js.php li
   unisce in ordine e li manda al browser come un file solo. */
/* ------------------------------------------------------------------ */
/* Popup dell'evento                                                   */
/* ------------------------------------------------------------------ */
function openEventSheet(existing, seed) {
    var d = existing ? {
        id: existing.id, title: existing.title, notes: existing.notes || '',
        location: existing.location || '', guests: (existing.guests || []).slice(),
        place_name: existing.place_name || null,
        place_lat: (existing.place_lat === 0 || existing.place_lat) ? existing.place_lat : null,
        place_lon: (existing.place_lon === 0 || existing.place_lon) ? existing.place_lon : null,
        place_ref: existing.place_ref || null,
        /* il lucchetto arriva dal server; per gli eventi salvati prima della
           colonna il valore manca, e allora vale chiuso come per i nuovi */
        duration_locked: existing.duration_locked !== false,
        calendar_id: existing.calendar_id || null,
        date: existing.date,
        /* La fine dal server arriva sempre risolta (mai nulla): un evento di
           un giorno solo ha end_date uguale a date. Il popup ragiona su questo
           e non deve mai chiedersi se il valore esiste. */
        end_date: existing.end_date || existing.date,
        start: existing.start, end: existing.end, all_day: existing.all_day,
        category_id: existing.category_id, project_id: existing.project_id,
        project_name: existing.project_name, project_color: existing.project_color,
        importance: existing.importance, color: existing.color, type: existing.type,
        notify: existing.notify, notify_min: existing.notify_min,
        repeat: existing.repeat, repeat_interval: existing.repeat_interval,
        repeat_unit: existing.repeat_unit, repeat_until: existing.repeat_until,
        habit_id: existing.habit_id, routine_group: existing.routine_group || null
    } : {
        /* nel planner nasce una cosa del planner, nel calendario un evento: si
           cambia con l'interruttore in cima */
        id: 0, title: '', notes: '', location: '', guests: [], calendar_id: S.sez === 'planner' ? calPlanner() || null : null,
        place_name: null, place_lat: null, place_lon: null, place_ref: null,
        duration_locked: false,  // si parte da 'auto': la durata segue l'inizio, non la fine
        /* end_date e all_day li puo' dare chi apre (il mese, tenendo premuto
           e trascinando su piu' giorni): se mancano, un giorno solo con orario */
        date: seed.date, end_date: seed.end_date || seed.date, start: seed.start, end: seed.end,
        all_day: !!seed.all_day, category_id: S.defaultCat, project_id: null, importance: 'normal',
        color: null, type: 'event', notify: notificaPredefinita().notify, notify_min: notificaPredefinita().notify_min,
        repeat: 'none', repeat_interval: 1, repeat_unit: 'week', repeat_until: null
    };
    S.draft = { data: d, dirty: false, isNew: !existing, origDate: existing ? existing.date : null };
    // Salviamo la regola originale per capire se viene modificata
    S.draft.origRepeat = existing ? {
        repeat: existing.repeat,
        repeat_interval: existing.repeat_interval,
        repeat_unit: existing.repeat_unit,
        repeat_until: existing.repeat_until
    } : null;

    $('plEvKicker').textContent = existing ? T('planner.modifica') : T('planner.nuovo_evento');
    $('plEvTrash').classList.toggle('pl-hidden', !existing);
    renderEventSheet();
    $('plEvBody').scrollTop = 0;   // si riapre dall'inizio, non da dove si era arrivati l'altra volta
    openOv('plEventOv');
    /* nuovo evento: il titolo è già pronto con la tastiera aperta, così si
       scrive subito senza un tocco in più */
    if (!existing) {
        var focusTitle = function () {
            var i = $('plEvTitle');
            if (i) { i.focus(); try { i.setSelectionRange(0, 0); } catch (e) {} }
        };
        focusTitle();
        setTimeout(focusTitle, 60);
        setTimeout(focusTitle, 420);
    }
}

function tintSheet() {
    var d = S.draft.data;
    var color = d.color || (d.category_id ? (catById(d.category_id) || {}).color : null) || d.project_color || NEUTRAL;
    $('plEventSheet').style.setProperty('--ev', color);
    /* senza categoria il foglio resta grigio, non del beige neutro degli eventi */
    $('plEventSheet').classList.toggle('pl-ev-neutro', color === NEUTRAL);
}

function renderEventSheet() {
    var d = S.draft.data;
    var body = $('plEvBody');
    body.innerHTML = '';
    tintSheet();

    /* di chi e': del planner o del calendario. Un'abitudine, una routine e un
       blocco di studio sono del planner e basta: li' non c'e' niente da scegliere. */
    var suo = d.calendar_id ? calById(d.calendar_id) : null;
    var nelPlanner = delPlanner(d);
    if (!d.habit_id && !d.routine_group && !(suo && suo.role === 'study')) {
        var dove = seg([['planner', T('planner.sez_planner')], ['calendar', T('planner.sez_calendario')]], nelPlanner ? 'planner' : 'calendar', function (v) {
            if ((v === 'planner') === nelPlanner) return;
            haptic(8);
            if (v === 'planner') { d.calendar_prima = d.calendar_id; d.calendar_id = calPlanner() || null; }
            else { d.calendar_id = d.calendar_prima || null; d.type = 'event'; }   // un task e' solo del planner
            S.draft.dirty = true;
            renderEventSheet();
        });
        dove.classList.add('pl-ev-dove');
        var icDove = ['<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h10M4 18h13"/></svg>',
                      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="5" width="16" height="15" rx="2.4"/><path d="M4 10h16M9 5V3M15 5V3"/></svg>'];
        Array.prototype.forEach.call(dove.children, function (b, i) { b.insertAdjacentHTML('afterbegin', icDove[i]); });
        body.appendChild(dove);
    }

    /* titolo + progetto */
    var f1 = el('div', 'pl-field');
    var trow = el('div', 'pl-title-row pl-ev-titolo');
    var title = el('input', 'pl-in');
    title.type = 'text'; title.id = 'plEvTitle'; title.placeholder = T('planner.titolo'); title.maxLength = 180;
    title.value = d.title;
    title.addEventListener('input', function () {
        d.title = title.value;
        S.draft.dirty = true;
        if (S.draft.ridisegnaProposte) S.draft.ridisegnaProposte();
        /* il luogo può arrivare da solo, se il titolo nomina un posto della
           rubrica (la funzione sta più in basso, nella parte del luogo) */
        agganciaLuogo();
    });
    trow.appendChild(title);
    var pbtn = el('button', 'pl-icon-btn');
    pbtn.type = 'button';
    pbtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7.5A1.5 1.5 0 015.5 6h4l1.6 2H18a1.5 1.5 0 011.5 1.5v7A1.5 1.5 0 0118 18H5.5A1.5 1.5 0 014 16.5z"/></svg>';
    pbtn.addEventListener('click', function () {
        var modal = $('ps-modal-plev');
        if (modal && window.psOpen) window.psOpen(modal);
        else toast(T('planner.selettore_progetti_non_disponibile'));
    });
    trow.appendChild(pbtn);
    f1.appendChild(trow);
    if (d.project_name) {
        var pn = el('div', 'pl-row-sub', T('planner.progetto_due') + d.project_name);
        pn.style.margin = '6px 2px 0';
        f1.appendChild(pn);
    }
    /* Evento o task, subito sotto il titolo e su una riga sola.
       Stava in fondo, in un campo con l'etichetta sopra e il selettore a capo:
       occupava l'altezza di un campo intero per una scelta fra due parole, e
       si trovava dopo aver scorso tutto il popup. Qui è la seconda cosa che si
       decide di un evento, ed è giusto che stia dove la si decide. */
    var trow2 = el('div', 'pl-tipo-riga');
    if (nelPlanner) trow2.appendChild(seg([['event', T('planner.evento')], ['task', T('planner.task')]], d.type, function (v) {
        d.type = v; S.draft.dirty = true; renderEventSheet();
    }));
    /* La priorità sta sulla stessa riga, a destra: e' lo stesso tipo di scelta
       (tre parole in un selettore), e prima occupava un campo intero piu' in
       basso. Su schermi stretti va a capo ma resta allineata a destra. */
    var prio = seg([['normal', T('planner.normale')], ['high', T('planner.importante')], ['highest', T('planner.importantissimo')]], d.importance, function (v) {
        d.importance = v; S.draft.dirty = true; renderEventSheet();
    });
    prio.classList.add('pl-prio-seg');
    prio.setAttribute('title', T('planner.importanza'));
    trow2.appendChild(prio);
    f1.appendChild(trow2);
    body.appendChild(f1);

    /* QUANDO: l'inizio e la fine in grande, una freccia in mezzo, la data sotto
       ognuno. Sotto, la pillola con la durata, il lucchetto e «tutto il giorno»:
       la durata si cambia toccandola (un campo ora). */
    var fd = el('div', 'pl-field pl-ev-quando');
    var when = el('div', 'pl-ev-ore' + (d.all_day ? ' pl-ev-ore-date' : ''));
    function colonnaOra(label, data, ora) {
        var c = el('div', 'pl-ev-ora');
        c.appendChild(el('span', 'pl-ev-ora-lab', label));
        if (ora) c.appendChild(ora);
        c.appendChild(data);
        return c;
    }

    var dataIn = dateInput(d.date, function (v) {
        /* Spostando il giorno di inizio, la fine lo segue conservando la
           durata: un evento dal 3 al 5 spostato al 10 va dal 10 al 12. Senza,
           diventerebbe "dal 10 al 5", cioe' niente — ed e' la stessa regola che
           applica il server quando l'evento viene trascinato. */
        var giorni = giorniFra(d.date, d.end_date);
        d.date = v;
        d.end_date = giorni > 1 ? piuGiorni(v, giorni - 1) : v;
        S.draft.dirty = true;
        aggiornaFine();
        tintSheet();
    });

    /* La data di fine sta accanto all'orario di fine: è la stessa informazione.
       Finché coincide con il giorno di inizio resta sbiadita; appena diventa
       un giorno diverso si accende, perché a quel punto cambia la sostanza
       dell'evento. */
    var fineData = dateInput(d.end_date || d.date, function (v) {
        if (!v) { fineData.value = d.date; return; }
        // prima dell'inizio non ha senso: si riporta al giorno di inizio
        if (v < d.date) v = d.date;
        d.end_date = v;
        S.draft.dirty = true;
        aggiornaFine();
        tintSheet();
    });
    fineData.classList.add('pl-pick-data-fine');

    function aggiornaFine() {
        if (!d.end_date) d.end_date = d.date;
        fineData.value = d.end_date;
        fineData.classList.toggle('pl-spenta', d.end_date === d.date);
    }
    aggiornaFine();

    function impostaTuttoIlGiorno(v) {
        d.all_day = v;
        /* Togliendo la spunta restavano 00:00–23:59, cioè un evento di tutto
           il giorno con un altro nome. Gli si dà un'ora vera: la prima libera
           a partire da quella che si sta guardando. Il controllo sugli orari
           serve a non buttare via un orario già scelto e poi ripreso. */
        if (!v && (!d.start || d.start === '00:00') && (!d.end || d.end === '23:59')) {
            var inizio = firstFreeMinute(60);
            d.start = toHM(inizio);
            d.end = toHM(Math.min(1439, inizio + 60));
        }
        S.draft.dirty = true; renderEventSheet();
    }

    var pill = el('div', 'pl-pill');
    var sIn = null, eIn = null;

    if (!d.all_day) {
        /* Gli orari si aggiornano fra loro senza ridisegnare il popup:
           ricostruirlo a ogni cambio faceva perdere il fuoco al campo e
           rimetteva il valore di partenza appena si staccava il dito. */
        var durIn, durTxt;
        /* TRE STATI, non due.
           - 'auto' (leggerissimo, chiuso): spostando l'inizio la durata resta
             e la fine segue; spostando la fine l'inizio non si muove e la
             durata cambia. È il comportamento che ci si aspetta senza
             pensarci, ed è quello di partenza.
           - 'chiuso' (deciso): la durata è ferma sempre, quindi spostando la
             fine si trascina anche l'inizio.
           - 'aperto' (chiaro): la durata non è mai ferma, quindi anche
             spostando l'inizio la fine resta dov'è.
           Aprendo un evento si riparte sempre da 'auto', anche se l'ultima
           volta era stato chiuso: il lucchetto dice come si comporteranno i
           campi *adesso*, non che aria tirava l'altra volta, e ritrovarselo
           chiuso senza averlo toccato spostava orari che non si volevano
           spostare. Nel database resta il sì/no `duration_locked`, che ormai
           serve solo a chi legge l'evento da fuori. */
        var stato = 'auto';
        d.duration_locked = false;
        function refreshTimes(skip) {
            var m = Math.min(1439, toMin(d.end) - toMin(d.start));
            if (sIn && skip !== 'start') sIn.value = d.start;
            if (eIn && skip !== 'end') eIn.value = d.end;
            if (durIn && skip !== 'dur') durIn.value = toHM(m);
            if (durTxt) durTxt.textContent = durLabel(m);
            tintSheet();
        }
        sIn = oraInput(d.start, function (v) {
            var dur = Math.max(5, toMin(d.end) - toMin(d.start));
            d.start = v;
            /* con il lucchetto aperto la fine resta dov'è; negli altri due
               stati spostare l'inizio porta con sé la fine */
            if (stato !== 'aperto') {
                d.end = toHM(Math.min(1439, toMin(v) + dur));
            } else if (toMin(d.end) <= toMin(v)) {
                /* aperto: la fine resta dov'è, ma non può cadere prima
                   dell'inizio, altrimenti l'evento avrebbe durata negativa */
                d.end = toHM(Math.min(1439, toMin(v) + 5));
            }
            S.draft.dirty = true;
            refreshTimes('start');
        });
        eIn = oraInput(d.end, function (v) {
            /* solo il lucchetto chiuso trascina l'inizio: negli altri due
               stati la fine si sposta da sola e la durata cambia */
            if (stato === 'chiuso') {
                /* chiuso: spostando la fine si trascina anche l'inizio */
                var dur2 = Math.max(5, toMin(d.end) - toMin(d.start));
                var fine = Math.min(1439, toMin(v));
                var inizio = fine - dur2;
                if (inizio < 0) { inizio = 0; fine = Math.min(1439, dur2); }
                d.start = toHM(inizio);
                d.end = toHM(fine);
            } else {
                if (toMin(v) <= toMin(d.start)) v = toHM(toMin(d.start) + 5);
                d.end = v;
            }
            S.draft.dirty = true;
            refreshTimes('end');
        });
        /* Cambiare la durata a mano muove sempre la fine: è l'inizio il
           riferimento che l'utente ha già fissato. */
        function impostaDurata(mins) {
            if (!mins) return;
            d.end = toHM(Math.min(1439, toMin(d.start) + mins));
            S.draft.dirty = true;
            refreshTimes();
        }
        var dur = toMin(d.end) - toMin(d.start);
        var lock = el('button', 'pl-lock');
        lock.type = 'button';
        function drawLock() {
            lock.className = 'pl-lock pl-lock-' + stato;
            lock.title = stato === 'chiuso'
                ? T('planner.durata_bloccata_spostando_un_orario')
                : (stato === 'aperto'
                    ? T('planner.durata_libera_spostando_un_orario')
                    : T('planner.spostando_linizio_la_durata_resta'));
            lock.setAttribute('aria-label', lock.title);
            lock.setAttribute('aria-pressed', stato === 'chiuso' ? 'true' : 'false');
            /* Tre stati, tre disegni. Il corpo del lucchetto è sempre lo
               stesso: cambia l'archetto (chiuso o scostato) e, sul terzo
               stato, una riga che lo sbarra.
               La sbarra sta sullo stato leggerissimo perché è l'unico in cui
               la durata non è né sempre ferma né mai ferma: dipende da quale
               dei due orari si tocca. Un lucchetto e basta, per quanto
               pallido, sembrava una via di mezzo fra gli altri due; sbarrato
               si legge come «non deciso», che è quello che è. */
            var arco = stato === 'aperto'
                ? '<path d="M8.5 11V8a3.5 3.5 0 016.9-1.2"/>'
                : '<path d="M8.5 11V8a3.5 3.5 0 017 0v3"/>';
            var sbarra = stato === 'auto' ? '<path d="M4.6 19.4L19.4 4.6"/>' : '';
            lock.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" '
                + 'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'
                + '<rect x="5" y="11" width="14" height="9" rx="2.2"/>' + arco + sbarra + '</svg>';
        }
        drawLock();
        lock.addEventListener('click', function () {
            /* Il giro: leggerissimo → deciso → chiaro → leggerissimo. */
            stato = stato === 'auto' ? 'chiuso' : (stato === 'chiuso' ? 'aperto' : 'auto');
            d.duration_locked = (stato === 'chiuso');
            S.draft.dirty = true;
            drawLock();
            haptic(8);
        });

        /* la durata nella pillola: è un campo ORA (ore e minuti, 01:30), non un
           testo. Il campo vero è trasparente e copre tutta la zona dell'orologio:
           si tocca la durata e si apre direttamente il selettore dell'ora, senza
           pannelli di durate e senza che la pillola cresca. */
        var durBtn = el('div', 'pl-pill-dur');
        durBtn.title = T('planner.durata');
        durBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
        durTxt = el('b', null, durLabel(Math.min(1439, dur)));
        durBtn.appendChild(durTxt);
        durIn = el('input', 'pl-dur-time');
        durIn.type = 'time'; durIn.step = '300';
        durIn.value = toHM(Math.min(1439, dur));
        durIn.setAttribute('aria-label', T('planner.durata'));
        durIn.addEventListener('change', function () {
            var mins = toMin(durIn.value);
            /* 00:00 non è una durata: si rimette quella di prima */
            if (!mins) { durIn.value = toHM(Math.min(1439, toMin(d.end) - toMin(d.start))); return; }
            impostaDurata(mins);
        });
        /* da computer un clic sul campo trasparente metterebbe il cursore su
           un'ora senza aprire nulla: il selettore si chiama a mano */
        durBtn.addEventListener('click', function () { try { durIn.showPicker(); } catch (e) {} });
        durBtn.appendChild(durIn);
        pill.appendChild(durBtn);
        pill.appendChild(el('span', 'pl-pill-sep'));
        pill.appendChild(lock);
        pill.appendChild(el('span', 'pl-pill-sep'));
    }

    var allBtn = el('button', 'pl-pill-all' + (d.all_day ? ' pl-on' : ''));
    allBtn.type = 'button';
    allBtn.id = 'plAllDay';
    allBtn.setAttribute('aria-pressed', d.all_day ? 'true' : 'false');
    allBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/></svg>';
    allBtn.appendChild(el('span', null, T('planner.tutto_il_giorno')));
    allBtn.addEventListener('click', function () { impostaTuttoIlGiorno(!d.all_day); });
    pill.appendChild(allBtn);

    /* Tutto il giorno: l'orario non c'è, la data di fine sì — anzi, è proprio qui
       che serve di più, perché un evento di più giorni senza orari (una vacanza,
       un blocco di studio) è tutto-il-giorno per definizione. */
    if (sIn) sIn.lastChild.setAttribute('aria-label', T('planner.inizio_t'));
    if (eIn) eIn.lastChild.setAttribute('aria-label', T('planner.fine_t'));
    when.appendChild(colonnaOra(T('planner.inizio_t'), dataIn, d.all_day ? null : sIn));
    var freccia = el('span', 'pl-ev-freccia');
    freccia.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13"/><path d="M12.5 6l6 6-6 6"/></svg>';
    when.appendChild(freccia);
    when.appendChild(colonnaOra(T('planner.fine_t'), fineData, d.all_day ? null : eIn));
    fd.appendChild(when);
    fd.appendChild(pill);
    body.appendChild(fd);

    /* ripetizione e avviso: una riga sola con due scelte affiancate, senza
       titoli di sezione (si leggono dall'icona e dal valore). Solo quando
       servono, sotto la riga compaiono i dettagli: ogni quanto, fino a quando,
       i minuti dell'avviso. */
    var fr = el('div', 'pl-field');
    var repSel = select([
        ['none', T('planner.mai_t')], ['daily', T('planner.ogni_giorno')], ['weekly', T('planner.ogni_settimana')],
        ['monthly', T('planner.ogni_mese')], ['yearly', T('planner.ogni_anno')], ['custom', T('planner.personalizzato')]
    ], d.repeat, function (v) { d.repeat = v; S.draft.dirty = true; renderEventSheet(); });
    repSel.setAttribute('aria-label', T('planner.ripeti'));
    var notSel = select([
        ['none', T('planner.nessuna')], ['at_time', T('planner.nel_momento')], ['m30', T('planner.30_minuti_prima')],
        ['h1', T('planner.un_ora_prima')], ['d1', T('planner.un_giorno_prima')], ['custom', T('planner.personalizzata')]
    ], d.notify, function (v) {
        d.notify = v; S.draft.dirty = true;
        /* Scegliere un avviso è il momento buono per chiedere il permesso:
           qui la richiesta si spiega da sé, all'apertura della pagina no. */
        if (v !== 'none') PL_NOTIFY.chiediPermesso();
        renderEventSheet();
    });
    notSel.setAttribute('aria-label', T('planner.notifica'));
    function duoCella(icona, campo) {
        var c = el('div', 'pl-duo-c');
        c.innerHTML = icona;
        c.appendChild(campo);
        return c;
    }
    var duo = el('div', 'pl-duo');
    duo.appendChild(duoCella('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 013-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 01-3 3H3"/></svg>', repSel));
    duo.appendChild(duoCella('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0112 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 004 0"/></svg>', notSel));
    fr.appendChild(duo);
    if (d.repeat === 'custom') {
        var wrap = el('div', 'pl-row');
        var n = el('input', 'pl-pick');
        n.type = 'number'; n.min = '1'; n.max = '365'; n.value = d.repeat_interval || 1; n.style.width = '76px';
        n.addEventListener('change', function () { d.repeat_interval = Math.max(1, parseInt(n.value, 10) || 1); S.draft.dirty = true; });
        wrap.appendChild(el('span', 'pl-row-sub', T('planner.ogni')));
        wrap.appendChild(n);
        wrap.appendChild(select([['day', T('planner.u_giorni')], ['week', T('planner.u_settimane')], ['month', T('planner.u_mesi')], ['year', T('planner.u_anni')]], d.repeat_unit,
            function (v) { d.repeat_unit = v; S.draft.dirty = true; }));
        fr.appendChild(rowSB(T('planner.intervallo'), wrap));
    }
    if (d.repeat !== 'none') {
        var untilWrap = el('div');
        if (!d.repeat_until && !S.draft.editing_until) {
            var infBtn = el('button', 'pl-pick');
            infBtn.type = 'button';
            infBtn.textContent = T('planner.infinito');
            infBtn.addEventListener('click', function() {
                S.draft.editing_until = true;
                renderEventSheet();
            });
            untilWrap.appendChild(infBtn);
        } else {
            var dInp = el('input', 'pl-pick');
            dInp.type = 'date';
            dInp.value = d.repeat_until || '';
            dInp.addEventListener('change', function() {
                d.repeat_until = dInp.value;
                S.draft.dirty = true;
                S.draft.editing_until = false;
                renderEventSheet();
            });
            dInp.addEventListener('blur', function() {
                // Se l'utente clicca fuori e ha lasciato il campo vuoto, torna a infinito
                if (!dInp.value) {
                    S.draft.editing_until = false;
                    renderEventSheet();
                }
            });
            untilWrap.appendChild(dInp);

            // Auto-focus e apertura del calendario nativo se è stato appena cliccato
            if (S.draft.editing_until) {
                setTimeout(function() {
                    dInp.focus();
                    try { dInp.showPicker(); } catch(e) {}
                }, 50);
            }
        }
        fr.appendChild(rowSB(T('planner.fino_al'), untilWrap));
    }
    if (d.notify !== 'none' && 'Notification' in window && Notification.permission !== 'granted') {
        var avviso = el('div', 'pl-row-sub');
        avviso.style.margin = '4px 2px 0';
        avviso.textContent = Notification.permission === 'denied'
            ? T('planner.gli_avvisi_sono_bloccati_per')
            : T('planner.per_ricevere_gli_avvisi_serve');
        fr.appendChild(avviso);
    }
    if (d.notify === 'custom') {
        var nm = el('input', 'pl-pick');
        nm.type = 'number'; nm.min = '0'; nm.max = '40320'; nm.value = d.notify_min || 60; nm.style.width = '96px';
        nm.addEventListener('change', function () { d.notify_min = Math.max(0, parseInt(nm.value, 10) || 0); S.draft.dirty = true; });
        fr.appendChild(rowSB(T('planner.minuti_prima'), nm));
    }
    body.appendChild(fr);

    /* calendario */
    /* Il calendario dello studio non compare fra le scelte: là dentro ci
       finiscono i blocchi creati dalla pagina «da studiare», che hanno degli
       argomenti appesi e delle date che quella pagina tiene in ordine.
       Trascinandoci dentro un evento qualsiasi da qui si otterrebbe una riga
       che il to study mostra ma non sa gestire. Ci si sposta da lì, non da qui.
       Se l'evento che si sta modificando ci sta già dentro (lo si è aperto dal
       planner) la sua voce resta, o cambiando qualunque altro campo lo si
       sposterebbe via senza volerlo. */
    var calScegliibili = calendariVeri().filter(function (c) {
        return c.role !== 'study' || d.calendar_id === c.id;
    });
    var fcal = null;
    if (!nelPlanner && calScegliibili.length > 1) {
        fcal = el('div', 'pl-ev-meta');
        fcal.appendChild(el('label', 'pl-label', T('planner.calendario')));

        var calOptions = [];
        var activeCalStr = '';

        alpha(calScegliibili, 'name').forEach(function (c) {
            calOptions.push([String(c.id), c.name]);
            if (d.calendar_id ? d.calendar_id === c.id : c.is_default) {
                activeCalStr = String(c.id);
            }
        });

        var calSel = select(calOptions, activeCalStr, function (v) {
            d.calendar_id = parseInt(v, 10);
            S.draft.dirty = true;
            renderEventSheet();
        });
        calSel.setAttribute('aria-label', T('planner.calendario'));
        var riqCal = el('div', 'pl-ev-scelta');
        var pun = el('span', 'pl-dot');
        pun.style.background = (calById(parseInt(activeCalStr, 10)) || {}).color || 'var(--accent)';
        riqCal.appendChild(pun);
        riqCal.appendChild(calSel);
        fcal.appendChild(riqCal);
    }

    /* categoria: vedi sotto, dopo la notifica */

    /* categoria: un menu e, accanto, l'ultima usata (orologio) e fino a 3
       suggerite dal titolo (scintilla). Si impara dagli eventi già salvati
       (titolo → categoria): niente da impostare. */
    var fc = el('div', 'pl-field pl-ev-cat');
    var due = el('div', 'pl-ev-due');
    if (fcal) due.appendChild(fcal);
    var mcat = el('div', 'pl-ev-meta');
    mcat.appendChild(el('label', 'pl-label', T('planner.categoria')));
    var cselWrap = el('div', 'pl-ev-scelta');
    var catOpts = [['__none', T('planner.nessuna')]];
    if (d.project_id && d.project_name) catOpts.push(['__project', d.project_name]);
    alpha(S.categories, 'name').forEach(function (c) { catOpts.push([String(c.id), c.name]); });
    var catSel = select(catOpts, d.category_id ? String(d.category_id) : (d.project_id && d.project_name ? '__project' : '__none'), function (v) {
        d.category_id = (v === '__none' || v === '__project') ? null : parseInt(v, 10);
        d.color = null;
        S.draft.dirty = true;
        renderEventSheet();
    });
    /* Il colore sta sulla stessa riga della categoria: il cerchio (il colore di
       adesso), il menu della categoria e le proposte. Toccando il cerchio si apre
       un elenco di colori con il loro nome. Scegliere una categoria rimette il
       colore di quella categoria. */
    var colBase = d.category_id ? ((catById(d.category_id) || {}).color || NEUTRAL) : (d.project_color || NEUTRAL);
    var colBtn = el('button', 'pl-colbtn');
    colBtn.type = 'button';
    colBtn.setAttribute('aria-label', T('planner.colore'));
    colBtn.setAttribute('aria-haspopup', 'listbox');
    colBtn.style.setProperty('--ev', d.color || colBase);
    var colMenu = null;
    function chiudiMenuColori() {
        if (colMenu) { colMenu.remove(); colMenu = null; }
        document.removeEventListener('click', fuoriMenuColori, true);
    }
    function fuoriMenuColori(e) {
        if (colMenu && !colMenu.contains(e.target) && !colBtn.contains(e.target)) chiudiMenuColori();
    }
    colBtn.addEventListener('click', function () {
        if (colMenu) { chiudiMenuColori(); return; }
        colMenu = el('div', 'pl-colmenu');
        colMenu.setAttribute('role', 'listbox');
        var cc = d.category_id ? catById(d.category_id) : null;
        var voci = [[null, cc ? T('planner.col_categoria') + ' · ' + cc.name : T('planner.col_categoria'), colBase]];
        COLORI_EVENTO.forEach(function (c) { voci.push([c[1], T('planner.' + c[0]), c[1]]); });
        voci.forEach(function (v) {
            var on = v[0] === null ? !d.color : (d.color || '').toLowerCase() === v[0].toLowerCase();
            var it = el('button', 'pl-colmenu-it' + (on ? ' pl-on' : ''));
            it.type = 'button';
            it.setAttribute('role', 'option');
            it.setAttribute('aria-selected', on ? 'true' : 'false');
            var pt = el('span', 'pl-colmenu-dot');
            pt.style.setProperty('--ev', v[2]);
            it.appendChild(pt);
            it.appendChild(el('span', 'pl-colmenu-nm', v[1]));
            if (on) it.appendChild(el('span', 'pl-colmenu-ck', '✓'));
            it.addEventListener('click', function () {
                d.color = v[0];
                S.draft.dirty = true;
                chiudiMenuColori();
                renderEventSheet();
            });
            colMenu.appendChild(it);
        });
        fc.appendChild(colMenu);
        document.addEventListener('click', fuoriMenuColori, true);
    });
    cselWrap.appendChild(colBtn);
    cselWrap.appendChild(catSel);
    mcat.appendChild(cselWrap);
    due.appendChild(mcat);
    /* sotto, su una riga che scorre: l'ultima usata e quelle riconosciute dal titolo */
    var sugs = el('div', 'pl-sugs pl-ev-sugs');
    /* le proposte si ridisegnano a ogni lettera del titolo, senza ridisegnare il popup */
    function disegnaProposte() {
        sugs.innerHTML = '';
        var h = categoryHints(S.catHist || [], d.title, d.now || Date.now());
        var visti = {};
        var voci = [];
        if (h.last) voci.push([h.last, 'last']);
        h.suggested.forEach(function (id) { voci.push([id, 'title']); });
        voci.forEach(function (v) {
            var c = catById(v[0]);
            if (!c || visti[c.id]) return;
            visti[c.id] = true;
            var t = tag(c.name, c.color, d.category_id === c.id, function () {
                d.category_id = d.category_id === c.id ? null : c.id;
                d.color = null;
                S.draft.dirty = true;
                renderEventSheet();
            });
            var ico = el('span', 'pl-tag-ico');
            ico.innerHTML = v[1] === 'last'
                ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
                : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8z"/></svg>';
            t.appendChild(ico);
            sugs.appendChild(t);
        });
    }
    disegnaProposte();
    S.draft.ridisegnaProposte = disegnaProposte;
    if (!S.catHist) caricaStoricoCategorie().then(function () {
        if (S.draft && S.draft.ridisegnaProposte === disegnaProposte) disegnaProposte();
    });
    fc.appendChild(due);
    fc.appendChild(sugs);
    body.appendChild(fc);

    /* l'importanza e' ora sulla riga del tipo, in alto (vedi .pl-prio-seg) */

    /* luogo */
    var floc = el('div', 'pl-field');
    floc.appendChild(el('label', 'pl-label', T('planner.luogo')));
    var locRow = el('div', 'pl-title-row');
    var locIn = el('input', 'pl-in');
    locIn.type = 'text';
    locIn.placeholder = T('planner.cerca_un_indirizzo_o_un');
    locIn.maxLength = 255;
    locIn.autocomplete = 'off';
    locIn.value = d.location || '';
    locRow.appendChild(locIn);
    var locBtn = el('button', 'pl-icon-btn');
    locBtn.type = 'button';
    locBtn.setAttribute('aria-label', T('planner.apri_nella_mappa'));
    locBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6.5-5.6-6.5-10a6.5 6.5 0 1113 0c0 4.4-6.5 10-6.5 10z"/><circle cx="12" cy="11" r="2.2"/></svg>';
    locBtn.addEventListener('click', function () {
        /* con le coordinate si apre il punto esatto; senza, resta la ricerca
           per testo, che è quello che si poteva fare prima */
        var q = (d.place_lat !== null && d.place_lat !== undefined && d.place_lon !== null)
            ? (d.place_lat + ',' + d.place_lon)
            : ((locIn.value || '').trim() || T('planner.vicino_a_me'));
        window.open('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q),
                    '_blank', 'noopener');
    });
    locRow.appendChild(locBtn);

    /* Rubrica: i posti di tutti i giorni non si cercano ogni volta. Da qui si
       sceglie uno di quelli salvati e si salva quello agganciato adesso. */
    var rubBtn = el('button', 'pl-icon-btn');
    rubBtn.type = 'button';
    rubBtn.setAttribute('aria-label', T('planner.luoghi_salvati'));
    rubBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4h10a1 1 0 011 1v15l-6-3.5L6 20V5a1 1 0 011-1z"/></svg>';
    rubBtn.addEventListener('click', apriRubrica);
    locRow.appendChild(rubBtn);
    floc.appendChild(locRow);

    /* Riga sotto il campo: dice se il posto è agganciato a una posizione vera
       o è solo testo scritto a mano. Senza questa riga non si capisce se il
       pulsante della mappa aprirà il punto giusto. */
    var locStato = el('div', 'pl-row-sub pl-loc-stato');
    var locSugg = el('div', 'pl-sugg pl-hidden');
    var locMappa = el('div', 'pl-loc-mappa pl-hidden');
    var richiesta = 0;   // le risposte lente non devono coprire quelle nuove
    var timerLuogo = null;
    var inAttesa = false;   // coordinate del posto scelto: chiamata in corso

    /* La mappa vera del posto, quella che si vede sui siti dei ristoranti.
       È un riquadro di Google (servizio Embed): l'unico che può stare in
       pagina, perché la sua chiave è legata al dominio e non si paga. Se la
       chiave non c'è in config.php il riquadro non compare e basta.
       Attenzione: questo riquadro lo carica il browser, quindi qui Google
       vede chi sta guardando — la ricerca, invece, continua a passare dal
       server. Si mostra solo a posto agganciato, mai mentre si scrive. */
    function drawMappa() {
        var chiave = B.map_key || '';
        var ok = chiave && d.place_lat !== null && d.place_lat !== undefined && d.place_lon !== null;
        locMappa.classList.toggle('pl-hidden', !ok);
        if (!ok) { locMappa.innerHTML = ''; locMappa.dataset.src = ''; return; }
        /* con l'identificativo del posto si vede la scheda giusta (nome e
           recensioni); con le sole coordinate, il punto sulla mappa */
        var q = d.place_ref ? ('place_id:' + d.place_ref) : (d.place_lat + ',' + d.place_lon);
        var src = 'https://www.google.com/maps/embed/v1/place?key=' + encodeURIComponent(chiave)
                + '&q=' + encodeURIComponent(q) + '&language=it&zoom=16';
        if (locMappa.dataset.src === src) return;   // è già quella giusta: non ricaricarla
        locMappa.dataset.src = src;
        locMappa.innerHTML = '';
        var f = document.createElement('iframe');
        f.src = src;
        f.loading = 'lazy';
        f.title = T('planner.mappa_del_luogo');
        f.setAttribute('allowfullscreen', '');
        /* la chiave è ristretta al dominio: se il browser non lo dichiara,
           Google rifiuta il riquadro */
        f.referrerPolicy = 'no-referrer-when-downgrade';
        locMappa.appendChild(f);
    }

    function drawStato() {
        locStato.innerHTML = '';
        if (inAttesa) {
            locStato.textContent = T('planner.cerco_la_posizione');
            drawMappa();
            return;
        }
        if (d.place_lat === null || d.place_lat === undefined || d.place_lon === null) {
            locStato.textContent = locIn.value.trim() ? T('planner.posto_a_mano') : '';
            drawMappa();
            return;
        }
        var pin = el('span', null, '📍 ' + (d.place_name || T('planner.posizione_salvata')));
        var via = el('button', 'pl-linkish', T('planner.togli'));
        via.type = 'button';
        via.addEventListener('click', function () {
            /* il testo resta: si toglie solo l'aggancio alla mappa */
            d.place_lat = null; d.place_lon = null; d.place_ref = null; d.place_name = null;
            S.draft.dirty = true;
            drawStato();
        });
        locStato.appendChild(pin);
        locStato.appendChild(via);
        drawMappa();
    }

    function chiudiSugg() { locSugg.classList.add('pl-hidden'); locSugg.innerHTML = ''; }

    function cercaLuoghi(q) {
        var mia = ++richiesta;
        api('place_search', null, { q: q }).then(function (r) {
            if (mia !== richiesta || !S.draft) return;      // risposta sorpassata
            locSugg.innerHTML = '';
            if (!r.ok || !r.places || !r.places.length) {
                locSugg.appendChild(el('div', 'pl-sugg-vuoto', T('planner.nessun_posto_trovato')));
                locSugg.classList.remove('pl-hidden');
                return;
            }
            r.places.forEach(function (p) {
                var b = el('button', 'pl-sugg-row');
                b.type = 'button';
                b.appendChild(el('div', 'pl-row-lab', p.name));
                if (p.detail) b.appendChild(el('div', 'pl-row-sub', p.detail));
                /* pointerdown e non click: il campo perde il fuoco appena si
                   tocca, e con il click l'elenco sarebbe già sparito */
                b.addEventListener('pointerdown', function (e) {
                    e.preventDefault();
                    d.location = p.full || p.name;
                    d.place_name = p.name;
                    d.place_ref = p.ref || null;
                    locIn.value = d.location;
                    S.draft.dirty = true;
                    chiudiSugg();
                    haptic(8);

                    if (p.lat !== null && p.lat !== undefined) {
                        /* la scorta (OpenStreetMap) manda già le coordinate
                           insieme ai suggerimenti: niente seconda chiamata */
                        d.place_lat = p.lat;
                        d.place_lon = p.lon;
                        drawStato();
                        return;
                    }

                    /* Google le dà solo per il posto che si sceglie davvero:
                       è questa la chiamata che si paga (quando si pagherà), e
                       parte una volta sola, non per tutti i suggerimenti. */
                    d.place_lat = null; d.place_lon = null;
                    inAttesa = true;
                    drawStato();
                    var quale = d.place_ref;
                    api('place_details', null, { ref: quale }).then(function (r) {
                        inAttesa = false;
                        /* nel frattempo si può aver scelto un altro posto o
                           chiuso la scheda: la risposta vecchia non comanda */
                        if (!S.draft || d.place_ref !== quale) return;
                        if (r.ok && r.place) {
                            d.place_lat = r.place.lat;
                            d.place_lon = r.place.lon;
                            S.draft.dirty = true;
                        } else {
                            toast(T('planner.posizione_non_trovata_resta_il'));
                        }
                        drawStato();
                    });
                });
                locSugg.appendChild(b);
            });
            locSugg.classList.remove('pl-hidden');
        });
    }

    locIn.addEventListener('input', function () {
        d.location = locIn.value;
        /* Scrivendo a mano si perde l'aggancio: tenere le vecchie coordinate
           accanto a un indirizzo diverso sarebbe peggio che non averle. */
        if (d.place_lat !== null && d.place_lat !== undefined) {
            d.place_lat = null; d.place_lon = null; d.place_ref = null; d.place_name = null;
        }
        /* se una ricerca di coordinate era in volo, quando torna non troverà
           più il suo posto e si fermerà da sola: qui si toglie solo l'attesa */
        inAttesa = false;
        S.draft.dirty = true;
        drawStato();
        var q = locIn.value.trim();
        clearTimeout(timerLuogo);
        if (q.length < 3) { chiudiSugg(); return; }
        /* mezzo secondo di attesa: si cerca a frase finita, non a ogni lettera,
           per non tempestare il servizio delle mappe. Timer suo e non la coda
           dei salvataggi: alla chiusura della pagina una ricerca non ha senso
           che parta lo stesso. */
        timerLuogo = setTimeout(function () { cercaLuoghi(q); }, 500);
    });
    locIn.addEventListener('blur', function () { setTimeout(chiudiSugg, 150); });

    /* Mette nell'evento un posto della rubrica: testo, nome e coordinate in
       un colpo solo, come se lo avessi appena scelto dalla ricerca. */
    function applicaPosto(p) {
        d.location   = p.address || p.name || p.label;
        d.place_name = p.name || p.label;
        d.place_lat  = (p.lat === 0 || p.lat) ? p.lat : null;
        d.place_lon  = (p.lon === 0 || p.lon) ? p.lon : null;
        d.place_ref  = p.ref || null;
        locIn.value  = d.location;
        inAttesa = false;
        S.draft.dirty = true;
        chiudiSugg();
        drawStato();
    }

    /* Aggancio automatico dal titolo: "palestra alle 18" si porta dietro la
       palestra. Vale solo a campo del luogo ancora vuoto — correggere una
       scelta già fatta sarebbe peggio che non aiutare — e con parole di almeno
       tre lettere, perché "a" o "in" starebbero dentro qualunque titolo. */
    function agganciaLuogo() {
        if ((locIn.value || '').trim() !== '') return;
        var t = ' ' + (d.title || '').toLowerCase() + ' ';
        var trovato = null;
        (B.places || []).forEach(function (p) {
            (p.keywords || '').split(',').forEach(function (k) {
                k = k.trim().toLowerCase();
                if (!trovato && k.length >= 3 && t.indexOf(k) >= 0) trovato = p;
            });
        });
        if (trovato) applicaPosto(trovato);
    }

    function apriRubrica() {
        openSheet(T('planner.luoghi_salvati'), function (bd) {
            var lista = el('div', 'pl-places');

            function draw() {
                lista.innerHTML = '';
                var ps = B.places || [];
                if (!ps.length) {
                    lista.appendChild(el('div', 'pl-row-sub',
                        T('planner.ancora_nessun_posto_scegline_uno')));
                }
                ps.forEach(function (p) {
                    var r = el('div', 'pl-place-row');
                    var pick = el('button', 'pl-place-pick');
                    pick.type = 'button';
                    pick.appendChild(el('div', 'pl-row-lab', p.label));
                    var sotto = (p.address || p.name || '');
                    if (p.keywords) sotto += (sotto ? '  ·  ' : '') + p.keywords;
                    if (sotto) pick.appendChild(el('div', 'pl-row-sub', sotto));
                    pick.addEventListener('click', function () {
                        applicaPosto(p);
                        closeOv('plSheetOv');
                        haptic(8);
                    });
                    var x = el('button', 'pl-icon-btn');
                    x.type = 'button';
                    x.setAttribute('aria-label', T('planner.togli_dalla_rubrica'));
                    x.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
                    x.addEventListener('click', function () {
                        api('place_book_delete', { id: p.id }).then(function (rr) {
                            if (!rr.ok) return;
                            B.places = rr.places || [];
                            draw();
                        });
                    });
                    r.appendChild(pick); r.appendChild(x);
                    lista.appendChild(r);
                });
            }
            draw();
            bd.appendChild(lista);

            /* Si salva solo un posto agganciato a una posizione vera: senza
               coordinate la rubrica servirebbe a poco, e il pulsante della
               mappa tornerebbe a cercare per testo. */
            if (d.place_lat === null || d.place_lat === undefined) {
                bd.appendChild(el('div', 'pl-row-sub',
                    T('planner.per_salvarne_uno_nuovo_scegli')));
                return;
            }
            bd.appendChild(el('div', 'pl-label', T('planner.salva_questo_posto')));
            var nome = el('input', 'pl-in');
            nome.type = 'text'; nome.maxLength = 60;
            nome.placeholder = T('planner.come_lo_chiami_casa_lavoro');
            nome.value = d.place_name || '';
            var kw = el('input', 'pl-in');
            kw.type = 'text'; kw.maxLength = 255;
            kw.placeholder = T('planner.parole_che_lo_agganciano_separate');
            var salva = el('button', 'pl-btn pl-btn-primary', T('planner.salva_nella_rubrica'));
            salva.type = 'button';
            salva.addEventListener('click', function () {
                var lab = nome.value.trim();
                if (!lab) { nome.focus(); return; }
                salva.disabled = true;
                api('place_book_save', {
                    id: 0, label: lab, keywords: kw.value,
                    name: d.place_name || '', address: locIn.value || '',
                    lat: d.place_lat, lon: d.place_lon, ref: d.place_ref || ''
                }).then(function (rr) {
                    salva.disabled = false;
                    if (!rr.ok) { toast(T('planner.non_sono_riuscito_a_salvarlo')); return; }
                    B.places = rr.places || [];
                    kw.value = '';
                    draw();
                    haptic(10);
                });
            });
            bd.appendChild(nome);
            bd.appendChild(kw);
            bd.appendChild(salva);
        });
    }

    floc.appendChild(locSugg);
    floc.appendChild(locStato);
    floc.appendChild(locMappa);
    drawStato();
    body.appendChild(floc);

    /* invitati */
    var fg = el('div', 'pl-field');
    fg.appendChild(el('label', 'pl-label', T('planner.invitati')));
    var gTags = el('div', 'pl-tags');
    function drawGuests() {
        gTags.innerHTML = '';
        (d.guests || []).forEach(function (g) {
            var t = el('button', 'pl-tag pl-on');
            t.type = 'button';
            t.style.setProperty('--ev', '#CFDDEA');
            t.appendChild(el('span', null, g.name || g.email));
            var x = el('span', 'pl-chip-x');
            x.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
            t.appendChild(x);
            t.addEventListener('click', function () {
                d.guests = d.guests.filter(function (y) { return y.email !== g.email; });
                S.draft.dirty = true;
                drawGuests();
            });
            gTags.appendChild(t);
        });
    }
    drawGuests();
    fg.appendChild(gTags);

    var gRow = el('div', 'pl-row');
    gRow.style.marginTop = '8px';
    var gIn = el('input', 'pl-in');
    gIn.type = 'email';
    gIn.placeholder = T('planner.ph_email');
    gIn.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        addGuest(d, gIn.value, null, drawGuests);
        gIn.value = '';
    });
    var gBook = el('button', 'pl-icon-btn');
    gBook.type = 'button';
    gBook.setAttribute('aria-label', T('planner.apri_la_rubrica'));
    gBook.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4h11a1 1 0 011 1v14a1 1 0 01-1 1H7z"/><path d="M4 8h3M4 12h3M4 16h3"/><circle cx="12.5" cy="10" r="2"/><path d="M9.5 16c.4-1.6 1.6-2.5 3-2.5s2.6.9 3 2.5"/></svg>';
    gBook.addEventListener('click', function () { openRubrica(d, drawGuests); });
    gRow.appendChild(gIn); gRow.appendChild(gBook);
    fg.appendChild(gRow);

    /* Code degli indirizzi più comuni: compaiono solo mentre si scrive nel
       campo, e toccandone una completa l'indirizzo. Spariscono appena si
       esce, per non tenere occupata la schermata. */
    var domini = el('div', 'pl-tags pl-hidden');
    domini.style.marginTop = '7px';
    ['@gmail.com', '@icloud.com', '@outlook.it', '@libero.it', '@hotmail.it', '@yahoo.it', '@virgilio.it']
        .forEach(function (dom) {
            var t = el('button', 'pl-tag');
            t.type = 'button';
            t.appendChild(el('span', null, dom));
            t.addEventListener('pointerdown', function (e) {
                /* pointerdown e non click: altrimenti il campo perde il fuoco
                   e le code spariscono prima che il tocco arrivi */
                e.preventDefault();
                var v = (gIn.value || '').split('@')[0];
                gIn.value = v + dom;
                gIn.focus();
            });
            domini.appendChild(t);
        });
    fg.appendChild(domini);
    gIn.addEventListener('focus', function () { domini.classList.remove('pl-hidden'); });
    gIn.addEventListener('blur', function () {
        setTimeout(function () { domini.classList.add('pl-hidden'); }, 120);
    });

    body.appendChild(fg);

    /* note */
    var fnote = el('div', 'pl-field');
    fnote.appendChild(el('label', 'pl-label', T('planner.note')));
    var ta = el('textarea', 'pl-in pl-note');
    ta.placeholder = T('planner.qualcosa_da_ricordare');
    ta.value = d.notes || '';
    ta.maxLength = 4000;
    /* Il campo si allarga con quello che ci si scrive, fino al tetto messo dal
       CSS: da lì in poi scorre. Così una nota lunga non si legge più da una
       fessura di tre righe. */
    function growNote() {
        ta.style.height = 'auto';
        ta.style.height = Math.min(ta.scrollHeight + 2, Math.round(window.innerHeight * 0.52)) + 'px';
    }
    ta.addEventListener('input', function () {
        d.notes = ta.value; S.draft.dirty = true; growNote();
    });
    fnote.appendChild(ta);
    body.appendChild(fnote);
    requestAnimationFrame(growNote);

    if (d.id) {
        var del = el('button', 'pl-btn pl-btn-danger', T('planner.elimina_evento'));
        del.type = 'button';
        del.style.marginTop = '4px';
        del.addEventListener('click', function () { confirmDeleteEvent(d); });
        body.appendChild(del);
    }
}

/* Aggiunge un invitato alla bozza, evitando i doppioni. */
function addGuest(d, email, name, redraw) {
    var mail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { toast(T('planner.indirizzo_non_valido')); return; }
    d.guests = d.guests || [];
    if (d.guests.some(function (g) { return g.email === mail; })) return;
    d.guests.push({ email: mail, name: name || null });
    S.draft.dirty = true;
    if (redraw) redraw();
}

/* La rubrica: in ordine alfabetico, con la ricerca che guarda sia il nome
   sia l'indirizzo. Da qui si invita, si aggiunge e si cancella. */
function openRubrica(draft, redraw) {
    openSheet(T('planner.rubrica'), function (body) {
        var cerca = el('input', 'pl-in');
        cerca.type = 'search';
        cerca.placeholder = T('planner.cerca_per_nome_o_indirizzo');
        body.appendChild(cerca);

        var rows = el('div', 'pl-rows');
        rows.style.marginTop = '12px';
        body.appendChild(rows);

        function carica(q) {
            api('contacts', null, q ? { q: q } : null).then(function (r) {
                rows.innerHTML = '';
                if (!r.ok || !r.contacts.length) {
                    rows.appendChild(el('div', 'pl-quote pl-serif',
                        q ? T('planner.nessun_contatto') : T('planner.la_rubrica_e_ancora_vuota')));
                    return;
                }
                r.contacts.forEach(function (c) {
                    var row = el('div', 'pl-srow');
                    var inner = el('div', 'pl-srow-in');
                    var txt = el('div');
                    txt.style.flex = '1';
                    txt.appendChild(el('div', 'pl-row-lab', c.name));
                    txt.appendChild(el('div', 'pl-row-sub', c.email));
                    inner.appendChild(txt);
                    inner.addEventListener('click', function () {
                        if (row.classList.contains('pl-swiped')) return;
                        if (draft) { addGuest(draft, c.email, c.name, redraw); closeOv('plSheetOv'); }
                    });
                    var acts = el('div', 'pl-srow-acts');
                    var edit = el('button', 'pl-srow-act');
                    edit.type = 'button';
                    edit.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 19h3l9.5-9.5-3-3L5 16z"/></svg>';
                    edit.addEventListener('click', function () { editContact(c, function () { carica(cerca.value.trim()); }); });
                    var del = el('button', 'pl-srow-act pl-del');
                    del.type = 'button';
                    del.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 7h14M9 7V5h6v2M7 7l1 13h8l1-13"/></svg>';
                    del.addEventListener('click', function () {
                        api('contact_delete', { id: c.id }).then(function () { carica(cerca.value.trim()); });
                    });
                    acts.appendChild(edit); acts.appendChild(del);
                    row.appendChild(inner); row.appendChild(acts);
                    enableSwipe(row, inner);
                    rows.appendChild(row);
                });
            });
        }
        carica('');
        cerca.addEventListener('input', function () {
            debounceSave('rubrica', 250, function () { carica(cerca.value.trim()); });
        });

        /* aggiungere un contatto nuovo */
        var f = el('div', 'pl-field');
        f.style.marginTop = '18px';
        f.appendChild(el('label', 'pl-label', T('planner.nuovo_contatto')));
        var nome = el('input', 'pl-in');
        nome.type = 'text'; nome.placeholder = T('planner.come_lo_chiami_luchino'); nome.maxLength = 80;
        var mail = el('input', 'pl-in');
        mail.type = 'email'; mail.placeholder = T('planner.ph_email_contatto');
        mail.style.marginTop = '8px';
        f.appendChild(nome); f.appendChild(mail);
        var add = el('button', 'pl-btn pl-btn-primary', T('planner.salva_in_rubrica'));
        add.type = 'button';
        add.style.marginTop = '10px';
        add.addEventListener('click', function () {
            api('contact_save', { name: nome.value, email: mail.value }).then(function (r) {
                if (!r.ok) { toast(r.message || T('planner.non_salvato')); return; }
                nome.value = ''; mail.value = '';
                carica(cerca.value.trim());
                loadRubrica();   // così la barra intelligente lo riconosce subito
                toast(T('planner.contatto_salvato'));
            });
        });
        f.appendChild(add);
        body.appendChild(f);
    });
}

/* Modifica di un contatto: nome e indirizzo, in un avviso semplice. */
function editContact(c, done) {
    var ov = $('plAlertOv');
    $('plAlertTitle').textContent = T('planner.modifica_contatto');
    $('plAlertMsg').innerHTML = '';
    var wrap = el('div');
    var nome = el('input', 'pl-in');
    nome.type = 'text'; nome.value = c.name; nome.maxLength = 80;
    nome.placeholder = T('planner.nome');
    var mail = el('input', 'pl-in');
    mail.type = 'email'; mail.value = c.email; mail.style.marginTop = '8px';
    wrap.appendChild(nome); wrap.appendChild(mail);
    $('plAlertMsg').appendChild(wrap);

    var acts = $('plAlertActs');
    acts.innerHTML = '';
    var no = el('button', 'pl-btn', T('planner.annulla')); no.type = 'button';
    no.addEventListener('click', function () { ov.classList.remove('pl-open'); });
    var si = el('button', 'pl-btn pl-btn-primary', T('planner.salva')); si.type = 'button';
    si.addEventListener('click', function () {
        api('contact_save', { id: c.id, name: nome.value, email: mail.value }).then(function (r) {
            ov.classList.remove('pl-open');
            if (!r.ok) { toast(r.message || T('planner.non_salvato')); return; }
            loadRubrica();
            if (done) done();
        });
    });
    acts.appendChild(no); acts.appendChild(si);
    ov.classList.add('pl-open');
}

/* ---------- le categorie suggerite dal titolo ----------
   Stesso conto dell'app (src/features/planner/categoryHints.ts): ogni parola del
   titolo (almeno 3 lettere, senza le parole vuote) pesa quanto è «pura», cioè
   quanto punta a una sola categoria; il titolo identico a uno già visto dà un
   bonus; le categorie usate negli ultimi 7 giorni un piccolo bonus, ma solo se
   il titolo dà già un indizio. Al massimo 3, e solo se il punteggio è chiaro. */
var CAT_STOP = {};
('the and for with from into about this that del della dei degli delle con per una uno gli che nel nella alla allo agli alle dal dalla sul sulla').split(' ').forEach(function (w) { CAT_STOP[w] = 1; });
function catFold(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
function catWords(title) {
    var out = [];
    catFold(title).split(/[^a-z0-9]+/).forEach(function (w) {
        if (w.length >= 3 && !CAT_STOP[w] && out.indexOf(w) < 0) out.push(w);
    });
    return out;
}
/* righe: [{t: titolo, c: id categoria, at: millisecondi}] */
function categoryHints(righe, title, now) {
    var valide = {};
    S.categories.forEach(function (c) { valide[c.id] = 1; });
    var usate = righe.filter(function (r) { return r.c && valide[r.c]; });
    var last = null, lastAt = -1;
    usate.forEach(function (r) { if (r.at >= lastAt) { lastAt = r.at; last = r.c; } });
    var words = catWords(title), whole = catFold(title).trim();
    if (!words.length && !whole) return { last: last, suggested: [] };
    var want = {}; words.forEach(function (w) { want[w] = 1; });
    var per = {}, total = {}, exact = {}, recent = {};
    usate.forEach(function (r) {
        if (whole && catFold(r.t).trim() === whole) exact[r.c] = (exact[r.c] || 0) + 1;
        if (now - r.at < 7 * 864e5) recent[r.c] = 1;
        catWords(r.t).forEach(function (w) {
            if (!want[w]) return;
            per[w] = per[w] || {};
            per[w][r.c] = (per[w][r.c] || 0) + 1;
            total[w] = (total[w] || 0) + 1;
        });
    });
    var score = {};
    Object.keys(per).forEach(function (w) {
        Object.keys(per[w]).forEach(function (c) {
            var n = per[w][c];
            score[c] = (score[c] || 0) + n * (n / total[w]);
        });
    });
    Object.keys(exact).forEach(function (c) { score[c] = (score[c] || 0) + 3 * Math.min(exact[c], 3) / 3; });
    Object.keys(recent).forEach(function (c) { if (score[c] !== undefined) score[c] += 0.5; });
    var suggested = Object.keys(score).filter(function (c) { return score[c] >= 1.5; })
        .sort(function (a, b) { return score[b] - score[a] || (a < b ? -1 : 1); })
        .slice(0, 3).map(Number);
    return { last: last, suggested: suggested };
}
/* lo storico si legge una volta sola (dal server) e poi cresce con gli eventi che si salvano */
function caricaStoricoCategorie() {
    if (S.catHistP) return S.catHistP;
    S.catHistP = api('category_history').then(function (r) {
        S.catHist = (r && r.ok && r.rows ? r.rows : []).map(function (x) { return { t: x[0], c: x[1], at: x[2] * 1000 }; });
        return S.catHist;
    }, function () { S.catHistP = null; S.catHist = []; return S.catHist; });
    return S.catHistP;
}
function ricordaCategoria(titolo, categoriaId) {
    if (!S.catHist || !categoriaId || !String(titolo || '').trim()) return;
    S.catHist.push({ t: titolo, c: categoriaId, at: Date.now() });
}

/* pezzi riusabili del popup */
function rowSB(label, control) {
    var r = el('div', 'pl-row-sb');
    r.appendChild(el('span', 'pl-row-lab', label));
    r.appendChild(control);
    return r;
}
function toggle(on, onChange) {
    var t = el('span', 'pl-toggle' + (on ? ' pl-on' : ''));
    t.addEventListener('click', function () {
        var next = !t.classList.contains('pl-on');
        t.classList.toggle('pl-on', next);
        onChange(next);
    });
    return t;
}
/* La data si legge «Ven, 20 Nov 26»: l'anno a due cifre, perché quello a quattro
   rubava spazio alla data di fine e agli orari. Il campo nativo resta (è lui
   che apre il calendario di sistema, anche sul telefono) ma è trasparente e
   sta sopra al testo: si tocca il testo, si apre il suo selettore. */
function dataBreve(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return '';
    /* il giorno della settimana in tre lettere («Ven, 20 Nov 26»): si capisce
       a colpo d'occhio se e' un sabato, senza aprire il calendario */
    var dow = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
    var gg = T('planner.gg_' + (((dow + 6) % 7) + 1)).slice(0, 3);
    return gg + ', ' + parseInt(m[3], 10) + ' ' + T('planner.mese_' + parseInt(m[2], 10)).slice(0, 3) + ' ' + m[1].slice(2);
}
function dateInput(value, onChange) {
    var box = el('span', 'pl-pick pl-datepick');
    var txt = el('span', 'pl-datepick-t', dataBreve(value));
    var i = el('input');
    i.type = 'date'; i.value = value || '';
    i.setAttribute('aria-label', T('planner.quando'));
    i.addEventListener('change', function () { txt.textContent = dataBreve(i.value); onChange(i.value); });
    /* da computer un clic sul campo trasparente metterebbe il cursore su un
       giorno o un mese senza aprire nulla: il calendario si chiama a mano */
    box.addEventListener('click', function () { try { i.showPicker(); } catch (e) {} });
    /* chi legge e scrive `.value` (la fine che segue l'inizio) non deve sapere
       che il campo vero sta dentro */
    Object.defineProperty(box, 'value', {
        get: function () { return i.value; },
        set: function (v) { i.value = v || ''; txt.textContent = dataBreve(v); }
    });
    box.appendChild(txt);
    box.appendChild(i);
    return box;
}

/* Quanti giorni copre un evento, estremi compresi: dal 10 al 12 sono tre.
   Si lavora sulle stringhe "AAAA-MM-GG" passando da Date solo per il conto,
   e a mezzogiorno UTC: a mezzanotte, l'ora legale fa sballare la differenza di
   un giorno due volte l'anno. */
function giorniFra(inizio, fine) {
    if (!inizio || !fine) return 1;
    var a = Date.parse(inizio + 'T12:00:00Z'), b = Date.parse(fine + 'T12:00:00Z');
    if (isNaN(a) || isNaN(b) || b < a) return 1;
    return Math.round((b - a) / 86400000) + 1;
}
function piuGiorni(data, n) {
    var t = Date.parse(data + 'T12:00:00Z');
    if (isNaN(t)) return data;
    return new Date(t + n * 86400000).toISOString().slice(0, 10);
}
/* L'ora scritta in grande nel popup. Come per la data il campo vero e' trasparente
   e sta sopra: apre il selettore di sistema, ma quello che si legge e' sempre
   «20:30», anche dove il telefono scriverebbe «8:30 PM» e non ci starebbe. */
function oraInput(value, onChange) {
    var box = el('span', 'pl-pick pl-datepick pl-orapick');
    var txt = el('span', 'pl-datepick-t', value || '');
    var i = el('input');
    i.type = 'time'; i.step = '300'; i.value = value || '';
    i.addEventListener('change', function () { if (!i.value) { i.value = txt.textContent; return; } txt.textContent = i.value; onChange(i.value); });
    box.addEventListener('click', function () { try { i.showPicker(); } catch (e) {} });
    Object.defineProperty(box, 'value', {
        get: function () { return i.value; },
        set: function (v) { i.value = v || ''; txt.textContent = v || ''; }
    });
    box.appendChild(txt);
    box.appendChild(i);
    return box;
}
function timeInput(value, onChange) {
    var i = el('input', 'pl-pick');
    i.type = 'time'; i.step = '300'; i.value = value || '';
    i.addEventListener('change', function () { onChange(i.value); });
    return i;
}
function select(options, value, onChange) {
    var s = el('select', 'pl-pick');
    options.forEach(function (o) {
        var op = el('option', null, o[1]);
        op.value = o[0];
        if (o[0] === value) op.selected = true;
        s.appendChild(op);
    });
    s.addEventListener('change', function () { onChange(s.value); });
    return s;
}
function seg(options, value, onChange) {
    var box = el('div', 'pl-seg');
    options.forEach(function (o) {
        var b = el('button', o[0] === value ? 'pl-on' : '', o[1]);
        b.type = 'button';
        b.addEventListener('click', function () { onChange(o[0]); });
        box.appendChild(b);
    });
    return box;
}
/* cursore a scatti: mostra il valore e lo cambia trascinando */
function slider(min, max, value, onChange) {
    var wrap = el('div', 'pl-row');
    var input = el('input');
    input.type = 'range';
    input.min = String(min); input.max = String(max); input.step = '1';
    input.value = String(value);
    input.style.width = '120px';
    input.style.accentColor = 'var(--accent)';
    var out = el('span', 'pl-row-sub', String(value));
    out.style.minWidth = '14px';
    input.addEventListener('input', function () {
        var v = parseInt(input.value, 10);
        out.textContent = String(v);
        onChange(v);
    });
    wrap.appendChild(input);
    wrap.appendChild(out);
    return wrap;
}

/* quanto marcati sono linee e testi: 1 tenue, 5 deciso */
function applyContrast() {
    var k = Math.max(1, Math.min(5, S.settings.contrast_level || 3));
    document.documentElement.style.setProperty('--k', k);
}

/* quanti giorni affiancati sugli schermi larghi */
function applyDaysVisible() {
    applicaGiorni();
    buildTrack();
    syncScrollerTop();
}

function tag(label, color, on, onClick) {
    var t = el('button', 'pl-tag' + (on ? ' pl-on' : ''));
    t.type = 'button';
    t.style.setProperty('--ev', color);
    t.appendChild(el('span', 'pl-dot'));
    t.appendChild(el('span', null, label));
    t.addEventListener('click', onClick);
    return t;
}
function durLabel(min) {
    if (min < 60) return T('planner.n_min', {n: min});
    var h = Math.floor(min / 60), m = min % 60;
    return h + 'h' + (m ? ' ' + pad(m) : '');
}

/* L'avviso con cui parte un evento nuovo: quello scelto nelle impostazioni
   (prima era sempre «un'ora prima»). */
var NOTIFICA_MIN = { none: 0, at_time: 0, m30: 30, h1: 60, d1: 1440 };
function notificaPredefinita() {
    var v = (S.settings && S.settings.default_notify) || 'h1';
    if (!(v in NOTIFICA_MIN)) v = 'h1';
    return { notify: v, notify_min: NOTIFICA_MIN[v] };
}
function parseDur(raw) {
    var s = String(raw).toLowerCase().replace(',', '.').trim();
    var m = s.match(/^(\d+)\s*h(?:\s*(\d+))?/);
    if (m) return (+m[1]) * 60 + (+(m[2] || 0));
    var n = parseInt(s, 10);
    return isNaN(n) ? 0 : Math.max(5, Math.min(1439, n));
}

/* progetto scelto dal selettore condiviso */
document.addEventListener('projectselected', function (e) {
    if (!S.draft || !e.detail || e.detail.uid !== 'plev') return;
    var d = S.draft.data;
    d.project_id = e.detail.id > 0 ? e.detail.id : null;
    d.project_name = e.detail.id > 0 ? e.detail.name : null;
    d.project_color = e.detail.color || null;
    if (d.project_id && !d.title.trim()) d.title = e.detail.name;
    S.draft.dirty = true;
    renderEventSheet();
});

/* salvataggio, annullamento, chiusura toccando fuori */
function saveEvent() {
    var d = S.draft.data;
    var payload = {
        id: d.id, title: d.title, notes: d.notes, date: d.date, end_date: d.end_date || d.date,
        start: d.start, end: d.end,
        all_day: d.all_day, category_id: d.category_id || 0, project_id: d.project_id || 0,
        habit_id: d.habit_id || 0, importance: d.importance, color: d.color || '',
        type: d.type, notify: d.notify, notify_min: d.notify_min,
        repeat: d.repeat, repeat_interval: d.repeat_interval, repeat_unit: d.repeat_unit,
        repeat_until: d.repeat_until || '',
        location: d.location || '', guests: d.guests || [],
        place_name: d.place_name || '',
        place_lat: (d.place_lat === 0 || d.place_lat) ? d.place_lat : '',
        place_lon: (d.place_lon === 0 || d.place_lon) ? d.place_lon : '',
        place_ref: d.place_ref || '',
        duration_locked: d.duration_locked ? 1 : 0,
        calendar_id: d.calendar_id || 0
    };

    // Controlliamo se la frequenza è stata alterata
    var repeatChanged = false;
    if (S.draft.origRepeat) {
        if (d.repeat !== S.draft.origRepeat.repeat ||
            d.repeat_interval !== S.draft.origRepeat.repeat_interval ||
            d.repeat_unit !== S.draft.origRepeat.repeat_unit ||
            d.repeat_until !== S.draft.origRepeat.repeat_until) {
            repeatChanged = true;
        }
    }

    /* Il salvataggio passa dalla coda: l'evento cambia SUBITO sullo
       schermo, sbiadito finché il server non conferma. */
    function eseguiSalvataggio(dati) {
        var oldDate = S.draft.origDate;
        ricordaCategoria(dati.title, dati.category_id);
        closeOv('plEventOv');
        S.draft = null;

        var vecchio = dati.id ? trovaEvento(dati.id, oldDate) : null;
        var ripetuto = (dati.repeat && dati.repeat !== 'none') || !!dati.edit_mode
                       || !!(vecchio && vecchio.is_occurrence);
        haptic(10);

        if (!dati.id) {
            creaSubito(dati, function (r) {
                if (ripetuto) { S.weekCache = {}; loadWeek(monday(S.focusDate), true); }
                if (r.event && r.event.type === 'task' && S.todos) loadWeekTodos(S.todoTab, true);
            });
            return;
        }

        var chiave = dati.id;
        if (ripetuto && vecchio) {
            /* Una ripetizione: tutte le occorrenze hanno lo stesso id, quindi
               si cambia solo quella toccata e la si segna con la sua chiave.
               Il resto della serie lo ridisegna la rilettura dopo la conferma. */
            chiave = vecchio.uid || dati.id;
            Object.assign(vecchio, { title: dati.title, start: dati.start, end: dati.end,
                                     all_day: !!dati.all_day, importance: dati.importance });
        } else {
            mostraLocale(dati.id, eventoLocale(dati, vecchio, dati.id));
        }
        renderDays();
        ridisegnaVistaAperta();
        accoda('event_save', dati, {
            ev: [chiave],
            ok: function (r) {
                if (r.event) { togliDaGiorni(r.event.id); indexEvents([r.event]); }
                if (ripetuto) { S.weekCache = {}; loadWeek(monday(S.focusDate), true); }
                if (r.event && r.event.type === 'task' && S.todos) loadWeekTodos(S.todoTab, true);
            }
        });
    }

    if (d.id > 0 && d.repeat && d.repeat !== 'none') {
        if (repeatChanged) {
            // Se ha toccato le regole di frequenza, è ovvio che voglia modificare l'intera serie
            payload.edit_mode = 'all';
            eseguiSalvataggio(payload);
            return;
        }
        alertBox(T('planner.modifica_evento_ripetuto'), T('planner.vuoi_modificare_solo_questa_data'), [
            { label: T('planner.annulla') },
            { label: T('planner.tutta_la_serie'), onClick: function() {
                payload.edit_mode = 'all';
                eseguiSalvataggio(payload);
            }},
            { label: T('planner.solo_questo'), kind: 'primary', onClick: function() {
                payload.edit_mode = 'one';
                payload.original_date = d.date;
                eseguiSalvataggio(payload);
            }}
        ]);
        return;
    }

    eseguiSalvataggio(payload);
}
/* chiede conferma prima di eliminare: un tocco sbagliato sul cestino non
   deve far sparire un evento senza appello */
function confirmDeleteEvent(d) {
    if (d.repeat && d.repeat !== 'none') {
        alertBox(T('planner.elimina_evento'), T('planner.vuoi_eliminare_solo_questa_data'), [
            { label: T('planner.annulla') },
            { label: T('planner.tutta_la_serie'), kind: 'danger', onClick: function() { deleteEvent(d, 'series'); } },
            { label: T('planner.solo_questo'), kind: 'danger', onClick: function() { deleteEvent(d, 'one'); } }
        ]);
        return;
    }
    alertBox(T('planner.elimino_questo_evento'), d.title ? T('planner.titolo_rimosso', {titolo: d.title}) : T('planner.sara_rimosso'), [
        { label: T('planner.annulla') },
        { label: T('planner.elimina'), kind: 'danger', onClick: function () { deleteEvent(d, 'one'); } }
    ]);
}

function deleteEvent(d, scopeParam) {
    closeOv('plEventOv');
    S.draft = null;
    var scope = scopeParam || 'one';
    var serie = scope === 'series' || (d.repeat && d.repeat !== 'none');
    /* sparisce subito; se il server dice di no, la rilettura lo rimette */
    if (serie) {
        var chiave = scope === 'series' ? d.id : (d.uid || d.id);
        for (var g in S.events) if (S.events.hasOwnProperty(g)) {
            S.events[g] = (S.events[g] || []).filter(function (x) {
                return scope === 'series' ? (x.id !== d.id && x.master_id !== d.id) : !(x.id === d.id && (x.occ_date || x.date) === d.date);
            });
        }
        renderDays();
        ridisegnaVistaAperta();
        accoda('event_delete', { id: d.id, scope: scope, original_date: d.date }, {
            ev: [chiave],
            ok: function () { S.weekCache = {}; loadWeek(monday(S.focusDate), true); }
        });
        return;
    }
    mostraLocale(d.id, null);
    renderDays();
    ridisegnaVistaAperta();
    haptic(10);
    accoda('event_delete', { id: d.id, scope: scope, original_date: d.date }, {
        ev: [d.id],
        ok: function () { if (d.type === 'task' && S.todos) loadWeekTodos(S.todoTab, true); }
    });
}
$('plEvSave').addEventListener('click', function () { if (S.draft) saveEvent(); });
$('plEvTrash').addEventListener('click', function () {
    if (!S.draft || !S.draft.data.id) return;
    confirmDeleteEvent(S.draft.data);
});
$('plEvCancel').addEventListener('click', function () { S.draft = null; closeOv('plEventOv'); });
$('plEventOv').addEventListener('click', function (e) {
    if (e.target !== this || !S.draft) return;
    // toccando fuori: se l'utente ha scritto qualcosa vale come "salva", altrimenti come "cancella"
    if (S.draft.dirty && (S.draft.data.title.trim() || S.draft.data.category_id || S.draft.data.project_id || S.draft.data.notes)) saveEvent();
    else { S.draft = null; closeOv('plEventOv'); }
});

/* il + in basso a destra */
$('plPlus').addEventListener('click', function () {
    var slot = zoomCfg(S.zoom).slot || 30;
    var start = firstFreeMinute(slot);   // il primo buco libero, non il primo orario a schermo
    openEventSheet(null, { date: S.focusDate, start: toHM(start), end: toHM(Math.min(1439, start + slot)) });
});
