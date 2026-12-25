/* I SUONI delle parole inglesi, per la partita a voce.

   Il microfono scrive spesso una parola diversa che SUONA uguale o quasi:
   «were» o «wear» per «where», «chin», «she», «hi» o «ee» per «shin». Qui la
   parola sentita e quella attesa si confrontano per come si pronunciano, non
   per come si scrivono. Le pronunce sono in fc_sounds.json (una lettera per
   suono); una parola che non c'e' si legge con le regole di leggi().

   L'app ha lo stesso codice in src/features/flashcards/voice/sounds.ts: una
   modifica qui va fatta anche li' (i casi in tests lo controllano). */
(function (root) {
    'use strict';

    /* quanto costa sentire un suono al posto di un altro: 0 = uguali, 1 = niente a che vedere */
    var VICINI = {
        /* vocali */
        'ac': .1, 'Ii': .15, 'Uu': .15, '^a': .15, 'E@': .2, '^@': .25, '^E': .3, '^I': .3, '^U': .25, '^c': .3, 'oc': .2, 'o^': .35, 'oa': .35,
        'ou': .4, 'oU': .4, 'eE': .25, 'eI': .35, 'e@': .3, 'ei': .4, 'Ya': .3, 'YI': .45, 'Yi': .5, 'Ye': .35, 'Y^': .4, 'Wa': .3, 'Wo': .35, 'W^': .35, 'Wc': .35, 'Oc': .3,
        'Oo': .35, 'OY': .4, 'EI': .25, 'Ei': .4, '@a': .25, '@I': .45, 'cU': .35, 'cu': .45, '^u': .45, '^i': .45, '^e': .45,
        /* consonanti: la stessa con e senza voce */
        'bp': .2, 'dt': .2, 'gk': .2, 'vf': .2, 'zs': .15, 'DT': .15, 'ZS': .2, 'JC': .2,
        /* consonanti che si scambiano (anche per chi parla con l'accento italiano) */
        'Tt': .3, 'Td': .4, 'Tf': .25, 'Ts': .3, 'TS': .4, 'Dd': .2, 'Dv': .3, 'Dz': .3, 'Dt': .35, 'vw': .3, 'vb': .3, 'fp': .4, 'sS': .3, 'zZ': .3, 'zJ': .4,
        'SC': .25, 'ZJ': .2, 'SJ': .35, 'Ct': .4, 'Jd': .4, 'Cs': .45, 'Jy': .35, 'mn': .25, 'nN': .15, 'mN': .35, 'lr': .4, 'rw': .35, 'lw': .4, 'ln': .5,
        'hS': .5, 'hf': .4, 'hs': .5, 'hT': .45, 'hk': .5, 'kt': .4, 'pt': .45, 'pk': .45, 'bd': .4, 'bg': .45, 'dg': .4, 'nd': .5, 'mb': .5, 'gJ': .5, 'kC': .5, 'st': .5, 'sf': .45,
        /* tra le due */
        'yi': .3, 'yI': .35, 'wu': .3, 'wU': .35, 'r^': .3, 'lo': .4, 'lU': .4, 'l^': .45
    };
    var COSTO = {};
    Object.keys(VICINI).forEach(function (k) { COSTO[k] = VICINI[k]; COSTO[k[1] + k[0]] = VICINI[k]; });
    var VOCALI = 'a@^cWYEeIioOUu';
    function vocale(c) { return VOCALI.indexOf(c) !== -1; }
    function cambia(a, b) {
        if (a === b) return 0;
        var c = COSTO[a + b];
        if (c !== undefined) return c;
        return vocale(a) !== vocale(b) ? 1.2 : vocale(a) ? .7 : 1;
    }
    /* quanto costa un suono perso (o in piu'): l'acca, la r dopo una vocale e la fine della parola si perdono spesso */
    function manca(s, i) {
        var c = s[i], fine = i === s.length - 1;
        if (c === 'h') return .3;
        if (c === 'r' && i > 0 && vocale(s[i - 1])) return .15;
        if (c === '^') return .35;
        if (c === 'y' || c === 'w') return .35;
        if (vocale(c)) return .8;
        if (fine) return c === 't' || c === 'd' ? .3 : .5;
        if ((c === 't' || c === 'd') && !vocale(s[i + 1] || '')) return .35;
        return .8;
    }
    /* 0 = suonano uguali; diviso per la lunghezza, cosi' un suono sbagliato conta meno in una parola lunga */
    function distanza(a, b) {
        var n = a.length, m = b.length, i, j;
        if (!n || !m) return 1;
        var riga = [0];
        for (j = 1; j <= m; j++) riga[j] = riga[j - 1] + manca(b, j - 1);
        for (i = 1; i <= n; i++) {
            var prima = riga[0];
            riga[0] += manca(a, i - 1);
            for (j = 1; j <= m; j++) {
                var su = riga[j];
                riga[j] = Math.min(su + manca(a, i - 1), riga[j - 1] + manca(b, j - 1), prima + cambia(a[i - 1], b[j - 1]));
                prima = su;
            }
        }
        return Math.min(1, riga[m] * 2 / (n + m));
    }

    /* ---------- da una parola ai suoi suoni ---------- */
    var DIZ = null, NOTE = {};
    function carica(dati) {
        DIZ = Object.create(null);
        NOTE = Object.create(null);
        var p = String(dati.words || '').split(' ');
        for (var i = 0; i + 1 < p.length; i += 2) DIZ[p[i]] = p[i + 1];
    }
    var NUMERI = { '0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine', '10': 'ten', '11': 'eleven', '12': 'twelve',
        '13': 'thirteen', '14': 'fourteen', '15': 'fifteen', '16': 'sixteen', '17': 'seventeen', '18': 'eighteen', '19': 'nineteen', '20': 'twenty', '30': 'thirty', '40': 'forty', '50': 'fifty',
        '60': 'sixty', '70': 'seventy', '80': 'eighty', '90': 'ninety' };
    /* le regole di lettura, in ordine: [lettere, suoni]; per le parole fuori dal dizionario */
    var REGOLE = [['tion', 'S^n'], ['sion', 'Z^n'], ['ture', 'CR'], ['ough', 'o'], ['augh', 'c'], ['eigh', 'e'], ['igh', 'Y'], ['tch', 'C'], ['dge', 'J'], ['sch', 'sk'], ['oor', 'cr'], ['ear', 'ir'],
        ['eer', 'ir'], ['air', 'Er'], ['are', 'Er'], ['ere', 'ir'], ['ire', 'Yr'], ['ore', 'cr'], ['ure', 'yur'], ['our', 'Wr'], ['ch', 'C'], ['sh', 'S'], ['th', 'T'], ['ph', 'f'], ['wh', 'w'],
        ['ck', 'k'], ['ng', 'N'], ['qu', 'kw'], ['kn', 'n'], ['wr', 'r'], ['gh', 'g'], ['ee', 'i'], ['ea', 'i'], ['ie', 'i'], ['ei', 'i'], ['ey', 'i'], ['oo', 'u'], ['oa', 'o'], ['ou', 'W'],
        ['ow', 'o'], ['oi', 'O'], ['oy', 'O'], ['ai', 'e'], ['ay', 'e'], ['au', 'c'], ['aw', 'c'], ['ue', 'u'], ['ui', 'u'], ['ew', 'u'], ['er', 'R'], ['ir', 'R'], ['ur', 'R'], ['ar', 'ar'],
        ['or', 'cr'], ['ce', 'sE'], ['ci', 'sI'], ['cy', 'si'], ['ge', 'JE'], ['x', 'ks'], ['a', '@'], ['b', 'b'], ['c', 'k'], ['d', 'd'], ['e', 'E'], ['f', 'f'], ['g', 'g'], ['h', 'h'], ['i', 'I'],
        ['j', 'J'], ['k', 'k'], ['l', 'l'], ['m', 'm'], ['n', 'n'], ['o', 'a'], ['p', 'p'], ['q', 'k'], ['r', 'r'], ['s', 's'], ['t', 't'], ['u', '^'], ['v', 'v'], ['w', 'w'], ['y', 'i'], ['z', 'z']];
    var LUNGHE = { a: 'e', e: 'i', i: 'Y', o: 'o', u: 'u' };
    function leggi(w) {
        /* «shone»: la e in fondo non si dice e allunga la vocale prima */
        var m = /^(.*[^aeiou])?([aeiou])([^aeiouwxyr])e$/.exec(w);
        if (m) return (m[1] ? leggi(m[1]) : '') + LUNGHE[m[2]] + (m[3] === 'c' ? 's' : m[3] === 'g' ? 'J' : leggi(m[3]));
        var out = '', i = 0;
        w = w.replace(/([^aeiou])\1/g, '$1');
        if (w.length > 3) w = w.replace(/([^aeiou])e$/, '$1');
        while (i < w.length) {
            var preso = false;
            for (var k = 0; k < REGOLE.length && !preso; k++) {
                var r = REGOLE[k];
                if (w.substr(i, r[0].length) === r[0]) { out += r[1]; i += r[0].length; preso = true; }
            }
            if (!preso) i++;
        }
        return out;
    }
    function suoniParola(parola) {
        var w = NUMERI[parola] || String(parola).normalize('NFD').replace(/[^a-z]/g, '');
        if (!w) return [];
        if (NOTE[w]) return NOTE[w];
        var v = null;
        if (DIZ[w]) v = DIZ[w].split(',');
        /* una parola conosciuta con la sua desinenza, o due parole attaccate («sweatshirt») */
        var base = /^(.{3,})(s|ed|ing|ly)$/.exec(w);
        if (!v && base && DIZ[base[1]]) {
            var coda = { s: /[sSzZCJ]$/, ed: /[td]$/ };
            v = DIZ[base[1]].split(',').map(function (x) {
                if (base[2] === 'ing') return x + 'IN';
                if (base[2] === 'ly') return x + 'li';
                var c = base[2] === 's' ? 'z' : 'd';
                return x + (coda[base[2]].test(x) ? 'I' : '') + c;
            });
        }
        for (var i = w.length - 3; !v && i >= 3; i--) {
            var a = DIZ[w.slice(0, i)], b = DIZ[w.slice(i)];
            if (a && b) v = [a.split(',')[0] + b.split(',')[0]];
        }
        if (!v) v = [leggi(w)];
        v = v.map(function (x) { return x.replace(/R/g, '^r'); }).filter(function (x, k, t) { return x && t.indexOf(x) === k; });
        NOTE[w] = v;
        return v;
    }
    /* tutte le letture di una frase (poche: al massimo 8) */
    function suoni(frase) {
        var out = [''];
        String(frase).split(' ').forEach(function (p) {
            var v = suoniParola(p), nuovi = [];
            if (!v.length) return;
            out.forEach(function (x) { v.forEach(function (y) { if (nuovi.length < 8) nuovi.push(x + y); }); });
            out = nuovi;
        });
        return out.filter(Boolean);
    }
    function vicinanza(a, b) {
        var m = 1, x = suoni(a), y = suoni(b);
        for (var i = 0; i < x.length; i++) for (var j = 0; j < y.length; j++) m = Math.min(m, distanza(x[i], y[j]));
        return m;
    }

    /* ---------- la parola sentita e' la risposta? ---------- */
    var UGUALE = .02, STESSO = .12, QUASI = .28, QUASI_LUNGA = .25;
    /* parole che si dicono pensando: da sole non sono mai una risposta sentita male */
    var PENSANDO = ' a an and the i uh um ah oh eh er hmm hm mm mhm no not yes yeah yep nope ok okay well so what wait sorry it is my to of but or if god damn please ';
    function sillabe(s) { var n = 0; for (var i = 0; i < s.length; i++) if (vocale(s[i])) n++; return n; }

    function stesseSillabe(a, b) { return sillabe(suoni(a)[0] || '') === sillabe(suoni(b)[0] || ''); }

    /* di una parola corta a volte il microfono prende solo un pezzo: «hi» o «ee» per «shin». Un pezzo di uno o due
       suoni vale se la vocale e' vicina e la consonante, se c'e', assomiglia a quella che sta dalla stessa parte. */
    function frammento(pezzo, att) {
        return suoni(pezzo).some(function (p) {
            if (p.length > 2 || sillabe(p) !== 1) return false;
            return suoni(att).some(function (a) {
                if (sillabe(a) !== 1) return false;
                var v = 0, w = 0;
                while (!vocale(a[v])) v++;
                while (!vocale(p[w])) w++;
                if (cambia(p[w], a[v]) > .45) return false;
                if (p.length === 1) return true;
                var c = p[1 - w], lato = w === 1 ? a.slice(0, v) : a.slice(v + 1);
                for (var i = 0; i < lato.length; i++) if (cambia(c, lato[i]) <= .5) return true;
                return false;
            });
        });
    }

    /* sentito, attese: gia' normalizzati (minuscole, senza punteggiatura).
       modo «subito»: la frase puo' ancora continuare, quindi vale solo chi suona uguale;
       modo «finita»: la persona ha smesso di parlare, quindi vale anche chi ci va vicino.
       modo «stretto»: solo chi suona identico (c'e' di mezzo la voce che legge).
       altre: le parole delle altre carte. Dette quelle, si voleva dire quelle: contano solo se suonano identiche. */
    function eLaRisposta(sentito, attese, modo, altre) {
        if (!DIZ || !sentito) return false;
        var parole = String(sentito).split(' ').filter(Boolean);
        for (var k = 0; k < attese.length; k++) {
            var att = attese[k], n = att.split(' ').length;
            var corta = suoni(att).reduce(function (m, s) { return Math.min(m, s.length); }, 99) <= 4;
            for (var l = Math.max(1, n - 1); l <= n + 1; l++) {
                for (var i = 0; i + l <= parole.length; i++) {
                    var pezzo = parole.slice(i, i + l).join(' ');
                    var d = vicinanza(pezzo, att);
                    if (d <= UGUALE) return true;
                    if (modo === 'stretto' || (altre && altre[pezzo])) continue;
                    if (l === 1 && PENSANDO.indexOf(' ' + pezzo + ' ') !== -1) continue;
                    /* in una frase lunga una parola corta che ci somiglia c'e' quasi sempre: li' vale solo l'identica */
                    var tutta = parole.length <= l + (corta ? 0 : 1);
                    if (d <= STESSO && (tutta || !corta)) return true;
                    if (modo !== 'finita' || !tutta) continue;
                    if (d <= (corta ? QUASI : QUASI_LUNGA) && (!corta || stesseSillabe(pezzo, att))) return true;
                    if (corta && n === 1 && l === 1 && frammento(pezzo, att)) return true;
                }
            }
        }
        return false;
    }

    var api = { carica: carica, pronto: function () { return !!DIZ; }, suoni: suoni, vicinanza: vicinanza, eLaRisposta: eLaRisposta };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.fcSuoni = api;
})(typeof window !== 'undefined' ? window : this);
