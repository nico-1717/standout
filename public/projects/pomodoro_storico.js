/* pomodoro_storico.js — lo storico dei pomodori (rifatto il 27/12/2026).
 *
 *   window.openPomodoroStorico({ scope: 'all' })
 *   window.openPomodoroStorico({ scope: 'project', projectId: 5, projectName: 'Tesi' })
 *   window.openPomodoroStorico({ scope: 'all', editSessionId: 12 })
 *
 * Aprendolo si prende tutto lo storico (ph_ajax=tutto) e da li' in poi viste,
 * filtri e ricerca sono conti fatti qui (pomodoro_storico_logica.js). Ogni
 * scrittura torna con le righe come sono adesso nel database, e si ridisegna.
 */
(function () {
    'use strict';
    var L = window.PhLogica, URL_API = 'pomodoro_storico.php?ph_ajax=';
    var $ = function (id) { return document.getElementById(id); };

    var S = [], P = {}, oggi = '';                          // sessioni, progetti, giorno di oggi (del server)
    var ctx = {};                                           // come e' stato aperto
    var F = L.vuoto(), testo = '', C = null, vista = 'list';
    var aperte = {}, quanteSett = 12, controllaAperto = false, giornoVisto = '', settVista = '', meseVisto = '', progPeriodo = 'week', progAperti = {}, quantiGiorni = 60;
    var stripDa = '', stripX = null, entra = 0;             // la striscia dei giorni: da quando, dove e' scorsa; da che parte entra il giorno
    var scelta = null;                                      // selezione multipla: { id: true } o null

    /* ---------------- piccoli attrezzi ---------------- */
    function leggi(k, base) { try { var v = JSON.parse(localStorage.getItem(k)); return v === null ? base : v; } catch (e) { return base; } }
    function scrivi(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* navigazione privata */ } }
    function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* niente */ } }
    function toast(msg) { var t = $('phToast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._t); t._t = setTimeout(function () { t.classList.remove('show'); }, 2400); }
    /* h('div', 'classe', figli...) — i figli sono nodi o testi, i null si saltano */
    function h(tag, classe) {
        var e = document.createElement(tag);
        if (classe) e.className = classe;
        for (var i = 2; i < arguments.length; i++) if (arguments[i] !== null && arguments[i] !== undefined && arguments[i] !== false) e.append(arguments[i]);
        return e;
    }
    function tasto(classe, fa) {
        var b = h.apply(null, ['button', classe].concat([].slice.call(arguments, 2)));
        b.type = 'button';
        if (fa) b.addEventListener('click', fa);
        return b;
    }
    var VIE = { piu: 'M12 5v14M5 12h14', x: 'M18 6 6 18M6 6l12 12', punti: 'M5 12h.01M12 12h.01M19 12h.01', sx: 'm15 18-6-6 6-6', dx: 'm9 18 6-6-6-6', giu: 'm6 9 6 6 6-6', cerca: 'm21 21-4.3-4.3M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z',
        filtro: 'M4 6h16M7 12h10M10 18h4', si: 'm5 12 5 5 9-10', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', freccia: 'M5 12h14M13 6l6 6-6 6', via: 'M8 5.5v13l10.5-6.5z' };
    function ic(n, classe) {
        var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ph-ic' + (n === 'punti' ? ' spesso' : '') + (classe ? ' ' + classe : '')); s.setAttribute('aria-hidden', 'true');
        p.setAttribute('d', VIE[n]); s.append(p);
        return s;
    }
    function icona(n, nome, fa, classe) { var b = tasto(classe || 'ph-tondo', fa, ic(n)); b.setAttribute('aria-label', nome); return b; }
    function punto(c) { var p = h('i', 'ph-punto'); p.style.background = c; return p; }

    var LANG = document.documentElement.lang === 'it' ? 'it-IT' : 'en-GB';
    function data(g, opz) { return new Date(g + 'T12:00:00').toLocaleDateString(LANG, opz); }
    function maiuscola(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
    function altroAnno(g) { return g.slice(0, 4) !== oggi.slice(0, 4); }
    function giornoBreve(g) { return maiuscola(data(g, { weekday: 'long' })) + ' ' + +g.slice(8) + (g.slice(0, 7) !== oggi.slice(0, 7) ? ' ' + data(g, { month: 'long' }) + (altroAnno(g) ? ' ' + g.slice(0, 4) : '') : ''); }
    function giornoLungo(g) { return maiuscola(data(g, { weekday: 'long' })) + ' ' + +g.slice(8) + ' ' + data(g, { month: 'long' }) + (altroAnno(g) ? ' ' + g.slice(0, 4) : ''); }
    function intervallo(a, b) {
        if (a === b) return giornoBreve(a);
        var stesso = a.slice(0, 7) === b.slice(0, 7), corto = { day: 'numeric', month: 'short' };
        return stesso ? +a.slice(8) + ' – ' + +b.slice(8) + ' ' + data(b, { month: 'long' }) + (altroAnno(b) ? ' ' + b.slice(0, 4) : '') : data(a, corto) + ' – ' + data(b, corto) + (altroAnno(a) ? ' ' + b.slice(0, 4) : '');
    }
    function nomeSett(lun) { var q = L.lunedi(oggi); return lun === q ? T('pomodoro.st_questa_sett') : lun === L.piu(q, -7) ? T('pomodoro.st_scorsa_sett') : intervallo(lun, L.piu(lun, 6)); }
    /* «21 – 27»; col nome del mese solo dalla parte che non e' del mese scritto sopra: «30 Nov – 6» */
    function giorniSett(w) {
        var f = L.piu(w.lun, 6);
        function g(d) { return +d.slice(8) + (L.primoMese(d) === w.mese ? '' : ' ' + maiuscola(data(d, { month: 'short' }).replace('.', ''))); }
        return g(w.lun) + ' – ' + g(f);
    }
    function quando(g) { return g === oggi ? T('pomodoro.st_oggi') : g === L.piu(oggi, -1) ? T('pomodoro.st_ieri') : null; }
    function ore(x) { return x.s.slice(11, 16) + ' – ' + x.f.slice(11, 16); }
    function nSess(n) { return n === 1 ? T('pomodoro.st_1_sessione') : T('pomodoro.st_n_sessioni', { n: n }); }
    function nome(p) { return P[p] ? P[p].nome : T('pomodoro.storico_nessun_progetto'); }
    function colore(p) { return P[p] ? P[p].colore : '#8E8E93'; }
    function sopra(p) { return L.strada(P, p).slice(0, -1).map(function (i) { return P[i].nome; }).join(' · '); }

    /* ---------------- il server ---------------- */
    function posta(azione, campi) {
        return fetch(URL_API + azione, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(campi).toString() })
            .then(function (r) { return r.json(); }, function () { throw new Error(T('pomodoro.storico_errore_rete')); })
            .then(function (d) { if (!d || !d.success) throw new Error((d && d.error) || T('pomodoro.storico_errore')); return d; });
    }
    function nelContesto(x) { return !ctx.ids || !!ctx.ids[x.p]; }
    /* mette le righe tornate dal server al posto di quelle vecchie (o le aggiunge) */
    function accogli(righe) {
        var ids = {};
        righe.forEach(function (x) { ids[x.id] = true; });
        S = S.filter(function (x) { return !ids[x.id]; }).concat(righe).sort(function (a, b) { return a.s < b.s ? 1 : a.s > b.s ? -1 : b.id - a.id; });
    }
    function sessione(id) { return S.find(function (x) { return x.id === +id; }); }
    function mie() { return ctx.ids ? S.filter(nelContesto) : S; }
    function filtrate() { return L.filtra(mie(), F, C, P, oggi); }

    /* ---------------- il selettore dei progetti ---------------- */
    var perProgetto = null, uidSel = $('phOverlay').dataset.psUid;
    function scegliProgetto(ora, titolo, fa) {
        var ov = $('ps-modal-' + uidSel);
        if (!ov || !window.psOpen) return;
        perProgetto = fa;
        ov.dataset.psCurrent = ora > 0 ? ora : 0;
        ov.querySelector('.ps-sheet-title').textContent = titolo || T('pomodoro.storico_collega');
        window.psOpen(ov);
    }
    document.addEventListener('projectselected', function (e) {
        if (!e.detail || e.detail.uid !== uidSel || !perProgetto) return;
        var fa = perProgetto, id = +e.detail.id || 0;
        perProgetto = null;
        /* creato adesso dal selettore: lo storico non lo conosce ancora */
        if (id && !P[id]) {
            var w = document.querySelector('#ps-modal-' + uidSel + ' [data-ps-id="' + id + '"]'), su = w && w.parentElement.closest('.ps-row-wrap');
            P[id] = { nome: e.detail.name, colore: e.detail.color || '#8E8E93', padre: su ? +su.dataset.psId : 0 };
        }
        fa(id);
    });

    /* ======================================================================
       LA PAGINA
       ====================================================================== */
    var VISTE = [['list', 'st_lista'], ['day', 'st_giorno'], ['week', 'st_settimana'], ['month', 'st_mese'], ['projects', 'st_progetti']];

    window.openPomodoroStorico = function (cfg) {
        cfg = cfg || {};
        ctx = { cfg: cfg, progetto: cfg.scope === 'project' && cfg.projectId && !cfg.projectIds ? +cfg.projectId : 0, ids: null };
        F = L.vuoto(); testo = ''; C = null; scelta = null; controllaAperto = false; aperte = {}; quanteSett = 12; quantiGiorni = 60; progAperti = {}; stripDa = ''; stripX = null;
        vista = leggi('ph_vista', 'list');
        if (!VISTE.some(function (v) { return v[0] === vista; })) vista = 'list';
        S = []; chiudiFoglio(true);
        testata();
        $('phCorpo').textContent = '';
        $('phCorpo').append(h('div', 'ph-attesa'));
        $('phPiede').textContent = '';
        $('phOverlay').classList.add('show');
        document.documentElement.classList.add('sb-locked');
        carica().then(function () { if (cfg.editSessionId && sessione(cfg.editSessionId)) apriModifica(+cfg.editSessionId); });
    };
    function carica() {
        return posta('tutto', {}).then(function (d) {
            S = d.sessioni; P = d.progetti; oggi = d.oggi;
            if (ctx.progetto) ctx.ids = L.discendenti(P, ctx.progetto);
            else if (ctx.cfg.scope === 'project') { ctx.ids = {}; (ctx.cfg.projectIds || []).forEach(function (i) { ctx.ids[i] = true; }); }
            giornoVisto = oggi; settVista = L.lunedi(oggi); meseVisto = L.primoMese(oggi);
            testata(); disegna();
        }).catch(function (e) {
            $('phCorpo').textContent = '';
            $('phCorpo').append(h('p', 'ph-vuoto', e.message));
        });
    }
    window.closePomodoroStorico = function () {
        finisciModifica();
        chiudiFoglio(true);
        $('phOverlay').classList.remove('show');
        document.documentElement.classList.remove('sb-locked');
    };

    /* ---------------- in alto: titolo, ricerca, viste ---------------- */
    function testata() {
        var t = $('phTesta');
        t.textContent = '';
        if (scelta) {
            var tutte = filtrate(), n = Object.keys(scelta).length;
            t.append(h('div', 'ph-scelta-testa', h('span', 'ph-lato', tasto('ph-testo', function () { scelta = null; testata(); disegna(); }, T('comune.annulla'))),
                h('b', '', T(n === 1 ? 'pomodoro.storico_n_selezionato' : 'pomodoro.storico_n_selezionati', { n: n })),
                h('span', 'ph-lato', tasto('ph-testo blu', function () {
                    var gia = n >= tutte.length;
                    scelta = {};
                    if (!gia) tutte.forEach(function (x) { scelta[x.id] = true; });
                    testata(); disegna();
                }, n && n >= tutte.length ? T('pomodoro.storico_deseleziona') : T('pomodoro.st_tutti')))));
            return;
        }
        var titolo = h('h2', 'ph-title', ctx.cfg.scope === 'project' ? T('pomodoro.storico_pomodori_sep') + (ctx.cfg.projectName || '') : T('pomodoro.storico_tutti'));
        titolo.id = 'phTitle';
        t.append(h('div', 'ph-head', titolo, icona('piu', T('pomodoro.ph_aggiungi_manuale'), function () { apriNuova(); }), icona('punti', T('pomodoro.st_menu'), menu), icona('x', T('comune.chiudi'), function () { window.closePomodoroStorico(); })));

        var campo = h('input', 'ph-cerca-campo'), pulisci = icona('x', T('pomodoro.storico_azzera'), function () { campo.value = ''; cercaOra(''); campo.focus(); }, 'ph-nudo');
        campo.type = 'text'; campo.value = testo; campo.placeholder = T('pomodoro.st_cerca'); campo.autocomplete = 'off'; campo.setAttribute('aria-label', T('pomodoro.st_cerca')); campo.enterKeyHint = 'search';
        campo.addEventListener('input', function () { cercaOra(campo.value); });
        campo.addEventListener('keydown', function (e) { if (e.key === 'Enter') campo.blur(); });
        var fil = icona('filtro', T('pomodoro.st_filtro'), apriFiltro, 'ph-nudo ph-filtro');
        fil.append(h('b', ''));
        t.append(h('div', 'ph-cerca', ic('cerca'), campo, pulisci, fil));
        var linea = h('div', 'ph-viste');
        linea.setAttribute('role', 'tablist');
        VISTE.forEach(function (v) {
            var b = tasto('', function () { vista = v[0]; scrivi('ph_vista', vista); $('phCorpo').scrollTop = 0; segni(); disegna(); }, T('pomodoro.' + v[1]));
            b.dataset.vista = v[0]; b.setAttribute('role', 'tab');
            linea.append(b);
        });
        t.append(linea, h('div', 'ph-attivi'));
        if (ctx.progetto) t.append(avvio());
        segni();
    }
    /* aperto da un progetto: da qui parte il suo pomodoro, in qualunque vista. Il permesso per le notifiche si chiede adesso, che c'e'
       un tocco: la pagina del pomodoro parte da sola e non potrebbe. */
    function avvio() {
        var min = Math.min(600, ctx.cfg.min || 0), gia = ctx.cfg.giaFatto;
        return h('div', 'ph-avvio', tasto('ph-avvia', function () {
            try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { /* non c'e' */ }
            window.location.href = 'pomodoro.php?project_id=' + encodeURIComponent(ctx.progetto) + (min ? '&min=' + min : '') + '&auto=1';
        }, ic('via'), min ? T('pomodoro.avvia_minuti', { d: L.durata(min * 60) }) : T('pomodoro.avvia_su_questo')),
        gia ? tasto('ph-testo', function () { window.closePomodoroStorico(); gia(); }, T('progetti.daily_gia_fatto')) : null);
    }
    function cercaOra(v) { testo = v; C = L.cerca(testo, P, oggi); quantiGiorni = 60; $('phCorpo').scrollTop = 0; segni(); disegna(); }

    /* quello che cambia senza rifare la testata (il campo resta a fuoco): vista accesa, numero dei filtri, filtri attivi */
    function segni() {
        var t = $('phTesta'), n = L.quanti(F), c = t.querySelector('.ph-attivi');
        if (!c) return;
        t.querySelector('.ph-cerca').classList.toggle('on', !!testo);
        t.querySelector('.ph-cerca .ph-nudo').hidden = !testo;
        var fil = t.querySelector('.ph-filtro');
        fil.classList.toggle('on', n > 0);
        fil.querySelector('b').textContent = n || '';
        t.querySelectorAll('[data-vista]').forEach(function (b) { b.classList.toggle('on', b.dataset.vista === vista); b.setAttribute('aria-selected', b.dataset.vista === vista ? 'true' : 'false'); });
        c.textContent = '';
        function segno(col, tx, togli) {
            var b = tasto('ph-attivo', togli, col ? punto(col) : ic('cal'), tx, ic('x'));
            b.setAttribute('aria-label', T('pomodoro.st_togli', { nome: tx }));
            c.append(b);
        }
        function senza(k) { return function () { C[k] = null; testo = ['prog', 'date', 'dur'].map(function (q) { return C[q] ? C[q].parole : ''; }).filter(Boolean).join(' '); t.querySelector('.ph-cerca-campo').value = testo; cercaOra(testo); }; }
        if (C && C.prog && (C.prog.id || !C.prog.ids)) segno(colore(C.prog.id), nome(C.prog.id), senza('prog'));
        if (C && C.date) segno('', intervallo(C.date.da, C.date.a), senza('date'));
        if (C && C.dur) segno('#8E8E93', C.dur.parole, senza('dur'));
        if (F.prog) segno(colore(F.prog), nome(F.prog), function () { cambiaF({ prog: 0 }); });
        if (F.quando !== 'all') segno('', nomeQuando(), function () { cambiaF({ quando: 'all', da: '', a: '' }); });
        if (F.lung !== 'any') segno('#8E8E93', T('pomodoro.' + { u30: 'st_meno30', mid: 'st_30_60', o60: 'st_piu60' }[F.lung]), function () { cambiaF({ lung: 'any' }); });
        if (F.come !== 'any') segno('#8E8E93', T('pomodoro.' + { timer: 'st_timer', crono: 'st_crono', flash: 'st_flash', mano: 'st_a_mano' }[F.come]), function () { cambiaF({ come: 'any' }); });
        if (c.children.length > 1) c.append(tasto('ph-testo blu ph-azzera', function () { F = L.vuoto(); testo = ''; C = null; testata(); disegna(); }, T('pomodoro.storico_azzera')));
        c.hidden = !c.children.length;
    }
    function nomeQuando() { return F.quando === 'today' ? T('pomodoro.st_oggi') : F.quando === 'week' ? T('pomodoro.st_questa_sett') : F.quando === 'month' ? T('pomodoro.st_questo_mese') : F.da ? intervallo(F.da, F.a || F.da) : T('pomodoro.st_scegli_date'); }
    function cambiaF(nuovo) { Object.assign(F, nuovo); segni(); disegna(); }

    function menu() {
        apriFoglio([voce(T('pomodoro.ph_seleziona'), function () { chiudiFoglio(); scelta = {}; if (vista !== 'list') { vista = 'list'; } testata(); disegna(); }),
            voce(T('pomodoro.ph_importa'), function () { chiudiFoglio(); window.openPomodoroImport(); }), voce(T('pomodoro.ph_esporta'), function () { chiudiFoglio(); window.exportPomodoroFile(); })], 'basso');
    }
    function voce(t, fa) { return tasto('ph-voce', fa, t); }

    /* ---------------- il corpo ---------------- */
    function disegna() {
        var c = $('phCorpo'), R = filtrate(), nodi;
        if (scelta) nodi = lista(R);
        else if (C) nodi = trovate(R);
        else nodi = { list: lista, day: vGiorno, week: vSettimana, month: vMese, projects: vProgetti }[vista](R);
        c.textContent = '';
        nodi.forEach(function (n) { if (n) c.append(n); });
        posaStrip();
        piede();
    }
    function capo(classe, a, b) { return h('div', classe, h('span', '', a), h('span', '', b)); }

    function riga(x) {
        var b = tasto('ph-r' + (scelta && scelta[x.id] ? ' scelta' : ''), function () {
            if (scelta) { if (scelta[x.id]) delete scelta[x.id]; else scelta[x.id] = true; buzz(5); b.classList.toggle('scelta', !!scelta[x.id]); testata(); piede(); return; }
            apriModifica(x.id);
        });
        b.style.setProperty('--c', colore(x.p));
        if (scelta) b.append(h('i', 'ph-tic', ic('si')));
        var su = sopra(x.p);
        b.append(h('i', 'ph-barra'), h('span', 'ph-r-nome' + (x.p ? '' : ' senza'), h('b', '', nome(x.p)), su ? h('small', '', su) : null), h('span', 'ph-r-ore', h('b', '', L.durata(x.sec)), h('small', '', ore(x))));
        return b;
    }
    function righe(R) { var d = h('div', 'ph-righe'); R.forEach(function (x) { d.append(riga(x)); }); return d; }
    function vuoto() { return h('p', 'ph-vuoto', T('pomodoro.storico_nessuna')); }

    /* ---- lista, per settimana ---- */
    function lista(R) {
        var out = [], W = L.settimane(R);
        if (!scelta) out.push(controlla());
        if (!W.length) return out.concat(vuoto());
        var mesi = L.perMese(R), mese = '';
        W.slice(0, quanteSett).forEach(function (w, i) {
            if (w.mese !== mese) { mese = w.mese; out.push(h('div', 'ph-mese-t', h('h3', '', maiuscola(data(mese, { month: 'long' })) + (altroAnno(mese) ? ' ' + mese.slice(0, 4) : '')), h('span', '', L.durata(mesi[mese])))); }
            var su = aperte[w.lun] === undefined ? i === 0 : aperte[w.lun], max = Math.max.apply(null, w.barre) || 1, barre = h('i', 'ph-barrette');
            w.barre.forEach(function (sec) { var b = h('i', sec ? 'si' : ''); if (sec) b.style.height = Math.max(4, sec / max * 22) + 'px'; barre.append(b); });
            var testa = tasto('ph-sett' + (su ? ' su' : ''), function () { aperte[w.lun] = !su; disegna(); }, h('b', '', giorniSett(w)), barre, h('b', '', L.durata(w.sec)));
            testa.setAttribute('aria-expanded', su ? 'true' : 'false');
            testa.setAttribute('aria-label', nomeSett(w.lun) + ', ' + L.durata(w.sec));
            out.push(testa);
            if (su) w.giorni.forEach(function (d) { out.push(capo('ph-gg', giornoBreve(d.g), L.durata(d.sec)), righe(d.righe)); });
        });
        if (W.length > quanteSett) out.push(tasto('ph-testo blu ph-centro', function () { quanteSett += 26; disegna(); }, T('pomodoro.st_vecchie')));
        return out;
    }
    /* ---- mentre si cerca: l'elenco dei giorni, col totale ---- */
    function trovate(R) {
        if (!R.length) return [vuoto()];
        var G = L.perGiorno(R), out = [h('div', 'ph-totale', h('span', '', nSess(R.length)), h('b', '', L.durata(L.somma(R))))];
        G.slice(0, quantiGiorni).forEach(function (d) { out.push(capo('ph-gg', giornoBreve(d.g), L.durata(d.sec)), righe(d.righe)); });
        if (G.length > quantiGiorni) out.push(tasto('ph-testo blu ph-centro', function () { quantiGiorni += 120; disegna(); }, T('pomodoro.storico_carica_altri')));
        return out;
    }
    /* ---- da controllare ---- */
    function controlla() {
        if (L.quanti(F)) return null;
        var D = L.daControllare(mie(), oggi);
        if (!D.length) return null;
        var box = h('div', 'ph-ctl' + (controllaAperto ? ' su' : '')), testa = tasto('ph-ctl-testa', function () { controllaAperto = !controllaAperto; disegna(); }, punto('#FF9F0A'), h('b', '', T('pomodoro.st_controlla', { n: D.length })), ic('giu'));
        testa.setAttribute('aria-expanded', controllaAperto ? 'true' : 'false');
        box.append(testa);
        if (controllaAperto) D.forEach(function (d) {
            var x = d.x, g = quando(L.giorno(x)) || giornoBreve(L.giorno(x)), ferma = d.tipo === 'ferma';
            var ok = ferma ? tasto('ph-testo blu', function () { fatta(posta('conferma', { id: x.id })); }, ic('si'), T('pomodoro.st_va_bene'))
                : d.prog ? tasto('ph-testo blu', function () { collega(x, d.prog); }, ic('si'), T('pomodoro.st_era', { nome: nome(d.prog) })) : null;
            var altro = ferma ? tasto('ph-testo', function () { apriModifica(x.id); }, T('pomodoro.st_cambia'))
                : tasto('ph-testo' + (d.prog ? '' : ' blu'), function () { scegliProgetto(d.prog, '', function (id) { if (id) collega(x, id); }); }, T(d.prog ? 'pomodoro.st_un_altro' : 'pomodoro.st_scegli'));
            box.append(h('div', 'ph-ctl-r', h('div', '', h('b', '', ferma ? T('pomodoro.st_fermata', { nome: nome(x.p), dur: L.durata(x.sec) }) : nome(0)), h('small', '', g + ', ' + (ferma ? x.s.slice(11, 16) : ore(x)))), h('div', '', ok, altro)));
        });
        return box;
    }
    function fatta(promessa) { return promessa.then(function (d) { buzz(8); accogli(d.sessioni); disegna(); }).catch(function (e) { toast(e.message); }); }
    function collega(x, id) { fatta(posta('manual_update', { id: x.id, data: L.giorno(x), ora_inizio: x.s.slice(11, 16), ora_fine: x.f.slice(11, 16), project_id: id, solo_progetto: 1, prima: 1 })); }

    /* ---- giorno ---- */
    function vGiorno(R) {
        var D = R.filter(function (x) { return L.giorno(x) === giornoVisto; });
        var strip = striscia(R);
        var out = [strip, h('div', 'ph-giorno-testa', vai(-1, function () { giornoVisto = L.piu(giornoVisto, -1); }, true), h('b', '', giornoLungo(giornoVisto)), vai(1, function () { giornoVisto = L.piu(giornoVisto, 1); }, giornoVisto < oggi), h('b', '', L.durata(L.somma(D))))];
        /* le ore: da quella in cui si comincia, almeno quattro */
        var ini = D.map(function (x) { return L.minuti(x.s.slice(11)); }), fin = D.map(function (x, k) { return ini[k] + Math.round(x.sec / 60); });
        var adesso = new Date(), ora = adesso.getHours() * 60 + adesso.getMinutes(), fine = fin.length ? Math.max.apply(null, fin) : null;
        var da = Math.floor((ini.length ? Math.min.apply(null, ini) : 540) / 60), libero = Math.ceil(((fine === null ? 535 : fine) + 5) / 10) * 10;
        var qui = libero + 25 <= (giornoVisto === oggi ? ora : 1440);
        var a = Math.max(da + 4, Math.ceil(Math.max(fine || 0, qui ? libero + 25 : 0) / 60)), PX = 104 / 60, tela = h('div', 'ph-ore');
        tela.style.height = (a - da) * 104 + 24 + 'px';
        for (var o = da; o <= a; o++) { var l = h('div', 'ph-ora', L.due(o % 24) + ':00'); l.style.top = (o - da) * 104 + 'px'; tela.append(l); }
        var y = function (m) { return (m - da * 60) * PX + 10; };
        D.forEach(function (x, k) {
            var b = tasto('ph-blocco', function () { apriModifica(x.id); }), alt = Math.max(24, (fin[k] - ini[k]) * PX), su = sopra(x.p);
            /* due che si accavallano stanno una accanto all'altra */
            var altri = D.filter(function (z, j) { return j !== k && ini[j] < fin[k] && ini[k] < fin[j]; }).length;
            var posto = D.filter(function (z, j) { return (j > k) && ini[j] < fin[k] && ini[k] < fin[j]; }).length;
            b.style.cssText = 'top:' + y(ini[k]) + 'px;height:' + alt + 'px;--c:' + colore(x.p) + ';--n:' + (altri + 1) + ';--k:' + posto;
            b.append(h('b', '', nome(x.p)), h('small', '', L.durata(x.sec) + ' · ' + ore(x) + (su && !altri ? ' · ' + su.replace(/ · /g, ', ') : '')));
            if (alt < 42) b.classList.add('basso');
            tela.append(b);
        });
        if (qui) {
            var agg = tasto('ph-qui', function () { apriNuova({ data: giornoVisto, ini: libero, dur: 25 }); }, ic('piu'), T('pomodoro.st_aggiungi_qui', { ore: L.ora(libero) + ' – ' + L.ora(libero + 25) }));
            agg.style.top = y(libero) + 'px';
            tela.append(agg);
        }
        if (entra) { tela.classList.add(entra > 0 ? 'da-dx' : 'da-sx'); entra = 0; }
        sfoglia(tela);
        out.push(tela);
        return out;
    }
    /* I giorni in fila, da scorrere col dito: da mezzo anno prima (scorrendo ne arrivano altri) alla fine di questa settimana. */
    var LUNGO = new Intl.DateTimeFormat(LANG, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), CORTO = new Intl.DateTimeFormat(LANG, { month: 'short' });
    function striscia(R) {
        var pieni = {}, strip = h('div', 'ph-strip'), attesaScorri = null, iniziali = [];
        R.forEach(function (x) { pieni[L.giorno(x)] = true; });
        for (var k = 0; k < 7; k++) iniziali.push(data(L.piu('2026-12-21', k), { weekday: 'narrow' }));
        var fine = L.piu(L.lunedi(oggi), 6);
        if (!stripDa || giornoVisto < stripDa) { stripDa = L.lunedi(L.piu(giornoVisto, -182)); stripX = null; }
        function pezzo(da, a) {
            var f = document.createDocumentFragment();
            for (var g = da; g <= a; g = L.piu(g, 1)) (function (g) {
                var d = new Date(g + 'T12:00:00');
                /* il primo del mese dice il mese: scorrendo lontano si sa dove si e' */
                var b = tasto(g === giornoVisto ? 'on' : '', function () { giornoVisto = g; disegna(); }, h('small', '', g.slice(8) === '01' ? maiuscola(CORTO.format(d).replace('.', '')) : iniziali[L.giornoSett(g)]), h('b', '', +g.slice(8)), h('i', pieni[g] ? 'si' : ''));
                b.dataset.g = g; b.disabled = g > oggi; b.setAttribute('aria-label', LUNGO.format(d));
                f.append(b);
            })(g);
            return f;
        }
        strip.append(pezzo(stripDa, fine));
        strip.addEventListener('scroll', function () {
            stripX = strip.scrollLeft;
            clearTimeout(attesaScorri);
            attesaScorri = setTimeout(function () {
                if (!strip.isConnected || strip.scrollLeft > strip.clientWidth * 2) return;
                var nuovo = L.piu(stripDa, -182), largo = strip.scrollWidth;
                strip.prepend(pezzo(nuovo, L.piu(stripDa, -1)));
                stripDa = nuovo;
                strip.scrollLeft = stripX = strip.scrollLeft + strip.scrollWidth - largo;
            }, 140);
        }, { passive: true });
        return strip;
    }
    /* dov'era; e se il giorno scelto non si vede, la sua settimana */
    function posaStrip() {
        var s = document.querySelector('#phCorpo .ph-strip'), b = s && s.querySelector('.on');
        if (!b) return;
        if (stripX !== null) s.scrollLeft = stripX;
        var x = b.offsetLeft - s.offsetLeft;
        if (stripX === null || x < s.scrollLeft - 2 || x + b.offsetWidth > s.scrollLeft + s.clientWidth + 2) s.scrollLeft = s.querySelector('[data-g="' + L.lunedi(giornoVisto) + '"]').offsetLeft - s.offsetLeft;
        stripX = s.scrollLeft;
    }
    /* il giorno si sfoglia: verso sinistra quello dopo, verso destra quello prima */
    function sfoglia(tela) {
        var x0 = 0, y0 = 0, dx = 0, come = 0;               // come: 0 non si sa, 1 si sfoglia, 2 si scorre in giu'
        tela.addEventListener('touchstart', function (e) { come = e.touches.length > 1 ? 2 : 0; dx = 0; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
        tela.addEventListener('touchmove', function (e) {
            var x = e.touches[0].clientX - x0, y = e.touches[0].clientY - y0;
            if (!come && Math.max(Math.abs(x), Math.abs(y)) > 8) { come = Math.abs(x) > Math.abs(y) * 1.2 ? 1 : 2; if (come === 1) tela.classList.add('presa'); }
            if (come !== 1) return;
            dx = x < 0 && giornoVisto >= oggi ? x / 4 : x;   // dopo oggi non c'e' niente: resiste
            tela.style.transform = 'translateX(' + dx + 'px)';
        }, { passive: true });
        function lascia(e) {
            if (come !== 1) return;
            come = 0;
            tela.classList.remove('presa');
            var va = e.type === 'touchend' && Math.abs(dx) > 56 && !(dx < 0 && giornoVisto >= oggi) ? (dx < 0 ? 1 : -1) : 0;
            if (!va) { tela.style.transform = ''; return; }
            tela.style.transform = 'translateX(' + (-va * 110) + '%)';
            setTimeout(function () { giornoVisto = L.piu(giornoVisto, va); entra = va; buzz(5); disegna(); }, 150);
        }
        tela.addEventListener('touchend', lascia); tela.addEventListener('touchcancel', lascia);
    }
    function vai(verso, fa, si) { var b = icona(verso < 0 ? 'sx' : 'dx', T(verso < 0 ? 'pomodoro.st_indietro' : 'pomodoro.st_avanti'), function () { fa(); disegna(); }, 'ph-nudo'); b.disabled = !si; return b; }

    /* ---- settimana ---- */
    function vSettimana(R) {
        var W = R.filter(function (x) { return L.lunedi(L.giorno(x)) === settVista; }), giorni = [], max = 1;
        for (var i = 0; i < 7; i++) (function (g) { var D = W.filter(function (x) { return L.giorno(x) === g; }), t = L.somma(D); giorni.push({ g: g, D: D, t: t }); if (t > max) max = t; })(L.piu(settVista, i));
        if (L.lunedi(giornoVisto) !== settVista) giornoVisto = settVista === L.lunedi(oggi) ? oggi : (giorni.filter(function (d) { return d.t; }).pop() || giorni[0]).g;
        var barre = h('div', 'ph-barre');
        giorni.forEach(function (d) {
            var pila = h('span', 'ph-pila');
            pila.style.height = (d.t ? Math.max(6, d.t / max * 96) : 4) + 'px';
            L.fette(d.D).forEach(function (f) { var s = h('i', ''); s.style.cssText = 'flex:' + f.sec + ';background:' + colore(f.p); pila.append(s); });
            var b = tasto(d.g === giornoVisto ? 'on' : '', function () { giornoVisto = d.g; disegna(); }, pila, h('small', '', data(d.g, { weekday: 'short' }).replace('.', '')));
            b.disabled = d.g > oggi; b.setAttribute('aria-label', giornoLungo(d.g) + ', ' + L.durata(d.t));
            barre.append(b);
        });
        var D = giorni.find(function (d) { return d.g === giornoVisto; });
        return [h('div', 'ph-scheda', h('div', 'ph-nav', vai(-1, function () { settVista = L.piu(settVista, -7); }, true), h('div', '', h('small', '', nomeSett(settVista)), h('b', '', L.durata(L.somma(W)))), vai(1, function () { settVista = L.piu(settVista, 7); }, settVista < L.lunedi(oggi))), barre),
            D && capo('ph-gg grande', giornoBreve(D.g), L.durata(D.t)), D && righe(D.D), aggiungiAlGiorno()];
    }
    function aggiungiAlGiorno() { return giornoVisto <= oggi ? tasto('ph-testo blu ph-centro', function () { apriNuova({ data: giornoVisto }); }, ic('piu'), T('pomodoro.st_aggiungi_giorno')) : null; }

    /* ---- mese ---- */
    function vMese(R) {
        var per = {}, max = 1, ult = L.fineMese(meseVisto);
        R.forEach(function (x) { var g = L.giorno(x); if (g >= meseVisto && g <= ult) { per[g] = (per[g] || 0) + x.sec; if (per[g] > max) max = per[g]; } });
        if (giornoVisto < meseVisto || giornoVisto > ult) giornoVisto = Object.keys(per).sort().pop() || meseVisto;
        var gr = h('div', 'ph-mese'), i;
        for (i = 0; i < 7; i++) gr.append(h('span', '', data(L.piu('2026-12-21', i), { weekday: 'narrow' })));
        for (i = 0; i < L.giornoSett(meseVisto); i++) gr.append(h('i', ''));
        for (var g = meseVisto; g <= ult; g = L.piu(g, 1)) (function (g) {
            var t = per[g] || 0, m = Math.floor(t / 60);
            var b = tasto((t ? 'pieno' : '') + (g === giornoVisto ? ' on' : ''), function () { giornoVisto = g; disegna(); }, h('b', '', +g.slice(8)), t ? h('small', '', m < 60 ? m + 'm' : Math.floor(m / 60) + 'h' + (m % 60 ? L.due(m % 60) : '')) : null);
            if (t) b.style.setProperty('--a', Math.round(24 + 66 * t / max) + '%');
            b.disabled = g > oggi; b.setAttribute('aria-label', giornoLungo(g) + (t ? ', ' + L.durata(t) : ''));
            gr.append(b);
        })(g);
        var D = R.filter(function (x) { return L.giorno(x) === giornoVisto; });
        return [h('div', 'ph-nav solo', vai(-1, function () { meseVisto = L.mesePiu(meseVisto, -1); }, true), h('b', '', maiuscola(data(meseVisto, { month: 'long', year: 'numeric' }))), vai(1, function () { meseVisto = L.mesePiu(meseVisto, 1); }, meseVisto < L.primoMese(oggi))), gr,
            capo('ph-gg grande', giornoBreve(giornoVisto), D.length ? L.durata(L.somma(D)) : ''), D.length ? righe(D) : aggiungiAlGiorno()];
    }

    /* ---- progetti ---- */
    function vProgetti(R) {
        var per = progPeriodo === 'week' ? [L.lunedi(oggi), L.piu(L.lunedi(oggi), 6)] : progPeriodo === 'month' ? [L.primoMese(oggi), L.fineMese(oggi)] : null;
        /* con un periodo gia' nei filtri comanda quello */
        var fisso = F.quando !== 'all';
        var Q = per && !fisso ? R.filter(function (x) { var g = L.giorno(x); return g >= per[0] && g <= per[1]; }) : R, G = L.albero(Q, P, ctx.progetto), max = G.reduce(function (m, g) { return Math.max(m, g.sec); }, 1);
        var sel = h('select', '');
        [['week', 'st_questa_sett'], ['month', 'st_questo_mese'], ['all', 'st_sempre']].forEach(function (o) { var e = h('option', '', T('pomodoro.' + o[1])); e.value = o[0]; e.selected = o[0] === progPeriodo; sel.append(e); });
        sel.addEventListener('change', function () { progPeriodo = sel.value; progAperti = {}; disegna(); });
        sel.setAttribute('aria-label', T('pomodoro.storico_periodo'));
        var out = [h('div', 'ph-periodo', fisso ? h('b', '', nomeQuando()) : h('label', '', sel, ic('giu')), h('b', '', L.durata(L.somma(Q))))];
        if (!G.length) return out.concat(vuoto());
        G.forEach(function (g, i) { out.push(ramo(g, 0, i === 0)); });
        return out;

        /* un progetto: chiuso il suo nome e il tempo; aperto i sotto-progetti e poi le sue sessioni */
        function ramo(g, liv, gia) {
            var su = progAperti[g.p] === undefined ? gia : progAperti[g.p], barra = null;
            if (!liv) { barra = h('span', 'ph-pr-barra', h('i', '')); barra.firstChild.style.width = Math.max(2, g.sec / max * 100) + '%'; }
            var testa = tasto('ph-pr' + (liv ? ' sotto' : '') + (su ? ' su' : ''), function () { progAperti[g.p] = !su; disegna(); }, punto(colore(g.p)), h('span', '', h('span', 'ph-pr-t', h('b', '', nome(g.p)), h('small', '', !liv && ctx.progetto ? sopra(g.p) : ''), h('b', '', L.durata(g.sec))), barra), ic('giu'));
            testa.setAttribute('aria-expanded', su ? 'true' : 'false');
            var box = h('div', 'ph-pr-box' + (liv ? ' sotto' : ''), testa);
            box.style.setProperty('--c', colore(g.p));
            if (!su) return box;
            var dentro = h('div', 'ph-pr-dentro');
            /* se dentro c'e' solo un sotto-progetto, si apre anche lui */
            g.figli.forEach(function (f) { dentro.append(ramo(f, liv + 1, g.figli.length === 1 && !g.righe.length)); });
            g.righe.slice(0, 40).forEach(function (x) {
                var gg = L.giorno(x), quale = gg >= L.lunedi(oggi) ? data(gg, { weekday: 'short' }).replace('.', '') : data(gg, { day: 'numeric', month: 'short' });
                dentro.append(tasto('ph-pr-r', function () { apriModifica(x.id); }, h('small', '', maiuscola(quale)), h('span', '', ore(x)), h('b', '', L.durata(x.sec))));
            });
            if (g.righe.length > 40) dentro.append(tasto('ph-testo blu ph-centro', function () { F.prog = g.p || -1; if (per && !fisso) F.quando = progPeriodo; vista = 'list'; segni(); disegna(); }, T('pomodoro.storico_carica_altri')));
            box.append(dentro);
            return box;
        }
    }

    /* ---- in basso, mentre si sceglie ---- */
    function piede() {
        var p = $('phPiede');
        p.textContent = '';
        if (!scelta) return;
        var ids = Object.keys(scelta).map(Number), n = ids.length, sec = L.somma(S.filter(function (x) { return scelta[x.id]; }));
        var canc = tasto('ph-testo rosso', function () { elimina(ids, function () { scelta = null; testata(); disegna(); }); }, T('comune.elimina'));
        var mod = tasto('ph-testo blu', function () { if (n === 1) { scelta = null; testata(); disegna(); apriModifica(ids[0]); } else apriInsieme(ids); }, n > 1 ? T('pomodoro.st_modifica_n', { n: n }) : T('pomodoro.st_modifica_1'));
        canc.disabled = mod.disabled = !n;
        p.append(h('div', 'ph-scelta-piede', canc, h('small', '', n ? L.durata(sec) : ''), mod));
    }
    function elimina(ids, poi) {
        if (!window.confirm(ids.length === 1 ? T('pomodoro.st_elimina_1') : T('pomodoro.st_elimina_chiedi', { n: ids.length }))) return;
        posta('elimina', { ids: ids.join(',') }).then(function () {
            var via = {};
            ids.forEach(function (i) { via[i] = true; });
            S = S.filter(function (x) { return !via[x.id]; });
            toast(T('pomodoro.st_eliminata'));
            poi();
        }).catch(function (e) { toast(e.message); });
    }

    /* ======================================================================
       IL FOGLIO: filtro, viste salvate, modifica, nuova, tante insieme
       ====================================================================== */
    var chiudendo = null;                                   // cosa fare quando il foglio si chiude
    function apriFoglio(nodi, classe, poi) {
        var f = $('phFoglio'), y = $('phVelo').hidden ? 0 : f.scrollTop;
        f.textContent = '';
        f.className = 'ph-foglio' + (classe ? ' ' + classe : '');
        nodi.forEach(function (n) { if (n) f.append(n); });
        chiudendo = poi || null;
        $('phVelo').hidden = false;
        f.scrollTop = y;                                    // ridisegnato dopo un tocco: resta dov'era
    }
    function chiudiFoglio(zitto) {
        $('phVelo').hidden = true;
        var fa = chiudendo;
        chiudendo = null; ed = null; ins = null;
        if (fa && !zitto) fa();
    }
    function cima(sx, faSx, titolo, sotto, dx, faDx) {
        return h('div', 'ph-f-testa', h('span', 'ph-lato', sx ? tasto('ph-testo', faSx, sx) : null), h('div', '', h('b', '', titolo), h('small', 'ph-f-sotto', sotto || '')), h('span', 'ph-lato', tasto('ph-testo blu', faDx, dx)));
    }
    $('phVelo').addEventListener('click', function (e) { if (e.target === this) { if (ed || ins) finisciModifica(); chiudiFoglio(); } });

    /* ---------------- filtro ---------------- */
    var calMese = '';
    function apriFiltro() { calMese = L.primoMese(F.a || oggi); foglioFiltro(); }
    function interruttore(voci, ora, fa) {
        var d = h('div', 'ph-inter');
        voci.forEach(function (v) { var b = tasto(v[0] === ora ? 'on' : '', function () { fa(v[0]); }, v[1]); b.setAttribute('aria-pressed', v[0] === ora ? 'true' : 'false'); d.append(b); });
        return d;
    }
    function foglioFiltro() {
        var R = filtrate();
        function metti(n) { cambiaF(n); foglioFiltro(); }
        /* i numeri accanto ai progetti: con gli altri filtri come sono */
        var senza = L.filtra(mie(), Object.assign({}, F, { prog: 0 }), C, P, oggi), G = L.gruppi(senza, P).filter(function (g) { return g.p; }), scelti = G.slice(0, 4);
        if (F.prog > 0 && !scelti.some(function (g) { return g.p === F.prog; })) scelti = [{ p: F.prog, righe: L.filtra(senza, Object.assign(L.vuoto(), { prog: F.prog }), null, P, oggi) }].concat(scelti.slice(0, 3));
        var pr = h('div', 'ph-f-prog');
        function vp(p, n) { var b = tasto(F.prog === p ? 'on' : '', function () { metti({ prog: F.prog === p ? 0 : p }); }, punto(colore(p)), nome(p), h('small', '', n)); b.setAttribute('aria-pressed', F.prog === p ? 'true' : 'false'); pr.append(b); }
        scelti.forEach(function (g) { vp(g.p, g.righe.length); });
        if (!ctx.ids) vp(-1, senza.filter(function (x) { return !x.p; }).length);
        pr.append(tasto('altri', function () { scegliProgetto(F.prog, T('pomodoro.storico_filtra_progetto'), function (id) { metti({ prog: id || -1 }); }); }, T('pomodoro.st_altri_prog')));
        function sez(t, n) { return h('div', 'ph-f-sez', h('small', '', t), n); }
        var cal = F.quando === 'custom' ? calendario(function (g) {
            /* primo tocco: da; secondo: a (o si ricomincia) */
            if (!F.da || F.a || g < F.da) metti({ da: g, a: '' }); else metti({ a: g });
        }, function (g) { return g === F.da || g === F.a ? 'on' : F.da && F.a && g > F.da && g < F.a ? 'dentro' : ''; }, foglioFiltro) : null;
        apriFoglio([cima(T('pomodoro.storico_azzera'), function () { F = L.vuoto(); segni(); disegna(); foglioFiltro(); }, T('pomodoro.st_filtro'), nSess(R.length) + ' · ' + L.durata(L.somma(R)), T('pomodoro.storico_fatto'), function () { chiudiFoglio(); }),
            sez(T('pomodoro.st_quando') + (F.quando === 'custom' && F.da ? ' · ' + nomeQuando() : ''), interruttore([['today', T('pomodoro.st_oggi')], ['week', T('pomodoro.st_settimana')], ['month', T('pomodoro.st_mese')], ['all', T('pomodoro.st_tutto')], ['custom', T('pomodoro.st_scegli_date')]], F.quando, function (v) { metti({ quando: v, da: '', a: '' }); })), cal,
            sez(T('pomodoro.storico_progetto'), pr),
            sez(T('pomodoro.st_lunghezza'), interruttore([['any', T('pomodoro.st_qualsiasi')], ['u30', T('pomodoro.st_meno30')], ['mid', T('pomodoro.st_30_60')], ['o60', T('pomodoro.st_piu60')]], F.lung, function (v) { metti({ lung: v }); })),
            sez(T('pomodoro.st_come'), interruttore([['any', T('pomodoro.st_qualsiasi')], ['timer', T('pomodoro.st_timer')], ['crono', T('pomodoro.st_crono')], ['flash', T('pomodoro.st_flash')], ['mano', T('pomodoro.st_a_mano')]], F.come, function (v) { metti({ come: v }); })),
            tasto('ph-voce ph-voce-viste', function () { foglioViste(false); }, T('pomodoro.st_viste'), h('small', '', leggi('ph_viste', []).length || ''), ic('dx'))]);
    }
    function calendario(tocca, stato, ridisegna) {
        var gr = h('div', 'ph-cal'), i, ult = L.fineMese(calMese);
        for (i = 0; i < 7; i++) gr.append(h('span', '', data(L.piu('2026-12-21', i), { weekday: 'narrow' })));
        for (i = 0; i < L.giornoSett(calMese); i++) gr.append(h('i', ''));
        for (var g = calMese; g <= ult; g = L.piu(g, 1)) (function (g) {
            var b = tasto(stato(g), function () { tocca(g); }, h('b', '', +g.slice(8)));
            b.disabled = g > oggi; b.setAttribute('aria-label', giornoLungo(g)); b.setAttribute('aria-pressed', stato(g) ? 'true' : 'false');
            gr.append(b);
        })(g);
        function m(n, si) { var b = icona(n < 0 ? 'sx' : 'dx', T(n < 0 ? 'pomodoro.st_indietro' : 'pomodoro.st_avanti'), function () { calMese = L.mesePiu(calMese, n); ridisegna(); }, 'ph-nudo'); b.disabled = !si; return b; }
        return h('div', 'ph-cal-box', h('div', 'ph-nav solo', m(-1, true), h('b', '', maiuscola(data(calMese, { month: 'long', year: 'numeric' }))), m(1, calMese < L.primoMese(oggi))), gr);
    }

    /* ---------------- viste salvate (su questo dispositivo) ---------------- */
    function foglioViste(modifica) {
        var V = leggi('ph_viste', []), uguale = function (a) { return JSON.stringify(a) === JSON.stringify(F); };
        var righe = V.map(function (v, i) {
            var R = L.filtra(mie(), v.F, null, P, oggi), sotto = [v.F.prog ? nome(v.F.prog) : '', v.F.quando !== 'all' ? (function () { var t = F; F = v.F; var n = nomeQuando(); F = t; return n; })() : '',
                v.F.lung !== 'any' ? T('pomodoro.' + { u30: 'st_meno30', mid: 'st_30_60', o60: 'st_piu60' }[v.F.lung]) : '', v.F.come !== 'any' ? T('pomodoro.' + { timer: 'st_timer', crono: 'st_crono', flash: 'st_flash', mano: 'st_a_mano' }[v.F.come]) : ''].filter(Boolean).join(' · ');
            return tasto('ph-vista', function () {
                if (modifica) { V.splice(i, 1); scrivi('ph_viste', V); foglioViste(true); return; }
                F = Object.assign(L.vuoto(), v.F); segni(); disegna(); foglioViste(false);
            }, punto(v.F.prog > 0 ? colore(v.F.prog) : '#0A84FF'), h('span', '', h('b', '', v.n), h('small', '', sotto)), modifica ? h('em', '', T('comune.elimina')) : uguale(v.F) ? ic('si') : h('small', '', L.durata(L.somma(R))));
        });
        var campo = h('input', ''), salva = tasto('ph-testo blu', function () {
            var n = campo.value.trim();
            if (!n) { campo.focus(); return; }
            V = V.filter(function (v) { return v.n !== n; }).concat({ n: n.slice(0, 40), F: Object.assign({}, F) });
            scrivi('ph_viste', V); foglioViste(false);
        }, T('pomodoro.st_salva'));
        campo.type = 'text'; campo.maxLength = 40; campo.placeholder = T('pomodoro.st_vista_nome'); campo.setAttribute('aria-label', T('pomodoro.st_vista_nome'));
        campo.addEventListener('keydown', function (e) { if (e.key === 'Enter') salva.click(); });
        var nuova = L.quanti(F) && !V.some(function (v) { return uguale(v.F); }) ? h('div', 'ph-vista-nuova', campo, salva) : null;
        apriFoglio([cima(V.length ? T(modifica ? 'pomodoro.storico_fatto' : 'pomodoro.st_modifica') : '', function () { foglioViste(!modifica); }, T('pomodoro.st_viste'), '', T('pomodoro.storico_fatto'), foglioFiltro)].concat(righe, nuova, !V.length && !nuova ? h('p', 'ph-vuoto', T('pomodoro.st_viste_vuote')) : null));
    }

    /* ---------------- modifica e nuova: lo stesso foglio ----------------
       ed = { id (0 = nuova), data, ini, dur, prog, giorni (null = uno solo), scheda,
              prima: com'era aprendola, salvato: l'ultima cosa scritta, scritta: c'e' da ripristinare } */
    var ed = null, timer = null, volo = null, attesa = null;
    function valori(e) { return { data: e.data, ini: e.ini, dur: e.dur, prog: e.prog }; }
    function apriModifica(id) {
        var x = sessione(id);
        if (!x) return;
        finisciModifica();
        ed = { id: x.id, data: L.giorno(x), ini: L.minuti(x.s.slice(11)), prog: x.p, giorni: null, scheda: 'ore', scritta: false };
        ed.dur = mod(L.minuti(x.f.slice(11)) - ed.ini) || Math.max(1, Math.round(x.sec / 60));
        ed.prima = ed.salvato = valori(ed);
        foglioEd();
    }
    function mod(m) { return ((m % 1440) + 1440) % 1440; }
    function apriNuova(p) {
        finisciModifica();
        /* gia' pronta: gli ultimi 25 minuti. Chi segna un pomodoro a mano di solito l'ha appena fatto. */
        var o = new Date(), min = o.getHours() * 60 + o.getMinutes(), pt = window.pomoProgettoScelto ? window.pomoProgettoScelto() : null;
        ed = { id: 0, data: min < 25 ? L.piu(oggi, -1) : oggi, ini: mod(min - 25), dur: 25, giorni: null, scheda: 'ore', ultimi: !p,
               prog: ctx.progetto || (F.prog > 0 ? F.prog : 0) || (C && C.prog && C.prog.id > 0 ? C.prog.id : 0) || (ctx.cfg.scope !== 'project' && pt && pt.id > 0 && P[pt.id] ? pt.id : 0) };
        ed.dalTimer = !!(pt && pt.id === ed.prog && !ctx.progetto && F.prog !== ed.prog);
        if (p) {
            ed.data = p.data;
            if (p.ini !== undefined) { ed.ini = p.ini; ed.dur = p.dur; }
            else if (p.data !== oggi) ed.ini = 540;
        }
        foglioEd();
    }
    function foglioEd() {
        var e = ed, nuova = !e.id, molti = !!e.giorni;
        var testa = nuova ? cima(T('comune.annulla'), function () { chiudiFoglio(); }, '', '', '', aggiungi) : cima(T('pomodoro.storico_ripristina'), ripristina, T('pomodoro.st_modifica_1'), '', T('pomodoro.storico_fatto'), function () { finisciModifica(); chiudiFoglio(); });
        var schede = molti ? null : h('div', 'ph-schede');
        if (schede) [['ore', 'st_orari'], ['giorno', 'st_sul_giorno']].forEach(function (s) { schede.append(tasto(e.scheda === s[0] ? 'on' : '', function () { e.scheda = s[0]; foglioEd(); }, T('pomodoro.' + s[1]))); });
        var grande = h('b', 'ph-dur'), sul = !molti && e.scheda === 'giorno';
        var dur = h('div', 'ph-dur-r' + (sul ? ' piccola' : ''), tasto('ph-cinque', function () { e.dur = Math.max(1, e.dur <= 5 ? 1 : e.dur - 5); cambiata(); }, '−5'), grande, tasto('ph-cinque', function () { e.dur = Math.min(1439, e.dur === 1 ? 5 : e.dur + 5); cambiata(); }, '+5'));
        var ci = h('input', ''), cf = h('input', '');
        ci.type = cf.type = 'time'; ci.setAttribute('aria-label', T('pomodoro.storico_inizio')); cf.setAttribute('aria-label', T('pomodoro.storico_fine'));
        /* come in un calendario: l'inizio sposta tutto, la fine cambia la durata; una fine
           prima dell'inizio vuol dire che si e' spostata tutta (oltre dieci ore non e' una sessione) */
        ci.addEventListener('input', function () { if (!ci.value) return; e.ini = L.minuti(ci.value); cambiata(ci); });
        cf.addEventListener('input', function () { if (!cf.value) return; var d = mod(L.minuti(cf.value) - e.ini); if (d > 600) e.ini = mod(L.minuti(cf.value) - e.dur); else if (d) e.dur = d; cambiata(cf); });
        var orari = sul ? null : h('div', 'ph-orari', h('label', '', h('small', '', T('pomodoro.storico_inizio')), ci), ic('freccia'), h('label', '', h('small', '', T('pomodoro.storico_fine')), cf));
        var tela = sul ? linea(e, function () { cambiata(null, true); }) : null;

        var gg = h('b', ''), ggs = h('small', ''), cd = h('input', '');
        cd.type = 'date'; cd.max = oggi; cd.setAttribute('aria-label', T('comune.data'));
        cd.addEventListener('change', function () { if (cd.value && cd.value <= oggi) { e.data = cd.value; cambiata(); if (sul) foglioEd(); } });
        cd.addEventListener('click', function () { try { cd.showPicker(); } catch (x) { /* si apre da solo */ } });
        function passo(n) { return icona(n < 0 ? 'sx' : 'dx', T(n < 0 ? 'pomodoro.st_giorno_prima' : 'pomodoro.st_giorno_dopo'), function () { e.data = L.piu(e.data, n); cambiata(); if (sul) foglioEd(); }, 'ph-nudo'); }
        var dopo = passo(1), box = molti ? null : h('div', 'ph-giorno-box', passo(-1), h('label', '', gg, ggs, cd), dopo);
        var piuGiorni = nuova ? tasto('ph-testo blu ph-centro', function () { if (molti) { e.data = e.giorni.slice().sort().pop() || oggi; e.giorni = null; } else { e.giorni = [e.data]; calMese = L.primoMese(e.data); } foglioEd(); }, T(molti ? 'pomodoro.st_un_giorno' : 'pomodoro.st_piu_giorni')) : null;
        var cal = molti ? calendario(function (g) { var i = e.giorni.indexOf(g); if (i >= 0) e.giorni.splice(i, 1); else e.giorni.push(g); foglioEd(); }, function (g) { return e.giorni.indexOf(g) >= 0 ? 'on' : ''; }, foglioEd) : null;
        var avvisi = h('div', 'ph-avvisi'), prog = h('div', 'ph-f-progetto');
        var via = nuova ? null : tasto('ph-testo rosso ph-centro ph-elimina', function () { elimina([e.id], function () { clearTimeout(timer); timer = null; chiudiFoglio(); disegna(); }); }, T('comune.elimina'));
        apriFoglio([testa, schede, dur, orari, tela, box, cal, avvisi, piuGiorni, prog, via], nuova ? '' : 'mod', disegna);
        ed = e;                                             // apriFoglio non la tocca, ma chiudiFoglio si'
        e.aggiorna = function (tieni) {
            grande.textContent = L.durata(e.dur * 60).replace(/ 0m$/, '');
            if (ci !== tieni) ci.value = L.ora(e.ini);
            if (cf !== tieni) cf.value = L.ora(e.ini + e.dur);
            var q = quando(e.data);
            gg.textContent = q || maiuscola(data(e.data, { weekday: 'long' }));
            ggs.textContent = q ? giornoLungo(e.data) : +e.data.slice(8) + ' ' + data(e.data, { month: 'long' }) + (altroAnno(e.data) ? ' ' + e.data.slice(0, 4) : '');
            cd.value = e.data; dopo.disabled = e.data >= oggi;
            avvisi.textContent = '';
            if (molti) e.giorni.slice().sort().forEach(function (g) {
                var x = L.accavalla(S, g, e.ini, e.dur, 0);
                if (x) avvisi.append(h('div', '', punto('#FF9F0A'), h('span', '', T('pomodoro.st_accavalla', { giorno: maiuscola(data(g, { weekday: 'short' }).replace('.', '')) + ' ' + +g.slice(8), nome: nome(x.p), ore: ore(x) })), tasto('ph-testo blu', function () { e.giorni.splice(e.giorni.indexOf(g), 1); foglioEd(); }, T('pomodoro.st_salta'))));
            });
            progetti(prog, e.prog, e.dalTimer && !e.id ? T('pomodoro.st_dal_timer') : sopra(e.prog), function (id) { e.prog = id; e.dalTimer = false; cambiata(); });
            var tt = testa.querySelector('b'), ts = testa.querySelector('.ph-f-sotto'), dx = testa.lastChild.firstChild, sx = testa.firstChild.firstChild;
            if (nuova) {
                var n = molti ? e.giorni.length : 1;
                tt.textContent = molti && n !== 1 ? T('pomodoro.st_su_n_giorni', { n: n }) : T('pomodoro.st_nuova');
                ts.textContent = molti ? (n ? nSess(n) + ' · ' + L.durata(n * e.dur * 60) : T('pomodoro.st_tocca_giorni')) : sul ? T('pomodoro.st_trascina') : e.ultimi ? T('pomodoro.st_ultimi25') : '';
                dx.textContent = n > 1 ? T('pomodoro.st_aggiungi_n', { n: n }) : T('pomodoro.st_aggiungi');
                dx.disabled = !n;
            } else { ts.textContent = e.stato || T('pomodoro.storico_salva_da_solo'); ts.classList.toggle('ok', !!e.ok); sx.disabled = !e.scritta; }
        };
        e.aggiorna();
    }
    /* i progetti a portata di dito: quello scelto e gli ultimi usati */
    function progetti(box, ora, sotto, fa) {
        box.textContent = '';
        var ids = ora ? [ora] : [];
        for (var i = 0; i < S.length && ids.length < 3; i++) if (S[i].p && P[S[i].p] && ids.indexOf(S[i].p) < 0) ids.push(S[i].p);
        if (box._ids && box._ids.indexOf(ora) >= 0) ids = box._ids; else box._ids = ids;       // toccandone uno non si rimescolano
        var r = h('div', 'ph-pills');
        ids.forEach(function (p) { var b = tasto(p === ora ? 'on' : '', function () { fa(p === ora ? 0 : p); }, punto(colore(p)), h('span', '', nome(p))); b.style.setProperty('--c', colore(p)); b.setAttribute('aria-pressed', p === ora ? 'true' : 'false'); r.append(b); });
        r.append(tasto('altri', function () { scegliProgetto(ora, '', fa); }, T('pomodoro.st_altri_prog')));
        box.append(h('div', 'ph-pills-t', h('small', '', T('pomodoro.storico_progetto')), h('small', '', ora ? sotto : T('pomodoro.storico_nessun_progetto'))), r);
    }

    /* La giornata su cui trascinare: il blocco si sposta, i due bordi si tirano. Cinque minuti alla volta. */
    function linea(e, mossa) {
        var PX = 66 / 60, box = h('div', 'ph-linea'), tela = h('div', 'ph-linea-t');
        for (var o = 0; o <= 24; o++) { var l = h('div', 'ph-ora', L.due(o % 24) + ':00'); l.style.top = o * 66 + 'px'; tela.append(l); }
        S.forEach(function (x) {
            if (L.giorno(x) !== e.data || x.id === e.id) return;
            var b = h('div', 'ph-ombra', nome(x.p)), a = L.minuti(x.s.slice(11));
            b.style.cssText = 'top:' + (a * PX + 8) + 'px;height:' + Math.max(14, x.sec / 60 * PX) + 'px;--c:' + colore(x.p);
            tela.append(b);
        });
        var t1 = h('b', ''), t2 = h('span', ''), blocco = h('div', 'ph-mobile', h('i', 'su'), t1, t2, h('i', 'giu'));
        function posa() {
            blocco.style.cssText = 'top:' + (e.ini * PX + 8) + 'px;height:' + Math.max(18, e.dur * PX) + 'px;--c:' + colore(e.prog);
            blocco.classList.toggle('basso', e.dur * PX < 34);
            t1.textContent = nome(e.prog); t2.textContent = L.ora(e.ini) + ' – ' + L.ora(e.ini + e.dur);
        }
        e.posa = posa; posa();
        blocco.addEventListener('pointerdown', function (ev) {
            ev.preventDefault();
            var y0 = ev.clientY, s0 = box.scrollTop, a = e.ini, d = e.dur, come = ev.target.className === 'su' ? 1 : ev.target.className === 'giu' ? 2 : 0;
            blocco.setPointerCapture(ev.pointerId);
            blocco.classList.add('presa');
            function muovi(m) {
                var r = box.getBoundingClientRect();
                if (m.clientY > r.bottom - 26) box.scrollTop += 7; else if (m.clientY < r.top + 26) box.scrollTop -= 7;
                var dm = Math.round((m.clientY - y0 + box.scrollTop - s0) / PX / 5) * 5, i = e.ini, k = e.dur;
                if (come === 0) e.ini = Math.min(1440 - Math.min(d, 1435), Math.max(0, Math.round((a + dm) / 5) * 5));
                else if (come === 1) { e.ini = Math.min(a + d - 5, Math.max(0, Math.round((a + dm) / 5) * 5)); e.dur = a + d - e.ini; }
                else e.dur = Math.min(1440 - a, Math.max(5, Math.round((a + d + dm) / 5) * 5 - a));
                if (i !== e.ini || k !== e.dur) { buzz(3); posa(); e.aggiorna(); }
            }
            function lascia() {
                blocco.removeEventListener('pointermove', muovi); blocco.removeEventListener('pointerup', lascia); blocco.removeEventListener('pointercancel', lascia);
                blocco.classList.remove('presa');
                if (e.ini !== a || e.dur !== d) mossa();
            }
            blocco.addEventListener('pointermove', muovi); blocco.addEventListener('pointerup', lascia); blocco.addEventListener('pointercancel', lascia);
        });
        tela.append(blocco);
        box.append(tela);
        setTimeout(function () { box.scrollTop = Math.max(0, (e.ini + e.dur / 2) * PX - box.clientHeight / 2); }, 0);
        return box;
    }

    function cambiata(tieni) {
        ed.ultimi = false;
        ed.aggiorna(tieni);
        if (ed.posa) ed.posa();
        if (!ed.id) return;
        var e = ed;
        clearTimeout(timer);
        timer = setTimeout(function () { timer = null; salva(e, valori(e)); }, 600);
    }
    function stato(e, tx, ok) { e.stato = tx; e.ok = ok; if (ed === e && e.aggiorna) { var t = document.querySelector('#phFoglio .ph-f-sotto'); t.textContent = tx; t.classList.toggle('ok', !!ok); document.querySelector('#phFoglio .ph-lato button').disabled = !e.scritta; } }
    function adesso() { var o = new Date(); return T('pomodoro.storico_salvato_alle', { ora: L.due(o.getHours()) + ':' + L.due(o.getMinutes()) + ':' + L.due(o.getSeconds()) }); }
    /* una scrittura per volta: quella che arriva mentre un'altra e' in volo aspetta, e vale l'ultima */
    function inVolo(fa) {
        if (volo) { attesa = fa; return; }
        volo = fa().catch(function (x) { toast(x.message); }).then(function () { volo = null; var a = attesa; attesa = null; if (a) inVolo(a); });
    }
    function salva(e, v) {
        /* il confronto si fa quando tocca a lei: la scrittura prima puo' averlo cambiato */
        function diversi() { var o = e.salvato; return { orari: v.data !== o.data || v.ini !== o.ini || v.dur !== o.dur, prog: v.prog !== o.prog }; }
        var q = diversi();
        if (!volo && !q.orari && !q.prog) return;
        stato(e, T('comune.salvo'));
        inVolo(function () {
            var d = diversi();
            if (!d.orari && !d.prog) { stato(e, adesso(), true); return Promise.resolve(); }
            var c = { id: e.id, data: v.data, ora_inizio: L.ora(v.ini), ora_fine: L.ora(v.ini + v.dur), project_id: v.prog };
            if (!d.orari) c.solo_progetto = 1;
            if (!e.scritta) c.prima = 1;
            return posta('manual_update', c).then(function (r) { e.salvato = v; e.scritta = true; accogli(r.sessioni); stato(e, adesso(), true); if (!ed) disegna(); }, function (x) { stato(e, x.message); throw x; });
        });
    }
    function ripristina() {
        var e = ed;
        if (!e || !e.scritta) return;
        clearTimeout(timer); timer = null; attesa = null;
        buzz(8);
        inVolo(function () {
            return posta('edit_reset', { id: e.id }).then(function (d) {
                accogli(d.sessioni);
                Object.assign(e, e.prima); e.salvato = e.prima; e.scritta = false;
                e.stato = T('pomodoro.storico_ripristinata'); e.ok = true;
                if (ed === e) foglioEd(); else disegna();
            });
        });
    }
    /* si chiude (o si passa ad altro) con una modifica appena fatta: si scrive adesso */
    function finisciModifica() {
        if (!timer) return;
        clearTimeout(timer); timer = null;
        if (ed && ed.id) salva(ed, valori(ed)); else if (ins) scriviInsieme(ins);
    }
    function aggiungi() {
        var e = ed;
        if (e.parte) return;
        e.parte = true;
        posta('manual_insert', { data: (e.giorni || [e.data]).join(','), ora_inizio: L.ora(e.ini), ora_fine: L.ora(e.ini + e.dur), project_id: e.prog }).then(function (d) {
            accogli(d.sessioni);
            toast(d.sessioni.length > 1 ? T('pomodoro.st_aggiunte_n', { n: d.sessioni.length }) : T('pomodoro.storico_sessione_aggiunta'));
            if (!e.giorni) { giornoVisto = e.data; settVista = L.lunedi(e.data); meseVisto = L.primoMese(e.data); }
            chiudiFoglio();
        }).catch(function (x) { e.parte = false; toast(x.message); });
    }

    /* ---------------- tante insieme ----------------
       ins = { ids, prog (null = ognuna il suo), data (''), sposta, allunga, scritta } — sempre rispetto a com'erano */
    var ins = null;
    function apriInsieme(ids) { finisciModifica(); ins = { ids: ids, prog: null, data: '', sposta: 0, allunga: 0, scritta: false }; foglioInsieme(); }
    function foglioInsieme() {
        var m = ins, n = m.ids.length;
        function minuti(v) { return L.durata(Math.abs(v) * 60).replace(/ 0m$/, ''); }
        function rigaI(t, valore, fermo, dx, fa) { return h('div', 'ph-ins', h('small', '', t), fa ? tasto(fermo ? 'fermo' : '', fa, valore, ic('dx')) : h('span', fermo ? 'fermo' : '', valore), dx); }
        function cinque(k) { return h('span', 'ph-ins-5', tasto('ph-cinque', function () { m[k] -= 5; mossa(); }, '−5'), tasto('ph-cinque', function () { m[k] += 5; mossa(); }, '+5')); }
        function mossa() { foglioInsieme(); clearTimeout(timer); timer = setTimeout(function () { timer = null; scriviInsieme(m); }, 600); }
        var cd = h('input', '');
        cd.type = 'date'; cd.max = oggi; cd.value = m.data; cd.setAttribute('aria-label', T('comune.data'));
        cd.addEventListener('change', function () { if (!cd.value || cd.value <= oggi) { m.data = cd.value; mossa(); } });
        cd.addEventListener('click', function () { try { cd.showPicker(); } catch (x) { /* si apre da solo */ } });
        var giorno = h('div', 'ph-ins', h('small', '', T('comune.data')), h('label', m.data ? '' : 'fermo', m.data ? (quando(m.data) || giornoBreve(m.data)) : T('pomodoro.st_tiene_giorno'), ic('dx'), cd));
        var vProg = m.prog === null ? T('pomodoro.st_tiene_prog') : h('span', 'ph-ins-p', punto(colore(m.prog)), h('b', '', nome(m.prog)), h('small', '', sopra(m.prog)));
        var righe = S.filter(function (x) { return m.ids.indexOf(x.id) >= 0; }), ora = h('div', 'ph-ins-ora', h('small', '', T('pomodoro.st_come_sono')));
        righe.slice(0, 30).forEach(function (x) { ora.append(h('div', '', h('small', '', maiuscola(data(L.giorno(x), { weekday: 'short' }).replace('.', '')) + ' ' + +x.s.slice(8, 10)), h('b', '', nome(x.p)), h('span', '', ore(x)))); });
        if (righe.length > 30) ora.append(h('small', '', T('pomodoro.st_e_altre', { n: righe.length - 30 })));
        var testa = cima(T('pomodoro.storico_ripristina'), function () {
            if (!m.scritta) return;
            clearTimeout(timer); timer = null;
            m.prog = null; m.data = ''; m.sposta = 0; m.allunga = 0; m.zero = true;
            scriviInsieme(m); foglioInsieme();
        }, T('pomodoro.st_insieme', { n: n }), m.stato || T('pomodoro.storico_salva_da_solo'), T('pomodoro.storico_fatto'), function () { finisciModifica(); chiudiFoglio(); });
        testa.querySelector('.ph-lato button').disabled = !m.scritta;
        testa.querySelector('.ph-f-sotto').classList.toggle('ok', !!m.ok);
        apriFoglio([testa, rigaI(T('pomodoro.storico_progetto'), vProg, m.prog === null, null, function () { scegliProgetto(m.prog || 0, '', function (id) { m.prog = id; mossa(); }); }), giorno,
            rigaI(T('pomodoro.storico_inizio'), m.sposta ? T(m.sposta > 0 ? 'pomodoro.st_dopo' : 'pomodoro.st_prima', { dur: minuti(m.sposta) }) : T('pomodoro.st_tiene_ora'), !m.sposta, cinque('sposta')),
            rigaI(T('pomodoro.st_lunghezza'), m.allunga ? T(m.allunga > 0 ? 'pomodoro.st_piu_lunga' : 'pomodoro.st_piu_corta', { dur: minuti(m.allunga) }) : T('pomodoro.st_tiene_durata'), !m.allunga, cinque('allunga')),
            ora, tasto('ph-testo rosso ph-centro ph-elimina', function () { elimina(m.ids, function () { clearTimeout(timer); timer = null; scelta = null; chiudiFoglio(); }); }, T('pomodoro.st_elimina_n', { n: n }))], '', function () { scelta = null; testata(); disegna(); });
        ins = m;
    }
    function scriviInsieme(m) {
        var c = { ids: m.ids.join(','), data: m.data, sposta: m.sposta, allunga: m.allunga, project_id: m.prog === null ? '' : m.prog };
        if (!m.iniziata) c.prima = 1;
        m.iniziata = true;
        inVolo(function () {
            return posta('molti', c).then(function (d) {
                accogli(d.sessioni);
                m.scritta = !m.zero; m.stato = m.zero ? T('pomodoro.storico_ripristinata') : adesso(); m.ok = true; m.zero = false;
                if (ins === m) { var y = $('phFoglio').scrollTop; foglioInsieme(); $('phFoglio').scrollTop = y; } else disegna();
            });
        });
    }

    $('phOverlay').addEventListener('click', function (e) { if (e.target === this) window.closePomodoroStorico(); });
    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape' || !$('phOverlay').classList.contains('show') || document.querySelector('.ps-modal-overlay.ps-open')) return;
        if (!$('phVelo').hidden) { finisciModifica(); chiudiFoglio(); return; }
        if (scelta) { scelta = null; testata(); disegna(); return; }
        window.closePomodoroStorico();
    });
})();
