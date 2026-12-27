/* =====================================================================
   STANDOUT — POMODORO_PAGINA_LOGICA.JS
   I conti della pagina pomodoro che non toccano la pagina: i colori, «fino alle», la riga di oggi, le
   durate scritte in breve. L'app ha lo stesso file in TypeScript (src/features/pomodoro/pageLogic.ts):
   chi cambia uno cambia l'altro.
   ===================================================================== */
(function (root) {
'use strict';

/* ---- colori ---- */
function rgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-f]{6}/i.test(h)) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function esa(c) { return '#' + c.map(function (v) { return ('0' + Math.round(Math.max(0, Math.min(255, v))).toString(16)).slice(-2); }).join(''); }
function luce(c) {
    var l = c.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
}
function contrasto(a, b) { var x = luce(a), y = luce(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
function per(c, k) { return c.map(function (v) { return v * k; }); }
function mischia(a, b, q) { return a.map(function (v, i) { return v * q + b[i] * (1 - q); }); }

var GRIGIO = [142, 142, 147], BIANCO = [255, 255, 255];
/* La pagina si riempie del colore del progetto, scurito quanto basta perche' le scritte piccole si leggano
   (almeno 4 a 1 nel punto piu' chiaro, di piu' sotto dove stanno le scritte piccole), qualunque colore sia: anche un giallo o un bianco. */
function tinte(hex) {
    var c = rgb(hex) || GRIGIO;
    if (Math.max(c[0], c[1], c[2]) < 60) c = mischia(c, [120, 120, 128], 0.4);
    var tenue = mischia(c, BIANCO, 0.2), k = 0.9;
    while (k > 0.1 && contrasto(tenue, per(c, k)) < 4) k -= 0.01;
    var a = per(c, k);
    return { a: esa(a), b: esa(per(a, 0.68)), c: esa(per(a, 0.32)), tenue: esa(tenue), scritta: esa(per(a, 0.58)), punto: esa(mischia(c, BIANCO, 0.75)) };
}

/* ---- durate scritte ---- */
/* «1h 35m», «25m», «40s» */
function breve(sec) {
    sec = Math.max(0, Math.round(sec));
    if (sec < 60) return sec + 's';
    var m = Math.floor(sec / 60), h = Math.floor(m / 60); m = m % 60;
    return h ? (m ? h + 'h ' + m + 'm' : h + 'h') : m + 'm';
}
/* con i secondi: «6m 36s» */
function esatta(sec) {
    sec = Math.max(0, Math.round(sec));
    if (sec < 60 || sec >= 3600 || !(sec % 60)) return breve(sec);
    return Math.floor(sec / 60) + 'm ' + (sec % 60) + 's';
}
function due(n) { return (n < 10 ? '0' : '') + n; }
function ora(ms) { var d = new Date(ms); return due(d.getHours()) + ':' + due(d.getMinutes()); }

/* ---- «oppure fino alle»: quattro ore tonde, la prima ad almeno dieci minuti da adesso ---- */
function finoAlle(adesso) {
    var q = 900000, d = new Date(adesso), giorno = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    var primo = giorno + Math.ceil((adesso + 600000 - giorno) / q) * q;
    return [0, 1, 2, 4].map(function (n) { var ms = primo + n * q; return { ms: ms, min: minutiA(ms, adesso) }; });
}
function minutiA(ms, adesso) { return Math.max(1, Math.min(600, Math.round((ms - adesso) / 60000))); }

/* ---- la riga di oggi: dalle 8 alle 22, piu' larga se si e' studiato prima o dopo ---- */
function rigaDiOggi(pezzi, adesso) {
    var d = new Date(adesso), giorno = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), H = 3600000;
    var da = giorno + 8 * H, a = giorno + 22 * H;
    pezzi.forEach(function (p) { da = Math.min(da, p.ms); a = Math.max(a, p.ms + p.sec * 1000); });
    da = Math.min(da, adesso); a = Math.min(giorno + 24 * H, Math.max(a, adesso));
    var x = function (ms) { return Math.max(0, Math.min(100, (ms - da) / (a - da) * 100)); };
    return {
        adesso: x(adesso),
        blocchi: pezzi.filter(function (p) { return p.sec > 0; }).map(function (p) { var s = x(p.ms); return { x: s, w: Math.max(0.6, x(p.ms + p.sec * 1000) - s), colore: p.colore }; })
    };
}

/* ---- l'anello che si gira: dall'angolo di prima a quello di adesso, un giro e' un'ora ---- */
/* `minuti` e' il valore col decimale: cosi' il dito non perde passi. */
function gira(minuti, daGradi, aGradi) {
    var d = aGradi - daGradi;
    if (d > 180) d -= 360; else if (d < -180) d += 360;
    return Math.max(1, Math.min(600, minuti + d / 6));
}

/* ---- quello che si ripete: sette minuti, lunedi' primo (lib/piano_ripete.php) ---- */
/* i minuti che si scelgono trascinando un giorno: di 5 fino a un'ora, poi di 15, poi di 30 */
var SCALA = (function () { var l = [], m; for (m = 0; m <= 60; m += 5) l.push(m); for (m = 75; m <= 240; m += 15) l.push(m); for (m = 270; m <= 600; m += 30) l.push(m); return l; })();
function sposta(min, passi) {
    var i = 0; while (i < SCALA.length - 1 && SCALA[i + 1] <= min) i++;
    return SCALA[Math.max(0, Math.min(SCALA.length - 1, i + passi))];
}
/* quali giorni: 'tutti', 'feriali' (lun-ven) o l'elenco dei giorni (0 = lunedi') */
function qualiGiorni(sett) {
    var g = []; sett.forEach(function (m, i) { if (m > 0) g.push(i); });
    return g.length === 7 ? 'tutti' : g.join() === '0,1,2,3,4' ? 'feriali' : g;
}
/* i minuti della settimana in breve: «25m», o «25m – 50m» se cambiano */
function minutiSettimana(sett) {
    var l = sett.filter(function (m) { return m > 0; }), a = Math.min.apply(null, l), b = Math.max.apply(null, l);
    return a === b ? breve(a * 60) : breve(a * 60) + ' – ' + breve(b * 60);
}
function giornoDellaSettimana(ms) { return (new Date(ms).getDay() + 6) % 7; }

/* ---- preferenze ---- */
var BASE = { goal: 120, remind: '20:30', nEnd: true, nStill: true, nBreak: true, len: {}, hideF: [], hideB: [] };
function preferenze(p) {
    var r = {}; for (var k in BASE) r[k] = (p && p[k] !== undefined && p[k] !== null) ? p[k] : BASE[k];
    r.len = {}; if (p && p.len) for (var u in p.len) r.len[u] = p.len[u];
    r.hideF = (r.hideF || []).slice(); r.hideB = (r.hideB || []).slice();
    return r;
}
/* L'obiettivo va a mezz'ore: da «nessuno» a dodici ore */
function obiettivo(min, verso) { return Math.max(0, Math.min(720, (verso > 0 ? Math.floor(min / 30) : Math.ceil(min / 30)) * 30 + verso * 30)); }

root.PomoPagina = { tinte: tinte, contrasto: function (a, b) { return contrasto(rgb(a), rgb(b)); }, breve: breve, esatta: esatta, ora: ora, due: due, finoAlle: finoAlle, minutiA: minutiA, rigaDiOggi: rigaDiOggi, gira: gira, preferenze: preferenze, obiettivo: obiettivo, sposta: sposta, qualiGiorni: qualiGiorni, minutiSettimana: minutiSettimana, giornoDellaSettimana: giornoDellaSettimana };
if (typeof module !== 'undefined' && module.exports) module.exports = root.PomoPagina;
})(typeof window !== 'undefined' ? window : globalThis);
