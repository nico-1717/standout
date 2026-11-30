/* =====================================================================
   STANDOUT — IL MERCATO: il JavaScript di tutte le pagine (public/market/*).
   La pagina dice chi e' con <body data-pagina="..."> e passa i dati iniziali in #mkDati.
   Le chiamate vanno a /api/v1/market/* (lib/market/market_api.php) con il cookie: il token CSRF delle
   scritture lo aggiunge standout_fetch.js. Nessun on*= nell'HTML (la CSP non li esegue): solo listener.
   ===================================================================== */
(function () {
    'use strict';

    var D = {};
    try { D = JSON.parse(document.getElementById('mkDati').textContent) || {}; } catch (e) { D = {}; }
    var BASE = D.base || '/';
    var LINGUE = D.lingue || {};
    var ICONE = D.icone || {};

    /* ============================== piccoli aiuti ============================== */

    function $(s, r) { return (r || document).querySelector(s); }
    function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
    function h(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function tr(k, p) { return typeof window.T === 'function' ? window.T('market.' + k, p) : k; }
    /** Con n = 1 si usa la chiave «_1» se esiste («1 card» e non «1 cards»). */
    function trn(k, n, p) {
        p = p || {}; p.n = num(n);
        if (Number(n) === 1) { var u = tr(k + '_1', p); if (u.indexOf('<<') !== 0) return u; }
        return tr(k, p);
    }
    function trc(k, p) { return typeof window.T === 'function' ? window.T('comune.' + k, p) : k; }
    function num(n) { try { return Number(n || 0).toLocaleString(D.ui === 'en' ? 'en-GB' : 'it-IT'); } catch (e) { return String(n); } }
    function peso(b) {
        b = Number(b || 0);
        if (b < 1024 * 1024) return Math.max(1, Math.round(b / 1024)) + ' KB';
        return (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + ' MB';
    }
    function quando(iso) {
        if (!iso) return '';
        var d = new Date(String(iso).replace(' ', 'T'));
        if (isNaN(d)) return '';
        var giorni = Math.floor((Date.now() - d.getTime()) / 86400000);
        if (giorni <= 0) return tr('oggi');
        if (giorni === 1) return tr('ieri');
        if (giorni < 30) return tr('giorni_fa', { n: giorni });
        try { return d.toLocaleDateString(D.ui === 'en' ? 'en-GB' : 'it-IT', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; }
    }
    function lingua(c) { return LINGUE[c] ? LINGUE[c].n : (c || ''); }
    function bandiera(c) { return LINGUE[c] ? LINGUE[c].f : ''; }

    var SVG = {
        cerca: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
        cuore: '<path d="M19.5 12.6 12 20l-7.5-7.4A4.6 4.6 0 0 1 12 6.6a4.6 4.6 0 0 1 7.5 6Z"/>',
        stella: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>',
        carte: '<rect x="7" y="3" width="13" height="16" rx="2.4"/><path d="M4 7.2V19a2 2 0 0 0 2 2h9.6"/>',
        giu: '<path d="M12 4v12"/><path d="m7 11 5 5 5-5"/><path d="M5 20h14"/>',
        appunti: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
        laurea: '<path d="M22 10 12 5 2 10l10 5 10-5Z"/><path d="M6 12.2V17c3 2.7 9 2.7 12 0v-4.8"/>',
        filtri: '<path d="M4 6h16"/><path d="M7 12h10"/><path d="M10 18h4"/>',
        tutti: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
        globo: '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c2.6 2.8 3.9 6 3.9 9.5s-1.3 6.7-3.9 9.5c-2.6-2.8-3.9-6-3.9-9.5s1.3-6.7 3.9-9.5Z"/>',
        spunta: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
        info: '<circle cx="12" cy="12" r="9.5"/><path d="M12 11v6M12 7.5v.5"/>',
        piu: '<path d="M12 5v14M5 12h14"/>',
        aggiorna: '<path d="M20 11a8 8 0 0 0-14.9-3.5L3 10"/><path d="M3 4v6h6"/><path d="M4 13a8 8 0 0 0 14.9 3.5L21 14"/><path d="M21 20v-6h-6"/>',
        apri: '<path d="M7 17 17 7"/><path d="M8 7h9v9"/>',
        occhio: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
        matita: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
        persona: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
        lucchetto: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
        bandiera: '<path d="M5 21V4"/><path d="M5 4h12l-2 4 2 4H5"/>',
        link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
        cestino: '<path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3"/>',
        immagine: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
        x: '<path d="M18 6 6 18M6 6l12 12"/>'
    };
    function ic(n, extra) {
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (extra && extra.sw || 2.1) +
            '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (extra && extra.fill ? ' fill="currentColor"' : '') + '>' + (SVG[n] || '') + '</svg>';
    }
    function icMazzo(chiave, sw) {
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (sw || 2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            (ICONE[chiave] || ICONE.cartella || '') + '</svg>';
    }
    function stelle(media, n) {
        var out = '<span class="mk-stelle" aria-label="' + h(tr('stelle_aria', { n: media || 0 })) + '">';
        for (var i = 1; i <= (n || 5); i++) {
            out += '<svg viewBox="0 0 24 24" class="' + (media >= i - 0.25 ? '' : 'is-vuota') + '" fill="currentColor" aria-hidden="true">' + SVG.stella + '</svg>';
        }
        return out + '</span>';
    }

    var toastT = null;
    function toast(msg) {
        var t = $('#mkToast');
        if (!t) return;
        t.textContent = msg;
        t.classList.add('is-on');
        clearTimeout(toastT);
        toastT = setTimeout(function () { t.classList.remove('is-on'); }, 2600);
    }

    /** Una chiamata all'API del Mercato. Rifiuta con {code, field, reason, status}. */
    function api(percorso, opz) {
        opz = opz || {};
        var init = { method: opz.method || 'GET', credentials: 'same-origin', headers: { 'Accept': 'application/json' } };
        if (opz.form) init.body = opz.form;
        else if (opz.body !== undefined) { init.body = JSON.stringify(opz.body); init.headers['Content-Type'] = 'application/json'; }
        return fetch(BASE + 'api/v1/market/' + percorso, init).then(function (r) {
            return r.json().catch(function () { return { ok: false, code: 'server_error' }; }).then(function (j) {
                if (!j || j.ok !== true) {
                    var e = new Error((j && j.error) || 'error');
                    e.code = j && j.code; e.field = j && j.field; e.reason = j && j.reason; e.status = r.status;
                    throw e;
                }
                return j;
            });
        });
    }
    function errore(e) {
        var k = { rate_limited: 'err_troppe', forbidden: 'err_permesso', not_found: 'err_non_trovato', validation: 'err_dati' }[e && e.code] || 'err_rete';
        if (e && e.reason === 'blocked') k = 'err_bloccato';
        if (e && e.reason === 'payment_required') k = 'err_pagamento';
        if (e && e.reason === 'own') k = 'err_tuo';
        if (e && e.reason === 'market_not_ready') k = 'non_pronto_tit';
        return tr(k);
    }
    function carica(btn, si) { if (btn) { btn.classList.toggle('is-carica', !!si); btn.disabled = !!si; } }

    /* ---------- i fogli che salgono dal basso ---------- */
    function apriFoglio(el) {
        if (!el) return;
        el.classList.add('is-open'); el.setAttribute('aria-hidden', 'false');
        document.documentElement.style.overflow = 'hidden';
    }
    function chiudiFoglio(el) {
        if (!el) return;
        el.classList.remove('is-open'); el.setAttribute('aria-hidden', 'true');
        document.documentElement.style.overflow = '';
    }
    document.addEventListener('click', function (e) {
        var x = e.target.closest('[data-chiudi]');
        if (x) { chiudiFoglio(x.closest('.mk-velo')); return; }
        if (e.target.classList && e.target.classList.contains('mk-velo')) chiudiFoglio(e.target);
    });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') $$('.mk-velo.is-open').forEach(chiudiFoglio);
    });

    /* ============================== la copertina e la carta ============================== */

    function etichettaTipo(l) {
        if (l.kind === 'notes') return ic('appunti') + h(tr('tipo_appunti'));
        if (l.deck_type === 'vocab' && l.learn_lang) return '<img src="' + h(bandiera(l.learn_lang)) + '" alt="">' + h(LINGUE[l.learn_lang] ? LINGUE[l.learn_lang].b : l.learn_lang);
        return ic('carte') + h(tr('tipo_mazzo'));
    }

    /** La copertina: l'immagine scelta, oppure disegnata (il colore del mazzo, il ventaglio di carte e l'icona). */
    function copertina(l, opz) {
        opz = opz || {};
        var c = (l.cover && l.cover.color) || '#5856D6';
        var dentro = '';
        var cls = 'mk-cop';
        if (l.cover && l.cover.url) {
            dentro = '<img class="mk-cop-img" src="' + h(l.cover.url) + '" alt="" loading="lazy">';
        } else if (l.kind === 'notes') {
            cls += ' is-appunti';
            dentro = '<div class="mk-foglio"><i></i><i></i><i></i><i></i><i></i></div>';
        } else {
            cls += ' is-carte';
            dentro = '<span class="mk-cop-ic">' + icMazzo(l.cover && l.cover.icon, 1.9) + '</span>';
        }
        var badge = opz.senzaBadge ? '' : '<span class="mk-cop-badge">' + etichettaTipo(l) + '</span>';
        var cuore = opz.cuore ? '<button type="button" class="mk-cuore' + (l.saved ? ' is-on' : '') + '" data-salva="' + h(l.code) + '" aria-pressed="' + (l.saved ? 'true' : 'false') + '" aria-label="' + h(tr('salva')) + '">' +
            '<svg viewBox="0 0 24 24" fill="' + (l.saved ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' + SVG.cuore + '</svg></button>' : '';
        var nota = '';
        if (opz.nota && l.update_available) nota = '<span class="mk-card-nota">' + ic('aggiorna', { sw: 2.6 }) + h(tr('nuova_versione_breve')) + '</span>';
        else if (opz.nota && l.obtained) nota = '<span class="mk-card-nota" style="background:var(--green)">' + ic('spunta', { sw: 3 }) + h(tr('in_libreria')) + '</span>';
        return '<div class="' + cls + '" style="--c:' + h(c) + '">' + dentro + badge + cuore + nota + '</div>';
    }

    function prezzo(l) {
        return l.price_cents > 0 ? (l.price_cents / 100).toFixed(2) + ' ' + h(l.currency) : h(tr('gratis'));
    }

    function carta(l, i) {
        var meta = [];
        if (l.rating && l.rating.count) meta.push('<span><svg class="mk-stella" viewBox="0 0 24 24" fill="currentColor">' + SVG.stella + '</svg>' + String(l.rating.avg).replace('.', D.ui === 'en' ? '.' : ',') + ' <span style="color:var(--text-3)">(' + num(l.rating.count) + ')</span></span>');
        if (l.kind === 'notes') meta.push('<span>' + ic('appunti') + h(trn('pagine_n', (l.pages))) + '</span>');
        else meta.push('<span>' + ic('carte') + h(trn('carte_n', (l.cards))) + '</span>');
        if (l.gets) meta.push('<span>' + ic('giu') + num(l.gets) + '</span>');
        return '<article class="mk-card" data-apri="' + h(l.code) + '" tabindex="0" role="link" style="animation-delay:' + Math.min(i || 0, 12) * 0.035 + 's">' +
            copertina(l, { cuore: true, nota: true }) +
            '<div class="mk-card-corpo">' +
                '<div class="mk-card-tit">' + h(l.title) + '</div>' +
                '<div class="mk-card-aut">' + h(l.author ? tr('di_autore', { nome: l.author }) : tr('anonimo')) + (l.subject ? ' · ' + h(l.subject) : '') + '</div>' +
                '<div class="mk-card-meta">' + meta.join('') + '<span class="mk-prezzo">' + prezzo(l) + '</span></div>' +
            '</div></article>';
    }

    function urlScheda(code) { return BASE + 'market/listing.php?c=' + encodeURIComponent(code); }
    function urlMazzo(l, deckId, corso) {
        if (!deckId) return null;
        if (l.deck_type === 'vocab') return BASE + 'fc/fc_view.php?course=' + encodeURIComponent(corso || '') + '&category_id=' + deckId;
        return BASE + 'fc/fc_view.php?category_id=' + deckId;
    }
    function urlFile(code, scarica) { return BASE + 'api/v1/market/listings/' + encodeURIComponent(code) + '/file' + (scarica ? '?download=1' : ''); }

    /* aprire una carta, salvarla col cuore: valgono in tutte le pagine */
    document.addEventListener('click', function (e) {
        var s = e.target.closest('[data-salva]');
        if (s) {
            e.preventDefault(); e.stopPropagation();
            var on = !s.classList.contains('is-on');
            s.classList.toggle('is-on', on);
            s.setAttribute('aria-pressed', on ? 'true' : 'false');
            var p = s.querySelector('svg'); if (p) p.setAttribute('fill', on ? 'currentColor' : 'none');
            api('listings/' + s.getAttribute('data-salva') + '/save', { method: 'POST', body: { saved: on } })
                .then(function () { toast(tr(on ? 'salvato' : 'tolto_dai_salvati')); })
                .catch(function (err) { s.classList.toggle('is-on', !on); toast(errore(err)); });
            return;
        }
        var a = e.target.closest('[data-apri]');
        if (a) window.location.href = urlScheda(a.getAttribute('data-apri'));
    });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-apri]')) window.location.href = urlScheda(e.target.getAttribute('data-apri'));
    });

    function vuoto(icona, titolo, testo, azione) {
        return '<div class="mk-vuoto"><div class="mk-vuoto-ic">' + ic(icona) + '</div><h3>' + h(titolo) + '</h3><p>' + h(testo) + '</p>' + (azione || '') + '</div>';
    }
    function scheletri(n) {
        var o = '<div class="mk-griglia">';
        for (var i = 0; i < n; i++) o += '<div class="mk-sk"></div>';
        return o + '</div>';
    }

    /* ============================== IL NEGOZIO ============================== */

    function paginaNegozio() {
        var stato = { q: D.q || '', f: {}, offset: 0, items: [], total: 0, more: false, home: null };
        var CHIAVI = ['kind', 'type', 'learn', 'known', 'subject', 'school', 'media', 'min_cards', 'min_rating', 'sort'];
        Object.keys(D.filtri || {}).forEach(function (k) { if (D.filtri[k]) stato.f[k] = D.filtri[k]; });

        var vetrina = $('#mkVetrina'), ris = $('#mkRisultati'), chips = $('#mkChips');
        var inp = $('#mkQ'), box = $('#mkCerca'), sugg = $('#mkSugg');

        function attivi() {
            return CHIAVI.filter(function (k) { return k !== 'sort' && stato.f[k]; }).length;
        }
        function cercando() { return stato.q !== '' || attivi() > 0; }

        function scriviIndirizzo() {
            var p = new URLSearchParams();
            if (stato.q) p.set('q', stato.q);
            ['kind', 'learn', 'subject'].forEach(function (k) { if (stato.f[k]) p.set(k, stato.f[k]); });
            var s = p.toString();
            history.replaceState(null, '', window.location.pathname + (s ? '?' + s : ''));
        }

        function disegnaChips() {
            var materie = (stato.home && stato.home.subjects) || [];
            var lingue = (stato.home && stato.home.languages) || [];
            var tipo = stato.f.kind === 'notes' ? 'notes' : (stato.f.type || '');
            var o = '';
            [['', 'tutti', 'tutto'], ['study', 'laurea', 'tipo_studio'], ['vocab', 'globo', 'tipo_lingue'], ['notes', 'appunti', 'tipo_appunti']].forEach(function (c) {
                o += '<button type="button" class="mk-chip' + (tipo === c[0] ? ' is-on' : '') + '" data-tipo="' + c[0] + '">' + ic(c[1]) + h(tr(c[2])) + '</button>';
            });
            var n = attivi();
            o += '<button type="button" class="mk-chip mk-chip-filtri" id="mkApriFiltri">' + ic('filtri') + h(tr('filtri')) + (n ? '<b>' + n + '</b>' : '') + '</button>';
            materie.slice(0, 8).forEach(function (m) {
                o += '<button type="button" class="mk-chip' + (stato.f.subject === m.subject ? ' is-on' : '') + '" data-materia="' + h(m.subject) + '">' + h(m.subject) + ' <span class="mk-chip-n">' + m.n + '</span></button>';
            });
            lingue.slice(0, 6).forEach(function (l) {
                o += '<button type="button" class="mk-chip' + (stato.f.learn === l.learn ? ' is-on' : '') + '" data-lingua="' + h(l.learn) + '"><img src="' + h(bandiera(l.learn)) + '" alt="">' + h(lingua(l.learn)) + '</button>';
            });
            chips.innerHTML = o;
        }

        chips.addEventListener('click', function (e) {
            var b = e.target.closest('button');
            if (!b) return;
            if (b.id === 'mkApriFiltri') { disegnaFiltri(); apriFoglio($('#mkFiltri')); return; }
            if (b.hasAttribute('data-tipo')) {
                var t = b.getAttribute('data-tipo');
                delete stato.f.kind; delete stato.f.type;
                if (t === 'notes') stato.f.kind = 'notes';
                else if (t) stato.f.type = t;
            } else if (b.hasAttribute('data-materia')) {
                var m = b.getAttribute('data-materia');
                if (stato.f.subject === m) delete stato.f.subject; else stato.f.subject = m;
            } else if (b.hasAttribute('data-lingua')) {
                var lg = b.getAttribute('data-lingua');
                if (stato.f.learn === lg) delete stato.f.learn; else { stato.f.learn = lg; delete stato.f.kind; stato.f.type = 'vocab'; }
            }
            aggiorna();
        });

        /* ---------- la vetrina ---------- */
        function disegnaVetrina() {
            var H = stato.home;
            var o = '<div class="mk-invito"><div class="mk-invito-ic">' + ic('carte', { sw: 2 }) + '</div><div class="mk-invito-txt"><h2>' + h(tr('invito_tit')) + '</h2><p>' + h(tr('invito_testo')) + '</p></div>' +
                '<a class="mk-btn" href="sell.php">' + ic('piu', { sw: 2.6 }) + h(tr('offri_breve')) + '</a></div>';
            if (!H.total) {
                vetrina.innerHTML = o + vuoto('carte', tr('vuoto_negozio_tit'), tr('vuoto_negozio_testo'), '<a class="mk-btn" href="sell.php">' + h(tr('offri_primo')) + '</a>');
                return;
            }
            H.sections.forEach(function (s) {
                o += '<section class="mk-sez"><div class="mk-sez-tit"><div><h2>' + h(tr('sez_' + s.key)) + '</h2><p>' + h(tr('sez_' + s.key + '_sub')) + '</p></div>' +
                    (s.key === 'new' ? '<button type="button" class="mk-link" data-ordina="new">' + h(tr('vedi_tutti')) + '</button>' : '') +
                    (s.key === 'top_rated' ? '<button type="button" class="mk-link" data-ordina="rating">' + h(tr('vedi_tutti')) + '</button>' : '') +
                    (s.key === 'notes' ? '<button type="button" class="mk-link" data-tipoappunti="1">' + h(tr('vedi_tutti')) + '</button>' : '') +
                    '</div><div class="mk-caro">' + s.items.map(carta).join('') + '</div></section>';
            });
            if (H.subjects.length) {
                o += '<section class="mk-sez"><div class="mk-sez-tit"><div><h2>' + h(tr('sez_materie')) + '</h2></div></div><div class="mk-chips" style="flex-wrap:wrap;margin:0;padding:0">' +
                    H.subjects.map(function (m) { return '<button type="button" class="mk-chip" data-materia2="' + h(m.subject) + '">' + h(m.subject) + ' <span class="mk-chip-n">' + m.n + '</span></button>'; }).join('') + '</div></section>';
            }
            vetrina.innerHTML = o;
        }
        vetrina.addEventListener('click', function (e) {
            var b = e.target.closest('[data-ordina],[data-tipoappunti],[data-materia2]');
            if (!b) return;
            if (b.hasAttribute('data-ordina')) stato.f.sort = b.getAttribute('data-ordina');
            if (b.hasAttribute('data-tipoappunti')) { stato.f.kind = 'notes'; delete stato.f.type; }
            if (b.hasAttribute('data-materia2')) stato.f.subject = b.getAttribute('data-materia2');
            mostraTutti = true;
            aggiorna();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        var mostraTutti = false;

        /* ---------- i risultati ---------- */
        function disegnaRisultati(append) {
            var ordini = ['relevance', 'popular', 'new', 'rating', 'cards'];
            var sel = stato.f.sort || (stato.q ? 'relevance' : 'popular');
            var testa = '<div class="mk-ris-testa"><b>' + h(trn('risultati_n', stato.total)) + '</b>' +
                '<select id="mkOrdina" aria-label="' + h(tr('ordina')) + '">' +
                ordini.filter(function (o) { return o !== 'relevance' || stato.q; }).map(function (o) { return '<option value="' + o + '"' + (o === sel ? ' selected' : '') + '>' + h(tr('ord_' + o)) + '</option>'; }).join('') +
                '</select></div>';
            if (!stato.items.length) {
                ris.innerHTML = testa + vuoto('cerca', tr('nessun_risultato'), tr('nessun_risultato_testo'), '<button type="button" class="mk-btn is-tenue" id="mkAzzera">' + h(tr('azzera_ricerca')) + '</button>');
                return;
            }
            if (append) {
                var g = $('.mk-griglia', ris);
                g.insertAdjacentHTML('beforeend', stato.items.slice(-append).map(function (l, i) { return carta(l, i); }).join(''));
                var a = $('.mk-altri', ris);
                if (a) a.hidden = !stato.more;
                return;
            }
            ris.innerHTML = testa + '<div class="mk-griglia">' + stato.items.map(carta).join('') + '</div>' +
                '<div class="mk-altri"' + (stato.more ? '' : ' hidden') + '><button type="button" class="mk-btn is-tenue" id="mkAltri">' + h(tr('altri')) + '</button></div>';
        }
        ris.addEventListener('change', function (e) {
            if (e.target.id === 'mkOrdina') { stato.f.sort = e.target.value; cerca(); }
        });
        ris.addEventListener('click', function (e) {
            if (e.target.closest('#mkAltri')) {
                var b = e.target.closest('#mkAltri');
                carica(b, true);
                cerca(stato.offset + 24).finally(function () { carica(b, false); });
            }
            if (e.target.closest('#mkAzzera')) { stato.q = ''; inp.value = ''; box.classList.remove('has-q'); stato.f = {}; mostraTutti = false; aggiorna(); }
        });

        function parametri(off) {
            var p = new URLSearchParams();
            if (stato.q) p.set('q', stato.q);
            CHIAVI.forEach(function (k) { if (stato.f[k]) p.set(k, stato.f[k]); });
            if (off) p.set('offset', off);
            return p.toString();
        }
        var richiesta = 0;
        function cerca(off) {
            off = off || 0;
            var n = ++richiesta;
            if (!off) ris.innerHTML = scheletri(8);
            return api('search?' + parametri(off)).then(function (r) {
                if (n !== richiesta) return;
                stato.total = r.total; stato.more = r.more; stato.offset = off;
                if (off) { stato.items = stato.items.concat(r.items); disegnaRisultati(r.items.length); }
                else { stato.items = r.items; disegnaRisultati(0); }
            }).catch(function (e) { if (n === richiesta) ris.innerHTML = vuoto('cerca', errore(e), ''); });
        }

        function aggiorna() {
            disegnaChips();
            scriviIndirizzo();
            var r = cercando() || mostraTutti;
            vetrina.hidden = r; ris.hidden = !r;
            $('#mkSub').textContent = r ? tr('sottotitolo_cerca') : tr('sottotitolo');
            if (r) cerca();
        }

        /* ---------- la ricerca e i suggerimenti ---------- */
        var tSugg = null, selSugg = -1;
        function chiudiSugg() { sugg.hidden = true; selSugg = -1; }
        inp.addEventListener('input', function () {
            box.classList.toggle('has-q', inp.value !== '');
            clearTimeout(tSugg);
            var q = inp.value.trim();
            if (q.length < 2) { chiudiSugg(); return; }
            tSugg = setTimeout(function () {
                api('suggest?q=' + encodeURIComponent(q)).then(function (r) {
                    if (inp.value.trim() !== q || !r.suggestions.length) { chiudiSugg(); return; }
                    var re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
                    sugg.innerHTML = r.suggestions.map(function (s) {
                        return '<button type="button" role="option" data-testo="' + h(s.text) + '">' + ic(s.kind === 'subject' ? 'laurea' : (s.kind === 'tag' ? 'bandiera' : 'cerca')) +
                            '<span>' + h(s.text).replace(re, '<mark>$1</mark>') + '</span><small>' + h(tr('sugg_' + s.kind)) + '</small></button>';
                    }).join('');
                    sugg.hidden = false; selSugg = -1;
                }).catch(chiudiSugg);
            }, 220);
        });
        function vai(q) {
            stato.q = q.trim(); inp.value = stato.q; box.classList.toggle('has-q', stato.q !== '');
            chiudiSugg(); inp.blur(); aggiorna();
        }
        inp.addEventListener('keydown', function (e) {
            var bb = $$('button', sugg);
            if (e.key === 'ArrowDown' && !sugg.hidden) { e.preventDefault(); selSugg = Math.min(bb.length - 1, selSugg + 1); }
            else if (e.key === 'ArrowUp' && !sugg.hidden) { e.preventDefault(); selSugg = Math.max(-1, selSugg - 1); }
            else if (e.key === 'Enter') { e.preventDefault(); vai(selSugg >= 0 && bb[selSugg] ? bb[selSugg].getAttribute('data-testo') : inp.value); return; }
            else if (e.key === 'Escape') { chiudiSugg(); return; }
            bb.forEach(function (b, i) { b.classList.toggle('is-sel', i === selSugg); });
        });
        sugg.addEventListener('click', function (e) {
            var b = e.target.closest('button[data-testo]');
            if (b) vai(b.getAttribute('data-testo'));
        });
        document.addEventListener('click', function (e) { if (!box.contains(e.target)) chiudiSugg(); });
        $('#mkQx').addEventListener('click', function () { vai(''); mostraTutti = false; aggiorna(); inp.focus(); });

        /* ---------- il foglio dei filtri ---------- */
        var bozza = {};
        function seg(chiave, opzioni) {
            return '<div class="mk-seg" data-chiave="' + chiave + '">' + opzioni.map(function (o) {
                return '<button type="button" data-v="' + h(o[0]) + '" class="' + ((bozza[chiave] || '') === o[0] ? 'is-on' : '') + '">' + h(o[1]) + '</button>';
            }).join('') + '</div>';
        }
        function disegnaFiltri() {
            bozza = {};
            CHIAVI.forEach(function (k) { if (stato.f[k]) bozza[k] = stato.f[k]; });
            if (bozza.kind === 'notes') bozza.type = 'notes';
            var lingue = (stato.home && stato.home.languages) || [];
            var materie = (stato.home && stato.home.subjects) || [];
            var o = '';
            o += '<div class="mk-campo"><label>' + h(tr('f_tipo')) + '</label>' + seg('type', [['', tr('tutto')], ['study', tr('tipo_studio')], ['vocab', tr('tipo_lingue')], ['notes', tr('tipo_appunti')]]) + '</div>';
            o += '<div class="mk-campo"><label for="mkFLingua">' + h(tr('f_lingua')) + '</label><select class="mk-select" id="mkFLingua"><option value="">' + h(tr('qualsiasi')) + '</option>' +
                lingue.map(function (l) { return '<option value="' + h(l.learn) + '"' + (bozza.learn === l.learn ? ' selected' : '') + '>' + h(lingua(l.learn)) + ' (' + l.n + ')</option>'; }).join('') + '</select></div>';
            o += '<div class="mk-campo"><label for="mkFMateria">' + h(tr('f_materia')) + '</label><select class="mk-select" id="mkFMateria"><option value="">' + h(tr('qualsiasi')) + '</option>' +
                materie.map(function (m) { return '<option value="' + h(m.subject) + '"' + (bozza.subject === m.subject ? ' selected' : '') + '>' + h(m.subject) + ' (' + m.n + ')</option>'; }).join('') + '</select></div>';
            o += '<div class="mk-campo"><label>' + h(tr('f_per')) + '</label>' + seg('school', [['', tr('qualsiasi')], ['university', tr('scuola_university')], ['high_school', tr('scuola_high_school')], ['other', tr('scuola_other')]]) + '</div>';
            o += '<div class="mk-campo"><label>' + h(tr('f_carte')) + '</label>' + seg('min_cards', [['', tr('qualsiasi')], ['20', '20+'], ['50', '50+'], ['100', '100+'], ['300', '300+']]) + '</div>';
            o += '<div class="mk-campo"><label>' + h(tr('f_voto')) + '</label>' + seg('min_rating', [['', tr('qualsiasi')], ['3', '3+ ★'], ['4', '4+ ★'], ['5', '5 ★']]) + '</div>';
            o += '<div class="mk-campo"><label class="mk-riga-int"><span><b>' + h(tr('f_immagini')) + '</b><small>' + h(tr('f_immagini_sub')) + '</small></span><span class="mk-int"><input type="checkbox" id="mkFMedia"' + (bozza.media ? ' checked' : '') + '><i></i></span></label></div>';
            o += '<div class="mk-campo"><label>' + h(tr('ordina')) + '</label>' + seg('sort', [['', tr('ord_auto')], ['popular', tr('ord_popular')], ['new', tr('ord_new')], ['rating', tr('ord_rating')], ['cards', tr('ord_cards')]]) + '</div>';
            $('#mkFiltriCorpo').innerHTML = o;
        }
        $('#mkFiltriCorpo').addEventListener('click', function (e) {
            var b = e.target.closest('.mk-seg button');
            if (!b) return;
            var s = b.parentNode;
            bozza[s.getAttribute('data-chiave')] = b.getAttribute('data-v');
            $$('button', s).forEach(function (x) { x.classList.toggle('is-on', x === b); });
        });
        $('#mkFiltriOk').addEventListener('click', function () {
            var f = {};
            if (bozza.type === 'notes') f.kind = 'notes'; else if (bozza.type) f.type = bozza.type;
            var lg = $('#mkFLingua').value, ma = $('#mkFMateria').value;
            if (lg) f.learn = lg;
            if (ma) f.subject = ma;
            ['school', 'min_cards', 'min_rating', 'sort'].forEach(function (k) { if (bozza[k]) f[k] = bozza[k]; });
            if ($('#mkFMedia').checked) f.media = '1';
            stato.f = f;
            chiudiFoglio($('#mkFiltri'));
            aggiorna();
        });
        $('#mkFiltriReset').addEventListener('click', function () { bozza = {}; stato.f = {}; disegnaFiltri(); });

        /* ---------- partenza ---------- */
        vetrina.innerHTML = '<div class="mk-caro" style="margin-top:14px">' + new Array(6).join('<div class="mk-sk"></div>') + '</div>';
        api('home').then(function (r) {
            stato.home = r;
            var a = $('#mkAgg');
            if (a && r.updates > 0) { a.hidden = false; a.textContent = r.updates; }
            disegnaVetrina();
            aggiorna();
        }).catch(function (e) { vetrina.innerHTML = vuoto('carte', errore(e), ''); });
    }

    /* ============================== LA SCHEDA ============================== */

    function paginaScheda() {
        var S = D.scheda;
        var dove = $('#mkScheda');
        var motivoScelto = 'copyright';

        /* il tasto indietro: se si arriva dal negozio, si torna li' (con la ricerca com'era) */
        var ind = $('#mkIndietro');
        if (ind && document.referrer && document.referrer.indexOf(location.host) !== -1 && document.referrer.indexOf('/market/') !== -1) {
            ind.addEventListener('click', function (e) { e.preventDefault(); history.back(); });
        }

        function numeri() {
            var c = [];
            if (S.kind === 'notes') {
                c.push(['<b>' + num(S.pages) + '</b>', tr('pagine')]);
                c.push(['<b>' + peso(S.size) + '</b>', tr('peso')]);
            } else {
                c.push(['<b>' + num(S.cards) + '</b>', tr('carte')]);
                c.push(['<b>' + num(S.decks) + '</b>', tr(S.decks === 1 ? 'mazzo' : 'mazzi')]);
            }
            c.push(['<b>' + (S.rating.count ? '<svg class="mk-stella" viewBox="0 0 24 24" fill="currentColor">' + SVG.stella + '</svg>' + String(S.rating.avg) : '–') + '</b>', trn('voto_n', (S.rating.count))]);
            c.push(['<b>' + num(S.gets) + '</b>', tr('ottenuto_da')]);
            return '<div class="mk-numeri">' + c.map(function (x) { return '<div>' + x[0] + '<span>' + h(x[1]) + '</span></div>'; }).join('') + '</div>';
        }

        function eroe() {
            var tags = '';
            if (S.kind === 'deck' && S.deck_type === 'vocab' && S.learn_lang) {
                tags += '<span class="mk-tag is-acc"><img src="' + h(bandiera(S.known_lang)) + '" alt="">' + h(lingua(S.known_lang)) + ' → <img src="' + h(bandiera(S.learn_lang)) + '" alt="">' + h(lingua(S.learn_lang)) + '</span>';
            }
            if (S.subject) tags += '<a class="mk-tag is-acc" href="index.php?subject=' + encodeURIComponent(S.subject) + '">' + ic('laurea') + h(S.subject) + '</a>';
            if (S.school) tags += '<span class="mk-tag">' + h(tr('scuola_' + S.school)) + '</span>';
            if (S.kind === 'deck') tags += '<span class="mk-tag">' + ic(S.with_media && S.media ? 'immagine' : 'carte') + h(S.with_media && S.media ? trn('con_immagini_n', (S.media)) : tr('solo_testo')) + '</span>';
            S.tags.forEach(function (t) { tags += '<a class="mk-tag" href="index.php?q=' + encodeURIComponent(t) + '">#' + h(t) + '</a>'; });
            var iniziale = S.author ? S.author.charAt(0).toUpperCase() : '';
            return '<section class="mk-eroe">' + copertina(S, {}) +
                '<div class="mk-eroe-corpo"><h1>' + h(S.title) + '</h1>' +
                '<div class="mk-autore"><span class="mk-avatar' + (S.author ? '' : ' is-anon') + '">' + (S.author ? h(iniziale) : ic('persona')) + '</span>' +
                h(S.author ? tr('di_autore', { nome: S.author }) : tr('anonimo')) + ' · ' + h(tr('versione_n', { n: S.version })) + ' · ' + h(quando(S.updated_at)) + '</div>' +
                '<div class="mk-etichette">' + tags + '</div>' + numeri() + '</div></section>';
        }

        function boxOttieni() {
            var o = '<section class="mk-blocco mk-prezzo-box" id="mkBoxOttieni">';
            o += '<div class="mk-prezzo-grande"><b>' + prezzo(S) + '</b>' + (S.price_cents ? '' : '<span>' + h(tr('gratis_per_ora')) + '</span>') + '</div>';
            if (S.status === 'removed') {
                o += '<div class="mk-stato is-rosso">' + ic('bandiera') + '<span>' + h(tr('stato_rimosso')) + (S.removed_reason ? '<small>' + h(S.removed_reason) + '</small>' : '') + '</span></div>';
            } else if (S.status === 'withdrawn') {
                o += '<div class="mk-stato is-arancio">' + ic('info') + '<span>' + h(tr('stato_ritirato')) + '</span></div>';
            }
            if (S.is_mine) {
                o += '<div class="mk-stato is-blu">' + ic('persona') + '<span>' + h(tr('e_tuo')) + '<small>' + h(tr('e_tuo_sub', { n: num(S.gets) })) + '</small></span></div>';
                if (S.status !== 'removed') {
                    o += '<div class="mk-sotto-azioni"><a class="mk-btn is-tenue" href="sell.php?edit=' + h(S.code) + '">' + ic('matita') + h(tr('modifica')) + '</a>' +
                        '<a class="mk-btn" href="sell.php?edit=' + h(S.code) + '#versione">' + ic('aggiorna') + h(tr('nuova_versione')) + '</a></div>';
                }
            } else if (!D.connesso) {
                o += '<a class="mk-btn is-grande" href="' + h(D.accesso) + '">' + ic('lucchetto') + h(tr('entra_per_ottenere')) + '</a>';
            } else if (S.my_copy) {
                var agg = S.status === 'published' && S.version > S.my_copy.version;
                o += '<div class="mk-stato">' + ic('spunta', { sw: 2.6 }) + '<span>' + h(tr('nella_libreria')) + '<small>' + h(tr('ottenuto_il', { v: S.my_copy.version, quando: quando(S.my_copy.at) })) + '</small></span></div>';
                if (S.kind === 'notes') {
                    o += '<a class="mk-btn is-grande" href="' + h(urlFile(S.code)) + '" target="_blank" rel="noopener">' + ic('occhio') + h(tr('apri_appunti')) + '</a>' +
                        '<div class="mk-sotto-azioni"><a class="mk-btn is-tenue" href="' + h(urlFile(S.code, true)) + '">' + ic('giu') + h(tr('scarica')) + '</a></div>';
                } else {
                    var u = urlMazzo(S, S.my_copy.deck_id, S.my_copy.course_id);
                    if (u) o += '<a class="mk-btn is-grande" href="' + h(u) + '">' + ic('apri') + h(tr('apri_mazzo')) + '</a>';
                    else o += '<div class="mk-prezzo-nota">' + ic('info') + '<span>' + h(tr('mazzo_cancellato')) + '</span></div>';
                }
                if (agg) {
                    o += '<div class="mk-aggiorna">' + ic('aggiorna') + '<span>' + h(tr('aggiornamento_disponibile', { v: S.version })) + '</span></div>' +
                        '<div class="mk-sotto-azioni"><button type="button" class="mk-btn" id="mkOttieni">' + h(tr('ottieni_versione', { v: S.version })) + '</button></div>';
                }
            } else if (S.status === 'published') {
                o += '<button type="button" class="mk-btn is-grande" id="mkOttieni">' + ic('giu', { sw: 2.4 }) + h(tr(S.kind === 'notes' ? 'ottieni_appunti' : 'ottieni_mazzo')) + '</button>';
                o += '<div class="mk-prezzo-nota">' + ic('info') + '<span>' + h(tr(S.kind === 'notes' ? 'cosa_ottieni_appunti' : (S.deck_type === 'vocab' ? 'cosa_ottieni_lingua' : 'cosa_ottieni'), { lingua: lingua(S.learn_lang) })) + '</span></div>';
            }
            o += '<div class="mk-prezzo-nota" style="margin-bottom:0">' + ic('info') + '<span>' + h(tr('prezzo_futuro')) + '</span></div>';
            o += '</section>';
            o += '<div class="mk-piede" style="margin-top:12px">' +
                '<button type="button" class="mk-link" id="mkCopiaLink">' + ic('link') + h(tr('copia_link')) + '</button>' +
                (D.connesso && !S.is_mine ? '<button type="button" class="mk-link" id="mkApriSegnala">' + ic('bandiera') + h(tr('segnala')) + '</button>' : '') + '</div>';
            if (S.can_moderate) {
                o += '<section class="mk-blocco mk-mod" style="margin-top:14px"><h2>' + ic('bandiera') + h(tr('moderazione')) + '</h2>' +
                    '<div class="mk-sotto-azioni">' +
                    (S.status === 'removed' ? '<button type="button" class="mk-btn is-tenue" data-mod="ripristina">' + h(tr('mod_ripristina')) + '</button>' : '<button type="button" class="mk-btn is-rosso" data-mod="togli">' + h(tr('mod_togli')) + '</button>') +
                    (S.author_blocked ? '<button type="button" class="mk-btn is-tenue" data-mod="sblocca">' + h(tr('mod_sblocca')) + '</button>' : (S.is_mine ? '' : '<button type="button" class="mk-btn is-rosso" data-mod="blocca">' + h(tr('mod_blocca')) + '</button>')) +
                    '</div></section>';
            }
            return o;
        }

        function anteprima() {
            if (S.kind === 'notes') {
                if (!S.previews.length) return '';
                var sfoca = !S.my_copy && !S.is_mine;
                return '<section class="mk-blocco"><h2>' + h(tr('anteprima')) + ' <small>' + h(tr('prime_pagine')) + '</small></h2><div class="mk-pagine' + (sfoca ? ' is-sfocate' : '') + '">' +
                    S.previews.map(function (u) { return '<img src="' + h(u) + '" alt="" loading="lazy">'; }).join('') + '</div></section>';
            }
            if (!S.preview.length) return '';
            return '<section class="mk-blocco"><h2>' + h(tr('anteprima')) + ' <small>' + h(tr('tocca_per_girare')) + '</small></h2><div class="mk-anteprime">' +
                S.preview.map(function (c, i) {
                    return '<div class="mk-flip" data-flip tabindex="0" role="button" aria-label="' + h(tr('gira_carta')) + '"><div class="mk-flip-in">' +
                        '<div class="mk-faccia"><small>' + h(S.deck_type === 'vocab' ? lingua(S.learn_lang) : tr('domanda')) + '</small>' + (c.q_image ? '<img src="' + h(c.q_image) + '" alt="" loading="lazy">' : '') + '<p>' + h(c.q) + '</p><em>' + h(c.deck) + ' · ' + (i + 1) + '</em></div>' +
                        '<div class="mk-faccia is-retro"><small>' + h(S.deck_type === 'vocab' ? lingua(S.known_lang) : tr('risposta')) + '</small>' + (c.a_image ? '<img src="' + h(c.a_image) + '" alt="" loading="lazy">' : '') + '<p>' + h(c.a || '—') + '</p>' + (c.meaning ? '<em>' + h(c.meaning) + '</em>' : '') + '</div>' +
                        '</div></div>';
                }).join('') + '</div></section>';
        }

        function indice() {
            if (!S.contents.length || S.contents.length < 2) return '';
            return '<section class="mk-blocco"><h2>' + h(tr('contenuto')) + ' <small>' + h(trn('mazzi_n', S.contents.length)) + '</small></h2><div class="mk-indice">' +
                S.contents.map(function (m) {
                    return '<div style="padding-left:' + (m.depth * 18) + 'px"><i style="background:' + h(m.color) + '">' + icMazzo(m.icon, 2.2) + '</i><span>' + h(m.name) + '</span><small>' + h(trn('carte_n', (m.cards))) + '</small></div>';
                }).join('') + '</div></section>';
        }

        function versioni() {
            if (!S.versions.length) return '';
            return '<section class="mk-blocco"><h2>' + h(tr('versioni')) + '</h2>' + S.versions.map(function (v) {
                return '<div class="mk-vers"><b>v' + v.number + '</b><div><p>' + h(v.notes || tr(v.number === 1 ? 'prima_versione' : 'versione_senza_note')) + '</p><small>' + h(quando(v.published_at)) +
                    (S.kind === 'notes' ? ' · ' + h(trn('pagine_n', v.pages)) : ' · ' + h(trn('carte_n', (v.cards)))) + '</small></div></div>';
            }).join('') + '</section>';
        }

        var votoScelto = 0;
        function recensioni() {
            var tot = S.stars.reduce(function (a, b) { return a + b; }, 0);
            var o = '<section class="mk-blocco" id="mkRecensioni"><h2>' + h(tr('recensioni')) + ' <small>' + num(S.rating.count) + '</small></h2>';
            if (S.rating.count) {
                o += '<div class="mk-voti"><div class="mk-voti-media"><b>' + String(S.rating.avg) + '</b>' + stelle(S.rating.avg) + '<small>' + h(trn('voto_n', (S.rating.count))) + '</small></div><div class="mk-barre">';
                for (var i = 5; i >= 1; i--) {
                    o += '<div>' + i + '<span><i style="width:' + (tot ? Math.round(S.stars[i - 1] / tot * 100) : 0) + '%"></i></span></div>';
                }
                o += '</div></div>';
            }
            if (S.can_review) {
                votoScelto = S.my_review ? S.my_review.rating : 0;
                o += '<div class="mk-mia-rec"><div class="mk-etich" style="margin:0">' + h(tr(S.my_review ? 'la_tua_recensione' : 'scrivi_recensione')) + '</div><div class="mk-scegli-stelle" id="mkStelle">';
                for (var s = 1; s <= 5; s++) o += '<button type="button" data-v="' + s + '" class="' + (s <= votoScelto ? 'is-on' : '') + '" aria-label="' + h(tr('stelle_aria', { n: s })) + '"><svg viewBox="0 0 24 24" fill="currentColor">' + SVG.stella + '</svg></button>';
                o += '</div><textarea class="mk-area" id="mkRecTesto" maxlength="1500" placeholder="' + h(tr('recensione_ph')) + '">' + h(S.my_review ? S.my_review.body : '') + '</textarea>' +
                    '<div class="mk-sotto-azioni">' + (S.my_review ? '<button type="button" class="mk-btn is-rosso" id="mkRecTogli">' + ic('cestino') + h(tr('togli')) + '</button>' : '') +
                    '<button type="button" class="mk-btn" id="mkRecSalva">' + h(tr('pubblica_recensione')) + '</button></div></div>';
            } else if (D.connesso && !S.is_mine && !S.my_copy) {
                o += '<p style="margin:0 0 4px;color:var(--text-2);font-size:13.5px">' + h(tr('recensisci_dopo')) + '</p>';
            }
            if (!S.reviews.length && !S.rating.count) o += '<p style="margin:6px 0 0;color:var(--text-2);font-size:14px">' + h(tr('nessuna_recensione')) + '</p>';
            S.reviews.forEach(function (r) {
                o += '<div class="mk-rec"><div class="mk-rec-testa">' + stelle(r.rating) + '<span>' + h(r.name) + ' · ' + h(quando(r.at)) + ' · v' + r.version + '</span></div>' + (r.body ? '<p>' + h(r.body) + '</p>' : '') + '</div>';
            });
            return o + '</section>';
        }

        function anche() {
            if (!S.also.length) return '';
            return '<section class="mk-sez"><div class="mk-sez-tit"><div><h2>' + h(tr('anche_tit')) + '</h2><p>' + h(tr('anche_sub')) + '</p></div></div><div class="mk-caro">' + S.also.map(carta).join('') + '</div></section>';
        }

        function disegna() {
            var desc = S.description ? '<section class="mk-blocco"><h2>' + h(tr('descrizione')) + '</h2><div class="mk-desc' + (S.description.length > 420 ? ' is-chiusa' : '') + '" id="mkDesc">' + h(S.description) + '</div>' +
                (S.description.length > 420 ? '<button type="button" class="mk-link" id="mkDescAltro">' + h(tr('leggi_tutto')) + '</button>' : '') + '</section>' : '';
            dove.innerHTML = '<div class="mk-scheda"><div class="mk-scheda-sx">' + eroe() +
                desc + anteprima() + indice() + recensioni() + versioni() + '</div>' +
                '<aside class="mk-colonna-dx">' + boxOttieni() + '</aside></div>' + anche();
            var cuore = $('#mkSalvaTesta');
            if (cuore) {
                cuore.classList.toggle('is-on', !!S.saved);
                var p = cuore.querySelector('svg'); if (p) p.setAttribute('fill', S.saved ? 'currentColor' : 'none');
            }
        }
        disegna();

        dove.addEventListener('click', function (e) {
            var f = e.target.closest('[data-flip]');
            if (f) { f.classList.toggle('is-girata'); return; }
            if (e.target.closest('#mkDescAltro')) { $('#mkDesc').classList.remove('is-chiusa'); e.target.closest('#mkDescAltro').remove(); return; }
            var st = e.target.closest('#mkStelle button');
            if (st) {
                votoScelto = Number(st.getAttribute('data-v'));
                $$('#mkStelle button').forEach(function (b) { b.classList.toggle('is-on', Number(b.getAttribute('data-v')) <= votoScelto); });
                return;
            }
            var b = e.target.closest('button');
            if (!b) return;
            if (b.id === 'mkOttieni') ottieni(b);
            else if (b.id === 'mkRecSalva') {
                if (!votoScelto) { toast(tr('scegli_stelle')); return; }
                carica(b, true);
                api('listings/' + S.code + '/review', { method: 'PUT', body: { rating: votoScelto, body: $('#mkRecTesto').value } })
                    .then(function () { toast(tr('recensione_salvata')); return ricarica(); })
                    .catch(function (err) { toast(errore(err)); }).finally(function () { carica(b, false); });
            } else if (b.id === 'mkRecTogli') {
                carica(b, true);
                api('listings/' + S.code + '/review', { method: 'DELETE' })
                    .then(function () { toast(tr('recensione_tolta')); return ricarica(); })
                    .catch(function (err) { toast(errore(err)); carica(b, false); });
            } else if (b.id === 'mkCopiaLink') copiaLink();
            else if (b.id === 'mkApriSegnala') apriSegnala();
            else if (b.hasAttribute('data-mod')) modera(b.getAttribute('data-mod'), b);
        });
        dove.addEventListener('keydown', function (e) {
            if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-flip]')) { e.preventDefault(); e.target.classList.toggle('is-girata'); }
        });

        function ricarica() {
            return api('listings/' + S.code).then(function (r) { S = r.listing; disegna(); });
        }

        function ottieni(b) {
            carica(b, true);
            api('listings/' + S.code + '/get', { method: 'POST', body: {} }).then(function (r) {
                toast(tr(S.kind === 'notes' ? 'ottenuti_appunti' : 'ottenuto_mazzo'));
                return ricarica().then(function () {
                    var box = $('#mkBoxOttieni');
                    if (box) box.animate([{ transform: 'scale(.97)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'cubic-bezier(.34,1.4,.64,1)' });
                });
            }).catch(function (err) { toast(errore(err)); carica(b, false); });
        }

        function linkAssoluto() { return location.origin + S.link; }
        function copiaLink() {
            var u = linkAssoluto();
            if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { toast(tr('link_copiato')); }, function () { prompt('', u); });
            else prompt('', u);
        }
        var cond = $('#mkCondividi');
        if (cond) cond.addEventListener('click', function () {
            if (navigator.share) navigator.share({ title: S.title, text: tr('condividi_testo'), url: linkAssoluto() }).catch(function () {});
            else copiaLink();
        });
        var salvaT = $('#mkSalvaTesta');
        if (salvaT) salvaT.addEventListener('click', function () {
            var on = !S.saved;
            S.saved = on;
            salvaT.classList.toggle('is-on', on);
            var p = salvaT.querySelector('svg'); if (p) p.setAttribute('fill', on ? 'currentColor' : 'none');
            api('listings/' + S.code + '/save', { method: 'POST', body: { saved: on } }).then(function () { toast(tr(on ? 'salvato' : 'tolto_dai_salvati')); })
                .catch(function (err) { S.saved = !on; salvaT.classList.toggle('is-on', !on); toast(errore(err)); });
        });

        function apriSegnala() {
            var m = $('#mkSegnalaMotivi');
            m.innerHTML = ['copyright', 'wrong', 'offensive', 'spam', 'other'].map(function (k) {
                return '<button type="button" data-v="' + k + '" class="' + (k === motivoScelto ? 'is-on' : '') + '" style="text-align:left;padding:0 12px">' + h(tr('motivo_' + k)) + '</button>';
            }).join('');
            apriFoglio($('#mkSegnala'));
        }
        var motivi = $('#mkSegnalaMotivi');
        if (motivi) motivi.addEventListener('click', function (e) {
            var b = e.target.closest('button'); if (!b) return;
            motivoScelto = b.getAttribute('data-v');
            $$('button', motivi).forEach(function (x) { x.classList.toggle('is-on', x === b); });
        });
        var inviaS = $('#mkSegnalaInvia');
        if (inviaS) inviaS.addEventListener('click', function () {
            carica(inviaS, true);
            api('listings/' + S.code + '/report', { method: 'POST', body: { reason: motivoScelto, body: $('#mkSegnalaTesto').value } })
                .then(function () { chiudiFoglio($('#mkSegnala')); toast(tr('segnalazione_inviata')); $('#mkSegnalaTesto').value = ''; })
                .catch(function (err) { toast(errore(err)); }).finally(function () { carica(inviaS, false); });
        });

        function modera(azione, b) {
            var motivo = '';
            if (azione === 'togli' || azione === 'blocca') {
                motivo = prompt(tr('mod_motivo'));
                if (motivo === null) return;
            }
            carica(b, true);
            var p = azione === 'togli' || azione === 'ripristina'
                ? api('mod/listings/' + S.code, { method: 'POST', body: { remove: azione === 'togli', reason: motivo } })
                : api('mod/users/' + S.author_id, { method: 'POST', body: { blocked: azione === 'blocca', reason: motivo } });
            p.then(function () { toast(tr('fatto')); return ricarica(); }).catch(function (err) { toast(errore(err)); carica(b, false); });
        }
    }

    /* ============================== OFFRIRE ============================== */

    function paginaOffri() {
        var dove = $('#mkOffri');
        var M = D.modifica;
        var st = {
            passo: 0, kind: null, fonte: null, dett: null, pdf: null, pagine: [], copertinaFile: null,
            title: '', description: '', subject: '', school: '', tags: [], anonymous: false, with_media: true,
            cover_image: null, color: '#AF52DE', consent_own: false, consent_stays: false, version_notes: '', esito: null
        };
        var COLORI = ['#AF52DE', '#5856D6', '#007AFF', '#30B0C7', '#34C759', '#FF9500', '#FF2D55', '#FF3B30'];

        if (D.bloccato) { dove.innerHTML = vuoto('bandiera', tr('bloccato_tit'), tr('bloccato_testo')); return; }

        function passi(n) {
            var o = '<div class="mk-passi">';
            for (var i = 0; i < 4; i++) o += '<i class="' + (i <= n ? 'is-on' : '') + '"></i>';
            return o + '</div>';
        }
        function avanti(lbl, id, dis) { return '<div class="mk-azioni"><button type="button" class="mk-btn is-tenue" id="mkIndietroPasso">' + h(tr('indietro')) + '</button><button type="button" class="mk-btn" id="' + (id || 'mkAvanti') + '"' + (dis ? ' disabled' : '') + '>' + h(lbl || tr('avanti')) + '</button></div>'; }

        /* ---------- passo 0: cosa ---------- */
        function passo0() {
            dove.innerHTML = passi(0) + '<h2 style="margin:6px 2px 12px;font-size:20px;font-weight:800">' + h(tr('cosa_offri')) + '</h2><div class="mk-scelte">' +
                '<button type="button" class="mk-scelta' + (st.kind === 'deck' ? ' is-on' : '') + '" data-kind="deck"><i style="background:linear-gradient(135deg,var(--indigo),var(--blue))">' + ic('carte') + '</i><b>' + h(tr('offri_mazzo')) + '</b><small>' + h(tr('offri_mazzo_sub')) + '</small></button>' +
                '<button type="button" class="mk-scelta' + (st.kind === 'notes' ? ' is-on' : '') + '" data-kind="notes"><i style="background:linear-gradient(135deg,var(--purple),var(--pink))">' + ic('appunti') + '</i><b>' + h(tr('offri_appunti')) + '</b><small>' + h(tr('offri_appunti_sub')) + '</small></button>' +
                '</div><div class="mk-prezzo-nota" style="margin-top:16px">' + ic('info') + '<span>' + h(tr('regole_breve')) + '</span></div>';
        }

        /* i mazzi ad albero: un mazzo con dentro altri mazzi si offre intero (tocco sulla riga) oppure si apre con la
           freccia per sceglierne uno dentro */
        var aperti = {};
        function tuttiMazzi(lista) {
            var o = [];
            (lista || []).forEach(function (f) { o.push(f); o = o.concat(tuttiMazzi(f.children)); });
            return o;
        }
        function senzaAccenti(t) { return String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
        /* la ricerca: i mazzi (a qualsiasi livello) il cui nome contiene le parole, con il percorso per riconoscerli */
        function trovaMazzi(lista, parole, percorso, out) {
            (lista || []).forEach(function (f) {
                var nome = senzaAccenti(f.name);
                if (parole.every(function (w) { return nome.indexOf(w) !== -1; })) out.push({ f: f, percorso: percorso });
                trovaMazzi(f.children, parole, percorso.concat(f.name), out);
            });
            return out;
        }
        function listaMazzi() {
            var q = senzaAccenti(st.q || '').trim();
            if (q) {
                var trovati = trovaMazzi(D.fonti, q.split(/\s+/), [], []);
                if (!trovati.length) return '<p class="mk-nessun-mazzo">' + h(tr('nessun_mazzo_trovato')) + '</p>';
                trovati.sort(function (a, b) { return (a.f.archived ? 1 : 0) - (b.f.archived ? 1 : 0); });
                return trovati.map(function (t) { return rigaMazzi([t.f], 0, t.percorso); }).join('');
            }
            var norm = D.fonti.filter(function (f) { return !f.archived; });
            var arch = D.fonti.filter(function (f) { return f.archived; });
            return rigaMazzi(norm, 0) + (arch.length ? '<h3 class="mk-mazzi-arch">' + h(tr('archiviati')) + '</h3>' + rigaMazzi(arch, 0) : '');
        }
        function rigaMazzi(lista, prof, percorso) {
            var piatta = !!percorso;
            return lista.map(function (f) {
                var k = f.type + ':' + f.id;
                var figli = !piatta && f.children && f.children.length;
                var vis = f.type === 'vocab' && prof === 0
                    ? '<img class="mk-bandiera" src="' + h(bandiera(f.learn_lang)) + '" alt="">'
                    : '<i style="background:' + h(f.color) + '">' + icMazzo(f.icon, 2.1) + '</i>';
                var sotto = (piatta && percorso.length ? percorso.join(' › ') + ' · ' : '') + (f.type === 'vocab' && prof === 0 ? lingua(f.learn_lang) + ' · ' : '') + trn('carte_n', f.cards) +
                    (f.decks > 1 ? ' · ' + tr('tutti_dentro_n', { n: f.decks }) : '');
                var o = '<div class="mk-mazzo-riga" style="margin-left:' + (prof * 22) + 'px">' +
                    '<button type="button" class="mk-mazzo' + (st.fonte && st.fonte.id === f.id && st.fonte.type === f.type ? ' is-on' : '') + '" data-fonte="' + k + '">' + vis +
                    '<span><b>' + h(f.name) + '</b><small>' + h(sotto) + '</small></span>' +
                    (f.listing && f.listing.status !== 'removed' ? '<em>' + h(tr('gia_offerto')) + '</em>' : (piatta && f.archived ? '<em class="is-grigio">' + h(tr('archiviato')) + '</em>' : '')) + '</button>' +
                    (figli ? '<button type="button" class="mk-apri-mazzo' + (aperti[k] ? ' is-aperto' : '') + '" data-apri-mazzo="' + k + '" aria-expanded="' + (aperti[k] ? 'true' : 'false') + '" aria-label="' + h(tr('apri_sotto', { nome: f.name })) + '">' +
                        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg></button>' : '') +
                    '</div>';
                if (figli && aperti[k]) o += rigaMazzi(f.children, prof + 1);
                return o;
            }).join('');
        }

        /* ---------- passo 1: quale mazzo / quale PDF ---------- */
        function passo1() {
            var o = passi(1);
            if (st.kind === 'deck') {
                o += '<h2 style="margin:6px 2px 4px;font-size:20px;font-weight:800">' + h(tr('quale_mazzo')) + '</h2><p style="margin:0 2px 12px;color:var(--text-2);font-size:14px">' + h(tr('quale_mazzo_sub')) + '</p>';
                if (!D.fonti.length) {
                    o += vuoto('carte', tr('nessun_mazzo_tit'), tr('nessun_mazzo_testo'), '<a class="mk-btn" href="' + h(BASE + 'fc/fc_home.php') + '">' + h(tr('vai_flashcard')) + '</a>');
                } else {
                    o += '<div class="mk-cerca' + (st.q ? ' has-q' : '') + '" id="mkCercaMazzo" style="margin:0 0 12px"><label class="mk-cerca-box">' + ic('cerca') +
                        '<input type="search" id="mkQMazzo" value="' + h(st.q || '') + '" placeholder="' + h(tr('cerca_mazzo_ph')) + '" aria-label="' + h(tr('cerca_mazzo_ph')) + '" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">' +
                        '<button type="button" class="mk-cerca-x" id="mkQMazzoX" aria-label="' + h(tr('azzera_ricerca')) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button></label></div>' +
                        '<div class="mk-mazzi" id="mkMazziLista">' + listaMazzi() + '</div>';
                }
                o += avanti(null, 'mkAvanti', !st.fonte);
            } else {
                o += '<h2 style="margin:6px 2px 4px;font-size:20px;font-weight:800">' + h(tr('quale_pdf')) + '</h2><p style="margin:0 2px 12px;color:var(--text-2);font-size:14px">' + h(tr('quale_pdf_sub', { mb: Math.round(D.max_pdf / 1048576) })) + '</p>' +
                    '<label class="mk-pdf' + (st.pdf ? ' is-pieno' : '') + '">' + ic('appunti') + '<b>' + h(st.pdf ? st.pdf.name : tr('scegli_pdf')) + '</b><span>' + h(st.pdf ? peso(st.pdf.size) + (st.pagine.length ? ' · ' + tr('anteprime_pronte', { n: st.pagine.length }) : '') : tr('scegli_pdf_sub')) + '</span>' +
                    '<input type="file" accept="application/pdf" id="mkPdf"></label><div id="mkPdfPagine" class="mk-pagine" style="margin-top:12px"></div>' + avanti(null, 'mkAvanti', !st.pdf);
            }
            dove.innerHTML = o;
            mostraPagine();
        }
        function mostraPagine() {
            var p = $('#mkPdfPagine');
            if (!p) return;
            p.innerHTML = st.pagine.map(function (b) { return '<img src="' + URL.createObjectURL(b) + '" alt="">'; }).join('');
        }

        /* pdf.js disegna le prime pagine: diventano le immagini di anteprima (e la copertina, se non se ne sceglie una) */
        function caricaPdfjs() {
            if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
            return new Promise(function (ok, ko) {
                var s = document.createElement('script');
                s.src = D.pdfjs + 'pdf.min.js';
                s.onload = function () {
                    if (!window.pdfjsLib) { ko(new Error('pdfjs')); return; }
                    window.pdfjsLib.GlobalWorkerOptions.workerSrc = D.pdfjs + 'pdf.worker.min.js';
                    ok(window.pdfjsLib);
                };
                s.onerror = ko;
                document.head.appendChild(s);
            });
        }
        function disegnaPagine(file) {
            st.pagine = [];
            return caricaPdfjs().then(function (lib) {
                return file.arrayBuffer().then(function (buf) { return lib.getDocument({ data: buf }).promise; });
            }).then(function (doc) {
                var n = Math.min(4, doc.numPages), catena = Promise.resolve();
                for (var i = 1; i <= n; i++) (function (i) {
                    catena = catena.then(function () { return doc.getPage(i); }).then(function (pg) {
                        var vp0 = pg.getViewport({ scale: 1 });
                        var vp = pg.getViewport({ scale: Math.min(2, 900 / vp0.width) });
                        var c = document.createElement('canvas');
                        c.width = Math.round(vp.width); c.height = Math.round(vp.height);
                        var ctx = c.getContext('2d');
                        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
                        return pg.render({ canvasContext: ctx, viewport: vp }).promise.then(function () {
                            return new Promise(function (ok) { c.toBlob(function (b) { if (b) st.pagine.push(b); ok(); }, 'image/jpeg', 0.82); });
                        });
                    });
                })(i);
                return catena;
            }).catch(function () { st.pagine = []; });
        }

        /* ---------- passo 2: i dati ---------- */
        function campiDettagli(perModifica) {
            var o = '';
            o += '<div class="mk-campo"><label for="mkTitolo">' + h(tr('titolo_campo')) + '</label><input class="mk-input" id="mkTitolo" maxlength="120" value="' + h(st.title) + '" placeholder="' + h(tr('titolo_ph')) + '"><span class="mk-conta" data-conta="mkTitolo"></span></div>';
            o += '<div class="mk-campo"><label for="mkDescr">' + h(tr('descrizione')) + '</label><textarea class="mk-area" id="mkDescr" maxlength="4000" placeholder="' + h(tr('descrizione_ph')) + '">' + h(st.description) + '</textarea><span class="mk-conta" data-conta="mkDescr"></span></div>';
            o += '<div class="mk-campo"><label for="mkMateria">' + h(tr('materia')) + '</label><input class="mk-input" id="mkMateria" maxlength="60" value="' + h(st.subject) + '" placeholder="' + h(tr('materia_ph')) + '"></div>';
            o += '<div class="mk-campo"><label>' + h(tr('parole_chiave')) + '</label><div class="mk-tags" id="mkTags">' + st.tags.map(function (t) { return '<span class="mk-tag" data-tag="' + h(t) + '">' + h(t) + '</span>'; }).join('') +
                '<input id="mkTagIn" maxlength="30" placeholder="' + h(tr('parole_chiave_ph')) + '"></div></div>';
            o += '<div class="mk-campo"><label>' + h(tr('per_chi')) + '</label><div class="mk-seg" id="mkScuola">' + [['', tr('qualsiasi')], ['university', tr('scuola_university')], ['high_school', tr('scuola_high_school')], ['other', tr('scuola_other')]].map(function (x) {
                return '<button type="button" data-v="' + x[0] + '" class="' + (st.school === x[0] ? 'is-on' : '') + '">' + h(x[1]) + '</button>';
            }).join('') + '</div></div>';
            o += '<div class="mk-campo"><label class="mk-riga-int"><span><b>' + h(tr('mostra_nome', { nome: D.autore })) + '</b><small>' + h(tr('mostra_nome_sub')) + '</small></span><span class="mk-int"><input type="checkbox" id="mkNome"' + (st.anonymous ? '' : ' checked') + '><i></i></span></label></div>';
            var kind = perModifica ? M.kind : st.kind;
            if (kind === 'deck' && !perModifica) {
                var d = st.dett || {};
                o += '<div class="mk-campo"><label class="mk-riga-int"><span><b>' + h(tr('includi_immagini')) + '</b><small>' + h(d.media ? tr('includi_immagini_sub', { n: num(d.media), peso: peso(d.bytes) }) : tr('nessuna_immagine')) + '</small></span><span class="mk-int"><input type="checkbox" id="mkMedia"' + (st.with_media && d.media ? ' checked' : '') + (d.media ? '' : ' disabled') + '><i></i></span></label></div>';
            }
            if (kind === 'deck') {
                var imm = perModifica ? (st.dett && st.dett.images) || [] : (st.dett && st.dett.images) || [];
                var col = perModifica ? M.cover.color : (st.fonte && st.fonte.color) || '#5856D6';
                var icn = perModifica ? M.cover.icon : (st.fonte && st.fonte.icon) || 'cartella';
                if (imm.length && (perModifica ? M.with_media : st.with_media)) {
                    o += '<div class="mk-campo" id="mkCopertineCampo"><label>' + h(tr('copertina')) + '</label><div class="mk-copertine">' +
                        '<button type="button" class="is-disegnata' + (!st.cover_image ? ' is-on' : '') + '" data-cop="" style="background:' + h(col) + '">' + icMazzo(icn, 2) + '</button>' +
                        imm.map(function (im) { return '<button type="button" data-cop="' + h(im.file) + '" class="' + (st.cover_image === im.file ? 'is-on' : '') + '"><img src="' + h(im.url) + '" alt="" loading="lazy"></button>'; }).join('') + '</div></div>';
                }
            } else {
                o += '<div class="mk-campo"><label>' + h(tr('colore_copertina')) + '</label><div class="mk-colori" id="mkColori">' + COLORI.map(function (c) {
                    return '<button type="button" data-c="' + c + '" style="background:' + c + ';color:' + c + '" class="' + (st.color === c ? 'is-on' : '') + '" aria-label="' + c + '"></button>';
                }).join('') + '</div></div>';
                o += '<div class="mk-campo"><label class="mk-riga-int" style="position:relative"><span><b>' + h(tr('copertina_carica')) + '</b><small>' + h(st.copertinaFile ? st.copertinaFile.name : tr('copertina_carica_sub')) + '</small></span>' + ic('immagine') +
                    '<input type="file" accept="image/jpeg,image/png,image/webp" id="mkCopFile" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label></div>';
            }
            return o;
        }
        function leggiDettagli() {
            var g = function (id) { var e = $('#' + id); return e ? e.value : ''; };
            st.title = g('mkTitolo').trim();
            st.description = g('mkDescr');
            st.subject = g('mkMateria').trim();
            var n = $('#mkNome'); if (n) st.anonymous = !n.checked;
            var m = $('#mkMedia'); if (m) st.with_media = m.checked;
            var ti = $('#mkTagIn'); if (ti && ti.value.trim()) { aggiungiTag(ti.value); ti.value = ''; }
        }
        function aggiungiTag(v) {
            v.split(',').forEach(function (t) {
                t = t.trim().replace(/^#/, '').toLowerCase();
                if (t && st.tags.indexOf(t) === -1 && st.tags.length < 10) st.tags.push(t.slice(0, 30));
            });
        }
        function disegnaTags() {
            var box = $('#mkTags'); if (!box) return;
            $$('.mk-tag', box).forEach(function (x) { x.remove(); });
            var inp = $('#mkTagIn');
            st.tags.forEach(function (t) { inp.insertAdjacentHTML('beforebegin', '<span class="mk-tag" data-tag="' + h(t) + '">' + h(t) + '</span>'); });
        }
        function contatori() {
            $$('[data-conta]').forEach(function (s) {
                var e = $('#' + s.getAttribute('data-conta'));
                if (e) s.textContent = e.value.length + ' / ' + e.getAttribute('maxlength');
            });
        }
        function passo2() {
            dove.innerHTML = passi(2) + '<h2 style="margin:6px 2px 12px;font-size:20px;font-weight:800">' + h(tr('i_dettagli')) + '</h2>' + campiDettagli(false) +
                '<div class="mk-errore" id="mkErr" hidden></div>' + avanti(null, 'mkAvanti');
            contatori();
        }

        /* ---------- passo 3: prezzo, anteprima, caselle ---------- */
        function anteprimaCarta() {
            var fonte = st.fonte || {};
            var finta = {
                code: 'x', kind: st.kind, deck_type: fonte.type || null, title: st.title || tr('titolo_ph'), author: st.anonymous ? '' : D.autore,
                subject: st.subject, learn_lang: fonte.learn_lang, cards: (st.dett && st.dett.cards) || 0, pages: st.pagine.length ? '…' : 0, gets: 0, rating: { count: 0 },
                price_cents: 0, currency: 'EUR', saved: false,
                cover: { color: st.kind === 'notes' ? st.color : fonte.color, icon: st.kind === 'notes' ? 'libro' : fonte.icon, url: null }
            };
            if (st.kind === 'deck' && st.cover_image && st.dett) {
                st.dett.images.forEach(function (im) { if (im.file === st.cover_image) finta.cover.url = im.url; });
            }
            if (st.kind === 'notes' && (st.copertinaFile || st.pagine[0])) finta.cover.url = URL.createObjectURL(st.copertinaFile || st.pagine[0]);
            return '<div class="mk-anteprima-vendita">' + carta(finta, 0) + '</div>';
        }
        function passo3() {
            dove.innerHTML = passi(3) + '<h2 style="margin:6px 2px 12px;font-size:20px;font-weight:800">' + h(tr('ultimo_passo')) + '</h2>' +
                '<div class="mk-campo"><label>' + h(tr('prezzo')) + '</label><div class="mk-prezzo-campo"><b>0 €</b><span>' + ic('lucchetto') + h(tr('prezzo_bloccato')) + '</span></div>' +
                '<div class="mk-prezzo-nota">' + ic('info') + '<span>' + h(tr('prezzo_avviso')) + '</span></div></div>' +
                '<div class="mk-campo"><label>' + h(tr('come_si_vedra')) + '</label>' + anteprimaCarta() + '</div>' +
                '<div class="mk-campo"><label for="mkNoteV">' + h(tr('note_versione')) + '</label><input class="mk-input" id="mkNoteV" maxlength="500" placeholder="' + h(tr('note_versione_ph')) + '" value="' + h(st.version_notes) + '"></div>' +
                '<label class="mk-spunta"><input type="checkbox" id="mkC1"' + (st.consent_own ? ' checked' : '') + '><span>' + h(tr('consenso_mio')) + '</span></label>' +
                '<label class="mk-spunta"><input type="checkbox" id="mkC2"' + (st.consent_stays ? ' checked' : '') + '><span>' + h(tr('consenso_resta')) + '</span></label>' +
                '<div class="mk-errore" id="mkErr" hidden></div>' +
                '<div class="mk-azioni"><button type="button" class="mk-btn is-tenue" id="mkIndietroPasso">' + h(tr('indietro')) + '</button><button type="button" class="mk-btn" id="mkPubblica"' + (st.consent_own && st.consent_stays ? '' : ' disabled') + '>' + ic('spunta', { sw: 2.6 }) + h(tr('pubblica')) + '</button></div>';
        }

        function fatto() {
            var link = location.origin + BASE + 'market/d/' + st.esito;
            dove.innerHTML = '<div class="mk-fatto"><div class="mk-fatto-ic">' + ic('spunta', { sw: 3 }) + '</div><h2>' + h(tr('pubblicato_tit')) + '</h2><p>' + h(tr('pubblicato_testo')) + '</p>' +
                '<div class="mk-copia-link"><code>' + h(link) + '</code><button type="button" class="mk-btn is-piccolo" id="mkCopiaNuovo">' + h(tr('copia')) + '</button></div>' +
                '<div class="mk-sotto-azioni" style="max-width:420px;margin:0 auto"><a class="mk-btn is-tenue" href="mine.php?tab=mine">' + h(tr('i_miei_annunci')) + '</a><a class="mk-btn" href="' + h(urlScheda(st.esito)) + '">' + h(tr('vedi_annuncio')) + '</a></div></div>';
            $('#mkCopiaNuovo').addEventListener('click', function () {
                if (navigator.clipboard) navigator.clipboard.writeText(link).then(function () { toast(tr('link_copiato')); });
            });
        }

        function mostra() {
            [passo0, passo1, passo2, passo3][st.passo]();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }

        function errVisibile(e) {
            var b = $('#mkErr'); if (!b) { toast(errore(e)); return; }
            var t = errore(e);
            if (e && e.field) {
                var k = 'campo_' + e.field;
                var tt = tr(k);
                if (tt.indexOf('<<') !== 0) t = tt;
            }
            if (e && e.reason === 'too_big') t = tr('troppo_grande', { n: num(D.max_carte) });
            if (e && e.reason === 'empty') t = tr('mazzo_vuoto');
            b.textContent = t; b.hidden = false;
        }

        function pubblica(btn) {
            leggiPasso3();
            carica(btn, true);
            var corpo = {
                kind: st.kind, title: st.title, description: st.description, subject: st.subject, school: st.school, tags: st.tags.join(','),
                anonymous: st.anonymous ? 1 : 0, consent_own: 1, consent_stays: 1, version_notes: st.version_notes
            };
            var opz;
            if (st.kind === 'deck') {
                corpo.deck_type = st.fonte.type; corpo.deck_id = st.fonte.id; corpo.with_media = st.with_media ? 1 : 0; corpo.cover_image = st.cover_image || '';
                opz = { method: 'POST', body: corpo };
            } else {
                var fd = new FormData();
                Object.keys(corpo).forEach(function (k) { fd.append(k, corpo[k]); });
                fd.append('color', st.color);
                fd.append('file', st.pdf, st.pdf.name);
                if (st.copertinaFile) fd.append('cover', st.copertinaFile, st.copertinaFile.name);
                st.pagine.forEach(function (b, i) { fd.append('preview[]', b, 'p' + (i + 1) + '.jpg'); });
                opz = { method: 'POST', form: fd };
            }
            api('listings', opz).then(function (r) { st.esito = r.code; fatto(); })
                .catch(function (e) { carica(btn, false); errVisibile(e); });
        }
        function leggiPasso3() {
            var n = $('#mkNoteV'); if (n) st.version_notes = n.value;
            var a = $('#mkC1'), b = $('#mkC2');
            if (a) st.consent_own = a.checked;
            if (b) st.consent_stays = b.checked;
        }

        dove.addEventListener('click', function (e) {
            var b = e.target.closest('button');
            var tg = e.target.closest('#mkTags .mk-tag');
            if (tg) { st.tags = st.tags.filter(function (t) { return t !== tg.getAttribute('data-tag'); }); disegnaTags(); return; }
            if (!b) { if (e.target.closest('#mkTags')) $('#mkTagIn').focus(); return; }
            if (b.hasAttribute('data-kind')) {
                st.kind = b.getAttribute('data-kind'); st.passo = 1; mostra(); return;
            }
            if (b.id === 'mkQMazzoX') {
                st.q = '';
                var qi = $('#mkQMazzo'); qi.value = ''; qi.focus();
                $('#mkCercaMazzo').classList.remove('has-q');
                $('#mkMazziLista').innerHTML = listaMazzi();
                return;
            }
            if (b.hasAttribute('data-apri-mazzo')) {
                var ka = b.getAttribute('data-apri-mazzo');
                aperti[ka] = !aperti[ka];
                $('#mkMazziLista').innerHTML = listaMazzi();
                return;
            }
            if (b.hasAttribute('data-fonte')) {
                var p = b.getAttribute('data-fonte').split(':');
                var scelta = null;
                tuttiMazzi(D.fonti).forEach(function (f) { if (f.type === p[0] && String(f.id) === p[1]) scelta = f; });
                /* un mazzo gia' nel Mercato non si offre due volte: si apre il suo annuncio per pubblicarne una versione nuova */
                if (scelta && scelta.listing && scelta.listing.status !== 'removed') {
                    location.href = 'sell.php?edit=' + encodeURIComponent(scelta.listing.code) + '#versione';
                    return;
                }
                st.fonte = scelta;
                $$('.mk-mazzo', dove).forEach(function (x) { x.classList.toggle('is-on', x === b); });
                var av = $('#mkAvanti'); if (av) av.disabled = false;
                return;
            }
            if (b.parentNode && b.parentNode.id === 'mkScuola') {
                st.school = b.getAttribute('data-v');
                $$('button', b.parentNode).forEach(function (x) { x.classList.toggle('is-on', x === b); });
                return;
            }
            if (b.hasAttribute('data-cop')) {
                st.cover_image = b.getAttribute('data-cop') || null;
                $$('.mk-copertine button', dove).forEach(function (x) { x.classList.toggle('is-on', x === b); });
                return;
            }
            if (b.hasAttribute('data-c')) {
                st.color = b.getAttribute('data-c');
                $$('#mkColori button').forEach(function (x) { x.classList.toggle('is-on', x === b); });
                return;
            }
            if (b.id === 'mkIndietroPasso') { if (st.passo === 2) leggiDettagli(); if (st.passo === 3) leggiPasso3(); st.passo = Math.max(0, st.passo - 1); mostra(); return; }
            if (b.id === 'mkPubblica') { pubblica(b); return; }
            if (b.id === 'mkAvanti') {
                if (st.passo === 1 && st.kind === 'deck') {
                    carica(b, true);
                    api('sources/' + st.fonte.type + '/' + st.fonte.id).then(function (r) {
                        st.dett = r.deck;
                        if (!st.title) st.title = r.deck.name;
                        st.with_media = r.deck.media > 0;
                        st.passo = 2; mostra();
                    }).catch(function (err) { carica(b, false); toast(errore(err)); });
                    return;
                }
                if (st.passo === 1 && st.kind === 'notes') {
                    if (!st.title && st.pdf) st.title = st.pdf.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').slice(0, 120);
                    st.passo = 2; mostra(); return;
                }
                if (st.passo === 2) {
                    leggiDettagli();
                    if (st.title.length < 3) { errVisibile({ field: 'title' }); $('#mkTitolo').focus(); return; }
                    st.passo = 3; mostra(); return;
                }
            }
        });
        dove.addEventListener('change', function (e) {
            if (e.target.id === 'mkPdf') {
                var f = e.target.files && e.target.files[0];
                if (!f) return;
                if (f.size > D.max_pdf) { toast(tr('pdf_troppo_grande', { mb: Math.round(D.max_pdf / 1048576) })); return; }
                st.pdf = f;
                passo1();
                var lab = $('.mk-pdf span'); if (lab) lab.textContent = peso(f.size) + ' · ' + tr('preparo_anteprime');
                disegnaPagine(f).then(function () { if (st.passo === 1) passo1(); });
            }
            if (e.target.id === 'mkCopFile') {
                st.copertinaFile = e.target.files && e.target.files[0] || null;
                var s = e.target.parentNode.querySelector('small'); if (s && st.copertinaFile) s.textContent = st.copertinaFile.name;
            }
            if (e.target.id === 'mkMedia') {
                st.with_media = e.target.checked;
                var c = $('#mkCopertineCampo'); if (c) c.hidden = !st.with_media;
                if (!st.with_media) st.cover_image = null;
            }
            if (e.target.id === 'mkC1' || e.target.id === 'mkC2') {
                leggiPasso3();
                var pb = $('#mkPubblica'); if (pb) pb.disabled = !(st.consent_own && st.consent_stays);
            }
        });
        dove.addEventListener('input', function (e) {
            if (e.target.hasAttribute('maxlength')) contatori();
            if (e.target.id === 'mkQMazzo') {
                st.q = e.target.value;
                $('#mkCercaMazzo').classList.toggle('has-q', st.q !== '');
                $('#mkMazziLista').innerHTML = listaMazzi();
            }
        });
        dove.addEventListener('keydown', function (e) {
            if (e.target.id === 'mkTagIn' && (e.key === 'Enter' || e.key === ',')) {
                e.preventDefault();
                aggiungiTag(e.target.value); e.target.value = ''; disegnaTags();
            } else if (e.target.id === 'mkTagIn' && e.key === 'Backspace' && !e.target.value && st.tags.length) {
                st.tags.pop(); disegnaTags();
            }
        });

        /* ---------- la modifica di un annuncio gia' pubblicato ---------- */
        function modifica() {
            st.title = M.title; st.description = M.description; st.subject = M.subject; st.school = M.school; st.tags = M.tags.slice();
            st.anonymous = !M.author; st.color = M.cover.color; st.kind = M.kind;
            st.cover_image = null;
            var o = '<section class="mk-blocco" style="margin-bottom:14px"><div style="display:flex;gap:12px;align-items:center"><div style="width:84px;flex-shrink:0;border-radius:14px;overflow:hidden">' + copertina(M, { senzaBadge: true }) + '</div>' +
                '<div style="min-width:0"><b style="font-size:16px">' + h(M.title) + '</b><div style="color:var(--text-2);font-size:13px;margin-top:2px">' + h(tr('versione_n', { n: M.version })) + ' · ' + h(tr('stato_' + M.status)) + '</div>' +
                '<a class="mk-link" href="' + h(urlScheda(M.code)) + '">' + h(tr('vedi_annuncio')) + '</a></div></div></section>';
            o += '<section class="mk-blocco"><h2>' + h(tr('i_dettagli')) + '</h2>' + campiDettagli(true) + '<div class="mk-errore" id="mkErr" hidden></div><div class="mk-azioni"><button type="button" class="mk-btn" id="mkSalvaDett">' + h(tr('salva_modifiche')) + '</button></div></section>';
            o += '<section class="mk-blocco" id="versione" style="margin-top:14px"><h2>' + ic('aggiorna') + h(tr('nuova_versione')) + '</h2><p style="margin:0 0 10px;color:var(--text-2);font-size:14px;line-height:1.4">' +
                h(tr(M.kind === 'notes' ? 'nuova_versione_appunti_sub' : 'nuova_versione_sub')) + '</p>' +
                (M.kind === 'notes' ? '<label class="mk-pdf" style="min-height:110px">' + ic('appunti') + '<b id="mkPdfNomeV">' + h(tr('scegli_pdf')) + '</b><input type="file" accept="application/pdf" id="mkPdfV"></label>' : '') +
                '<div class="mk-campo"><input class="mk-input" id="mkNoteNuova" maxlength="500" placeholder="' + h(tr('note_versione_ph')) + '"></div>' +
                '<div class="mk-azioni"><button type="button" class="mk-btn" id="mkPubblicaV">' + h(tr('pubblica_versione', { v: M.version + 1 })) + '</button></div></section>';
            o += '<section class="mk-blocco" style="margin-top:14px"><h2>' + h(tr(M.status === 'withdrawn' ? 'rimetti_tit' : 'ritira_tit')) + '</h2><p style="margin:0 0 10px;color:var(--text-2);font-size:14px;line-height:1.4">' + h(tr(M.status === 'withdrawn' ? 'rimetti_sub' : 'ritira_sub')) + '</p>' +
                '<button type="button" class="mk-btn ' + (M.status === 'withdrawn' ? '' : 'is-rosso') + '" id="mkRitira">' + h(tr(M.status === 'withdrawn' ? 'rimetti' : 'ritira')) + '</button></section>';
            dove.innerHTML = o;
            contatori();
            if (M.kind === 'deck') {
                /* le immagini per scegliere la copertina: dal mazzo sorgente di adesso */
                var fonte = null;
                tuttiMazzi(D.fonti).forEach(function (f) { if (f.listing && f.listing.code === M.code) fonte = f; });
                if (fonte) api('sources/' + fonte.type + '/' + fonte.id).then(function (r) {
                    st.dett = r.deck; st.fonte = fonte;
                    if (M.cover.url) r.deck.images.forEach(function (im) { if (M.cover.url.indexOf(encodeURIComponent(im.file)) !== -1) st.cover_image = im.file; });
                    var sez = $('#mkSalvaDett').closest('.mk-blocco');
                    var azioni = $('.mk-azioni', sez);
                    var vecchio = $('#mkCopertineCampo'); if (vecchio) vecchio.remove();
                    var tmp = document.createElement('div');
                    tmp.innerHTML = campiDettagli(true);
                    var c = $('#mkCopertineCampo', tmp);
                    if (c) sez.insertBefore(c, $('#mkErr', sez));
                    void azioni;
                }).catch(function () {});
            }
            if (location.hash === '#versione') setTimeout(function () { var v = $('#versione'); if (v) v.scrollIntoView({ behavior: 'smooth' }); }, 200);
        }
        if (M) {
            modifica();
            var pdfV = null;
            dove.addEventListener('change', function (e) {
                if (e.target.id === 'mkPdfV') {
                    pdfV = e.target.files && e.target.files[0] || null;
                    $('#mkPdfNomeV').textContent = pdfV ? pdfV.name + ' · ' + peso(pdfV.size) : tr('scegli_pdf');
                    if (pdfV) disegnaPagine(pdfV);
                }
            });
            dove.addEventListener('click', function (e) {
                var b = e.target.closest('button'); if (!b) return;
                if (b.id === 'mkSalvaDett') {
                    leggiDettagli();
                    if (st.title.length < 3) { errVisibile({ field: 'title' }); return; }
                    var corpo = { title: st.title, description: st.description, subject: st.subject, school: st.school, tags: st.tags.join(','), anonymous: st.anonymous ? 1 : 0 };
                    if (M.kind === 'deck' && st.dett) corpo.cover_image = st.cover_image || '';
                    var opz;
                    if (M.kind === 'notes') {
                        var fd = new FormData();
                        Object.keys(corpo).forEach(function (k) { fd.append(k, corpo[k]); });
                        fd.append('color', st.color);
                        if (st.copertinaFile) fd.append('cover', st.copertinaFile, st.copertinaFile.name);
                        opz = { method: 'POST', form: fd };
                    } else opz = { method: 'POST', body: corpo };
                    carica(b, true);
                    api('listings/' + M.code + '/edit', opz).then(function () { toast(tr('modifiche_salvate')); })
                        .catch(errVisibile).finally(function () { carica(b, false); });
                } else if (b.id === 'mkPubblicaV') {
                    var note = $('#mkNoteNuova').value;
                    var opz2;
                    if (M.kind === 'notes') {
                        if (!pdfV) { toast(tr('scegli_pdf')); return; }
                        var fd2 = new FormData();
                        fd2.append('version_notes', note); fd2.append('file', pdfV, pdfV.name);
                        st.pagine.forEach(function (bl, i) { fd2.append('preview[]', bl, 'p' + (i + 1) + '.jpg'); });
                        opz2 = { method: 'POST', form: fd2 };
                    } else opz2 = { method: 'POST', body: { version_notes: note } };
                    carica(b, true);
                    api('listings/' + M.code + '/versions', opz2).then(function (r) {
                        toast(tr('versione_pubblicata', { v: r.version }));
                        setTimeout(function () { location.href = urlScheda(M.code); }, 900);
                    }).catch(function (err) { carica(b, false); errVisibile(err); });
                } else if (b.id === 'mkRitira') {
                    var ritira = M.status !== 'withdrawn';
                    if (ritira && !confirm(tr('ritira_conferma'))) return;
                    carica(b, true);
                    api('listings/' + M.code + '/withdraw', { method: 'POST', body: { withdrawn: ritira } }).then(function () {
                        M.status = ritira ? 'withdrawn' : 'published'; toast(tr(ritira ? 'ritirato' : 'rimesso')); modifica();
                    }).catch(function (err) { carica(b, false); toast(errore(err)); });
                } else if (b.parentNode && b.parentNode.id === 'mkScuola') {
                    st.school = b.getAttribute('data-v');
                    $$('button', b.parentNode).forEach(function (x) { x.classList.toggle('is-on', x === b); });
                } else if (b.hasAttribute('data-cop')) {
                    st.cover_image = b.getAttribute('data-cop') || null;
                    $$('.mk-copertine button', dove).forEach(function (x) { x.classList.toggle('is-on', x === b); });
                } else if (b.hasAttribute('data-c')) {
                    st.color = b.getAttribute('data-c');
                    $$('#mkColori button').forEach(function (x) { x.classList.toggle('is-on', x === b); });
                }
            });
            return;
        }

        /* si arriva da un mazzo («Offri nel Mercato»): si salta la scelta */
        if (D.mazzo) {
            tuttiMazzi(D.fonti).forEach(function (f) { if (f.id === D.mazzo.id && f.type === D.mazzo.type) st.fonte = f; });
            if (st.fonte) { st.kind = 'deck'; st.passo = 1; }
        }
        mostra();
    }

    /* ============================== LA LIBRERIA ============================== */

    function paginaMia() {
        var dove = $('#mkMia');
        var tab = D.tab || 'library';
        var dati = { lib: null, miei: null };

        function segna() {
            $$('#mkSchede button').forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-tab') === tab); b.setAttribute('aria-selected', b.getAttribute('data-tab') === tab ? 'true' : 'false'); });
            history.replaceState(null, '', location.pathname + '?tab=' + tab);
        }
        function riga(l, azioni, sotto, extra) {
            return '<div class="mk-riga"><div data-apri="' + h(l.code) + '">' + copertina(l, { senzaBadge: true }) + '</div><div class="mk-riga-corpo">' +
                '<div class="mk-riga-tit" data-apri="' + h(l.code) + '">' + h(l.title) + '</div><div class="mk-riga-sub">' + sotto + '</div>' + (extra || '') +
                '<div class="mk-riga-az">' + azioni + '</div></div></div>';
        }
        function disegna() {
            segna();
            if (tab === 'mine') {
                if (!dati.miei) { dove.innerHTML = '<div class="mk-sk" style="height:110px"></div>'; return; }
                if (dati.blocked) { dove.innerHTML = vuoto('bandiera', tr('bloccato_tit'), tr('bloccato_testo')); return; }
                if (!dati.miei.length) { dove.innerHTML = vuoto('carte', tr('vuoto_miei_tit'), tr('vuoto_miei_testo'), '<a class="mk-btn" href="sell.php">' + h(tr('offri_primo')) + '</a>'); return; }
                dove.innerHTML = '<div class="mk-righe">' + dati.miei.map(function (l) {
                    var sotto = '<span class="mk-pill-stato s-' + h(l.status) + '">' + h(tr('stato_' + l.status)) + '</span> · v' + l.version + ' · ' +
                        h(trn('ottenuto_n', (l.gets))) + (l.gets_week ? ' · ' + h(tr('settimana_n', { n: l.gets_week })) : '') +
                        (l.rating.count ? ' · ★ ' + l.rating.avg : '');
                    var extra = l.removed_reason ? '<div class="mk-stato is-rosso" style="margin:6px 0 0;padding:8px 10px;font-size:13px">' + h(tr('stato_rimosso')) + ': ' + h(l.removed_reason) + '</div>' : '';
                    if (l.kind === 'deck' && !l.source_deck && l.status !== 'removed') extra += '<div class="mk-prezzo-nota" style="margin:6px 0 0">' + ic('info') + '<span>' + h(tr('sorgente_sparita')) + '</span></div>';
                    var az = l.status === 'removed' ? '' :
                        '<a class="mk-btn is-piccolo is-tenue" href="sell.php?edit=' + h(l.code) + '">' + ic('matita') + h(tr('modifica')) + '</a>' +
                        '<a class="mk-btn is-piccolo is-accento-tenue" href="sell.php?edit=' + h(l.code) + '#versione">' + ic('aggiorna') + h(tr('nuova_versione')) + '</a>' +
                        '<button type="button" class="mk-btn is-piccolo is-tenue" data-copia="' + h(l.link) + '">' + ic('link') + h(tr('copia_link')) + '</button>';
                    return riga(l, az, sotto, extra);
                }).join('') + '</div>';
                return;
            }
            if (!dati.lib) { dove.innerHTML = '<div class="mk-sk" style="height:110px"></div>'; return; }
            if (tab === 'saved') {
                if (!dati.lib.saved.length) { dove.innerHTML = vuoto('cuore', tr('vuoto_salvati_tit'), tr('vuoto_salvati_testo'), '<a class="mk-btn" href="index.php">' + h(tr('vai_al_mercato')) + '</a>'); return; }
                dove.innerHTML = '<div class="mk-griglia">' + dati.lib.saved.map(carta).join('') + '</div>';
                return;
            }
            var ott = dati.lib.obtained;
            if (!ott.length) { dove.innerHTML = vuoto('libreria', tr('vuoto_libreria_tit'), tr('vuoto_libreria_testo'), '<a class="mk-btn" href="index.php">' + h(tr('vai_al_mercato')) + '</a>'); return; }
            dove.innerHTML = '<div class="mk-righe">' + ott.map(function (l) {
                var sotto = h(l.author ? tr('di_autore', { nome: l.author }) : tr('anonimo')) + ' · ' + h(tr('ottenuto_il', { v: l.obtained, quando: quando(l.got_at) }));
                var extra = '';
                if (l.update_available) extra = '<div class="mk-aggiorna">' + ic('aggiorna') + '<span>' + h(tr('aggiornamento_disponibile', { v: l.version })) + '</span><button type="button" class="mk-btn is-piccolo" data-ottieni="' + h(l.code) + '">' + h(tr('ottieni_versione', { v: l.version })) + '</button></div>';
                if (l.status === 'removed') extra += '<div class="mk-stato is-rosso" style="margin:6px 0 0;padding:8px 10px;font-size:13px">' + h(tr('rimosso_ma_tuo')) + '</div>';
                var az = '';
                if (l.kind === 'notes') az = '<a class="mk-btn is-piccolo" href="' + h(urlFile(l.code)) + '" target="_blank" rel="noopener">' + ic('occhio') + h(tr('apri_appunti')) + '</a>';
                else {
                    var u = urlMazzo(l, l.deck_id, l.course_id);
                    az = u ? '<a class="mk-btn is-piccolo" href="' + h(u) + '">' + ic('apri') + h(tr('apri_mazzo')) + '</a>' : '<span class="mk-riga-sub">' + h(tr('mazzo_cancellato')) + '</span>';
                }
                az += '<a class="mk-btn is-piccolo is-tenue" href="' + h(urlScheda(l.code)) + '#mkRecensioni">' + h(tr('recensisci')) + '</a>';
                return riga(l, az, sotto, extra);
            }).join('') + '</div>';
        }
        function carica0() {
            if (tab === 'mine' && !dati.miei) api('mine').then(function (r) { dati.miei = r.listings; dati.blocked = r.blocked; disegna(); }).catch(function (e) { dove.innerHTML = vuoto('info', errore(e), ''); });
            else if (tab !== 'mine' && !dati.lib) api('library').then(function (r) {
                dati.lib = r;
                var n = r.obtained.filter(function (l) { return l.update_available; }).length;
                var b = $('#mkTabAgg'); if (b) { b.hidden = !n; b.textContent = n; }
                disegna();
            }).catch(function (e) { dove.innerHTML = vuoto('info', errore(e), ''); });
        }
        $('#mkSchede').addEventListener('click', function (e) {
            var b = e.target.closest('button[data-tab]'); if (!b) return;
            tab = b.getAttribute('data-tab'); disegna(); carica0();
        });
        dove.addEventListener('click', function (e) {
            var c = e.target.closest('[data-copia]');
            if (c) { var u = location.origin + c.getAttribute('data-copia'); if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { toast(tr('link_copiato')); }); return; }
            var o = e.target.closest('[data-ottieni]');
            if (o) {
                e.stopPropagation();
                carica(o, true);
                api('listings/' + o.getAttribute('data-ottieni') + '/get', { method: 'POST', body: {} }).then(function () {
                    toast(tr('ottenuto_mazzo')); dati.lib = null; carica0();
                }).catch(function (err) { carica(o, false); toast(errore(err)); });
            }
        });
        disegna(); carica0();
    }

    /* ============================== LA MODERAZIONE ============================== */

    function paginaModera() {
        var dove = $('#mkModera');
        var stato = 'open';
        function disegna(r) {
            $$('#mkSchede button').forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-tab') === stato); });
            var o = '';
            if (!r.reports.length) o += vuoto('spunta', tr('mod_vuoto'), '');
            o += '<div class="mk-righe">' + r.reports.map(function (x) {
                return '<div class="mk-riga" style="flex-direction:column;gap:6px"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="mk-pill-stato s-removed">' + h(tr('motivo_' + x.reason)) + '</span>' +
                    '<a class="mk-riga-tit" href="' + h(urlScheda(x.code)) + '">' + h(x.title) + '</a><span class="mk-pill-stato s-' + h(x.listing_status) + '">' + h(tr('stato_' + x.listing_status)) + '</span></div>' +
                    '<div class="mk-riga-sub">' + h(tr('mod_autore', { nome: x.author_username || '?', n: x.reports_total })) + ' · ' + h(quando(x.created_at)) + '</div>' +
                    (x.body ? '<p style="margin:0;font-size:14px;line-height:1.4">' + h(x.body) + '</p>' : '') +
                    '<div class="mk-riga-az">' +
                    (x.status === 'open' ? '<button type="button" class="mk-btn is-piccolo is-tenue" data-rep="' + x.id + '" data-st="dismissed">' + h(tr('mod_scarta')) + '</button><button type="button" class="mk-btn is-piccolo is-tenue" data-rep="' + x.id + '" data-st="done">' + h(tr('mod_risolta')) + '</button>' : '<button type="button" class="mk-btn is-piccolo is-tenue" data-rep="' + x.id + '" data-st="open">' + h(tr('mod_riapri')) + '</button>') +
                    (x.listing_status !== 'removed' ? '<button type="button" class="mk-btn is-piccolo is-rosso" data-togli="' + h(x.code) + '">' + h(tr('mod_togli')) + '</button>' : '') +
                    '<button type="button" class="mk-btn is-piccolo is-rosso" data-blocca="' + x.author_id + '">' + h(tr('mod_blocca')) + '</button>' +
                    '</div></div>';
            }).join('') + '</div>';
            if (r.blocked.length) {
                o += '<section class="mk-sez"><div class="mk-sez-tit"><h2>' + h(tr('mod_bloccati')) + '</h2></div><div class="mk-righe">' + r.blocked.map(function (b) {
                    return '<div class="mk-riga" style="align-items:center"><div class="mk-riga-corpo"><div class="mk-riga-tit">' + h(b.username || ('#' + b.user_id)) + '</div><div class="mk-riga-sub">' + h(b.reason) + ' · ' + h(quando(b.blocked_at)) + '</div></div>' +
                        '<button type="button" class="mk-btn is-piccolo is-tenue" data-sblocca="' + b.user_id + '">' + h(tr('mod_sblocca')) + '</button></div>';
                }).join('') + '</div></section>';
            }
            dove.innerHTML = o;
        }
        function carica0() {
            dove.innerHTML = '<div class="mk-sk" style="height:110px"></div>';
            api('mod?status=' + stato).then(disegna).catch(function (e) { dove.innerHTML = vuoto('info', errore(e), ''); });
        }
        $('#mkSchede').addEventListener('click', function (e) {
            var b = e.target.closest('button[data-tab]'); if (!b) return;
            stato = b.getAttribute('data-tab'); carica0();
        });
        dove.addEventListener('click', function (e) {
            var b = e.target.closest('button'); if (!b) return;
            var p = null;
            if (b.hasAttribute('data-rep')) p = api('mod/reports/' + b.getAttribute('data-rep'), { method: 'POST', body: { status: b.getAttribute('data-st') } });
            else if (b.hasAttribute('data-togli')) { var m = prompt(tr('mod_motivo')); if (m === null) return; p = api('mod/listings/' + b.getAttribute('data-togli'), { method: 'POST', body: { remove: true, reason: m } }); }
            else if (b.hasAttribute('data-blocca')) { var m2 = prompt(tr('mod_motivo')); if (m2 === null) return; p = api('mod/users/' + b.getAttribute('data-blocca'), { method: 'POST', body: { blocked: true, reason: m2 } }); }
            else if (b.hasAttribute('data-sblocca')) p = api('mod/users/' + b.getAttribute('data-sblocca'), { method: 'POST', body: { blocked: false } });
            if (!p) return;
            carica(b, true);
            p.then(function () { toast(tr('fatto')); carica0(); }).catch(function (err) { carica(b, false); toast(errore(err)); });
        });
        carica0();
    }

    var pagina = document.body.getAttribute('data-pagina');
    if (pagina === 'negozio') paginaNegozio();
    else if (pagina === 'scheda') paginaScheda();
    else if (pagina === 'offri') paginaOffri();
    else if (pagina === 'mia') paginaMia();
    else if (pagina === 'modera') paginaModera();
})();
