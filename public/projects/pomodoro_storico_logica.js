/* pomodoro_storico_logica.js — i conti dello storico dei pomodori, senza pagina:
 * date, filtri, ricerca, settimane, progetti, «da controllare».
 *
 * Le sessioni sono { id, s, f, sec, p, man, mode }: inizio e fine come li scrive
 * il server («2026-12-27 08:02:11»), secondi, progetto (0 = nessuno), provenienza
 * (0 misurata, 1 a mano, 2 fermata dall'app) e modo (0 timer, 1 cronometro, 2 flashcard).
 * I progetti sono { id: { nome, colore, padre } }. Il giorno di una sessione e'
 * sempre quello in cui e' COMINCIATA.
 *
 * L'app ha gli stessi conti in src/features/pomodoro/historyLogic.ts.
 */
(function (radice) {
    'use strict';

    function due(n) { return String(n).padStart(2, '0'); }
    function ms(g) { return Date.UTC(+g.slice(0, 4), +g.slice(5, 7) - 1, +g.slice(8, 10)); }
    function daMs(t) { var d = new Date(t); return d.getUTCFullYear() + '-' + due(d.getUTCMonth() + 1) + '-' + due(d.getUTCDate()); }
    function piu(g, n) { return daMs(ms(g) + n * 86400000); }
    function giornoSett(g) { return (new Date(ms(g)).getUTCDay() + 6) % 7; }           // 0 = lunedi'
    function lunedi(g) { return piu(g, -giornoSett(g)); }
    function primoMese(g) { return g.slice(0, 8) + '01'; }
    function mesePiu(g, n) { var a = +g.slice(0, 4), m = +g.slice(5, 7) - 1 + n; return new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 10); }
    function fineMese(g) { return piu(mesePiu(g, 1), -1); }
    function giorno(x) { return x.s.slice(0, 10); }
    function minuti(ora) { return +ora.slice(0, 2) * 60 + +ora.slice(3, 5); }
    function ora(m) { m = ((m % 1440) + 1440) % 1440; return due(Math.floor(m / 60)) + ':' + due(m % 60); }
    function durata(sec) { var m = Math.floor(Math.max(0, sec) / 60), h = Math.floor(m / 60); return h ? h + 'h ' + (m % 60) + 'm' : m + 'm'; }
    function somma(L) { return L.reduce(function (t, x) { return t + x.sec; }, 0); }
    function piega(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }

    /* ---------------- progetti ---------------- */
    function strada(P, id) {
        var out = [], g = 0;
        while (P[id] && g++ < 40) { out.unshift(id); id = P[id].padre; }
        return out;
    }
    function discendenti(P, id) {
        var figli = {}, out = {}, pila = [id];
        Object.keys(P).forEach(function (k) { (figli[P[k].padre] = figli[P[k].padre] || []).push(+k); });
        while (pila.length) { var c = pila.pop(); if (out[c]) continue; out[c] = true; pila = pila.concat(figli[c] || []); }
        return out;
    }

    /* ---------------- filtri ----------------
       F = { quando: all|today|week|month|custom, da, a, prog: 0 tutti | -1 nessuno | id,
             lung: any|u30|mid|o60, come: any|timer|crono|flash|mano } */
    function vuoto() { return { quando: 'all', da: '', a: '', prog: 0, lung: 'any', come: 'any' }; }
    function quanti(F) { return (F.quando !== 'all') + (F.prog !== 0) + (F.lung !== 'any') + (F.come !== 'any'); }
    function periodo(F, oggi) {
        if (F.quando === 'today') return [oggi, oggi];
        if (F.quando === 'week') return [lunedi(oggi), piu(lunedi(oggi), 6)];
        if (F.quando === 'month') return [primoMese(oggi), fineMese(oggi)];
        if (F.quando === 'custom' && F.da) return [F.da, F.a || F.da];
        return null;
    }
    /* C = quello che ha capito la ricerca (cerca), o null */
    function filtra(S, F, C, P, oggi) {
        var per = periodo(F, oggi), sotto = F.prog > 0 ? discendenti(P, F.prog) : null;
        return S.filter(function (x) {
            var g = giorno(x), m = x.sec / 60;
            if (per && (g < per[0] || g > per[1])) return false;
            if (F.prog === -1 && x.p) return false;
            if (sotto && !sotto[x.p]) return false;
            if (F.lung === 'u30' && m >= 30) return false;
            if (F.lung === 'mid' && (m < 30 || m > 60)) return false;
            if (F.lung === 'o60' && m <= 60) return false;
            if (F.come === 'mano' ? x.man !== 1 : F.come === 'crono' ? (x.man === 1 || x.mode !== 1) : F.come === 'timer' ? (x.man === 1 || x.mode !== 0) : F.come === 'flash' ? (x.man === 1 || x.mode !== 2) : false) return false;
            if (!C) return true;
            if (C.date && (g < C.date.da || g > C.date.a)) return false;
            if (C.dur && (m < C.dur.min || m > C.dur.max)) return false;
            if (C.prog && !(C.prog.ids ? C.prog.ids[x.p] : !x.p)) return false;
            return true;
        });
    }

    /* ---------------- la ricerca: «physics this week», «ieri», «oltre 1h» ---------------- */
    var MESI = [['january', 'gennaio'], ['february', 'febbraio'], ['march', 'marzo'], ['april', 'aprile'], ['may', 'maggio'], ['june', 'giugno'], ['july', 'luglio'],
        ['august', 'agosto'], ['september', 'settembre'], ['october', 'ottobre'], ['november', 'novembre'], ['december', 'dicembre']];
    var GIORNI = [['monday', 'lunedi'], ['tuesday', 'martedi'], ['wednesday', 'mercoledi'], ['thursday', 'giovedi'], ['friday', 'venerdi'], ['saturday', 'sabato'], ['sunday', 'domenica']];
    function cerca(testo, P, oggi) {
        var t = ' ' + piega(testo).replace(/\s+/g, ' ').trim() + ' ', C = { date: null, dur: null, prog: null };
        if (t.trim() === '') return null;
        function prendi(re, fa) {
            var m = re.exec(t);
            if (!m) return false;
            if (fa(m) === false) return false;
            t = (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/\s+/g, ' ');
            return true;
        }
        function data(da, a) { return function (m) { C.date = { da: da, a: a, parole: m[0].trim() }; }; }
        var lun = lunedi(oggi), mese = primoMese(oggi);
        prendi(/ (last|ultimi) (\d{1,3}) (days|giorni)(?= )/, function (m) { data(piu(oggi, 1 - m[2]), oggi)(m); })
        || prendi(/ (today|oggi)(?= )/, data(oggi, oggi))
        || prendi(/ (yesterday|ieri)(?= )/, data(piu(oggi, -1), piu(oggi, -1)))
        || prendi(/ (this week|questa settimana)(?= )/, data(lun, piu(lun, 6)))
        || prendi(/ (last week|settimana scorsa|scorsa settimana)(?= )/, data(piu(lun, -7), piu(lun, -1)))
        || prendi(/ (this month|questo mese)(?= )/, data(mese, fineMese(oggi)))
        || prendi(/ (last month|mese scorso|scorso mese)(?= )/, data(mesePiu(oggi, -1), piu(mese, -1)))
        || prendi(/ (\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{4}))?(?= )/, function (m) { return unGiorno(m, +m[1], +m[2], m[3]); })
        || MESI.some(function (n, i) {
            var nomi = '(' + n[0] + '|' + n[1] + '|' + n[0].slice(0, 3) + '|' + n[1].slice(0, 3) + ')';
            return prendi(new RegExp(' (\\d{1,2}) ' + nomi + '(?: (\\d{4}))?(?= )'), function (m) { return unGiorno(m, +m[1], i + 1, m[3]); })
                || prendi(new RegExp(' ' + nomi + ' (\\d{1,2})(?= )'), function (m) { return unGiorno(m, +m[2], i + 1); })
                || prendi(new RegExp(' (' + n[0] + '|' + n[1] + ')(?: (\\d{4}))?(?= )'), function (m) {
                    var a = +(m[2] || oggi.slice(0, 4)), g = a + '-' + due(i + 1) + '-01';
                    if (!m[2] && g > oggi) g = (a - 1) + g.slice(4);
                    data(g, fineMese(g))(m);
                });
        })
        || GIORNI.some(function (n, i) {
            return prendi(new RegExp(' (' + n[0] + '|' + n[1] + ')(?= )'), function (m) { var g = piu(oggi, -((giornoSett(oggi) - i + 7) % 7)); data(g, g)(m); });
        });
        function unGiorno(m, g, me, anno) {
            if (g < 1 || g > 31 || me < 1 || me > 12) return false;
            var d = (anno || oggi.slice(0, 4)) + '-' + due(me) + '-' + due(g);
            if (daMs(ms(d)) !== d) return false;                    // 31 aprile
            if (!anno && d > oggi) d = (+d.slice(0, 4) - 1) + d.slice(4);
            data(d, d)(m);
        }
        var N = '(\\d+(?:[.,]\\d+)?) ?(h|hours?|ore|ora|m|min|minutes|minuti)(?: ?(\\d{1,2}) ?(?:m|min)?)?(?= )';
        var quanto = function (m, i) { var n = parseFloat(m[i].replace(',', '.')); return /^(h|o)/.test(m[i + 1]) ? n * 60 + +(m[i + 2] || 0) : n; };
        prendi(new RegExp(' (?:over|more than|longer than|oltre|piu di|>) ?' + N), function (m) { C.dur = { min: quanto(m, 1), max: 1e9, parole: m[0].trim() }; })
        || prendi(new RegExp(' (?:under|less than|shorter than|sotto|meno di|<) ?' + N), function (m) { C.dur = { min: 0, max: quanto(m, 1), parole: m[0].trim() }; });
        prendi(/ (no project|without project|nessun progetto|senza progetto)(?= )/, function (m) { C.prog = { ids: null, id: -1, parole: m[0].trim() }; });

        var resto = t.trim();
        if (resto && !C.prog) {
            var parole = resto.split(' '), ids = {}, diretti = [];
            Object.keys(P).forEach(function (k) {
                var via = piega(strada(P, +k).map(function (i) { return P[i].nome; }).join(' ')), nome = piega(P[k].nome);
                if (parole.every(function (w) { return via.indexOf(w) >= 0; })) {
                    ids[k] = true;
                    if (parole.some(function (w) { return nome.indexOf(w) >= 0; })) diretti.push(+k);
                }
            });
            /* un solo progetto (gli altri trovati stanno dentro di lui): si mostra lui, col suo colore */
            var cima = diretti.filter(function (k) { return !diretti.some(function (o) { return o !== k && strada(P, k).indexOf(o) >= 0; }); });
            C.prog = { ids: ids, id: cima.length === 1 ? cima[0] : 0, parole: resto };
        }
        return C;
    }

    /* ---------------- raggruppare ---------------- */
    function perGiorno(S) {
        var out = [], ult = null;
        S.forEach(function (x) { var g = giorno(x); if (!ult || ult.g !== g) out.push(ult = { g: g, sec: 0, righe: [] }); ult.sec += x.sec; ult.righe.push(x); });
        return out;
    }
    /* ogni settimana: i suoi giorni, i secondi di lunedi'...domenica (barre) e il mese sotto cui sta,
       che per una settimana a cavallo e' quello in cui si e' studiato di piu' */
    function settimane(S) {
        var out = [], ult = null;
        perGiorno(S).forEach(function (d) {
            var l = lunedi(d.g);
            if (!ult || ult.lun !== l) out.push(ult = { lun: l, sec: 0, giorni: [], barre: [0, 0, 0, 0, 0, 0, 0], mese: '' });
            ult.sec += d.sec; ult.giorni.push(d); ult.barre[giornoSett(d.g)] += d.sec;
        });
        out.forEach(function (w) {
            var m = perMese([].concat.apply([], w.giorni.map(function (d) { return d.righe; })));
            w.mese = Object.keys(m).sort(function (a, b) { return m[b] - m[a] || (a < b ? 1 : -1); })[0];
        });
        return out;
    }
    /* { primo del mese: secondi } */
    function perMese(S) {
        var out = {};
        S.forEach(function (x) { var m = primoMese(giorno(x)); out[m] = (out[m] || 0) + x.sec; });
        return out;
    }
    /* un giorno diviso per progetto, dal piu' studiato: le barre della settimana */
    function fette(L) {
        var per = {};
        L.forEach(function (x) { per[x.p] = (per[x.p] || 0) + x.sec; });
        return Object.keys(per).map(function (k) { return { p: +k, sec: per[k] }; }).sort(function (a, b) { return b.sec - a.sec; });
    }
    /* La vista Progetti: chi sta dentro a un sotto-progetto si conta nel progetto di secondo livello
       (Polimi › Fisica › Esercizi va in Fisica), che e' quello che si dice «sto studiando». */
    function gruppi(S, P) {
        var per = {};
        S.forEach(function (x) {
            var v = strada(P, x.p), k = v.length > 1 ? v[1] : (v[0] || 0);
            (per[k] = per[k] || { p: k, sec: 0, righe: [] }).righe.push(x); per[k].sec += x.sec;
        });
        return Object.keys(per).map(function (k) { return per[k]; }).sort(function (a, b) { return (a.p === 0) - (b.p === 0) || b.sec - a.sec; });
    }
    /* La vista Progetti ad albero: ogni progetto col tempo suo e di quelli che ha dentro.
       { p, sec, righe: le sue, figli: [...] }, dal piu' studiato; «nessun progetto» in fondo.
       radice: aperto da un progetto si parte da lui, non dai suoi padri. */
    function albero(S, P, radice) {
        var per = {}, cime = [];
        function nodo(p, dove) { if (!per[p]) dove.push(per[p] = { p: p, sec: 0, righe: [], figli: [] }); return per[p]; }
        S.forEach(function (x) {
            var v = strada(P, x.p), da = radice ? v.indexOf(radice) : 0, dove = cime, n = null;
            v = v.slice(Math.max(0, da));
            (v.length ? v : [0]).forEach(function (p) { n = nodo(p, dove); n.sec += x.sec; dove = n.figli; });
            n.righe.push(x);
        });
        (function ordina(L) { L.sort(function (a, b) { return (a.p === 0) - (b.p === 0) || b.sec - a.sec; }); L.forEach(function (n) { ordina(n.figli); }); })(cime);
        return cime;
    }
    /* Da controllare, solo degli ultimi sette giorni: quelle fermate dall'app e quelle senza progetto,
       con la proposta (il progetto della sessione piu' vicina prima, se no dopo). */
    function daControllare(S, oggi) {
        var da = piu(oggi, -6);
        return S.filter(function (x) { return giorno(x) >= da && (x.man === 2 || !x.p); }).map(function (x) {
            if (x.p) return { x: x, tipo: 'ferma', prog: 0 };
            var i = S.indexOf(x), k;
            for (k = i + 1; k < S.length && giorno(S[k]) >= piu(giorno(x), -7); k++) if (S[k].p) return { x: x, tipo: 'senza', prog: S[k].p };
            for (k = i - 1; k >= 0; k--) if (S[k].p) return { x: x, tipo: 'senza', prog: S[k].p };
            return { x: x, tipo: 'senza', prog: 0 };
        });
    }
    /* la sessione che si accavalla a [ini, ini+dur) di quel giorno, o null */
    function accavalla(S, g, ini, dur, tranne) {
        return S.find(function (x) {
            if (giorno(x) !== g || x.id === tranne) return false;
            var a = minuti(x.s.slice(11)), b = a + Math.max(1, Math.round(x.sec / 60));
            return a < ini + dur && ini < b;
        }) || null;
    }

    radice.PhLogica = { due: due, piu: piu, giornoSett: giornoSett, lunedi: lunedi, primoMese: primoMese, mesePiu: mesePiu, fineMese: fineMese, giorno: giorno, minuti: minuti, ora: ora,
        durata: durata, somma: somma, piega: piega, strada: strada, discendenti: discendenti, vuoto: vuoto, quanti: quanti, periodo: periodo, filtra: filtra, cerca: cerca,
        perGiorno: perGiorno, settimane: settimane, perMese: perMese, fette: fette, gruppi: gruppi, albero: albero, daControllare: daControllare, accavalla: accavalla };
})(typeof window === 'undefined' ? globalThis : window);
