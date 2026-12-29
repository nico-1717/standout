/* =====================================================================
   STANDOUT — CALENDARIO.JS
   Il calendario dei progetti, come uno sul tavolo con gli evidenziatori.
     - le penne sono i progetti: si prendono con un tocco, si trascina sui giorni, si posano con un altro tocco.
       Presa una penna, i suoi figli escono accanto e i fratelli restano; a sinistra c'e' la penna del padre, per tornare.
     - evidenziare basta: le ore del progetto si dividono da sole sui giorni (lo fa il server, piano_api.php).
     - Riposo: un giorno con zero minuti messi apposta; non si chiede niente, le ore vanno sugli altri. Quello che c'era sotto
       (giorni evidenziati, minuti a mano) resta segnato e torna se il riposo si toglie.
     - i mesi stanno uno sotto l'altro: si scorre, quello che sta sopra se ne va e il nome del mese resta in cima. Con una penna
       in mano un dito evidenzia, due dita scorrono, e tenendo il dito vicino al bordo la pagina va avanti da sola.
     - l'inchiostro: la boccetta e' il tempo che ho, le penne le ore che restano ai progetti.
   La stessa vista serve a tutti i progetti (StandoutCalendario.tutti) e dentro un progetto (StandoutCalendario.progetto),
   dove la sua penna e' gia' la prima. I giorni qui dentro sono numeri (giorni dal 1970), le date col server 'AAAA-MM-GG'.
   L'app ha le stesse regole in src/features/plan/ (chi cambia una cambia l'altra).
   ===================================================================== */
(function () {
'use strict';
var API = 'piano_api.php', PLANNER = '../planner/planner_api.php';
function t(k, v) { return window.T('cal.' + k, v); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (e) {} }

/* ---------------- i giorni ---------------- */
var LOC = !window.T.lingua || window.T.lingua === 'en' ? 'en-GB' : window.T.lingua;
function G(iso) { return Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5); }
function D(n) { return new Date(n * 864e5); }
function I(n) { return D(n).toISOString().slice(0, 10); }
function dow(n) { return (n + 3) % 7; }                       // 0 = lunedi'
function primo(m) { return Math.round(Date.UTC(Math.floor(m / 12), m % 12, 1) / 864e5); }   // m = anno * 12 + mese
function lungo(m) { return primo(m + 1) - primo(m); }
function meseDi(n) { var d = D(n); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }
function scritta(n, o) { o.timeZone = 'UTC'; return D(n).toLocaleDateString(LOC, o); }
function maiu(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function nomeMese(m, corto) { return maiu(scritta(primo(m), { month: corto ? 'short' : 'long' }).replace('.', '')); }
function dataLunga(n) { return scritta(n, D(n).getUTCFullYear() === D(S.d.oggi).getUTCFullYear() || Math.abs(n - S.d.oggi) < 300 ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' }); }
function nomeGiorno(i, lungo_) { return maiu(scritta(4 + i, { weekday: lungo_ ? 'long' : 'short' }).replace('.', '')); }   // il 5 gennaio 1970 era lunedi'
/* 95 -> «1h 35m» */
function hm(m) { m = Math.max(0, Math.round(m)); var h = Math.floor(m / 60), r = m % 60; return h ? (r ? h + 'h ' + r + 'm' : h + 'h') : r + 'm'; }
/* ore tonde per l'inchiostro: 9h, sotto l'ora i minuti */
function ore(m) { return m <= 0 ? '0h' : m < 60 ? Math.round(m) + 'm' : Math.round(m / 60) + 'h'; }

/* ---------------- i colori ---------------- */
function rgb(h) { h = /^#[0-9a-f]{6}$/i.test(h || '') ? h : '#8E8E93'; return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
function hex(c) { return '#' + c.map(function (x) { return Math.round(x).toString(16).padStart(2, '0'); }).join(''); }
function mix(a, b, q) { var x = rgb(a), y = rgb(b); return hex(x.map(function (v, i) { return v * q + y[i] * (1 - q); })); }
function lum(h) { var c = rgb(h); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; }
var SCURO = true, FONDO = '#000000';
function tema() { var c = (getComputedStyle(document.body).backgroundColor.match(/\d+/g) || [0, 0, 0]).map(Number).slice(0, 3); FONDO = hex(c); SCURO = lum(FONDO) < 0.5; }
/* il colore di una striscia con sopra i numeri bianchi: scurito quanto basta */
function corpo(c) { var l = lum(c); return l > 0.8 ? mix(c, '#000000', 0.62) : mix(c, '#000000', l > 0.6 ? 0.62 : 0.86); }
function corpoPenna(c) { var l = lum(c); return l > 0.8 ? c : mix(c, '#000000', l > 0.6 ? 0.62 : 0.86); }
function inchiostroSu(c) { return lum(corpoPenna(c)) > 0.62 ? '#1C1908' : '#fff'; }
/* il nome di un progetto scritto nel suo colore, leggibile sul fondo */
function nomeCol(c) { return SCURO ? mix(c, '#ffffff', 0.75) : mix(c, '#000000', lum(c) > 0.6 ? 0.5 : 0.8); }
function spento(c, q) { return mix(c, FONDO, q); }

/* Un sotto-progetto con lo stesso colore di quello sopra (e' cosi' che nascono) avrebbe la stessa penna: gli si gira un po'
   la tinta, sempre la stessa per lo stesso posto. blu -> azzurro, indaco, verde acqua, viola */
var GIRI = [-24, 26, -48, 50, -72, 74];
function gira(h, gradi) {
    var c = rgb(h).map(function (x) { return x / 255; }), M = Math.max.apply(null, c), m = Math.min.apply(null, c), d = M - m, l = (M + m) / 2; if (d < 0.06) return mix(h, '#ffffff', 1 - 0.14 * (1 + GIRI.indexOf(gradi)) / 2);
    var s = d / (1 - Math.abs(2 * l - 1)), t0 = M === c[0] ? ((c[1] - c[2]) / d + 6) % 6 : M === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4, H = (t0 * 60 + gradi + 360) % 360, a = s * Math.min(l, 1 - l);
    return hex([0, 8, 4].map(function (n) { var k = (n + H / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }));
}
/* il progetto aperto tiene il suo: sopra c'e' il suo nome, scritto in quel colore */
/* quello che si ripete tiene il suo: e' una lineetta, o un'ora fra le altre, senza il padre accanto. sopra = quanti padri di fila sono gia' girati */
function tinte(p, sopra) {
    var i = sopra || 0;
    figli(p).forEach(function (id) { var n = S.n[id], uguale = p && id !== S.radice && !n.sett && n.suo === S.n[p].suo; if (uguale) n.colore = gira(n.suo, GIRI[i++ % GIRI.length]); tinte(id, uguale ? (sopra || 0) + 1 : 0); });
}

/* ---------------- le icone ---------------- */
var IC = {
    lega: '<path d="M9.5 14.5a4 4 0 0 0 5.700 0l3.300-3.300a4 4 0 0 0-5.700-5.700l-1 1"/><path d="M14.5 9.5a4 4 0 0 0-5.700 0l-3.300 3.300a4 4 0 0 0 5.700 5.700l1-1"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>', sx: '<path d="m15 18-6-6 6-6"/>', dx: '<path d="m9 18 6-6-6-6"/>', giu: '<path d="m6 9 6 6 6-6"/>', disfa: '<path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    flag: '<path d="M6 21V4.5M6 5c4-2 7 2 12 0v8.5c-5 2-8-2-12 0"/>', piu: '<path d="M12 5v14M5 12h14"/>', meno: '<path d="M5 12h14"/>', ok: '<path d="M5 12.5l4.6 4.6L19 7.4"/>',
    stella: '<path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z"/>', ora: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 1.500M9.5 2.500h5"/>',
    penna: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', lista: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>', cerca: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>'
};
function ic(n, s, w, c) { return '<svg aria-hidden="true" width="' + (s || 20) + '" height="' + (s || 20) + '" viewBox="0 0 24 24" fill="none" stroke="' + (c || 'currentColor') + '" stroke-width="' + (w || 2.4) + '" stroke-linecap="round" stroke-linejoin="round">' + IC[n] + '</svg>'; }
var VIA = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.500v15l12.5-7.500z"/></svg>';

/* =====================================================================
   LO STATO E IL SERVER
   ===================================================================== */
var S = null;
/* Modo 'tutti' o 'progetto' (radice = il progetto aperto: le penne partono da lui) */
function nuovo(host, radice) {
    return { host: host, radice: radice || 0, d: null, n: {}, k: {}, dip: {}, vista: +leggi('mesi') || 1, mese: 0, primo: null, rot: null, meta: null, quad: [], sel: radice || 0, arnese: null, annulla: [], coda: Promise.resolve(), giro: 0, penne: {}, ultimaSel: -1, tempo: leggi('tempo') === '1' };
}
function leggi(k) { try { return localStorage.getItem('cal_' + k); } catch (e) { return null; } }
function scrivi(k, v) { try { localStorage.setItem('cal_' + k, v); } catch (e) {} }

function chiama(url, corpo) {
    var o = { credentials: 'same-origin', cache: 'no-store' };
    if (corpo !== undefined) { o.method = 'POST'; o.headers = { 'Content-Type': 'application/json' }; o.body = JSON.stringify(corpo); }
    return fetch(url, o).then(function (r) { return r.json(); }).then(function (d) { if (!d || d.ok === false) { var e = new Error((d && (d.message || d.error)) || ''); e.dalServer = true; throw e; } return d; });
}
function finestra() { var anno = S.vista === 12; return { from: I(Math.min(primo(S.mese) - (anno ? 10 : 40), (S.d ? S.d.oggi : primo(S.mese)) - 125)), to: I(primo(S.mese + (anno ? 24 : 12)) + (anno ? 10 : 40)) }; }
function guasto(e) { if (!e || !e.dalServer) try { console.error(e); } catch (x) {} toast(e && e.dalServer && e.message.length > 6 ? e.message : t('errore')); }
/* Una modifica: la pagina l'ha gia' fatta vedere, il server rifa' il conto. In fila, e vale solo l'ultima risposta. */
function manda(azione, corpo) {
    var mio = ++S.giro, st = S, f = finestra();
    return st.coda = st.coda.then(function () { return chiama(API + '?ajax=' + azione, Object.assign({}, f, corpo || {})); }).then(function (d) {
        /* mentre si trascina non si tocca niente: si aspetta che il dito si alzi */
        (function appena() {
            if (mio !== st.giro || S !== st) return;
            if (tratto || preso || inMano) { setTimeout(appena, 120); return; }
            prendi(d); disegna(); if (foglioAperto && !foglioAperto.fermo) foglioAperto.rifai();
        })();
    }).catch(function (e) { guasto(e); if (mio === st.giro && S === st) return chiama(API + '?ajax=cal', f).then(function (d) { prendi(d); disegna(); }).catch(function () {}); });
}
function prendi(d) {
    S.d = d; d.oggi = G(d.oggi); d.da = G(d.da); d.a = G(d.a); d.fino = G(d.fino);
    S.n = {}; S.k = {}; S.dip = {};
    d.nodi.forEach(function (n) { S.n[n.id] = n; n.suo = n.colore; n.fine = n.fine ? G(n.fine) : null; n.fino = n.fino ? G(n.fino) : null; n.salta = n.salta ? G(n.salta) : null; n.due = n.due ? G(n.due) : null; n.target = n.target ? G(n.target) : null; });
    d.nodi.forEach(function (n) { if (!S.n[n.padre]) n.padre = 0; (S.k[n.padre] = S.k[n.padre] || []).push(n.id); });
    tinte(0); d.fare.forEach(function (x) { if (S.n[x.id]) x.colore = S.n[x.id].suo; });
    Object.keys(d.dip).forEach(function (id) { if (S.n[id]) S.dip[id] = new Set(d.dip[id].map(G)); });
    var p = {}, f = {}, o = {};
    Object.keys(d.piano).forEach(function (g) { p[G(g)] = d.piano[g]; }); Object.keys(d.fatti).forEach(function (g) { f[G(g)] = d.fatti[g]; }); Object.keys(d.occ).forEach(function (g) { o[G(g)] = d.occ[g]; });
    d.piano = p; d.fatti = f; d.occ = o;
    d.eventi.forEach(function (e) { e.da = G(e.da); e.a = G(e.a); });
    var gg = {}; Object.keys(d.tempo.giorni).forEach(function (g) { gg[G(g)] = d.tempo.giorni[g]; }); d.tempo.giorni = gg; d.tempo.r = new Set((d.tempo.r || []).map(G));
    if (S.sel && !S.n[S.sel]) S.sel = S.radice;
    leggiQuote(d.tempo.s || {});
    S.parti = {}; S.fatte = {};
}
/* come si dividono i giorni fra le parti di un progetto: tempo.s = {id: {data: millesimi}}, S.quote = lo stesso coi giorni in numeri */
function leggiQuote(s) {
    S.d.tempo.s = s; S.quote = {}; Object.keys(s).forEach(function (id) { var q = S.quote[id] = {}; Object.keys(s[id]).forEach(function (g) { q[G(g)] = s[id][g]; }); });
}
function figli(id) { return S.k[id] || []; }
function padre(id) { return S.n[id] ? S.n[id].padre : 0; }
function fratelli(id) { return id === S.radice && S.radice ? [id] : figli(padre(id)); }
function ramo(id) { var out = [id]; for (var i = 0; i < out.length; i++) out = out.concat(figli(out[i])); return out; }
function dip(id) { return S.dip[id] || (S.dip[id] = new Set()); }
function riposa(d) { return S.d.tempo.giorni[d] === 0; }
/* l'altro modo di riposare: quel giorno riposa solo quello che si ripete, il suo tempo va agli altri */
function leggero(d) { return S.d.tempo.r.has(d); }
function ferma(d) { return riposa(d) || leggero(d); }
/* quanto si ripete, in parole: «1h ogni giorno», o le ore di una settimana se i giorni sono diversi */
function ogniQuanto(w) { return w.every(function (m) { return m === w[0]; }) ? t('ogni_giorno', { h: hm(w[0]) }) : t('a_settimana', { h: hm(w.reduce(function (a, b) { return a + b; }, 0)) }); }
/* i giorni in cui si ripete, da oggi in poi, fra due giorni */
function ripete(id, a, b, out) {
    var n = S.n[id]; if (!n || !n.sett) return;
    for (var d = Math.max(a, S.d.oggi), z = Math.min(b, n.fino || b); d <= z; d++) if (n.sett[dow(d)] > 0 && d !== n.salta && !ferma(d)) out.add(d);
}
/* i giorni di un progetto che si colorano: solo gli evidenziati. Quelli in cui si ripete hanno una lineetta sotto il numero (segni) */
function giorniDi(id, a, b) {
    var out = new Set(); dip(id).forEach(function (d) { if (d >= a && d <= b && !riposa(d)) out.add(d); });
    return out;
}

/* ---------------- il tempo e l'inchiostro ---------------- */
function settDi(d, senza) {   // i sette minuti che valgono in un giorno; senza: 'w' = come se la settimana non fosse cambiata
    var T_ = S.d.tempo, w = I(d - dow(d)), m = I(d).slice(0, 7);
    if (senza !== 'w' && senza !== 'm' && T_.w[w]) return T_.w[w];
    if (senza !== 'm' && T_.m[m]) return T_.m[m];
    return T_.a || sempreDiPrima();
}
function sempreDiPrima() { var x = S.d.tempo, l = [0, 1, 2, 3, 4, 5, 6].map(function (i) { return i < 5 ? x.feriali : x.festivi; }); if (x.riposo) l[x.riposo - 1] = 0; return l; }
function minDi(d) { var x = S.d.tempo.giorni[d]; return x !== undefined ? x : Math.max(0, settDi(d)[dow(d)] - (S.d.occ[d] || 0)); }
function fattiIl(d) { var f = S.d.fatti[d] || {}, n = 0; for (var k in f) n += f[k]; return n; }
/* quello che oggi si ripete e non e' ancora fatto */
function oggiRipete() { var d = S.d.oggi; return S.d.nodi.reduce(function (a, n) { return a + (n.sett ? Math.max(0, bloccoIl(n.id, d) - fattiDi(n.id, d)) : 0); }, 0); }
/* il tempo che resta oggi. Aver fatto piu' del previsto non rende il giorno troppo corto per quello che si ripete. (todayLeft nell'app) */
function oggiResta() { var l = minDi(S.d.oggi); return Math.max(0, l - fattiIl(S.d.oggi), Math.min(l, oggiRipete())); }
function tempoTutto() { var n = oggiResta(); for (var d = S.d.oggi + 1; d <= S.d.fino; d++) n += minDi(d); return n; }
/* quanto resta a un progetto: il suo, o la somma dei figli se loro ne hanno di piu' */
function suo(id) { var n = S.n[id]; return n.ore ? Math.max(0, n.ore - n.fatto) : 0; }
function resta(id) { return Math.max(suo(id), figli(id).reduce(function (a, k) { return a + resta(k); }, 0)); }
function radici() { return figli(0); }
function usate() { return radici().reduce(function (a, id) { return a + resta(id); }, 0); }
/* quello che si ripete e non ha ore sue, dentro il periodo */
function ripetute() {
    var n = 0; S.d.nodi.forEach(function (x) {
        if (!x.sett || x.ore) return;
        for (var a = x.padre, g = 0; a && g++ < 30; a = padre(a)) if (S.n[a].ore) return;   // conta gia' nelle ore del padre
        n += restaRipete(x);
    }); return n;
}
/* quello che un progetto ripete fino al giorno scelto, coi giorni cambiati a mano; di oggi, quello che resta */
function restaRipete(n) {
    var t_ = 0; if (n.sett) for (var d = S.d.oggi, z = Math.min(S.d.fino, n.fino || S.d.fino); d <= z; d++) if (d !== n.salta && !ferma(d)) t_ += Math.max(0, (n.ore ? n.sett[dow(d)] : bloccoIl(n.id, d)) - (d === S.d.oggi ? fattiDi(n.id, d) : 0));
    return t_;
}
/* quello che si ripete dentro un progetto, fino al giorno scelto; libero = come se non ci fossero ore date a mano */
function ripeteDentro(id, libero) {
    var n = S.n[id]; if (n.ore && !libero) return 0;
    return figli(id).reduce(function (a, k) { return a + ripeteDentro(k, libero); }, restaRipete(n));
}
/* l'inchiostro che si vede in una penna: le sue ore piu' quello che si ripete. Sotto a quello che si ripete non scende */
function dentroPenna(id) { return resta(id) + ripeteDentro(id) + daGiorni(id); }
/* I giorni evidenziati riempiono una penna: la sua parte del tempo di ognuno, fino al giorno scelto; di oggi, quello che resta. S.parti =
   i conti gia' fatti con questi dati. (fromDays nell'app) */
function daGiorni(id) {
    if (S.parti[id] === undefined) S.parti[id] = futuriDi(id).reduce(function (a, d) { return d > S.d.fino ? a : a + (d === S.d.oggi ? parteOggi(id) : parteIl(id, d, id)); }, 0);
    return S.parti[id];
}
/* quello che resta oggi della sua parte: se un altro ha fatto piu' della sua, ce n'e' di meno; dentro un progetto lo stesso, con quello che resta a quel progetto. (partToday nell'app) */
function parteOggi(id) {
    var d = S.d.oggi, resta_ = function (x) { return divide(x, d) ? Math.max(0, parteIl(x, d, x) - fattiSuoi(x, d)) : 0; }, mia = resta_(id), su = padre(id);
    if (!mia || su && !divide(su, d)) return mia;   // sopra ci sono ore scritte a mano: il suo tempo non e' una parte dei giorni
    return mia * Math.min(1, (su ? parteOggi(su) : Math.max(0, oggiResta() - oggiRipete())) / figli(su || 0).reduce(function (a, x) { return a + resta_(x); }, 0));
}
/* quello che dentro un progetto e' ancora da dare; sotto zero = si e' dato troppo */
function daDare(su) {
    var k = figli(su), rip = k.reduce(function (a, x) { return a + ripeteDentro(x); }, 0);
    return dentroPenna(su) - k.reduce(function (a, x) { return a + resta(x); }, 0) - rip - (S.n[su].sett && !S.n[su].ore ? ripeteDentro(su) - rip : 0) - presoDai(su);
}
function presoDai(su) { return figli(su || 0).reduce(function (a, k) { return a + daGiorni(k); }, 0); }
function daFare() { return usate() + ripetute() + presoDai(0); }
function riempi(id, v, cambi) { cambiaOre(id, v <= ripeteDentro(id, 1) ? 0 : v, cambi); }
function avanzo() { return tempoTutto() - daFare(); }

/* =====================================================================
   LA GRIGLIA (serve anche alla finestra «Evidenzia per me»)
   ===================================================================== */
/* dove sta ogni mese: m, x, y, larghezza e altezza di una casella, righe, altezza del titolo */
function righeDi(m) { return Math.ceil((dow(primo(m)) + lungo(m)) / 7); }
function misura(W, vista, mese, stanza, fissa) {
    var q = [], r, h, ms = []; for (var i = 0; i < vista; i++) ms.push(mese + i);
    if (vista === 1) { r = righeDi(mese); q = [{ m: mese, x: 0, y: 0, w: W / 7, h: fissa || Math.max(40, Math.min(62, stanza / r)), r: r, t: 0 }]; }
    else if (vista === 2) { r = righeDi(ms[0]) + righeDi(ms[1]); h = fissa || Math.max(25, Math.min(48, (stanza - 58) / r)); var y = 0; ms.forEach(function (m) { q.push({ m: m, x: 0, y: y + 25, w: W / 7, h: h, r: righeDi(m), t: 17 }); y += 25 + righeDi(m) * h + 4; }); }
    else {
        var c = vista === 4 ? 2 : (W > 640 ? 4 : 3), file = Math.ceil(vista / c), gap = vista === 4 ? 18 : 14, cw = (W - gap * (c - 1)) / c, th = vista === 4 ? 22 : 17;
        h = Math.max(vista === 4 ? 21 : 14, Math.min(vista === 4 ? 34 : 22, (stanza / file - th - 4) / 6));
        ms.forEach(function (m, i) { q.push({ m: m, x: (i % c) * (cw + gap), y: Math.floor(i / c) * (th + 6 * h + 4) + th, w: cw / 7, h: h, r: 6, t: vista === 4 ? 15 : 12.5 }); });
    }
    return q;
}
/* Il rotolo: cinque anni di mesi uno sotto l'altro, dal mese S.primo. quad = dove sta ogni mese; file = le righe di mesi, con
   l'altezza a cui portarle in cima; capi = i nomi grandi fra un mese (o un anno) e l'altro. Le righe sono alte uguali per tutti:
   quanto basta perche' il primo mese si veda intero sotto quello che c'e' in cima alla pagina. */
var ROTOLO = 60, CAPO = 58;
function rotolo(W, stanza) {
    var v = S.vista, vetro_ = conTempo() ? altoVetro() : 0, date = v === 1 ? titoli(S.radice) : {}, alte = vetro_ ? altezze(vetro_, date) : null, k = [W, v, S.primo, Math.round(stanza), Object.keys(date).join('.'), vetro_, alte].join(); if (S.rot && S.rot.k === k) return S.rot;
    var righe = function (m) { var o = [], p = primo(m), i; for (i = 0; i < lungo(m); i++) if (date[p + i]) { var x = Math.floor((i + dow(p)) / 7); if (o.indexOf(x) < 0) o.push(x); } return o; };   // quelle con una data
    var quad = [], file = [], capi = [], y = 0, h = vetro_ ? vetro_ + PIEDE : v === 1 ? Math.max(40, Math.min(62, (stanza - 18 * righe(S.primo).length) / Math.max(5, righeDi(S.primo)))) : v === 2 ? misura(W, 2, S.primo, stanza)[0].h : 0;
    for (var m = S.primo; m < S.primo + ROTOLO; m += v) {
        var b = misura(W, v, m, stanza, h);
        if (v === 1) { var con = righe(m), giu = 0, q1 = b[0]; q1.giu = []; q1.vetro = vetro_;
            // coi bicchieri ogni settimana e' alta quanto il suo giorno piu' alto: quelle vuote non portano via posto
            if (alte) for (var w = 0; w < q1.r; w++) q1.giu.push(giu += alte[m - S.primo][w] - vetro_);
            else for (var r = 0; r < q1.r; r++) { if (con.indexOf(r) >= 0) giu += 24 - sporge(q1); q1.giu.push(giu); } }
        var alto = altezza(b);
        if (m > S.primo && (v === 1 || v === 12)) { capi.push({ y: y + 12, m: m }); y += CAPO; }
        b.forEach(function (q, i) {
            var su = v === 1 ? 0 : v === 2 ? 25 : v === 4 ? 22 : 17, cima = y + q.y - su, f = file[file.length - 1];
            if (v === 12 ? !i : !f || f.y !== cima) file.push({ m: q.m, y: cima });
            q.y += y; q.dopo = m > S.primo; quad.push(q);
        });
        y += alto + (v === 1 ? 0 : 4);
    }
    return S.rot = { k: k, vetro: vetro_, quad: quad, file: file, capi: capi, alt: y };
}
function alta(q) { return Math.round(q.h * (q.t ? 0.64 : 0.72)); }   // un mese alla volta: dentro ci sta anche altro
/* con un mese alla volta le date sono bandiere vere, col titolo: la loro riga scende per farle posto. q.giu[r] = di quanto */
function riga(q, r) { return q.y + r * q.h + (q.giu ? q.giu[r] : 0); }
function finisce(q) { return riga(q, q.r - 1) + q.h; }
function rigaDi(q, y) {   // la riga sotto un punto; il posto della bandiera e' del suo giorno
    for (var r = 0; r < q.r; r++) if (y < riga(q, r) + q.h) return y >= q.y ? r : -1;
    return -1;
}
function sporge(q) { return Math.min(6, (alta(q) - 16) / 2 - 1); }   // quanto la bandiera entra nella riga
function altezza(quad) { return Math.max.apply(null, quad.map(finisce)); }
/* i tratti di giorni di fila, riga per riga: [riga, colonna, quanti] */
function tratti(s, q) {
    var o = [], p = primo(q.m), off = dow(p), L = lungo(q.m);
    for (var r = 0; r < q.r; r++) { var a = null; for (var c = 0; c <= 7; c++) { var d = r * 7 + c - off, on = c < 7 && d >= 0 && d < L && s.has(p + d); if (on && a === null) a = c; if (!on && a !== null) { o.push([r, a, c - a]); a = null; } } }
    return o;
}
function dado(s) { var x = Math.abs(s * 9301 + 49297) % 233280; return function () { x = (x * 9301 + 49297) % 233280; return (x / 233280 - 0.5) * 2.2; }; }
/* una striscia di evidenziatore: i lati sono un po' storti e mossi, come a mano */
function striscia(W, h, col, seme, sx, extra) {
    var k = Math.max(3, Math.round(W / 26)), j = dado(seme), z = h / 34, sl = (sx === undefined ? 7 : sx) * z, p = [], i;
    for (i = 0; i <= k; i++) p.push([sl + (W - sl - 2) * i / k, 1.5 + (j() / 2 + 0.5) * z]);
    for (i = 0; i <= k; i++) p.push([(W - sl - 1) * (1 - i / k) + 1, h - 1.5 + (j() / 2 - 0.5) * z]);
    return '<path d="M' + p.map(function (e) { return e[0].toFixed(1) + ' ' + e[1].toFixed(1); }).join('L') + 'Z" fill="' + col + '" stroke="' + col + '" stroke-width="' + (h > 20 ? 3 : 1.6) + '" stroke-linejoin="round"' + (extra || '') + '/>';
}
/* Una striscia fatta di piu' colori: pezzi = [da dove, colore], uno di fila all'altro; orlo = l'angolo in basso e' girato e sotto si vede
   questo colore. (partStroke nell'app) */
function colorata(W, h, seme, pezzi, orlo) {
    var k = Math.max(3, Math.round(W / 26)), j = dado(seme), z = h / 34, sl = 7 * z, su = [], giu = [], i, o = '', bordo = h > 20 ? 3 : 1.6;
    for (i = 0; i <= k; i++) su.push([sl + (W - sl - 2) * i / k, 1.5 + (j() / 2 + 0.5) * z]);
    for (i = 0; i <= k; i++) giu.push([(W - sl - 1) * (1 - i / k) + 1, h - 1.5 + (j() / 2 - 0.5) * z]);
    var n = function (x) { return x.toFixed(1); }, forma = function (p, c) { return '<path d="M' + p.map(function (e) { return n(e[0]) + ' ' + n(e[1]); }).join('L') + 'Z" fill="' + c + '" stroke="' + c + '" stroke-width="' + bordo + '" stroke-linejoin="round"/>'; };
    var y = function (l, x) { for (var i = 1; i < l.length; i++) { var a = l[i - 1], b = l[i]; if ((a[0] - x) * (b[0] - x) <= 0) return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0] || 1); } return l[l.length - 1][1]; };
    var u = h / 36, f = 11 * u, a = [f + 0.9, h + 0.6], b = [f * 0.2 - 0.6, h - f - 0.9], sotto = giu;
    if (orlo) { var x = a[0] + 2.6 * u, yb = b[1] - 1.8 * u; sotto = giu.filter(function (e) { return e[0] > x; }).concat([[x, y(giu, x)], [1 + (sl - 1) * (h - 1.5 - yb) / (h - 3), yb]]); }
    o += forma(su.concat(sotto), pezzi[0][1]);
    pezzi.slice(1).forEach(function (p) {
        var x = p[0] + 1, s = x + sl / 2, g = x - sl / 2; if (s >= W - 3) return;
        o += forma([[s, y(su, s)]].concat(su.filter(function (e) { return e[0] > s; }), giu.filter(function (e) { return e[0] > g; }), [[g, y(giu, g)]]), p[1]);
    });
    if (orlo) {
        var t = [f, h - f + 0.2], curva = 'Q' + n(b[0] + 6 * u) + ' ' + n(b[1] - 0.6 * u) + ' ' + n(t[0] - 1.6 * u) + ' ' + n(t[1]) + 'Q' + n(t[0]) + ' ' + n(t[1]) + ' ' + n(t[0] + 0.1) + ' ' + n(t[1] + 1.8 * u) + 'Q' + n(t[0] + 1.6 * u) + ' ' + n(a[1] - 6 * u) + ' ' + n(a[0]) + ' ' + n(a[1]);
        [3.6, 1.9].forEach(function (w) { o += '<path d="M' + n(b[0]) + ' ' + n(b[1]) + curva.replace(/ [^ ]*$/, ' ' + n(h - 1.4)) + '" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="' + n(w * u) + '"/>'; });
        o += '<path d="M' + n(b[0]) + ' ' + n(b[1]) + curva + 'Z" fill="' + orlo + '"/>';
    }
    return o;
}
/* chi c'e' sotto un progetto in un giorno: le parti evidenziate piu' in fondo (o lui, se non ne ha) */
function foglieIl(id, d, di) { var l = figli(id).filter(function (k) { return di(k).has(d); }); return l.length ? [].concat.apply([], l.map(function (k) { return foglieIl(k, d, di); })) : [id]; }
/* I colori di un tratto: ogni giorno la parte che prende piu' tempo. Se ce n'e' un'altra con almeno un quarto, il giorno si divide fra le
   due. Torna [giorno (anche a meta'), parte]. */
function partiDi(id, da, n, di) {
    var out = [], prima = 0, metti = function (x, k) { if (prima !== k) out.push([x, k]); prima = k; };
    for (var i = 0; i < n; i++) {
        var l = foglieIl(id, da + i, di); if (l.length === 1) { metti(i, l[0]); continue; }
        var m = {}; l.forEach(function (k) { m[k] = oreIl(k, da + i); }); l.sort(function (a, b) { return m[b] - m[a]; });
        var a = l[0], b = l[1], tot = m[a] + m[b]; if (tot && m[b] < tot / 4) { metti(i, a); continue; }
        // chi c'era il giorno prima viene per primo, chi c'e' il giorno dopo per ultimo
        if (b === prima || a !== prima && i + 1 < n && foglieIl(id, da + i + 1, di).indexOf(a) >= 0) { var c = a; a = b; b = c; }
        metti(i, a); metti(i + (tot ? Math.max(0.3, Math.min(0.7, m[a] / tot)) : 0.5), b);
    }
    return out;
}
/* I giorni della penna in mano, come nel calendario di tutti: il tratto ha i colori delle parti piu' in fondo, e l'angolo girato quello
   della parte della penna in cui stanno (la penna stessa, se in mezzo non c'e' niente). Dove cambia quella parte comincia un altro
   tratto. (penDays nell'app) */
function trattiPenna(quad, id, miei, di, op) {
    var sua = function (x) { for (var g = 0; g < 30 && x !== id && padre(x) !== id; g++) x = padre(x); return x; };
    return quad.map(function (q) {
        var g = q.w > 30 ? 2.5 : 1.2, A = alta(q), p = primo(q.m) - dow(primo(q.m));
        return tratti(miei, q).map(function (x) {
            var gruppi = [];
            partiDi(id, p + x[0] * 7 + x[1], x[2], di).forEach(function (e) { var s = sua(e[1]), u = gruppi[gruppi.length - 1]; if (u && u.sua === s) u.parti.push(e); else gruppi.push({ sua: s, parti: [e] }); });
            return gruppi.map(function (u, i) {
                var da = u.parti[0][0], W = ((gruppi[i + 1] ? gruppi[i + 1].parti[0][0] : x[2]) - da) * q.w - 2 * g;
                var orlo = u.sua === id || A < 12 ? '' : S.n[u.parti[0][1] === u.sua ? id : u.sua].colore;
                return '<svg class="cl-st" aria-hidden="true" style="left:' + (q.x + (x[1] + da) * q.w + g).toFixed(1) + 'px;top:' + (riga(q, x[0]) + 1).toFixed(1) + 'px' + (op ? ';opacity:' + op : '') + '" width="' + W.toFixed(1) + '" height="' + A + '">'
                    + colorata(W, A, x[0] * 7 + x[1] + x[2] * 31 + q.m + i, u.parti.map(function (e) { return [Math.max(0, (e[0] - da) * q.w - g), corpo(S.n[e[1]].colore)]; }), orlo) + '</svg>';
            }).join('');
        }).join('');
    }).join('');
}
function grossa(quad, s, col, op) {
    return quad.map(function (q) {
        return tratti(s, q).map(function (x) {
            var g = q.w > 30 ? 2.5 : 1.2, W = x[2] * q.w - 2 * g, h = alta(q);
            return '<svg class="cl-st" aria-hidden="true" style="left:' + (q.x + x[1] * q.w + g).toFixed(1) + 'px;top:' + (riga(q, x[0]) + 1).toFixed(1) + 'px' + (op ? ';opacity:' + op : '') + '" width="' + W.toFixed(1) + '" height="' + h + '">' + striscia(W, h, col, x[0] * 7 + x[1] + x[2] * 31 + q.m) + '</svg>';
        }).join('');
    }).join('');
}
/* i giorni di riposo: righe in diagonale, e una luna piccola dove finiscono (dove c'e' una bandierina si sposta) */
var LUNA = 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z';
function riposi(quad, vista, a, b, flag, nomi) {
    var s = new Set(), g; for (g in S.d.tempo.giorni) if (S.d.tempo.giorni[g] === 0 && +g >= a && +g <= b) s.add(+g);
    if (!s.size) return { html: '', giorni: s };
    var fondo = SCURO ? '#232327' : '#ECECF1', righe = SCURO ? '#55555C' : '#C6C6CF', passo_ = vista === 12 ? 4 : vista === 4 ? 5 : 7, id = 'clr' + (++uno);
    var h = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><pattern id="' + id + '" width="' + passo_ + '" height="' + passo_ + '" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><rect width="' + passo_ + '" height="' + passo_ + '" fill="' + fondo + '"/><rect width="' + (passo_ * 0.34).toFixed(1) + '" height="' + passo_ + '" fill="' + righe + '"/></pattern></defs></svg>';
    h += quad.map(function (q) {
        if (q.vetro) return Array.from(s).filter(function (d) { return d >= primo(q.m) && d < primo(q.m + 1); }).map(function (d) {   // fra i bicchieri: un giorno per volta, sulla stessa linea
            var i = d - primo(q.m) + dow(primo(q.m)), B = q.vetro, W = q.w - 4 - PENDE * B, k = 34, z = k * PENDE;
            return '<svg class="cl-st" aria-hidden="true" style="left:' + (q.x + i % 7 * q.w + 2).toFixed(1) + 'px;top:' + (riga(q, Math.floor(i / 7)) + B - k).toFixed(1) + 'px" width="' + (q.w - 4).toFixed(1) + '" height="' + k + '"><path d="M' + (1 + z).toFixed(1) + ' 0H' + (W - 1 + z).toFixed(1) + 'L' + (W - 1).toFixed(1) + ' ' + k + 'H1Z" fill="url(#' + id + ')" stroke="' + (SCURO ? '#3A3A40' : '#D6D6DD') + '" stroke-width="1.2" stroke-linejoin="round"/><path transform="translate(' + (W / 2 + z / 2 - 9.5).toFixed(1) + ' 7.5) scale(.79)" d="' + LUNA + '" fill="' + (SCURO ? '#FFE9A8' : '#4A4B63') + '" stroke="var(--bg)" stroke-width="4" paint-order="stroke" stroke-linejoin="round"/></svg>';
        }).join('');
        return tratti(s, q).map(function (x) {
            var m = q.w > 30 ? 2.5 : 1.2, W = x[2] * q.w - 2 * m, k = alta(q), z = vista === 1 ? 15 : vista === 2 ? 13 : vista === 4 ? 8 : 0, fine = primo(q.m) + x[0] * 7 + x[1] + x[2] - 1 - dow(primo(q.m));
            return '<svg class="cl-st" aria-hidden="true" style="left:' + (q.x + x[1] * q.w + m).toFixed(1) + 'px;top:' + (riga(q, x[0]) + 1).toFixed(1) + 'px" width="' + W.toFixed(1) + '" height="' + k + '">' + striscia(W, k, 'url(#' + id + ')', x[0] * 7 + x[1] + x[2] * 31 + q.m).replace(/stroke="[^"]*" stroke-width="[^"]*"/, 'stroke="' + (SCURO ? '#3A3A40' : '#D6D6DD') + '" stroke-width="1.2"')
                + (z ? '<g transform="translate(' + (W - z - (flag[fine] && !(nomi && nomi[fine]) ? z + 2 : 0)).toFixed(1) + ',' + (nomi && nomi[fine] ? k - z * 0.8 : -z * 0.36).toFixed(1) + ') scale(' + (z / 24).toFixed(3) + ')"><path d="' + LUNA + '" fill="' + (SCURO ? '#FFE9A8' : '#4A4B63') + '" stroke="var(--bg)" stroke-width="5" paint-order="stroke" stroke-linejoin="round"/></g>' : '') + '</svg>';
        }).join('');
    }).join('');
    return { html: h, giorni: s };
}
/* le linee sottili sotto i giorni: una per riga libera, finche' ci stanno */
function sottili(quad, lista) {
    if (quad[0].h < 24) return ''; var giu = quad[0].t === 17 ? righeSegni() * 2.7 : 0;   // con due mesi sotto la striscia ci sono prima le lineette
    return quad.map(function (q) {
        var usati = [], sp = Math.max(2, q.h * 0.085), g = q.w > 30 ? 1.5 : 1;
        return lista.map(function (l) {
            return tratti(l[1], q).map(function (x) {
                var k = 0; while (usati.some(function (u) { return u[0] === x[0] && u[1] === k && !(x[1] + x[2] <= u[2] || x[1] >= u[2] + u[3]); })) k++;
                usati.push([x[0], k, x[1], x[2]]);
                var top = alta(q) + 3 + giu + k * (sp + 1.5);
                return top + sp > q.h ? '' : '<i class="cl-fil" style="left:' + (q.x + x[1] * q.w + g).toFixed(1) + 'px;width:' + (x[2] * q.w - 2 * g).toFixed(1) + 'px;height:' + sp.toFixed(1) + 'px;top:' + (riga(q, x[0]) + top).toFixed(1) + 'px;background:' + l[0] + '"></i>';
            }).join('');
        }).join('');
    }).join('');
}
/* ---- chi si ripete ----
   Una lineetta dritta, appena inclinata, sotto il numero: una riga per progetto, lunga quanto il suo tempo. Grigia finche' non e'
   fatta. Con quattro o dodici mesi non c'e' posto e non si vede. */
function siRipetono(id) { var mie = id ? new Set(ramo(id)) : null; return S.d.nodi.filter(function (n) { return n.sett && (!mie || mie.has(n.id)); }); }
function righeSegni() { var l = siRipetono(S.sel), m = 0; for (var i = 0; i < 7; i++) m = Math.max(m, l.filter(function (n) { return n.sett[i] > 0; }).length); return Math.min(4, m); }
function fattoIl(id, d) { var f = S.d.fatti[d]; return f ? ramo(id).reduce(function (a, x) { return a + (f[x] || 0); }, 0) : 0; }
/* quanto ne e' stato fatto (0-1), o null = quel giorno non c'e'. Da quando si ripete non e' scritto: un giorno passato saltato si
   mostra solo se nei sette prima l'aveva fatto */
function quotaSegno(n, d) {
    var m = n.sett[dow(d)]; if (!m || riposa(d) || d === n.salta || n.fino && d > n.fino) return null;
    if (leggero(d)) return d <= S.d.oggi && fattoIl(n.id, d) ? 1 : null;   // non si chiedeva: se c'e', e' tutto fatto
    if (d > S.d.oggi) return 0;
    var f = fattoIl(n.id, d); if (f >= m * 0.9) return 1; if (f || d === S.d.oggi) return f / m;
    for (var x = d - 1; x >= d - 7; x--) if (fattoIl(n.id, x)) return 0;
    return null;
}
function coloreSegno(c) { return SCURO ? nomeCol(c) : mix(c, '#000000', lum(c) > 0.6 ? 0.78 : 0.9); }
/* con due mesi solo quelle fatte: le righe sono strette */
function segni(quad, vista, accesi, piccoli) {
    if (vista > 2) return ''; var l = siRipetono(S.sel); piccoli = piccoli || {}; if (!l.length && !Object.keys(piccoli).length && !S.d.tempo.r.size) return '';
    return quad.map(function (q) {
        var p = primo(q.m), off = dow(p), L = lungo(q.m), h = '', A = alta(q);
        for (var i = 0; i < L; i++) {
            var d = p + i, giorno = []; l.forEach(function (n) { var k = quotaSegno(n, d); if (k !== null && (k || vista === 1) && giorno.length < 4) giorno.push([n, k, n.sett[dow(d)]]); });
            (piccoli[d] || []).forEach(function (x) { var f = d > S.d.oggi || !x[1] ? 0 : fattoIl(x[0], d) / x[1], k = f >= 0.9 ? 1 : f; if ((k || vista === 1) && giorno.length < 4) giorno.push([S.n[x[0]], k, x[1]]); });
            var N = giorno.length;
            // riposa solo quello che si ripete: una luna piccola al posto delle lineette
            if (leggero(d) && !riposa(d) && (vista === 1 || !S.sel)) { var z = vista === 1 ? 12 : Math.min(8, q.h - A - 2), lx = q.x - q.x + ((i + off) % 7 + 0.5) * q.w - z / 2 + (N ? 17 : 0), ly = riga(q, Math.floor((i + off) / 7)) - q.y + (vista === 1 ? A / 2 + 4.4 + (d === S.d.oggi ? 1.5 : 0) : A + 1.5); if (z >= 5) h += '<path d="' + LUNA + '" stroke="none" transform="translate(' + lx.toFixed(1) + ' ' + ly.toFixed(1) + ') scale(' + (z / 24).toFixed(3) + ')" fill="' + (SCURO || vista === 1 && accesi.has(d) ? '#FFE9A8' : '#4A4B63') + '"/>'; }
            if (!N) continue;
            var cx = ((i + off) % 7 + 0.5) * q.w, Y = riga(q, Math.floor((i + off) / 7)) - q.y, su = vista === 1 && accesi.has(d);
            var y = vista === 1 ? A / 2 + 6.3 + (d === S.d.oggi ? 1 : 0) - (N > 2 ? 0.6 : 0) : A + 4.5, passo_ = vista === 1 ? (N > 3 ? 2.85 : N > 2 ? 3.3 : 4) : 2.7, sp = N > 3 ? 1.45 : N > 2 || vista === 2 ? 1.6 : 1.8;
            if (vista === 1 && N > 1) passo_ = Math.min(passo_, (A - 1.5 - y) / (N - 1));
            giorno.forEach(function (g, r) {
                var yy = Y + y + r * passo_; if (yy - Y > q.h - 0.5) return;
                var w = Math.max(8, Math.min(24, 2.71 * Math.sqrt(g[2]))) * (vista === 2 ? 0.85 : 1), x = cx - w / 2;
                var linea = function (k, c, o) { return '<path d="M' + x.toFixed(1) + ' ' + (yy + 0.8).toFixed(1) + 'L' + (x + w * k).toFixed(1) + ' ' + (yy + 0.8 - 1.6 * k).toFixed(1) + '" stroke="' + c + '" stroke-width="' + sp + '"' + (o ? ' opacity="' + o + '"' : '') + '/>'; };
                var c = su ? mix(g[0].suo || g[0].colore, '#ffffff', 0.72) : coloreSegno(g[0].suo || g[0].colore);
                // da oggi in poi quello che manca ha gia' il suo colore, piu' leggero; nei giorni passati e' grigio
                if (g[1] < 1) h += d >= S.d.oggi ? linea(1, c, su ? 0.62 : 0.5) : linea(1, su ? '#ffffff' : SCURO ? '#5A5A63' : '#B2B2BA', su ? 0.42 : 0);
                if (g[1] > 0) h += linea(Math.max(0.12, g[1]), c);
            });
        }
        return h ? '<svg class="cl-seg_" aria-hidden="true" style="left:' + q.x + 'px;top:' + q.y.toFixed(1) + 'px" width="' + (q.w * 7).toFixed(1) + '" height="' + (finisce(q) - q.y).toFixed(1) + '">' + h + '</svg>' : '';
    }).join('');
}
/* i numeri, i nomi dei mesi, le bandierine. accesi = giorni sotto una striscia piena */
function numeri(quad, vista, accesi, flag, cursore, riposo, nomi, piccoli, ore_, alti, pallidi) {
    var corpoT = vista === 1 ? 16 : vista === 2 ? 14.5 : vista === 4 ? 11.5 : 7.5, h = '', su = nomi && (siRipetono(S.sel).length || Object.keys(piccoli || {}).some(function (d) { return piccoli[d].length; }) || S.d.tempo.r.size) ? 5 : 0;   // il numero sale per far posto alle lineette
    quad.forEach(function (q) {
        var p = primo(q.m), off = dow(p), L = lungo(q.m);
        if (q.t) h += '<span class="cl-mt" style="left:' + (q.x + 3).toFixed(1) + 'px;top:' + (q.y - q.t - (vista === 12 ? 3 : 6)).toFixed(1) + 'px;font-size:' + q.t + 'px">' + esc(nomeMese(q.m)) + '</span>';
        for (var i = vista === 1 && !q.dopo ? -off : 0; i < L; i++) {
            var c = (i + off) % 7, r = Math.floor((i + off) / 7), d = p + i, x = q.x + c * q.w, y = riga(q, r), b = i >= 0 && q.giu && nomi && nomi[d];
            var V = alti && q.vetro || 0;
            if (V) { h += '<span class="cl-d' + (i < 0 ? ' fuori' : riposo && riposo.has(d) ? ' rip' : alti[d] === undefined ? ' zitto' : '') + (d === S.d.oggi && i >= 0 ? ' oggi' : '') + (d === cursore ? ' cur' : '') + '" style="left:' + x.toFixed(1) + 'px;top:' + (y + V + 3).toFixed(1) + 'px;width:' + q.w.toFixed(1) + 'px;height:21px;font-size:15px">' + (i < 0 ? D(d).getUTCDate() : i + 1) + '</span>'; y += V - (riposo && riposo.has(d) ? 34 : alti[d] || 0) - 3; }
            else if (!ore_ || i < 0 || ore_[d] === undefined) h += '<span class="cl-d' + (ore_ && i >= 0 && !(riposo && riposo.has(d)) ? ' zitto' : '') + (i < 0 ? ' fuori' : riposo && riposo.has(d) ? ' rip' : accesi.has(d) && (SCURO || !(pallidi && pallidi.has(d))) ? ' on' : '') + (d === S.d.oggi && i >= 0 ? ' oggi' : '') + (d === cursore ? ' cur' : '') + '" style="left:' + x.toFixed(1) + 'px;top:' + (y + (b && !su ? 2 : 0) - su - (su && d === S.d.oggi && i >= 0 ? 1.5 : 0)).toFixed(1) + 'px;width:' + q.w.toFixed(1) + 'px;height:' + (alta(q) + 2) + 'px;font-size:' + corpoT + 'px">' + (i < 0 ? D(d).getUTCDate() : i + 1) + '</span>';
            if (b) h += bandiera(b, x, y + sporge(q) - 27, q.w);
            else if (i >= 0 && flag[d]) { var z = (vista === 1 ? 19 : vista === 2 ? 16 : vista === 4 ? 9 : 6) + (flag[d] < 0 && vista < 4 ? 3 : 0); h += '<span class="cl-fl' + (Math.abs(flag[d]) === 2 ? '' : ' gialla') + (flag[d] < 0 ? ' vuota' : '') + '" style="left:' + (x + q.w - z).toFixed(1) + 'px;top:' + (y - 3).toFixed(1) + 'px;width:' + z + 'px;height:' + z + 'px">' + (z > 12 ? ic('flag', z - 7, 2.8) : '') + '</span>'; }
        }
    });
    return h;
}
/* le date con la bandierina: 2 rossa = scadenza o molto importante, 1 gialla = obiettivo o importante. Col segno meno e' vuota e
   tratteggiata: da oggi in poi, una data che non e' ancora di un progetto. Con un progetto scelto, solo le sue. */
function bandierine(id) {
    var out = {}, mie = id ? new Set(ramo(id)) : null;
    var metti = function (d, f, sola) { var c = out[d] || 0; out[d] = Math.max(Math.abs(c), f) * (sola || c < 0 ? -1 : 1); };
    S.d.nodi.forEach(function (n) { if (mie && !mie.has(n.id)) return; if (n.due !== null) metti(n.due, 2); if (n.target !== null) metti(n.target, 1); });
    S.d.eventi.forEach(function (e) { if (mie ? !mie.has(e.p) : false) return; for (var d = e.da; d <= e.a && d < e.da + 60; d++) metti(d, e.alta ? 2 : 1, senzaP(e) && d >= S.d.oggi); });
    return out;
}
/* i titoli scritti sulle bandiere: per ogni giorno la data piu' importante (prima quella senza progetto), e quante sono. Quella di piu' giorni, solo sul primo */
function titoli(id) {
    var out = {}, mie = id ? new Set(ramo(id)) : null;
    var metti = function (d, f, nome, sola) { var c = out[d]; if (!c) out[d] = { f: f, nome: nome, sola: sola, n: 1 }; else { c.n++; if (f > c.f || (f === c.f && sola && !c.sola)) { c.f = f; c.nome = nome; c.sola = sola; } } };
    S.d.eventi.forEach(function (e) { if (!mie || mie.has(e.p)) metti(e.da, e.alta ? 2 : 1, e.nome, senzaP(e) && e.a >= S.d.oggi); });
    S.d.nodi.forEach(function (n) { if (mie && !mie.has(n.id)) return; if (n.due !== null) metti(n.due, 2, n.nome); if (n.target !== null) metti(n.target, 1, n.nome); });
    return out;
}
/* quanto e' larga una scritta in grassetto, circa, in parti del corpo */
function larga(x) { return Array.from(x).reduce(function (n, c) { return n + (/[iIlj.,:;'|! ]/.test(c) ? 0.31 : /[ftr\-()\/1]/.test(c) ? 0.43 : /[mwMW@%]/.test(c) ? 0.9 : /[A-Z0-9]/.test(c) ? 0.68 : 0.59); }, 0); }
/* un titolo in due righe al massimo: la parola troppo lunga si taglia da sola, cosi' quella dopo si legge («Comuni…», «EXAM») */
function inDue(nome, spazio) {
    var p = String(nome).trim().split(/\s+/), taglia = function (x, forza) { if (!forza && larga(x) <= spazio) return x; while (x.length > 1 && larga(x) + 0.75 > spazio) x = x.slice(0, -1); return x.replace(/[\s,.:;-]+$/, '') + '…'; };
    var a = p.shift(); while (p.length && larga(a + ' ' + p[0]) <= spazio) a += ' ' + p.shift();
    if (p.length && !/[^\s\-–—:,.]/.test(p[0])) p.shift();   // un trattino da solo non apre la seconda riga
    return [taglia(a)].concat(p.length ? [taglia(p.join(' '))] : []);
}
/* la bandiera: l'asta a sinistra del suo giorno, il titolo sul telo. Piu' date lo stesso giorno: ne spunta un'altra dietro */
function bandiera(b, x, y, w) {
    var W = Math.min(w - 2, 104), c = W > 74 ? 11 : 9, z = b.n > 1 ? 3 : 0, r = inDue(b.nome, (W - 6 - z) / c), f = W - 2 - z;
    var telo = function (dx, dy) { return 'M' + (3.5 + dx) + ' ' + (4.5 + dy) + 'C' + (f * 0.36 + dx).toFixed(1) + ' ' + (1 + dy) + ' ' + (f * 0.66 + dx).toFixed(1) + ' ' + (9 + dy) + ' ' + (f + dx).toFixed(1) + ' ' + (4.5 + dy) + 'V' + (26 + dy) + 'C' + (f * 0.66 + dx).toFixed(1) + ' ' + (30.5 + dy) + ' ' + (f * 0.36 + dx).toFixed(1) + ' ' + (22.5 + dy) + ' ' + (3.5 + dx) + ' ' + (26 + dy) + 'Z'; };
    return '<span class="cl-ban' + (b.f === 2 ? '' : ' gialla') + (b.sola ? ' vuota' : '') + '" style="left:' + (x + 1).toFixed(1) + 'px;top:' + (y - 3).toFixed(1) + 'px;width:' + W.toFixed(1) + 'px"><svg aria-hidden="true" width="' + W.toFixed(1) + '" height="36">' + (z ? '<path class="d" d="' + telo(3, -3) + '"/>' : '') + '<path class="a" d="M2 4V35"/><path class="t" d="' + telo(0, 0) + '"/></svg><b style="width:' + (f - 4).toFixed(1) + 'px;font-size:' + c + 'px">' + r.map(esc).join('<br>') + '</b></span>';
}
function senzaP(e) { return !(e.p && S.n[e.p]); }
/* chi si vede grosso per primo quando nessuna penna e' scelta: gli obblighi, chi ha piu' ore, in fondo chi si ripete e basta */
function inOrdine(ids) {
    var r = { must: 0, should: 1, nice: 2 }, k = {};
    ids.forEach(function (id, i) { var o = resta(id); k[id] = [o || dip(id).size ? 0 : 1, r[S.n[id].prio] === 0 ? 0 : 1, -o, i]; });
    return ids.slice().sort(function (a, b) { for (var i = 0; i < 4; i++) if (k[a][i] !== k[b][i]) return k[a][i] - k[b][i]; return 0; });
}
/* quanto va a un progetto (con quello che ha dentro) in un giorno, senza cio' che si ripete: il piano, o il fatto se e' di piu' */
function minutiIl(id, d) {
    var p = S.d.piano[d] || {}, f = S.d.fatti[d] || {}, a = 0, b = 0;
    ramo(id).forEach(function (x) { if (S.n[x].sett && !S.n[x].ore) return; a += p[x] ? p[x][0] : 0; b += f[x] || 0; });
    return d > S.d.oggi ? a : Math.max(a, b);
}
/* Le ore di un giorno evidenziato: quelle che il piano gli da'. Chi non ha inchiostro si divide in parti uguali il tempo che quel giorno
   resta libero (tolto quello che si ripete e quello gia' nel piano): prima fra i principali, poi dentro ognuno fra le sue parti. */
function bloccoIl(id, d) { var p = (S.d.piano[d] || {})[id], s = new Set(); if (p) return p[0]; ripete(id, d, d, s); return s.size ? S.n[id].sett[dow(d)] : 0; }
/* se quel giorno prende una parte del tempo libero: evidenziato e senza inchiostro, lui o qualcuno che ha dentro. io = anche se il tratto non e' salvato */
function vuoleParte(id, d, io) {
    if (suo(id) || S.n[id].fine && d >= S.n[id].fine) return false;
    var dentro = figli(id).filter(function (k) { return ramo(k).some(function (x) { return x === io || dip(x).has(d); }); });
    return dentro.length ? dentro.some(function (k) { return vuoleParte(k, d, io); }) : id === io || dip(id).has(d);
}
/* il tempo di un giorno che si dividono le parti di un progetto (o quelli grandi). (poolOn nell'app) */
function pozzo(su, d, io) {
    if (su) return parteIl(su, d, io) + bloccoIl(su, d);
    var tot = minDi(d) - S.d.nodi.reduce(function (a, n) { return a + bloccoIl(n.id, d); }, 0);
    // di oggi, quello che c'e' ancora dopo quello che si e' fatto, e quello che loro hanno gia' fatto
    if (d === S.d.oggi) return Math.max(0, oggiResta() - oggiRipete()) + radici().reduce(function (a, x) { return a + (vuoleParte(x, d, io) ? fattiSuoi(x, d) : 0); }, 0);
    return Math.max(0, tot);
}
/* il suo tempo di quel giorno e' una parte di quello del padre (o del tempo libero), non ore sue */
function divide(id, d) { return dip(id).has(d) && vuoleParte(id, d, id); }
/* Tanti minuti a chi divide un giorno: prima quello che non ha nessuno, poi quello degli altri in proporzione. Torna come si dividono i
   giorni; null = quel giorno non c'e' tanto tempo. (sharesFor nell'app) */
function quotePer(id, d, min) {
    var su = padre(id), tot = pozzo(su, d, id), m = Math.max(0, min - ramo(id).reduce(function (a, x) { return a + bloccoIl(x, d); }, 0)); if (m > tot + 0.5) return null;
    var qui = figli(su || 0).filter(function (k) { return vuoleParte(k, d, id); }), ora = {}, loro = 0, out = {}, g = I(d);
    qui.forEach(function (k) { ora[k] = parteIl(k, d, id); if (k !== id) loro += ora[k]; }); var meno = loro > tot - m ? (tot - m) / loro : 1;
    Object.keys(S.d.tempo.s).forEach(function (k) { Object.keys(S.d.tempo.s[k]).forEach(function (x) { if (x === g && S.n[k] && padre(+k) === su) return; (out[k] = out[k] || {})[x] = S.d.tempo.s[k][x]; }); });
    qui.forEach(function (k) { (out[k] = out[k] || {})[g] = Math.max(1, Math.round((k === id ? m : ora[k] * meno) / Math.max(1, tot) * 1000)); });
    return out;
}
function parteIl(id, d, io) {
    if (!vuoleParte(id, d, io)) return 0;
    var su = padre(id), tot = pozzo(su, d, io);
    // diviso come si e' scelto, se si e' scelto per quelli che ci sono adesso; se no in parti uguali
    var quota = function (k) { return S.quote[k] && S.quote[k][d] || 0; }, qui = figli(su || 0).filter(function (k) { return vuoleParte(k, d, io); }), scelte = figli(su || 0).filter(quota);
    if (!scelte.length || scelte.length !== qui.length || !qui.every(quota)) return tot / qui.length;
    return tot * quota(id) / Math.max(1000, scelte.reduce(function (a, k) { return a + quota(k); }, 0));
}
function oreIl(id, d) {
    var m = minutiIl(id, d); if (d < S.d.oggi || !vuoleParte(id, d, id)) return m;
    return Math.max(m, parteIl(id, d, id) + ramo(id).reduce(function (a, x) { return a + bloccoIl(x, d); }, 0));
}
function futuriDi(id) { var n = S.n[id]; return Array.from(dip(id)).filter(function (d) { return d >= S.d.oggi && !riposa(d) && (!n.fine || d < n.fine); }); }
/* il mese con le ore al posto dei giorni: ogni giorno evidenziato e' un gradino alto quanto il suo tempo */
/* Chi si prende il tempo di un giorno, da oggi in poi: i progetti evidenziati (le parti piu' in fondo, non chi sta sopra) e quello che si
   ripete. [id, minuti]. (dayParts nell'app) */
function partiDelGiorno(d, di) {
    if (riposa(d)) return []; var visti = new Set(), parti = []; di = di || dip;
    radici().forEach(function (r) {
        if (di(r).has(d)) foglieIl(r, d, di).forEach(function (id) { ramo(id).forEach(function (x) { visti.add(x); }); for (var a = padre(id), g = 0; a && g++ < 30; a = padre(a)) if (!S.n[a].sett) visti.add(a); parti.push([id, oreIl(id, d)]); });
    });
    S.d.nodi.forEach(function (n) { var m = visti.has(n.id) ? 0 : bloccoIl(n.id, d); if (m >= 1) parti.push([n.id, m]); });
    return parti;
}
/* Quello che si era chiesto a un giorno e quello che si e' fatto: il tempo in un progetto va al piano di quel progetto, o del piu' vicino
   sopra di lui, o di quello che ha dentro (non di quello che li' si ripete, che vuole il suo tempo). Quello che non e' di nessuno non
   era previsto. piano = [[id, minuti]] → { chiesti: [[id, minuti, fatti]], suoi: [[id, minuti]], altri: [[id, minuti]] }. (match nell'app) */
function combina(piano, d) {
    var o = { chiesti: piano.map(function (p) { return [p[0], p[1], 0, 0]; }), suoi: [], altri: [] }, posto = {}, f = S.d.fatti[d] || {}; o.chiesti.forEach(function (p) { posto[p[0]] = p; });
    var linea = function (id) { var l = [id]; for (var a = padre(id), g = 0; a && g++ < 30; a = padre(a)) l.push(a); return l; };
    // prima chi sta piu' dentro: chi sta sopra riempie quello che hanno lasciato
    Object.keys(f).filter(function (k) { return S.n[k]; }).map(function (k) { return [+k, f[k], linea(+k)]; }).sort(function (a, b) { return b[2].length - a[2].length; }).forEach(function (x) {
        var sopra = x[2].filter(function (a) { return posto[a]; })[0], dentro = sopra ? [posto[sopra]] : o.chiesti.filter(function (p) { return !S.n[p[0]].sett && linea(p[0]).indexOf(x[0]) >= 0; }), resta_ = x[1];
        if (!dentro.length) { o.altri.push([x[0], x[1]]); return; }
        o.suoi.push([x[0], x[1]]); dentro.forEach(function (p) { var n = Math.min(resta_, p[1] - p[2]); p[2] += n; resta_ -= n; }); dentro[dentro.length - 1][3] += resta_;
    });
    return o;
}
/* il piano di un giorno passato, o di oggi, e quanto se n'e' fatto. (dayDone nell'app) */
function fattoDi(d) {
    if (S.fatte[d]) return S.fatte[d]; var p = S.d.piano[d] || {}, passato = d < S.d.oggi;
    var o = combina(passato ? riposa(d) ? [] : Object.keys(p).filter(function (k) { return S.n[k]; }).map(function (k) { return [+k, p[k][0]]; }) : partiDelGiorno(d), d);
    if (passato) S.fatte[d] = o; return o;   // oggi cambia mentre si evidenzia
}
/* Quanto del piano di certi progetti si e' fatto quel giorno (0-1), senza quello che si ripete, che ha la sua lineetta. Se non era previsto
   niente basta averci lavorato. (partOfPlan nell'app) */
function quantoFatto(ids, d) {
    var miei = {}, tot = 0, fatto = 0; ids.forEach(function (id) { ramo(id).forEach(function (x) { miei[x] = 1; }); });
    fattoDi(d).chiesti.forEach(function (p) { if (miei[p[0]] && !S.n[p[0]].sett) { tot += p[1]; fatto += p[2]; } });
    var q = tot >= 1 ? fatto / tot : ids.some(function (id) { return fattiSuoi(id, d) >= 10; }) ? 1 : 0; return q > 0.97 ? 1 : q < 0.03 ? 0 : q;
}
/* L'inchiostro che sale: le strisce dei giorni passati, e di oggi, sono pallide dall'alto fin dove il piano e' stato fatto. Sta sopra alle
   strisce, del colore della pagina: dove non c'e' striscia non si vede. chi(d) = i progetti della striscia di un giorno. (veilOf nell'app) */
function velo(quad, chi) {
    var h = '', pallidi = new Set(), n = function (v) { return v.toFixed(1); };
    quad.forEach(function (q) {
        var p = primo(q.m), off = dow(p), A = alta(q), L = q.w > 30 ? 2.5 : 1.2, o = '';
        for (var i = 0; i < lungo(q.m) && p + i <= S.d.oggi; i++) {
            var ids = chi(p + i); if (!ids || !ids.length) continue; var f = quantoFatto(ids, p + i); if (f === 1) continue; if (f < 0.62) pallidi.add(p + i);
            // piu' progetti sono una pila, che sporge sotto
            var H = A + Math.min(5, (q.h - A - 1) / 2) * (ids.length - 1) + 3, x = (i + off) % 7 * q.w, y = riga(q, Math.floor((i + off) / 7)) - q.y - 1, giu = y + H * (1 - f), in_ = L * (1 - 2 * (1 - f));
            o += 'M' + n(x + L) + ' ' + n(y) + 'h' + n(q.w) + 'L' + n(x + q.w + in_) + ' ' + n(giu) + 'h' + n(-q.w) + 'Z';
        }
        if (o) h += '<svg class="cl-st cl-velo" aria-hidden="true" style="left:' + n(q.x) + 'px;top:' + n(q.y) + 'px" width="' + n(q.w * 7) + '" height="' + n(finisce(q) - q.y) + '"><path d="' + o + '"/></svg>';
    });
    return { html: h, pallidi: pallidi };
}
/* Tutto il tempo di un giorno e chi se lo prende; quello che manca e' libero (id 0). Il piu' grande per primo. Di un giorno passato,
   quello che si e' fatto, e quanto era previsto (piano). [id, minuti, fatti oggi, fuori dal piano]. (dayTime nell'app) */
function tempoDi(d, di) {
    var parti = [], tot, somma = function () { return parti.reduce(function (a, p) { return a + p[1]; }, 0); }, inFila = function (a, b) { return b[1] - a[1]; };
    if (d < S.d.oggi) {
        var x = fattoDi(d), piano = x.chiesti.reduce(function (a, p) { return a + p[1]; }, 0), altri = x.altri.reduce(function (a, p) { return a + p[1]; }, 0);
        parti = x.suoi.map(function (p) { return p.slice(); }); tot = Math.max(piano, somma()) + altri;
        return { tot: tot, piano: piano, parti: parti.concat(x.altri.map(function (p) { return [p[0], p[1], undefined, piano > 0]; })).sort(inFila) };
    }
    if (riposa(d)) return { tot: 0, parti: [] };
    tot = Math.max(minDi(d), d === S.d.oggi ? fattiIl(d) : 0);
    parti = partiDelGiorno(d, di).filter(function (p) { return p[1] >= 1; }); var s = somma(), libero = Math.max(0, tot - s); if (s > tot) parti.forEach(function (p) { p[1] *= tot / s; });
    if (d === S.d.oggi) { var y = combina(parti, d); parti = y.chiesti; y.altri.forEach(function (p) { var m = Math.min(libero, p[1]); if (m >= 1) parti.push([p[0], m, undefined, true]); libero -= m; }); }   // quello non previsto prende il tempo ancora libero
    if (libero >= 1) parti.push([0, libero]);
    return { tot: tot, parti: parti.sort(inFila) };
}
/* l'orologio accanto alla boccetta: il tempo di ogni giorno, finche' non si tocca di nuovo */
function conTempo() { return S.tempo && S.vista === 1 && !conOre(); }
/* ---- il tempo di ogni giorno ----
   Ogni giorno e' un bicchiere alto quanto il suo tempo libero. Dentro, dal basso: quello che si ripete, a righe, poi i progetti, ognuno
   alto quanto le sue ore e col suo numero se c'e' posto. Vuoto = libero. Il numero del giorno sta sotto, sempre sulla stessa linea.
   Di un giorno passato il bicchiere e' il piano, pieno quanto si e' fatto: chi ha fatto di piu' esce dal bordo, e quello che non era
   previsto sta sopra, pallido. Oggi il piano e' pallido, e si accende mentre si fa. (dayGlasses nell'app) */
var PIEDE = 32, PENDE = 0.11, ARIA = 3;
/* il tempo del giorno piu' lungo della settimana solita, e quanto e' alto: un'ora deve bastare per scriverci dentro */
function tempoPieno() { return Math.max.apply(null, [180].concat(S.d.tempo.a || sempreDiPrima())); }
function altoVetro() { return Math.round(Math.max(62, Math.min(112, tempoPieno() / 60 * 12.4))); }
function altoPassato(x, B) { return Math.max(4, Math.min(1, x.tot / tempoPieno()) * B); }
function altoGiorno(d, B) {
    if (d >= S.d.oggi && riposa(d)) return 34;
    if (d < S.d.oggi) { var x = tempoDi(d); return x.tot < 1 ? 0 : altoPassato(x, B) + (x.parti.some(function (p) { return p[3]; }) ? ARIA : 0); }
    var m = Math.max(minDi(d), d === S.d.oggi ? fattiIl(d) : 0);
    return m < 1 ? 0 : Math.max(4, Math.min(1, m / tempoPieno()) * B);
}
/* di ogni mese del rotolo, quanto posto serve sopra ai numeri di ogni settimana (con la bandiera, se c'e') */
function altezze(B, date) {
    var o = []; for (var m = S.primo; m < S.primo + ROTOLO; m++) { var p = primo(m), l = []; for (var w = 0; w < righeDi(m); w++) l.push(6); for (var i = 0; i < lungo(m); i++) { w = Math.floor((i + dow(p)) / 7); l[w] = Math.max(l[w], Math.round(altoGiorno(p + i, B) + (date[p + i] ? 27 : 0))); } o.push(l); }
    return o;
}
/* chi sta sopra a chi, uguale tutti i giorni: prima chi si ripete (il piu' lungo in fondo), poi i progetti come nell'elenco, in cima il libero */
function inVetro(parti) {
    var posto = {}, n = 0, giro = function (id) { posto[id] = ++n; figli(id).forEach(giro); }; radici().forEach(giro);
    var k = function (p) { var x = S.n[p[0]]; return !x ? 1e9 : p[3] ? 1e6 + posto[p[0]] : x.sett ? -x.sett.reduce(function (a, b) { return a + b; }, 0) : posto[p[0]]; };
    return parti.slice().sort(function (a, b) { return k(a) - k(b) || posto[a[0]] - posto[b[0]]; });
}
function vetri(quad, tempi) {
    var h = '', alti = {}, uso = {}, defs = '', V = SCURO ? ['#141418', '#5D5D66'] : ['#F6F6F8', '#B4B4BE'];
    var righe = function (id) { if (!uso[id]) { var c = corpo(S.n[id].colore), k = uso[id] = 'clv' + (++uno); defs += '<pattern id="' + k + '" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><rect width="6" height="6" fill="' + mix(c, '#000000', 0.7) + '"/><rect width="3" height="6" fill="' + mix(c, '#ffffff', 0.9) + '"/></pattern>'; } return 'url(#' + uso[id] + ')'; };
    quad.forEach(function (q) {
        var p = primo(q.m), off = dow(p), B = q.vetro, W = q.w - 4 - PENDE * B;
        var pezzo = function (x, w, a, b, f, st, sp) { var n = function (v) { return v.toFixed(1); }; return '<path d="M' + n(x + b * PENDE) + ' ' + n(B - b) + 'H' + n(x + w + b * PENDE) + 'L' + n(x + w + a * PENDE) + ' ' + n(B - a) + 'H' + n(x + a * PENDE) + 'Z" fill="' + f + '" stroke="' + st + '" stroke-width="' + sp + '" stroke-linejoin="round"/>'; };
        for (var i = 0; i < lungo(q.m); i++) {
            var x = tempi[p + i]; if (!x) continue;
            var passato = x.piano !== undefined, H = passato ? altoPassato(x, B) : altoGiorno(p + i, B), u = H / x.tot, a = 0, orlo = passato ? x.piano * u : H, fuori = false, o = orlo >= 1 ? pezzo(1, W - 2, 0, orlo, V[0], V[1], 1.5) : '', scritte = '', righe_ = ''; alti[p + i] = altoGiorno(p + i, B);
            inVetro(x.parti).forEach(function (e) {
                if (passato && e[3] && !fuori) { fuori = true; a = Math.max(a, orlo) + ARIA; }   // fuori dal piano: sopra al bordo
                var id = e[0], t_ = e[1] * u, c = id ? S.n[id].sett ? righe(id) : corpo(S.n[id].colore) : '', sottile = t_ <= 2.6;
                if (id) o += !sottile ? pezzo(2.2, W - 4.4, a + (a ? 1.7 : 0.8), a + t_ - 0.8, c, c, 1.4) : pezzo(2, W - 4, a + 0.6, a + 1.6, c, c, 1);
                // oggi: quello che resta da fare e' pallido, e il numero e' quello che manca (un segno se non manca niente)
                var f = e[2] === undefined ? null : Math.min(1, e[2] / e[1]), tutto = f !== null && (f > 0.97 || (1 - f) * e[1] < 3), su = f && !tutto ? t_ * f : 0, velato = e[3] || f !== null && !tutto, mezzo = su && t_ - su >= 14 ? su + (t_ - su) / 2 : t_ / 2;
                if (velato && !sottile) { var vc = e[3] && passato ? 'var(--bg)' : V[0]; o += '<g opacity="' + (e[3] ? 0.48 : SCURO ? 0.64 : 0.7) + '">' + pezzo(2.2, W - 4.4, a + (su || (a ? 1.7 : 0.8)), a + t_ - 0.8, vc, vc, 1.6) + '</g>'; }
                if (su && (t_ - su >= 14 || t_ < 11.4)) righe_ += 'M' + (1.5 + (a + su) * PENDE).toFixed(1) + ' ' + (B - a - su).toFixed(1) + 'h' + (W - 3).toFixed(1);
                var m = Math.round(e[1] / 5) * 5, z = t_ >= 16 ? 13 : 11, resta_ = f === null ? m : tutto ? 0 : Math.max(5, Math.round(e[1] * (1 - f) / 5) * 5), s_ = resta_ ? /^(\d+)(\D\d*)$/.exec(hcorte(resta_)) : [0, '✓', ''], chiaro = velato && mezzo > su && !SCURO;
                if (t_ >= 11.4 && m) scritte += '<text class="' + (id ? S.n[id].sett && !chiaro ? 'r' : '' : 'l') + '"' + (chiaro ? ' style="fill:' + nomeCol(S.n[id].colore) + '"' : '') + ' x="' + (W / 2 + (a + mezzo) * PENDE).toFixed(1) + '" y="' + (B - a - mezzo + z * 0.36).toFixed(1) + '" font-size="' + z + '">' + s_[1] + '<tspan font-size="' + (z * 0.8).toFixed(1) + '">' + s_[2] + '</tspan></text>';
                a += t_;
            });
            if (righe_) o += '<path d="' + righe_ + '" fill="none" stroke="' + (SCURO ? '#fff' : 'var(--text)') + '" stroke-width="1.6"/>';
            h += '<svg class="cl-st cl-vetro" aria-hidden="true" style="left:' + (q.x + (i + off) % 7 * q.w + 2).toFixed(1) + 'px;top:' + riga(q, Math.floor((i + off) / 7)).toFixed(1) + 'px" width="' + (q.w - 4).toFixed(1) + '" height="' + B + '">' + o + scritte + '</svg>';
        }
    });
    return { html: (defs ? '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' + defs + '</defs></svg>' : '') + h, alti: alti };
}
function conOre() { return S.ore && S.vista === 1 && S.sel; }
function gradini(quad, ore_, date) {
    var max = 180, h = ''; for (var d in ore_) max = Math.max(max, ore_[d]);
    quad.forEach(function (q) {
        var p = primo(q.m), off = dow(p), L = lungo(q.m), A = alta(q), basso = Math.max(29, A - 6), alto = Math.max(basso + 4, q.h - 2), c = corpo(S.n[S.sel].colore);
        for (var i = 0; i < L; i++) { var m = ore_[p + i]; if (m === undefined) continue;
            var f = date[p + i] ? A : basso + Math.min(1, m / max) * (alto - basso), x = q.x + (i + off) % 7 * q.w, y = riga(q, Math.floor((i + off) / 7)) + 1 + A;
            h += '<svg class="cl-st" aria-hidden="true" style="left:' + (x + 2).toFixed(1) + 'px;top:' + (y - f).toFixed(1) + 'px" width="' + (q.w - 4).toFixed(1) + '" height="' + f.toFixed(1) + '">' + striscia(q.w - 4, f, c, p + i) + '</svg><span class="cl-ora" style="left:' + x.toFixed(1) + 'px;top:' + (y - f).toFixed(1) + 'px;width:' + q.w.toFixed(1) + 'px;height:' + f.toFixed(1) + 'px"><i style="top:' + (date[p + i] ? 8 : 1.5) + 'px">' + (i + 1) + '</i><b' + (m >= 60 && Math.round(m / 5) % 12 ? ' class="l"' : '') + '>' + (m < 3 ? '0h' : hcorte(Math.round(m / 5) * 5)).replace(/h(\d*)$/, '<small>h$1</small>').replace(/m$/, '<small>m</small>') + '</b></span>';
        }
    });
    return h;
}
/* Piu' progetti evidenziati lo stesso giorno: quelli da almeno due ore sono fogli uno sopra l'altro (tre al massimo), gli altri una
   lineetta sotto il numero. Uno solo si colora sempre; se nessuno arriva a due ore si colora quello che ne ha di piu'. */
var DUE_ORE = 120;
function disposti(quad, di) {
    var o = { grandi: {}, piccoli: {} }, chi = inOrdine(radici()), a = primo(quad[0].m), b = primo(quad[quad.length - 1].m + 1);
    for (var d = a; d < b; d++) {
        var l = chi.filter(function (id) { return di(id).has(d); }); if (!l.length) continue;
        if (l.length === 1) { o.grandi[d] = l; continue; }
        var m = {}; l.forEach(function (id) { m[id] = oreIl(id, d); });
        var g = l.filter(function (id) { return m[id] >= DUE_ORE; }).slice(0, 3); if (!g.length) g = [l.slice().sort(function (x, y) { return m[y] - m[x]; })[0]];
        o.grandi[d] = g; o.piccoli[d] = l.filter(function (id) { return g.indexOf(id) < 0; }).map(function (id) { return [id, m[id]]; });
    }
    return o;
}
/* le pile: i giorni di fila con gli stessi progetti sono un gruppo solo, e ogni foglio sporge da quello sopra, sotto e di lato */
function pile(q, grandi, di) {
    var chi = {}, p = primo(q.m), L = lungo(q.m); for (var i = 0; i < L; i++) { var l = grandi[p + i]; if (l) (chi[l.join()] = chi[l.join()] || new Set()).add(p + i); }
    var A = alta(q), dy = Math.min(5, (q.h - A - 1) / 2), dx = dy * 0.9, g = q.w > 30 ? 2.5 : 1.2;
    return Object.keys(chi).map(function (k) { var ids = k.split(','), n = ids.length; return tratti(chi[k], q).map(function (x) {
        var W = x[2] * q.w - 2 * g - dx * (n - 1), h = '', seme = x[0] * 7 + x[1] + x[2] * 31 + q.m;
        // quello sopra ha i colori delle sue parti, e il suo si vede nell'angolo girato
        var sopra = +ids[0], parti = partiDi(sopra, p + x[0] * 7 + x[1] - dow(p), x[2], di), fatto = parti.length === 1 && parti[0][1] === sopra ? '' : colorata(W, A, seme, parti.map(function (e) { return [Math.max(0, e[0] * q.w - g), corpo(S.n[e[1]].colore)]; }), A >= 12 && parti[0][1] !== sopra ? S.n[sopra].colore : '');
        for (var f = n - 1; f >= 0; f--) h += '<g transform="translate(' + (dx * f).toFixed(1) + ',' + (dy * f).toFixed(1) + ')">' + (f < n - 1 ? striscia(W, A, 'var(--bg)', seme).replace(/stroke-width="([^"]*)"/, function (t_, w) { return 'stroke-width="' + (+w + dy * 0.6).toFixed(1) + '"'; }) : '') + (!f && fatto || striscia(W, A, corpo(S.n[ids[f]].colore), seme)) + '</g>';
        return '<svg class="cl-st" aria-hidden="true" style="left:' + (q.x + x[1] * q.w + g).toFixed(1) + 'px;top:' + (riga(q, x[0]) + 1).toFixed(1) + 'px" width="' + (x[2] * q.w - 2 * g).toFixed(1) + '" height="' + (A + dy * (n - 1)).toFixed(1) + '">' + h + '</svg>';
    }).join(''); }).join('');
}
/* disegna le strisce di un livello; di(id) = i suoi giorni */
function strati(quad, sel, di, fantasma) {
    var h = '', accesi = new Set();
    if (!fantasma && conTempo() && quad === S.quad) {
        var tempi = {}; quad.forEach(function (q) { for (var d = primo(q.m); d < primo(q.m + 1); d++) { var x = tempoDi(d, di); if (x.tot >= 1) tempi[d] = x; } });
        var v = vetri(quad, tempi); return { html: v.html, accesi: accesi, alti: v.alti };
    }
    if (sel) {
        var miei = di(sel), presi = new Set(miei);
        fratelli(sel).forEach(function (id) { if (id === sel) return; var m = new Set(); di(id).forEach(function (d) { if (!presi.has(d)) { m.add(d); presi.add(d); } }); h += grossa(quad, m, spento(S.n[id].colore, 0.32)); });
        if (S.radice && sel === S.radice) radici().forEach(function (id) { if (ramo(id).indexOf(sel) >= 0) return; var m = new Set(); di(id).forEach(function (d) { if (!presi.has(d)) { m.add(d); presi.add(d); } }); h += grossa(quad, m, spento(S.n[id].colore, 0.32)); });
        else if (padre(sel)) { var r = new Set(); di(padre(sel)).forEach(function (d) { if (!presi.has(d)) r.add(d); }); h += grossa(quad, r, spento(S.n[padre(sel)].colore, 0.22)); }
        if (!fantasma && conOre()) { var o = {}; miei.forEach(function (d) { o[d] = oreIl(sel, d); }); return { html: h + gradini(quad, o, titoli(sel)), accesi: accesi, ore: o }; }
        h += trattiPenna(quad, sel, miei, di, fantasma ? 0.78 : 0); miei.forEach(function (d) { accesi.add(d); });
        if (!fantasma) { var ve = velo(quad, function (d) { return miei.has(d) ? [sel] : null; }); return { html: h + ve.html, accesi: accesi, pallidi: ve.pallidi }; }
    } else if (!fantasma) {
        var d_ = disposti(quad, di);
        h += quad.map(function (q) { return pile(q, d_.grandi, di); }).join('');
        for (var g in d_.grandi) accesi.add(+g);
        var vl = velo(quad, function (d) { return d_.grandi[d]; });
        return { html: h + vl.html, accesi: accesi, piccoli: d_.piccoli, pallidi: vl.pallidi };
    } else {
        var sotto = [];
        inOrdine(radici()).forEach(function (id) {
            var m = new Set(), altri = new Set(); di(id).forEach(function (d) { if (accesi.has(d)) altri.add(d); else m.add(d); });
            m.forEach(function (d) { accesi.add(d); }); h += grossa(quad, m, corpo(S.n[id].colore), fantasma ? 0.78 : 0); if (altri.size) sotto.push([nomeCol(S.n[id].colore), altri]);
        });
        h += sottili(quad, sotto);
    }
    return { html: h, accesi: accesi };
}

/* =====================================================================
   LA PAGINA
   ===================================================================== */
var el = {};
function impianto() {
    var h = S.host; h.textContent = ''; h.className = 'cl' + (S.radice ? ' dentro' : '');
    h.innerHTML = (S.radice ? '' : '<div class="cl-capo"><a href="progetti.php?view=all">' + esc(t('elenco')) + '</a><b aria-current="page">' + esc(t('calendario')) + '</b></div><button type="button" class="cl-rec" data-a="oggi"></button>')
        + '<div class="cl-su"><div class="cl-testa"><div class="cl-tito"><h2></h2><button type="button" class="cl-lib" data-a="ore"></button></div><div class="cl-n" role="group" aria-label="' + esc(t('mesi')) + '"></div>'
        // accanto ai mesi, che restano in cima mentre si scorre: Panoramica e Linea del tempo si raggiungono sempre
        + [['pan', 'panoramica', 'M5 19v-6M10 19V5M15 19v-9M20 19v-4'], ['lin', 'linea', 'M4 6h9M8 12h11M5 18h7']].map(function (x) { return '<button type="button" class="cl-lnk" data-a="' + x[0] + '" aria-label="' + esc(t(x[1])) + '" title="' + esc(t(x[1])) + '"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="' + x[2] + '"/></svg></button>'; }).join('') + '</div>'
        + '<div class="cl-wd" aria-hidden="true">' + [0, 1, 2, 3, 4, 5, 6].map(function (i) { return '<span>' + esc(nomeGiorno(i)) + '</span>'; }).join('') + '</div></div>'
        + '<div class="cl-griglia" tabindex="0" role="application" aria-label="' + esc(t('calendario')) + '"></div>';
    var v = document.querySelector('.cl-tav'); if (v) v.remove();
    var tav = document.createElement('div'); tav.className = 'cl-tav';
    tav.innerHTML = '<i class="cl-fondo"></i><div class="cl-info"></div><div class="cl-vass"><div class="cl-scorre"><div class="cl-dentro"></div></div><i class="cl-sep"></i></div><div class="cl-nuv" role="radiogroup" aria-label="' + esc(t('riposo_da')) + '" hidden></div><p class="cl-voce" aria-live="polite"></p><button type="button" class="cl-tondo cl-annulla" aria-label="' + esc(t('disfa')) + '">' + ic('disfa', 19, 2) + '</button>';
    document.body.appendChild(tav);
    el = { capo: h.querySelector('.cl-capo'), rec: h.querySelector('.cl-rec'), tit: h.querySelector('h2'), lib: h.querySelector('.cl-lib'), n: h.querySelector('.cl-n'), wd: h.querySelector('.cl-wd'), gr: h.querySelector('.cl-griglia'), info: tav.querySelector('.cl-info'), su: h.querySelector('.cl-su'), tav: tav, scorre: tav.querySelector('.cl-scorre'), dentro: tav.querySelector('.cl-dentro'), vass: tav.querySelector('.cl-vass'), sep: tav.querySelector('.cl-sep'), voce: tav.querySelector('.cl-voce'), nuv: tav.querySelector('.cl-nuv'), disfa: tav.querySelector('.cl-annulla') };
    el.disfa.addEventListener('click', disfa);
    el.nuv.addEventListener('click', function (e) { var b = e.target.closest('[data-r]'); if (!b) return; buzz(); scrivi('riposo', b.dataset.r); S.nuvola = false; disegna(); });
    S.penne = {}; tema();
    ['*gomma', '*data', '*riposo', '*ai'].forEach(function (k) { penna(k); });
    h.addEventListener('click', tocchi); el.info.addEventListener('click', tocchi); griglia_(el.gr);
}
var AZIONI = {
    pan: function () { foglioPanoramica(); }, lin: function () { foglioLinea('date'); }, oggi: function () { foglioOggi(); },
    disfa: disfa, ink: function () { foglioInchiostro(0); },
    tempo: function () { var si = !conTempo(); buzz(); S.ore = false; S.tempo = si; scrivi('tempo', si ? '1' : ''); if (si && S.vista !== 1) AZIONI.mesi(1); else disegna(); }, ore: function () { foglioOre(S.mese); }, vedi: function () { buzz(); S.ore = !S.ore; disegna(); }, riposa: function () { buzz(); S.nuvola = !S.nuvola; disegna(); },
    mesi: function (v) {
        // dall'anno si torna al mese che si guardava (o a quello di oggi), non a gennaio
        var a = S.mese;
        if (+v === 12 && S.vista !== 12) S.daMese = S.mese;
        else if (+v !== 12 && S.vista === 12) { var m = S.daMese || meseDi(S.d.oggi); if (Math.floor(m / 12) === Math.floor(S.mese / 12)) a = m; }
        cambiaVista(+v, a);
    }
};
function tocchi(e) {
    var b = e.target.closest('[data-a]'); if (!b || !(S.host.contains(b) || el.info.contains(b))) return;
    if (e.target.closest('a')) return;
    var f = AZIONI[b.getAttribute('data-a')]; if (f) f(b.getAttribute('data-v'));
}
/* ---------------- andare a un mese ---------------- */
/* la vista cambia: il rotolo riparte, da oggi (o dal mese che si guardava, se e' prima) */
function cambiaVista(v, m) { S.vista = v; scrivi('mesi', v); S.primo = null; porta(m); }
/* Il mese m in cima. Se e' il primo del rotolo si torna su, dove si vede anche quello che sta sopra; prima del primo il rotolo
   ricomincia da li'. */
function porta(m, piano) {
    var v = S.vista, lontano = Math.abs(m - S.mese) > 3 * v; if (v === 12) m = Math.floor(m / 12) * 12;
    if (S.primo === null || m < S.primo || m >= S.primo + ROTOLO - 2 * v) {
        S.primo = m < S.primo && S.primo !== null ? m : Math.min(meseDi(S.d.oggi), m); if (m >= S.primo + ROTOLO - 2 * v) S.primo = m;
        if (v === 12) S.primo = Math.floor(S.primo / 12) * 12; else if (v === 4 && (m - S.primo) % 2) S.primo--;
        lontano = true;
    }
    S.mese = m; S.meta = null; disegna(); if (!S.rot) return;
    var f = S.rot.file.filter(function (x) { return x.m <= m; }).pop(), y = f === S.rot.file[0] ? 0 : Math.max(0, Math.round(cima() + f.y));
    piano = piano && !lontano && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (Math.abs(y - window.scrollY) > 1) { S.meta = { m: m, y: y, t: Date.now() }; window.scrollTo({ top: y, behavior: piano ? 'smooth' : 'instant' }); }
    if (!piano) scorso();
    carica();
}
/* a che punto della pagina il rotolo comincia a passare sotto il nome del mese (che resta fermo in cima) */
function cima() { return el.gr.getBoundingClientRect().top + window.scrollY - fermo(); }
function fermo() { return (parseFloat(getComputedStyle(el.su).top) || 0) + el.su.offsetHeight; }
/* fin dove si vedono i mesi: sotto ci sono la riga della penna scelta e le penne */
function fondo() { return S.vista === 1 ? el.info.getBoundingClientRect().top : el.tav.getBoundingClientRect().top + 30; }
/* La pagina scorre: il nome in cima e' quello del mese che c'e' sotto, e si disegnano solo i mesi vicini */
function scorso() {
    if (!S || !S.d || !S.rot || !S.host.offsetParent) return;
    var y = window.scrollY, c = cima(), o = y - c;
    el.su.classList.toggle('fermo', o > -2);
    if (S.meta && (Math.abs(S.meta.y - y) < 2 || Date.now() - S.meta.t > 1500)) S.meta = null;
    if (!S.meta) {
        var soglia = S.vista === 1 ? 30 : 14, f = S.rot.file[0]; S.rot.file.forEach(function (x) { if (x.y <= o + soglia) f = x; });
        if (f.m !== S.mese) { S.mese = f.m; testa(); carica(); }
    }
    var v = vicini(); if (v !== S.vicini) griglia();
}
/* le settimane sono diventate piu' alte (o piu' basse): in cima resta quella che c'era. (samePlace nell'app) */
function stessoPosto(era, ora) {
    var o = window.scrollY - cima(); if (o <= 0) return;
    var q = era.quad.filter(function (x) { return x.y <= o + 8; }).pop() || era.quad[0], z = ora.quad.filter(function (x) { return x.m === q.m; })[0]; if (!z) return;
    // la prima settimana che si vede ancora fino al numero
    var i = 0, su = function (q, r) { return !q.vetro ? riga(q, r) : r ? riga(q, r - 1) + q.h : q.y; }, fino = function (r) { return riga(q, r) + (q.vetro ? q.vetro + 18 : alta(q) * 0.8); };
    while (i < q.r - 1 && fino(i) <= o + 8) i++;
    S.meta = null; window.scrollTo({ top: Math.max(0, Math.round(cima() + su(z, i) - (i ? 4 : 0))), behavior: 'instant' });
}
/* i mesi da disegnare: quelli sullo schermo e un po' piu' in la' */
function vicini() {
    var o = window.scrollY - cima(), a = o - 320, b = o + window.innerHeight + 260, q = S.rot.quad.filter(function (x) { return finisce(x) > a && x.y - 60 < b; });
    if (!q.length) q = S.rot.quad.slice(0, S.vista);
    S.quadN = q; return q[0].m + '-' + q[q.length - 1].m;
}
/* i giorni arrivano dal server un anno per volta: quando si va piu' in la' si chiedono gli altri (in fila con le modifiche) */
function carica() {
    if (S.carico || !S.quad.length) return; var a = Math.min(S.quad[0].m, S.mese), b = Math.max(S.quad[S.quad.length - 1].m + 1, S.mese + S.vista);
    if (S.vista === 12) a = S.mese;
    if (primo(a) >= S.d.da && primo(b) <= S.d.a + 1) return;
    var st = S; S.carico = true; manda('cal').then(function () { st.carico = false; });
}

function disegna() {
    if (!S || !S.d) return;
    if (S.primo === null) S.primo = S.vista === 12 ? Math.floor(S.mese / 12) * 12 : S.mese;
    tema(); testa(); if (el.rec) recap();   // prima cio' che sta sopra: da li' si misura il posto
    var W = el.gr.clientWidth || S.host.clientWidth, alto = window.innerHeight, sopra = el.gr.getBoundingClientRect().top + window.scrollY;
    var cala = S.cala = window.innerWidth >= 1000 ? 44 : 22;   // quanto scendono le penne: sul telefono in fondo c'e' il tasto del menu
    var giu = Math.max(0, Math.min(44, Math.max(756, Math.min(sopra, 380) + 506) - cala - alto));   // schermo basso: le penne escono di meno
    S.giu = giu; el.tav.style.setProperty('--cala', cala + 'px'); el.tav.style.setProperty('--giu', giu + 'px');
    var era = S.rot, r = rotolo(W, Math.max(S.vista === 12 ? 420 : giu || S.radice ? 205 : 250, alto - Math.min(sopra, 380) - (S.vista === 1 ? 332 : 262) + cala + giu));
    el.gr.style.height = r.alt + 'px'; if (era && era !== r && (era.vetro || r.vetro)) stessoPosto(era, r);
    el.info.hidden = S.vista > 1; el.disfa.hidden = S.vista === 1 || !S.annulla.length;   // con piu' mesi la riga sotto lascia il posto: annulla sta sopra le penne
    el.tav.classList.toggle('uno', S.vista === 1);
    griglia();
    el.gr.classList.toggle('presa', scrive());
    info(); vassoio(); nuvola(); el.voce.textContent = aiuto();
}
/* c'e' in mano qualcosa che lascia il segno: il dito non scorre, evidenzia */
function scrive() { return S.vista !== 12 && ((S.arnese === 'penna' && !!S.sel) || S.arnese === 'gomma' || S.arnese === 'riposo'); }
function griglia() {
    S.vicini = vicini(); var quad = S.quad = S.quadN;
    var a = primo(quad[0].m), b = primo(quad[quad.length - 1].m + 1) - 1, memo = {}, di = function (id) { return memo[id] || (memo[id] = giorniDi(id, a, b)); };
    var s = strati(quad, S.sel, di), flag = bandierine(S.sel), nomi = S.vista === 1 ? titoli(S.sel) : null, rip = riposi(quad, S.vista, a, b, flag, nomi);
    el.gr.innerHTML = S.rot.capi.filter(function (c) { return c.m >= quad[0].m && c.m <= quad[quad.length - 1].m; }).map(function (c) { return '<b class="cl-capom" style="top:' + c.y.toFixed(1) + 'px">' + (S.vista === 12 ? Math.floor(c.m / 12) : esc(nomeMese(c.m)) + (c.m % 12 ? '' : ' <small>' + Math.floor(c.m / 12) + '</small>')) + '</b>'; }).join('')
        + s.html + rip.html + numeri(quad, S.vista, s.accesi, flag, S.cursore, rip.giorni, nomi, s.piccoli, s.ore, s.alti, s.pallidi) + (s.ore || s.alti ? '' : segni(quad, S.vista, s.accesi, s.piccoli));
}
function testa() {
    var m = S.mese, anno = Math.floor(m / 12), z = m + S.vista - 1;
    el.n.innerHTML = [1, 2, 4, 12].map(function (v) { return '<button type="button" data-a="mesi" data-v="' + v + '" aria-pressed="' + (v === S.vista) + '" aria-label="' + esc(t(v === 1 ? 'un_mese' : 'n_mesi', { n: v })) + '">' + v + '</button>'; }).join('');
    el.tit.innerHTML = S.vista === 1 ? esc(nomeMese(m)) + ' <small>' + anno + '</small>' : S.vista === 2 ? esc(nomeMese(m, 1) + ', ' + nomeMese(z, 1)) : S.vista === 4 ? esc(t('da_a', { a: nomeMese(m, 1), b: nomeMese(z, 1) })) : String(anno);
    /* il nome del mese deve starci intero: prima se ne va l'anno, poi si rimpicciolisce */
    el.tit.style.fontSize = ''; var anno_ = el.tit.querySelector('small');
    var lungo_ = function () { var g = document.createRange(); g.selectNodeContents(el.tit); return g.getBoundingClientRect().width > el.tit.clientWidth - 4; };
    if (anno_ && lungo_()) anno_.remove();
    for (var fs = 28; fs >= 19 && lungo_(); fs--) el.tit.style.fontSize = fs + 'px';
    el.wd.style.display = S.vista === 1 ? '' : 'none';
    /* quante ore libere restano nei mesi che si vedono: e' la porta per cambiarle */
    var lib = libere(primo(m), primo(m + S.vista) - 1); el.lib.style.visibility = primo(m + S.vista) - 1 < S.d.oggi ? 'hidden' : ''; el.lib.innerHTML = '<span>' + esc(t('ore_l', { h: ore(lib) })) + '</span>' + ic('dx', 13, 2.8);
}
function recap() {
    var f = S.d.fare, manca = f.reduce(function (n, r) { return n + r.manca; }, 0), poi = f.filter(function (r) { return r.manca; })[0];
    var tot = f.reduce(function (n, r) { return n + r.min; }, 0) || 1;
    el.rec.innerHTML = '<span class="r"><span>' + esc(t('oggi')) + '</span><b>' + esc(!f.length ? t(riposa(S.d.oggi) ? 'giorno_riposo' : 'oggi_niente') : manca ? t('resta_oggi', { h: hm(manca) }) : t('oggi_fatto')) + '</b>'
        + (poi ? '<em style="color:' + nomeCol(poi.colore) + '">' + esc(poi.nome) + ', ' + hm(poi.manca) + '</em><a class="cl-via" style="background:' + corpo(poi.colore) + '" href="' + avviaUrl(poi.id, poi.manca) + '" aria-label="' + esc(t('avvia', { n: poi.nome })) + '">' + VIA + '</a>' : '') + '</span>'
        + (f.length ? '<span class="s">' + f.slice().sort(function (x, y) { return y.fatti / y.min - x.fatti / x.min; }).map(function (r) { var c = r.colore || '#8E8E93', q = r.manca ? r.fatti / r.min * 100 : 100; return '<i style="flex:' + (r.min / tot).toFixed(3) + ';background:linear-gradient(90deg,' + mix(c, SCURO ? '#ffffff' : '#000000', 0.92) + ' ' + q.toFixed(0) + '%,' + spento(c, 0.36) + ' ' + q.toFixed(0) + '%)"></i>'; }).join('') + '</span>' : '');
}
function avviaUrl(id, min) { return 'pomodoro.php?project_id=' + id + (min ? '&min=' + Math.min(600, Math.max(1, min)) + '&auto=1' : ''); }
function info() {
    var lf = avanzo(), sel = S.sel && S.n[S.sel], h;
    /* le ore ci stanno, ma uno ha troppo pochi giorni: si dice chi */
    var corto_ = !sel && lf >= 0 && radici().filter(function (id) { return S.n[id].corto >= 30 && ramo(id).some(function (x) { return Array.from(dip(x)).some(function (d) { return d >= S.d.oggi && !riposa(d); }); }); }).sort(function (a, b) { return S.n[b].corto - S.n[a].corto; })[0];
    if (['gomma', 'data', 'riposo'].indexOf(S.arnese) >= 0) h = '<div class="t">' + (S.arnese === 'riposo' ? '<button type="button" class="cl-modo" data-a="riposa" aria-expanded="' + !!S.nuvola + '"><b>' + esc(t('penna_riposo')) + '</b> <i>' + esc(t(modoRiposo() === 'ogni' ? 'riposo_ogni' : 'riposo_tutto').toLowerCase()) + '</i>' + ic('giu', 14, 2.6) + '</button>' : '<b>' + esc(t(S.arnese)) + '</b>') + '<small>' + esc(aiuto()) + '</small></div>';
    // se tutto ci sta non c'e' niente da dire: si parla solo quando qualcosa non va
    else if (!sel) h = !S.d.nodi.length ? '<div class="t"><small>' + esc(t('vuoto')) + '</small></div>' : lf >= 0 && !corto_ ? '<div class="t"></div>'
        : '<div class="t"><b class="no">' + (corto_ ? esc(S.n[corto_].nome + ', ' + t('ore_corto', { h: ore(S.n[corto_].corto) })) : esc(t('non_ci_sta'))) + '</b><small>' + esc(t('da_fare_tempo', { a: ore(daFare()), b: ore(tempoTutto()) })) + '</small></div>';
    else {
        var m = resta(S.sel), gg = futuriDi(S.sel), futuri = gg.length, tot = gg.reduce(function (a, d) { return a + oreIl(S.sel, d); }, 0);
        var sotto = futuri ? (futuri === 1 ? t('un_g') : t('n_g', { n: futuri })) : sel.sett ? ogniQuanto(sel.sett) : t(m ? 'evidenzia' : 'dai_ore');
        var corto = m && futuri && sel.corto >= 30;   // se non ci sta tutto, e' la cosa da sapere
        h = '<div class="t"><b style="color:' + nomeCol(sel.colore) + '">' + esc(sel.nome) + '</b>' + (m ? ' <i>' + ore(m) + '</i>' : '') + '<small' + (corto ? ' class="no"' : '') + '>' + esc(corto ? t('ore_corto', { h: ore(sel.corto) }) : sotto)
            // le ore evidenziate sono un tasto: il mese le mostra al posto dei giorni
            + (futuri ? '<button type="button" class="cl-vo" data-a="vedi" aria-pressed="' + !!S.ore + '" aria-label="' + esc(t('vedi_ore', { h: ore(tot) })) + '" style="' + (S.ore ? 'background:' + nomeCol(sel.colore) + ';color:' + (SCURO ? '#111' : '#fff') : '--c:' + nomeCol(sel.colore)) + '">' + '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>' + ore(tot) + '</button>' : '') + '</small></div>';
    }
    el.info.innerHTML = h + '<button type="button" class="cl-tondo" data-a="disfa" aria-label="' + esc(t('disfa')) + '"' + (S.annulla.length ? '' : ' disabled') + '>' + ic('disfa', 19, 2) + '</button><button type="button" class="cl-tondo cl-tempo" data-a="tempo" aria-pressed="' + !!conTempo() + '" aria-label="' + esc(t('vedi_tempo')) + '"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></button><button type="button" class="cl-bocc" data-a="ink" aria-label="' + esc(t('tuo_ink')) + '">' + boccetta(Math.max(0, lf), Math.max(60, tempoTutto()) * 0.5, 26, 36, 0) + '<span><b class="' + (lf < 0 ? 'no' : '') + '">' + ore(Math.abs(lf)) + '</b><i>' + esc(t(lf < 0 ? 'troppo' : 'rimasto')) + '</i></span></button>';
}
/* cosa si fa con quello che si ha in mano: scritto nella riga sopra le penne solo per gli arnesi, per il resto lo sente chi non vede */
function aiuto() {
    var n = S.sel && S.n[S.sel] ? S.n[S.sel].nome : '';
    return S.vista === 12 ? t('m_anno') : S.arnese === 'penna' ? t('m_penna', { n: n }) : S.arnese === 'gomma' ? (n ? t('m_gomma', { n: n }) : t('m_gomma_tutti')) : S.arnese === 'data' ? t('m_data') : S.arnese === 'riposo' ? t(modoRiposo() === 'ogni' ? 'm_riposo_ogni' : 'm_riposo') : t('m_niente');
}

/* =====================================================================
   LE PENNE
   ===================================================================== */
function figura(tipo, c) {
    var b = tipo === 'data' ? '#3A3A42' : tipo === 'riposo' ? '#4A4B63' : tipo === 'ai' ? '#E9E9EE' : corpoPenna(c), cono = '<path d="M14 28h24l6 16H8z" fill="#33343B"/>', corpo_ = '<rect x="2" y="42" width="48" height="330" rx="8" fill="' + b + '"/>';
    if (tipo === 'gomma') return '<svg aria-hidden="true" width="52" height="372" viewBox="0 0 52 372"><rect x="3" y="17" width="46" height="50" rx="11" fill="#F2A7B5"/><rect x="3" y="46" width="46" height="330" rx="3" fill="#E9E9EE"/></svg>';
    var punta = tipo === 'penna' ? '<path d="M17.5 29V14.5L34.5 5v24z" fill="' + mix(c, '#ffffff', 0.82) + '"/>' : tipo === 'data' ? '<path d="M15 31V8c7-5 12 5 22 0v16c-10 5-15-5-22 0" fill="#FF453A"/>' : tipo === 'riposo' ? '<path d="' + LUNA + '" transform="translate(12 2) scale(1.15)" fill="' + (SCURO ? '#FFE9A8' : '#4A4B63') + '"/>' : '<path d="M26 2l4 10.5L40.5 16.5 30 20.5 26 31l-4-10.5L11.5 16.5 22 12.5z" fill="' + (SCURO ? '#fff' : '#33343B') + '"/>';
    return '<svg aria-hidden="true" width="52" height="372" viewBox="0 0 52 372">' + punta + cono + corpo_ + '<rect x="8" y="42" width="5" height="330" fill="#fff" opacity=".16"/></svg>';
}
/* una penna nasce la prima volta che serve: chiave = id del progetto, '*tutti', '*gomma', '*data', '*riposo', '*ai' */
function penna(k) {
    if (S.penne[k]) return S.penne[k];
    var b = document.createElement('button'), n = S.n[k], tipo = n || k === '*tutti' ? 'penna' : k.slice(1), col = n ? n.colore : '#8E8E93';
    b.type = 'button'; b.className = 'cl-penna via'; b.innerHTML = figura(tipo, col) + '<span class="ar">' + ic('sx', 24, 3, '#fff') + '</span><span class="l"><i style="color:' + (n ? inchiostroSu(col) : tipo === 'gomma' || tipo === 'ai' ? '#111' : '#fff') + '"></i></span>';
    b.addEventListener('click', function () { prendiPenna(k); });
    (k[0] === '*' && k !== '*tutti' ? el.vass : el.dentro).appendChild(b);
    S.penne[k] = b; b.offsetWidth;   // parte da nascosta, poi entra
    return b;
}
function posa(k, x, y, w, fs, dietro, nome) {
    var p = penna(k), s = w / 52, i = p.querySelector('.l i'), n = S.n[k];
    if (n && p.dataset.c !== n.colore) { p.dataset.c = n.colore; p.querySelector('svg').outerHTML = figura('penna', n.colore); i.style.color = inchiostroSu(n.colore); }
    y -= Math.round(y * S.giu / 96);   // schermo basso: le piccole escono un po' di piu', cosi' il nome si legge
    p.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + s.toFixed(4) + ')'; p.classList.remove('via'); p.classList.toggle('dietro', !!dietro);
    i.style.fontSize = (fs / s).toFixed(1) + 'px'; i.style.maxHeight = (((x < 66 && S.cala < 44 && k[0] !== '*' ? 152 : 238 - S.cala) - S.giu - y - 62 * s - (dietro ? 24 : 0)) / s).toFixed(0) + 'px'; i.textContent = nome;
    p.setAttribute('aria-label', dietro ? t('torna_a', { n: nome }) : nome); p.dataset.on = '1';
}
function vassoio() {
    var r0 = S.host.getBoundingClientRect(), W = Math.min(r0.width + (window.innerWidth < 700 ? 24 : 0), window.innerWidth), left = Math.max(0, r0.left + r0.width / 2 - W / 2);
    el.tav.style.left = left + 'px'; el.tav.style.width = W + 'px'; el.info.style.left = (r0.left - left) + 'px'; el.info.style.width = r0.width + 'px';
    var destra = W - 10 - 133, x = 10, x0 = 0, x1 = 0, k;
    for (k in S.penne) S.penne[k].dataset.on = '';
    var qui = inFila();
    if (!qui) radici().forEach(function (id) { posa(id, x, 34, 43, 12.5, 0, S.n[id].nome); x += 48; });
    else {
        if (qui !== S.radice || !S.radice) { var f = padre(qui); posa(f && qui !== S.radice ? f : '*tutti', x, 72, 26, 10, 1, f ? S.n[f].nome : t('tutti')); x += 30; }
        fratelli(qui).forEach(function (id) {
            if (id !== qui) { posa(id, x, 48, 33, 11.5, 0, S.n[id].nome); x += 36; return; }   // i fratelli restano al loro posto
            var su = id === S.sel; if (su && x > 45) x += 3; x0 = x; posa(id, x, !su ? 48 : S.arnese === 'penna' ? 0 : 30, su ? 50 : 33, su ? 14 : 11.5, 0, S.n[id].nome); x += su ? 54 : 36;   // posata, e' come i fratelli
            figli(id).forEach(function (c) { posa(c, x, 66, 27, 10, 0, S.n[c].nome); x += 30; }); if (figli(id).length) x += 5; x1 = x;
        });
    }
    var largo = destra - 8; el.scorre.style.width = largo + 'px'; el.dentro.style.width = Math.max(largo, x + 4) + 'px'; el.sep.style.left = (destra - 5) + 'px';
    el.scorre.classList.toggle('lungo', x + 4 > largo);
    if (qui !== S.ultimaSel) { var c = el.scorre, s = c.scrollLeft; if (qui) { if (x1 > s + largo) s = x1 - largo + 6; if (x0 - 34 < s) s = Math.max(0, x0 - 34); } else s = 0; c.scrollTo({ left: s, behavior: S.ultimaSel === -1 ? 'auto' : 'smooth' }); S.ultimaSel = qui; }
    [['*gomma', 'gomma'], ['*data', 'data'], ['*riposo', 'riposo'], ['*ai', 'ai']].forEach(function (a, i) { posa(a[0], destra + i * 34, S.arnese === a[1] ? 14 : 44, 31, 11, 0, t({ ai: 'per_me', riposo: 'penna_riposo' }[a[1]] || a[1])); });
    for (k in S.penne) {
        var p = S.penne[k];
        if (!p.dataset.on) { p.classList.add('via'); p.style.transform = 'translate(' + ((p.style.transform.match(/translate\(([\d.]+)/) || [])[1] || 60) + 'px,215px) scale(.6)'; }
        p.setAttribute('aria-pressed', String((k === String(S.sel) && S.arnese === 'penna') || (k[0] === '*' && S.arnese === k.slice(1))));
        p.tabIndex = p.dataset.on ? 0 : -1;
    }
}
/* da cosa si riposa: 'tutto', o 'ogni' = solo quello che si ripete. Si ricorda l'ultimo */
function modoRiposo() { return leggi('riposo') === 'ogni' ? 'ogni' : 'tutto'; }
/* la nuvoletta sopra l'evidenziatore Riposo: si apre quando lo si prende, si chiude scegliendo o cominciando a segnare */
function nuvola() {
    var si = S.arnese === 'riposo' && S.nuvola && S.vista !== 12; el.nuv.hidden = !si; if (!si) return;
    el.nuv.innerHTML = [['tutto', 'riposo_tutto'], ['ogni', 'riposo_ogni']].map(function (x) { return '<button type="button" role="radio" aria-checked="' + (modoRiposo() === x[0]) + '" data-r="' + x[0] + '"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"><path d="' + LUNA + '" ' + (x[0] === 'ogni' ? 'fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round"' : 'fill="currentColor"') + '/></svg><span>' + esc(t(x[1])) + '</span></button>'; }).join('');
}
/* quello che si ha in mano torna al suo posto: niente resta scelto, il mese riprende i suoi colori (in un progetto, quello del progetto).
   Le penne pero' restano quelle che si vedevano: all'inizio si torna con la penna in dietro. Solo una penna del primo livello senza parti
   torna subito fra le altre: li' ci sono gia' tutte. */
function posaTutto() { var id = inFila(); S.nuvola = false; S.arnese = null; S.sel = S.radice || 0; S.ore = false; S.fila = id && id !== S.sel && (padre(id) || figli(id).length) ? id : 0; }
/* il progetto attorno a cui stanno le penne: quello scelto, o l'ultimo posato (shelf nell'app) */
function inFila() { return S.fila && S.n[S.fila] ? S.fila : S.sel; }
function prendiPenna(k) {
    buzz();
    if (k === '*tutti' || k[0] !== '*') S.fila = 0;
    if (k === '*tutti') { S.ore = false; S.sel = 0; S.arnese = null; }
    else if (k === '*gomma' || k === '*data' || k === '*riposo') { var a = k.slice(1); if (S.arnese === a) posaTutto(); else { S.arnese = a; S.nuvola = a === 'riposo'; } }
    else if (k === '*ai') { S.arnese = null; disegna(); foglioPerMe(); return; }
    else if (+k === S.sel && S.arnese === 'penna') posaTutto();
    else if (+k === S.sel) S.arnese = 'penna';
    else { S.sel = +k; S.arnese = 'penna'; }
    disegna(); if (S.arnese) inVista();
}
/* con uno strumento in mano il mese deve vedersi tutto: se le penne ne coprono un pezzo (schermi bassi), la pagina sale */
function inVista() {
    if (!S.rot || S.vista === 12) return;
    var q = S.rot.quad.filter(function (x) { return x.m >= S.mese && x.m < S.mese + S.vista; }).pop(); if (!q) return;
    var g = el.gr.getBoundingClientRect().top, su = Math.min(g + finisce(q) - fondo(), el.su.getBoundingClientRect().top - (parseFloat(getComputedStyle(el.su).top) || 0));
    if (su > 4) window.scrollBy({ top: su, behavior: 'smooth' });
}

/* ---------------- evidenziare, cancellare, toccare un giorno ---------------- */
function giornoSotto(e) {
    if (e.clientY > fondo() || e.clientY < el.su.getBoundingClientRect().bottom) return null;   // li' i mesi passano sotto
    var b = el.gr.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    for (var i = 0; i < S.quad.length; i++) { var q = S.quad[i], c = Math.floor((x - q.x) / q.w), r = rigaDi(q, y), p = primo(q.m), d = r * 7 + c - dow(p); if (c >= 0 && c < 7 && r >= 0 && r < q.r && d >= 0 && d < lungo(q.m)) return p + d; }
    return null;
}
/* chi cambia con un giorno: evidenziare un figlio evidenzia i suoi padri; cancellare un padre cancella i suoi figli */
function segna(giorno, piu, cambi) {
    var ids = [], a;
    if (piu) for (a = S.sel; a; a = padre(a)) ids.push(a); else ids = S.sel ? ramo(S.sel) : S.d.nodi.map(function (n) { return n.id; });
    ids.forEach(function (id) {
        var s = dip(id); if (piu === s.has(giorno)) return;
        if (piu) s.add(giorno); else s.delete(giorno);
        var c = cambi[id] = cambi[id] || { piu: new Set(), meno: new Set() }, qui = piu ? c.piu : c.meno, la = piu ? c.meno : c.piu;
        if (la.has(giorno)) la.delete(giorno); else qui.add(giorno);
    });
}
function impacchetta(cambi, alContrario) {
    return Object.keys(cambi).map(function (id) { var c = cambi[id], p = Array.from(c.piu, I), m = Array.from(c.meno, I); return { id: +id, piu: alContrario ? m : p, meno: alContrario ? p : m }; }).filter(function (c) { return c.piu.length || c.meno.length; });
}
function applica(lista) { lista.forEach(function (c) { var s = dip(c.id); c.piu.forEach(function (d) { s.add(G(d)); }); c.meno.forEach(function (d) { s.delete(G(d)); }); }); }
function salvaSegni(cambi) {
    var avanti = impacchetta(cambi), dietro = impacchetta(cambi, true); if (!avanti.length) return;
    ricorda(function () { applica(dietro); return manda('segna', { cambi: dietro }); });
    manda('segna', { cambi: avanti });
}
function ricorda(f) { S.annulla.push(f); if (S.annulla.length > 40) S.annulla.shift(); }
/* annulla dentro una finestra: solo quello che si e' appena cambiato li', non quello che da li' non si vede */
function annullaQui(tipo, sospeso) { var u = S.annulla[S.annulla.length - 1]; return '<button type="button" class="cl-ann" data-f="disfa" aria-label="' + esc(t('disfa')) + '"' + (sospeso || u && u.tipo === tipo ? '' : ' disabled') + '>' + ic('disfa', 18, 2) + '</button>'; }
function disfa() { var f = S.annulla.pop(); if (!f) return; buzz(); f(); disegna(); }

/* il riposo: prima[giorno] = i minuti che aveva (null = come gli altri), dopo[giorno] = quelli che ha */
function mettiRiposo(giorno, si, r) {
    var g = S.d.tempo.giorni; if (si === riposa(giorno) || giorno < S.d.oggi) return;
    if (!(giorno in r.prima)) r.prima[giorno] = g[giorno] === undefined ? null : g[giorno];
    r.dopo[giorno] = si ? 0 : r.prima[giorno] || null; if (r.dopo[giorno] === null) delete g[giorno]; else g[giorno] = r.dopo[giorno];
}
function salvaRiposo(r, tipo) {
    var k = Object.keys(r.dopo).filter(function (g) { return r.dopo[g] !== r.prima[g]; }), l = Object.keys(r.oraL).filter(function (g) { return r.oraL[g] !== r.eraL[g]; }); if (!k.length && !l.length) return;
    if (l.length && !S.d.tempo.sql) { rifaiLeggeri(r.eraL); toast(t('sql')); return; }
    var corpo_ = function (da, daL) { var c = {}; if (k.length) { c.giorni = {}; k.forEach(function (g) { c.giorni[I(+g)] = da[g]; }); } if (l.length) { c.leggeri = {}; l.forEach(function (g) { c.leggeri[I(+g)] = daL[g] ? 1 : 0; }); } return c; };
    var torna = function () { k.forEach(function (g) { if (r.prima[g] === null) delete S.d.tempo.giorni[g]; else S.d.tempo.giorni[g] = r.prima[g]; }); rifaiLeggeri(r.eraL); return manda('tempo', corpo_(r.prima, r.eraL)); }; torna.tipo = tipo; ricorda(torna);
    manda('tempo', corpo_(r.dopo, r.oraL));
}
/* l'altro modo: prima e dopo = se il giorno era, ed e', leggero. Un giorno sta in un modo solo */
function mettiLeggero(giorno, si, r) {
    var g = S.d.tempo.r; if (si === g.has(giorno) || giorno < S.d.oggi) return;
    if (!(giorno in r.eraL)) r.eraL[giorno] = g.has(giorno); r.oraL[giorno] = si; if (si) g.add(giorno); else g.delete(giorno);
}
function rifaiLeggeri(come) { Object.keys(come).forEach(function (g) { if (come[g]) S.d.tempo.r.add(+g); else S.d.tempo.r.delete(+g); }); }
function nuovoRiposo() { return { prima: {}, dopo: {}, eraL: {}, oraL: {} }; }
/* un giorno sotto il tratto. La gomma su un riposo toglie il riposo e basta: cosi' torna quello che c'era sotto. Una penna i
   riposi li salta. */
function passa(q, d) {
    if (q.riposo === 'ogni') { mettiLeggero(d, q.si, q.r); if (q.si) mettiRiposo(d, false, q.r); }
    else if (q.riposo) { mettiRiposo(d, q.si, q.r); if (q.si) mettiLeggero(d, false, q.r); }
    else if (riposa(d)) { if (!q.piu) mettiRiposo(d, false, q.r); }
    else { segna(d, q.piu, q.c); if (!q.piu && !S.sel) mettiLeggero(d, false, q.r); }
}
var tratto = null, dita = {}, due = null;
/* un secondo dito: non si evidenzia piu', si scorre. Quello che il primo aveva segnato torna com'era */
function lascia() {
    var q = tratto; tratto = null; if (!q || q.tocco) return;
    applica(impacchetta(q.c, true)); Object.keys(q.r.prima).forEach(function (d) { if (q.r.prima[d] === null) delete S.d.tempo.giorni[d]; else S.d.tempo.giorni[d] = q.r.prima[d]; }); rifaiLeggeri(q.r.eraL); disegna();
}
function mezzo() { var k = Object.keys(dita); return k.reduce(function (n, i) { return n + dita[i]; }, 0) / k.length; }
/* alzate le dita la pagina continua un po' da sola, sempre piu' piano */
function scivola(v) { if (Math.abs(v) < 0.02 || due || tratto) return; var t0 = performance.now(); requestAnimationFrame(function (t1) { var dt = Math.min(40, Math.max(1, t1 - t0)); window.scrollBy({ top: v * dt, behavior: 'instant' }); scivola(v * Math.pow(0.996, dt)); }); }
/* il dito tenuto vicino al bordo: la pagina va avanti da sola e i giorni che gli passano sotto si segnano */
function bordo(ora) {
    var q = tratto; if (!q || q.tocco) return; var dt = Math.max(1, Math.min(40, ora - (q.prima || ora - 16))); q.prima = ora;
    var giu_ = fondo() - 42, su_ = el.su.getBoundingClientRect().bottom + 30, y = q.ora.clientY, v = y > giu_ && y > q.y0 + 14 ? Math.min(1, (y - giu_) / 60) : y < su_ && y < q.y0 - 14 ? -Math.min(1, (su_ - y) / 60) : 0;
    if (v) { window.scrollBy({ top: v * 0.42 * dt, behavior: 'instant' }); scorso(); sfiora(q.ora); }
    requestAnimationFrame(bordo);
}
function sfiora(e) { var d = giornoSotto({ clientX: e.clientX, clientY: Math.max(el.su.getBoundingClientRect().bottom + 1, Math.min(fondo() - 1, e.clientY)) }); if (d === null || tratto.visti.has(d)) return; tratto.visti.add(d); passa(tratto, d); buzz(4); disegna(); }
function griglia_(g) {
    g.addEventListener('pointerdown', function (e) {
        S.meta = null; if (e.button) return;
        if (e.pointerType === 'touch' && scrive()) { dita[e.pointerId] = e.clientY; if (Object.keys(dita).length > 1) { lascia(); due = { y: mezzo(), v: 0, t: e.timeStamp }; return; } }
        if (S.vista === 12 || !S.arnese) { tratto = { tocco: true, x: e.clientX, y: e.clientY }; return; }
        var d = giornoSotto(e); if (d === null) return;
        if (!scrive()) { tratto = { tocco: true, x: e.clientX, y: e.clientY }; return; }
        e.preventDefault(); try { g.setPointerCapture(e.pointerId); } catch (x) {}
        /* Riposo: se si parte da un giorno che lo e' gia' lo si toglie, se no lo si mette */
        tratto = { piu: S.arnese === 'penna', riposo: S.arnese === 'riposo' && modoRiposo(), si: modoRiposo() === 'ogni' ? !leggero(d) || riposa(d) : !riposa(d), r: nuovoRiposo(), c: {}, visti: new Set([d]), era: S.arnese === 'penna' && dip(S.sel).has(d), d: d, y0: e.clientY, ora: { clientX: e.clientX, clientY: e.clientY } };
        S.nuvola = false; passa(tratto, d); buzz(4); disegna(); requestAnimationFrame(bordo);
    });
    g.addEventListener('pointermove', function (e) {
        if (due && e.pointerId in dita) {
            dita[e.pointerId] = e.clientY; var m = mezzo(), dt = Math.max(1, e.timeStamp - due.t); window.scrollBy({ top: due.y - m, behavior: 'instant' });
            due.v = 0.7 * due.v + 0.3 * (due.y - m) / dt; due.y = m; due.t = e.timeStamp; return;
        }
        if (!tratto) return;
        if (tratto.tocco) { if (Math.abs(e.clientX - tratto.x) + Math.abs(e.clientY - tratto.y) > 12) tratto = null; return; }
        tratto.ora = { clientX: e.clientX, clientY: e.clientY }; sfiora(e);
    });
    /* si alza un dito dei due: da li' in poi l'altro non evidenzia, finche' non si alzano tutti */
    var via_ = function (e) { if (!(e.pointerId in dita)) return false; delete dita[e.pointerId]; if (!due) return false; if (Object.keys(dita).length) due.y = mezzo(); else { var v = due.v; if (e.timeStamp - due.t > 60) v = 0; due = null; scivola(v); } return true; };
    g.addEventListener('pointerup', function (e) {
        if (via_(e)) return;
        var q = tratto; tratto = null; if (!q) return;
        if (q.tocco) { toccaGiorno(giornoSotto(e), e); return; }
        if (q.riposo) { salvaRiposo(q.r); disegna(); return; }
        if (q.piu && q.visti.size === 1 && riposa(q.d)) toast(t('e_riposo'));
        else if (q.piu && q.era && q.visti.size === 1) { segna(q.d, false, q.c); }   // un tocco su un giorno gia' evidenziato lo toglie
        if (!q.piu) { var rip = S.d.nodi.filter(function (n) { return n.sett && (!S.sel || ramo(S.sel).indexOf(n.id) >= 0); }).filter(function (n) { var s = new Set(); q.visti.forEach(function (d) { ripete(n.id, d, d, s); }); return s.size; })[0]; if (rip && !impacchetta(q.c).length) toast(t('si_ripete', { n: rip.nome })); }
        salvaRiposo(q.r); salvaSegni(q.c); disegna();
    });
    g.addEventListener('pointercancel', function (e) { if (via_(e)) return; var q = tratto; tratto = null; if (q && !q.tocco) { salvaRiposo(q.r); salvaSegni(q.c); disegna(); } });
    /* con la tastiera: frecce per muoversi, Invio per toccare o evidenziare */
    g.addEventListener('keydown', function (e) {
        var m = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
        if (m) {
            e.preventDefault(); S.cursore = S.cursore === undefined ? Math.max(primo(S.mese), Math.min(S.d.oggi, primo(S.mese + S.vista) - 1)) : S.cursore + m;
            var mm = meseDi(S.cursore); if (mm < S.primo || mm >= S.primo + ROTOLO) porta(mm); else disegna();
            var q0 = S.rot.quad.filter(function (x) { return x.m === mm; })[0], y0 = el.gr.getBoundingClientRect().top + riga(q0, Math.floor((S.cursore - primo(mm) + dow(primo(mm))) / 7)), sotto = y0 + q0.h - fondo(), sopra = y0 - fermo() - 4;
            if (sotto > 0) window.scrollBy({ top: sotto, behavior: 'instant' }); else if (sopra < 0) window.scrollBy({ top: sopra, behavior: 'instant' });
            return;
        }
        if ((e.key === 'Enter' || e.key === ' ') && S.cursore !== undefined) {
            e.preventDefault();
            if ((S.arnese === 'penna' && S.sel) || S.arnese === 'gomma' || S.arnese === 'riposo') { var q = { riposo: S.arnese === 'riposo' && modoRiposo(), si: modoRiposo() === 'ogni' ? !leggero(S.cursore) || riposa(S.cursore) : !riposa(S.cursore), piu: S.arnese === 'penna' && !dip(S.sel).has(S.cursore), c: {}, r: nuovoRiposo() }; passa(q, S.cursore); salvaRiposo(q.r); salvaSegni(q.c); disegna(); } else toccaGiorno(S.cursore);
        }
    });
    g.addEventListener('blur', function () { if (S.cursore !== undefined) { S.cursore = undefined; disegna(); } });
}
function toccaGiorno(d, e) {
    if (S.vista === 12) {
        var m = d !== null ? meseDi(d) : null;
        if (m === null && e) { var b = el.gr.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; S.quad.forEach(function (q) { if (x >= q.x && x < q.x + 7 * q.w && y >= q.y - 18 && y < q.y + 6 * q.h) m = q.m; }); }
        if (m !== null) cambiaVista(1, m); return;
    }
    if (d === null) return;
    if (S.arnese === 'data') foglioData({ giorno: d, p: S.sel }); else foglioGiorno(d);
}

/* =====================================================================
   L'INCHIOSTRO DISEGNATO
   ===================================================================== */
var uno = 0;
function ritardo() { return 'animation-delay:-' + ((performance.now() % 3200) / 1000).toFixed(2) + 's'; }
function onda(w, y, h, c, a) { var d = 'M' + -w + ' ' + y; for (var i = 0; i < 12; i++) d += ' q' + w / 8 + ' ' + (i % 2 ? a : -a) + ' ' + w / 4 + ' 0'; return '<path class="cl-onda" style="--w:' + w / 2 + 'px;' + ritardo() + '" d="' + d + 'V' + (h + 20) + 'H' + -w + 'Z" fill="' + c + '"/>'; }
function boccetta(v, cap, w, h, fs) {
    var b = h * 0.24, ih = h - b - 3, y = b + ih * (1 - Math.min(1, v / cap)), id = 'clb' + (++uno), r = w * 0.18, dentro = v && y + fs * 1.5 < h - 4, ink = SCURO ? '#E9E9EE' : '#3A3A42', vetro = SCURO ? '#26262B' : '#ECECF0';
    return '<span class="cl-v" style="width:' + w + 'px;height:' + h + 'px"><svg aria-hidden="true" width="' + w + '" height="' + h + '"><defs><clipPath id="' + id + '"><rect x="3" y="' + b + '" width="' + (w - 6) + '" height="' + ih + '" rx="' + r + '"/></clipPath></defs><rect x="' + w * 0.3 + '" y="2" width="' + w * 0.4 + '" height="' + h * 0.13 + '" rx="' + w * 0.05 + '" fill="#4A4B55"/><rect x="' + w * 0.35 + '" y="' + h * 0.13 + '" width="' + w * 0.3 + '" height="' + h * 0.13 + '" fill="#33343B"/><g clip-path="url(#' + id + ')"><rect width="' + w + '" height="' + h + '" fill="' + vetro + '"/>' + (v > 0 ? onda(w, y + 3, h, ink, Math.max(1.5, w / 18)) : '') + '</g><rect x="3" y="' + b + '" width="' + (w - 6) + '" height="' + ih + '" rx="' + r + '" fill="none" stroke="' + (SCURO ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.3)') + '" stroke-width="1.5"/></svg>'
        + (fs ? '<b style="font-size:' + fs + 'px;color:' + (dentro ? (SCURO ? '#111' : '#fff') : 'var(--text)') + ';top:' + (dentro ? y + fs * 0.35 : v ? y - fs * 1.35 : h * 0.5) + 'px">' + ore(v) + '</b>' : '') + '</span>';
}
/* le righe in diagonale: l'inchiostro di quello che si ripete, uguali nelle penne e nella barra */
function rigato(id, c, chiara) { return '<pattern id="' + id + '" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="9" height="9" fill="' + c + '"/><rect width="9" height="3.6" fill="' + chiara + '" opacity=".55"/></pattern>'; }
/* rip = quanto, di quello che c'e' dentro, si ripete: sta in fondo, a righe */
function pennaPiena(c, v, cap, w, h, fs, manico, viva, rip) {
    var k = w / 52, top = 44 * k, ih = h - top, y = top + ih * (1 - Math.min(1, v / Math.max(1, cap))), id = 'clp' + (++uno), q = corpoPenna(c), chiaro = lum(q) > 0.62, basso = v && y + fs * 2 < h, tutto = rip >= v, yr = tutto ? y + 3 + w / 9 : top + ih * (1 - Math.min(1, (rip || 0) / Math.max(1, cap)));   // l'onda resta liscia: le righe stanno ferme sotto
    return '<span class="cl-v" style="width:' + w + 'px;height:' + h + 'px"><svg aria-hidden="true" width="' + w + '" height="' + h + '"><defs><clipPath id="' + id + '"><rect x="3" y="' + top + '" width="' + (w - 6) + '" height="' + (ih + 30) + '" rx="' + 11 * k + '"/></clipPath>' + (rip && v ? rigato(id + 'r', q, mix(c, '#ffffff', 0.82)) : '') + '</defs><path d="M' + 17.5 * k + ' ' + 29 * k + 'V' + 14.5 * k + 'L' + 34.5 * k + ' ' + 5 * k + 'v' + 24 * k + 'z" fill="' + mix(c, '#ffffff', 0.82) + '"/><path d="M' + 14 * k + ' ' + 28 * k + 'h' + 24 * k + 'l' + 6 * k + ' ' + 16 * k + 'H' + 8 * k + 'z" fill="#3A3B43"/><g clip-path="url(#' + id + ')"><rect y="' + top + '" width="' + w + '" height="' + (ih + 30) + '" fill="' + (SCURO ? '#26262B' : '#ECECF0') + '"/>' + (v ? onda(w, y + 3, h, q, w / 12) + (rip ? '<rect y="' + yr.toFixed(1) + '" width="' + w + '" height="' + (h - yr + 30).toFixed(1) + '" fill="url(#' + id + 'r)"/>' + (tutto ? '' : '<rect y="' + (yr - 0.8).toFixed(1) + '" width="' + w + '" height="1.6" fill="' + (SCURO ? '#26262B' : '#ECECF0') + '"/>') : '') : '') + '<rect x="' + 8 * k + '" y="' + top + '" width="' + 5 * k + '" height="' + (ih + 30) + '" fill="#fff" opacity=".12"/></g><rect x="3" y="' + top + '" width="' + (w - 6) + '" height="' + (ih + 30) + '" rx="' + 11 * k + '" fill="none" stroke="' + (viva ? 'var(--text)' : SCURO ? 'rgba(255,255,255,.2)' : 'rgba(0,0,0,.18)') + '" stroke-width="' + (viva ? 2.2 : 1.5) + '"/></svg>'
        + '<b style="font-size:' + fs + 'px;color:' + (basso ? (chiaro ? '#1C1908' : '#fff') : 'var(--text)') + (basso && rip ? ';text-shadow:0 0 3px ' + q + ',0 0 3px ' + q + ',0 0 5px ' + q : '') + ';top:' + (basso ? y + 11 : Math.min(y, h) - fs * 1.75) + 'px">' + ore(v) + '</b>' + (manico ? '<u style="top:' + (Math.min(y, h - 4) - 5) + 'px"></u>' : '') + '</span>';
}

/* =====================================================================
   I FOGLI
   ===================================================================== */
var foglioAperto = null;
/* html() rifa' il contenuto; dopo(box) attacca i gesti. az = { nome: funzione(valore, elemento) } per i [data-f] */
function foglio(html, az, dopo, altro) {
    altro = altro || {};
    var nuovo_ = !foglioAperto, f = foglioAperto;
    if (nuovo_) {
        var ov = document.createElement('div'); ov.className = 'cl-ov'; ov.setAttribute('data-sb-popup', ''); ov.innerHTML = '<div class="cl-foglio" role="dialog" aria-modal="true"><span class="cl-presa" aria-hidden="true"></span><div class="cl-c"></div></div>';
        document.body.appendChild(ov); f = foglioAperto = { ov: ov, box: ov.querySelector('.cl-c'), prima: document.activeElement }; var nato = performance.now();
        /* col dito il foglio nasce mentre ci si alza dal giorno, e il click di quel tocco arriva a lui: non conta */
        ov.addEventListener('click', function (e) { if (performance.now() - nato < 350) return; if (e.target === ov) chiudi(); var b = e.target.closest('[data-f]'); if (b && foglioAperto && foglioAperto.az[b.getAttribute('data-f')]) foglioAperto.az[b.getAttribute('data-f')](b.getAttribute('data-v'), b); });
        document.addEventListener('keydown', esci);
        requestAnimationFrame(function () { ov.classList.add('su'); });
    }
    if (f.chiudendo && !altro.tieni) { var c = f.chiudendo; f.chiudendo = null; c(); }
    f.az = az; f.chiudendo = altro.chiudendo || null;
    f.fermo = !!altro.fermo;   // un foglio dove si scrive non si rifa' da solo quando risponde il server
    f.rifai = function () { var s = f.box.scrollTop; f.box.innerHTML = html(); f.box.scrollTop = s; if (dopo) dopo(f.box); };
    f.box.innerHTML = html(); f.box.scrollTop = 0; f.box.classList.toggle('alto', !!altro.alto); if (dopo) dopo(f.box);
}
function esci(e) { if (e.key === 'Escape') chiudi(); }
function chiudi() {
    var f = foglioAperto; if (!f) return; foglioAperto = null; if (f.chiudendo) f.chiudendo();
    document.removeEventListener('keydown', esci); f.ov.classList.remove('su'); setTimeout(function () { f.ov.remove(); }, 320);
    if (f.prima && f.prima.focus) try { f.prima.focus({ preventScroll: true }); } catch (e) {}
    disegna();
}
function capo(titolo, sotto, tasto, f, stile) { return '<div class="cl-h"><div><h3' + (stile ? ' style="' + stile + '"' : '') + '>' + esc(titolo) + '</h3>' + (sotto ? '<p>' + sotto + '</p>' : '') + '</div>' + (tasto ? '<button type="button" class="cl-lk" data-f="' + f + '">' + esc(tasto) + '</button>' : '') + '</div>'; }
function dove(id) { var l = []; for (var a = padre(id), g = 0; a && g++ < 30; a = padre(a)) l.unshift(S.n[a].nome); return l.join(', '); }
function tasto(f, v, testo, cls) { return '<button type="button" class="' + (cls === undefined ? 'cl-pieno' : cls) + '" data-f="' + f + '"' + (v !== undefined && v !== null ? ' data-v="' + v + '"' : '') + (cls === 'cl-pm' ? ' aria-label="' + esc(t(f === 'm' || f === 'lm' ? 'meno' : 'piu')) + '"' : '') + '>' + testo + '</button>'; }
function scelta(f, icona, nome, sotto) { return '<button type="button" class="cl-voce" data-f="' + f + '"><span class="i">' + ic(icona, 20, 2.2) + '</span><span class="c"><b>' + esc(nome) + '</b><small>' + esc(sotto) + '</small></span>' + ic('dx', 16) + '</button>'; }
function toast(msg) { var e = document.getElementById('clToast'); if (!e) { e = document.createElement('div'); e.id = 'clToast'; e.setAttribute('role', 'status'); document.body.appendChild(e); } e.textContent = msg; e.classList.add('su'); clearTimeout(e._t); e._t = setTimeout(function () { e.classList.remove('su'); }, 2600); }

/* ---------------- oggi ---------------- */
function foglioOggi() {
    foglio(function () {
        var f = S.d.fare, tot = 0, fa = 0, manca = 0; f.forEach(function (r) { tot += r.min; fa += r.fatti; manca += r.manca; });
        return capo(!f.length ? t('oggi_niente') : manca ? t('resta_oggi', { h: hm(manca) }) : t('oggi_fatto'), f.length ? esc(t('oggi_x_di_y', { a: hm(fa), b: hm(tot) })) : '', t('fatto'), 'x')
            + '<div class="cl-righe">' + f.map(function (r) {
                var c = r.colore || '#8E8E93', d = dove(r.id);
                return '<div class="cl-riga' + (r.manca ? '' : ' fatta') + '"><button type="button" class="c" data-f="ap" data-v="' + r.id + '"><b style="color:' + nomeCol(c) + '">' + esc(r.nome) + '</b><small>' + esc(d) + '</small></button><em>' + hm(r.manca || r.min) + '</em>' + (r.manca ? '<a class="cl-via" style="background:' + corpo(c) + '" href="' + avviaUrl(r.id, r.manca) + '" aria-label="' + esc(t('avvia', { n: r.nome })) + '">' + VIA + '</a>' : '<span class="cl-via" style="background:' + spento(c, 0.55) + '">' + ic('ok', 18, 3, '#fff') + '</span>') + '</div>';
            }).join('') + '</div>'
            + S.d.saltati.map(function (s) {
                var n = S.n[s.p]; if (!n) return ''; var a = s.a ? G(s.a) : null, g = a === null ? '' : a === S.d.oggi ? t('oggi_stesso') : scritta(a, { weekday: 'long' });
                return '<div class="cl-salto"><p>' + esc(t('saltato', { h: hm(s.manca) })) + ' <b>' + esc(n.nome) + '</b>. ' + (a === null ? '' : esc(t('c_posto', { d: g }))) + '</p>' + (a === null ? '' : tasto('sp', s.p + '|' + s.a, esc(t('sposta_a', { d: g })), 'cl-pil blu')) + tasto('la', s.p, esc(t('lascia')), 'cl-pil') + '</div>';
            }).join('');
    }, {
        x: chiudi, ap: function (v) { S.sel = +v; S.fila = 0; S.arnese = null; chiudi(); porta(meseDi(S.d.oggi)); },
        sp: function (v) { v = v.split('|'); salta(+v[0], 'move', v[1]); }, la: function (v) { salta(+v, 'leave'); }
    });
}
function salta(id, come, a) { chiama(API + '?ajax=skip_fix', { project: id, mode: come, to: a }).then(function () { return manda('cal'); }).catch(guasto); }

/* ---------------- un giorno ---------------- */
var SCALA = (function () { var l = [], m; for (m = 0; m <= 60; m += 5) l.push(m); for (m = 75; m <= 240; m += 15) l.push(m); for (m = 270; m <= 960; m += 30) l.push(m); return l; })();
function passo(m, v) { if (v > 0) { for (var i = 0; i < SCALA.length; i++) if (SCALA[i] > m) return SCALA[i]; return m; } for (i = SCALA.length - 1; i >= 0; i--) if (SCALA[i] < m) return SCALA[i]; return 0; }
function pianoIl(d) { return S.d.piano[d] || (S.d.piano[d] = {}); }
/* le righe di un giorno passato, o di oggi: i progetti del piano con tutto quello che ci si e' fatto, poi quello che non era previsto.
   agenda = di oggi il piano e' quello del foglio, che si puo' ancora cambiare. (dayRows nell'app) */
function righeFatte(d, agenda) {
    var o = fattoDi(d), fatto = {}; o.chiesti.forEach(function (p) { fatto[p[0]] = Math.round(p[2] + p[3]); });
    var l = (d === S.d.oggi ? agenda : o.chiesti.map(function (p) { return { id: p[0], m: p[1] }; })).map(function (x) { return { id: x.id, piano: Math.round(x.m), fatto: fatto[x.id] || 0 }; });
    if (d < S.d.oggi) l.sort(function (a, b) { return Math.max(b.piano, b.fatto) - Math.max(a.piano, a.fatto); });
    return l.concat(o.altri.filter(function (p) { return Math.round(p[1]) >= 1 && !l.some(function (x) { return x.id === p[0]; }); }).map(function (p) { return { id: p[0], piano: 0, fatto: Math.round(p[1]) }; }).sort(function (a, b) { return b.fatto - a.fatto; }));
}
/* il piano e' un contorno vuoto che si riempie di quello che si e' fatto, con la spunta quando e' pieno; oltre, la barra continua e brilla.
   Quello che non era previsto e' a righe, senza contorno */
function barraGiorno(x, colore, scala) {
    var base = Math.max(0.08, (x.piano || x.fatto) / scala), piu = x.piano && x.fatto > x.piano ? Math.max(0.05, (x.fatto - x.piano) / scala) : 0, tot = Math.max(1, base + piu), pieno = x.piano && x.fatto >= x.piano, pc = function (v) { return (100 * v).toFixed(1) + '%'; };
    return '<div class="cl-bar" aria-hidden="true" style="--c:' + colore + ';--h:' + mix(colore, '#ffffff', SCURO ? 0.45 : 0.6) + '"><span class="p' + (x.piano ? pieno ? ' pieno' : '' : ' no') + (piu ? ' poi' : '') + '" style="width:' + pc(base / tot) + '">'
        + (x.piano ? '<i style="width:' + pc(Math.min(1, x.fatto / x.piano)) + '"></i>' : '') + (pieno ? '<b style="color:' + (lum(colore) > 0.6 ? '#000' : '#fff') + '">✓</b>' : '') + '</span>'
        + (piu ? '<span class="o" style="width:' + pc(piu / tot) + '"><i></i><em>✦</em></span>' : '') + '</div>';
}
function segnoGiorno(x, colore) {
    if (x.piano && x.fatto <= x.piano) return '';
    return x.piano ? '<span class="cl-segno" style="background:' + mix(colore, '#ffffff', SCURO ? 0.45 : 0.6) + '">✦ ' + esc(t('di_piu', { h: hm(x.fatto - x.piano) })) + '</span>' : '<span class="cl-segno no">' + esc(t('non_previsto')) + '</span>';
}
function foglioGiorno(d) {
    var passato = d < S.d.oggi, attesa = {};
    var righe = function () {
        var f = S.d.fatti[d] || {}, l = passato ? Object.keys(f).filter(function (id) { return S.n[id]; }).map(function (id) { return [+id, f[id]]; }) : partiDelGiorno(d);
        return l.map(function (x) { return { id: x[0], m: !passato && divide(x[0], d) ? Math.round(x[1] / 5) * 5 : Math.round(x[1]) }; }).sort(function (a, b) { return b.m - a.m; });
    };
    var minuti_ = function (id) { var x = righe().filter(function (r) { return r.id === id; })[0]; return x ? x.m : 0; };
    /* chi divide il giorno cambia la sua parte; gli altri hanno minuti loro */
    var metti_ = function (id, m) {
        if (!divide(id, d)) { pianoIl(d)[id] = [m, 1]; foglioAperto.rifai(); manda_(id); return; }
        var q = quotePer(id, d, m); if (!q) { toast(t('giorno_pieno')); return; }
        if (salvaTempo(function (x) { x.s = q; }, 500)) { leggiQuote(q); foglioAperto.rifai(); }
    };
    var manda_ = function (id) { S.giro++; clearTimeout(attesa[id]); attesa[id] = setTimeout(function () { delete attesa[id]; manda('giorno', { id: id, giorno: I(d), minuti: pianoIl(d)[id][0] }); }, 500); };
    foglio(function () {
        var r = righe(), usati = r.reduce(function (n, x) { return n + x.m; }, 0), lib = minDi(d), occ = S.d.occ[d] || 0, proprio = S.d.tempo.giorni[d] !== undefined;
        var date = S.d.eventi.filter(function (e) { return e.da <= d && e.a >= d; }), scad = S.d.nodi.filter(function (n) { return n.due === d || n.target === d; });
        // di un giorno passato, e di oggi, si vede quanto del piano si e' fatto; un giorno senza piano ha solo il fatto
        var oggi_ = d === S.d.oggi, conf = d <= S.d.oggi ? righeFatte(d, r) : [], previsti = conf.reduce(function (n, x) { return n + x.piano; }, 0), barre = oggi_ || (passato && previsti > 0);
        var scala = Math.max.apply(null, [1].concat(conf.map(function (x) { return Math.max(x.piano, x.fatto); }))), fattiTutti = Object.keys(S.d.fatti[d] || {}).reduce(function (n, k) { return n + S.d.fatti[d][k]; }, 0);
        var linee = !barre ? r : passato ? conf : r.concat(conf.filter(function (c) { return !r.some(function (x) { return x.id === c.id; }); }));
        return capo(maiu(scritta(d, { weekday: 'long', day: 'numeric' })), barre && !riposa(d) && (previsti || fattiTutti) ? esc(t('fatto_previsto', { a: hm(fattiTutti), b: hm(previsti) })) : passato ? (usati ? esc(t('fatte', { h: hm(usati) })) : '') : riposa(d) ? esc(t('giorno_riposo')) : esc(t('di_liberi', { a: hm(Math.max(0, lib - usati)), b: hm(lib) }) + (leggero(d) ? ', ' + t('riposo_rip') : '')), t('fatto'), 'x')
            + '<div class="cl-righe">'
            + date.map(function (e) { return rigaData('ev', e.id, e.alta, e.nome, S.n[e.p], e.ora); }).join('')
            + scad.map(function (n) { return rigaData('sc', n.id + (n.due === d ? '|due' : '|target'), n.due === d, n.nome, n, '', dove(n.id) || t(n.due === d ? 'scadenza' : 'obiettivo')); }).join('')
            + (linee.length ? linee.map(function (l) {
                var n = S.n[l.id], x = r.filter(function (y) { return y.id === l.id; })[0], c = barre ? conf.filter(function (y) { return y.id === l.id; })[0] : null, cambia = !passato && x;
                var riga = '<div class="cl-riga"><span class="c"><b style="color:' + nomeCol(n.colore) + '">' + esc(n.nome) + '</b><small>' + esc(dove(l.id)) + '</small></span>' + (!cambia ? (c ? segnoGiorno(c, n.colore) : '<em>' + hm(x ? x.m : 0) + '</em>')
                    : tasto('m', x.id, ic('meno', 16), 'cl-pm') + '<em class="k">' + (x.m ? hm(x.m) : '–') + '</em>' + tasto('p', x.id, ic('piu', 16), 'cl-pm') + (oggi_ ? '<a class="cl-via" style="background:' + corpo(n.colore) + '" href="' + avviaUrl(x.id, x.m) + '" aria-label="' + esc(t('avvia', { n: n.nome })) + '">' + VIA + '</a>' : '')) + '</div>';
                return !c ? riga : '<div class="cl-conf">' + riga + barraGiorno(c, n.colore, scala) + '<div class="cl-sotto"><small>' + esc(c.piano ? t('fatto_previsto', { a: hm(c.fatto), b: hm(c.piano) }) : t('fatte', { h: hm(c.fatto) })) + '</small>' + (cambia ? segnoGiorno(c, n.colore) : '') + '</div></div>';
            }).join('') : !passato && riposa(d) ? '<p class="cl-nulla">' + esc(t('giorno_riposo_s')) + '</p>' : date.length || scad.length ? '' : '<p class="cl-nulla">' + esc(t('nulla_giorno')) + '</p>') + '</div>'
            + (passato ? '' : ('<div class="cl-due">' + (riposa(d) ? '<span></span>' : tasto('ag', null, ic('piu', 18) + esc(t('aggiungi_p')), 'cl-lk')) + tasto('da', null, ic('flag', 18, 2.2, '#FF453A') + esc(t('aggiungi_d')), 'cl-lk') + '</div>'
                + (riposa(d) ? '' : '<div class="cl-riga"><span class="c"><b class="n">' + esc(t('ore_libere')) + '</b>' + (occ && !proprio ? '<small>' + esc(t('planner_h', { h: hm(occ) })) + '</small>' : '') + '</span>' + tasto('lm', null, ic('meno', 16), 'cl-pm') + '<em class="k">' + hm(lib) + '</em>' + tasto('lp', null, ic('piu', 16), 'cl-pm') + '</div>'))
                + '<div class="cl-riga"><span class="c"><b class="n">' + esc(t('giorno_libero')) + '</b></span><button type="button" class="cl-int" role="switch" aria-checked="' + (proprio && lib === 0) + '" aria-label="' + esc(t('giorno_libero')) + '" data-f="li"><i></i></button></div>');
    }, {
        x: chiudi, ev: function (v) { var e = S.d.eventi.filter(function (x) { return x.id === +v; })[0]; if (e) foglioData({ ev: e, torna: function () { foglioGiorno(d); } }); }, sc: function (v) { v = v.split('|'); foglioScadenza(+v[0], v[1], function () { foglioGiorno(d); }); },
        p: function (v) { buzz(5); metti_(+v, passo(minuti_(+v), 1)); },
        m: function (v) {
            var n = S.n[v], m = passo(minuti_(+v), -1); buzz(5);
            if (m > 0) { metti_(+v, m); return; }
            var s = new Set(); ripete(+v, d, d, s); if (s.size) { toast(t('si_ripete', { n: n.nome })); return; }
            clearTimeout(attesa[v]); delete pianoIl(d)[v]; var c = {}, prima = S.sel; S.sel = +v; segna(d, false, c); S.sel = prima; salvaSegni(c); if (!impacchetta(c).length) manda('giorno', { id: +v, giorno: I(d), minuti: null }); foglioAperto.rifai();
        },
        ag: function () { scegliProgetto(function (id) { var c = {}, prima = S.sel, ore_ = resta(id); for (var a = padre(id), g = 0; a && g++ < 30; a = padre(a)) ore_ += resta(a); ore_ = ore_ || pozzo(padre(id), d, id) >= 5;   // prende una parte del tempo che c'e'; se non ce n'e', un po' di suo
            S.sel = id; segna(d, true, c); S.sel = prima; salvaSegni(c); if (!ore_) { pianoIl(d)[id] = [30, 1]; manda('giorno', { id: id, giorno: I(d), minuti: 30 }); } foglioGiorno(d); }); },
        da: function () { foglioData({ giorno: d, p: S.sel, torna: function () { foglioGiorno(d); } }); },
        lp: function () { libero(Math.min(960, Math.floor(minDi(d) / 30) * 30 + 30)); }, lm: function () { libero(Math.max(0, Math.ceil(minDi(d) / 30) * 30 - 30)); },
        li: function (v, b) { libero(b.getAttribute('aria-checked') === 'true' ? null : 0); }
    });
    var tl = null;
    function libero(m) {
        var era = S.d.tempo.giorni[d]; if (m === null) delete S.d.tempo.giorni[d]; else S.d.tempo.giorni[d] = m; buzz(5); foglioAperto.rifai();
        if (!tl) ricorda(function () { return manda('tempo', { giorno: I(d), minuti: era === undefined ? null : era }); });
        S.giro++; clearTimeout(tl); tl = setTimeout(function () { tl = null; manda('tempo', { giorno: I(d), minuti: m }); }, 500);
    }
}

/* ---------------- scegliere un progetto ----------------
   Il selettore di tutto il sito (project_selector.php, #ps-modal-cal), aperto sopra il foglio, che resta dov'e'.
   o: ora = quello scelto adesso; nessuno = si puo' anche non averne; nome = il testo a cui somigliare (chi ha un nome simile sta in cima) */
var ascolta = null;
function scegliProgetto(scelto, o) {
    var m = document.getElementById('ps-modal-cal'); if (!m || !window.psOpen) return; o = o || {};
    if (ascolta) document.removeEventListener('projectselected', ascolta);
    ascolta = function (e) {
        if (!e.detail || e.detail.uid !== 'cal') return; document.removeEventListener('projectselected', ascolta); ascolta = null; var id = +e.detail.id || 0; buzz();
        if (!id || S.n[id]) scelto(id); else manda('cal').then(function () { if (S.n[id]) scelto(id); });   // nato adesso, dal selettore
    };
    document.addEventListener('projectselected', ascolta);
    var nessuno = m.querySelector('.ps-all-option'); if (nessuno) nessuno.style.visibility = o.nessuno ? '' : 'hidden';
    m._simili = { testo: t('simili'), id: o.nome ? simili(o.nome) : [] }; m.setAttribute('data-ps-current', String(o.ora || 0)); window.psOpen(m);
}
/* i progetti di cui il testo dice il nome: «Comunicazioni's EXAM» -> Comunicazioni */
function simili(testo) {
    var parole = function (x) { return x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length > 1 && !/^(exam|exams|esame|esami|del|della|di|the|of|per|for)$/.test(w); }); };
    var qui = parole(testo), punti = function (n) { var p = parole(n.nome), k = 0; p.forEach(function (w) { if (qui.indexOf(w) >= 0) k += w.length; }); return p.length ? k / Math.sqrt(p.length) : 0; };
    return S.d.nodi.map(function (n) { return { id: n.id, k: punti(n), l: n.nome.length }; }).filter(function (x) { return x.k >= 2; }).sort(function (a, b) { return b.k - a.k || a.l - b.l; }).slice(0, 3).map(function (x) { return x.id; });
}

/* ---------------- una data importante ---------------- */
/* o: ev = quella da cambiare, o giorno = una nuova; p = il suo progetto; torna = dove si torna. Un giorno che ne ha gia' le fa vedere
   sopra, da toccare per cambiarle, e sotto se ne scrive un'altra. */
function foglioData(o) {
    var e = o.ev, s = o.stato || { nome: e ? e.nome : '', giorno: e ? e.da : o.giorno, alta: e ? e.alta : true, p: e ? e.p : (o.p || 0), ora: e ? e.ora : null }, sicuro = false, torna = o.torna || chiudi;
    var rifai = function () { var n = foglioAperto.box.querySelector('.cl-nome'); if (n) s.nome = n.value; };
    var gia = function () {
        if (e || o.nuova) return '';
        return S.d.eventi.filter(function (x) { return x.da <= s.giorno && x.a >= s.giorno; }).map(function (x) { return rigaData('ev', x.id, x.alta, x.nome, S.n[x.p], x.ora); }).join('')
            + S.d.nodi.map(function (n) { return (n.due === s.giorno ? rigaData('sc', n.id + '|due', true, n.nome, n, '', dove(n.id) || t('scadenza')) : '') + (n.target === s.giorno ? rigaData('sc', n.id + '|target', false, n.nome, n, '', dove(n.id) || t('obiettivo')) : ''); }).join('');
    };
    var passa = false;   // appena scelto il progetto: l'evidenziatore passa sul nome
    var salva = function (resta_) {
        rifai(); if (!s.nome.trim()) { if (gia()) { S.arnese = null; torna(); return; } foglioAperto.box.querySelector('.cl-nome').focus(); return; }
        var corpo_ = e ? null : { title: s.nome.trim(), date: I(s.giorno), all_day: s.ora ? 0 : 1, start: s.ora || undefined, importance: s.alta ? 'highest' : 'high', type: 'event', notify: 'none', project_id: s.p };
        (e ? chiama(API + '?ajax=kd_update', { id: e.id, title: s.nome.trim(), date: I(s.giorno), importance: s.alta ? 'highest' : 'high', project_id: s.p }) : chiama(PLANNER + '?ajax=event_save', corpo_)).then(function () { return manda('cal'); }).catch(guasto);
        if (e) { e.nome = s.nome.trim(); e.alta = s.alta; e.p = s.p; if (e.da !== s.giorno && !e.ripete) { e.a += s.giorno - e.da; e.da = s.giorno; } }   // si vede subito, il server poi conferma
        if (resta_ === true) return; S.arnese = null; torna();
    };
    var qui = function () { foglioData({ giorno: s.giorno, p: s.p, torna: o.torna, stato: s }); }; qui.data = true;
    foglio(function () {
        var p = s.p && S.n[s.p], prima = gia();
        return capo(dataLunga(s.giorno), esc(fraQuanto(s.giorno)), t('salva'), 'ok') + (prima ? '<div class="cl-righe">' + prima + '</div>' : '')
            + '<div class="cl-evi' + (p ? ' ha' : '') + (prima ? ' altra' : '') + '"><svg aria-hidden="true"></svg><span aria-hidden="true"></span><input class="cl-nome" type="text" maxlength="180" placeholder="' + esc(t(prima ? 'altra_data' : 'ev_nome')) + '" aria-label="' + esc(t(prima ? 'altra_data' : 'ev_nome')) + '" value="' + esc(s.nome) + '"></div>'
            + '<button type="button" class="cl-suo" data-f="p">' + (p ? '<b style="color:' + nomeCol(p.suo) + '">' + esc(p.nome) + '</b><small>' + esc(quantoAlGiorno(s.p, s.giorno)) + '</small>' : ic('lega', 17, 2.3) + '<b>' + esc(t('data_sola')) + '</b>') + '</button>'
            + '<div class="cl-quat"><button type="button" data-f="alta" class="' + (s.alta ? 'rossa' : '') + '" aria-pressed="' + s.alta + '">' + ic('flag', 18, 2.4, s.alta ? '#fff' : '#FF453A') + esc(t('molto_imp')) + '</button><button type="button" data-f="bassa" class="' + (s.alta ? '' : 'gialla') + '" aria-pressed="' + !s.alta + '">' + ic('flag', 18, 2.4, s.alta ? '#E0A800' : '#1C1908') + esc(t('imp')) + '</button>'
            + (e ? '' : '<label class="larga">' + ic('ora', 18, 2.2) + '<span>' + esc(s.ora || t('tutto_g')) + '</span><input type="time" value="' + (s.ora || '') + '" aria-label="' + esc(t('tutto_g')) + '"></label>')
            + (e && !e.ripete ? '<label class="larga">' + ic('flag', 18, 2.2) + '<span>' + esc(dataLunga(s.giorno)) + '</span><input type="date" value="' + I(s.giorno) + '" aria-label="' + esc(t('data')) + '"></label>' : '') + '</div>'
            + (e ? '<div class="cl-piedi">' + tasto('via', null, esc(t(sicuro ? 'sicuro' : 'togli')), 'cl-lk rosso') + tasto('altra', null, ic('piu', 17) + esc(t('altra')), 'cl-lk') + '</div>' : '');
    }, {
        ok: salva, alta: function () { rifai(); s.alta = true; foglioAperto.rifai(); }, bassa: function () { rifai(); s.alta = false; foglioAperto.rifai(); },
        p: function () { rifai(); scegliProgetto(function (id) { passa = id && id !== s.p; s.p = id; if (foglioAperto) foglioAperto.rifai(); }, { ora: s.p, nessuno: true, nome: s.nome }); },
        altra: function () { if (torna.data) { salva(); return; } var g = e.da; salva(true); foglioData({ giorno: g, torna: o.torna }); },
        ev: function (v) { rifai(); var x = S.d.eventi.filter(function (y) { return y.id === +v; })[0]; if (x) foglioData({ ev: x, torna: qui }); },
        sc: function (v) { rifai(); v = v.split('|'); foglioScadenza(+v[0], v[1], qui); },
        via: function () { if (!sicuro) { sicuro = true; rifai(); foglioAperto.rifai(); return; } chiama(PLANNER + '?ajax=event_delete', { id: e.id, scope: 'one' }).then(function () { return manda('cal'); }).catch(guasto); S.d.eventi = S.d.eventi.filter(function (x) { return x !== e; }); torna(); }
    }, function (box) {
        evidenziaNome(box.querySelector('.cl-evi'), s.p && S.n[s.p] ? corpo(S.n[s.p].suo) : null, passa); if (passa) buzz(18); passa = false;
        var n = box.querySelector('.cl-nome'); n.addEventListener('keydown', function (x) { if (x.key === 'Enter') salva(); }); if (!s.nome && !gia()) setTimeout(function () { n.focus(); }, 280);
        var h = box.querySelector('input[type=time]'); if (h) h.addEventListener('change', function () { rifai(); s.ora = h.value || null; foglioAperto.rifai(); });
        var g = box.querySelector('input[type=date]'); if (g) g.addEventListener('change', function () { if (!g.value) return; rifai(); s.giorno = G(g.value); foglioAperto.rifai(); });
        box.querySelectorAll('input[type=time], input[type=date]').forEach(apriSubito);
    }, { fermo: true });
}
/* una data in un elenco: la bandierina e' vuota e tratteggiata finche' non e' di un progetto */
function rigaData(f, v, alta, nome, n, ora, sotto) {
    return '<button type="button" class="cl-riga cl-rd" data-f="' + f + '" data-v="' + v + '"><span class="cl-bd' + (alta ? '' : ' gialla') + (n ? '' : ' vuota') + '">' + ic('flag', 19, 2.4) + '</span><span class="c"><b>' + esc(nome) + '</b><small' + (n ? ' style="color:' + nomeCol(n.suo) + '"' : ' class="att"') + '>' + esc(sotto || (n ? n.nome : t('collega_p')) + (ora ? ', ' + ora : '')) + '</small></span>' + ic('dx', 16) + '</button>';
}
function fraQuanto(d) { var n = d - S.d.oggi; return n === 0 ? maiu(t('oggi_stesso')) : n === 1 ? t('manca_uno') : n > 0 ? t('mancano', { n: n }) : -n + ' ' + t(n === -1 ? 'giorno_fa' : 'fa'); }
/* quello che resta di un progetto diviso per i giorni prima della data: «12h da fare, 17m al giorno» */
function quantoAlGiorno(id, d) {
    var m = resta(id), n = 0; if (!m) return ''; for (var g = S.d.oggi; g < d && n < 3000; g++) if (!riposa(g)) n++;
    return n ? t('per_data', { h: ore(m), g: hm(Math.max(5, Math.round(m / n / 5) * 5)) }) : t('per_data0', { h: ore(m) });
}
/* il nome della data sotto l'evidenziatore del suo progetto; senza, il contorno tratteggiato che lo aspetta */
function evidenziaNome(q, col, passa) {
    var i = q.querySelector('input'), sp = q.querySelector('span'), sv = q.querySelector('svg');
    var fai = function () {
        sp.textContent = i.value || i.placeholder; var w = Math.min(q.clientWidth, Math.ceil(sp.getBoundingClientRect().width) + 44), h = 50;
        sv.setAttribute('width', w); sv.setAttribute('height', h); sv.innerHTML = col ? striscia(w, h, col, 7, 9) : striscia(w - 2, h, 'none', 7, 9, ' class="att"');
        sv.style.setProperty('--w', w + 'px');
    };
    fai(); i.addEventListener('input', fai); if (passa) sv.classList.add('passa');
}
function apriSubito(i) { i.addEventListener('click', function () { try { i.showPicker(); } catch (e) {} }); }

/* ---------------- l'inchiostro ---------------- */
var preso = null;
/* cambia le ore che restano a un progetto; se scendono sotto quelle date ai figli, i figli si stringono in proporzione */
function cambiaOre(id, min, cambi) {
    var n = S.n[id], k = figli(id), somma = k.reduce(function (a, x) { return a + resta(x); }, 0);
    if (!(id in cambi)) cambi[id] = n.ore;
    n.ore = min > 0 ? (n.ore ? n.fatto : 0) + min : 0; if (!cambi['f' + id]) { cambi['f' + id] = 1; if (!cambi[id]) n.fatto = 0; }
    if (somma > min) k.forEach(function (x) { if (resta(x)) cambiaOre(x, Math.floor(resta(x) * min / somma), cambi); });
}
function salvaOre(cambi) {
    var ids = Object.keys(cambi).filter(function (k) { return k[0] !== 'f' && cambi[k] !== S.n[k].ore; }); if (!ids.length) return;
    var dietro = ids.map(function (id) { return { id: +id, min: cambi[id] }; });
    var torna = function () { return manda('inchiostro', { ore: dietro }); }; torna.tipo = 'ink'; ricorda(torna);
    manda('inchiostro', { ore: ids.map(function (id) { return { id: +id, min: S.n[id].ore }; }) });
}
/* quanto va a quello che si ripete, e a chi: la frase col totale e una barra a righe divisa fra i progetti */
function barraRipete() {
    var l = S.d.nodi.map(function (n) { return [n, ripeteDentro(n.id, 1) - figli(n.id).reduce(function (a, k) { return a + ripeteDentro(k, 1); }, 0)]; }).filter(function (x) { return x[1] > 0; }), tot = l.reduce(function (a, x) { return a + x[1]; }, 0); if (!tot) return '';
    return '<div class="cl-rip"><p><b>' + ore(tot) + '</b> ' + esc(t('per_ripeti')) + '</p><div class="b">' + l.map(function (x) { var c = x[0].suo || x[0].colore, id = 'clb' + (++uno); return '<i style="flex:' + (x[1] / tot).toFixed(3) + '"><svg aria-hidden="true" width="100%" height="14"><defs>' + rigato(id, corpoPenna(c), mix(c, '#ffffff', 0.82)) + '</defs><rect width="100%" height="14" fill="url(#' + id + ')"/></svg></i>'; }).join('')
        + '</div><div class="n' + (l.length === 2 ? ' due' : '') + '">' + l.map(function (x) { return '<span style="color:' + nomeCol(x[0].suo || x[0].colore) + '">' + ore(x[1]) + ' ' + esc(x[0].nome) + '</span>'; }).join('') + '</div></div>';
}
/* =====================================================================
   I BICCHIERI: i giorni di un progetto divisi fra le sue parti (share.ts nell'app)
   Un bicchiere e' {d: giorno, tot: minuti del progetto, di: {parte: minuti}}; quello che manca e' ancora da dare. Una penna puo' prendere
   solo il tempo di qualche giorno: quello che non ha nessuno, o quello dei giorni scelti.
   ===================================================================== */
var DAI = (function () {
    var BRICIOLA = 2.5;
    var somma = function (l) { return l.reduce(function (a, b) { return a + b; }, 0); };
    var valori = function (o) { return Object.keys(o).map(function (k) { return o[k]; }); };
    var libero = function (g) { return Math.max(0, g.tot - somma(valori(g.di))); };
    var tiene = function (l, id) { return somma(l.map(function (g) { return g.di[id] || 0; })); };
    /* lo stesso bicchiere con altri minuti per uno: quello che prende in piu' viene da cio' che non ha nessuno, poi dagli altri in proporzione */
    function metti(g, id, min) {
        var m = Math.max(0, Math.min(g.tot, min)), di = Object.assign({}, g.di), piu = m - (di[id] || 0) - libero(g);
        if (piu > 0) { var altri = Object.keys(di).filter(function (k) { return +k !== id; }), t_ = somma(altri.map(function (k) { return di[k]; })); altri.forEach(function (k) { di[k] = t_ ? di[k] - piu * di[k] / t_ : 0; }); }
        di[id] = m; Object.keys(di).forEach(function (k) { if (di[k] < BRICIOLA) delete di[k]; });
        return Object.assign({}, g, { di: di });
    }
    /* lo stesso da ognuno, fin dove ognuno puo' dare */
    function pari(posti, serve) {
        var out = posti.map(function () { return 0; });
        for (var giro = 0; giro <= posti.length && serve > 0.01; giro++) {
            var ap = []; posti.forEach(function (p, i) { if (p - out[i] > 0.01) ap.push(i); }); if (!ap.length) break;
            var q = serve / ap.length; ap.forEach(function (i) { var x = Math.min(q, posti[i] - out[i]); out[i] += x; serve -= x; });
        }
        return out;
    }
    function inFila(posti, ordine, serve) { var out = posti.map(function () { return 0; }); ordine.forEach(function (i) { out[i] = Math.min(posti[i], serve); serve -= out[i]; }); return out; }
    function lontano(d, giorni) { return giorni.length ? Math.min.apply(null, giorni.map(function (x) { return Math.abs(x - d); })) : 0; }
    /* quanto puo' ancora prendere da ogni giorno: tutto quello dei giorni scelti, o solo quello che non ha nessuno */
    function posto(l, id, scelti, puo) { return l.map(function (g) { return !puo(id, g.d) ? 0 : !scelti.size ? libero(g) : scelti.has(g.d) ? g.tot - (g.di[id] || 0) : 0; }); }
    /* Una penna tirata a tanti minuti. In su: dai giorni scelti prende lo stesso da ognuno; senza, prende quello che non ha nessuno, dai
       giorni piu' vicini ai suoi. In giu': il suo tempo torna da dare, dai giorni scelti o un giorno dopo l'altro, da quelli piu' vicini
       ai giorni di un altro. */
    function tira(l, id, min, scelti, puo) {
        var ora = tiene(l, id), serve = Math.abs(min - ora), ordine = l.map(function (_, i) { return i; }), mosse; if (serve < 0.5) return l;
        if (min > ora) {
            var p = posto(l, id, scelti, puo), miei = l.filter(function (g) { return g.di[id]; }).map(function (g) { return g.d; });
            mosse = scelti.size ? pari(p, serve) : inFila(p, ordine.sort(function (a, b) { return lontano(l[a].d, miei) - lontano(l[b].d, miei) || a - b; }), serve);
        } else {
            var ho = l.map(function (g) { return g.di[id] || 0; }), c = ho.map(function (m, i) { return scelti.has(l[i].d) ? m : 0; });
            if (somma(c)) mosse = pari(c, serve);
            else { var altri = l.filter(function (g) { return Object.keys(g.di).some(function (k) { return +k !== id; }); }).map(function (g) { return g.d; }); mosse = inFila(ho, ordine.sort(function (a, b) { return lontano(l[a].d, altri) - lontano(l[b].d, altri) || b - a; }), serve); }
            mosse = mosse.map(function (x) { return -x; });
        }
        return l.map(function (g, i) { return Math.abs(mosse[i]) > 0.01 ? metti(g, id, (g.di[id] || 0) + mosse[i]) : g; });
    }
    /* chi c'e' in un bicchiere dall'alto in basso: come nella lista; se sono piu' di due la penna in uso sta in fondo */
    function pila_(k, attiva) { return k.length > 2 && attiva && k.indexOf(attiva) >= 0 ? k.filter(function (x) { return x !== attiva; }).concat([attiva]) : k; }
    /* la riga che si trascina: sotto = chi sta in fondo, sopra = chi ha il resto (0 = chi c'e'). null = non c'e' con chi dividere */
    function linea(g, k, attiva, puo) {
        var ok = k.filter(function (x) { return puo(x, g.d); }); if (!ok.length) return null;
        var ora = attiva && ok.indexOf(attiva) >= 0 ? attiva : 0, qui = k.filter(function (x) { return g.di[x]; }), due = qui;
        if (!qui.length) return { sotto: ora || ok[ok.length - 1], sopra: 0 };
        if (qui.length === 1) {
            var con = ora && ora !== qui[0] ? ora : ok.filter(function (x) { return x !== qui[0]; })[0]; if (!con) return { sotto: qui[0], sopra: 0 };
            due = pila_(k, attiva).filter(function (x) { return x === qui[0] || x === con; });
        }
        if (due.length === 2 && (!ora || due.indexOf(ora) >= 0)) return { sotto: due[1], sopra: due[0] };
        return { sotto: ora || qui[qui.length - 1], sopra: 0 };
    }
    function versa(l, d, min, ln) {
        return l.map(function (g) {
            if (g.d !== d) return g; var m = Math.max(0, Math.min(g.tot, min)); if (!ln.sopra) return metti(g, ln.sotto, m);
            var di = {}; if (g.tot - m >= BRICIOLA) di[ln.sopra] = g.tot - m; if (m >= BRICIOLA) di[ln.sotto] = m; return Object.assign({}, g, { di: di });
        });
    }
    function uguali(l, k, puo) {
        var q = somma(l.map(function (g) { return g.tot; })) / k.length, no = new Set();
        k.forEach(function (x) { if (tiene(l, x) > q) l = tira(l, x, q, no, puo); }); k.forEach(function (x) { if (tiene(l, x) < q) l = tira(l, x, q, no, puo); }); return l;
    }
    /* Una penna con piu' o meno ore, solo sui giorni che sono gia' suoi: in giu' un po' meno in ognuno, e nessuno si perde (almeno 5
       minuti); in su riprende quello che non ha nessuno. (widen nell'app) */
    function allarga(l, id, min) {
        var ora = tiene(l, id), avanza = somma(l.map(function (g) { return g.di[id] ? libero(g) : 0; })); if (ora <= 0) return l;
        return l.map(function (g) { var h = g.di[id]; return !h ? g : metti(g, id, min <= ora ? Math.max(Math.min(5, h), h * min / ora) : h + (avanza ? libero(g) * Math.min(avanza, min - ora) / avanza : 0)); });
    }
    /* il meno e il piu' che puo' avere sui suoi giorni */
    function spazio(l, id) { var m = l.filter(function (g) { return g.di[id]; }); return [somma(m.map(function (g) { return Math.min(5, g.di[id]); })), somma(m.map(function (g) { return g.di[id] + libero(g); }))]; }
    return { allarga: allarga, spazio: spazio, BRICIOLA: BRICIOLA, libero: libero, tiene: tiene, tira: tira, pila: pila_, linea: linea, versa: versa, uguali: uguali, massimo: function (l, id, scelti, puo) { return tiene(l, id) + somma(posto(l, id, scelti, puo)); } };
})();
/* I bicchieri di un progetto: i suoi giorni da oggi in poi e quelli delle sue parti. 0 = tutto il tempo che c'e', ogni giorno fino a quello
   scelto, diviso fra i progetti principali. (glassesOf nell'app) */
function bicchieri(di) {
    var k = figli(di), giorni = new Set(), oggi = S.d.oggi;
    if (di) [di].concat(k).forEach(function (x) { futuriDi(x).forEach(function (d) { giorni.add(d); }); }); else for (var d = oggi; d <= S.d.fino; d++) giorni.add(d);
    return Array.from(giorni).filter(function (d) { return d <= S.d.fino && !riposa(d); }).sort(function (x, y) { return x - y; }).map(function (d) {
        var g = { d: d, tot: 0, di: {} }, fatti = {}, avuto = 0, preso_ = 0;
        k.forEach(function (x) {
            var suo_ = divide(x, d); if (d === oggi) { fatti[x] = fattiSuoi(x, d); if (!di && suo_) avuto += fatti[x]; }
            var m = suo_ ? parteIl(x, d, x) - (fatti[x] || 0) : 0; if (m >= DAI.BRICIOLA) { g.di[x] = m; preso_ += m; }
        });
        if (di && d === oggi) avuto = fattiSuoi(di, d);
        g.tot = Math.max(pozzo(di, d, di) - avuto, preso_); if (avuto) { g.fatti = fatti; g.avuto = avuto; }   // quello gia' fatto oggi non e' piu' nel bicchiere
        return g;
    }).filter(function (g) { return g.tot >= 5; });
}
/* quello che si e' fatto in un giorno in un progetto, senza quello che si ripete */
function fattiSuoi(id, d) { var f = S.d.fatti[d] || {}; return ramo(id).reduce(function (a, x) { return a + (S.n[x].sett ? 0 : f[x] || 0); }, 0); }
function fattiDi(id, d) { var f = S.d.fatti[d] || {}; return ramo(id).reduce(function (a, x) { return a + (f[x] || 0); }, 0); }
/* Si scrive: chi e' evidenziato ogni giorno, e come si divide un giorno quando non e' in parti uguali. Le parti non hanno piu' ore loro:
   il loro inchiostro e' il tempo dei loro giorni. */
function salvaDai(di, l) {
    if (!S.d.tempo.sql) { toast(t('sql')); return false; }
    var k = figli(di), cambi = {}, eraS = S.d.tempo.s, s = {}, oggi = I(S.d.oggi), miei = {};
    l.forEach(function (g) { miei[I(g.d)] = 1; });
    Object.keys(eraS).forEach(function (id) { Object.keys(eraS[id]).forEach(function (g) { if (g < oggi || k.indexOf(+id) >= 0 && miei[g]) return; (s[id] = s[id] || {})[g] = eraS[id][g]; }); });
    var segno = function (id, d, piu) { if (dip(id).has(d) === piu) return; var c = cambi[id] = cambi[id] || { piu: new Set(), meno: new Set() }; (piu ? c.piu : c.meno).add(d); if (piu) dip(id).add(d); else dip(id).delete(d); };
    l.forEach(function (g) {
        k.forEach(function (x) { if (g.di[x]) for (var a = x, n = 0; a && n++ < 30; a = padre(a)) segno(a, g.d, true); else ramo(x).forEach(function (y) { segno(y, g.d, false); }); });
        var parti = Object.keys(g.di).map(function (x) { return [x, Math.round((g.di[x] + (g.fatti && g.fatti[x] || 0)) / (g.tot + (g.avuto || 0)) * 1000)]; });
        if (parti.some(function (p) { return Math.abs(p[1] - 1000 / parti.length) > 1.5; })) parti.forEach(function (p) { (s[p[0]] = s[p[0]] || {})[I(g.d)] = Math.max(1, p[1]); });
    });
    var ore_ = k.filter(function (id) { return S.n[id].ore && l.some(function (g) { return g.di[id]; }); }).map(function (id) { return { id: id, min: S.n[id].ore }; });
    var avanti = impacchetta(cambi), dietro = impacchetta(cambi, true), corpo_ = function (c, o, q) { leggiQuote(q); return { cambi: c, ore: o, tempo: tempoScritto() }; };
    var torna = function () { applica(dietro); ore_.forEach(function (o) { S.n[o.id].ore = o.min; }); return manda('dividi', corpo_(dietro, ore_, eraS)); }; torna.tipo = 'ink'; ricorda(torna);
    ore_.forEach(function (o) { S.n[o.id].ore = 0; });
    manda('dividi', corpo_(avanti, ore_.map(function (o) { return { id: o.id, min: 0 }; }), s));
    return true;
}
/* La finestra: le penne, e sotto i giorni. Una penna e' piena quando lo sono i suoi giorni: per averne di piu' li prende agli altri,
   trascinando la riga dentro un giorno, o scegliendo prima i giorni e poi tirando la penna. (ShareInk nell'app) */
function foglioGiorni(di) {
    var ALTO = 104, BASSO = 24, SOPRA = 19, LARGO = 36, H = 172, bozza = null, scelti = new Set(), attiva = 0, giorno = null, piena = 0, scorri = [0, 0];
    var puo = function (id, d) { var f = S.n[id].fine; return !f || d < f; }, tondo = function (m) { return Math.round(m / 5) * 5; }, foglio_ = function () { return SCURO ? '#17171A' : '#FFFFFF'; };
    var base = function () { return bicchieri(di); };
    var ora = function () { return bozza && bozza.d === S.d ? bozza.l : base(); };
    var rip = function (id) { return ripeteDentro(id, 1); };
    var parti = function (g) {
        var l = DAI.libero(g) > DAI.BRICIOLA ? [[S.n[di].nome, mix(S.n[di].colore, foglio_(), 0.32), DAI.libero(g)]] : [];
        return l.concat(DAI.pila(figli(di), attiva).filter(function (x) { return g.di[x]; }).map(function (x) { return [S.n[x].nome, corpo(S.n[x].colore), g.di[x]]; }));
    };
    var detto = function (l) {
        var g = giorno === null ? null : l.filter(function (x) { return x.d === giorno; })[0], s = l.filter(function (x) { return scelti.has(x.d); });
        if (g) return [dataLunga(g.d) + ': ' + parti(g).reverse().map(function (p) { return hm(tondo(p[2])) + ' ' + p[0]; }).join(', '), ''];
        if (piena) return [DAI.tiene(l, piena) ? t('dai_piena', { n: S.n[piena].nome, h: ore(DAI.tiene(l, piena)) }) : t('dai_vuota', { n: S.n[piena].nome }), t('dai_tocca')];
        if (s.length) return [s.length === 1 ? t('dai_uno', { d: dataLunga(s[0].d) }) : t('dai_piu', { n: s.length }), t('dai_tira')];
        return ['', t('dai_aiuto')];
    };
    var misure = function (b) { var tot = b.reduce(function (a, g) { return a + g.tot; }, 0) + figli(di).reduce(function (a, k) { return a + rip(k); }, 0); return { tot: tot, cap: Math.max(60, tot) * 1.12 }; };
    foglio(function () {
        var b = base(), l = ora(), K = figli(di), n = S.n[di], z = misure(b), avanza = l.reduce(function (a, g) { return a + DAI.libero(g); }, 0), max = Math.max.apply(null, [1].concat(l.map(function (g) { return g.tot; }))), d_ = detto(l);
        var pw = Math.max(46, Math.min(62, (Math.min(520, window.innerWidth) - 140 - 6 * (K.length - 1)) / K.length)), cima_ = 44 * pw / 52;
        return capo(avanza < 30 ? t('ink_di_zero', { n: n.nome }) : t('ink_di', { n: n.nome, h: ore(avanza) }), '', t('fatto'), 'x')
            + '<div class="cl-ripiano"><button type="button" class="cl-bt" data-f="su" aria-label="' + esc(t('tutte_penne')) + '">' + pennaPiena(n.colore, z.tot, z.cap, 84, 204, 25) + '<em style="color:' + nomeCol(n.colore) + '">' + esc(n.nome) + '</em><small>' + esc(t('da_dare', { h: ore(avanza) })) + '</small></button>'
            + '<div class="cl-pp">' + K.map(function (id) {
                var x = S.n[id], quanti = l.filter(function (g) { return g.di[id]; }).length, r_ = rip(id), m = DAI.tiene(l, id) + r_, persi = quanti || futuriDi(id).length ? 0 : resta(id), massimo = DAI.massimo(b, id, scelti, puo) + r_, tetto = piena === id || scelti.size && massimo > m + 15;
                return '<div class="cl-ip" data-p="' + id + '" role="slider" tabindex="0" aria-label="' + esc(x.nome) + '" aria-valuenow="' + Math.round(m / 60) + '" aria-valuetext="' + ore(m + persi) + '" aria-valuemin="0">' + pennaPiena(x.colore, m + persi, z.cap, pw, H, 15, 1, preso && preso.id === id, r_)
                    + (tetto ? '<i class="cl-tetto" style="top:' + (cima_ + (H - cima_) * (1 - Math.min(1, massimo / z.cap)) - 7).toFixed(1) + 'px"></i>' : '')
                    + '<em style="color:' + nomeCol(x.colore) + ';max-width:' + pw + 'px">' + esc(x.nome) + '</em><small>' + (quanti ? esc(quanti === 1 ? t('un_g') : t('n_g', { n: quanti })) : r_ ? esc(t('ogni_di')) : '&nbsp;') + '</small></div>';
            }).join('') + '</div></div>'
            + '<div class="cl-gg">' + l.map(function (g, i) {
                var p = parti(g), h = Math.round(BASSO + (ALTO - BASSO) * g.tot / max), ch = piena && !scelti.size && puo(piena, g.d) && g.tot - (g.di[piena] || 0) > DAI.BRICIOLA;
                return '<div class="cl-gi' + (scelti.has(g.d) ? ' scelto' : ch ? ' chiesto' : '') + '" data-g="' + g.d + '" role="slider" tabindex="0" aria-label="' + esc(dataLunga(g.d)) + '" aria-valuenow="' + Math.round((p.length > 1 ? p[p.length - 1][2] : g.tot) / 5) * 5 + '" aria-valuetext="' + esc(p.map(function (q) { return hm(tondo(q[2])) + ' ' + q[0]; }).join(', ')) + '"><small>' + hcorte(tondo(g.tot)) + '</small><span style="height:' + h + 'px">'
                    + p.map(function (q) { var a = q[2] / g.tot * h; return '<i style="flex:' + q[2].toFixed(1) + ' 0 0;background:' + q[1] + '">' + (p.length > 1 && a >= 17 ? hcorte(tondo(q[2])) : '') + '</i>'; }).join('') + '</span><b>' + D(g.d).getUTCDate() + '</b><em>' + (!i || meseDi(l[i - 1].d) !== meseDi(g.d) ? esc(nomeMese(meseDi(g.d), 1)) : '&nbsp;') + '</em></div>';
            }).join('') + '</div><div class="cl-detto" aria-live="polite">' + (d_[0] ? '<b>' + esc(d_[0]) + '</b>' : '') + (d_[1] ? '<p>' + esc(d_[1]) + '</p>' : '') + '</div>'
            + '<div class="cl-due">' + tasto('su', null, esc(t('tutte_penne')), 'cl-lk') + annullaQui('ink') + (K.length > 1 ? tasto('pari', null, esc(t('parti_uguali')), 'cl-lk') : '') + '</div>';
    }, {
        x: chiudi, su: function () { foglioInchiostro(padre(di)); }, disfa: function () { bozza = null; piena = 0; giorno = null; disfa(); if (foglioAperto) foglioAperto.rifai(); },
        pari: function () { piena = 0; giorno = null; scelti.clear(); tieniBozza(DAI.uguali(base(), figli(di), puo)); buzz(); salva(); }
    }, function (box) {
        foglioAperto.di = di; var pp = box.querySelector('.cl-pp'), gg = box.querySelector('.cl-gg'); pp.scrollLeft = scorri[0]; gg.scrollLeft = scorri[1];
        pp.addEventListener('scroll', function () { scorri[0] = pp.scrollLeft; }); gg.addEventListener('scroll', function () { scorri[1] = gg.scrollLeft; });
        pp.addEventListener('pointerdown', function (e) { var p = e.target.closest('.cl-ip'); if (!p || e.button) return; var id = +p.dataset.p, b = base(); preso = { id: id, x: e.clientX, y: e.clientY, b: b, r: DAI.tiene(b, id) + rip(id), k: misure(b).cap / 1.12 / (H * 0.7), mosso: 0 }; tieni_(e); });
        gg.addEventListener('pointerdown', function (e) { var p = e.target.closest('.cl-gi'); if (!p || e.button) return; var v = p.querySelector('span').getBoundingClientRect(); preso = { g: +p.dataset.g, x: e.clientX, y: e.clientY, b: base(), giu: v.bottom, alto: v.height, mosso: 0 }; tieni_(e); });
        box.querySelector('.cl-ripiano').addEventListener('keydown', function (e) {
            var p = e.target.closest('.cl-ip'), v = { ArrowUp: 60, ArrowDown: -60 }[e.key]; if (!p) return; var id = +p.dataset.p;
            if (e.key === 'Enter' && figli(id).length) { foglioInchiostro(id); return; } if (!v) return; e.preventDefault(); var b = base(); tiraPenna(b, id, DAI.tiene(b, id) + rip(id) + v); foglioAperto.rifai(); salva(); torna_('[data-p="' + id + '"]');
        });
        gg.addEventListener('keydown', function (e) {
            var p = e.target.closest('.cl-gi'), v = { ArrowUp: 15, ArrowDown: -15 }[e.key]; if (!p) return; var d = +p.dataset.g;
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); scegli(d); torna_('[data-g="' + d + '"]'); return; }
            if (!v) return; e.preventDefault(); var b = base(), g = b.filter(function (x) { return x.d === d; })[0], ln = DAI.linea(g, figli(di), attiva, puo); if (!ln) return; tiraGiorno(b, d, (g.di[ln.sotto] || 0) + v); foglioAperto.rifai(); salva(); torna_('[data-g="' + d + '"]');
        });
    }, { chiudendo: function () { gesto = null; preso = null; } });
    function torna_(sel) { var z = foglioAperto && foglioAperto.box.querySelector(sel); if (z) z.focus(); }
    function tieniBozza(l) { bozza = { d: S.d, l: l }; }
    function scegli(d) { piena = 0; giorno = null; if (scelti.has(d)) scelti.delete(d); else scelti.add(d); buzz(); foglioAperto.rifai(); }
    function tiraPenna(b, id, m) {
        var r_ = rip(id), max = DAI.massimo(b, id, scelti, puo) + r_, oltre = m > max + 20; attiva = id; giorno = null; if (oltre && piena !== id && !scelti.size) buzz(14); piena = oltre && !scelti.size ? id : 0;
        m = Math.max(r_, Math.min(max, Math.round(m / 60) * 60)); tieniBozza(DAI.tira(b, id, m - r_, scelti, puo));
    }
    function tiraGiorno(b, d, m) { var g = b.filter(function (x) { return x.d === d; })[0], ln = DAI.linea(g, figli(di), attiva, puo); if (!ln) return; giorno = d; piena = 0; tieniBozza(DAI.versa(b, d, m, ln)); }
    function salva() { var l = bozza && bozza.l, b = base(); if (!l || JSON.stringify(l) === JSON.stringify(b)) { bozza = null; return; } if (!salvaDai(di, l)) bozza = null; }
    gesto = {
        muovi: function (e) {
            if (!preso) return; var dy = preso.y - e.clientY, dx = Math.abs(e.clientX - preso.x);
            if (!preso.mosso) { if (dx > 10 && dx > Math.abs(dy)) { preso = null; return; } if (Math.abs(dy) < 6) return; preso.mosso = 1; }
            e.preventDefault(); var era = JSON.stringify([bozza && bozza.l, piena]);
            if (preso.id) tiraPenna(preso.b, preso.id, preso.r + dy * preso.k);
            else { var g = preso.b.filter(function (x) { return x.d === preso.g; })[0], q = preso.giu - e.clientY; tiraGiorno(preso.b, preso.g, q < 5 ? 0 : q > preso.alto - 5 ? g.tot : Math.min(g.tot, Math.round(q / preso.alto * g.tot / 15) * 15)); }
            if (JSON.stringify([bozza && bozza.l, piena]) !== era) { buzz(4); foglioAperto.rifai(); }
        },
        lascia: function (e) {
            var p = preso; preso = null; if (!p) return;
            if (!p.mosso) { if (e.type === 'pointercancel') return; if (p.g) scegli(p.g); else if (figli(p.id).length) foglioInchiostro(p.id); else attiva = p.id; return; }
            if (p.id) scelti.clear();   // la penna ha preso: i giorni scelti hanno finito
            foglioAperto.rifai(); salva();
        }
    };
}
function foglioInchiostro(di) {
    if (di && figli(di).length && bicchieri(di).length) { foglioGiorni(di); return; }
    var cambi = null, tirata = null, piena = 0;
    /* chi ha giorni evidenziati ha il tempo di quei giorni: la sua penna ne rida' un po', o lo riprende. tirata = [quale, quanto] */
    var vetri = function () { return di ? [] : bicchieri(0); }, coiGiorni = function (l, id) { return l.some(function (g) { return g.di[id]; }); };
    var inPenna = function (id) { return tirata && tirata.d === S.d && tirata.id === id ? tirata.m : dentroPenna(id); };
    var limiti = function (l, id) { var f = dentroPenna(id) - daGiorni(id), z = DAI.spazio(l, id); return [f + z[0], f + z[1]]; };
    var quanti = function () { return di ? { tot: dentroPenna(di), avanza: daDare(di) } : { tot: tempoTutto(), avanza: avanzo() + (tirata && tirata.d === S.d ? dentroPenna(tirata.id) - tirata.m : 0) }; };
    var tieniGiorni = function (l, id, m) { if (Math.abs(m - dentroPenna(id)) < 0.5) { tirata = null; return; } if (!salvaDai(0, DAI.allarga(l, id, m - dentroPenna(id) + daGiorni(id)))) tirata = null; };
    var penne = function () { var l = figli(di); return di ? l : l.slice().sort(function (a, b) { return (dentroPenna(b) > 0) - (dentroPenna(a) > 0); }); };
    foglio(function () {
        var q = quanti(), L = penne(), h = di ? 206 : 232, cap = di ? Math.max(60, q.tot) : Math.max(1800, Math.max.apply(null, [0].concat(L.map(dentroPenna))) * 1.35), n = S.n[di];
        var zero = Math.abs(q.avanza) < 30;
        var tit = di ? (zero || q.avanza <= 0 ? t('ink_di_zero', { n: n.nome }) : t('ink_di', { n: n.nome, h: ore(q.avanza) })) : zero ? t('ink_zero') : q.avanza < 0 ? t('ink_troppo', { h: ore(-q.avanza) }) : t('ink_resta', { h: ore(q.avanza) });
        var sub = piena ? t('dai_piena', { n: S.n[piena].nome, h: ore(inPenna(piena)) }) : di ? t('ink_di_sub', { n: n.nome, h: ore(q.tot) }) : zero ? t('ink_sub_zero', { h: ore(q.tot) }) : t(q.avanza < 0 ? 'ink_sub_troppo' : 'ink_sub');
        var pw = Math.max(46, Math.min(di ? 62 : 54, (Math.min(520, window.innerWidth) - (di ? 152 : 164) - 6 * (L.length - 1)) / Math.max(1, L.length)));
        var annulla = annullaQui('ink');
        return capo(tit, esc(sub), t('fatto'), 'x').replace('<button type="button" class="cl-lk" data-f="x"', function (b) { return (di ? '' : annulla) + b; }) + (di ? '' : barraRipete())
            + (di ? '' : tasto('fino', null, esc(t('fino', { d: dataLunga(S.d.fino) })) + ic('giu', 16), 'cl-lk mezzo'))
            + '<div class="cl-ripiano">' + (di ? '<button type="button" class="cl-bt" data-f="su" aria-label="' + esc(t('tutte_penne')) + '">' + pennaPiena(n.colore, q.tot, Math.max(cap, 1800), 96, 250, 27) + '<em style="color:' + nomeCol(n.colore) + '">' + esc(n.nome) + '</em><small>' + esc(t('da_dare', { h: ore(Math.max(0, q.avanza)) })) + '</small></button>'
                : '<button type="button" class="cl-bt" data-f="tempo">' + boccetta(Math.max(0, q.avanza), Math.max(60, q.tot) * 0.5, 108, 186, 28) + '<em>' + esc(t('tuo_tempo')) + '</em><small>' + esc(t('in_tutto', { h: ore(q.tot) })) + '</small></button>')
            + '<div class="cl-pp">' + L.map(function (id) { var x = S.n[id], r = inPenna(id), f = x.ore ? x.fatto : 0, rip = ripeteDentro(id, 1); return '<div class="cl-ip" data-p="' + id + '" role="slider" tabindex="0" aria-label="' + esc(x.nome) + '" aria-valuenow="' + Math.round(r / 60) + '" aria-valuetext="' + ore(r) + '" aria-valuemin="0">' + pennaPiena(x.colore, r, cap, pw, h, 15, 1, preso && preso.id === id, rip) + '<em style="color:' + nomeCol(x.colore) + ';max-width:' + pw + 'px">' + esc(x.nome) + '</em><small>' + (r && !resta(id) && daGiorni(id) >= 1 ? esc(futuriDi(id).length === 1 ? t('un_g') : t('n_g', { n: futuriDi(id).length })) : r && !resta(id) ? esc(t('ogni_di')) : r && rip >= 30 ? esc(t('di_cui_ogni', { h: ore(rip) })) : figli(id).length && r ? esc(t('sue_parti')) : f >= 30 ? esc(t('fatte', { h: ore(f) })) : '&nbsp;') + '</small></div>'; }).join('') + '</div></div>'
            + (di ? '<div class="cl-due">' + tasto('su', null, esc(t('tutte_penne')), 'cl-lk') + annulla + (L.length > 1 ? tasto('pari', null, esc(t('parti_uguali')), 'cl-lk') : '') + '</div>'
                : q.avanza < 30 ? '<div class="cl-voci">' + scelta('tempo', 'ora', t('piu_tempo'), t('piu_tempo_s')) + '</div>' : '');
    }, {
        x: chiudi, disfa: function () { tirata = null; piena = 0; disfa(); if (foglioAperto) foglioAperto.rifai(); }, su: function () { foglioInchiostro(padre(di)); }, tempo: function () { foglioOre(null, function () { foglioInchiostro(0); }); }, fino: foglioFino,
        pari: function () { var c = {}, L = figli(di), tot = dentroPenna(di), q = Math.floor(tot / L.length / 30) * 30; L.forEach(function (id, i) { riempi(id, i ? q : tot - q * (L.length - 1), c); }); foglioAperto.rifai(); salvaOre(c); }
    }, function (box) {
        var ripiano = box.querySelector('.cl-pp');
        ripiano.addEventListener('pointerdown', function (e) { var p = e.target.closest('.cl-ip'); if (!p || e.button) return; var id = +p.dataset.p, q = quanti(), h = di ? 206 : 232; preso = { id: id, x: e.clientX, y: e.clientY, r: dentroPenna(id), min: ripeteDentro(id, 1), max: dentroPenna(id) + Math.max(0, q.avanza), k: (di ? Math.max(60, q.tot) : Math.max(1800, Math.max.apply(null, penne().map(dentroPenna)) * 1.35)) / (h * 0.8), mosso: 0 }; var l = vetri(); if (coiGiorni(l, id)) { var z = limiti(l, id); preso.l = l; preso.min = z[0]; preso.max = z[1]; } cambi = {}; tieni_(e); });
        ripiano.addEventListener('keydown', function (e) {
            var p = e.target.closest('.cl-ip'), v = { ArrowUp: 60, ArrowDown: -60 }[e.key]; if (!p) return; var id = +p.dataset.p;
            if (e.key === 'Enter' && figli(id).length) { foglioInchiostro(id); return; } if (!v) return; e.preventDefault();
            var l = vetri(), fuoco = function () { var z = foglioAperto && foglioAperto.box.querySelector('[data-p="' + id + '"]'); if (z) z.focus(); };
            if (coiGiorni(l, id)) { var z_ = limiti(l, id), m = Math.max(z_[0], Math.min(z_[1], dentroPenna(id) + v)); piena = v > 0 && m < dentroPenna(id) + v ? id : 0; tirata = { d: S.d, id: id, m: m }; tieniGiorni(l, id, m); foglioAperto.rifai(); fuoco(); return; }
            var c = {}, r = dentroPenna(id) + v; if (r < 0 || (v > 0 && quanti().avanza <= 0)) return; riempi(id, r, c); foglioAperto.rifai(); salvaOre(c); fuoco();
        });
    }, { chiudendo: function () { gesto = null; } });
    gesto = {
        muovi: function (e) {
            if (!preso) return; var dy = preso.y - e.clientY, dx = Math.abs(e.clientX - preso.x);
            if (!preso.mosso) { if (dx > 10 && dx > Math.abs(dy)) { preso = null; return; } if (Math.abs(dy) < 6) return; preso.mosso = 1; }
            e.preventDefault();
            var vuole = preso.r + dy * preso.k, v = Math.max(preso.min, Math.min(Math.max(preso.max, preso.r), Math.round(vuole / 60) * 60));
            if (preso.l) {
                var oltre = vuole > preso.max + 20 ? preso.id : 0; if (v === inPenna(preso.id) && oltre === piena) return;
                if (oltre && !piena) buzz(14); else if (v % 300 === 0) buzz(4); piena = oltre; tirata = { d: S.d, id: preso.id, m: v }; foglioAperto.rifai(); return;
            }
            if (v !== dentroPenna(preso.id)) { riempi(preso.id, v, cambi); if (v % 300 === 0) buzz(4); foglioAperto.rifai(); }
        },
        lascia: function () { var p = preso; preso = null; if (!p) return; if (!p.mosso) { if (figli(p.id).length) foglioInchiostro(p.id); return; } if (p.l) { if (tirata) tieniGiorni(p.l, p.id, tirata.m); foglioAperto.rifai(); return; } foglioAperto.rifai(); salvaOre(cambi); }
    };
}
var gesto = null;
/* il foglio si ridisegna mentre si trascina: il dito resta agganciato al foglio, non al pezzo che sparisce */
function tieni_(e) { try { foglioAperto.box.setPointerCapture(e.pointerId); } catch (x) {} }
document.addEventListener('pointermove', function (e) { if (gesto) gesto.muovi(e); }, { passive: false });
['pointerup', 'pointercancel'].forEach(function (n) { document.addEventListener(n, function (e) { if (gesto) gesto.lascia(e); }); });
/* mentre si tira una penna il foglio non deve scorrere */
document.addEventListener('touchmove', function (e) { if (preso && preso.mosso) e.preventDefault(); }, { passive: false });

/* fino a quando si guarda l'inchiostro */
function foglioFino(torna) {
    torna = typeof torna === 'function' ? torna : function () { foglioInchiostro(0); };
    var fineMese = function (m) { return primo(m + 1) - 1; }, qui = meseDi(S.d.oggi), scelto = S.d.scelto ? S.d.fino : null;
    var metti = function (d) { salvaTempo(function (x) { x.until = d === null ? undefined : I(d); }); S.d.scelto = d !== null; if (d !== null) S.d.fino = d; torna(); };
    var riga = function (f, n, s, on, fl, v) { return '<button type="button" class="cl-voce" data-f="' + f + '"' + (v ? ' data-v="' + v + '"' : '') + ' aria-pressed="' + on + '">' + (fl ? '<span class="cl-bd' + (fl.f === 2 ? '' : ' gialla') + (fl.sola ? ' vuota' : '') + '">' + ic('flag', 19, 2.4) + '</span>' : '') + '<span class="c"><b>' + esc(n) + '</b><small>' + esc(s) + '</small></span>' + (on ? ic('ok', 18, 3) : '') + '</button>'; };
    var date = titoli(0), vicine = Object.keys(date).map(Number).filter(function (d) { return d > S.d.oggi; }).sort(function (a, b) { return a - b; }).slice(0, 5);   // le prossime date importanti
    foglio(function () { return capo(t('fino_t'), esc(t('fino_s')), t('indietro'), 'x') + '<div class="cl-voci">' + riga('au', t('fino_auto'), t('fino_auto_s'), scelto === null) + vicine.map(function (d) { return riga('dt', date[d].nome, dataLunga(d) + ', ' + fraQuanto(d), scelto === d, date[d], d); }).join('') + riga('m1', t('fino_mese'), dataLunga(fineMese(qui)), scelto === fineMese(qui)) + riga('m2', t('fino_mese2'), dataLunga(fineMese(qui + 1)), scelto === fineMese(qui + 1))
        + '<label class="cl-voce"><span class="c"><b>' + esc(t('fino_giorno')) + '</b><small>' + (scelto !== null ? esc(dataLunga(scelto)) : '&nbsp;') + '</small></span>' + ic('dx', 16) + '<input type="date" min="' + I(S.d.oggi) + '" value="' + I(S.d.fino) + '" aria-label="' + esc(t('fino_giorno')) + '"></label></div>'; },
    { x: torna, au: function () { metti(null); }, dt: function (v) { metti(+v); }, m1: function () { metti(fineMese(qui)); }, m2: function () { metti(fineMese(qui + 1)); } },
    function (box) { var i = box.querySelector('input'); apriSubito(i); i.addEventListener('change', function () { if (i.value && G(i.value) >= S.d.oggi) metti(G(i.value)); }); });
}

/* ---------------- il mio tempo ---------------- */
/* tutto il tempo com'e' scritto nel database, con una modifica */
function tempoScritto() { var x = S.d.tempo; return JSON.parse(JSON.stringify({ a: x.a, m: x.m, w: x.w, until: S.d.scelto ? I(S.d.fino) : undefined, r: Array.from(x.r).map(I), s: x.s })); }
var primaTempo = null, attesaTempo = null, mandaTempo = null;
function salvaTempo(cambia, aspetta, tipo) {
    if (!S.d.tempo.sql) { toast(t('sql')); return false; }
    var era = tempoScritto(), ora = tempoScritto(); cambia(ora);
    if (primaTempo === null) primaTempo = era;
    S.d.tempo.a = ora.a || null; S.d.tempo.m = ora.m; S.d.tempo.w = ora.w;
    S.giro++; clearTimeout(attesaTempo);   // una risposta partita prima di questa modifica non vale piu'
    mandaTempo = function () { clearTimeout(attesaTempo); mandaTempo = null; var p = primaTempo, torna = function () { return manda('tempo', { tempo: p }); }; primaTempo = null; torna.tipo = tipo; ricorda(torna); manda('tempo', { tempo: ora }); };
    attesaTempo = setTimeout(mandaTempo, aspetta || 0);
    return true;
}
/* ---------------- le mie ore libere ----------------
   Il mese in bicchieri: pallido = la settimana solita, acceso = un giorno cambiato. In un giorno si tira su e giu'; di lato, i giorni
   accanto prendono lo stesso. Un tocco: tornare al solito, il riposo. Tenendo premuto se ne scelgono piu' d'uno e si muovono insieme. */
/* quanto avrebbe un giorno con la settimana solita, senza quello cambiato a mano */
function solito(d) { return Math.max(0, settDi(d, 'w')[dow(d)] - (S.d.occ[d] || 0)); }
/* le ore libere da oggi in poi fra due giorni: di oggi, quello che resta */
function libere(a, b) { var n = 0; for (var d = Math.max(a, S.d.oggi); d <= b; d++) n += d === S.d.oggi ? Math.max(0, minDi(d) - fattiIl(d)) : minDi(d); return n; }
function hcorte(m) { var h = Math.floor(m / 60), r = m % 60; return !h ? r + 'm' : h + 'h' + (r ? (r < 10 ? '0' : '') + r : ''); }
function luna(z) { return '<svg aria-hidden="true" class="l" width="' + z + '" height="' + z + '" viewBox="0 0 24 24"><path d="' + LUNA + '"/></svg>'; }
/* i minuti cambiati a mano di piu' giorni, salvati insieme quando ci si ferma */
var inSospeso = null, attesaGiorni = null, inMano = false;   // inMano = il dito e' su un giorno: niente si ridisegna da solo
function metteGiorno(d, m) {
    var g = S.d.tempo.giorni, r = inSospeso = inSospeso || nuovoRiposo(); if (d < S.d.oggi) return;
    if (!(d in r.prima)) r.prima[d] = g[d] === undefined ? null : g[d];
    if (m !== null && m === solito(d) && !S.d.tempo.w[I(d - dow(d))]) m = null;   // come al solito: non e' piu' un giorno a parte
    r.dopo[d] = m; if (m === null) delete g[d]; else g[d] = m; S.giro++;
}
function salvaGiorni(aspetta) { clearTimeout(attesaGiorni); attesaGiorni = setTimeout(function () { var r = inSospeso; inSospeso = null; if (r) salvaRiposo(r, 'ore'); }, aspetta || 0); }

function foglioOre(mese, torna) {
    mese = Math.max(meseDi(S.d.oggi), mese === undefined || mese === null ? S.mese : mese);
    var scelti = null, menu = null, fuoco = null, T_ = null, date = titoli(S.radice), giorniM = function () { return [primo(mese), primo(mese + 1) - 1]; };
    var pieno = 360, misuraPieno = function () { pieno = 360; for (var d = primo(mese); d < primo(mese + 1); d++) pieno = Math.max(pieno, minDi(d)); };
    var alti = function () { return Math.round(Math.max(46, Math.min(71, (window.innerHeight * 0.92 - 318) / righeDi(mese) - 11))); };
    var sopra = function () {   // le ore del mese, e quanto avanza (o manca) in tutto
        var lf = avanzo(), g = giorniM(); return '<b>' + esc(t('ore_l', { h: ore(libere(g[0], g[1])) })) + '</b>' + (daFare() ? ', <span' + (lf < 0 ? ' class="no"' : '') + '>' + esc(t(lf < 0 ? 'ore_troppe' : 'ore_avanza', { h: ore(Math.abs(lf)) })) + '</span>' : '');
    };
    var nGiorni = function (n) { return n === 1 ? t('un_g') : t('n_g', { n: n }); };
    var quanteScelte = function () { var n = 0; scelti.forEach(function (d) { n += minDi(d); }); return n; };
    var classi = function (d) { var m = minDi(d); return 'cl-bg' + (d < S.d.oggi ? ' via' : '') + (!m ? ' z' : m !== solito(d) ? ' suo' : '') + (d === S.d.oggi ? ' oggi' : '') + (scelti && scelti.has(d) || menu === d || T_ && T_.tipo === 'tira' && d === T_.d ? ' preso' : '') + (livello(d) > alti() - 7 ? ' colma' : ''); };
    var dentro = function (d) { var m = minDi(d); return m ? '<em>' + hcorte(m) + '</em>' : luna(15); };
    var livello = function (d) { var m = minDi(d); return !m ? 0 : Math.max(21, Math.round(Math.min(1, m / pieno) * alti())); };   // mai piu' bassa delle ore scritte dentro
    var acceso = function () { if (!S.d.tempo.sql) return false; return !!S.d.tempo.m[I(primo(mese)).slice(0, 7)]; };
    /* quanto manca alla prossima data: aiuta a decidere */
    var versoData = function (d) { for (var x = d; x < d + 120; x++) if (date[x]) return x === d ? t('ore_e_il', { n: date[x].nome }) : t(x - d === 1 ? 'ore_un_g' : 'ore_n_g', { n: x - d, x: date[x].nome }); return maiu(scritta(d, { weekday: 'long' })); };
    var barra = function () {
        if (!scelti) {
            var a = settDi(primo(mese), 'w'), mx = Math.max.apply(null, a.concat([1]));
            return '<button type="button" class="cl-sol" data-f="sett"><svg aria-hidden="true" width="66" height="24">' + a.map(function (m, i) { var h = m ? Math.max(5, m / mx * 22) : 3; return '<rect class="' + (m ? '' : 'z') + '" x="' + i * 9.5 + '" y="' + (24 - h).toFixed(1) + '" width="7" height="' + h.toFixed(1) + '" rx="' + (m ? 2.5 : 1.5) + '"/>'; }).join('') + '</svg><b>' + esc(acceso() ? t('sett_di', { m: nomeMese(mese) }) : t('mia_sett')) + '</b><span>' + hm(a.reduce(function (x, y) { return x + y; }, 0)) + '</span>' + ic('dx', 16, 2.4) + '</button>';
        }
        return '<div class="cl-sol scelte">' + '<button type="button" class="cl-pm" data-f="basta" aria-label="' + esc(t('annulla')) + '">' + ic('x', 16, 2.6) + '</button><p aria-live="polite"><b>' + esc(nGiorni(scelti.size)) + '</b><small>' + hm(quanteScelte()) + '</small></p>'
            + '<button type="button" class="cl-pm" data-f="solite" aria-label="' + esc(t('torna_solito')) + '">' + ic('disfa', 17, 2.4) + '</button><button type="button" class="cl-pm" data-f="libere" aria-label="' + esc(t('giorno_libero')) + '">' + luna(17) + '</button>'
            + tasto('menoT', null, ic('meno', 17, 2.6), 'cl-pm').replace('>', ' aria-label="' + esc(t('meno')) + '">') + tasto('piuT', null, ic('piu', 17, 2.6), 'cl-pm').replace('>', ' aria-label="' + esc(t('piu')) + '">') + '</div>';
    };
    var fumetto = function () {   // sopra il giorno che si sta tirando
        if (!T_ || T_.tipo !== 'tira' && T_.tipo !== 'insieme') return '';
        var d = T_.d, i = d - primo(mese) + dow(primo(mese)), c = i % 7, r = Math.floor(i / 7), n = T_.tipo === 'insieme' ? scelti.size : 1;
        return '<div class="cl-bolla" style="top:' + (r * (alti() + 11) - 10) + 'px;left:clamp(74px,' + ((c + 0.5) / 7 * 100).toFixed(2) + '%,calc(100% - 74px))"><b>' + (minDi(d) ? hm(minDi(d)) : esc(t('giorno_libero'))) + '</b><small>' + esc(n > 1 ? nGiorni(n) + ', ' + hm(T_.tipo === 'insieme' ? quanteScelte() : minDi(d)) : versoData(d)) + '</small></div>';
    };
    var opzioni = function () {
        if (menu === null) return '';
        var d = menu, i = d - primo(mese) + dow(primo(mese)), c = i % 7, r = Math.floor(i / 7), giu = r < righeDi(mese) - 2, m = minDi(d), s = solito(d), pc = ((c + 0.5) / 7 * 100).toFixed(2) + '%';
        return '<i class="cl-punta" style="left:' + pc + ';' + (giu ? 'top:' + ((r + 1) * (alti() + 11) - 4) : 'bottom:' + ((righeDi(mese) - r) * (alti() + 11) - 4)) + 'px"></i><div class="cl-opz" role="menu" style="' + (giu ? 'top:' + ((r + 1) * (alti() + 11) + 2) : 'bottom:' + ((righeDi(mese) - r) * (alti() + 11) + 2)) + 'px;left:clamp(0px,calc(' + pc + ' - 105px),calc(100% - 210px))">'
            + (m !== s ? '<button type="button" role="menuitem" data-f="torna">' + ic('disfa', 17, 2.4) + esc(s ? t('torna_a', { n: hm(s) }) : t('torna_solito')) + '</button>' : '') + (m ? '<button type="button" role="menuitem" data-f="ripo">' + luna(17) + esc(t('giorno_libero')) + '</button>' : '')
            + '<button type="button" role="menuitem" data-f="altri">' + ic('ok', 17, 2.8) + esc(t('scegli_altri')) + '</button></div>';
    };
    misuraPieno();
    foglio(function () {
        var off = dow(primo(mese)), fl = bandierine(S.radice), h = alti(), oggiM = meseDi(S.d.oggi);
        var celle = ''; for (var d = primo(mese); d < primo(mese + 1); d++) celle += '<div class="' + classi(d) + '" data-d="' + d + '"' + (d === primo(mese) ? ' style="grid-column:' + (off + 1) + '"' : '') + (d < S.d.oggi ? '' : ' role="slider" tabindex="0" aria-label="' + esc(maiu(scritta(d, { weekday: 'long', day: 'numeric' }))) + '" aria-valuemin="0" aria-valuemax="960" aria-valuenow="' + minDi(d) + '" aria-valuetext="' + (minDi(d) ? hm(minDi(d)) : esc(t('riposo'))) + '"') + '><span class="v"><i style="height:' + livello(d) + 'px"></i></span><b>' + D(d).getUTCDate() + '</b><span class="q">' + dentro(d) + '</span>' + (fl[d] ? '<span class="cl-fl' + (Math.abs(fl[d]) === 2 ? '' : ' gialla') + (fl[d] < 0 ? ' vuota' : '') + '">' + ic('flag', 11, 2.8) + '</span>' : '') + '</div>';
        return '<div class="cl-h"><div class="cl-om"><h3>' + esc(nomeMese(mese)) + (Math.floor(mese / 12) !== D(S.d.oggi).getUTCFullYear() ? ' <small>' + Math.floor(mese / 12) + '</small>' : '') + '</h3><button type="button" class="cl-fr" data-f="sx" aria-label="' + esc(t('prima')) + '"' + (mese <= oggiM ? ' disabled' : '') + '>' + ic('sx', 18, 2.6) + '</button><button type="button" class="cl-fr" data-f="dx" aria-label="' + esc(t('dopo')) + '">' + ic('dx', 18, 2.6) + '</button></div>' + annullaQui('ore', inSospeso || mandaTempo) + tasto('x', null, esc(t('fatto')), 'cl-lk') + '</div>'
            + '<p class="cl-ol">' + sopra() + '</p><div class="cl-ob">' + barra() + '</div>'
            + '<div class="cl-og">' + [0, 1, 2, 3, 4, 5, 6].map(function (i) { return '<button type="button" data-f="col" data-v="' + i + '" aria-label="' + esc(t('tutti_i', { d: nomeGiorno(i, 1) })) + '">' + esc(nomeGiorno(i)) + '</button>'; }).join('') + '</div>'
            + '<div class="cl-bicc" style="--h:' + h + 'px">' + celle + '<div class="cl-sopra">' + fumetto() + opzioni() + '</div></div><p class="cl-oh">' + esc(t(scelti ? 'ore_aiuto2' : 'ore_aiuto')) + '</p>';
    }, {
        x: function () { (torna || chiudi)(); }, sx: function () { mese--; cambiaMese(); },
        disfa: function () { if (mandaTempo) mandaTempo(); if (inSospeso) { clearTimeout(attesaGiorni); var r = inSospeso; inSospeso = null; salvaRiposo(r, 'ore'); } menu = null; disfa(); misuraPieno(); foglioAperto.rifai(); }, dx: function () { mese++; cambiaMese(); },
        sett: function () { menu = null; foglioSettimana(mese, function () { misuraPieno(); foglioAperto.rifai(); }); },
        torna: function () { var d = menu; menu = null; metteGiorno(d, S.d.tempo.w[I(d - dow(d))] ? solito(d) : null); salvaGiorni(); buzz(); aggiorna(); },
        ripo: function () { var d = menu; menu = null; metteGiorno(d, 0); salvaGiorni(); buzz(); aggiorna(); },
        altri: function () { scelti = new Set([menu]); menu = null; buzz(); aggiorna(); },
        basta: function () { scelti = null; aggiorna(); },
        col: function (v) { var l = [], d; for (d = primo(mese); d < primo(mese + 1); d++) if (d >= S.d.oggi && dow(d) === +v) l.push(d); if (!l.length) return; menu = null; scelti = scelti || new Set(); var tutti = l.every(function (x) { return scelti.has(x); }); l.forEach(function (x) { if (tutti) scelti.delete(x); else scelti.add(x); }); if (!scelti.size) scelti = null; buzz(); aggiorna(); },
        piuT: function () { passoTutti(30); }, menoT: function () { passoTutti(-30); },
        solite: function () { tutti_(function (d) { return S.d.tempo.w[I(d - dow(d))] ? solito(d) : null; }); }, libere: function () { tutti_(function () { return 0; }); }
    }, function (box) {
        box.classList.add('ore');
        var g = box.querySelector('.cl-bicc'), f = fuoco !== null && document.activeElement === document.body && (menu !== null ? g.querySelector('.cl-opz button') : g.querySelector('[data-d="' + fuoco + '"]')); if (f) f.focus({ preventScroll: true });   // rifatto dopo una risposta: con la tastiera si resta li'
        g.addEventListener('pointerdown', giu_); g.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        g.addEventListener('keydown', function (e) {
            var c = e.target.closest('[data-d]'), v = { ArrowUp: 30, ArrowDown: -30 }[e.key], lato = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!c || !(v || lato || e.key === 'Enter' || e.key === ' ')) return; e.preventDefault(); var d = fuoco = +c.dataset.d;
            if (lato) { var n = g.querySelector('[data-d="' + (d + lato) + '"][tabindex]'); if (n) { n.focus(); fuoco = d + lato; } return; }
            if (!v) { if (scelti) scambia(d); else menu = menu === d ? null : d; aggiorna(); var p = menu !== null && g.querySelector('.cl-opz button'); if (p) p.focus(); return; }
            if (scelti && scelti.has(d)) passoTutti(v); else { metteGiorno(d, limita(minDi(d) + v)); misuraPieno(); salvaGiorni(700); aggiorna(); }
        });
    }, { chiudendo: function () { gesto = null; if (inSospeso) salvaGiorni(); if (T_) clearTimeout(T_.tieni); T_ = null; inMano = false; foglioAperto && foglioAperto.box.classList.remove('ore'); } });
    var limita = function (m) { return Math.max(0, Math.min(960, m)); };
    var cambiaMese = function () { scelti = null; menu = null; misuraPieno(); foglioAperto.rifai(); };
    var scambia = function (d) { if (scelti.has(d)) scelti.delete(d); else scelti.add(d); if (!scelti.size) scelti = null; };
    var tutti_ = function (f, aspetta) { scelti.forEach(function (d) { metteGiorno(d, f(d)); }); misuraPieno(); salvaGiorni(aspetta); buzz(); aggiorna(); };
    var passoTutti = function (v) { tutti_(function (d) { var m = minDi(d); return limita(v > 0 ? Math.floor(m / 30) * 30 + 30 : Math.ceil(m / 30) * 30 - 30); }, 700); };
    /* si aggiorna quello che c'e', senza rifare: cosi' l'acqua sale e scende */
    function aggiorna() {
        var box = foglioAperto && foglioAperto.box, g = box && box.querySelector('.cl-bicc'); if (!g) return;
        box.querySelector('.cl-ann').outerHTML = annullaQui('ore', inSospeso || mandaTempo);
        box.querySelector('.cl-ol').innerHTML = sopra(); box.querySelector('.cl-ob').innerHTML = barra(); box.querySelector('.cl-oh').textContent = t(scelti ? 'ore_aiuto2' : 'ore_aiuto'); g.querySelector('.cl-sopra').innerHTML = fumetto() + opzioni();
        g.querySelectorAll('[data-d]').forEach(function (c) { var d = +c.dataset.d, m = minDi(d); c.className = classi(d); c.querySelector('i').style.height = livello(d) + 'px'; var q = c.querySelector('.q'), x = dentro(d); if (q.innerHTML !== x) q.innerHTML = x; if (d >= S.d.oggi) { c.setAttribute('aria-valuenow', m); c.setAttribute('aria-valuetext', m ? hm(m) : t('riposo')); } });
    }
    var sotto = function (x, y) { var e = document.elementFromPoint(x, y), c = e && e.closest('.cl-bicc [data-d]'); return c && +c.dataset.d >= S.d.oggi ? +c.dataset.d : null; };
    function giu_(e) {
        if (e.button || e.target.closest('.cl-opz')) return; fuoco = null;
        var c = e.target.closest('[data-d]'), d = c ? +c.dataset.d : null; if (menu !== null && menu !== d) { menu = null; aggiorna(); if (!scelti) { return; } }
        if (d === null || d < S.d.oggi) return;
        if (T_) { clearTimeout(T_.tieni); T_ = null; inMano = false; return; }   // un secondo dito: niente
        T_ = { d: d, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, era: {}, base: minDi(d), k: pieno / alti(), id: e.pointerId, tipo: '' }; inMano = true;
        T_.tieni = setTimeout(function () { if (!T_ || T_.tipo) return; T_.tipo = 'scegli'; T_.tenuto = 1; menu = null; scelti = scelti || new Set(); scelti.add(d); buzz(14); aggiorna(); }, 420);
        tieni_(e);
    }
    gesto = {
        muovi: function (e) {
            if (!T_ || e.pointerId !== T_.id) return; var dx = e.clientX - T_.x, dy = e.clientY - T_.y, v, d;
            if (!T_.tipo) {
                if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return; clearTimeout(T_.tieni); menu = null;
                T_.tipo = scelti ? (scelti.has(T_.d) && Math.abs(dy) > Math.abs(dx) ? 'insieme' : 'scegli') : 'tira';
                T_.y = e.clientY; if (T_.tipo === 'insieme') scelti.forEach(function (x) { T_.era[x] = minDi(x); });
                if (T_.tipo === 'scegli') scelti.add(T_.d);
            }
            e.preventDefault();
            if (T_.tipo === 'scegli') {   // i giorni su cui passa il dito, anche se va veloce
                var n = Math.max(1, Math.ceil(Math.hypot(e.clientX - T_.px, e.clientY - T_.py) / 16)), prima = scelti.size;
                for (var i = 1; i <= n; i++) { d = sotto(T_.px + (e.clientX - T_.px) * i / n, T_.py + (e.clientY - T_.py) * i / n); if (d !== null) scelti.add(d); }
                T_.px = e.clientX; T_.py = e.clientY; if (scelti.size !== prima || T_.nuovo === undefined) { T_.nuovo = 1; buzz(5); aggiorna(); } return;
            }
            var delta = Math.round((T_.y - e.clientY) * T_.k / 30) * 30;
            if (T_.tipo === 'insieme') { if (delta === T_.delta) return; T_.delta = delta; scelti.forEach(function (x) { metteGiorno(x, limita(T_.era[x] + delta)); }); buzz(4); aggiorna(); return; }
            /* tira: su e giu', solo il giorno da cui e' partito, dovunque vada il dito. Per piu' giorni prima si scelgono */
            d = T_.d; v = limita(Math.round((T_.base + (T_.y - e.clientY) * T_.k) / 30) * 30); if (v === T_.v) return; T_.v = v;
            metteGiorno(d, v); buzz(4); aggiorna();
        },
        lascia: function (e) {
            var p = T_; if (!p || e.pointerId !== p.id) return; T_ = null; inMano = false; clearTimeout(p.tieni);
            if (!p.tipo) { if (e.type === 'pointercancel') return; if (scelti) scambia(p.d); else menu = menu === p.d ? null : p.d; buzz(5); }
            else if (p.tipo !== 'scegli') { misuraPieno(); salvaGiorni(); }
            aggiorna();
        }
    };
}
/* La settimana solita, sopra il mese: vale sempre, o solo per quel mese. Riempie i giorni che non si toccano. */
function foglioSettimana(mese, dopo) {
    var ch = I(primo(mese)).slice(0, 7), modo = S.d.tempo.m[ch] ? 'm' : 'a', tira = null, pieno = 360, prima = document.activeElement;
    var sempre = function () { return S.d.tempo.a || sempreDiPrima(); }, sett = function () { return modo === 'm' && S.d.tempo.m[ch] || sempre(); };
    var metti = function (l, aspetta) { return salvaTempo(function (x) { if (modo === 'a') x.a = l; else if (l) x.m[ch] = l; else delete x.m[ch]; }, aspetta, 'ore'); };
    var misura_ = function () { pieno = Math.max(360, Math.max.apply(null, sett())); };
    var ov = document.createElement('div'); ov.className = 'cl-ov'; ov.setAttribute('data-sb-popup', ''); document.body.appendChild(ov);
    var tot = function () { return esc(t('riempie', { h: hm(sett().reduce(function (a, b) { return a + b; }, 0)) })); };
    var qui = function (m) { return m ? hm(m) : luna(16); };
    var fondo = function () { return modo === 'a' ? tasto('media', null, esc(t('mia_media')), 'cl-lk') : S.d.tempo.m[ch] ? tasto('come', null, esc(t('come_sempre')), 'cl-lk') : ''; };
    var disegna_ = function () {
        ov.innerHTML = '<div class="cl-foglio" role="dialog" aria-modal="true"><span class="cl-presa" aria-hidden="true"></span><div class="cl-c">' + capo(modo === 'm' ? t('sett_di', { m: nomeMese(mese) }) : t('mia_sett'), tot(), t('fatto'), 'x')
            + '<div class="cl-seg">' + [['a', t('sempre')], ['m', t('solo_m', { m: nomeMese(mese) })]].map(function (x) { return '<button type="button" data-f="modo" data-v="' + x[0] + '" aria-pressed="' + (x[0] === modo) + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>'
            + '<div class="cl-sb">' + sett().map(function (m, i) { return '<div data-i="' + i + '" class="' + (m ? '' : 'z') + '" role="slider" tabindex="0" aria-label="' + esc(nomeGiorno(i, 1)) + '" aria-valuemin="0" aria-valuemax="960" aria-valuenow="' + m + '" aria-valuetext="' + (m ? hm(m) : esc(t('riposo'))) + '"><b>' + (m ? hcorte(m) : '&nbsp;') + '</b><span class="v"><i style="height:' + (m / pieno * 100).toFixed(1) + '%"></i>' + luna(17) + '</span><small>' + esc(nomeGiorno(i)) + '</small></div>'; }).join('') + '</div><div class="cl-sf">' + fondo() + '</div></div></div>';
    };
    var aggiorna_ = function () {
        var l = sett(); ov.querySelectorAll('[data-i]').forEach(function (c) { var m = l[+c.dataset.i]; c.className = m ? '' : 'z'; c.querySelector('i').style.height = Math.min(100, m / pieno * 100).toFixed(1) + '%'; c.querySelector('b').innerHTML = m ? hcorte(m) : '&nbsp;'; c.setAttribute('aria-valuenow', m); c.setAttribute('aria-valuetext', m ? hm(m) : t('riposo')); });
        ov.querySelector('.cl-h p').innerHTML = tot(); ov.querySelector('.cl-sf').innerHTML = fondo();
    };
    var cambia = function (i, v, aspetta) { var l = sett().slice(); v = Math.max(0, Math.min(960, v)); if (l[i] === v) return; l[i] = v; if (metti(l, aspetta)) { buzz(4); aggiorna_(); } };
    var via = function () { document.removeEventListener('keydown', tasti, true); ov.classList.remove('su'); setTimeout(function () { ov.remove(); }, 320); if (prima && prima.isConnected) prima.focus({ preventScroll: true }); if (foglioAperto) dopo(); };
    var tasti = function (e) {
        if (e.key === 'Escape') { e.stopImmediatePropagation(); via(); return; }
        var c = e.target.closest && e.target.closest('.cl-sb [data-i]'), v = { ArrowUp: 15, ArrowRight: 15, ArrowDown: -15, ArrowLeft: -15 }[e.key]; if (!c || !v || !ov.contains(c)) return; e.preventDefault(); cambia(+c.dataset.i, sett()[+c.dataset.i] + v, 600); misura_(); aggiorna_();
    };
    var AZ = { x: via, modo: function (v) { modo = v; misura_(); disegna_(); }, come: function () { if (metti(null)) { buzz(); modo = 'a'; misura_(); disegna_(); } },
        media: function () { var x = S.d.tempo.media; if (metti([0, 1, 2, 3, 4, 5, 6].map(function (i) { return Math.round((i < 5 ? x[0] : x[1]) / 15) * 15; }))) { buzz(); misura_(); aggiorna_(); } } };
    ov.addEventListener('click', function (e) { if (e.target === ov) { via(); return; } var b = e.target.closest('[data-f]'); if (b && AZ[b.dataset.f]) AZ[b.dataset.f](b.dataset.v); });
    ov.addEventListener('pointerdown', function (e) { var c = e.target.closest('.cl-sb [data-i]'); if (!c || e.button) return; tira = { i: +c.dataset.i, y: e.clientY, m: sett()[+c.dataset.i], k: pieno / c.querySelector('.v').clientHeight, id: e.pointerId }; try { ov.setPointerCapture(e.pointerId); } catch (x) {} });
    ov.addEventListener('pointermove', function (e) { if (!tira || e.pointerId !== tira.id) return; var dy = tira.y - e.clientY; if (!tira.mosso && Math.abs(dy) < 5) return; tira.mosso = 1; cambia(tira.i, Math.round((tira.m + dy * tira.k) / 15) * 15, 600); });
    ['pointerup', 'pointercancel'].forEach(function (n) { ov.addEventListener(n, function () { if (tira && tira.mosso) { misura_(); aggiorna_(); } tira = null; }); });
    document.addEventListener('keydown', tasti, true); misura_(); disegna_(); requestAnimationFrame(function () { requestAnimationFrame(function () { ov.classList.add('su'); }); });
}

/* «Cosa viene dopo»: le parti evidenziate, in ordine, da oggi. Ogni passo = i giorni vicini di una parte (una pausa di piu' di una settimana
   ne comincia un altro): quanto resta, quanto al giorno, quanto e' gia' fatto. (nextSteps nell'app) */
function passi() {
    var di = {}, giorni = function (id) { return di[id] || (di[id] = new Set(Array.from(dip(id)).filter(function (d) { return !riposa(d); }))); }, miei = {}, su = S.radice ? [S.radice] : radici(), out = [];
    su.forEach(function (id) { giorni(id).forEach(function (d) { foglieIl(id, d, giorni).forEach(function (x) { (miei[x] = miei[x] || []).push(d); }); }); });
    Object.keys(miei).forEach(function (k) {
        var id = +k, l = miei[k].sort(function (a, b) { return a - b; }), g = [];
        var chiudi_ = function () {
            var poi = g.filter(function (d) { return d >= S.d.oggi; }); if (!poi.length) return;
            var x = { id: id, da: poi[0], a: poi[poi.length - 1], n: poi.length, fatto: 0, resta: 0, riposi: 0 };
            for (var d = g[0]; d <= S.d.oggi; d++) x.fatto += fattoIl(id, d);
            poi.forEach(function (d) { x.resta += Math.max(0, oreIl(id, d) - (d === S.d.oggi ? fattoIl(id, d) : 0)); });
            for (d = x.da; d <= x.a; d++) if (riposa(d)) x.riposi++;
            out.push(x);
        };
        l.forEach(function (d) { if (g.length && d - g[g.length - 1] > 7) { chiudi_(); g = []; } g.push(d); }); chiudi_();
    });
    return out;
}
/* le date con una bandierina fra due giorni: gli impegni importanti, le scadenze e gli obiettivi dei progetti. Una gia' cominciata sta
   sul primo giorno. (datesIn nell'app) */
function dateFra(da, a) {
    var mie = S.radice ? new Set(ramo(S.radice)) : null, out = [];
    S.d.eventi.forEach(function (e) { if ((!mie || mie.has(e.p)) && e.a >= da && e.da <= a) out.push({ d: Math.max(e.da, da), nome: e.nome, f: e.alta ? 2 : 1, p: S.n[e.p] ? e.p : 0, sola: senzaP(e) && e.a >= S.d.oggi, apri: 'ev', v: e.id }); });
    S.d.nodi.forEach(function (n) { if (!mie || mie.has(n.id)) ['due', 'target'].forEach(function (c) { if (n[c] !== null && n[c] >= da && n[c] <= a) out.push({ d: n[c], nome: n.nome, f: c === 'due' ? 2 : 1, p: n.id, apri: 'sc', v: n.id + '|' + c }); }); });
    return out.sort(function (a, b) { return a.d - b.d; });
}
function dateInArrivo() { return dateFra(S.d.oggi, Infinity).slice(0, 8); }
/* le bandiere di una settimana, sotto ai loro giorni: una data si apre, se sono di piu' si apre il giorno. (weekFlags nell'app) */
function bandiereSett(lun, w) {
    var l = dateFra(lun, lun + 6); if (!l.length) return '';
    return '<div class="cl-sf">' + [0, 1, 2, 3, 4, 5, 6].map(function (i) {
        var q = l.filter(function (x) { return x.d === lun + i; }).sort(function (a, b) { return b.f - a.f || !!b.sola - !!a.sola; }), x = q[0]; if (!x) return '<i></i>';
        return '<button type="button" data-f="' + (q.length > 1 ? 'giorno' : x.apri === 'ev' ? 'ev' : 'pr') + '" data-v="' + (q.length > 1 ? x.d : x.v) + '" aria-label="' + esc(q.map(function (y) { return y.nome; }).join(', ') + ', ' + dataLunga(x.d)) + '">' + bandiera({ f: x.f, nome: x.nome, sola: x.sola, n: q.length }, 0, 0, Math.min(w, 62)) + '</button>';
    }).join('') + '</div>';
}
/* «4 to 11 Jan», «11 and 12 Jan», «now, until 3 Jan» */
function quandoPasso(x) {
    var corta = function (d) { return scritta(d, { day: 'numeric', month: 'short' }).replace('.', ''); }, solo = meseDi(x.da) === meseDi(x.a) ? String(D(x.da).getUTCDate()) : corta(x.da);
    if (x.da === S.d.oggi) return x.a === x.da ? t('pan_oggi') : t('pan_ora', { d: corta(x.a) });
    return x.a === x.da ? corta(x.a) : x.a === x.da + 1 ? t('pan_e', { a: solo, b: corta(x.a) }) : t('pan_dal', { a: solo, b: corta(x.a) }) + (x.n < x.a - x.da + 1 - x.riposi ? ', ' + t('n_g', { n: x.n }) : '');
}
/* Come si segue il piano, fino a ieri: oggi non e' finito. quanti = 7, 30, o 90 = di solito, un giorno della settimana per volta.
   (followOf nell'app) */
function segue(quanti) {
    var tutti = [], altri = {}, somma = function (l) { return l.reduce(function (a, p) { return a + p[1]; }, 0); };
    for (var d = S.d.oggi - quanti; d < S.d.oggi; d++) { var x = fattoDi(d); tutti.push({ d: d, c: somma(x.chiesti), f: somma(x.suoi), x: somma(x.altri) }); x.altri.forEach(function (p) { altri[p[0]] = (altri[p[0]] || 0) + p[1]; }); }
    var con = tutti.filter(function (g) { return g.c >= 1; }), tot = function (l, k) { return l.reduce(function (a, g) { return a + g[k]; }, 0); }, c = tot(con, 'c'), f = tot(con, 'f');
    return {
        giorni: quanti === 90 ? [0, 1, 2, 3, 4, 5, 6].map(function (i) { var l = con.filter(function (g) { return dow(g.d) === i; }), n = l.length || 1; return { d: i, c: tot(l, 'c') / n, f: tot(l, 'f') / n, x: tot(l, 'x') / n }; }) : tutti,
        con: con.length, pieni: con.filter(tuttoFatto).length, q: c ? f / c : 0, c: con.length ? c / con.length : 0, f: con.length ? f / con.length : 0,
        altri: Object.keys(altri).map(function (k) { return [+k, altri[k]]; }).sort(function (a, b) { return b[1] - a[1]; }), x: tot(tutti, 'x')
    };
}
function tuttoFatto(g) { return g.f >= g.c * 0.95; }
/* Di ogni giorno una linea: il trattino e' il piano, il pallino quello che si e' fatto, verde se tutto, arancione se meno; fra i due si vede
   di quanto. fuori = sopra al pallino anche il tempo non previsto. (Graph nell'app) */
function grafico(gg, W, fuori) {
    var A = 150, L = W - 26, col = L / gg.length, max = Math.max.apply(null, [120].concat(gg.map(function (g) { return Math.max(g.c, g.f + (fuori ? g.x : 0)); }))), passo = max > 480 ? 180 : max > 240 ? 120 : 60, fitto = gg.length > 7, sp = fitto ? 2.6 : 5, tr = fitto ? col * 0.38 : 13;
    var n = function (v) { return v.toFixed(1); }, y = function (m) { return A - m / max * (A - 10); }, h = '', segni_ = [];
    for (var m = passo; m <= max; m += passo) segni_.push(m);
    segni_.forEach(function (m) { h += '<path class="g" d="M0 ' + n(y(m)) + 'H' + n(L) + '"/>' + (segni_.length > 3 && m / passo % 2 ? '' : '<text x="' + W + '" y="' + n(y(m) + 4) + '" text-anchor="end">' + m / 60 + 'h</text>'); });
    h += '<path class="b" d="M0 ' + A + 'H' + n(L) + '"/>';
    gg.forEach(function (g, i) {
        var x = (i + 0.5) * col, k = tuttoFatto(g) ? 'piu' : 'meno', base = g.c < 1 ? 0 : g.f;
        if (g.c >= 1) h += '<path class="s" stroke-width="' + sp + '" d="M' + n(x) + ' ' + A + 'V' + n(y(Math.min(g.c, g.f))) + '"/>';
        if (fuori && g.x >= 5) h += '<path class="x" stroke-width="' + sp + '" d="M' + n(x) + ' ' + n(y(base)) + 'V' + n(y(base + g.x)) + '"/>';
        if (g.c >= 1) h += '<path class="l ' + k + '" stroke-width="' + sp + '" d="M' + n(x) + ' ' + n(y(g.c)) + 'V' + n(y(g.f)) + '"/><path class="p" stroke-width="' + (fitto ? 2 : 3) + '" d="M' + n(x - tr) + ' ' + n(y(g.c)) + 'h' + n(tr * 2) + '"/><circle class="' + k + '" stroke-width="' + (fitto ? 1.2 : 2.5) + '" cx="' + n(x) + '" cy="' + n(y(g.f)) + '" r="' + (fitto ? 3.7 : 8) + '"/>';
    });
    return '<svg width="' + W + '" height="' + (A + 26) + '" aria-hidden="true">' + h + gg.map(function (g, i) { return gg.length > 7 && i % 7 !== 1 ? '' : '<text class="n" x="' + n((i + 0.5) * col) + '" y="' + (A + 21) + '" text-anchor="middle">' + esc(gg.length > 7 ? scritta(g.d, { day: 'numeric', month: 'short' }).replace('.', '') : nomeGiorno(g.d > 6 ? dow(g.d) : g.d)) + '</text>'; }).join('') + '</svg>';
}
/* la parte della panoramica che dice come si segue il piano. (FollowPlan nell'app) */
var seguiQuanti = 7;
function seguiPiano(W) {
    var qualcuno = false, solo = leggi('segui') !== '1'; for (var d = S.d.oggi - 90; d < S.d.oggi && !qualcuno; d++) qualcuno = fattoDi(d).chiesti.length > 0;
    var h = '<section class="cl-segui"><h4>' + esc(t('segui_t')) + '</h4>'; if (!qualcuno) return h + '<p>' + esc(t('segui_vuoto')) + '</p></section>';
    var x = segue(seguiQuanti), arr = function (m) { return hm(Math.round(m / 5) * 5); }, sotto = x.con - x.pieni, q = x.q, nomi = x.altri.map(function (a) { return S.n[a[0]].nome; });
    h += '<div class="cl-seg">' + [7, 30, 90].map(function (k) { return '<button type="button" data-f="segui" data-v="' + k + '" aria-pressed="' + (k === seguiQuanti) + '">' + esc(t('segui_' + k)) + '</button>'; }).join('') + '</div>';
    h += x.con ? '<b class="d">' + esc(t(seguiQuanti === 90 ? 'segui_pc_s' : 'segui_pc', { n: Math.round(q * 100) })) + '</b><p>' + esc(!sotto ? t('segui_tutti') : !x.pieni ? t('segui_nessuno') : t('segui_gg', { a: x.pieni === 1 ? t('un_g') : t('n_g', { n: x.pieni }), b: sotto })) + '</p>' : '<p class="v">' + esc(t('segui_niente')) + '</p>';
    if (x.con || x.x && !solo) h += '<div class="gr" role="img" aria-label="' + esc(x.giorni.filter(function (g) { return g.c >= 1; }).map(function (g) { return t('segui_giorno', { x: seguiQuanti === 90 ? nomeGiorno(g.d, 1) : dataLunga(g.d), a: arr(g.c), b: arr(g.f) }); }).join('. ')) + '">' + grafico(x.giorni, W, !solo) + '</div><div class="lg">' + ['previsto', 'piu', 'meno'].concat(solo ? [] : ['fuori']).map(function (k) { return '<span><i class="' + k + '"></i>' + esc(t('segui_' + k)) + '</span>'; }).join('') + '</div>';
    if (x.con) {
        var dove = Math.max(0.04, Math.min(0.96, q >= 1 ? 0.5 - (q - 1) * 1.1 : 0.5 + (1 - q) * 0.9)), v = q < 0.6 ? 1 : q < 0.9 ? 2 : q <= 1.1 ? 3 : q <= 1.35 ? 4 : 5;
        h += '<div class="bi" aria-hidden="true"><i style="left:' + Math.max(11, Math.min(W - 11, dove * W)).toFixed(1) + 'px"></i></div><div class="bn"><span>' + esc(t('segui_poco')) + '</span><span>' + esc(t('segui_giusto')) + '</span><span>' + esc(t('segui_troppo')) + '</span></div><p class="ve"><b>' + esc(t('segui_v' + v)) + '</b> ' + esc(t('segui_media', { a: arr(x.c), b: arr(x.f) })) + '</p>';
    }
    if (x.x >= 5) h += '<button type="button" class="so" role="switch" aria-checked="' + solo + '" data-f="solo"><span><b>' + esc(t('segui_solo')) + '</b><small>' + esc(t(solo ? 'segui_fuori_no' : 'segui_fuori_si', { x: nomi.length < 2 ? nomi[0] : nomi.length === 2 ? t('pan_e', { a: nomi[0], b: nomi[1] }) : t('segui_altri', { x: nomi[0], n: nomi.length - 1 }), h: arr(x.x) })) + '</small></span><i></i></button>';
    return h + '</section>';
}
function foglioPanoramica() {
    foglio(function () {
        var W = ((foglioAperto && foglioAperto.box.clientWidth) || Math.min(520, window.innerWidth)) - 40 - 26, P = passi(), righe = [];
        P.forEach(function (x) { righe.push([x.da, 1, x]); }); dateInArrivo().forEach(function (x) { righe.push([x.d, 0, x]); });
        righe.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
        var passo_ = function (x) {
            var n = S.n[x.id], c = corpo(n.colore), tot = x.fatto + x.resta, f = tot ? x.fatto / tot : 0, id = 'clo' + (++uno), piano = x.fatto >= 5 && SCURO ? mix(c, '#17171A', 0.45) : c, pieno = SCURO ? c : mix(c, '#000000', 0.72), w = W;
            var sotto = x.resta < 3 && x.fatto < 5 ? t('pan_zero') : n.corto >= 30 ? t('ore_corto', { h: ore(n.corto) }) : '';
            return '<button type="button" class="p" data-f="ap" data-v="' + x.id + '|' + x.da + '"><i class="d" style="background:' + c + '"></i><span class="r"><b style="color:' + nomeCol(n.colore) + '">' + esc(n.nome) + '</b><b>' + ore(x.resta) + '</b></span>'
                + '<span class="b"><svg aria-hidden="true" width="' + w + '" height="32">' + striscia(w, 32, piano, x.id + 5) + (x.fatto >= 5 ? '<clipPath id="' + id + '">' + striscia(w, 32, '#fff', x.id + 5) + '</clipPath><path clip-path="url(#' + id + ')" fill="' + pieno + '" d="M-4 -4H' + (w * f + 4).toFixed(1) + 'L' + (w * f - 4).toFixed(1) + ' 36H-4Z"/>' : '') + '</svg><em>' + esc(quandoPasso(x)) + '</em><em>' + (x.n > 1 && x.resta >= 3 ? esc(t('pan_al_giorno', { h: hm(Math.max(5, Math.round(x.resta / x.n / 5) * 5)) })) : '') + '</em></span>'
                + (sotto ? '<small class="no">' + esc(sotto) + '</small>' : '') + '</button>';
        };
        var data_ = function (x) {
            // quanto c'e' per quel progetto prima della data: se e' quasi niente si dice
            var h = null; if (x.p && x.d > S.d.oggi) { h = 0; var su = new Set(ramo(x.p)); for (var a = padre(x.p), g = 0; a && g++ < 30; a = padre(a)) su.add(a); P.forEach(function (y) { if (su.has(y.id)) Array.from(dip(y.id)).forEach(function (d) { if (d >= S.d.oggi && d < x.d && !riposa(d) && d >= y.da && d <= y.a) h += oreIl(y.id, d); }); }); }
            var poco = h !== null && h < 60;
            return '<button type="button" class="f" data-f="' + x.apri + '" data-v="' + x.v + '"><i class="d"></i>' + bandiera({ f: x.f, nome: x.nome, sola: x.sola, n: 1 }, 0, 0, 90) + '<span><b>' + esc(dataLunga(x.d)) + '</b><small' + (poco ? ' class="no"' : '') + '>' + esc(poco ? h < 3 ? t('pan_niente') : t('pan_solo', { h: hm(Math.round(h / 5) * 5) }) : fraQuanto(x.d)) + '</small></span></button>';
        };
        var rip = siRipetono(S.radice).filter(function (n) { return n.fino === null || n.fino >= S.d.oggi; }), pari = rip.every(function (n) { return n.sett.every(function (m) { return m === n.sett[0]; }); });
        // chi ha inchiostro e nessun giorno: senza, qui non si vedrebbe
        var spersi = (S.radice ? ramo(S.radice) : S.d.nodi.map(function (n) { return n.id; })).filter(function (id) { return suo(id) && !ramo(id).some(function (x) { return futuriDi(x).length; }); }); spersi = spersi.filter(function (id) { for (var a = padre(id), g = 0; a && g++ < 30; a = padre(a)) if (spersi.indexOf(a) >= 0) return false; return true; });
        var piede = function (tit, l) { return l.length ? '<div class="z"><small>' + esc(tit) + '</small>' + l.join('') + '</div>' : ''; };
        return capo(t('pan_t'), righe.length ? esc(t('pan_s')) : '', t('fatto'), 'x') + (righe.length ? '<div class="cl-pan">' + righe.map(function (r) { return r[1] ? passo_(r[2]) : data_(r[2]); }).join('') + '</div>' : '<p class="cl-nulla">' + esc(t('pan_vuoto')) + '</p>')
            + '<div class="cl-pan2">' + piede(pari ? maiu(t('ogni_di')) : t('pan_ripete'), rip.map(function (n) { return '<b style="color:' + nomeCol(n.suo) + '">' + esc(n.nome + ' ' + (pari ? hm(n.sett[0]) : ogniQuanto(n.sett))) + '</b>'; }))
            + piede(t('pan_senza'), spersi.map(function (id) { return '<button type="button" data-f="ap" data-v="' + id + '" style="color:' + nomeCol(S.n[id].colore) + '">' + esc(S.n[id].nome + ' ' + ore(suo(id))) + '</button>'; })) + '</div>' + seguiPiano(W + 26);
    }, {
        segui: function (v) { seguiQuanti = +v; buzz(); foglioAperto.rifai(); }, solo: function () { scrivi('segui', leggi('segui') === '1' ? '' : '1'); buzz(); foglioAperto.rifai(); },
        x: chiudi, ap: function (v) { v = v.split('|'); S.sel = +v[0]; S.fila = 0; S.arnese = null; chiudi(); if (v[1] && S.vista !== 12) porta(meseDi(+v[1])); },
        ev: function (v) { var e = S.d.eventi.filter(function (x) { return x.id === +v; })[0]; if (e) foglioData({ ev: e, torna: foglioPanoramica }); }, sc: function (v) { v = v.split('|'); foglioScadenza(+v[0], v[1], foglioPanoramica); }
    });
}

/* ---------------- la linea del tempo ---------------- */
var SETT_PRIMA = 60, SETT_DOPO = 160;   // quante settimane si scorrono, prima e dopo questa (BACK e AHEAD nell'app)
/* pagine una accanto all'altra che si scorrono di lato: si disegnano solo quelle vicine, e l'altezza passa da una all'altra col dito.
   cambia(i) = quella che si vede; fermo() = lo scorrere e' finito. (WeekPager nell'app) */
function nastro(n, i, quante, html, cambia, fermo) {
    var W = n.clientWidth, dentro = n.firstElementChild, fogli = {}, vado = null, fine = 0;
    var riempi = function () {
        for (var j = Math.max(0, i - 2); j <= Math.min(quante - 1, i + 2); j++) if (!fogli[j]) { var d = fogli[j] = document.createElement('div'); d.className = 'cl-nasp'; d.style.cssText = 'left:' + j * W + 'px;width:' + W + 'px'; d.innerHTML = html(j); dentro.appendChild(d); }
        Object.keys(fogli).forEach(function (k) { if (Math.abs(k - i) > 4) { fogli[k].remove(); delete fogli[k]; } else fogli[k].inert = +k !== i; });
    };
    var alto = function () { var p = n.scrollLeft / W, a = Math.floor(p), x = fogli[a] || fogli[i], y = fogli[a + 1] || x; n.style.height = (x.offsetHeight + (y.offsetHeight - x.offsetHeight) * (p - a)).toFixed(1) + 'px'; };
    var prendi = function () { vado = null; };
    dentro.style.width = quante * W + 'px'; riempi(); n.scrollLeft = i * W; alto();
    n.addEventListener('scroll', function () {
        var j = Math.max(0, Math.min(quante - 1, Math.round(n.scrollLeft / W)));
        if (vado !== null) { if (Math.abs(n.scrollLeft - vado * W) < 2) vado = null; } else if (j !== i) { i = j; riempi(); cambia(i); }
        alto(); clearTimeout(fine); fine = setTimeout(function () { if (n.isConnected) fermo(); }, 160);
    }, { passive: true });
    n.addEventListener('touchstart', prendi, { passive: true }); n.addEventListener('wheel', prendi, { passive: true });
    return { vai: function (di) {
        var j = Math.max(0, Math.min(quante - 1, i + di)); if (j === i) return; i = vado = j; riempi(); cambia(i);
        n.scrollTo({ left: j * W, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    } };
}
/* Tutte le date insieme, le piu' vicine prima: quando, e le due bandierine accese (spegnerne una lascia solo l'altra). */
function foglioLinea(che, dal) {   // dal: il lunedi' della settimana da cui si torna
    var alte = true, basse = true, filtro = 'dopo', base = S.d.oggi - dow(S.d.oggi) - 7 * SETT_PRIMA, lun = dal === undefined ? base + 7 * SETT_PRIMA : dal, nas = null, mie = S.radice ? new Set(ramo(S.radice)) : null;
    var date = function () {
        var l = [];
        S.d.nodi.forEach(function (n) { if (mie && !mie.has(n.id)) return; ['due', 'target'].forEach(function (k) { if (n[k] !== null) l.push({ d: n[k], nome: n.nome, sotto: dove(n.id), c: n.suo, alta: k === 'due', f: 'pr', v: n.id + '|' + k }); }); });
        S.d.eventi.forEach(function (e) { if (mie && !mie.has(e.p)) return; var n = S.n[e.p]; l.push({ d: e.da, nome: e.nome, sotto: n ? n.nome : '', sola: !n && e.da >= S.d.oggi, c: n ? n.suo : (e.alta ? '#FF453A' : '#E0A800'), alta: e.alta, f: 'ev', v: e.id }); });
        return l.filter(function (x) { return (x.alta ? alte : basse) && (filtro === 'tutte' || (filtro === 'prima' ? x.d < S.d.oggi : filtro === 'oggi' ? x.d === S.d.oggi : x.d >= S.d.oggi)); }).sort(function (a, b) { return (filtro === 'prima' ? b.d - a.d : a.d - b.d) || b.alta - a.alta; });
    };
    /* una settimana: i giorni, le bandiere, e un blocco per ogni tratto di giorni di fila di un progetto */
    var pagina = function (lun) {
        var righe = [], blocchi = [], sett_ = [0, 1, 2, 3, 4, 5, 6].map(function (i) { if (lun + i < S.d.oggi) return null; var o = {}; partiDelGiorno(lun + i).forEach(function (p) { o[p[0]] = divide(p[0], lun + i) ? Math.round(p[1] / 5) * 5 : Math.round(p[1]); }); return o; });   // dei giorni passati, quello che era in programma
        S.d.nodi.forEach(function (n) {
            if (mie && !mie.has(n.id)) return; var a = null, m = [], i;
            for (i = 0; i <= 7; i++) { var d = lun + i, v = i > 6 ? 0 : sett_[i] ? sett_[i][n.id] || 0 : bloccoIl(n.id, d); if (v) { if (a === null) a = i; m.push(v); } else if (a !== null) { blocchi.push({ n: n, a: a, z: i - 1, m: m }); a = null; m = []; } }
        });
        blocchi.sort(function (x, y) { return (y.z - y.a) - (x.z - x.a) || x.a - y.a; }).forEach(function (b) { for (var i = 0; ; i++) { righe[i] = righe[i] || []; if (righe[i].every(function (o) { return b.z < o.a || b.a > o.z; })) { righe[i].push(b); return; } } });
        return '<div class="cl-sw">' + [0, 1, 2, 3, 4, 5, 6].map(function (i) { return '<button type="button" data-f="giorno" data-v="' + (lun + i) + '" class="' + (lun + i === S.d.oggi ? 'oggi' : '') + '"><small>' + esc(nomeGiorno(i)) + '</small><b>' + D(lun + i).getUTCDate() + '</b></button>'; }).join('') + '</div>'
            + bandiereSett(lun, (((foglioAperto && foglioAperto.box.clientWidth) || Math.min(520, window.innerWidth)) - 40) / 7)
            + (righe.length ? '<div class="cl-bl">' + righe.map(function (r) { return '<div>' + r.map(function (b) { var lo = Math.min.apply(null, b.m), hi = Math.max.apply(null, b.m), tx = lo === hi ? hm(lo) : hm(lo) + ' – ' + hm(hi); return '<button type="button" data-f="ap" data-v="' + b.n.id + '"' + (b.a === b.z ? ' class="corto"' : '') + ' style="grid-column:' + (b.a + 1) + '/' + (b.z + 2) + ';background:' + corpo(b.n.colore) + '"><b>' + esc(b.n.nome) + '</b><small>' + esc(b.a === b.z ? tx : t('al_giorno', { h: tx })) + '</small></button>'; }).join('') + '</div>'; }).join('') + '</div>' : '<p class="cl-nulla">' + esc(t('sett_vuota')) + '</p>');
    };
    var quale = function () { return maiu(t('da_a', { a: D(lun).getUTCDate() + (meseDi(lun) === meseDi(lun + 6) ? '' : ' ' + scritta(lun, { month: 'long' })), b: scritta(lun + 6, { day: 'numeric', month: 'long' }) })); };
    var bandiera = function (k, on, nome) { return '<button type="button" class="cl-fb' + (k ? '' : ' gialla') + '" data-f="' + (k ? 'alte' : 'basse') + '" aria-pressed="' + on + '" aria-label="' + esc(nome) + '" title="' + esc(nome) + '">' + ic('flag', 17, 2.4) + '</button>'; };
    foglio(function () {
        var h = '<div class="cl-h due"><div class="cl-par"><button type="button" data-f="che" data-v="date" aria-pressed="' + (che === 'date') + '">' + esc(t('date')) + '</button><button type="button" data-f="che" data-v="sett" aria-pressed="' + (che === 'sett') + '">' + esc(t('sett')) + '</button></div>'
            + (che === 'date' ? tasto('nuova', null, ic('piu', 18) + esc(t('nuova_data')), 'cl-lk') : '<button type="button" class="cl-fr" data-f="sx" aria-label="' + esc(t('prima')) + '">' + ic('sx') + '</button><button type="button" class="cl-fr" data-f="dx" aria-label="' + esc(t('dopo')) + '">' + ic('dx') + '</button>') + '</div>';
        if (che === 'date') {
            var l = date();
            return h + '<div class="cl-filtri"><div class="cl-fil2">' + [['tutte', 'tutti'], ['prima', 'passate'], ['oggi', 'oggi_f'], ['dopo', 'prossime']].map(function (x) { return '<button type="button" data-f="filtro" data-v="' + x[0] + '" aria-pressed="' + (x[0] === filtro) + '">' + esc(t(x[1])) + '</button>'; }).join('') + '</div>' + bandiera(1, alte, t('molto_imp')) + bandiera(0, basse, t('imp')) + '</div>'
                + '<div class="cl-date">' + (l.map(function (x) {
                    var n = Math.abs(x.d - S.d.oggi);
                    return '<button type="button" data-f="' + x.f + '" data-v="' + x.v + '"><span class="n"><b style="color:' + nomeCol(x.c) + '">' + n + '</b><small>' + esc(x.d < S.d.oggi ? t(n === 1 ? 'giorno_fa' : 'fa') : t(n === 1 ? 'giorno_l' : 'giorni_l')) + '</small></span><span class="c"><b>' + esc(x.nome) + '</b><small' + (x.sola ? ' class="att"' : '') + '>' + esc(x.sola ? t('collega_p') : x.sotto) + '</small></span>'
                        + '<span class="q"><i class="cl-fb' + (x.alta ? '' : ' gialla') + '">' + ic('flag', 12, 2.8) + '</i><em>' + esc(dataLunga(x.d)) + '</em></span></button>';
                }).join('') || '<p class="cl-nulla">' + esc(t('nessuna_data')) + '</p>') + '</div>';
        }
        return h + '<p class="cl-sub">' + esc(quale()) + '</p><div class="cl-nas"><div></div></div>';
    }, {
        che: function (v) { che = v; foglioAperto.rifai(); }, alte: function () { alte = !alte; if (!alte) basse = true; buzz(); foglioAperto.rifai(); }, basse: function () { basse = !basse; if (!basse) alte = true; buzz(); foglioAperto.rifai(); },
        filtro: function (v) { filtro = v; foglioAperto.rifai(); }, sx: function () { nas.vai(-1); }, dx: function () { nas.vai(1); },
        nuova: function () { foglioData({ giorno: S.d.oggi, p: S.sel, torna: function () { foglioLinea('date'); }, nuova: true }); }, ap: function (v) { S.sel = +v; S.fila = 0; S.arnese = null; S.mese = meseDi(lun + 3); chiudi(); }, giorno: function (v) { foglioGiorno(+v); },
        ev: function (v) { var e = S.d.eventi.filter(function (x) { return x.id === +v; })[0]; if (e) foglioData({ ev: e, torna: function () { foglioLinea(che, lun); } }); }, pr: function (v) { v = v.split('|'); foglioScadenza(+v[0], v[1], function () { foglioLinea(che, lun); }); }
    }, function (box) {
        var n = box.querySelector('.cl-nas'); if (!n) return;
        nas = nastro(n, (lun - base) / 7, SETT_PRIMA + SETT_DOPO + 1, function (i) { return pagina(base + i * 7); }, function (i) { lun = base + i * 7; box.querySelector('.cl-sub').textContent = quale(); }, function () { if (lun < S.d.da || lun + 6 > S.d.a) porta(meseDi(lun)); });
    });
}
/* la scadenza o l'obiettivo di un progetto */
function foglioScadenza(id, campo, torna) {
    var n = S.n[id], d = n[campo];
    var salva = function (v) { var f = new URLSearchParams({ project_id: id, campo: campo === 'due' ? 'scadenza' : 'obiettivo', valore: v }); n[campo] = v ? G(v) : null; fetch('progetti.php?ajax=salva_data', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: f.toString() }).then(function () { return manda('cal'); }).catch(guasto); (torna || chiudi)(); };
    foglio(function () { return capo(n.nome, esc(t(campo === 'due' ? 'scadenza' : 'obiettivo')), t('indietro'), 'x', 'color:' + nomeCol(n.colore)) + '<div class="cl-voci"><label class="cl-voce"><span class="i">' + ic('flag', 20, 2.2, campo === 'due' ? '#FF453A' : '#E0A800') + '</span><span class="c"><b>' + esc(d === null ? t('senza_data') : dataLunga(d)) + '</b></span>' + ic('dx', 16) + '<input type="date" value="' + (d === null ? '' : I(d)) + '" aria-label="' + esc(t('data')) + '"></label></div>' + (d === null ? '' : tasto('via', null, esc(t('togli_data')), 'cl-lk rosso')); },
        { x: torna || chiudi, via: function () { salva(''); } }, function (box) { var i = box.querySelector('input'); apriSubito(i); i.addEventListener('change', function () { if (i.value) salva(i.value); }); });
}

/* ---------------- evidenzia per me ---------------- */
function foglioPerMe() {
    var solo = S.sel || S.radice, st = S;
    chiama(API + '?ajax=proponi&project=' + solo).then(function (p) {
        if (S !== st) return;
        var ids = Object.keys(p.giorni).filter(function (id) { return S.n[id]; });
        if (!ids.length && !p.corti.length) { foglio(function () { return '<p class="cl-pmt">' + esc(t('pm_titolo')) + '</p>' + capo(t('pm_nulla'), esc(t('pm_nulla_s')), t('annulla'), 'x') + tasto('ink', null, esc(t('pm_dai'))); }, { x: chiudi, ink: function () { foglioInchiostro(0); } }); return; }
        /* i giorni nuovi, coi padri: quelli gia' evidenziati restano */
        var nuovi = {}; ids.forEach(function (id) { var gg = p.giorni[id].map(G); for (var a = +id, g = 0; a && g++ < 30; a = padre(a)) { nuovi[a] = nuovi[a] || new Set(); gg.forEach(function (d) { nuovi[a].add(d); }); } });
        var mese = p.primo ? meseDi(G(p.primo)) : meseDi(S.d.oggi), ultimo = p.ultimo ? meseDi(G(p.ultimo)) : mese;
        var tieni = function () { var c = {}; Object.keys(nuovi).forEach(function (id) { c[id] = { piu: new Set(), meno: new Set() }; nuovi[id].forEach(function (d) { if (!dip(id).has(d)) { c[id].piu.add(d); dip(id).add(d); } }); }); salvaSegni(c); buzz(20); chiudi(); if (p.primo && S.mese > ultimo) porta(ultimo); };
        var c0 = p.corti[0], n0 = c0 && S.n[c0.id], ricco = radici().filter(function (id) { return resta(id); }).sort(function (a, b) { return resta(b) - resta(a); })[0];
        if (p.manca >= 30 && c0) {
            foglio(function () {
                return '<p class="cl-pmt">' + esc(t('pm_titolo')) + '</p>' + capo(t('pm_corto', { h: ore(p.manca) }), esc(c0.fine ? t('pm_non_sta', { n: n0.nome, d: dataLunga(G(c0.fine)) }) : t('pm_non_sta2', { n: n0.nome })), t('annulla'), 'x', 'color:var(--cl-no);font-size:42px')
                    + '<div class="cl-voci">' + scelta('tempo', 'ora', t('pm_tempo'), t('pm_tempo_s')) + (n0.fine ? scelta('data', 'flag', t('pm_data'), n0.nome + ', ' + dataLunga(n0.fine)) : scelta('fino', 'flag', t('fino_t'), t('fino', { d: dataLunga(S.d.fino) }))) + (ricco ? scelta('ink', 'penna', t('pm_ore'), t('pm_ore_s', { n: S.n[ricco].nome, h: ore(resta(ricco)) })) : '') + scelta('prio', 'lista', t('pm_prima'), t('pm_prima_s')) + '</div>' + (ids.length ? tasto('ok', null, ic('stella', 18, 2.2) + esc(t('pm_quel_che')), 'cl-pieno grigio') : '');
            }, { x: chiudi, ok: tieni, tempo: function () { foglioOre(null, foglioPerMe); }, ink: function () { foglioInchiostro(0); }, prio: function () { foglioPriorita(foglioPerMe); }, fino: function () { foglioFino(function () { setTimeout(function () { S.coda.then(foglioPerMe); }, 30); }); }, data: function () { var a = c0.id; while (a && S.n[a].due === null && S.n[a].target === null) a = padre(a); a = a || c0.id; foglioScadenza(a, S.n[a].due === null && S.n[a].target !== null ? 'target' : 'due', function () { S.coda.then(foglioPerMe); }); } });
            return;
        }
        foglio(function () {
            var W = ((foglioAperto && foglioAperto.box.clientWidth) || Math.min(520, window.innerWidth)) - 34, q = misura(W, 1, mese, 250), a = primo(mese), b = primo(mese + 1) - 1, di = function (id) { var s = giorniDi(id, a, b); if (nuovi[id]) nuovi[id].forEach(function (d) { if (d >= a && d <= b) s.add(d); }); return s; };
            var bf = bandierine(solo), rip = riposi(q, 1, a, b, bf), s = strati(q, solo && solo !== S.radice ? solo : S.radice, di), leg = (solo ? [solo].concat(figli(solo)) : radici()).filter(function (id) { return nuovi[id]; });
            return '<p class="cl-pmt">' + esc(t('pm_titolo')) + '</p>' + capo(t('ci_sta'), p.primo ? esc(t('pm_da_a', { h: hm(p.tot), a: dataLunga(G(p.primo)), b: dataLunga(G(p.ultimo)) })) : '', t('annulla'), 'x', 'color:var(--cl-si);font-size:42px')
                + '<div class="cl-nv sx"><b>' + esc(nomeMese(mese)) + '</b><button type="button" class="cl-fr" data-f="sx"' + (mese <= meseDi(S.d.oggi) ? ' disabled' : '') + ' aria-label="' + esc(t('prima')) + '">' + ic('sx') + '</button><button type="button" class="cl-fr" data-f="dx"' + (mese >= ultimo ? ' disabled' : '') + ' aria-label="' + esc(t('dopo')) + '">' + ic('dx') + '</button></div>'
                + '<div class="cl-griglia ferma" style="height:' + altezza(q) + 'px">' + s.html + rip.html + numeri(q, 1, s.accesi, bf, undefined, rip.giorni) + '</div><p class="cl-leg">' + leg.map(function (id) { return '<span><i style="background:' + S.n[id].colore + '"></i>' + esc(S.n[id].nome) + '</span>'; }).join('') + '</p><p class="cl-sub">' + esc(t('pm_mano')) + '</p>' + tasto('ok', null, ic('stella', 18, 2.2) + esc(t('pm_tieni')));
        }, { x: chiudi, ok: tieni, sx: function () { mese--; foglioAperto.rifai(); }, dx: function () { mese++; foglioAperto.rifai(); } });
    }).catch(guasto);
}
function foglioPriorita(torna) {
    foglio(function () {
        return capo(t('pm_prima'), esc(t('pm_prima_s')), t('indietro'), 'x') + '<div class="cl-righe">' + radici().filter(function (id) { return resta(id) || S.n[id].sett; }).map(function (id) {
            var n = S.n[id]; return '<div class="cl-riga due"><b style="color:' + nomeCol(n.colore) + '">' + esc(n.nome) + '</b><div class="cl-seg">' + [['must', 'obbligo'], ['should', 'normale'], ['nice', 'aspetta']].map(function (x) { return '<button type="button" data-f="p" data-v="' + id + '|' + x[0] + '" aria-pressed="' + (n.prio === x[0]) + '">' + esc(t(x[1])) + '</button>'; }).join('') + '</div></div>';
        }).join('') + '</div>';
    }, { x: function () { S.coda.then(torna || chiudi); }, p: function (v) { v = v.split('|'); S.n[v[0]].prio = v[1]; buzz(); foglioAperto.rifai(); manda('priorita', { id: +v[0], prio: v[1] }); } });
}

/* =====================================================================
   ENTRATE
   ===================================================================== */
function apri(host, radice) {
    S = nuovo(host, radice); var ora = new Date(); S.mese = ora.getFullYear() * 12 + ora.getMonth(); if (S.vista === 12) S.mese = ora.getFullYear() * 12;
    var st = S; impianto();
    return chiama(API + '?ajax=cal', finestra()).then(function (d) { if (S !== st) return; prendi(d); disegna(); }).catch(guasto);
}
window.addEventListener('scroll', function () { if (S && S.d && !S.attesa) { var st = S; S.attesa = true; requestAnimationFrame(function () { st.attesa = false; if (S === st) scorso(); }); } }, { passive: true });
['wheel', 'touchstart'].forEach(function (n) { window.addEventListener(n, function () { if (S) S.meta = null; }, { passive: true }); });
var ridis = null;
window.addEventListener('resize', function () { clearTimeout(ridis); ridis = setTimeout(function () { if (S && S.d && S.host.offsetParent) { disegna(); if (foglioAperto && foglioAperto.rifai) foglioAperto.rifai(); } }, 80); });
/* tornando sulla pagina dopo un po' (o il giorno dopo) i minuti possono essere cambiati */
var via = 0;
document.addEventListener('visibilitychange', function () { if (document.hidden) { via = Date.now(); return; } if (S && S.d && S.host.offsetParent && Date.now() - via > 60000 && !foglioAperto) manda('cal'); });
/* il tema cambia, o il carattere arriva dopo: si rifanno i colori e le misure */
function rifaiTutto() { if (!S || !S.d) return; tema(); Object.keys(S.penne).forEach(function (k) { S.penne[k].dataset.c = ''; }); S.penne['*ai'].querySelector('svg').outerHTML = figura('ai'); if (S.host.offsetParent) disegna(); }
try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', rifaiTutto); document.fonts.ready.then(rifaiTutto); } catch (e) {}
window.StandoutCalendario = {
    tutti: function (host) { return apri(host, 0); },
    progetto: function (host, id) { return apri(host, id); },
    /* dentro un progetto si cambia scheda: le penne stanno in fondo allo schermo e vanno via con lei */
    mostra: function (si) { if (el.tav) el.tav.hidden = !si; if (si && S && S.d) { disegna(); if (S.arnese) inVista(); } }
};
})();
