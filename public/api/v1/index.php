<?php
/* =====================================================================
   STANDOUT — /api/v1: l'unica porta d'ingresso dell'API (PROGETTO §5)

   Il .htaccess della radice manda qui OGNI indirizzo /api/v1/…; questo file
   sceglie la rotta in base a metodo e indirizzo. PERCHE' UN FILE SOLO e non
   uno per rotta: l'autenticazione, il formato degli errori, il CSRF e le
   intestazioni stanno in UN posto (lib/api_v1.php) e non si ricopiano sette
   volte; sull'hosting condiviso serve una sola riga di riscrittura; e le
   rotte del passo 9 (planner, attivita', abitudini) si aggiungono
   all'elenco qui sotto invece di diventare altre porte da difendere.

   I gestori sono volutamente sottili (§5.2): leggono l'ingresso, chiamano la
   logica che sta in lib/ e rispondono. Niente SQL qui dentro.

   Rotte di questo passo (accesso con token, §7.3):
     POST   /api/v1/auth/login            nome utente + password -> due token
     POST   /api/v1/auth/refresh          token di rinnovo -> coppia nuova
     POST   /api/v1/auth/register         crea l'account {username, email, password, password_confirm, accetto: true, device_name?} -> due token
     POST   /api/v1/auth/forgot           chiede il link per la password nuova {identifier}: la risposta e' sempre la stessa
     POST   /api/v1/auth/logout           esce da QUESTO dispositivo
     POST   /api/v1/auth/logout_all       esce da TUTTI i dispositivi
     POST   /api/v1/auth/accept_terms     accetta condizioni e privacy attuali
     GET    /api/v1/auth/devices          dispositivi collegati
     DELETE /api/v1/auth/devices/{id}     esce da un dispositivo
     GET    /api/v1/me                    i dati dell'utente (prova del token)

   Attivita' (to do), passo 9 fetta 1 — la logica sta in lib/todo_core.php:
     GET    /api/v1/tasks[?project_id=N]  l'elenco (come nella pagina)
     POST   /api/v1/tasks                 crea {title, project_id?, parent_id?, date?, time?, minutes?, done?}
     PATCH  /api/v1/tasks/{id}            cambia SOLO i campi inviati (anche done: true|false)
     DELETE /api/v1/tasks/{id}            toglie l'attivita' e le sue sotto-attivita'

   Planner (eventi), passo 9 fetta 2 — la logica sta in lib/planner/pl_api.php e pl_scrivi.php:
     GET    /api/v1/events?from=&to=      eventi di un intervallo (max 70 giorni), serie gia' espanse
     GET    /api/v1/events/{id}           un evento
     POST   /api/v1/events                crea (title e date obbligatori; ripetizione, invitati, luogo...)
     PATCH  /api/v1/events/{id}           cambia SOLO i campi inviati (anche done); edit_mode+original_date per una sola occorrenza
     DELETE /api/v1/events/{id}?scope=one|series|routine&original_date=

   Abitudini, passo 9 fetta 3 — la logica sta in lib/habits_core.php e lib/habits_api.php:
     GET    /api/v1/habits                le abitudini (iniziate e future), con la serie migliore
     GET    /api/v1/habits/logs?days=N    i check-in degli ultimi N giorni (max 420)
     GET    /api/v1/habits/{id}           un'abitudine
     POST   /api/v1/habits                crea (name obbligatorio)
     PATCH  /api/v1/habits/{id}           cambia SOLO i campi inviati (anche archived: true|false)
     DELETE /api/v1/habits/{id}           elimina l'abitudine e i suoi check-in
     POST   /api/v1/habits/{id}/log       check-in {date?, mode?, value?, note?} -> stato, serie, traguardi
     POST   /api/v1/habits/{id}/note      nota e umore di un giorno {date?, note?, mood?}

   To buy, passo 9 fetta 4 — la logica sta in lib/shopping_api.php (e nelle td_* di lib/todo_core.php):
     GET    /api/v1/shopping              gli articoli (ordine della pagina) e le categorie
     POST   /api/v1/shopping              crea {title, category_id?, priority? 1-3, price_cents?, url?, project_id?, date?, time?, minutes?, done?}
     PATCH  /api/v1/shopping/{id}         cambia SOLO i campi inviati (anche done: comprato)
     DELETE /api/v1/shopping/{id}
     GET    /api/v1/shopping/history      gli articoli comprati in passato (suggerimenti)
     GET    /api/v1/shopping/categories   le categorie
     POST   /api/v1/shopping/categories   crea {name, color?}
     PATCH  /api/v1/shopping/categories/{id}   {name?, color?}
     DELETE /api/v1/shopping/categories/{id}   gli articoli restano, senza categoria

   Sincronizzazione con l'app (lib/sync_api.php), solo con il token:
     GET    /api/v1/settings              stile, colore del sito e lingua (solo token)
     PUT    /api/v1/settings              li cambia: {ui_style?, accent?, lang?}
     GET    /api/v1/notes/quick           la nota veloce del To do: {note:{body, updated_at}}
     PUT    /api/v1/notes/quick           {body, base_updated_at}: 409 + la versione del server se e' cambiata nel frattempo
     POST   /api/v1/sync/push             {mutations:[{mutation_id, table, op, uuid, patch}]} (max 200)
     GET    /api/v1/sync/pull?cursor=&limit=   cosa e' cambiato dopo il cursore (cursore snapshot = copia completa)
     GET    /api/v1/sync/state            testa del registro e tabelle

   Impostazioni abitudini (fetta 6 dell'app):
     GET    /api/v1/habits/settings       le preferenze della pagina Abitudini
     PATCH  /api/v1/habits/settings       cambia SOLO i campi inviati (valori fuori scala = errore)

   Fetta 5 — riordino, azioni su piu' voci, categorie delle abitudini (lib/todo_bulk_api.php, habits_api.php):
     POST   /api/v1/tasks/bulk            {ids, action: delete|schedule|project|move, ...}  (move = nel to buy)
     POST   /api/v1/tasks/reorder         {ids} nell'ordine voluto
     POST   /api/v1/shopping/bulk         {ids, action: delete|schedule|project|set|move, ...}  (set = category_id/priority)
     POST   /api/v1/shopping/reorder      {ids}
     POST   /api/v1/habits/reorder        {ids}
     GET    /api/v1/habits/categories     le categorie (di sistema e proprie)
     POST   /api/v1/habits/categories     crea {name, icon?, color?}
     PATCH  /api/v1/habits/categories/{id}   solo le proprie
     DELETE /api/v1/habits/categories/{id}   le abitudini restano, senza categoria

   Pastiglie e integratori, fetta 6 — la logica sta in lib/pills_core.php e lib/pills_api.php:
     GET    /api/v1/pills[?date=]         il giorno: terapie, prese, arretrate, numeri dell'ultimo mese
     GET    /api/v1/pills/plans           le terapie
     POST   /api/v1/pills/plans           crea {name, dose?, notes?, color?, freq_type?, weekdays?, month_days?, interval_days?, times?, start_date?, end_date?, active?}
     PATCH  /api/v1/pills/plans/{id}      cambia SOLO i campi inviati (cambiare il ritmo non tocca le prese passate)
     DELETE /api/v1/pills/plans/{id}      toglie la terapia e le sue prese
     POST   /api/v1/pills/plans/{id}/day  il calendario {date, taken: quante prese quel giorno}
     GET    /api/v1/pills/plans/{id}/history?month=AAAA-MM | days=N
     PATCH  /api/v1/pills/doses/{id}      {status: pending|taken|skipped, taken_at?}
     POST   /api/v1/pills/doses/bulk      «prese tutte» {ids, mode: on_time|now}

   Diario, fetta 7 — la logica sta in lib/diary_core.php e lib/diary_api.php:
     GET    /api/v1/diary/day[?date=]     il giorno: umore, energia, testo, due elenchi, abitudini, anelli (+ impostazioni)
     PATCH  /api/v1/diary/day             {date?, note?, mood?, energy?} cambia SOLO i campi inviati (null = toglie)
     GET    /api/v1/diary/month[?month=AAAA-MM]   i giorni scritti, le medie, le cose imparate
     GET    /api/v1/diary/insights[?year=]        il diario in numeri
     GET    /api/v1/diary/ai              resoconti trimestrali e libri scritti dall'IA (solo l'elenco; si generano dal sito)
     GET    /api/v1/diary/ai/reports/{id} un resoconto per intero: {report: {content, numbers, ...}}
     GET    /api/v1/diary/ai/books/{id}   un libro per intero: {book: {chapters: [{title, text}], ...}}
     POST   /api/v1/diary/items           aggiunge {date?, list_type: good|learned, content}
     PATCH  /api/v1/diary/items/{id}      {content}
     DELETE /api/v1/diary/items/{id}
     GET    /api/v1/diary/settings        carattere, grandezza, carta
     PATCH  /api/v1/diary/settings        {font?, size?, paper?}
     GET    /api/v1/planner/settings      palette, zoom, ora d'inizio, viste, numero della prima settimana...
     PATCH  /api/v1/planner/settings      solo i campi inviati (gli stessi del sito, con errore 422 se sbagliati)
     GET    /api/v1/pomodoro/settings     ultime durate scelte, stile del quadrante, pausa in corso
     PATCH  /api/v1/pomodoro/settings     solo i campi inviati (current_break: null = pausa finita)
     GET    /api/v1/home/layout           i riquadri della Home: [{id, on, order?}] nell'ordine scelto
     PUT    /api/v1/home/layout           {layout: [...]}: salva, scarta id sconosciuti, aggiunge in fondo i mancanti
     GET    /api/v1/home/ai_usage         il piano e i consumi del mese: {plan: {name, resets, audio|images|tokens: {used, limit|null}} | null}
     GET    /api/v1/places/search?q=      i posti che corrispondono (almeno 3 lettere): {places: [{name, detail, full, ref, lat|null, lon|null}]}. Solo token. Serve rete.
     GET    /api/v1/places/details?ref=   le coordinate del posto scelto: {place: {lat, lon, full, ref}}. Solo token. 404 not_found se non c'e'.

     POST   /api/v1/tracker/ai-table      {text, request?}: l'IA ricava una tabella dal testo incollato (non salva): {cols, rows, cells}. Solo token. 20 l'ora.
     POST   /api/v1/projects/read-photo   {photos: [base64 jpeg|png|webp, max 6]}: l'IA legge un programma, un indice o una lista e ne ricava le parti di un progetto (non salva): {title, parts: [{name, level, date|null, minutes}]}. Solo token. 20 l'ora.
     POST   /api/v1/vocab/ai-fill         {course (uuid), word?, translation?, directions?}: l'assistente IA della parola, «Compila»: {word, translation, meaning, example}. Solo token. Crediti di testo come il sito.
     POST   /api/v1/vocab/ai-words        {course, topic? | words[]?, level?, count?, meaning?, example?, directions?, exclude[]?}: «Generate with AI» of the bulk entry: {words: [{word, translation, meaning, example}], credits}. Solo token. Crediti di testo come il sito.
     POST   /api/v1/fc/ai             {action: stima|concetti|densita|carte|migliora, ...}: l'IA delle carte di studio (Big Insert: «Generate with AI», «Improve with AI»), come fc_ai.php. Solo token.
     POST   /api/v1/vocab/ai-image        {course, word?, translation?, example?, use_example?, vector?, directions?}: «Genera immagine» (non salva): {mime, data (base64)}. Solo token. Conta contro le immagini del piano.
                                          Errori di tutte e due: 402 plan_limit (finiti i crediti o le immagini), 404 not_found (corso), 422 validation (manca la parola), 502 ai_failed.
     POST   /api/v1/weather/place         {lat, lon, place?}: salva un luogo scelto a mano (modalita' «a mano»). POST /weather/mode {auto}: solo la modalita'.
     GET    /api/v1/weather               il meteo: {enabled, auto, place, lat, lon, fonte, fonte_url, giorni: {AAAA-MM-GG: ...}, adesso, nota_affidabilita}. Solo token.
     POST   /api/v1/weather/enable        {lat, lon}: lo accende per quel punto (come il sito) e risponde come GET
     POST   /api/v1/weather/disable       lo spegne (le coordinate restano)
     POST   /api/v1/weather/preview       {lat, lon, place?}: la previsione di un punto SENZA salvare niente, come il popup del sito
     GET    /api/v1/weather/places?q=     i luoghi che si chiamano cosi (almeno 3 lettere): {places: [{nome, dove, lat, lon}]}

   Immagine di un articolo del to buy, fetta 8 — lib/shopping_img_api.php:
     POST   /api/v1/shopping/{id}/image   carica o sostituisce: multipart, campo «file» (jpg, png, webp, gif; max 4 MB)
     GET    /api/v1/shopping/{id}/image   il file (serve la sessione: non c'e' un indirizzo pubblico)
     DELETE /api/v1/shopping/{id}/image   toglie l'immagine (va bene anche se non c'e')

   File delle righe sincronizzate (carte, parole, esempi, articoli del to buy), solo con il token — lib/media_api.php:
     POST   /api/v1/media/{tabella}/{uuid}/{campo}   carica o sostituisce: multipart, campo «file» (immagini 5 MB, audio 10 MB); risponde {name}
     DELETE /api/v1/media/{tabella}/{uuid}/{campo}   toglie il file (va bene anche se non c'e')
     GET    /api/v1/storage                          lo spazio: {used, quota} in byte; un caricamento che lo supera risponde 413 quota_exceeded
     GET    /api/v1/media/todos/{uuid}/buy_image     l'immagine privata di un articolo, dal suo uuid (solo con il token)
   ===================================================================== */

/* Dice a auth_core.php che questa e' l'API: niente sessione PHP (e niente cookie
   in risposta) per chi non ne porta gia' uno. Va PRIMA degli include. */
define('STANDOUT_API', true);

require_once __DIR__ . '/../../../lib/bootstrap.php';
require_once __DIR__ . '/../../../lib/auth_core.php';
require_once __DIR__ . '/../../../lib/api_v1.php';
require_once __DIR__ . '/../../../lib/todo_core.php';
require_once __DIR__ . '/../../../lib/planner/planner_lib.php';
require_once __DIR__ . '/../../../lib/planner/pl_meteo.php';
require_once __DIR__ . '/../../../lib/tracker_ai.php';
require_once __DIR__ . '/../../../lib/progetti_nuovo.php';
require_once __DIR__ . '/../../../lib/fc/fc_ai_parola.php';
require_once __DIR__ . '/../../../lib/habits_api.php';
require_once __DIR__ . '/../../../lib/shopping_api.php';
require_once __DIR__ . '/../../../lib/todo_bulk_api.php';
require_once __DIR__ . '/../../../lib/pills_api.php';
require_once __DIR__ . '/../../../lib/diary_api.php';
require_once __DIR__ . '/../../../lib/shopping_img_api.php';
require_once __DIR__ . '/../../../lib/media_api.php';
require_once __DIR__ . '/../../../lib/sync_api.php';
require_once __DIR__ . '/../../../lib/home_layout.php';
require_once __DIR__ . '/../../../lib/piano_helpers.php';
require_once __DIR__ . '/../../../lib/registrazione.php';
require_once __DIR__ . '/../../../lib/password_reset.php';
require_once __DIR__ . '/../../../lib/api_settings.php';
require_once __DIR__ . '/../../../lib/api_nota.php';
require_once __DIR__ . '/../../../lib/market/market_api.php';

/* ---------------- Accesso ---------------- */

function api_h_login(array $ctx): void {
    $c = api_corpo();
    $esito = api_login(
        mb_substr(api_testo($c['identifier'] ?? ''), 0, 255),
        api_testo($c['password'] ?? ''),
        api_testo($c['device_name'] ?? '')
    );
    if (!$esito['ok']) api_errore($esito['codice']);
    api_ok(api_pacchetto_accesso($esito['user_id'], $esito['tokens']));
}

function api_h_rinnova(array $ctx): void {
    $c = api_corpo();
    $esito = api_sessione_rinnova(api_testo($c['refresh_token'] ?? ''));
    if (!$esito['ok']) api_errore($esito['codice']);
    api_ok(api_pacchetto_accesso($esito['user_id'], $esito['tokens']));
}

function api_h_logout(array $ctx): void {
    api_sessione_revoca($ctx['sessione_id'], (int)$ctx['utente']['id']);
    api_ok();
}

function api_h_logout_tutti(array $ctx): void {
    /* true: anche i «ricordami» del sito. «Tutti i dispositivi» comprende i
       browser rimasti collegati col cookie di 60 giorni (PROGETTO §7.3). */
    $n = api_sessioni_revoca_tutte((int)$ctx['utente']['id'], true);
    api_ok(['revoked' => $n]);
}


/* ---------------- Registrazione e password dimenticata (rotte pubbliche) ---------------- */

function api_h_registra(array $ctx): void {
    /* un limite largo sui tentativi (ferma chi martella) e uno stretto sugli account davvero creati:
       lo stesso schema del sito, il secondo sta dentro reg_esegui() */
    sec_require_rate('register', sec_ip(), 30, 3600);
    $c = api_corpo();
    $esito = reg_esegui($c);
    if (!$esito['ok']) {
        if ($esito['http'] === 500) api_errore('server_error');
        // 409 = nome o email gia' usati: si dice quale campo, come sul sito (in registrazione e' normale)
        api_errore('validation', null, $esito['http'], ['fields' => $esito['errori'] ?? [], 'reason' => $esito['error']]);
    }
    $uid = (int)$esito['uid'];
    $tokens = api_sessione_crea($uid, mb_substr(api_testo($c['device_name'] ?? ''), 0, 80), (string)($_SERVER['HTTP_USER_AGENT'] ?? ''));
    /* si risponde e POI si manda l'email di verifica: mail() puo' essere lenta */
    http_response_code(201);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, private');
    echo json_encode(['ok' => true] + api_pacchetto_accesso($uid, $tokens), JSON_UNESCAPED_UNICODE);
    reg_invia_verifica_poi($uid);
    exit;
}

function api_h_password_dimenticata(array $ctx): void {
    /* 10 richieste all'ora per indirizzo: e' il freno sulla rete, non rivela niente sull'account */
    sec_require_rate('pw_reset_ip', sec_ip(), 10, 3600);
    $c = api_corpo();
    $identifier = api_testo($c['identifier'] ?? '');
    if (trim($identifier) === '') api_errore('validation', null, null, ['field' => 'identifier']);
    /* la risposta e' SEMPRE la stessa, esista l'account o no, e parte prima del lavoro (come sul sito) */
    pr_rispondi_poi_lavora(['ok' => true]);
    pr_richiedi($identifier);
    exit;
}

/* ---------------- Condizioni d'uso ---------------- */

function api_h_accetta_termini(array $ctx): void {
    $uid = (int)$ctx['utente']['id'];
    $c = api_corpo();
    /* Come sul sito (accetta_termini.php): si accetta solo con un true esplicito,
       non con "1" o con un testo qualunque. */
    if (($c['accept'] ?? false) !== true) api_errore('validation', 'Send {"accept": true} to accept');
    if (!sec_rate_limit('termini_accetta_write', $uid, 20, 3600)) api_errore('rate_limited');

    sec_q("UPDATE users SET terms_accepted_at = NOW(), terms_version = ? WHERE id = ?", [STANDOUT_LEGALE_VERSIONE, $uid], 'si');
    sec_audit('termini_accettati', 'ok', STANDOUT_LEGALE_VERSIONE);
    api_ok(['terms_required' => false, 'terms_version' => STANDOUT_LEGALE_VERSIONE]);
}

/* ---------------- Dispositivi ---------------- */

function api_h_dispositivi(array $ctx): void {
    api_ok(['devices' => api_sessioni_elenco((int)$ctx['utente']['id'], $ctx['sessione_id'])]);
}

function api_h_dispositivo_togli(array $ctx): void {
    // proprieta' controllata dentro: id di un altro utente = «non trovato», non «vietato» (non si rivela cosa esiste)
    if (!api_sessione_revoca((int)$ctx['id'], (int)$ctx['utente']['id'])) api_errore('not_found');
    api_ok();
}

/* ---------------- Utente ---------------- */

function api_h_me(array $ctx): void {
    $utente = api_utente_pubblico((int)$ctx['utente']['id']);
    if (!$utente) api_errore('unauthenticated');
    api_ok(['user' => $utente]);
}

/* ---------------- Attivita' (to do) ---------------- */

/* Stesso tetto della pagina (400 scritture al minuto, todo_api.php), contato per
   utente. Il token non sposta il limite: cambia solo come si prova chi sei. */
function api_h_tasks_limite(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_tasks_write');
}

/** Scritture al minuto per utente e per area: lo stesso tetto della pagina (400, le abitudini 600). */
function api_h_limite_scritture(array $ctx, string $secchio, int $massimo = 400): void {
    if (!sec_rate_limit($secchio, (int)$ctx['utente']['id'], $massimo, 60)) api_errore('rate_limited');
}

/** Un errore di td_api_* diventa la risposta dell'API (con il nome del campo sbagliato). */
function api_h_tasks_errore(array $esito): void {
    if (!isset($esito['errore'])) return;
    $e = $esito['errore'];
    api_errore($e['codice'], $e['testo'], null, ['field' => $e['campo']]);
}

function api_h_tasks_elenco(array $ctx): void {
    $p = isset($_GET['project_id']) ? sec_str($_GET['project_id'], 12) : null;   // sec_str: anche un array diventa testo vuoto
    if ($p !== null && !preg_match('/^[0-9]{1,10}$/', $p)) {
        api_errore('validation', 'project_id must be a number', null, ['field' => 'project_id']);
    }
    $uid = (int)$ctx['utente']['id'];
    $lista = td_api_elenco($uid, $p !== null ? (int)$p : null);
    if ($lista === null) api_errore('not_found', 'Project not found', null, ['field' => 'project_id']);
    // today/now: il «oggi» del sito (Europe/Rome), per sapere cosa e' in ritardo senza indovinare il fuso
    date_default_timezone_set('Europe/Rome');
    api_ok(['tasks' => $lista, 'today' => date('Y-m-d'), 'now' => date('H:i')]);
}

function api_h_tasks_crea(array $ctx): void {
    api_h_tasks_limite($ctx);
    $esito = td_api_crea((int)$ctx['utente']['id'], api_corpo());
    api_h_tasks_errore($esito);
    api_ok(['task' => $esito['task']], 201);
}

function api_h_tasks_modifica(array $ctx): void {
    api_h_tasks_limite($ctx);
    $esito = td_api_modifica((int)$ctx['utente']['id'], (int)$ctx['id'], api_corpo());
    api_h_tasks_errore($esito);
    api_ok(['task' => $esito['task']]);
}

function api_h_tasks_togli(array $ctx): void {
    api_h_tasks_limite($ctx);
    // di un altro utente = "non trovato", come per i dispositivi (non si rivela cosa esiste)
    if (!td_api_elimina((int)$ctx['utente']['id'], (int)$ctx['id'])) api_errore('not_found', 'Task not found');
    api_ok();
}

/* ---------------- Planner (eventi) ---------------- */

/** Un errore di pl_api_* diventa la risposta dell'API (con il nome del campo sbagliato). */
function api_h_eventi_errore(array $esito): void {
    if (!isset($esito['errore'])) return;
    $e = $esito['errore'];
    api_errore($e['codice'], $e['testo'], null, ['field' => $e['campo']]);
}

/** Un parametro dell'indirizzo come testo, mai array (?from[]=x darebbe un errore PHP). */
function api_h_param(string $nome): ?string {
    return isset($_GET[$nome]) ? sec_str($_GET[$nome], 40) : null;
}

function api_h_eventi_elenco(array $ctx): void {
    $esito = pl_api_elenco((int)$ctx['utente']['id'], api_h_param('from'), api_h_param('to'));
    api_h_eventi_errore($esito);
    api_ok($esito);
}

function api_h_evento_uno(array $ctx): void {
    $e = pl_api_evento((int)$ctx['utente']['id'], (int)$ctx['id']);
    if (!$e) api_errore('not_found', 'Event not found');
    api_ok(['event' => $e]);
}

function api_h_eventi_crea(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_planner_write');
    $esito = pl_api_crea((int)$ctx['utente']['id'], api_corpo());
    api_h_eventi_errore($esito);
    api_ok(['event' => $esito['event']], 201);
}

function api_h_eventi_modifica(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_planner_write');
    $esito = pl_api_modifica((int)$ctx['utente']['id'], (int)$ctx['id'], api_corpo());
    api_h_eventi_errore($esito);
    api_ok(['event' => $esito['event']]);
}

function api_h_eventi_togli(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_planner_write');
    $scope = api_h_param('scope') ?? 'one';
    if (!in_array($scope, ['one', 'series', 'routine'], true)) api_errore('validation', 'scope must be one, series or routine', null, ['field' => 'scope']);
    $orig = api_h_param('original_date');
    if ($orig !== null && sec_date($orig, null) === null) api_errore('validation', 'original_date must be YYYY-MM-DD', null, ['field' => 'original_date']);
    api_h_eventi_errore(pl_api_elimina((int)$ctx['utente']['id'], (int)$ctx['id'], $scope, $orig));
    api_ok();
}

/* ---------------- Abitudini ---------------- */

/** Un errore di hb_api_* diventa la risposta dell'API (con il nome del campo sbagliato). */
function api_h_abitudini_errore(array $esito): void {
    if (!isset($esito['errore'])) return;
    $e = $esito['errore'];
    api_errore($e['codice'], $e['testo'], null, ['field' => $e['campo']]);
}

function api_h_abitudini_elenco(array $ctx): void {
    api_ok(hb_api_elenco((int)$ctx['utente']['id']));
}

function api_h_abitudini_log(array $ctx): void {
    $g = isset($_GET['days']) ? sec_str($_GET['days'], 6) : '30';
    if (!preg_match('/^[0-9]{1,4}$/', $g) || (int)$g < 1) api_errore('validation', 'days must be a number from 1 to ' . HB_HISTORY_DAYS, null, ['field' => 'days']);
    api_ok(hb_api_log((int)$ctx['utente']['id'], (int)$g));
}

function api_h_abitudine_una(array $ctx): void {
    $h = hb_api_una((int)$ctx['utente']['id'], (int)$ctx['id']);
    if (!$h) api_errore('not_found', 'Habit not found');
    api_ok(['habit' => $h]);
}

function api_h_abitudini_crea(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_habits_write', 600);
    $esito = hb_api_crea((int)$ctx['utente']['id'], api_corpo());
    api_h_abitudini_errore($esito);
    api_ok(['habit' => $esito['habit']], 201);
}

function api_h_abitudini_modifica(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_habits_write', 600);
    $esito = hb_api_modifica((int)$ctx['utente']['id'], (int)$ctx['id'], api_corpo());
    api_h_abitudini_errore($esito);
    api_ok(['habit' => $esito['habit']]);
}

function api_h_abitudini_togli(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_habits_write', 600);
    if (!hb_abitudine_elimina((int)$ctx['utente']['id'], (int)$ctx['id'])) api_errore('not_found', 'Habit not found');
    api_ok();
}

function api_h_abitudini_checkin(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_habits_write', 600);
    $esito = hb_api_checkin((int)$ctx['utente']['id'], (int)$ctx['id'], api_corpo());
    api_h_abitudini_errore($esito);
    api_ok($esito);
}

function api_h_abitudini_nota(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_habits_write', 600);
    $esito = hb_api_nota((int)$ctx['utente']['id'], (int)$ctx['id'], api_corpo());
    api_h_abitudini_errore($esito);
    api_ok($esito);
}

/* ---------------- To buy ---------------- */

/** Un errore di sp_* diventa la risposta dell'API (con il nome del campo sbagliato). */
function api_h_shopping_errore(array $esito): void {
    if (!isset($esito['errore'])) return;
    $e = $esito['errore'];
    api_errore($e['codice'], $e['testo'], null, ['field' => $e['campo']]);
}

function api_h_shopping_elenco(array $ctx): void {
    api_ok(sp_elenco((int)$ctx['utente']['id']));
}

function api_h_shopping_storia(array $ctx): void {
    api_ok(['history' => sp_storia((int)$ctx['utente']['id'])]);
}

function api_h_shopping_crea(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_shopping_write');
    $esito = sp_crea((int)$ctx['utente']['id'], api_corpo());
    api_h_shopping_errore($esito);
    api_ok(['item' => $esito['item']], 201);
}

function api_h_shopping_modifica(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_shopping_write');
    $esito = sp_modifica((int)$ctx['utente']['id'], (int)$ctx['id'], api_corpo());
    api_h_shopping_errore($esito);
    api_ok(['item' => $esito['item']]);
}

function api_h_shopping_togli(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_shopping_write');
    if (!sp_elimina((int)$ctx['utente']['id'], (int)$ctx['id'])) api_errore('not_found', 'Item not found');
    api_ok();
}

function api_h_shopping_categorie(array $ctx): void {
    td_seed_categories((int)$ctx['utente']['id']);
    api_ok(['categories' => td_categories((int)$ctx['utente']['id'])]);
}

function api_h_shopping_cat_crea(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_shopping_write');
    $esito = sp_cat_crea((int)$ctx['utente']['id'], api_corpo());
    api_h_shopping_errore($esito);
    api_ok(['category' => $esito['category']], 201);
}

function api_h_shopping_cat_modifica(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_shopping_write');
    $esito = sp_cat_modifica((int)$ctx['utente']['id'], (int)$ctx['id'], api_corpo());
    api_h_shopping_errore($esito);
    api_ok(['category' => $esito['category']]);
}

function api_h_shopping_cat_togli(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_shopping_write');
    if (!sp_cat_elimina((int)$ctx['utente']['id'], (int)$ctx['id'])) api_errore('not_found', 'Category not found');
    api_ok();
}

/* ---------------- Fetta 5: azioni su piu' voci, riordino, categorie delle abitudini ---------------- */

/** Un errore (di td_*, sp_* o hb_api_*) diventa la risposta dell'API, con il nome del campo sbagliato. */
function api_h_fetta5_errore(array $esito): void {
    if (!isset($esito['errore'])) return;
    $e = $esito['errore'];
    api_errore($e['codice'], $e['testo'], null, ['field' => $e['campo']]);
}

function api_h_tasks_bulk(array $ctx): void {
    api_h_tasks_limite($ctx);
    $e = td_bulk((int)$ctx['utente']['id'], 'todo', api_corpo());
    api_h_fetta5_errore($e);
    api_ok($e);
}
function api_h_tasks_riordina(array $ctx): void {
    api_h_tasks_limite($ctx);
    $e = td_riordina((int)$ctx['utente']['id'], 'todo', api_corpo());
    api_h_fetta5_errore($e);
    api_ok($e);
}
function api_h_shopping_bulk(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_shopping_write');
    $e = td_bulk((int)$ctx['utente']['id'], 'buy', api_corpo());
    api_h_fetta5_errore($e);
    api_ok($e);
}
function api_h_shopping_riordina(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_shopping_write');
    $e = td_riordina((int)$ctx['utente']['id'], 'buy', api_corpo());
    api_h_fetta5_errore($e);
    api_ok($e);
}
function api_h_abitudini_riordina(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_habits_write', 600);
    $e = hb_api_riordina((int)$ctx['utente']['id'], api_corpo());
    api_h_fetta5_errore($e);
    api_ok($e);
}
function api_h_abitudini_categorie(array $ctx): void {
    api_ok(['categories' => hb_load_categories(sec_db(), (int)$ctx['utente']['id'])]);
}
function api_h_abitudini_impostazioni(array $ctx): void {
    api_ok(['settings' => hb_settings(sec_db(), (int)$ctx['utente']['id'])]);
}
function api_h_abitudini_impostazioni_salva(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_habits_write', 600);
    $e = hb_api_impostazioni_salva((int)$ctx['utente']['id'], api_corpo());
    api_h_fetta5_errore($e);
    api_ok(['settings' => $e['settings']]);
}
function api_h_abitudini_cat_crea(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_habits_write', 600);
    $e = hb_api_cat_crea((int)$ctx['utente']['id'], api_corpo());
    api_h_fetta5_errore($e);
    api_ok(['category' => $e['category']], 201);
}
function api_h_abitudini_cat_modifica(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_habits_write', 600);
    $e = hb_api_cat_modifica((int)$ctx['utente']['id'], (int)$ctx['id'], api_corpo());
    api_h_fetta5_errore($e);
    api_ok(['category' => $e['category']]);
}
function api_h_abitudini_cat_togli(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_habits_write', 600);
    if (!hb_api_cat_elimina((int)$ctx['utente']['id'], (int)$ctx['id'])) api_errore('not_found', 'Category not found');
    api_ok();
}

/* ---------------- Pastiglie ---------------- */

/** Senza la tabella (migrazione non eseguita) le scritture dicono chiaro che la sezione manca. */
function api_h_pillole_serve(): void {
    if (!td_pills_c_e()) api_errore('not_found', 'Pills are not installed on this server');
}

function api_h_pillole_giorno(array $ctx): void {
    $d = api_h_param('date');
    if ($d !== null && sec_date($d, null) === null) api_errore('validation', 'date must be YYYY-MM-DD', null, ['field' => 'date']);
    api_ok(pl_pillole_giorno((int)$ctx['utente']['id'], $d));
}

function api_h_pillole_terapie(array $ctx): void {
    api_ok(['plans' => td_pill_plans((int)$ctx['utente']['id'])]);
}

function api_h_pillole_crea(array $ctx): void {
    api_h_pillole_serve();
    api_h_limite_scritture($ctx, 'api_pills_write');
    $e = pl_pillole_crea((int)$ctx['utente']['id'], api_corpo());
    api_h_fetta5_errore($e);
    api_ok(['plan' => $e['plan']], 201);
}

function api_h_pillole_modifica(array $ctx): void {
    api_h_pillole_serve();
    api_h_limite_scritture($ctx, 'api_pills_write');
    $e = pl_pillole_modifica((int)$ctx['utente']['id'], (int)$ctx['id'], api_corpo());
    api_h_fetta5_errore($e);
    api_ok(['plan' => $e['plan']]);
}

function api_h_pillole_togli(array $ctx): void {
    api_h_pillole_serve();
    api_h_limite_scritture($ctx, 'api_pills_write');
    if (!td_pill_elimina((int)$ctx['utente']['id'], (int)$ctx['id'])) api_errore('not_found', 'Therapy not found');
    api_ok();
}

function api_h_pillole_calendario(array $ctx): void {
    api_h_pillole_serve();
    api_h_limite_scritture($ctx, 'api_pills_write');
    $e = pl_pillole_calendario((int)$ctx['utente']['id'], (int)$ctx['id'], api_corpo());
    api_h_fetta5_errore($e);
    api_ok($e);
}

function api_h_pillole_storia(array $ctx): void {
    api_h_pillole_serve();
    $e = pl_pillole_storia((int)$ctx['utente']['id'], (int)$ctx['id'], api_h_param('month'), api_h_param('days'));
    api_h_fetta5_errore($e);
    api_ok($e);
}

function api_h_pillole_presa(array $ctx): void {
    api_h_pillole_serve();
    api_h_limite_scritture($ctx, 'api_pills_write');
    $e = pl_pillole_spunta((int)$ctx['utente']['id'], (int)$ctx['id'], api_corpo());
    api_h_fetta5_errore($e);
    api_ok($e);
}

function api_h_pillole_tutte(array $ctx): void {
    api_h_pillole_serve();
    api_h_limite_scritture($ctx, 'api_pills_write');
    $e = pl_pillole_tutte((int)$ctx['utente']['id'], api_corpo());
    api_h_fetta5_errore($e);
    api_ok($e);
}

/* ---------------- Diario ---------------- */

function api_h_diario_giorno(array $ctx): void {
    $e = dg_api_giorno((int)$ctx['utente']['id'], api_h_param('date'));
    api_h_fetta5_errore($e);
    api_ok($e);
}
function api_h_diario_giorno_salva(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_diary_write');
    $e = dg_api_giorno_salva((int)$ctx['utente']['id'], api_corpo());
    api_h_fetta5_errore($e);
    api_ok($e);
}
function api_h_diario_mese(array $ctx): void {
    $e = dg_api_mese((int)$ctx['utente']['id'], api_h_param('month'));
    api_h_fetta5_errore($e);
    api_ok($e);
}
function api_h_diario_numeri(array $ctx): void {
    $e = dg_api_numeri((int)$ctx['utente']['id'], api_h_param('year'));
    api_h_fetta5_errore($e);
    api_ok($e);
}
function api_h_diario_ai_elenco(array $ctx): void { api_ok(dg_api_ai_elenco((int)$ctx['utente']['id'])); }
function api_h_diario_ai_resoconto(array $ctx): void {
    $r = dg_api_ai_resoconto((int)$ctx['utente']['id'], (int)$ctx['id']);
    if ($r === null) api_errore('not_found', 'Report not found');
    api_ok($r);
}
function api_h_diario_ai_libro(array $ctx): void {
    $r = dg_api_ai_libro((int)$ctx['utente']['id'], (int)$ctx['id']);
    if ($r === null) api_errore('not_found', 'Book not found');
    api_ok($r);
}
function api_h_diario_voce_crea(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_diary_write');
    $e = dg_api_voce_crea((int)$ctx['utente']['id'], api_corpo());
    api_h_fetta5_errore($e);
    api_ok($e, 201);
}
function api_h_diario_voce_modifica(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_diary_write');
    $e = dg_api_voce_modifica((int)$ctx['utente']['id'], (int)$ctx['id'], api_corpo());
    api_h_fetta5_errore($e);
    api_ok($e);
}
function api_h_diario_voce_togli(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_diary_write');
    if (!dg_api_voce_elimina((int)$ctx['utente']['id'], (int)$ctx['id'])) api_errore('not_found', 'Item not found');
    api_ok();
}
function api_h_diario_impostazioni(array $ctx): void {
    api_ok(['settings' => dg_settings((int)$ctx['utente']['id'])]);
}
function api_h_diario_impostazioni_salva(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_diary_write');
    $e = dg_api_impostazioni_salva((int)$ctx['utente']['id'], api_corpo());
    api_h_fetta5_errore($e);
    api_ok($e);
}

/* ---------------- Planner: impostazioni ---------------- */

function api_h_planner_impostazioni(array $ctx): void {
    api_ok(['settings' => pl_settings((int)$ctx['utente']['id'])]);
}
function api_h_planner_impostazioni_salva(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_planner_write');
    $uid = (int)$ctx['utente']['id'];
    pl_settings($uid);   // la riga deve esistere
    $r = pl_api_impostazioni_salva($uid, api_corpo());
    if (isset($r['errore'])) api_errore($r['errore']['codice'], $r['errore']['testo'], 422, ['field' => $r['errore']['campo']]);
    api_ok(['settings' => pl_settings($uid)]);
}

/* ---------------- Immagine di un articolo ---------------- */

function api_h_shopping_img_carica(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_shopping_write');
    $e = sp_img_carica((int)$ctx['utente']['id'], (int)$ctx['id']);
    api_h_fetta5_errore($e);
    api_ok($e);
}
function api_h_shopping_img_togli(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_shopping_write');
    if (!sp_img_togli((int)$ctx['utente']['id'], (int)$ctx['id'])) api_errore('not_found', 'Item not found');
    api_ok();
}
/* Qui la risposta non e' JSON ma il file. Il tipo lo decide il server dall'estensione che ha scelto
   lui stesso; «nosniff» impedisce al browser di indovinarne un altro. */
function api_h_shopping_img_leggi(array $ctx): void {
    $f = sp_img_file((int)$ctx['utente']['id'], (int)$ctx['id']);
    if (!$f) api_errore('not_found', 'Image not found');
    header('Content-Type: ' . $f['mime']);
    header('Content-Length: ' . filesize($f['path']));
    header('Cache-Control: private, max-age=3600');
    header('X-Content-Type-Options: nosniff');
    readfile($f['path']);
    exit;
}

/* ---------------- Immagini e audio delle righe sincronizzate (lib/media_api.php) ---------------- */

function api_h_media_errore(array $esito): void {
    if (!isset($esito['errore'])) return;
    [$codice, $campo, $testo] = $esito['errore'];
    api_errore($codice, $testo, null, ['field' => $campo]);
}
function api_h_media_carica(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_media_write', 120);
    $e = media_carica((int)$ctx['utente']['id'], (string)$ctx['tbl'], (string)$ctx['uuid'], (string)$ctx['campo'], $_FILES['file'] ?? null);
    api_h_media_errore($e);
    api_ok($e);
}
function api_h_media_togli(array $ctx): void {
    api_h_limite_scritture($ctx, 'api_media_write', 120);
    $r = media_togli((int)$ctx['utente']['id'], (string)$ctx['tbl'], (string)$ctx['uuid'], (string)$ctx['campo']);
    if ($r === null) api_errore('validation', 'Unknown table or field', null, ['field' => 'field']);
    if ($r === false) api_errore('not_found', 'Row not found');
    api_ok();
}

/* Lo spazio usato da immagini e audio e quello a disposizione (lib/media_api.php). */
function api_h_storage(array $ctx): void {
    api_ok(['used' => media_usato((int)$ctx['utente']['id']), 'quota' => media_quota()]);
}

/* La ricerca di un posto (la stessa del planner: Google Places, OpenStreetMap di scorta). Il limite per utente e' lo stesso
   della pagina (40 al minuto): la chiave resta sul server e le risposte si tengono in cache. */
function api_h_places_search(array $ctx): void {
    if (!sec_rate_limit('geocode_write', (int)$ctx['utente']['id'], 40, 60)) api_errore('rate_limited');
    $q = isset($_GET['q']) ? sec_str($_GET['q'], 120) : '';
    $q = trim((string)preg_replace('/\s+/u', ' ', $q));
    if (mb_strlen($q, 'UTF-8') < 3) api_ok(['places' => []]);
    api_ok(['places' => pl_place_lookup($q)]);
}

/* Secondo passo: le coordinate del posto davvero scelto (e' la chiamata che costa). */
function api_h_places_details(array $ctx): void {
    if (!sec_rate_limit('geocode_write', (int)$ctx['utente']['id'], 40, 60)) api_errore('rate_limited');
    $ref = isset($_GET['ref']) ? sec_str($_GET['ref'], 300) : '';
    if ($ref === '') api_errore('validation', 'ref', 422);
    $punto = pl_place_punto($ref);
    if (!$punto) api_errore('not_found');
    api_ok(['place' => $punto]);
}

/* ---------------- Meteo (stessa logica di planner/meteo_api.php: le funzioni stanno in lib/planner/pl_meteo.php) ---------------- */
function api_meteo_risposta(bool $on, ?string $place, ?float $lat, ?float $lon, bool $manuale = false, ?bool $auto = null): array {
    $r = [
        'enabled' => $on, 'place' => $place, 'lat' => $lat, 'lon' => $lon, 'manual' => $manuale,
        /* true = il luogo segue la posizione viva del telefono; false = resta quello scelto */
        'auto' => $auto ?? false,
        'fonte' => WX_FONTE, 'fonte_url' => WX_FONTE_URL, 'giorni' => (object)[], 'adesso' => null,
        'nota_affidabilita' => t('planner.wx_nota_affidabilita'),
    ];
    if ($on && $lat !== null && $lon !== null) {
        $data = wx_fetch($lat, $lon);
        if ($data) {
            $r['giorni'] = (object)wx_giorni($data);
            $r['adesso'] = wx_adesso($data);
        } else $r['errore'] = t('planner.wx_non_raggiungibili');
    }
    return $r;
}

function api_h_meteo(array $ctx): void {
    date_default_timezone_set('Europe/Rome');
    $uid = (int)$ctx['utente']['id'];
    $s = sec_one("SELECT weather_enabled, weather_lat, weather_lon, weather_place FROM planner_settings WHERE user_id = ?", [$uid], 'i');
    $on = $s && (int)$s['weather_enabled'] === 1 && $s['weather_lat'] !== null;
    $place = $s['weather_place'] ?? null;
    if ($on && ($place === null || $place === '')) {
        $place = wx_place_nome((float)$s['weather_lat'], (float)$s['weather_lon']);
        if ($place !== null) sec_q("UPDATE planner_settings SET weather_place = ? WHERE user_id = ?", [$place, $uid], 'si');
    }
    /* spento, le coordinate salvate viaggiano lo stesso: riaccendendo l'app non deve chiedere di nuovo il posto */
    $haPunto = $s && $s['weather_lat'] !== null && $s['weather_lon'] !== null;
    api_ok(api_meteo_risposta($on, $place, $haPunto ? (float)$s['weather_lat'] : null, $haPunto ? (float)$s['weather_lon'] : null, false, wx_auto_attivo($uid)));
}

function api_h_meteo_accendi(array $ctx): void {
    date_default_timezone_set('Europe/Rome');
    $uid = (int)$ctx['utente']['id'];
    $c = api_corpo();
    $lat = sec_float($c['lat'] ?? null, -90, 90, 999);
    $lon = sec_float($c['lon'] ?? null, -180, 180, 999);
    if ($lat === 999.0 || $lon === 999.0) api_errore('validation', 'lat', 422);
    $place = wx_place_nome($lat, $lon);
    $auto = wx_auto_da_richiesta($c['auto'] ?? null);   // assente = la posizione e' del dispositivo: la si segue
    wx_salva_posizione($uid, $lat, $lon, $place, $auto);
    api_ok(api_meteo_risposta(true, $place, $lat, $lon, false, $auto));
}

/* Un luogo scelto a mano che RESTA (a differenza di weather/preview, che guarda e basta): modalita' «a mano». */
function api_h_meteo_luogo(array $ctx): void {
    date_default_timezone_set('Europe/Rome');
    $uid = (int)$ctx['utente']['id'];
    $c = api_corpo();
    $lat = sec_float($c['lat'] ?? null, -90, 90, 999);
    $lon = sec_float($c['lon'] ?? null, -180, 180, 999);
    if ($lat === 999.0 || $lon === 999.0) api_errore('validation', 'lat', 422);
    $place = isset($c['place']) ? sec_str((string)$c['place'], 120) : '';
    if ($place === '') $place = (string)wx_place_nome($lat, $lon);
    wx_salva_posizione($uid, $lat, $lon, $place !== '' ? $place : null, false);
    api_ok(api_meteo_risposta(true, $place !== '' ? $place : null, $lat, $lon, false, false));
}

/* Solo la modalita': {auto: true|false}. Il posto salvato non cambia. */
function api_h_meteo_modo(array $ctx): void {
    $uid = (int)$ctx['utente']['id'];
    $c = api_corpo();
    wx_imposta_auto($uid, wx_auto_da_richiesta($c['auto'] ?? null));
    api_ok(['auto' => wx_auto_attivo($uid)]);
}

/* L'IA ricava una tabella dal testo incollato. Non salva niente: il telefono crea o aggiorna la tabella da solo (offline-first). */
function api_h_tracker_ai_tabella(array $ctx): void {
    $uid = (int)$ctx['utente']['id'];
    sec_require_rate('tracker_ai', $uid, 20, 3600);
    $c = api_corpo();
    $r = tkai_tabella($uid, (string)($c['text'] ?? ''), (string)($c['request'] ?? ''));
    if (!$r['ok']) {
        api_errore($r['code'] === 'plan_limit' ? 'quota_exceeded' : 'invalid_request', $r['message'], (int)$r['http'], ['reason' => $r['code']]);
    }
    api_ok(['cols' => $r['cols'], 'rows' => $r['rows'], 'cells' => (object)$r['cells']]);
}

/* «Nuovo progetto» dell'app: la foto di un programma diventa una lista di parti, come sul sito. */
function api_h_progetti_foto(array $ctx): void {
    $uid = (int)$ctx['utente']['id'];
    sec_require_rate('progetti_foto', $uid, 20, 3600);
    $r = prog_leggi_foto($uid, prog_foto_valide(api_corpo()['photos'] ?? []));
    if (!$r['ok']) api_errore($r['code'] === 'plan_limit' ? 'quota_exceeded' : 'invalid_request', $r['message'], (int)$r['http'], ['reason' => $r['code']]);
    api_ok(['title' => $r['titolo'], 'parts' => array_map(fn($p) => ['name' => $p['nome'], 'level' => $p['liv'], 'date' => $p['data'], 'minutes' => $p['tutto']], $r['parti'])]);
}

/* L'assistente IA della parola (modifica di una carta di lingua), per l'app: lo stesso
   lavoro e gli stessi addebiti del riquadro del sito (lib/fc/fc_ai_parola.php). */
function api_vocab_ai_corso(int $uid, array $c): array {
    $corso = fc_ai_parola_corso($uid, 0, sec_str(api_testo($c['course'] ?? ''), 64));
    if (!$corso) api_errore('not_found', 'Course not found');
    return $corso;
}
function api_vocab_ai_errore(array $r): void {
    $codice = (string)($r['error'] ?? '');
    if ($codice === 'limite_piano') api_errore('forbidden', (string)($r['message'] ?? t('fcv.ia_crediti_finiti')), 402, ['reason' => 'plan_limit']);
    if ($codice === 'vuota') api_errore('validation', t('fcv.ia_serve_parola'), 422, ['reason' => 'empty']);
    if ($codice === 'credito' || $codice === 'ia_credito') api_errore('server_error', t('fcv.ia_credito_google'), 503, ['reason' => 'ai_credit']);
    api_errore('server_error', (string)($r['message'] ?? t('fcv.ia_errore')), 502, ['reason' => 'ai_failed']);
}
function api_h_vocab_ai_compila(array $ctx): void {
    $uid = (int)$ctx['utente']['id'];
    if (!sec_rate_limit('fc_ai', $uid, 30, 60)) api_errore('rate_limited');
    $c = api_corpo();
    $corso = api_vocab_ai_corso($uid, $c);
    $r = fc_ai_parola_compila($uid, $corso, api_testo($c['word'] ?? ''), api_testo($c['translation'] ?? ''), api_testo($c['directions'] ?? ''));
    if (!$r['ok']) api_vocab_ai_errore($r);
    api_ok(['word' => $r['q'], 'translation' => $r['a'], 'meaning' => $r['m'], 'example' => $r['ex']]);
}
/* «Generate with AI» of a language's bulk entry (fc_insert.php, section «ia-parole»): words on a topic, or a list
   completed (translation, meaning, example). The same work and the same charge as fc_ai.php?azione=parole. */
function api_h_vocab_ai_parole(array $ctx): void {
    $uid = (int)$ctx['utente']['id'];
    if (!sec_rate_limit('fc_ai', $uid, 30, 60)) api_errore('rate_limited');
    $c = api_corpo();
    $corso = api_vocab_ai_corso($uid, $c);
    $lista = function ($v, int $max): array {
        return array_slice(array_values(array_filter(array_map(function ($x) { return is_string($x) ? trim($x) : ''; }, is_array($v) ? $v : []))), 0, $max);
    };
    $in = [
        'argomento'   => api_testo($c['topic'] ?? ''),
        'parole'      => $lista($c['words'] ?? [], 60),
        'livello'     => api_testo($c['level'] ?? ''),
        'quante'      => (int)($c['count'] ?? 20),
        'significato' => !empty($c['meaning']) ? 1 : 0,
        'esempio'     => !empty($c['example']) ? 1 : 0,
        'indicazioni' => api_testo($c['directions'] ?? ''),
        'escludi'     => $lista($c['exclude'] ?? [], 400),
    ];
    $b = fc_ai_controlla_budget($uid, fc_ai_preventivo('parole', $in));
    if (!$b['ok']) api_errore('forbidden', t('fcv.ia_crediti_finiti'), 402, ['reason' => 'plan_limit']);
    $e = fc_ai_azione_parole($in, fc_lingua_nome($corso['learn_lang'], true, 'en'), fc_lingua_nome($corso['known_lang'], false, 'en'));
    if (!$e['ok']) {
        if (($e['token']['totali'] ?? 0) > 0) sec_log_error('fc_ai', "api parole fallita ({$e['error']}), token pagati da noi: {$e['token']['totali']}");
        if ($e['error'] === 'vuota') api_errore('validation', t('fc.vai_vuoto'), 422, ['reason' => 'empty']);
        api_vocab_ai_errore(['error' => $e['error']]);
    }
    $crediti = ai_crediti_da_token($e['token']['utili'], $e['modello']);
    ai_crediti_addebita($uid, $crediti, ['model' => $e['modello'], 'provider_tokens' => $e['token']['totali'], 'note' => 'fc_ai:parole app']);
    api_ok([
        'words' => array_map(function ($p) {
            return ['word' => $p['q'], 'translation' => $p['a'], 'meaning' => $p['m'], 'example' => $p['ex']];
        }, $e['dati']['parole'] ?? []),
        'credits' => $crediti,
    ]);
}
/* The AI of the study cards (fc_insert.php, section «ia» and «Improve with AI»): the same actions, the same answers and
   the same charge as fc_ai.php (lib/fc/fc_ai_esegui.php). Body: {action: stima|concetti|densita|carte|migliora, ...}
   with the fields fc_ai.php reads. Answer: what fc_ai.php answers, without «ok». Errors: 402 plan_limit (with
   estimate and available), 422 validation, 502 ai_failed (with retryable), 503 ai_credit. */
function api_h_fc_ai(array $ctx): void {
    $uid = (int)$ctx['utente']['id'];
    if (!sec_rate_limit('fc_ai', $uid, 30, 60)) api_errore('rate_limited');
    fc_ai_scadenza_imposta();
    $c = api_corpo();
    $azione = api_testo($c['action'] ?? '');
    if (!in_array($azione, ['stima', 'concetti', 'densita', 'carte', 'migliora'], true)) api_errore('validation', 'Unknown action', 422);
    unset($c['action']);
    $r = fc_ai_esegui($uid, ['azione' => $azione] + $c, ' app');
    $b = $r['corpo'];
    if (!empty($b['ok'])) {
        unset($b['ok']);
        api_ok($b);
    }
    $codice = (string)($b['error'] ?? '');
    if ($codice === 'limite_piano') api_errore('forbidden', t('fcv.ia_crediti_finiti'), 402,
        ['reason' => 'plan_limit', 'estimate' => $b['stima'] ?? null, 'available' => $b['disponibili'] ?? null]);
    if ($codice === 'credito' || $codice === 'ia_credito') api_errore('server_error', t('fcv.ia_credito_google'), 503, ['reason' => 'ai_credit']);
    if ($r['http'] === 400 || $r['http'] === 422) api_errore('validation', $codice ?: 'Not valid', 422, ['reason' => $codice]);
    api_errore('server_error', t('fc.ibfai_errore_ia'), 502, ['reason' => $codice ?: 'ai_failed', 'retryable' => !empty($b['riprovabile'])]);
}
function api_h_vocab_ai_immagine(array $ctx): void {
    $uid = (int)$ctx['utente']['id'];
    if (!sec_rate_limit('fc_ai_img', $uid, 10, 60)) api_errore('rate_limited');
    $c = api_corpo();
    $corso = api_vocab_ai_corso($uid, $c);
    $r = fc_ai_parola_immagine($uid, $corso, [
        'parola' => api_testo($c['word'] ?? ''), 'traduzione' => api_testo($c['translation'] ?? ''),
        'esempio' => api_testo($c['example'] ?? ''), 'usa_esempio' => !empty($c['use_example']),
        'vettoriale' => !empty($c['vector']), 'indicazioni' => api_testo($c['directions'] ?? ''),
    ]);
    if (!$r['ok']) api_vocab_ai_errore($r);
    api_ok(['mime' => $r['mime'], 'data' => $r['data']]);
}

function api_h_meteo_spegni(array $ctx): void {
    sec_q("UPDATE planner_settings SET weather_enabled = 0 WHERE user_id = ?", [(int)$ctx['utente']['id']], 'i');
    api_ok(['enabled' => false]);
}

function api_h_meteo_anteprima(array $ctx): void {
    date_default_timezone_set('Europe/Rome');
    $c = api_corpo();
    $lat = sec_float($c['lat'] ?? null, -90, 90, 999);
    $lon = sec_float($c['lon'] ?? null, -180, 180, 999);
    if ($lat === 999.0 || $lon === 999.0) api_errore('validation', 'lat', 422);
    $place = isset($c['place']) ? sec_str((string)$c['place'], 120) : '';
    if ($place === '') $place = (string)wx_place_nome($lat, $lon);
    api_ok(api_meteo_risposta(true, $place, $lat, $lon, true));
}

function api_h_meteo_luoghi(array $ctx): void {
    if (!sec_rate_limit('meteo_cerca', (int)$ctx['utente']['id'], 40, 60)) api_errore('rate_limited');
    $q = isset($_GET['q']) ? sec_str($_GET['q'], 120) : '';
    $q = trim((string)preg_replace('/\s+/u', ' ', $q));
    if (mb_strlen($q, 'UTF-8') < 3) api_ok(['places' => []]);
    api_ok(['places' => wx_cerca($q)]);
}

/* I consumi dell'IA del mese (le barre sotto l'avatar). Stessi numeri di home_api.php?ajax=ai_usage. */
function api_h_home_ai_usage(array $ctx): void {
    $p = standout_get_piano_utente((int)$ctx['utente']['id']);
    if (!$p) api_ok(['plan' => null]);
    $voce = function ($usato, $limite) { return ['used' => (int)$usato, 'limit' => $limite === null ? null : (int)$limite]; };
    api_ok(['plan' => [
        'name' => ucfirst((string)$p['name']),
        'resets' => date('Y-m-01', strtotime('first day of next month')),
        'audio' => $voce($p['monthly_audio_chars'], $p['audio_chars_limit']),
        'images' => $voce($p['monthly_generated_images'], $p['images_limit']),
        'tokens' => $voce($p['monthly_text_tokens'], $p['text_tokens_limit']),
    ]]);
}

/* L'immagine di un articolo e' privata (uploads/tobuy): si legge solo qui, dal uuid della riga, con il token. */
function api_h_media_leggi(array $ctx): void {
    $uid = (int)$ctx['utente']['id'];
    $id = media_e_articolo((string)$ctx['tbl'], (string)$ctx['campo']) ? media_id_articolo($uid, (string)$ctx['uuid']) : null;
    $f = $id !== null ? sp_img_file($uid, $id) : null;
    if (!$f) api_errore('not_found', 'Image not found');
    header('Content-Type: ' . $f['mime']);
    header('Content-Length: ' . filesize($f['path']));
    header('Cache-Control: private, max-age=3600');
    header('X-Content-Type-Options: nosniff');
    readfile($f['path']);
    exit;
}

/* ---------------- L'elenco delle rotte ---------------- */

$tokenECookie = ['token', 'cookie'];

api_v1_esegui([
    ['POST',   'auth/login',        'api_h_login',            []],
    ['POST',   'auth/register',     'api_h_registra',         []],
    ['POST',   'auth/forgot',       'api_h_password_dimenticata', []],
    ['POST',   'auth/refresh',      'api_h_rinnova',          []],
    ['POST',   'auth/logout',       'api_h_logout',           ['accetta' => ['token'], 'termini' => false]],
    ['POST',   'auth/logout_all',   'api_h_logout_tutti',     ['accetta' => $tokenECookie, 'termini' => false]],
    ['POST',   'auth/accept_terms', 'api_h_accetta_termini',  ['accetta' => $tokenECookie, 'termini' => false]],
    ['GET',    'auth/devices',      'api_h_dispositivi',      ['accetta' => $tokenECookie]],
    ['DELETE', 'auth/devices/{id}', 'api_h_dispositivo_togli', ['accetta' => $tokenECookie]],
    ['GET',    'me',                'api_h_me',               ['accetta' => $tokenECookie]],
    ['GET',    'settings',          'api_h_settings_leggi',   ['accetta' => ['token']]],
    ['PUT',    'settings',          'api_h_settings_scrivi',  ['accetta' => ['token']]],
    ['GET',    'notes/quick',       'api_h_nota_leggi',       ['accetta' => $tokenECookie]],
    ['PUT',    'notes/quick',       'api_h_nota_scrivi',      ['accetta' => $tokenECookie]],
    ['GET',    'tasks',             'api_h_tasks_elenco',     ['accetta' => $tokenECookie]],
    ['POST',   'tasks',             'api_h_tasks_crea',       ['accetta' => $tokenECookie]],
    ['PATCH',  'tasks/{id}',        'api_h_tasks_modifica',   ['accetta' => $tokenECookie]],
    ['DELETE', 'tasks/{id}',        'api_h_tasks_togli',      ['accetta' => $tokenECookie]],
    ['GET',    'events',            'api_h_eventi_elenco',    ['accetta' => $tokenECookie]],
    ['GET',    'events/{id}',       'api_h_evento_uno',       ['accetta' => $tokenECookie]],
    ['POST',   'events',            'api_h_eventi_crea',      ['accetta' => $tokenECookie]],
    ['PATCH',  'events/{id}',       'api_h_eventi_modifica',  ['accetta' => $tokenECookie]],
    ['DELETE', 'events/{id}',       'api_h_eventi_togli',     ['accetta' => $tokenECookie]],
    ['GET',    'habits',            'api_h_abitudini_elenco', ['accetta' => $tokenECookie]],
    ['GET',    'habits/logs',       'api_h_abitudini_log',    ['accetta' => $tokenECookie]],
    ['GET',    'habits/{id}',       'api_h_abitudine_una',    ['accetta' => $tokenECookie]],
    ['POST',   'habits',            'api_h_abitudini_crea',   ['accetta' => $tokenECookie]],
    ['PATCH',  'habits/{id}',       'api_h_abitudini_modifica', ['accetta' => $tokenECookie]],
    ['DELETE', 'habits/{id}',       'api_h_abitudini_togli',  ['accetta' => $tokenECookie]],
    ['POST',   'habits/{id}/log',   'api_h_abitudini_checkin', ['accetta' => $tokenECookie]],
    ['POST',   'habits/{id}/note',  'api_h_abitudini_nota',   ['accetta' => $tokenECookie]],
    ['GET',    'shopping',          'api_h_shopping_elenco',  ['accetta' => $tokenECookie]],
    ['POST',   'shopping',          'api_h_shopping_crea',    ['accetta' => $tokenECookie]],
    ['GET',    'shopping/history',  'api_h_shopping_storia',  ['accetta' => $tokenECookie]],
    ['GET',    'shopping/categories', 'api_h_shopping_categorie', ['accetta' => $tokenECookie]],
    ['POST',   'shopping/categories', 'api_h_shopping_cat_crea', ['accetta' => $tokenECookie]],
    ['PATCH',  'shopping/categories/{id}', 'api_h_shopping_cat_modifica', ['accetta' => $tokenECookie]],
    ['DELETE', 'shopping/categories/{id}', 'api_h_shopping_cat_togli', ['accetta' => $tokenECookie]],
    ['PATCH',  'shopping/{id}',     'api_h_shopping_modifica', ['accetta' => $tokenECookie]],
    ['DELETE', 'shopping/{id}',     'api_h_shopping_togli',   ['accetta' => $tokenECookie]],
    ['POST',   'shopping/{id}/image', 'api_h_shopping_img_carica', ['accetta' => $tokenECookie]],
    ['GET',    'shopping/{id}/image', 'api_h_shopping_img_leggi',  ['accetta' => $tokenECookie]],
    ['POST',   'media/{tbl}/{uuid}/{campo}', 'api_h_media_carica', ['accetta' => ['token']]],
    ['DELETE', 'media/{tbl}/{uuid}/{campo}', 'api_h_media_togli',  ['accetta' => ['token']]],
    ['GET',    'media/{tbl}/{uuid}/{campo}', 'api_h_media_leggi',  ['accetta' => ['token']]],
    ['DELETE', 'shopping/{id}/image', 'api_h_shopping_img_togli',  ['accetta' => $tokenECookie]],
    ['POST',   'tasks/bulk',        'api_h_tasks_bulk',       ['accetta' => $tokenECookie]],
    ['POST',   'tasks/reorder',     'api_h_tasks_riordina',   ['accetta' => $tokenECookie]],
    ['POST',   'shopping/bulk',     'api_h_shopping_bulk',    ['accetta' => $tokenECookie]],
    ['POST',   'shopping/reorder',  'api_h_shopping_riordina', ['accetta' => $tokenECookie]],
    ['POST',   'habits/reorder',    'api_h_abitudini_riordina', ['accetta' => $tokenECookie]],
    ['GET',    'habits/categories', 'api_h_abitudini_categorie', ['accetta' => $tokenECookie]],
    ['POST',   'habits/categories', 'api_h_abitudini_cat_crea', ['accetta' => $tokenECookie]],
    ['GET',    'habits/settings',   'api_h_abitudini_impostazioni', ['accetta' => $tokenECookie]],
    ['PATCH',  'habits/settings',   'api_h_abitudini_impostazioni_salva', ['accetta' => $tokenECookie]],
    ['PATCH',  'habits/categories/{id}', 'api_h_abitudini_cat_modifica', ['accetta' => $tokenECookie]],
    ['DELETE', 'habits/categories/{id}', 'api_h_abitudini_cat_togli', ['accetta' => $tokenECookie]],
    ['GET',    'pills',             'api_h_pillole_giorno',   ['accetta' => $tokenECookie]],
    ['GET',    'pills/plans',       'api_h_pillole_terapie',  ['accetta' => $tokenECookie]],
    ['POST',   'pills/plans',       'api_h_pillole_crea',     ['accetta' => $tokenECookie]],
    ['PATCH',  'pills/plans/{id}',  'api_h_pillole_modifica', ['accetta' => $tokenECookie]],
    ['DELETE', 'pills/plans/{id}',  'api_h_pillole_togli',    ['accetta' => $tokenECookie]],
    ['POST',   'pills/plans/{id}/day', 'api_h_pillole_calendario', ['accetta' => $tokenECookie]],
    ['GET',    'pills/plans/{id}/history', 'api_h_pillole_storia', ['accetta' => $tokenECookie]],
    ['PATCH',  'pills/doses/{id}',  'api_h_pillole_presa',    ['accetta' => $tokenECookie]],
    ['POST',   'pills/doses/bulk',  'api_h_pillole_tutte',    ['accetta' => $tokenECookie]],
    ['GET',    'diary/day',         'api_h_diario_giorno',    ['accetta' => $tokenECookie]],
    ['PATCH',  'diary/day',         'api_h_diario_giorno_salva', ['accetta' => $tokenECookie]],
    ['GET',    'diary/month',       'api_h_diario_mese',      ['accetta' => $tokenECookie]],
    ['GET',    'diary/insights',    'api_h_diario_numeri',    ['accetta' => $tokenECookie]],
    ['GET',    'diary/ai',          'api_h_diario_ai_elenco', ['accetta' => $tokenECookie]],
    ['GET',    'diary/ai/reports/{id}', 'api_h_diario_ai_resoconto', ['accetta' => $tokenECookie]],
    ['GET',    'diary/ai/books/{id}',   'api_h_diario_ai_libro',     ['accetta' => $tokenECookie]],
    ['POST',   'diary/items',       'api_h_diario_voce_crea', ['accetta' => $tokenECookie]],
    ['PATCH',  'diary/items/{id}',  'api_h_diario_voce_modifica', ['accetta' => $tokenECookie]],
    ['DELETE', 'diary/items/{id}',  'api_h_diario_voce_togli', ['accetta' => $tokenECookie]],
    ['GET',    'diary/settings',    'api_h_diario_impostazioni', ['accetta' => $tokenECookie]],
    ['PATCH',  'diary/settings',    'api_h_diario_impostazioni_salva', ['accetta' => $tokenECookie]],
    ['GET',    'planner/settings',  'api_h_planner_impostazioni',       ['accetta' => $tokenECookie]],
    ['PATCH',  'planner/settings',  'api_h_planner_impostazioni_salva', ['accetta' => $tokenECookie]],
    ['GET',    'pomodoro/settings', 'api_h_pomodoro_impostazioni',       ['accetta' => $tokenECookie]],
    ['PATCH',  'pomodoro/settings', 'api_h_pomodoro_impostazioni_salva', ['accetta' => $tokenECookie]],
    ['GET',    'university/settings', 'api_h_voti_impostazioni',       ['accetta' => $tokenECookie]],
    ['PATCH',  'university/settings', 'api_h_voti_impostazioni_salva', ['accetta' => $tokenECookie]],
    ['GET',    'home/layout',       'api_h_home_layout',                 ['accetta' => $tokenECookie]],
    ['PUT',    'home/layout',       'api_h_home_layout_salva',           ['accetta' => $tokenECookie]],
    ['GET',    'home/ai_usage',     'api_h_home_ai_usage',               ['accetta' => $tokenECookie]],
    ['GET',    'storage',           'api_h_storage',                     ['accetta' => ['token']]],
    ['GET',    'places/search',     'api_h_places_search',                ['accetta' => ['token']]],
    ['GET',    'places/details',    'api_h_places_details',               ['accetta' => ['token']]],
    ['GET',    'weather',           'api_h_meteo',                        ['accetta' => ['token']]],
    ['POST',   'weather/enable',    'api_h_meteo_accendi',                ['accetta' => ['token']]],
    ['POST',   'weather/disable',   'api_h_meteo_spegni',                 ['accetta' => ['token']]],
    ['POST',   'weather/place',     'api_h_meteo_luogo',                  ['accetta' => ['token']]],
    ['POST',   'weather/mode',      'api_h_meteo_modo',                   ['accetta' => ['token']]],
    ['POST',   'weather/preview',   'api_h_meteo_anteprima',              ['accetta' => ['token']]],
    ['POST',   'tracker/ai-table',  'api_h_tracker_ai_tabella',           ['accetta' => ['token']]],
    ['POST',   'projects/read-photo', 'api_h_progetti_foto',              ['accetta' => ['token']]],
    ['POST',   'vocab/ai-fill',     'api_h_vocab_ai_compila',             ['accetta' => ['token']]],
    ['POST',   'vocab/ai-image',    'api_h_vocab_ai_immagine',            ['accetta' => ['token']]],
    ['POST',   'vocab/ai-words',    'api_h_vocab_ai_parole',              ['accetta' => ['token']]],
    ['POST',   'fc/ai',             'api_h_fc_ai',                        ['accetta' => ['token']]],
    ['GET',    'weather/places',    'api_h_meteo_luoghi',                 ['accetta' => ['token']]],
    /* Il Mercato (lib/market/market_api.php): mazzi e appunti condivisi, per il sito e per l'app */
    ...mk_api_rotte($tokenECookie),
    /* Sincronizzazione con l'app (docs/ARCHITETTURA_APP.md §3.3): SOLO con il token, sono le rotte dell'app */
    ['POST',   'sync/push',         'api_h_sync_push',        ['accetta' => ['token']]],
    ['GET',    'sync/pull',         'api_h_sync_pull',        ['accetta' => ['token']]],
    ['GET',    'sync/state',        'api_h_sync_stato',       ['accetta' => ['token']]],
]);
