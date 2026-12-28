/* =====================================================================
   STANDOUT — ELENCO.JS: un elenco scritto o incollato diventa una lista di parti coi loro livelli.
   Solo conto, niente pagina e niente IA: lo usano «Nuovo progetto» (nuovo.js) e le prove (tools/prova_elenco.js).
   StandoutElenco.leggi(testo, oggi) → [{ nome, liv (1…5), data 'aaaa-mm-gg'|null, giorno (minuti al giorno), tutto (minuti) }]
   ===================================================================== */
(function (g) {
'use strict';
var MESI = { gen: 1, jan: 1, feb: 2, mar: 3, apr: 4, mag: 5, may: 5, giu: 6, jun: 6, lug: 7, jul: 7, ago: 8, aug: 8, set: 9, sep: 9, ott: 10, oct: 10, nov: 11, dic: 12, dec: 12 };
var M = '(gen(?:naio)?|jan(?:uary)?|feb(?:braio|ruary)?|mar(?:zo|ch)?|apr(?:ile|il)?|mag(?:gio)?|may|giu(?:gno)?|june?|lug(?:lio)?|july?|ago(?:sto)?|aug(?:ust)?|set(?:t(?:embre)?)?|sep(?:t(?:ember)?)?|ott(?:obre)?|oct(?:ober)?|nov(?:embre|ember)?|dic(?:embre)?|dec(?:ember)?)';
var PRE = '(?:^|[\\s(,;:–—-])(?:(?:entro(?: il)?|by|due|il|on)\\s+)?';
var R_DATA = [
    [new RegExp(PRE + '(\\d{4})-(\\d{2})-(\\d{2})\\)?$', 'i'), 3, 2, 1],
    [new RegExp(PRE + '(\\d{1,2})[/.](\\d{1,2})[/.](\\d{4}|\\d{2})\\)?$', 'i'), 1, 2, 3],
    [new RegExp(PRE + '(\\d{1,2})/(\\d{2})\\)?$', 'i'), 1, 2, 0],
    [new RegExp(PRE + '(\\d{1,2})\\s+' + M + '\\.?(?:\\s+(\\d{4}))?\\)?$', 'i'), 1, 2, 3],
    [new RegExp(PRE + M + '\\.?\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?\\)?$', 'i'), 2, 1, 3]
];
var R_GIORNO = /(?:^|[\s(,;:–—-])(\d{1,3})\s*(m|min|mins|minuti|minutes|h|ore|ora|hours?)\.?\s*(?:a day|al giorno|per day|\/\s*(?:day|giorno|g))\)?$/i;
var R_ORE = /(?:^|[\s(,;:–—-])(\d{1,3}(?:[.,]\d+)?)\s*(h|hrs?|hours?|ore|ora)\.?\)?$/i;
function due(n) { return (n < 10 ? '0' : '') + n; }
/* 10/01 senza anno e' il prossimo 10 gennaio */
function data(gg, mm, aa, oggi) {
    var a = aa ? +aa + (+aa < 100 ? 2000 : 0) : +oggi.slice(0, 4); gg = +gg;
    var f = function (y) { var d = new Date(Date.UTC(y, mm - 1, gg)); return mm >= 1 && mm <= 12 && d.getUTCDate() === gg && d.getUTCMonth() === mm - 1 ? y + '-' + due(mm) + '-' + due(gg) : null; };
    var r = f(a); return !aa && r && r < oggi ? f(a + 1) : r;
}
/* in fondo alla riga: una data, i minuti al giorno, le ore. Quello che resta e' il nome */
function coda(s, oggi) {
    var r = { nome: s, data: null, giorno: 0, tutto: 0 };
    for (var giro = 0; giro < 4; giro++) {
        var x, preso = false, n = r.nome, d0 = r.data, g0 = r.giorno, t0 = r.tutto;
        if (!r.data) for (var i = 0; i < R_DATA.length && !preso; i++) {
            x = R_DATA[i]; var m = x[0].exec(n); if (!m) continue;
            var mese = /^\d+$/.test(m[x[2]]) ? +m[x[2]] : MESI[m[x[2]].slice(0, 3).toLowerCase()], d = data(m[x[1]], mese, x[3] ? m[x[3]] : '', oggi);
            if (d) { r.data = d; n = n.slice(0, m.index); preso = true; }
        }
        if (!preso && !r.giorno && (x = R_GIORNO.exec(n))) { r.giorno = Math.min(600, +x[1] * (/^(h|o)/i.test(x[2]) ? 60 : 1)); n = n.slice(0, x.index); preso = true; }
        if (!preso && !r.tutto && (x = R_ORE.exec(n))) { r.tutto = Math.round(parseFloat(x[1].replace(',', '.')) * 60); n = n.slice(0, x.index); preso = true; }
        n = n.replace(/[\s(,;:–—-]+$/, '');
        if (!preso) break;
        if (!n) { r.data = d0; r.giorno = g0; r.tutto = t0; break; }   // «June 5» da solo e' un nome, non una data
        r.nome = n;
    }
    r.nome = r.nome.replace(/[\s,;:]+$/, '').slice(0, 200);
    return r;
}
function testa(s) {
    var m;
    if ((m = /^(#{1,6})\s+(.*)$/.exec(s))) return { tipo: 'tit', prof: m[1].length, s: m[2] };
    if ((m = /^(\d{1,3}(?:\.\d{1,3})+)[.)]?\s+(?!(?:h|hrs?|hours?|ore|ora|min|minuti|kg|km|cm|m)\b)(.*)$/.exec(s))) return { tipo: 'num', prof: m[1].split('.').length, s: m[2] };
    if ((m = /^(\d{1,3})\s*[.)]\s*(?!\d)(.*)$/.exec(s)) || (m = /^(\d{1,3})\s+[-–—]\s+(.*)$/.exec(s))) return { tipo: 'num', prof: 1, s: m[2] };
    if ((m = /^(?:[-*+•–—·▪◦‣○●]|\u2610|\u2611)\s*(?:\[[ xX]?\]\s*)?(.*)$/.exec(s))) return { tipo: 'bul', prof: 0, s: m[1] };
    if ((m = /^\[[ xX]?\]\s*(.*)$/.exec(s))) return { tipo: 'bul', prof: 0, s: m[1] };
    if ((m = /^(?:[a-zA-Z]|[ivxIVX]{2,4})[.)]\s+(.*)$/.exec(s))) return { tipo: 'let', prof: 0, s: m[1] };
    return { tipo: 'txt', prof: 0, s: s };
}
function leggi(testo, oggi) {
    oggi = oggi || new Date().toISOString().slice(0, 10);
    var out = [], pila = [], forza = null;
    String(testo || '').replace(/\u00a0/g, ' ').split(/\r?\n/).forEach(function (riga) {
        if (!riga.trim() || out.length >= 300) return;
        var ind = /^[\s]*/.exec(riga)[0].replace(/\t/g, '    ').length, h = testa(riga.trim()), c = coda(h.s.trim(), oggi);
        if (!c.nome) return;
        /* chi sta sopra chi, a parita' di rientro: se l'elenco comincia coi numeri il testo sotto e' una loro parte, se no e' un titolo */
        if (!forza) forza = h.tipo === 'num' ? { tit: 0, num: 1, let: 2, txt: 3, bul: 4 } : { tit: 0, txt: 1, num: 2, let: 3, bul: 4 };
        var liv = 0, i, e;
        if (h.tipo === 'tit') { liv = h.prof; pila = pila.filter(function (x) { return x.tipo === 'tit' && x.prof < h.prof; }); if (pila.length) liv = pila[pila.length - 1].liv + 1; else liv = 1; }
        else if (h.tipo === 'num' && h.prof > 1) for (i = pila.length - 1; i >= 0 && !liv; i--) { e = pila[i]; if (e.tipo === 'num' && e.prof === h.prof) liv = e.liv; else if (e.tipo === 'num' && e.prof < h.prof) liv = e.liv + 1; }
        for (i = pila.length - 1; i >= 0 && !liv; i--) {
            e = pila[i];
            if (e.tipo === 'tit') liv = e.liv + 1;
            else if (e.ind < ind) liv = e.liv + 1;
            else if (e.ind === ind) { if (forza[e.tipo] === forza[h.tipo] && e.prof <= Math.max(1, h.prof)) liv = e.liv; else if (forza[e.tipo] < forza[h.tipo]) liv = e.liv + 1; }
        }
        liv = Math.max(1, Math.min(liv || 1, 5, out.length ? out[out.length - 1].liv + 1 : 1));
        while (pila.length && pila[pila.length - 1].liv >= liv) pila.pop();
        pila.push({ ind: ind, tipo: h.tipo, prof: h.prof, liv: liv });
        out.push({ nome: c.nome, liv: liv, data: c.data, giorno: c.giorno, tutto: c.tutto });
    });
    return out;
}
var E = { leggi: leggi };
if (typeof module !== 'undefined' && module.exports) module.exports = E; else g.StandoutElenco = E;
})(typeof window !== 'undefined' ? window : this);
