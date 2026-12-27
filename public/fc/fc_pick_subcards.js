/* fc_pick_subcards.js — «Scegli carte che hai già», nella sezione Sottocarte
 * del modulo di una carta (fc_card_edit.php).
 *
 * Si apre un elenco delle carte che si hanno, se ne toccano una o piu', e
 * diventano sottocarte di questa. L'unione e' la STESSA della pagina del mazzo
 * (fc_view.php, bulk_action=join): esempi, risposte date e preferiti seguono la
 * carta, e i controlli stanno in un posto solo.
 *
 * Senza ricerca si vedono le carte di questo mazzo (piu' quelle gia' scelte
 * altrove, che altrimenti sparirebbero appena si cancella la ricerca). Appena
 * si scrive si cerca in tutti i mazzi, questo per primo: due elenchi da
 * scegliere con un interruttore erano una domanda in piu' senza motivo.
 */
(function () {
    'use strict';

    var velo = document.getElementById('fcpVelo');
    if (!velo) return;

    var PASSO = 100;                 // righe disegnate per volta
    var lista = document.getElementById('fcpLista');
    var cerca = document.getElementById('fcpCerca');
    var ok = document.getElementById('fcpOk');
    var errore = document.getElementById('fcpErrore');
    var dati = null, scelte = [], mostra = PASSO, occupato = false;

    var SPUNTA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';

    function el(tag, classe, testo) {
        var e = document.createElement(tag);
        if (classe) e.className = classe;
        if (testo !== undefined) e.textContent = testo;
        return e;
    }

    /* Senza accenti e maiuscole. La lunghezza resta quella del testo di partenza
       (una lettera per una), cosi' il punto trovato vale anche per evidenziarlo. */
    function piega(s) {
        return Array.from(String(s || '')).map(function (c) {
            var p = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
            return p.length === c.length ? p : c.toLowerCase().slice(0, c.length);
        }).join('');
    }

    /* Il testo con le parole cercate segnate, come nella ricerca del mazzo. */
    function conSegno(classe, testo, parole) {
        var s = el('span', classe), piano = piega(testo), da = 0;
        if (!testo) { s.textContent = '—'; return s; }
        while (parole.length) {
            var qui = -1, lungo = 0;
            parole.forEach(function (p) {
                var i = piano.indexOf(p, da);
                if (i >= 0 && (qui < 0 || i < qui || (i === qui && p.length > lungo))) { qui = i; lungo = p.length; }
            });
            if (qui < 0) break;
            s.append(testo.slice(da, qui), el('mark', '', testo.slice(qui, qui + lungo)));
            da = qui + lungo;
        }
        s.append(testo.slice(da));
        return s;
    }

    /* Tutte le parole scritte, in qualunque ordine, fra davanti e dietro. */
    function trovate(parole) {
        return dati.carte.filter(function (c) {
            if (!parole.length) return c.m === dati.mazzo || scelte.indexOf(c.id) >= 0;
            var testo = piega(c.q + ' ' + c.a);
            return parole.every(function (p) { return testo.indexOf(p) >= 0; });
        });
    }

    function riga(c, parole) {
        var b = el('button', 'fcp-riga');
        b.type = 'button';
        b.dataset.id = c.id;
        b.setAttribute('role', 'checkbox');
        b.disabled = !!c.no;
        var sp = el('span', 'fcp-spunta');
        sp.innerHTML = SPUNTA;
        var testi = el('span', 'fc-figlio-testi');
        testi.append(conSegno('fc-figlio-q', c.q, parole), conSegno('fc-figlio-a', c.a, parole));
        b.append(sp, testi);
        if (c.no) b.append(el('span', 'fcp-motivo', T(c.no === 'madre' ? 'fc.mfc_scegli_ha_figlie' : 'fc.mfc_scegli_lunga')));
        segna(b);
        return b;
    }

    function segna(b) {
        var si = scelte.indexOf(+b.dataset.id) >= 0;
        b.classList.toggle('is-scelta', si);
        b.setAttribute('aria-checked', si ? 'true' : 'false');
    }

    function disegna() {
        if (!dati) return;
        var parole = piega(cerca.value).split(/\s+/).filter(Boolean);
        var tutte = trovate(parole), ultimo = null;
        lista.textContent = '';
        tutte.slice(0, mostra).forEach(function (c) {
            if (c.m !== ultimo) { lista.append(el('div', 'fcp-mazzo', dati.mazzi[c.m] || '')); ultimo = c.m; }
            lista.append(riga(c, parole));
        });
        if (!tutte.length) lista.append(el('p', 'fcp-vuoto', T(parole.length ? 'fc.vis_nessuna_carta' : 'fc.mfc_scegli_vuoto')));
        if (tutte.length > mostra) {
            var altre = el('button', 'fcp-altre', T('fc.res_carica_altre'));
            altre.type = 'button';
            altre.dataset.altre = '1';
            lista.append(altre);
        }
    }

    function tasto() {
        var n = scelte.length;
        ok.disabled = !n || occupato;
        ok.textContent = occupato ? '…' : T(n === 0 ? 'fc.mfc_scegli_ok_0' : n === 1 ? 'fc.mfc_scegli_ok_1' : 'fc.mfc_scegli_ok_n', { n: n });
    }

    function dici(msg) { errore.textContent = msg || ''; errore.hidden = !msg; }

    function apri() {
        dati = null; scelte = []; mostra = PASSO; occupato = false;
        cerca.value = '';
        dici('');
        lista.textContent = '';
        lista.append(el('p', 'fcp-vuoto', '…'));
        tasto();
        velo.hidden = false;
        if (window.nsScrollLock) window.nsScrollLock(true);
        fetch(velo.dataset.lista, { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) { return r.json(); })
            .then(function (d) {
                if (!d || !d.success) throw new Error('elenco');
                dati = d;
                disegna();
            })
            .catch(function () { lista.textContent = ''; dici(T('comune.errore_generico')); });
    }

    function chiudi() {
        if (velo.hidden || occupato) return;
        velo.hidden = true;
        if (window.nsScrollLock) window.nsScrollLock(false);
    }

    /* La sezione si riprende dal server: le sottocarte nate hanno un id nuovo.
       Si cambia solo lei, cosi' quello che si stava scrivendo resta dov'e'. */
    function ridisegnaSezione() {
        return fetch(window.location.href, { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) { return r.text(); })
            .then(function (html) {
                var nuova = new DOMParser().parseFromString(html, 'text/html').getElementById('fcFigli');
                var vecchia = document.getElementById('fcFigli');
                if (nuova && vecchia) vecchia.replaceWith(document.importNode(nuova, true));
            });
    }

    function unisci() {
        if (!scelte.length || occupato) return;
        occupato = true;
        dici('');
        tasto();
        var meta = document.querySelector('meta[name="csrf-token"]');
        var f = new FormData();
        f.append('csrf_token', meta ? meta.content : '');
        f.append('bulk_action', 'join');
        f.append('bulk_ajax', '1');
        f.append('father_id', velo.dataset.padre);
        scelte.forEach(function (id) { f.append('selected_ids[]', id); });
        fetch(velo.dataset.unisci, { method: 'POST', body: f, credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (d) {
                if (!d || !d.success || !d.nati || !d.nati.length) throw new Error('unione');
                /* Il mazzo sotto al popup e' cambiato: si aggiorna alla chiusura. */
                if (window.parent !== window) {
                    window.parent.postMessage({ source: 'fc-modifica-popup', type: 'cambiato', fc_id: +velo.dataset.padre, fc_tipo: 'parent' }, window.location.origin);
                }
                return ridisegnaSezione().then(function () { occupato = false; chiudi(); });
            })
            .catch(function () { occupato = false; tasto(); dici(T('comune.errore_generico')); });
    }

    document.addEventListener('click', function (e) {
        if (e.target.closest('[data-fcp-apri]')) { apri(); return; }
        if (e.target === velo || e.target.closest('[data-fcp-chiudi]')) chiudi();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') chiudi(); });
    lista.addEventListener('click', function (e) {
        if (e.target.closest('[data-altre]')) { mostra += PASSO; disegna(); return; }
        var b = e.target.closest('.fcp-riga');
        if (!b || b.disabled || occupato) return;
        var id = +b.dataset.id, qui = scelte.indexOf(id);
        if (qui >= 0) scelte.splice(qui, 1); else scelte.push(id);
        segna(b);
        tasto();
    });
    cerca.addEventListener('input', function () { mostra = PASSO; lista.scrollTop = 0; disegna(); });
    cerca.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); cerca.blur(); } });
    ok.addEventListener('click', unisci);
})();
