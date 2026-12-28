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
return { rgb: rgb, hex: hex, mix: mix, lum: lum, tinta: tinta, scuro: scuro, nome: nome };
})();
