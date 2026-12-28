/* =====================================================================
   STANDOUT — PRIMA.JS: la prima pagina dei Progetti
     - in cima la ricerca, Elenco e Calendario
     - il progetto grande: il nome, l'onda delle ultime dodici settimane tagliata in un pezzo per sotto-progetto, il punto
       bianco dove si e' arrivati; si scorre di lato fra i progetti
     - i preferiti, pastiglie che partono con un tocco; la stella apre la finestra per ordinarli, toglierli, aggiungerne
     - tutti i progetti, ognuno con la sua onda e il suo punto
   I dati arrivano con la pagina (lib/progetti_prima.php, window.PRIMA). L'app ha la stessa pagina.
   ===================================================================== */
(function () {
'use strict';
var D = window.PRIMA, C = window.StandoutColori, host = document.getElementById('pfPagina');
if (!D || !C) return;
function t(k, v) { return window.T('prima.' + k, v); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (e) {} }
/* 2468h 24m, come nel resto della pagina */
function hm(s) { var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return s <= 0 ? '0m' : h ? h + 'h' + (m ? ' ' + m + 'm' : '') : m ? m + 'm' : '<1m'; }

/* ---------------- i progetti ---------------- */
var N = {}, K = {};
D.nodi.forEach(function (x) { N[x[0]] = { id: x[0], padre: x[1], nome: x[2], colore: x[3], fatto: x[4], sec: x[5] }; });
D.nodi.forEach(function (x) { var p = N[x[1]] ? x[1] : 0; (K[p] = K[p] || []).push(x[0]); });
/* i sotto-progetti: prima i fatti (la parte accesa dell'onda), poi gli altri */
function figli(id) { var f = K[id] || []; return f.filter(function (x) { return N[x].fatto; }).concat(f.filter(function (x) { return !N[x].fatto; })); }
function parte(id) { var f = K[id] || [], n = f.filter(function (x) { return N[x].fatto; }).length; return N[id].fatto ? 1 : f.length ? n / f.length : 0; }
function dove(id) { var l = []; for (var a = N[id].padre, g = 0; N[a] && g++ < 60; a = N[a].padre) l.unshift(N[a].nome); return l.join(' · '); }
function apri(id) { return 'progetti.php?id=' + id; }
function avvia(id) { var m = D.oggi[id]; return 'pomodoro.php?project_id=' + id + (m ? '&min=' + Math.min(600, m) : '') + '&auto=1'; }

/* ---------------- le icone ---------------- */
var IC = { stella: '<path d="M12 3.4l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>', piu: '<path d="M12 5v14M5 12h14"/>', ok: '<path d="M5 12.5l4.6 4.6L19 7.4"/>', giu: '<path d="m6 9 6 6 6-6"/>', dx: '<path d="m9 6 6 6-6 6"/>' };
function ic(n, s, w, pieno) { return '<svg aria-hidden="true" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="' + (pieno ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="' + (w || 2.4) + '" stroke-linecap="round" stroke-linejoin="round">' + IC[n] + '</svg>'; }
function via(s) { return '<svg aria-hidden="true" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12.5-7.5z"/></svg>'; }

/* ---------------- l'onda ---------------- */
var S = true, uno = 0;
function f1(x) { return Math.round(x * 10) / 10; }
/* v = le settimane; w, h = la misura; sotto = quanto resta pieno sotto l'onda; f = fin dove si e' arrivati (0…1) */
function onda(v, w, h, sotto, f, c, tratto) {
    var m = Math.max.apply(null, v), hh = h - sotto, n = v.length - 1, Y = function (x) { return hh - 4 - (m ? x / m : 0) * (hh - 8); };
    var d = 'M0 ' + f1(Y(v[0])); for (var i = 1; i <= n; i++) { var xm = f1((i - 0.5) * w / n); d += 'C' + xm + ' ' + f1(Y(v[i - 1])) + ' ' + xm + ' ' + f1(Y(v[i])) + ' ' + f1(i * w / n) + ' ' + f1(Y(v[i])); }
    var x = f * n, k = Math.min(Math.floor(x), n - 1), q = x - k, e = q * q * (3 - 2 * q), y = Y(v[k]) * (1 - e) + Y(v[k + 1]) * e, id = 'pfo' + (++uno), piena = d + 'L' + w + ' ' + h + 'L0 ' + h + 'Z', T_ = C.tinta(c);
    return { y: y, svg: '<svg class="pf-onda" aria-hidden="true" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '"><path d="' + piena + '" fill="' + c + '" opacity="' + (S ? 0.2 : 0.22) + '"/><path d="' + d + '" fill="none" stroke="' + c + '" stroke-opacity=".6" stroke-width="' + tratto + '" stroke-linecap="round"/>'
        + (f > 0 ? '<clipPath id="' + id + '"><rect width="' + f1(w * f) + '" height="' + h + '"/></clipPath><g clip-path="url(#' + id + ')"><path d="' + piena + '" fill="' + T_.pieno + '"/><path d="' + d + '" fill="none" stroke="' + (S ? C.mix(c, '#ffffff', 0.85) : T_.pieno) + '" stroke-width="' + (tratto + 0.4) + '"/></g>' : '') + '</svg>' };
}
/* le settimane ammorbidite con quelle accanto: chi studia a singhiozzo ha un'onda, non degli spilli */
function settimane(id) { var v = D.w[id] || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; return v.map(function (x, i) { return ((i ? v[i - 1] : x) + 2 * x + (i < 11 ? v[i + 1] : x)) / 4; }); }
function questa(id) { return (D.w[id] || [])[11] || 0; }

/* =====================================================================
   IL PROGETTO GRANDE
   ===================================================================== */
var ora = Math.max(0, D.radici.indexOf(D.primo));
var ALTA = 146, SOTTO = 46;
function grande(id, W) {
    var n = N[id], v = settimane(id), f = parte(id), F = figli(id), fatti = F.filter(function (x) { return N[x].fatto; }).length, o = onda(v, W, ALTA, SOTTO, f, n.colore, 2.6), T_ = C.tinta(n.colore), sett = questa(id), pz = '', i;
    if (F.length && F.length <= 5) {        // ogni pezzo ha il suo nome
        F.forEach(function (x, k) { pz += '<a class="pf-pezzo' + (N[x].fatto || n.fatto ? ' fatto' : '') + '" href="' + apri(x) + '" style="left:' + f1(k * W / F.length) + 'px;width:' + f1(W / F.length) + 'px">' + (N[x].fatto ? ic('ok', 13, 3.4) : '') + '<span>' + esc(N[x].nome) + '</span></a>'; });
    } else if (F.length) {                  // da sei in su: una linea per ciascuno, e il nome solo del prossimo
        for (i = 1; i < F.length; i++) pz += '<i class="pf-taglio" style="left:' + f1(i * W / F.length) + 'px;opacity:' + (F.length < 20 ? 0.5 : 0.3) + '"></i>';
        var x = f * W, pros = F[fatti], fine = F.length - fatti - 1, testo = t('fatti', { n: fatti }), lungo = 40 + testo.length * 8;
        if (fatti) pz += '<span class="pf-fatti">' + ic('ok', 13, 3.4) + esc(testo) + '</span>';
        if (pros && !n.fatto) {
            var sx = Math.max(x + 14, fatti ? lungo : 18), destra = sx > W * 0.62;
            pz += '<a class="pf-pros" href="' + apri(pros) + '" style="' + (destra ? 'right:' + (fine ? 92 : 18) + 'px;text-align:right;max-width:' + f1(W - 110 - lungo) : 'left:' + f1(sx) + 'px;max-width:' + f1(W - sx - (fine ? 96 : 18))) + 'px"><small>' + esc(t('prossimo')) + '</small><b>' + esc(N[pros].nome) + '</b></a>';
            if (fine) pz += '<button type="button" class="pf-altri" data-f="altri">' + esc(t('altri', { n: fine })) + '</button>';
        }
    }
    return '<section class="pf-uno" data-id="' + id + '" aria-label="' + esc(n.nome) + '"><div class="pf-nome"><a href="' + apri(id) + '"><b style="color:' + C.nome(n.colore, S) + '">' + esc(n.nome) + '</b><small>' + esc(n.sec ? sett ? t('in_tutto_sett', { a: hm(n.sec), b: hm(sett) }) : t('in_tutto', { a: hm(n.sec) }) : t('mai')) + '</small></a>'
        + '<a class="pf-via" href="' + avvia(id) + '" style="background:' + T_.pieno + '" aria-label="' + esc(t('avvia', { n: n.nome })) + '">' + via(22) + '</a></div>'
        + '<div class="pf-campo" style="height:' + ALTA + 'px"><a class="pf-tutta" href="' + apri(id) + '" tabindex="-1" aria-hidden="true"></a>' + o.svg + pz
        + '<button type="button" class="pf-punto" data-f="punto" style="left:' + f1(Math.max(14, Math.min(W - 14, W * f))) + 'px;top:' + f1(o.y) + 'px;--c:' + n.colore + '" aria-label="' + esc(t('n_di_m', { n: fatti, m: F.length })) + '"' + (F.length ? '' : ' disabled') + '><i></i></button></div></section>';
}
/* un nome lungo si rimpicciolisce finche' sta su una riga; se non basta va a capo */
function nomiGrandi() {
    host.querySelectorAll('.pf-nome').forEach(function (r) {
        var b = r.querySelector('b'), a = b.parentNode; b.classList.remove('lungo'); b.style.fontSize = '';
        for (var z = 54; z >= 34 && b.scrollWidth > a.clientWidth; z -= 2) b.style.fontSize = z + 'px';
        if (b.scrollWidth > a.clientWidth) b.classList.add('lungo');
    });
}
function punti() {
    var n = D.radici.length; if (n < 2) return '';
    var a = Math.max(0, Math.min(ora - 4, n - 9)), z = Math.min(n, a + 9), h = '';
    for (var i = a; i < z; i++) h += '<button type="button" data-f="vai" data-v="' + i + '" aria-label="' + esc(N[D.radici[i]].nome) + '"' + (i === ora ? ' aria-current="true"' : '') + '><i style="' + (i === ora ? 'background:' + N[D.radici[i]].colore : '') + '"></i></button>';
    return h;
}

/* =====================================================================
   I PREFERITI E TUTTI I PROGETTI
   ===================================================================== */
function pastiglia(id) {
    var n = N[id], T_ = C.tinta(n.colore), d = D.d7[id] || [0, 0, 0, 0, 0, 0, 0], quanti = d.reduce(function (a, b) { return a + b; }, 0);
    return '<div class="pf-pas" style="background:' + (S ? T_.scuro : T_.chiaro) + ';color:' + (S ? '#fff' : T_.inchiostro) + '"><a class="pf-sotto" href="' + apri(id) + '" aria-label="' + esc(n.nome) + '"></a><a class="pf-tondo" href="' + avvia(id) + '" style="background:' + T_.pieno + '" aria-label="' + esc(t('avvia', { n: n.nome })) + '">' + via(13) + '</a><b><span>' + esc(n.nome) + '</span></b>'
        + '<span class="pf-d7" role="img" aria-label="' + esc(t('giorni7', { n: quanti })) + '">' + d.map(function (x) { return '<i style="background:' + (x ? (S ? C.mix(n.colore, '#ffffff', 0.85) : T_.pieno) : S ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.14)') + '"></i>'; }).join('') + '</span></div>';
}
function riga(id, W) {
    var n = N[id], f = parte(id), o = onda(settimane(id), W, 36, 0, f, n.colore, 2.2);
    return '<a class="pf-riga-p" href="' + apri(id) + '"><span class="r"><b style="color:' + C.nome(n.colore, S) + '">' + esc(n.nome) + '</b><em>' + (n.sec ? hm(n.sec) : '–') + '</em></span><span class="o">' + o.svg + '<i style="left:' + f1(Math.max(7, Math.min(W - 7, W * f))) + 'px;top:' + f1(o.y) + 'px;border-color:' + n.colore + '"></i></span></a>';
}

/* =====================================================================
   LA PAGINA
   ===================================================================== */
var largo = 0;
function disegna() {
    if (!host) return;
    S = C.scuro(); var W = host.clientWidth; largo = W; var Wr = W - 2 * bordo();
    chiudiBolla();
    host.innerHTML = '<div class="pf-eroe" tabindex="-1">' + D.radici.map(function (id) { return grande(id, W); }).join('') + '</div><div class="pf-punti">' + punti() + '</div>'
        + '<div class="pf-lab"><span>' + esc(t('preferiti')) + '</span><button type="button" class="pf-stella" data-f="stella" aria-label="' + esc(t('preferiti')) + '">' + ic('stella', 21, 1.6, 1) + '</button></div>'
        + (D.pref.length ? '<div class="pf-pref">' + D.pref.map(pastiglia).join('') + '</div>' : '<p class="pf-vuoto">' + esc(t('nessun_pref')) + '</p>')
        + '<div class="pf-lab tutti"><span>' + esc(t('tutti')) + '</span><button type="button" class="pf-piu" data-f="nuovo" aria-label="' + esc(t('nuovo')) + '">' + ic('piu', 20, 2.4) + '</button></div>'
        + '<div class="pf-righe">' + D.radici.map(function (id) { return riga(id, Wr); }).join('') + '</div><button type="button" class="pf-nuovo" id="pfNuovo">' + ic('piu', 18, 2.4) + esc(t('nuovo')) + '</button>';
    nomiGrandi(); mettiEroe(false);
    var e = host.querySelector('.pf-eroe'); e.addEventListener('scroll', function () {
        var i = Math.round(e.scrollLeft / e.clientWidth); if (i === ora || i < 0 || i >= D.radici.length) return;
        ora = i; host.querySelector('.pf-punti').innerHTML = punti(); alzaEroe(true); chiudiBolla();
    }, { passive: true });
}
function bordo() { var b = parseFloat(getComputedStyle(host).getPropertyValue('--pf-b')); return isNaN(b) ? 20 : b; }
function mettiEroe(piano) { var e = host.querySelector('.pf-eroe'); e.scrollTo({ left: ora * e.clientWidth, behavior: piano ? 'smooth' : 'instant' }); alzaEroe(piano); }
/* i progetti col nome su due righe sono piu' alti: la striscia prende l'altezza di quello che si guarda */
function alzaEroe(piano) { var e = host.querySelector('.pf-eroe'), u = e.children[ora]; if (!u) return; e.style.transition = piano ? 'height .25s' : 'none'; e.style.height = u.offsetHeight + 'px'; }

var AZ = {
    vai: function (v) { ora = +v; mettiEroe(true); host.querySelector('.pf-punti').innerHTML = punti(); },
    punto: function (v, b) { bolla(b, false); }, altri: function (v, b) { bolla(b, true); },
    stella: function () { finestraStella(false); },
    nuovo: function () { var b = document.getElementById('pfNuovo'); b.scrollIntoView({ block: 'center', behavior: 'smooth' }); if (window.prNuovoProgetto) window.prNuovoProgetto(b); }
};
if (host) {
    host.addEventListener('click', function (e) {
        var b = e.target.closest('[data-f]'); if (b && AZ[b.getAttribute('data-f')]) { buzz(5); AZ[b.getAttribute('data-f')](b.getAttribute('data-v'), b); return; }
        if (e.target.closest('#pfNuovo') && window.prNuovoProgetto) window.prNuovoProgetto(document.getElementById('pfNuovo'));
    });
}

/* ---------------- la bolla del punto: quanto tempo ha preso ogni sotto-progetto ---------------- */
var bollaEl = null, apertiFatti = false;
function chiudiBolla() { if (!bollaEl) return; var b = bollaEl; bollaEl = null; b.remove(); }
function bolla(da, soloDaFare) {
    var gia = bollaEl && bollaEl._chi === da; chiudiBolla(); if (gia) return; apertiFatti = false;
    var sez = da.closest('.pf-uno'), id = +sez.dataset.id, campo = sez.querySelector('.pf-campo').getBoundingClientRect(), p = sez.querySelector('.pf-punto').getBoundingClientRect(), h = host.getBoundingClientRect(), T_ = C.tinta(N[id].colore), el = document.createElement('div');
    el.className = 'pf-bolla'; el._chi = da; el.style.top = (campo.bottom - h.top + 9) + 'px'; bollaEl = el; host.appendChild(el);
    var x = soloDaFare ? da.getBoundingClientRect() : p;
    el.style.setProperty('--x', Math.max(18, Math.min(h.width - 58, x.left + x.width / 2 - h.left - bordo())) + 'px');
    function r(k, max) {
        var n = N[k]; return '<div class="r' + (n.fatto ? ' fatto' : '') + '"><button type="button" class="pf-spunta' + (n.fatto ? ' on' : '') + '" data-b="spunta" data-v="' + k + '" style="--c:' + N[id].colore + '" aria-pressed="' + !!n.fatto + '" aria-label="' + esc(n.nome) + '">' + (n.fatto ? ic('ok', 13, 3.6) : '') + '</button><a href="' + apri(k) + '"><span><b>' + esc(n.nome) + '</b><em>' + hm(n.sec) + '</em></span><i><u style="width:' + (n.sec ? Math.max(1.5, n.sec / max * 100) : 0).toFixed(1) + '%;background:' + (n.fatto ? N[id].colore : S ? C.mix(N[id].colore, '#ffffff', 0.6) : T_.pieno) + '"></u></i></a></div>';
    }
    el._fai = function () {
        var F = figli(id), si = F.filter(function (k) { return N[k].fatto; }), no = F.filter(function (k) { return !N[k].fatto; }), per = function (a, b) { return N[b].sec - N[a].sec; }; si.sort(per); no.sort(per);
        var L = soloDaFare ? no : si.concat(no), max = Math.max.apply(null, [0].concat(L.map(function (k) { return N[k].sec; }))), tot = si.reduce(function (a, k) { return a + N[k].sec; }, 0), maxF = si.length ? N[si[0]].sec : 0;
        var in_ = el.firstChild, s = in_ ? in_.scrollTop : 0;
        el.innerHTML = '<div class="in"><div class="t"><b>' + esc(soloDaFare ? t('da_fare') : t('n_di_m', { n: si.length, m: F.length })) + '</b><span>' + (soloDaFare ? no.length : hm(N[id].sec)) + '</span></div><div class="l">' + L.map(function (k) { return r(k, max); }).join('') + '</div>'
            + (soloDaFare && si.length ? '<button type="button" class="chiusi" data-b="fatti" aria-expanded="' + apertiFatti + '"><span class="pf-spunta on" style="--c:' + N[id].colore + '">' + ic('ok', 13, 3.6) + '</span><b>' + esc(t('fatti', { n: si.length })) + '</b><em>' + hm(tot) + '</em>' + ic('giu', 16) + '</button>' + (apertiFatti ? '<div class="l">' + si.map(function (k) { return r(k, maxF); }).join('') + '</div>' : '') : '') + '</div>'; el.firstChild.scrollTop = s;
    };
    el._fai();
    el.addEventListener('click', function (e) {
        var b = e.target.closest('[data-b]'); if (!b) return; var k = +b.getAttribute('data-v');
        if (b.getAttribute('data-b') === 'fatti') { apertiFatti = !apertiFatti; el._fai(); return; }
        spunta(k);
    });
    requestAnimationFrame(function () { el.classList.add('su'); var b = el.getBoundingClientRect(); if (b.bottom > window.innerHeight - 20) window.scrollBy({ top: Math.min(b.bottom - window.innerHeight + 20, b.top - 120), behavior: 'smooth' }); });
}
document.addEventListener('pointerdown', function (e) { if (bollaEl && !bollaEl.contains(e.target) && !(e.target.closest && e.target.closest('.pf-punto, .pf-altri'))) chiudiBolla(); });
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { chiudiBolla(); chiudiStella(); } });
/* fatto / da fare: il server gira fra tre stati, si va avanti finche' non e' quello giusto */
function manda(az, corpo) { return fetch('progetti.php?ajax=' + az, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(corpo).toString() }).then(function (r) { return r.json(); }); }
function spunta(k) {
    var vuoi = !N[k].fatto; N[k].fatto = vuoi ? 1 : 0; buzz(10); if (bollaEl) bollaEl._fai();
    var gira = function (n) { return manda('toggle_stato', { project_id: k }).then(function (r) { if (!r || !r.success) throw 0; if ((r.stato === 'completed') !== vuoi && n < 3) return gira(n + 1); }); };
    gira(0).then(function () { rifaiGrande(N[k].padre); }).catch(function () { N[k].fatto = vuoi ? 0 : 1; if (bollaEl) bollaEl._fai(); toast(t('errore')); });
}
function rifaiGrande(id) {
    var sez = host.querySelector('.pf-uno[data-id="' + id + '"]'); if (!sez) return; var tmp = document.createElement('div'); tmp.innerHTML = grande(id, largo); sez.querySelector('.pf-campo').replaceWith(tmp.querySelector('.pf-campo'));
    var i = D.radici.indexOf(id), r = host.querySelectorAll('.pf-riga-p')[i]; if (r) { tmp.innerHTML = riga(id, largo - 2 * bordo()); r.replaceWith(tmp.firstChild); }
}
function toast(m) { if (window.prToast) window.prToast(m); }

/* =====================================================================
   LA FINESTRA DELLA STELLA
   ===================================================================== */
var st = null;
function chiudiStella() { if (!st) return; var x = st; st = null; x.classList.remove('su'); setTimeout(function () { x.remove(); }, 200); if (nuovi) location.reload(); else rifaiPreferiti(); }
function rifaiPreferiti() { var y = window.scrollY; disegna(); window.scrollTo(0, y); }
function finestraStella(modifica) {
    if (!st) {
        st = document.createElement('div'); st.className = 'pf-velo'; st.setAttribute('data-sb-popup', ''); st.innerHTML = '<div class="pf-fin" role="dialog" aria-modal="true" aria-label="' + esc(t('preferiti')) + '"></div>'; document.body.appendChild(st);
        var b = host.querySelector('.pf-stella').getBoundingClientRect(), f = st.firstChild, sotto = window.innerHeight - b.bottom;
        f.style.right = Math.max(12, window.innerWidth - b.right - 6) + 'px';
        if (sotto > 320 || sotto > b.top) { f.style.top = (b.bottom + 6) + 'px'; f.style.maxHeight = (sotto - 26) + 'px'; f.style.transformOrigin = '100% 0'; } else { f.style.bottom = (window.innerHeight - b.top + 6) + 'px'; f.style.maxHeight = (b.top - 26) + 'px'; f.style.transformOrigin = '100% 100%'; }
        requestAnimationFrame(function () { if (st) st.classList.add('su'); });
        st.addEventListener('click', function (e) {
            if (e.target === st) { chiudiStella(); return; }
            var b = e.target.closest('[data-s]'); if (!b) return; buzz(5); var a = b.getAttribute('data-s'), v = +b.getAttribute('data-v');
            if (a === 'mod') finestraStella(true); else if (a === 'fine') finestraStella(false); else if (a === 'piu') aggiungi(); else if (a === 'via') preferito(v, false);
        });
        trascina(st);
    }
    st._mod = modifica;
    var f = st.firstChild, s = f.querySelector('.l') ? f.querySelector('.l').scrollTop : 0;
    f.innerHTML = '<div class="t"><b>' + esc(t(modifica ? 'modifica_pref' : 'preferiti')) + '</b>' + (modifica ? '<button type="button" data-s="fine">' + esc(t('fine')) + '</button>' : (D.pref.length ? '<button type="button" data-s="mod">' + esc(t('modifica')) + '</button>' : '') + '<button type="button" class="q" data-s="piu" aria-label="' + esc(t('aggiungi_pref')) + '">' + ic('piu', 21, 2.6) + '</button>') + '</div>'
        + '<div class="l">' + D.pref.map(function (id) {
            var n = N[id], T_ = C.tinta(n.colore), m = D.oggi[id], d = dove(id);
            return '<div class="v" data-id="' + id + '" style="background:' + C.mix(n.colore, S ? '#1A1A1D' : '#ffffff', S ? 0.3 : 0.2) + '">' + (modifica ? '<button type="button" class="togli" data-s="via" data-v="' + id + '" aria-label="' + esc(t('togli', { n: n.nome })) + '"><i></i></button>' : '') + '<a' + (modifica ? '' : ' href="' + apri(id) + '"') + '>' + (d ? '<small style="color:' + (S ? T_.chiaro : T_.inchiostro) + '">' + esc(d) + '</small>' : '') + '<b>' + esc(n.nome) + '</b></a>'
                + (modifica ? (D.ordina && D.pref.length > 1 ? '<span class="presa" aria-hidden="true"><i></i><i></i><i></i></span>' : '') : (m ? '<em>' + hm(m * 60) + '</em>' : '') + '<a class="pf-tondo" href="' + avvia(id) + '" style="background:' + T_.pieno + '" aria-label="' + esc(t('avvia', { n: n.nome })) + '">' + via(14) + '</a>') + '</div>';
        }).join('') + (D.pref.length ? '' : '<p class="pf-vuoto">' + esc(t('nessun_pref')) + '</p>') + '</div>'
        + (modifica || !D.pref.length ? '<button type="button" class="agg" data-s="piu">' + ic('piu', 17, 2.6) + esc(t('aggiungi_pref')) + '</button>' : '');
    f.querySelector('.l').scrollTop = s;
}
function preferito(id, si) {
    var era = D.pref.slice(); D.pref = D.pref.filter(function (x) { return x !== id; }); if (si) { D.pref.push(id); D.d7[id] = D.d7[id] || [0, 0, 0, 0, 0, 0, 0]; }
    if (st) finestraStella(st._mod);
    manda('toggle_favorite', { project_id: id, value: si ? 1 : 0 }).then(function (r) { if (!r || !r.ok) throw 0; }).catch(function () { D.pref = era; if (st) finestraStella(st._mod); toast(t('errore')); });
}
/* il selettore di sempre: qui un tocco su un progetto accende o spegne la sua stella */
var nuovi = false;
function aggiungi() { var ov = document.getElementById('ps-modal-stelle'); if (ov && window.psOpen) window.psOpen(ov); }
document.addEventListener('projectfavorite', function (e) {
    var id = e.detail.id; if (!N[id]) { nuovi = true; return; }   // creato adesso dal selettore: chiudendo la pagina si rifa'
    D.pref = D.pref.filter(function (x) { return x !== id; }); if (e.detail.on) { D.pref.push(id); D.d7[id] = D.d7[id] || [0, 0, 0, 0, 0, 0, 0]; }
    if (st) finestraStella(st._mod); else rifaiPreferiti();
});
/* si ordinano trascinando le tre linee */
function trascina(el) {
    var g = null;
    el.addEventListener('pointerdown', function (e) {
        var p = e.target.closest('.presa'); if (!p) return; e.preventDefault(); var v = p.closest('.v'), l = v.parentNode;
        g = { v: v, l: l, y: e.clientY, da: D.pref.indexOf(+v.dataset.id), h: v.offsetHeight + 7 }; g.a = g.da; v.classList.add('su'); buzz(12); try { el.setPointerCapture(e.pointerId); } catch (x) {}
    });
    el.addEventListener('pointermove', function (e) {
        if (!g) return; var dy = e.clientY - g.y, vv = g.l.querySelectorAll('.v'), a = Math.max(0, Math.min(vv.length - 1, g.da + Math.round(dy / g.h)));
        g.v.style.transform = 'translateY(' + dy + 'px)';
        if (a !== g.a) { g.a = a; buzz(4); vv.forEach(function (x, i) { if (x !== g.v) x.style.transform = i > g.da && i <= a ? 'translateY(' + -g.h + 'px)' : i < g.da && i >= a ? 'translateY(' + g.h + 'px)' : ''; }); }
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { el.addEventListener(n, function () {
        if (!g) return; var x = g; g = null; if (x.a === x.da) { finestraStella(true); return; }
        var id = D.pref.splice(x.da, 1)[0]; D.pref.splice(x.a, 0, id); finestraStella(true); manda('ordina_preferiti', { ids: D.pref.join(',') }).catch(function () { toast(t('errore')); });
    }); });
}

/* =====================================================================
   LA RICERCA
   ===================================================================== */
var campo = document.getElementById('pfCerca'), ris = null;
function piega(s) { return Array.from(String(s || '')).map(function (c) { var p = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); return p.length === c.length ? p : c.toLowerCase().slice(0, c.length); }).join(''); }
function cerca() {
    var q = piega(campo.value.trim());
    document.body.classList.toggle('pf-cercando', !!q);
    if (!q) { if (ris) { ris.remove(); ris = null; } return; }
    if (!ris) { ris = document.createElement('div'); ris.className = 'pf-ris'; document.querySelector('.page').prepend(ris); }
    S = C.scuro();
    var L = D.nodi.map(function (x) { return N[x[0]]; }).filter(function (n) { return piega(n.nome).indexOf(q) >= 0; }).sort(function (a, b) { return piega(a.nome).indexOf(q) - piega(b.nome).indexOf(q) || a.fatto - b.fatto || b.sec - a.sec; }).slice(0, 60);
    ris.innerHTML = L.map(function (n) { var i = piega(n.nome).indexOf(q), l = q.length, d = dove(n.id); return '<a href="' + apri(n.id) + '" class="' + (n.fatto ? 'fatto' : '') + '"><i style="background:' + n.colore + '"></i><span><b>' + esc(n.nome.slice(0, i)) + '<mark>' + esc(n.nome.slice(i, i + l)) + '</mark>' + esc(n.nome.slice(i + l)) + '</b>' + (d ? '<small>' + esc(d) + '</small>' : '') + '</span><em>' + (n.sec ? hm(n.sec) : '') + '</em></a>'; }).join('') || '<p class="pf-vuoto">' + esc(t('nessuno')) + '</p>';
    window.scrollTo(0, 0);
}
if (campo) {
    campo.addEventListener('input', cerca);
    campo.addEventListener('keydown', function (e) { if (e.key === 'Enter' && ris) { var a = ris.querySelector('a'); if (a) location.href = a.href; } if (e.key === 'Escape') { campo.value = ''; cerca(); campo.blur(); } });
}

disegna();
var att = null;
window.addEventListener('resize', function () { clearTimeout(att); att = setTimeout(function () { if (host && host.clientWidth !== largo) disegna(); }, 90); });
try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', disegna); document.fonts.ready.then(function () { if (host) { nomiGrandi(); alzaEroe(false); } }); } catch (e) {}
window.addEventListener('pageshow', function (e) { if (e.persisted && campo && campo.value) cerca(); });
})();
