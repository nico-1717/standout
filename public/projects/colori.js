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
var uno = 0;
/* v = le settimane; w, h = la misura; sotto = quanto resta pieno sotto l'onda; f = fin dove si e' arrivati (0…1);
   s = tema scuro. Torna il disegno e l'altezza del punto. */
function onda(v, w, h, sotto, f, c, tratto, s) {
    v = morbide(v);
    var m = Math.max.apply(null, v), hh = h - sotto, n = v.length - 1, Y = function (x) { return hh - 4 - (m ? x / m : 0) * (hh - 8); };
    var d = 'M0 ' + f1(Y(v[0])); for (var i = 1; i <= n; i++) { var xm = f1((i - 0.5) * w / n); d += 'C' + xm + ' ' + f1(Y(v[i - 1])) + ' ' + xm + ' ' + f1(Y(v[i])) + ' ' + f1(i * w / n) + ' ' + f1(Y(v[i])); }
    var x = f * n, k = Math.min(Math.floor(x), n - 1), q = x - k, e = q * q * (3 - 2 * q), y = Y(v[k]) * (1 - e) + Y(v[k + 1]) * e, id = 'pfo' + (++uno), piena = d + 'L' + w + ' ' + h + 'L0 ' + h + 'Z', T = tinta(c);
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
return { onda: onda, hm: hm, adatta: adatta, rgb: rgb, hex: hex, mix: mix, lum: lum, tinta: tinta, scuro: scuro, nome: nome };
})();
