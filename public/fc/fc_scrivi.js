/* ============================================================================
   fc_scrivi.js — SCRIVERE LA RISPOSTA invece di toccarla per vederla
   (20/12/2026, chiesto da Nico)

   Con l'interruttore «Scrivi la risposta» acceso (ingranaggio della partita,
   salvato in questo browser: localStorage fcv_scrivi), al posto del velo
   «Tocca per rivelare» c'e' un campo. «Controlla» (o Invio) confronta quello
   che hai scritto con la risposta, con larghezza:
     - maiuscole, accenti e punteggiatura non contano;
     - una risposta con piu' forme («dare, regalare» o «colour / color») vale
       per ognuna;
     - un errore di battitura (una lettera in piu', in meno, cambiata, o due
       scambiate) vale come giusta: nessuno sotto le 5 lettere, uno fino a 8,
       due oltre («Quasi! E' receive: conta come giusta»).
   Poi la risposta si apre e il voto suggerito (giusta o sbagliata) si
   illumina: Invio lo conferma, ma si puo' sempre toccare l'altro.
   Vuoto e Invio (o «Non lo so»): si apre la risposta, come prima.

   Solo per risposte brevi e di solo testo (fino a 60 caratteri, niente
   immagini, formule o piu' righe): una risposta di studio lunga resta col
   velo. Gemello di typedCheck() nell'app (src/features/flashcards/typed.ts).
   ============================================================================ */
(function () {
    'use strict';
    var CHIAVE = 'fcv_scrivi';
    var MAX = 60;

    function acceso() { try { return localStorage.getItem(CHIAVE) === '1'; } catch (e) { return false; } }
    function tr(k, p) { var v = (typeof T === 'function') ? T(k, p) : ''; return (v && v.indexOf('<<') !== 0) ? v : k; }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    /* ---------------- il confronto ---------------- */
    function normale(s) {
        return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[’'`´]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    }
    /* errori di battitura: una lettera in piu', in meno, cambiata o due lettere
       scambiate («recieve» per «receive») valgono uno ciascuno */
    function distanza(a, b) {
        if (a === b) return 0;
        var m = a.length, n = b.length, d = [], i, j;
        for (i = 0; i <= m; i++) { d[i] = [i]; }
        for (j = 0; j <= n; j++) d[0][j] = j;
        for (i = 1; i <= m; i++) {
            for (j = 1; j <= n; j++) {
                var costo = a[i - 1] === b[j - 1] ? 0 : 1;
                d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + costo);
                if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
            }
        }
        return d[m][n];
    }
    function tolleranza(n) { return n <= 4 ? 0 : (n <= 8 ? 1 : 2); }
    /** 'giusta' | 'quasi' | 'no', e la forma della risposta piu' vicina a quella scritta. */
    function controlla(scritta, risposta) {
        var s = normale(scritta);
        var forme = String(risposta).split(/[,;\/]|\s+\|\s+/).map(function (f) { return f.trim(); }).filter(Boolean);
        if (forme.length > 1) forme.unshift(String(risposta).trim());
        var meglio = { esito: 'no', forma: forme[0] || String(risposta), d: Infinity };
        forme.forEach(function (f) {
            var n = normale(f);
            if (!n) return;
            var d = distanza(s, n);
            if (d < meglio.d) meglio = { esito: d === 0 ? 'giusta' : (d <= tolleranza(n.length) ? 'quasi' : 'no'), forma: f, d: d };
        });
        return meglio;
    }
    window.fcScriviControlla = controlla;   // per le prove

    /* ---------------- la carta ---------------- */
    function testoRisposta(ans) {
        var el = ans && ans.querySelector('.raw-text');
        if (!el || ans.querySelector('img, audio')) return null;
        var raw = String(el.getAttribute('data-raw') || '');
        if (/\$|\n|\\\(|\\\[/.test(raw)) return null;   // formule o piu' righe
        var d = document.createElement('div'); d.innerHTML = raw;
        var t = (d.textContent || '').replace(/\s+/g, ' ').trim();
        return t && t.length <= MAX ? t : null;
    }

    function prepara(btn) {
        if (btn.getAttribute('data-scrivi') === '1') return;
        var idx = (btn.id || '').replace('btn-show-', '');
        var ans = document.getElementById('ans-section-' + idx);
        var risposta = testoRisposta(ans);
        if (!risposta) return;
        btn.setAttribute('data-scrivi', '1');
        var form = document.createElement('form');
        form.className = 'fcs-scrivi';
        form.setAttribute('autocomplete', 'off');
        form.innerHTML = '<input type="text" class="fcs-scrivi-in" enterkeyhint="done" autocapitalize="off" autocorrect="off" spellcheck="false"'
            + ' placeholder="' + esc(tr('fcv.scr_ph')) + '" aria-label="' + esc(tr('fcv.scr_titolo')) + '">'
            + '<button type="submit" class="fcs-scrivi-ok">' + esc(tr('fcv.scr_controlla')) + '</button>'
            + '<button type="button" class="fcs-scrivi-nonso">' + esc(tr('fcv.scr_non_so')) + '</button>'
            + '<p class="fcs-scrivi-esito" aria-live="polite" hidden></p>';
        btn.parentNode.insertBefore(form, btn);
        btn.hidden = true;
        var campo = form.querySelector('.fcs-scrivi-in');
        var esito = form.querySelector('.fcs-scrivi-esito');
        var card = btn.closest('.card-box');
        var suggerito = null;

        function apri() { if (typeof window.revealCard === 'function') window.revealCard(idx); else btn.click(); }
        form.querySelector('.fcs-scrivi-nonso').addEventListener('click', function () { form.classList.add('is-fatto'); campo.disabled = true; apri(); });
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            if (suggerito) { suggerito.click(); return; }   // secondo Invio: conferma il voto suggerito
            var v = campo.value.trim();
            if (!v) { form.classList.add('is-fatto'); campo.disabled = true; apri(); return; }
            var r = controlla(v, risposta);
            var ok = r.esito !== 'no';
            esito.hidden = false;
            esito.className = 'fcs-scrivi-esito ' + (ok ? 'is-ok' : 'is-no');
            esito.innerHTML = r.esito === 'giusta' ? esc(tr('fcv.scr_giusta'))
                : esc(tr(ok ? 'fcv.scr_quasi' : 'fcv.scr_no', { r: '\u0001' })).replace('\u0001', '<b>' + esc(r.forma) + '</b>');
            esito.insertAdjacentHTML('beforeend', ' <small>' + esc(tr('fcv.scr_invio')) + '</small>');
            form.classList.add('is-fatto', ok ? 'is-ok' : 'is-no');
            campo.readOnly = true;
            apri();
            suggerito = card ? card.querySelector(ok ? '.gc-correct' : '.gc-wrong') : null;
            if (card) {
                card.querySelectorAll('.gc-correct, .gc-wrong').forEach(function (b) { b.classList.remove('fcs-suggerito'); });
                if (suggerito) suggerito.classList.add('fcs-suggerito');
            }
            try { if (navigator.vibrate) navigator.vibrate(ok ? 10 : [12, 50, 12]); } catch (err) {}
            // il campo resta con il cursore (in sola lettura): Invio conferma il voto suggerito
            if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) { try { campo.focus({ preventScroll: true }); } catch (err) {} }
            else campo.blur();
        });
        /* la carta di adesso: il campo prende il cursore (sul telefono apre la tastiera solo se si tocca) */
        if (!btn.closest('.anteprima-card') && window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
            setTimeout(function () { try { campo.focus({ preventScroll: true }); } catch (e) {} }, 60);
        }
    }

    function togli(dove) {
        (dove || document).querySelectorAll('.fcs-scrivi').forEach(function (f) {
            var btn = f.nextElementSibling;
            if (btn && btn.classList.contains('fcv-reveal')) { btn.hidden = false; btn.removeAttribute('data-scrivi'); }
            f.remove();
        });
    }
    function applica(dove) {
        if (!acceso()) { togli(dove); return; }
        (dove || document).querySelectorAll('button.fcv-reveal[id^="btn-show-"]').forEach(function (b) {
            if (b.style.display !== 'none') prepara(b);
        });
    }
    function segna() { document.querySelectorAll('.fcg-scrivi').forEach(function (sw) { sw.checked = acceso(); }); }

    /* RIPASSO: «Nascondi le carte giuste nella partita precedente» (stesso
       ingranaggio, salvato in questo browser: fcv_nascondi_giuste). Le carte
       ereditate (.res-precedente) spariscono con una classe sul body. */
    var CHIAVE_GIUSTE = 'fcv_nascondi_giuste';
    function nascondiGiuste() { try { return localStorage.getItem(CHIAVE_GIUSTE) === '1'; } catch (e) { return false; } }
    function applicaGiuste() {
        if (document.body) document.body.classList.toggle('fcv-nascondi-giuste', nascondiGiuste());
        document.querySelectorAll('.fcg-nascondi-giuste').forEach(function (sw) { sw.checked = nascondiGiuste(); });
    }
    document.addEventListener('change', function (e) {
        if (!e.target || !e.target.classList || !e.target.classList.contains('fcg-nascondi-giuste')) return;
        try { localStorage.setItem(CHIAVE_GIUSTE, e.target.checked ? '1' : '0'); } catch (err) {}
        applicaGiuste();
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applicaGiuste);
    else applicaGiuste();
    document.addEventListener('fcv-impostazioni', applicaGiuste);

    document.addEventListener('change', function (e) {
        if (!e.target || !e.target.classList || !e.target.classList.contains('fcg-scrivi')) return;
        try { localStorage.setItem(CHIAVE, e.target.checked ? '1' : '0'); } catch (err) {}
        segna(); applica();
    });
    document.addEventListener('fc-pagina', function (e) { applica(e.detail && e.detail.container); segna(); });
    document.addEventListener('fcv-impostazioni', segna);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { applica(); segna(); });
    else { applica(); segna(); }
    /* le pagine che arrivano dopo (precaricate, sostituite a ogni carta) */
    new MutationObserver(function (lista) {
        if (!acceso()) return;
        for (var i = 0; i < lista.length; i++) {
            for (var j = 0; j < lista[i].addedNodes.length; j++) {
                var n = lista[i].addedNodes[j];
                if (n.nodeType === 1 && n.querySelector && n.querySelector('button.fcv-reveal')) applica(n);
            }
        }
    }).observe(document.documentElement, { childList: true, subtree: true });
})();
