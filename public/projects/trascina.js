/* =====================================================================
   STANDOUT — TRASCINA.JS: spostare i sotto-progetti
     - tenuta premuta, la riga si stacca. Lasciata li' si sceglie (da li' in poi un tocco ne sceglie altre); se il dito si muove,
       segue il dito. Col mouse basta premere e spostarsi.
     - si lascia in un posto preciso, a qualunque livello: le altre fanno posto dove andra'; di lato il dito cambia il livello.
     - tenuta sopra un progetto ci va dentro; se e' chiuso, dopo un po' si apre.
     - se ce ne sono di scelte, si spostano tutte insieme.
   Si salva in fondo (ajax=sposta), con «Annulla»; la lista poi si rifa' da sola senza ricaricare la pagina.
   Le regole del posto (sotto, livello, posto) sono le stesse dell'app: src/features/projects/treeDrop.ts.
   ===================================================================== */
(function () {
'use strict';
var L = document.getElementById('prList'), IO = L ? +L.getAttribute('data-parent') || 0 : 0;   // IO = il progetto aperto: i suoi figli sono il primo livello
if (!L || !IO) return;
var ATTESA = 320, PASSO = 30, NIDO = 260, MOLLA = 800, CURVA = 'cubic-bezier(.2,.8,.2,1)';
function t(k, v) { return window.T('progetti.' + k, v); }
function buzz(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }
function riga(w) { return w.querySelector(':scope > .pr-row'); }
function figli(w) { return w.querySelector(':scope > .pr-children'); }
function nome(w) { return ((w.querySelector('.pr-name') || w).textContent || '').replace(/\s+/g, ' ').trim(); }
function wrapDi(id) { return L.querySelector('.pr-row-wrap[data-id="' + id + '"]'); }
function sceglie() { return L.classList.contains('pr-sub-selecting'); }

/* ---------------- le regole: dove sta il dito, e che posto vuol dire ----------------
   R = le righe visibili senza quelle in mano: { id, liv, aperto, foglia, ferma, su, h }. ferma = una delle altre scelte: resta li'
   sbiadita, non puo' avere niente dentro. */
/* il dito a y: { posto: i } = prima della riga i; { su: i } = sopra la riga i. vuoto = lo spazio gia' fatto, dove si resta */
function sotto(R, y, vuoto) {
    if (vuoto && y >= vuoto.su && y < vuoto.su + vuoto.h) return { posto: vuoto.i };
    for (var i = 0; i < R.length; i++) {
        var r = R[i]; if (y >= r.su + r.h) continue;
        var q = (y - r.su) / r.h; return q < 0.3 ? { posto: i } : q > 0.7 ? { posto: i + 1 } : { su: i };
    }
    return { posto: R.length };
}
/* a che livello: quello di partenza se si puo', spostato di quanto il dito e' andato di lato. Dentro una riga che non ha ancora
   niente si entra solo andando a destra apposta */
function livello(R, i, liv0, salto) {
    var p = R[i - 1], n = R[i], min = n ? n.liv : 0, max = Math.max(min, p ? (p.aperto ? p.liv + 1 : p.liv) : 0);
    var tetto = p && p.foglia && !p.ferma ? Math.max(max, p.liv + 1) : max;
    return Math.max(min, Math.min(tetto, Math.max(min, Math.min(max, liv0)) + salto));
}
/* chi e' il padre in quel posto, e fra quali due fratelli */
function posto(R, i, liv, radice) {
    var padre = radice, prima = 0, dopo = 0, k;
    for (k = i - 1; k >= 0; k--) { if (R[k].liv < liv) { padre = R[k].id; break; } if (R[k].liv === liv && !R[k].ferma && !prima) prima = R[k].id; }
    for (k = i; k < R.length && R[k].liv >= liv; k++) if (R[k].liv === liv && !R[k].ferma) { dopo = R[k].id; break; }
    return { padre: padre, prima: prima, dopo: dopo };
}
window.PrPosto = { sotto: sotto, livello: livello, posto: posto };

/* ---------------- la pressione ---------------- */
var FUORI = '.pr-pomo-btn, .pr-pomo-run, .pr-note-tag, .pr-cat-tag, .pr-lang-tag, .pr-arrow, .pr-check, input, textarea';
var a = null, d = null;   // a = si sta premendo; d = la riga e' in mano
document.addEventListener('pointerdown', function (e) {
    var c = e.target.closest && e.target.closest('.pr-row-content'), w = c && c.closest('.pr-row-wrap');
    if (d || a || !w || !L.contains(w) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    var presa = e.target.closest('.pg-tre'); if (!presa && e.target.closest(FUORI)) return;
    a = { w: w, pid: e.pointerId, x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse', t: null };
    if (presa) { stacca(); return; }
    a.t = setTimeout(stacca, ATTESA);
    setTimeout(function () { if (a && a.w === w && a.t) w.classList.add('pr-arming'); }, 110);
}, { passive: true });
function molla() { if (!a) return; clearTimeout(a.t); a.w.classList.remove('pr-arming'); a = null; }
document.addEventListener('pointermove', function (e) {
    if (a && !d && e.pointerId === a.pid) {
        var dx = Math.abs(e.clientX - a.x), dy = Math.abs(e.clientY - a.y);
        if (a.mouse ? dx + dy > 6 : dx > 8 || dy > 8) { if (a.mouse && !sceglie()) stacca(); else { molla(); return; } }
    }
    if (d && e.pointerId === d.pid) muovi(e);
}, { passive: true });
/* staccata la riga, il telefono non deve scorrere la pagina */
document.addEventListener('touchmove', function (e) { if (d && e.cancelable) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', function (e) { if (e.target.closest && e.target.closest('#prList .pr-row-content')) e.preventDefault(); });
document.addEventListener('pointerup', function (e) { if (d && e.pointerId === d.pid) lascia(true); else molla(); }, { passive: true });
document.addEventListener('pointercancel', function (e) { if (d && e.pointerId === d.pid) lascia(false); else molla(); }, { passive: true });
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && d) lascia(false); });
/* dopo aver tenuto o spostato una riga arriva anche il clic sul nome, che aprirebbe il progetto: il primo si ferma qui */
function fermaIlClic() {
    var f = function (e) { e.stopPropagation(); e.preventDefault(); };
    document.addEventListener('click', f, true); setTimeout(function () { document.removeEventListener('click', f, true); }, 350);
}

/* ---------------- in mano ---------------- */
function stacca() {
    var p = a; a = null; if (!p) return; clearTimeout(p.t); p.w.classList.remove('pr-arming');
    var w = p.w;
    /* una riga dentro un progetto gia' scelto si muove con lui */
    if (sceglie() && w.classList.contains('pr-sub-locked')) { var su = w; while (su && !su.classList.contains('pr-sub-selected')) su = su.parentElement.closest('.pr-row-wrap'); if (su) w = su; }
    var nuova = sceglie() && !w.classList.contains('pr-sub-selected'); if (nuova) window.prToggleSubSelect(w.dataset.id);
    d = { w: w, pid: p.pid, x0: p.x, y0: p.y, x: p.x, y: p.y, mosso: false, nuova: nuova, preso: false };
    window.prDragging = true; document.body.classList.add('pr-dragging-now'); w.classList.add('pr-tenuta'); buzz(14);
}
/* il primo movimento: la riga esce dalla lista e resta un posto vuoto */
function parti() {
    var w = d.w; d.mosso = true; w.classList.remove('pr-tenuta');
    try { var s = getSelection(); if (s && s.removeAllRanges) s.removeAllRanges(); } catch (e) {}
    d.altri = sceglie() ? Array.prototype.filter.call(L.querySelectorAll('.pr-sub-selected'), function (x) { return x !== w; }) : [];
    d.tutti = Array.prototype.filter.call(L.querySelectorAll('.pr-row-wrap'), function (x) { return x === w || d.altri.indexOf(x) >= 0; });   // nell'ordine della lista
    d.liv0 = 0; for (var u = w.parentElement; u !== L; u = u.parentElement) if (u.classList.contains('pr-children')) d.liv0++;
    d.da = { box: w.parentElement, dopo: w.nextElementSibling };
    /* I rami che non c'entrano si chiudono: con i figli aperti, per salire di un posto bisognava attraversarne venti. La pagina
       viene riallineata, la riga resta sotto il dito. */
    var prima = riga(w).getBoundingClientRect().top; document.body.classList.add('pr-senza-transizioni', 'pr-in-mano'); d.riaprire = [];
    L.querySelectorAll('.pr-children').forEach(function (k) { if (k.contains(w) || k.classList.contains('collapsed')) return; ramo(k, false); d.riaprire.push(k); });
    scrollBy({ top: riga(w).getBoundingClientRect().top - prima, behavior: 'instant' });
    var r = riga(w).getBoundingClientRect();
    var c = w.cloneNode(true), k = figli(c); if (k) k.remove(); c.classList.remove('pr-sub-selected', 'pr-sub-locked', 'pr-nuovo'); c.classList.add('dragging'); c.removeAttribute('data-id');
    c.style.cssText += ';position:fixed;top:' + r.top + 'px;--l:' + r.left + 'px;--w:' + r.width + 'px;margin:0;padding:0;z-index:9001;transform:translate3d(0,0,0)';
    var dove = document.createElement('span'); dove.className = 'pr-drag-dove'; riga(c).appendChild(dove); d.dove = dove;
    if (d.tutti.length > 1) { var n = document.createElement('b'); n.className = 'pr-quanti'; n.textContent = d.tutti.length; c.appendChild(n); c.classList.add('tanti'); }
    document.body.appendChild(c); d.c = c; d.r = r; d.fy = 0; d.gira = -Math.min(1.2, 470 / r.width);   // storta di poco, anche quando e' larga
    var ph = document.createElement('div'); ph.className = 'pr-drag-ph'; ph.style.height = r.height + 'px'; w.before(ph); d.ph = ph; w.classList.add('pr-via');
    d.altri.forEach(function (x) { x.classList.add('pr-attesa'); });
    void L.offsetHeight; document.body.classList.remove('pr-senza-transizioni');
    misura(); d.i = d.R.filter(function (x) { return x.su < d.vuoto.su; }).length; d.vuoto.i = d.i; d.liv = d.liv0; d.dove0 = posto(d.R, d.i, d.liv, IO); d.fine = d.dove0; prende(d.fine.padre);
    c.offsetWidth; c.classList.add('su');
}
function ramo(k, apri) { k.classList.toggle('collapsed', !apri); var f = k.parentElement.querySelector(':scope > .pr-row .pr-arrow'); if (f) f.classList.toggle('open', apri); }
/* le righe visibili e dove stanno nella pagina, senza contare le animazioni in corso (offsetTop non le sente) */
function cima(e) { var y = 0; while (e) { y += e.offsetTop; e = e.offsetParent; } return y; }
function misura() {
    var R = []; (function giro(box, liv) {
        Array.prototype.forEach.call(box.children, function (w) {
            if (!w.classList.contains('pr-row-wrap') || w === d.w) return;
            var k = figli(w), ha = k && k.querySelector(':scope > .pr-row-wrap:not(.pr-via)'), ap = !!k && !k.classList.contains('collapsed') && !!(ha || k.contains(d.ph)), r = riga(w);
            R.push({ id: +w.dataset.id, w: w, r: r, liv: liv, aperto: ap, foglia: !ha, ferma: d.altri.indexOf(w) >= 0, su: cima(r), h: r.offsetHeight });
            if (k && !k.classList.contains('collapsed')) giro(k, liv + 1);
        });
    })(L, 0);
    d.R = R; d.vuoto = { su: cima(d.ph), h: d.ph.offsetHeight, i: d.vuoto ? d.vuoto.i : 0 };
}
/* cambia qualcosa nella lista e le righe scivolano al posto nuovo. Ogni riga si muove di quanto le manca rispetto a quella che la
   contiene, cosi' il filo si muove con lei. */
function scivola(cambia) {
    var tutte = d.R.map(function (x) { return x.w; }), prima = tutte.map(function (w) { return riga(w).getBoundingClientRect().top; });
    tutte.forEach(function (w) { if (w._va) { w._va.cancel(); w._va = null; } });
    cambia(); var di = new Map();
    tutte.forEach(function (w, i) { di.set(w, prima[i] - riga(w).getBoundingClientRect().top); });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    tutte.forEach(function (w) {
        var su = w.parentElement.closest('.pr-row-wrap'), y = di.get(w) - (su && di.has(su) ? di.get(su) : 0);
        if (Math.abs(y) > 0.5 && Math.abs(di.get(w)) < 2000) w._va = w.animate([{ transform: 'translateY(' + y + 'px)' }, { transform: 'none' }], { duration: 230, easing: CURVA });
    });
}
/* chi la prende si accende: il nome nel suo colore, e il filo arriva al posto vuoto (0 = nessuno) */
function prende(id) { L.querySelectorAll('.pr-prende').forEach(function (w) { w.classList.remove('pr-prende'); }); var w = id && id !== IO && wrapDi(id); if (w) w.classList.add('pr-prende'); }
/* il posto vuoto va dove andra' la riga: dentro il padre giusto, cosi' ha gia' il suo rientro e il suo filo */
function metti(i, liv) {
    var p = posto(d.R, i, liv, IO), box = L, k;
    if (p.padre !== IO) { var w = wrapDi(p.padre); box = figli(w); if (!box) { box = document.createElement('div'); box.className = 'pr-children pr-provvisorio'; w.appendChild(box); } }
    var rif = null; for (k = i; k < d.R.length && d.R[k].liv >= liv; k++) if (d.R[k].liv === liv) { rif = d.R[k].w; break; }
    if (!rif) rif = box.querySelector(':scope > .pr-add-line, :scope > .pr-add-in');
    scivola(function () { var era = d.ph.parentElement; box.insertBefore(d.ph, rif); if (era !== box && era.classList.contains('pr-provvisorio')) era.remove(); });
    d.i = i; d.liv = liv; d.fine = p; d.vuoto.i = i; misura(); d.vuoto.i = i; prende(p.padre);
    d.c.style.setProperty('--dx', (liv - d.liv0) * PASSO + 'px'); buzz(6);
}

/* ---------------- dentro un progetto ---------------- */
/* i posti fuori dalla lista: la riga «Sotto-progetti» (il primo livello) e i progetti qui sopra */
function altrove(x, y) {
    var els = document.elementsFromPoint(x, y);
    for (var i = 0; i < els.length; i++) {
        if (d.c.contains(els[i])) continue; var q = els[i].closest('.pr-crumb[data-drop-id]'), lab = els[i].closest('.pr-lab');
        if (q) return { el: q, id: +q.getAttribute('data-drop-id'), nome: q.textContent.replace(/\s+/g, ' ').trim() };
        if (lab) return { el: lab, id: IO, nome: '' };
        return null;
    }
    return null;
}
function dentro(b) {
    if (d.dentro && b && d.dentro.el === b.el) return;
    if (d.dentro) { d.dentro.el.classList.remove('pr-drop-dentro'); clearTimeout(d.molla); }
    d.dentro = b; d.c.classList.toggle('pr-drag-nido', !!b); d.dove.textContent = !b || b.w ? '' : b.nome ? t('drop_dentro', { nome: b.nome }) : t('drop_primo_livello');   // una riga si accende da sola
    document.body.classList.toggle('pr-va-dentro', !!b); prende(b ? 0 : d.fine.padre);
    if (!b) return;
    b.el.classList.add('pr-drop-dentro'); d.c.style.setProperty('--in', getComputedStyle(b.el).getPropertyValue('--row-color') || ''); buzz(10);
    var k = b.w && figli(b.w); if (k && k.classList.contains('collapsed')) d.molla = setTimeout(function () { if (!d || d.finita || d.dentro !== b) return; scivola(function () { ramo(k, true); }); d.riaprire = d.riaprire.filter(function (x) { return x !== k; }); dentro(null); misura(); d.vuoto.i = d.i = d.R.filter(function (x) { return x.su < d.vuoto.su; }).length; buzz(8); }, MOLLA);
}

/* ---------------- il movimento ---------------- */
function muovi(e) {
    if (d.finita) return;
    /* un dito fermo trema: finche' non si sposta davvero, la riga e' solo tenuta */
    if (!d.mosso && Math.abs(e.clientX - d.x0) + Math.abs(e.clientY - d.y0) < 7) return;
    if (!d.mosso) { d.x0 = e.clientX; d.y0 = e.clientY; parti(); }
    d.x = e.clientX; d.y = e.clientY;
    var su = d.y - 96, giu = innerHeight - 110 - d.y; d.v = su < 0 ? Math.max(-1, su / 80) : giu < 0 ? Math.min(1, -giu / 80) : 0;
    if (!d.raf) d.raf = requestAnimationFrame(passo);
}
function passo(ora) {
    if (!d || !d.mosso || d.finita) return; d.raf = null;
    if (d.v) { scrollBy({ top: d.v * 0.9 * Math.min(40, ora - (d.ora || ora - 16)), behavior: 'instant' }); d.raf = requestAnimationFrame(passo); d.ora = ora; } else d.ora = 0;
    d.fy = d.y - d.y0; d.c.style.transform = 'translate3d(' + Math.max(-14, Math.min(14, (d.x - d.x0) * 0.12)) + 'px,' + d.fy + 'px,0) rotate(' + d.gira + 'deg)';
    decidi();
}
function decidi() {
    var f = altrove(d.x, d.y); if (f) { d.cand = null; dentro(f.id === (+d.w.dataset.parent || 0) && f.id !== IO ? null : f); return; }
    var y = d.r.top + d.fy + d.r.height / 2 + scrollY, s = sotto(d.R, y, d.vuoto), manuale = !window.PR_OPZ || PR_OPZ.ordine === 'manuale';
    if (s.su !== undefined) {
        var r = d.R[s.su]; if (r.ferma) { d.cand = null; dentro(null); return; }
        if (d.dentro && d.dentro.w === r.w) return;
        if (!d.cand || d.cand.r.w !== r.w) { d.cand = { r: r, da: Date.now() }; dentro(null); setTimeout(function () { if (d && d.mosso && !d.finita && d.cand && d.cand.r.w === r.w) decidi(); }, NIDO + 15); return; }
        if (Date.now() - d.cand.da >= NIDO) dentro({ el: r.r, w: r.w, id: r.id, nome: nome(r.w) });
        return;
    }
    d.cand = null; dentro(null);
    if (!manuale) return;   // con un altro ordine il posto non lo sceglie il dito: si puo' solo andare dentro un progetto
    var dx = d.x - d.x0, liv = livello(d.R, s.posto, d.liv0, dx > 0 ? Math.floor((dx + 6) / PASSO) : Math.ceil((dx - 6) / PASSO));
    if (s.posto !== d.i || liv !== d.liv) metti(s.posto, liv);
}

/* ---------------- lasciata ---------------- */
function lascia(buona) {
    var D = d; if (D.finita) return; D.finita = true; if (D.raf) cancelAnimationFrame(D.raf); clearTimeout(D.molla); fermaIlClic(); window.prDragging = false;
    if (!D.mosso) {
        d = null; D.w.classList.remove('pr-tenuta'); document.body.classList.remove('pr-dragging-now');
        if (buona && !document.body.classList.contains('pg-riordina')) { if (!sceglie()) window.prToggleSubSelecting(); if (!D.nuova && !D.w.classList.contains('pr-sub-selected')) window.prToggleSubSelect(D.w.dataset.id); }
        return;
    }
    var ids = D.tutti.map(function (w) { return +w.dataset.id; }), b = buona && D.dentro, f = D.fine, mosse = null, testo = '';
    if (b) {
        mosse = ids.map(function (id) { return { id: id, padre: b.id, prima: 0, dopo: 0 }; });
        testo = ids.length > 1 ? (b.nome ? t('spostati_dentro', { n: ids.length, dove: b.nome }) : t('spostati_primo_livello', { n: ids.length })) : b.nome ? t('spostato_dentro', { nome: nome(D.w), dove: b.nome }) : t('spostato_primo_livello', { nome: nome(D.w) });
    } else if (buona && (ids.length > 1 || f.padre !== D.dove0.padre || f.prima !== D.dove0.prima || f.dopo !== D.dove0.dopo)) {
        mosse = ids.map(function (id, i) { return { id: id, padre: f.padre, prima: i ? ids[i - 1] : f.prima, dopo: f.dopo }; });
        var stesso = f.padre === D.dove0.padre, pn = f.padre === IO ? '' : nome(wrapDi(f.padre));
        testo = ids.length > 1 ? (pn ? t('spostati_dentro', { n: ids.length, dove: pn }) : t('spostati_primo_livello', { n: ids.length })) : stesso ? t('ordine_aggiornato') : pn ? t('spostato_dentro', { nome: nome(D.w), dove: pn }) : t('spostato_primo_livello', { nome: nome(D.w) });
    }
    if (!buona) { D.da.box.insertBefore(D.ph, D.w); }
    /* la riga si posa: nel posto vuoto, o dentro il progetto che la prende */
    var ora = D.c.getBoundingClientRect(), qui = (b ? b.el : D.ph).getBoundingClientRect(), dx = b ? qui.left + qui.width / 2 - ora.left - ora.width / 2 : 0, dy = b ? qui.top + qui.height / 2 - ora.top - ora.height / 2 : qui.top - D.r.top;
    D.c.style.transition = 'transform .24s ' + CURVA + ', opacity .24s ease, box-shadow .24s'; D.c.classList.add('pr-posando');
    D.c.style.transform = b ? 'translate3d(' + dx + 'px,' + (D.fy + dy) + 'px,0) scale(.3)' : 'translate3d(0,' + dy + 'px,0)'; if (b) { D.c.style.opacity = 0; b.el.classList.remove('pr-drop-dentro'); b.el.classList.add('pr-drop-preso'); }
    buzz(b ? [10, 30, 16] : 10);
    setTimeout(function () { posa(D, b, mosse, testo); }, 235);
}
function posa(D, b, mosse, testo) {
    document.body.classList.add('pr-senza-transizioni'); d = D;
    D.R.forEach(function (x) { if (x.w._va) x.w._va.cancel(); x.w._va = null; });
    var box = D.ph.parentElement, guarda = b ? b.el : D.w, prima = (b ? b.el : D.ph).getBoundingClientRect().top;
    if (mosse && b) {   // dentro: in fondo a quello che c'e' gia'
        box = b.w ? figli(b.w) : L; if (!box) { box = document.createElement('div'); box.className = 'pr-children collapsed'; b.w.appendChild(box); }
        if (b.w || b.id === IO) D.tutti.forEach(function (w) { box.insertBefore(w, box.querySelector(':scope > .pr-add-line')); w.dataset.parent = b.id; }); else D.tutti.forEach(function (w) { w.remove(); });
    } else if (mosse) D.tutti.forEach(function (w) { box.insertBefore(w, D.ph); w.dataset.parent = D.fine.padre; });
    D.ph.remove(); D.w.classList.remove('pr-via'); D.altri.forEach(function (w) { w.classList.remove('pr-attesa'); }); D.c.remove();
    L.querySelectorAll('.pr-provvisorio').forEach(function (k) { if (!k.children.length) k.remove(); else k.classList.remove('pr-provvisorio'); });
    document.body.classList.remove('pr-dragging-now', 'pr-in-mano', 'pr-va-dentro'); prende(0);
    D.riaprire.forEach(function (k) { if (k.isConnected) ramo(k, true); });
    if (guarda.isConnected) scrollBy({ top: guarda.getBoundingClientRect().top - prima, behavior: 'instant' });
    void L.offsetHeight; document.body.classList.remove('pr-senza-transizioni'); d = null;
    if (!mosse) return;
    if (sceglie()) window.prToggleSubSelecting();
    salva(mosse, testo);
}

/* ---------------- salvare, e tornare indietro ---------------- */
function salva(mosse, testo, fine) {
    return fetch('progetti.php?ajax=sposta', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ mosse: JSON.stringify(mosse) }).toString() })
        .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .then(function (r) { if (!r.ok) throw new Error(r.error || ''); avviso(testo, fine ? null : function () { salva(r.indietro, t('spostamento_annullato'), true); }); return rinfresca(); })
        .catch(function () { if (window.prToast) window.prToast(t('sposta_errore')); setTimeout(function () { location.reload(); }, 1200); });
}
var av = null;
function avviso(testo, annulla) {
    if (av) av.remove(); var e = av = document.createElement('div'); e.className = 'pr-undo-toast'; e.setAttribute('role', 'status');
    var s = document.createElement('span'); s.textContent = testo; e.appendChild(s);
    if (annulla) { var b = document.createElement('button'); b.type = 'button'; b.textContent = t('nota_annulla'); b.addEventListener('click', function () { b.disabled = true; annulla(); }); e.appendChild(b); }
    document.body.appendChild(e); requestAnimationFrame(function () { e.classList.add('show'); });
    setTimeout(function () { e.classList.remove('show'); setTimeout(function () { e.remove(); }, 300); }, annulla ? 6000 : 2500);
}
/* La lista come la vede il server (conti, colori presi dal padre, righe «Aggiungi a…»), messa al posto di questa senza ricaricare:
   i rami restano aperti o chiusi com'erano. */
function rinfresca() {
    return fetch(location.href, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (h) {
        var doc = new DOMParser().parseFromString(h, 'text/html'), N = doc.getElementById('prList'); if (!N) { location.reload(); return; }
        (function dopo() {
            if (d || a || sceglie()) { setTimeout(dopo, 300); return; }
            var ap = {}; L.querySelectorAll('.pr-row-wrap').forEach(function (w) { var k = figli(w); if (k) ap[w.dataset.id] = !k.classList.contains('collapsed'); });
            document.body.classList.add('pr-senza-transizioni', 'pr-dragging-now');
            L.innerHTML = N.innerHTML;
            L.querySelectorAll('.pr-row-wrap').forEach(function (w) { var k = figli(w); if (k && w.dataset.id in ap) ramo(k, ap[w.dataset.id]); });
            var G = document.getElementById('prGrid'), G2 = doc.getElementById('prGrid'); if (G && G2) G.innerHTML = G2.innerHTML;
            var m = h.match(/const PROJ_LOOKUP = (\{.*?\});\s*\n/), g = h.match(/window\.PG = (\{.*?\});<\/script>/);
            try { if (m && window.prNuoviDati) window.prNuoviDati(JSON.parse(m[1])); if (g && window.pgRifai) window.pgRifai(JSON.parse(g[1])); } catch (e) {}
            if (window.prInitNameMarquees) window.prInitNameMarquees(L); if (window.prAggiornaStrumenti) window.prAggiornaStrumenti();
            requestAnimationFrame(function () { document.body.classList.remove('pr-senza-transizioni', 'pr-dragging-now'); });
        })();
    });
}
})();
