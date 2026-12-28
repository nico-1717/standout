/* planner/js/12_sezioni.js — le tre sezioni della pagina: Calendario, Planner, Progetti.
   NON e' un file a se': e' un pezzo della funzione unica del planner, che
   apre in 01_stato_e_server.js e chiude in 13_avvio.js. planner_js.php li
   unisce in ordine e li manda al browser come un file solo. */
/* ------------------------------------------------------------------ */
/* Calendario | Planner | Progetti                                     */
/* ------------------------------------------------------------------ */
/* Una pagina sola e tre modi di guardarla.
   - CALENDARIO: solo gli eventi veri, in mese (da cui si parte), settimana
     e giorno. Niente abitudini, tastini, priorita', liste.
   - PLANNER: la giornata com'e' sempre stata, un giorno o piu' giorni
     affiancati. Ci si vedono anche gli eventi del calendario, in bianco.
   - PROGETTI: il calendario dei progetti (projects/calendario.js), montato
     qui dentro com'e'.
   Di chi e' un evento lo dice il calendario in cui sta: vedi delPlanner()
   qui sotto e pl_calendario_planner() in lib/planner/pl_categorie.php. */
var SEZIONI = ['calendar', 'planner', 'projects'];
var VISTE = { calendar: ['month', 'week', 'day'], planner: ['day', 'days'] };

/** Questo evento e' una cosa del planner? La stessa regola di pl_sql_solo_calendario() sul server. */
function delPlanner(ev) {
    if (ev.habit_id || ev.routine_group || ev.type === 'task') return true;
    var c = ev.calendar_id ? calById(ev.calendar_id) : null;
    return !!(c && (c.role === 'planner' || c.role === 'study'));
}
/** Il calendario delle cose del planner (0 = non c'e' ancora: ci pensa il server). */
function calPlanner() {
    for (var i = 0; i < S.calendars.length; i++) if (S.calendars[i].role === 'planner') return S.calendars[i].id;
    return 0;
}
/** I calendari fra cui si sceglie: quello del planner non e' uno di loro. */
function calendariVeri() { return S.calendars.filter(function (c) { return c.role !== 'planner'; }); }

function schermoLargo() { return window.matchMedia('(min-width:760px)').matches; }

/** La voce del menu delle viste che e' accesa adesso. */
function vistaAdesso() { return S.sez === 'planner' && S.view === 'day' && S.piuGiorni ? 'days' : S.view; }

/** Quanti giorni sono affiancati, detto al foglio di stile. */
function applicaGiorni() {
    var n = visibleDays();
    document.documentElement.style.setProperty('--days-visible', n);
    document.body.classList.toggle('pl-piu', n > 1);
}

/* L'ultima sezione aperta la ricorda il dispositivo: chi passa la giornata nel
   planner non deve ripassare dal mese ogni volta. */
function sezioneIniziale() {
    var s = null;
    try { s = new URLSearchParams(window.location.search).get('s'); } catch (e) {}
    if (SEZIONI.indexOf(s) < 0) { try { s = localStorage.getItem('pl_sezione'); } catch (e) { s = null; } }
    return SEZIONI.indexOf(s) < 0 ? 'calendar' : s;
}

function apriSezione(sez, vista) {
    if (SEZIONI.indexOf(sez) < 0) sez = 'calendar';
    var prima = S.sez;
    S.sez = sez;
    try { localStorage.setItem('pl_sezione', sez); } catch (e) {}
    SEZIONI.forEach(function (x) { document.body.classList.toggle('pl-sez-' + x, x === sez); });
    Array.prototype.forEach.call(document.querySelectorAll('#plSez [data-sez]'), function (b) {
        var on = b.dataset.sez === sez;
        b.classList.toggle('pl-on', on);
        if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    closeMenus();
    $('plMini').classList.remove('pl-open');
    if (S.shift.on && sez !== 'planner') setShift(false);
    if (S.armato && sez !== 'planner') armaAttrezzo(null, null);
    if (sez !== 'planner') posaCategoria();

    if (sez === 'projects') {
        closeMonthAgenda();
        montaProgetti();
        syncScrollerTop();
        return;
    }
    mostraProgetti(false);
    if (prima === 'projects') S.progGiorno = {};   // di la' le ore possono essere cambiate
    /* ogni sezione si riapre dalla sua vista di partenza; il giorno che si
       stava guardando invece resta, passando dall'una all'altra */
    if (!vista) {
        if (sez === 'calendar') vista = 'month';
        else vista = S.piuGiorni === undefined ? (schermoLargo() ? 'days' : 'day') : (S.piuGiorni ? 'days' : 'day');
    }
    if (sez === 'planner' && prima === 'calendar' && S.view === 'month' && S.monthCursor
        && S.monthCursor.slice(0, 7) !== S.focusDate.slice(0, 7)) S.focusDate = S.monthCursor;
    setView(vista);
    renderAvvisi();
}

/* Il calendario dei progetti si monta la prima volta che lo si apre, e poi
   resta: tornandoci si ritrova dov'era. */
var progettiMontati = false;
function montaProgetti() {
    var host = $('plProgetti');
    if (!host) return;
    host.hidden = false;
    if (!window.StandoutCalendario) return;
    if (!progettiMontati) {
        progettiMontati = true;
        window.StandoutCalendario.incorpora($('plProgettiCal'));
    } else window.StandoutCalendario.mostra(true);
}
function mostraProgetti(si) {
    var host = $('plProgetti');
    if (host) host.hidden = !si;
    if (!si && progettiMontati && window.StandoutCalendario) window.StandoutCalendario.mostra(false);
}

Array.prototype.forEach.call(document.querySelectorAll('#plSez [data-sez]'), function (b) {
    b.addEventListener('click', function () {
        if (b.dataset.sez === S.sez) {
            /* ritoccare la parola accesa riporta alla vista di partenza, come le
               schede del telefono */
            if (S.sez === 'calendar') { if (monthAgendaAperta()) closeMonthAgenda(); else if (S.view !== 'month') setView('month'); }
            return;
        }
        haptic(8);
        apriSezione(b.dataset.sez);
    });
});
