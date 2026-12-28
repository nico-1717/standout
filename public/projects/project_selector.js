/* project_selector.js — il selettore di progetti (project_selector.php), uno
 * solo per tutto il sito: timer, storico, attivita', planner, da studiare,
 * flashcard, progetti, import.
 *
 * L'ALBERO scritto dal PHP e' la fonte: chi c'e', dentro a chi, chi e' spento
 * (.ps-name-disabled, senza data-ps-select) e chi e' nascosto (.ie-ps-off).
 * progetti.php e l'import lo ritoccano prima di aprire. Preferiti, recenti,
 * risultati e cerchi si ridisegnano da li' a ogni apertura.
 */
(function () {
    'use strict';
    if (window.psOpen) return;

    var TX = {};
    try { TX = JSON.parse(document.getElementById('psTesti').textContent); } catch (e) { /* restano le chiavi vuote */ }

    var STELLA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.6l6.3-.8z"/></svg>';
    var SI = '<svg class="ps-si" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>';
    var FRECCIA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

    function leggi(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function scrivi(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* navigazione privata */ } }
    function el(tag, classe, testo) {
        var e = document.createElement(tag);
        if (classe) e.className = classe;
        if (testo !== undefined && testo !== null) e.textContent = testo;
        return e;
    }
    function tasto(classe) { var b = el('button', classe); b.type = 'button'; return b; }
    /* minuscole e senza accenti, una lettera per una: il punto trovato vale anche nel testo di partenza */
    function piega(s) {
        return Array.from(String(s || '')).map(function (c) {
            var p = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
            return p.length === c.length ? p : c.toLowerCase().slice(0, c.length);
        }).join('');
    }

    /* ---------------- i progetti, letti dall'albero ---------------- */
    function progetti(ov) {
        var tutti = [], per = {};
        ov.querySelectorAll('.ps-tree-radice .ps-row-wrap').forEach(function (w) {
            var n = w.querySelector(':scope > .ps-row .ps-name'), st = w.querySelector(':scope > .ps-row .ps-stella');
            var su = w.parentElement.closest('.ps-row-wrap');
            var p = {
                id: +w.dataset.psId, nome: n.dataset.psName || '', colore: n.dataset.psColor || '#8E8E93', wrap: w, padre: su ? +su.dataset.psId : 0,
                spento: !n.hasAttribute('data-ps-select'), nascosto: !!w.closest('.ie-ps-off'), pref: !!st && st.classList.contains('on'), figli: []
            };
            per[p.id] = p; tutti.push(p);
        });
        tutti.forEach(function (p) { if (per[p.padre]) per[p.padre].figli.push(p); });
        return { tutti: tutti, per: per, radici: tutti.filter(function (p) { return !per[p.padre]; }) };
    }
    function antenati(M, p) {
        var out = [], cur = M.per[p.padre], guardia = 0;
        while (cur && guardia++ < 40) { out.unshift(cur); cur = M.per[cur.padre]; }
        return out;
    }
    function strada(M, p) { return antenati(M, p).map(function (a) { return a.nome; }).join(' · '); }
    function scelto(ov) { return +(ov.dataset.psCurrent || 0); }

    /* ---------------- i pezzi ---------------- */
    function stella(p) {
        var b = tasto('ps-stella' + (p.pref ? ' on' : ''));
        b.dataset.psStella = p.id;
        b.setAttribute('aria-pressed', p.pref ? 'true' : 'false');
        b.setAttribute('aria-label', TX.preferito || '');
        b.innerHTML = STELLA;
        return b;
    }
    function segnato(testo, ago) {
        var b = el('b'), i = ago ? piega(testo).indexOf(ago) : -1;
        if (i < 0) { b.textContent = testo; return b; }
        b.append(testo.slice(0, i), el('mark', '', testo.slice(i, i + ago.length)), testo.slice(i + ago.length));
        return b;
    }
    function riga(M, p, ora, ago) {
        var r = el('div', 'ps-riga' + (p.id === ora ? ' is-scelta' : ''));
        r.style.setProperty('--row-color', p.colore);
        var b = tasto('ps-riga-tasto');
        b.dataset.psPrendi = p.id;
        var testi = el('span', 'ps-riga-testi');
        testi.append(segnato(p.nome, ago));
        var s = strada(M, p);
        if (s) testi.append(el('small', '', s));
        b.append(el('span', 'ps-punto'), testi);
        if (p.id === ora) b.insertAdjacentHTML('beforeend', SI);
        r.append(b, stella(p));
        return r;
    }
    /* La lettera nel cerchio. Per «Capitolo 1, Capitolo 2…» il numero dice di piu'. */
    function lettera(p, fratelli) {
        var m = /^(.*?)\s*(\d{1,3})$/.exec(p.nome.trim());
        if (m && m[1] && fratelli.some(function (f) { return f !== p && /\d$/.test(f.nome) && f.nome.indexOf(m[1]) === 0; })) return m[2];
        return (Array.from(p.nome.trim())[0] || '?').toUpperCase();
    }
    function cerchi(lista, acceso, uso) {
        var g = el('div', 'ps-cerchi');
        lista.forEach(function (p) {
            var b = tasto('ps-cerchio' + (acceso(p) ? ' is-scelta' : '') + (p.spento ? ' is-spento' : ''));
            b.style.setProperty('--row-color', p.colore);
            b.dataset[uso] = p.id;
            b.title = p.nome;
            var i = el('i', '', lettera(p, lista));
            if (p.pref) i.insertAdjacentHTML('beforeend', STELLA);
            b.append(i, el('span', '', p.nome));
            g.append(b);
        });
        return g;
    }

    /* ---------------- il disegno ---------------- */
    function vista() { return leggi('ps_vista') === 'cerchi' ? 'cerchi' : 'albero'; }

    function disegna(ov) {
        if (!ov.querySelector('.ps-sezioni')) return;
        var M = progetti(ov), ora = scelto(ov), v = vista();
        var si = function (p) { return !p.spento && !p.nascosto; };
        var campo = ov.querySelector('.ps-search-box input');
        var ago = piega(campo.value).trim();
        var sez = ov.querySelector('.ps-sezioni'), radice = ov.querySelector('.ps-tree-radice'), tondi = ov.querySelector('.ps-cerchi-tutti'), trovati = ov.querySelector('.ps-trovati');
        sez.textContent = ''; tondi.textContent = ''; trovati.textContent = '';
        ov.querySelector('.ps-tutti-testa').style.display = ago || !M.tutti.length ? 'none' : '';
        radice.hidden = !!ago || v === 'cerchi';
        tondi.hidden = !!ago || v !== 'cerchi';
        trovati.hidden = !ago;
        var vuoto = ov.querySelector('.ps-vuoto:not(.ps-trovati *)');
        if (vuoto) vuoto.style.display = ago ? 'none' : '';
        var nuovo = ov.querySelector('.ps-create-trigger span');
        if (nuovo) nuovo.textContent = ago ? String(TX.crea || '').replace('{nome}', campo.value.trim()) : (nuovo.dataset.testo || (nuovo.dataset.testo = nuovo.textContent));
        var tutto = ov.querySelector('.ps-all-option');
        if (tutto) tutto.classList.toggle('is-scelta', !ora);

        if (ago) {
            /* ogni parola scritta, nel nome o nel percorso; prima chi ha il nome che comincia cosi' */
            var parole = ago.split(/\s+/);
            var ris = M.tutti.filter(function (p) {
                if (!si(p)) return false;
                var t = piega(p.nome + ' ' + strada(M, p));
                return parole.every(function (x) { return t.indexOf(x) >= 0; }) && parole.some(function (x) { return piega(p.nome).indexOf(x) >= 0; });
            });
            var peso = function (p) { var i = piega(p.nome).indexOf(parole[0]); return i === 0 ? 0 : i > 0 ? 1 : 2; };
            ris.sort(function (a, b) { return peso(a) - peso(b); });
            ris.slice(0, 60).forEach(function (p) { trovati.append(riga(M, p, ora, parole[0])); });
            if (!ris.length) trovati.append(el('div', 'ps-vuoto', TX.nessuno));
            ov.querySelector('.ps-strada').hidden = true;
            return;
        }

        var pref = M.tutti.filter(function (p) { return p.pref && si(p); });
        var visti = {};
        var rec = (leggi('ps_recenti') || '').split(',').concat((ov.dataset.psRecenti || '').split(',')).map(Number)
            .filter(function (id) { var p = M.per[id]; if (!p || !si(p) || p.pref || visti[id]) return false; visti[id] = true; return true; })
            .slice(0, v === 'cerchi' ? 5 : 3).map(function (id) { return M.per[id]; });
        var chi = function (p) { return p.id === ora; };
        /* chi apre il selettore puo' proporre qualcosa in cima: ov._simili = {testo, id: [...]} (nuovo.js, «Copia da un progetto») */
        var sim = ov._simili ? ov._simili.id.map(function (id) { return M.per[id]; }).filter(function (p) { return p && si(p); }) : [];
        if (sim.length) rec = rec.filter(function (p) { return sim.indexOf(p) < 0; });
        [[sim.length ? ov._simili.testo : '', sim], [TX.preferiti, pref], [TX.recenti, rec]].forEach(function (s) {
            if (!s[1].length) return;
            sez.append(el('div', 'ps-testo-sez', s[0]));
            if (v === 'cerchi') { sez.append(cerchi(s[1], chi, 'psPrendi')); return; }
            var box = el('div');
            s[1].forEach(function (p) { box.append(riga(M, p, ora)); });
            sez.append(box);
        });

        ov.querySelectorAll('[data-ps-vista]').forEach(function (b) { b.classList.toggle('on', b.dataset.psVista === v); });
        M.tutti.forEach(function (p) { p.wrap.classList.toggle('is-scelta', p.id === ora); });
        disegnaCerchi(ov, M);
    }

    /* I cerchi: i progetti di primo livello e, sotto, un livello per ogni passo
       della strada aperta (ov._strada, dal primo antenato in giu'). */
    function disegnaCerchi(ov, M) {
        var tondi = ov.querySelector('.ps-cerchi-tutti'), via = ov.querySelector('.ps-strada');
        tondi.textContent = ''; via.textContent = '';
        if (vista() !== 'cerchi') { via.hidden = true; return; }
        var passi = (ov._strada || []).filter(function (id) { return M.per[id]; });
        var visibili = function (l) { return l.filter(function (p) { return !p.nascosto; }); };
        var acceso = function (p) { return passi.indexOf(p.id) >= 0; };
        tondi.append(cerchi(visibili(M.radici), acceso, 'psApri'));
        passi.forEach(function (id) {
            var p = M.per[id], f = visibili(p.figli);
            if (!f.length) return;
            var t = el('div', 'ps-testo-sez', String(TX.dentro || '').replace('{nome}', p.nome));
            t.dataset.psDentro = id;
            tondi.append(t, cerchi(f, acceso, 'psApri'));
        });
        via.hidden = passi.length < 2;
        passi.forEach(function (id, i) {
            if (i) via.insertAdjacentHTML('beforeend', FRECCIA);
            var b = tasto('');
            b.textContent = M.per[id].nome;
            b.dataset.psTorna = id;
            via.append(b);
        });
        via.scrollLeft = 1e5;
    }
    function apriCerchio(ov, id, torna) {
        var M = progetti(ov), p = M.per[id];
        if (!p) return;
        ov._strada = antenati(M, p).map(function (a) { return a.id; }).concat(id);
        ov._attesa = p.spento ? 0 : id;
        if (!torna && !p.figli.some(function (f) { return !f.nascosto; })) { prendi(ov, id); return; }
        disegnaCerchi(ov, M);
        var dove = ov.querySelector('[data-ps-dentro="' + id + '"]'), scroll = ov.querySelector('.ps-tree-scroll');
        if (dove) scroll.scrollTo({ top: Math.max(0, dove.offsetTop - scroll.offsetTop - (torna ? 0 : scroll.clientHeight / 2)), behavior: 'smooth' });
    }

    /* ---------------- aprire, scegliere, chiudere ---------------- */
    function psPortalModals() {
        document.querySelectorAll('.ps-modal-overlay').forEach(function (m) {
            if (m.parentElement !== document.body) document.body.appendChild(m);
        });
    }
    function psOpen(ov) {
        if (!ov) return;
        psPortalModals();
        var campo = ov.querySelector('.ps-search-box input');
        if (campo) campo.value = '';
        psSwitchView(ov, 'tree');
        var M = progetti(ov), p = M.per[scelto(ov)];
        ov._strada = p ? antenati(M, p).map(function (a) { return a.id; }).concat(p.id) : [];
        ov._attesa = 0;
        /* pochi progetti: l'albero e' gia' tutto aperto */
        if (!ov._pronto) {
            ov._pronto = true;
            if (M.tutti.length <= 15) M.tutti.forEach(function (x) { apriRamo(x.wrap, true); });
        }
        if (p) window.psExpandTo(ov, p.id);
        disegna(ov);
        ov.querySelector('.ps-tree-scroll').scrollTop = 0;
        ov.classList.add('ps-open');
        document.documentElement.classList.add('sb-locked');
    }
    function psClose(ov) {
        if (!ov) return;
        ov.classList.remove('ps-open');
        setTimeout(function () {
            /* sotto puo' esserci un altro popup aperto: il blocco dello scorrimento e' ancora suo */
            if (!document.querySelector('.ps-modal-overlay.ps-open, .ph-overlay.show')) document.documentElement.classList.remove('sb-locked');
        }, 300);
    }
    function soloStelle(ov) { return ov.dataset.psModo === 'stelle'; }
    /* «Fatto»: nei cerchi si puo' essere fermi su un progetto che ha figli senza averlo ancora preso */
    function psFatto(ov) {
        if (ov && ov._attesa && ov._attesa !== scelto(ov) && vista() === 'cerchi' && !soloStelle(ov)) prendi(ov, ov._attesa); else psClose(ov);
    }
    function prendi(ov, id) {
        var p = progetti(ov).per[id];
        if (!p || p.spento) return;
        if (soloStelle(ov)) { ov._attesa = 0; preferito(id, !p.pref); return; }   // «Aggiungi un preferito»: si accendono le stelle, niente si sceglie
        var rec = [id].concat((leggi('ps_recenti') || '').split(',').map(Number).filter(function (x) { return x && x !== id; })).slice(0, 8);
        scrivi('ps_recenti', rec.join(','));
        psApplySelection(ov, id, p.nome, p.colore);
    }
    function psApplySelection(ov, id, name, color) {
        var hidden = document.getElementById(ov.getAttribute('data-ps-hidden'));
        var text = document.getElementById(ov.getAttribute('data-ps-text'));
        var widget = document.getElementById(ov.getAttribute('data-ps-widget'));
        if (hidden) hidden.value = id;
        /* Cosa e' selezionato adesso: lo segna la spunta, e la creazione lo
           propone come padre. Sull'overlay: di selettori ce n'e' piu' d'uno. */
        ov.setAttribute('data-ps-current', String(id || 0));
        if (text) text.textContent = name;
        var trigger = widget ? widget.querySelector('.ps-trigger') : null;
        if (trigger) {
            trigger.classList.toggle('ps-has-value', parseInt(id, 10) > 0);
            if (parseInt(id, 10) > 0) trigger.style.setProperty('--row-color', color || '#8E8E93');
            else trigger.style.removeProperty('--row-color');
        }
        (widget || document).dispatchEvent(new CustomEvent('projectselected', { bubbles: true, detail: { uid: ov.getAttribute('data-ps-uid'), id: parseInt(id, 10), name: name, color: color } }));
        psClose(ov);
    }

    /* ---------------- preferiti ---------------- */
    function segnaStella(id, on) {
        document.querySelectorAll('.ps-tree-radice .ps-stella[data-ps-stella="' + id + '"]').forEach(function (s) {
            s.classList.toggle('on', on);
            s.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        document.querySelectorAll('.ps-modal-overlay.ps-open').forEach(disegna);
        document.dispatchEvent(new CustomEvent('projectfavorite', { detail: { id: id, on: on } }));   // la pagina dei Progetti rifa' i suoi preferiti
    }
    function preferito(id, on) {
        segnaStella(id, on);
        fetch('../projects/progetti.php?ajax=toggle_favorite', {
            method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'project_id=' + id + '&value=' + (on ? 1 : 0)
        }).then(function (r) { return r.json(); })
          .then(function (d) { if (!d || !d.ok) throw new Error('preferito'); })
          .catch(function () { segnaStella(id, !on); psShowToast(TX.errRete); });
    }

    /* ---------------- creare ---------------- */
    function psSwitchView(ov, view) {
        var treeView = ov.querySelector('.ps-view-tree'), createView = ov.querySelector('.ps-view-create');
        if (!treeView || !createView) return;
        treeView.classList.toggle('ps-hidden', view === 'create');
        createView.classList.toggle('ps-active', view === 'create');
        if (view !== 'create') return;
        var nome = createView.querySelector('.ps-new-name'), padre = createView.querySelector('.ps-new-parent');
        /* Quello che si stava cercando diventa il nome: chi cerca «Analisi 2» e
           non lo trova sta gia' dicendo come si chiama. */
        nome.value = ov.querySelector('.ps-search-box input').value.trim();
        var ora = String(ov._attesa || scelto(ov));
        if (padre && padre.querySelector('option[value="' + ora + '"]')) padre.value = ora;
        setTimeout(function () { nome.focus(); }, 60);
    }
    var toastTimer = null;
    function psShowToast(msg) {
        var t = document.querySelector('.ps-toast');
        if (!t) { t = el('div', 'ps-toast'); document.body.appendChild(t); }
        t.textContent = msg;
        t.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
    }
    /* Il progetto nuovo entra nell'albero di OGNI selettore della pagina, dentro al suo padre. */
    function innesta(d) {
        document.querySelectorAll('.ps-modal-overlay').forEach(function (ov) {
            var radice = ov.querySelector('.ps-tree-radice');
            if (!radice || radice.querySelector('[data-ps-id="' + d.id + '"]')) return;
            var w = el('div', 'ps-row-wrap'), r = el('div', 'ps-row'), n = el('span', 'ps-name', d.name), dove = radice;
            w.dataset.psId = d.id;
            w.style.setProperty('--row-color', d.color);
            n.dataset.psSelect = d.id; n.dataset.psName = d.name; n.dataset.psColor = d.color; n.dataset.psSearch = d.name.toLowerCase();
            r.append(el('span', 'ps-dot'), n);
            r.insertAdjacentHTML('beforeend', SI);
            r.append(stella({ id: d.id, pref: false }));
            w.append(r);
            var su = d.parent_id ? radice.querySelector('[data-ps-id="' + d.parent_id + '"]') : null;
            if (su) {
                dove = su.querySelector(':scope > .ps-children');
                if (!dove) {
                    dove = el('div', 'ps-children');
                    su.append(dove);
                    var f = tasto('ps-arrow open');
                    f.innerHTML = FRECCIA;
                    f.addEventListener('click', function () { window.psToggleTree(0, f); });
                    su.querySelector(':scope > .ps-row > .ps-stella').before(f);
                }
            }
            dove.append(w);
        });
    }
    function psSubmitCreate(ov) {
        var createView = ov.querySelector('.ps-view-create'), nome = createView.querySelector('.ps-new-name');
        var name = nome.value.trim(), salva = ov.querySelector('.ps-btn-save');
        if (!name) { nome.focus(); return; }
        if (salva.disabled) return;
        salva.disabled = true;
        fetch('../projects/project_selector.php?ps_ajax=create_project', {
            method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'name=' + encodeURIComponent(name) + '&parent_id=' + (parseInt(createView.querySelector('.ps-new-parent').value, 10) || 0)
        }).then(function (r) { return r.json(); }).then(function (d) {
            salva.disabled = false;
            if (!d.success) { psShowToast(d.error || TX.errCrea); return; }
            innesta(d);
            psSwitchView(ov, 'tree');
            prendi(ov, +d.id);
            psShowToast(TX.creato);
        }).catch(function () { salva.disabled = false; psShowToast(TX.errRete); });
    }

    /* ---------------- l'albero ---------------- */
    function apriRamo(wrap, si) {
        var f = wrap && wrap.querySelector(':scope > .ps-children'), a = wrap && wrap.querySelector(':scope > .ps-row > .ps-arrow');
        if (f) f.classList.toggle('collapsed', !si);
        if (a) a.classList.toggle('open', si);
    }

    document.addEventListener('click', function (e) {
        var apri = e.target.closest('[data-ps-open]');
        if (apri) { psOpen(document.getElementById(apri.getAttribute('data-ps-open'))); return; }
        var ov = e.target.closest('.ps-modal-overlay');
        if (!ov) return;
        if (e.target === ov) { psClose(ov); return; }
        var b;
        if ((b = e.target.closest('[data-ps-stella]'))) { preferito(+b.dataset.psStella, !b.classList.contains('on')); return; }
        if ((b = e.target.closest('[data-ps-vista]'))) { scrivi('ps_vista', b.dataset.psVista); disegna(ov); return; }
        if ((b = e.target.closest('[data-ps-torna]'))) { apriCerchio(ov, +b.dataset.psTorna, true); return; }
        if ((b = e.target.closest('[data-ps-apri]'))) { apriCerchio(ov, +b.dataset.psApri); return; }
        if ((b = e.target.closest('[data-ps-prendi]'))) { prendi(ov, +b.dataset.psPrendi); return; }
        if ((b = e.target.closest('[data-ps-select]'))) {
            var id = +b.getAttribute('data-ps-select');
            if (id > 0) prendi(ov, id); else psApplySelection(ov, id, b.getAttribute('data-ps-name'), '');
        }
    });
    document.addEventListener('input', function (e) {
        if (!e.target.matches('.ps-search-box input')) return;
        var ov = e.target.closest('.ps-modal-overlay');
        ov.querySelector('.ps-tree-scroll').scrollTop = 0;
        disegna(ov);
    });
    document.addEventListener('keydown', function (e) {
        var ov = document.querySelector('.ps-modal-overlay.ps-open');
        if (!ov) return;
        if (e.key === 'Escape') { e.stopPropagation(); psClose(ov); return; }
        if (e.key !== 'Enter') return;
        if (e.target.matches('.ps-new-name')) { e.preventDefault(); psSubmitCreate(ov); return; }
        /* Invio nella ricerca: il primo risultato */
        var primo = e.target.matches('.ps-search-box input') && ov.querySelector('.ps-trovati [data-ps-prendi]');
        if (primo) { e.preventDefault(); prendi(ov, +primo.dataset.psPrendi); }
    }, true);

    window.psOpen = psOpen;
    window.psClose = psClose;
    window.psFatto = psFatto;
    window.psSwitchView = psSwitchView;
    window.psSubmitCreate = psSubmitCreate;
    window.psProgetti = progetti;
    window.psFilterTree = function (ov, testo) {
        var c = ov.querySelector('.ps-search-box input');
        if (c && c.value !== testo) c.value = testo || '';
        disegna(ov);
    };
    window.psToggleTree = function (id, btn) {
        var w = btn.closest('.ps-row-wrap'), k = w && w.querySelector(':scope > .ps-children');
        if (k) apriRamo(w, k.classList.contains('collapsed'));
    };
    /* apre l'albero fino a un progetto (e i suoi figli) */
    window.psExpandTo = function (ov, id) {
        var w = ov && id ? ov.querySelector('.ps-row-wrap[data-ps-id="' + id + '"]') : null;
        while (w) { apriRamo(w, true); w = w.parentElement.closest('.ps-row-wrap'); }
    };
    /* imposta la selezione da codice, senza aprire il popup */
    window.psSetValue = function (modalId, id, name, color) {
        var ov = document.getElementById(modalId);
        if (ov) psApplySelection(ov, id, name, color);
    };
})();
