/* =====================================================================
   STANDOUT — COLORI.JS: il colore di un progetto, nelle pagine dei Progetti
   Un progetto ha un colore solo: da quello si ricavano il nome (leggibile sul fondo), il pieno su cui si scrive in bianco,
   lo scuro delle pastiglie, il chiaro. Seguono il tema del telefono.
   ===================================================================== */
window.StandoutColori = (function () {
'use strict';
function rgb(h) { h = /^#[0-9a-f]{6}$/i.test(h || '') ? h : '#8E8E93'; return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
function hex(c) { return '#' + c.map(function (x) { return Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0'); }).join(''); }
/* q del primo colore, il resto del secondo */
function mix(a, b, q) { var x = rgb(a), y = rgb(b); return hex(x.map(function (v, i) { return v * q + y[i] * (1 - q); })); }
function lum(h) { var c = rgb(h); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; }
function rel(c) { var l = c.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; }
function contrasto(a, b) { var x = rel(a), y = rel(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
var memo = {};
/* pieno (ci si scrive sopra), scuro (una pastiglia nel tema scuro), chiaro, inchiostro (sul chiaro) */
function tinta(h) {
    if (memo[h]) return memo[h];
    var c = rgb(h), chiaro = c.map(function (v) { return v * 0.2 + 204; }), k = 0.9, p;
    do { p = c.map(function (v) { return v * k; }); k -= 0.01; } while (k > 0.05 && contrasto(chiaro, p) < 4);
    return memo[h] = { pieno: hex(p), scuro: hex(p.map(function (v) { return v * 0.2176; })), chiaro: hex(chiaro), inchiostro: hex(p.map(function (v) { return v * 0.58; })) };
}
function scuro() { return lum(hex((getComputedStyle(document.body).backgroundColor.match(/\d+/g) || [0, 0, 0]).map(Number).slice(0, 3))) < 0.5; }
function nome(c, s) { return s ? mix(c, '#ffffff', 0.8) : mix(c, '#000000', lum(c) > 0.6 ? 0.5 : 0.84); }
function f1(x) { return Math.round(x * 10) / 10; }
/* le settimane ammorbidite con quelle accanto: chi studia a singhiozzo ha un'onda, non degli spilli */
function morbide(v) { return v.map(function (x, i) { return ((i ? v[i - 1] : x) + 2 * x + (i < v.length - 1 ? v[i + 1] : x)) / 4; }); }
function scala(v) { var m = Math.max.apply(null, v); return v.map(function (x) { return m ? x / m : 0; }); }
/* le settimane da un bordo all'altro: l'onda di chi non ha sotto-progetti */
function perSettimane(w) { return scala(morbide(w)).map(function (y, i, v) { return [i / (v.length - 1), y]; }); }
/* le ore di ogni sotto-progetto, ognuna a meta' del suo pezzo: la linea passa per tutte, e ai bordi scende un po' */
function perOre(ore) { var v = scala(ore), n = v.length; return [[0, v[0] * 0.6]].concat(v.map(function (y, i) { return [(i + 0.5) / n, y]; }), [[1, v[n - 1] * 0.6]]); }
/* prima i sotto-progetti fatti (la parte accesa dell'onda), poi gli altri. p = [id, nome, fatto, secondi] */
function inFila(p) { return p.filter(function (x) { return x[2]; }).concat(p.filter(function (x) { return !x[2]; })); }
/* i punti dell'onda di un progetto: n = { w: le settimane, pezzi: i sotto-progetti } */
function linea(n) { return n.pezzi.length ? perOre(inFila(n.pezzi).map(function (x) { return x[3]; })) : perSettimane(n.w); }
var uno = 0;
/* P = i punti [x, y] da 0 a 1; w, h = la misura; sotto = quanto resta pieno sotto l'onda; f = fin dove si e' arrivati (0…1);
   s = tema scuro. Torna il disegno e l'altezza del punto. */
function onda(P, w, h, sotto, f, c, tratto, s) {
    var hh = h - sotto, Y = function (y) { return hh - 4 - y * (hh - 8); }, k = 0;
    var d = 'M0 ' + f1(Y(P[0][1])); for (var i = 1; i < P.length; i++) { var xm = f1((P[i - 1][0] + P[i][0]) / 2 * w); d += 'C' + xm + ' ' + f1(Y(P[i - 1][1])) + ' ' + xm + ' ' + f1(Y(P[i][1])) + ' ' + f1(P[i][0] * w) + ' ' + f1(Y(P[i][1])); }
    while (k < P.length - 2 && P[k + 1][0] <= f) k++;
    var q = (f - P[k][0]) / (P[k + 1][0] - P[k][0]), e = q * q * (3 - 2 * q), y = Y(P[k][1]) * (1 - e) + Y(P[k + 1][1]) * e, id = 'pfo' + (++uno), piena = d + 'L' + w + ' ' + h + 'L0 ' + h + 'Z', T = tinta(c);
    return { y: y, svg: '<svg class="pf-onda" aria-hidden="true" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '"><path d="' + piena + '" fill="' + c + '" opacity="' + (s ? 0.2 : 0.22) + '"/><path d="' + d + '" fill="none" stroke="' + c + '" stroke-opacity=".6" stroke-width="' + tratto + '" stroke-linecap="round"/>'
        + (f > 0 ? '<clipPath id="' + id + '"><rect width="' + f1(w * f) + '" height="' + h + '"/></clipPath><g clip-path="url(#' + id + ')"><path d="' + piena + '" fill="' + T.pieno + '"/><path d="' + d + '" fill="none" stroke="' + (s ? mix(c, '#ffffff', 0.85) : T.pieno) + '" stroke-width="' + (tratto + 0.4) + '"/></g>' : '') + '</svg>' };
}
/* 2468h 24m */
function hm(s) { var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return s <= 0 ? '0m' : h ? h + 'h' + (m ? ' ' + m + 'm' : '') : m ? m + 'm' : '<1m'; }
/* un nome lungo si rimpicciolisce finche' sta su una riga; se non basta va a capo */
function adatta(b, largo, max, min) {
    b.classList.remove('lungo'); b.style.fontSize = '';
    for (var z = max; z >= min && b.scrollWidth > largo; z -= 2) b.style.fontSize = z + 'px';
    if (b.scrollWidth > largo) { b.style.fontSize = ''; b.classList.add('lungo'); }
}

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
var OK = '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.6 4.6L19 7.4"/></svg>';
/* L'onda di un progetto tagliata in un pezzo per sotto-progetto, alta quanto le sue ore: prima i fatti (la parte accesa), poi gli altri.
   n = { id, nome, colore, fatto, w, pezzi: [[id, nome, fatto, secondi], ...] }; senza nomi (nel calendario) restano solo i tagli.
   Torna il disegno, l'altezza del punto e fin dove si e' arrivati. */
function campo(n, W, H, sotto, s, nomi) {
    var F = inFila(n.pezzi), fatti = n.pezzi.filter(function (x) { return x[2]; }).length;
    var f = n.fatto ? 1 : F.length ? fatti / F.length : 0, o = onda(linea(n), W, H, sotto, f, n.colore, 2.6, s), pz = '', i;
    function t(k, v) { return window.T('prima.' + k, v); }
    function apri(id) { return 'progetti.php?id=' + id; }
    if (F.length && F.length <= 5 && nomi) {        // ogni pezzo ha il suo nome: un tocco sul nome apre lui, sull'onda il progetto
        F.forEach(function (x, k) { pz += '<div class="pf-pezzo' + (x[2] || n.fatto ? ' fatto' : '') + '" style="left:' + f1(k * W / F.length) + 'px;width:' + f1(W / F.length) + 'px"><a href="' + apri(x[0]) + '" draggable="false">' + (x[2] ? OK : '') + '<span>' + esc(x[1]) + '</span></a></div>'; });
    } else if (F.length) {                  // da sei in su: una linea per ciascuno, e il nome solo del prossimo
        for (i = 1; i < F.length; i++) pz += '<i class="pf-taglio" style="left:' + f1(i * W / F.length) + 'px;opacity:' + (F.length < 20 ? 0.5 : 0.3) + '"></i>';
        var x = f * W, pros = F[fatti], fine = F.length - fatti - 1, testo = t('fatti', { n: fatti }), lungo = 40 + testo.length * 8;
        if (fatti && nomi) pz += '<span class="pf-fatti">' + OK + esc(testo) + '</span>';
        if (pros && !n.fatto && nomi) {
            var sx = Math.max(x + 14, fatti ? lungo : 18), destra = sx > W * 0.62;
            pz += '<a class="pf-pros" href="' + apri(pros[0]) + '" draggable="false" style="' + (destra ? 'right:' + (fine ? 92 : 18) + 'px;text-align:right;max-width:' + f1(W - 110 - lungo) : 'left:' + f1(sx) + 'px;max-width:' + f1(W - sx - (fine ? 96 : 18))) + 'px"><small>' + esc(t('prossimo')) + '</small><b>' + esc(pros[1]) + '</b></a>';
            if (fine) pz += '<button type="button" class="pf-altri" data-f="altri">' + esc(t('altri', { n: fine })) + '</button>';
        }
    }
    return { html: o.svg + pz, y: o.y, f: f, fatti: fatti, n: F.length };
}
/* i puntini sotto le pagine che si scorrono di lato: al piu' nove. c = i colori, nomi = i nomi */
function punti(c, nomi, ora) {
    var n = c.length; if (n < 2) return '';
    var a = Math.max(0, Math.min(ora - 4, n - 9)), z = Math.min(n, a + 9), h = '';
    for (var i = a; i < z; i++) h += '<button type="button" data-f="vai" data-v="' + i + '" aria-label="' + esc(nomi[i]) + '"' + (i === ora ? ' aria-current="true"' : '') + '><i style="' + (i === ora ? 'background:' + c[i] : '') + '"></i></button>';
    return h;
}
return { onda: onda, linea: linea, campo: campo, punti: punti, esc: esc, hm: hm, adatta: adatta, rgb: rgb, hex: hex, mix: mix, lum: lum, tinta: tinta, scuro: scuro, nome: nome };
})();
