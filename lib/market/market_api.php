<?php
/* =====================================================================
   STANDOUT — IL MERCATO nell'API (/api/v1/market/*): i gestori sottili sopra lib/market/market_core.php.
   Li usano sia le pagine del sito (cookie + X-CSRF-Token, public/market/market.js) sia l'app (token).

     GET    market/home                    la vetrina: sezioni, materie, lingue, numeri
     GET    market/search?q&kind&type&learn&known&subject&school&media&min_cards&min_rating&sort&offset
     GET    market/suggest?q               suggerimenti mentre si scrive
     GET    market/listings/{code}         la scheda completa
     GET    market/listings/{code}/reviews?offset
     POST   market/listings/{code}/get     ottieni (l'unico punto d'ingresso: oggi gratis)
     PUT    market/listings/{code}/review  {rating 1-5, body}      DELETE la toglie
     POST   market/listings/{code}/report  {reason, body}
     POST   market/listings/{code}/save    {saved?: bool}  (senza: inverte)
     GET    market/listings/{code}/file    il PDF degli appunti (solo a chi l'ha ottenuto, all'autore, alla moderazione)
     GET    market/mine                    i miei annunci          GET market/library   ottenuti e salvati
     GET    market/sources                 i mazzi che posso offrire
     GET    market/sources/{type}/{id}     un mazzo, con le immagini per la copertina   (type: study | vocab)
     POST   market/listings                pubblica (JSON per i mazzi; multipart con «file» e «cover» per gli appunti)
     POST   market/listings/{code}/edit    cambia i dati (multipart se c'e' una copertina nuova)
     POST   market/listings/{code}/versions  pubblica una versione nuova {version_notes} (+ «file» per gli appunti)
     POST   market/listings/{code}/withdraw  {withdrawn: bool}
     GET    market/mod                     moderazione: segnalazioni e autori bloccati (solo moderatori)
     POST   market/mod/reports/{id}        {status: done|dismissed|open}
     POST   market/mod/listings/{code}     {remove: bool, reason}
     POST   market/mod/users/{id}          {blocked: bool, reason}
   ===================================================================== */

require_once __DIR__ . '/market_core.php';

/** Le rotte del Mercato, da aggiungere all'elenco di public/api/v1/index.php. */
function mk_api_rotte(array $tc): array {
    return [
        ['GET',    'market/home',                    'api_h_mk_vetrina',    ['accetta' => $tc]],
        ['GET',    'market/search',                  'api_h_mk_cerca',      ['accetta' => $tc]],
        ['GET',    'market/suggest',                 'api_h_mk_suggerisci', ['accetta' => $tc]],
        ['GET',    'market/mine',                    'api_h_mk_miei',       ['accetta' => $tc]],
        ['GET',    'market/library',                 'api_h_mk_libreria',   ['accetta' => $tc]],
        ['GET',    'market/sources',                 'api_h_mk_fonti',      ['accetta' => $tc]],
        ['GET',    'market/sources/study/{id}',      'api_h_mk_fonte_studio', ['accetta' => $tc]],
        ['GET',    'market/sources/vocab/{id}',      'api_h_mk_fonte_lingua', ['accetta' => $tc]],
        ['POST',   'market/listings',                'api_h_mk_pubblica',   ['accetta' => $tc]],
        ['GET',    'market/listings/{code}',         'api_h_mk_scheda',     ['accetta' => $tc]],
        ['GET',    'market/listings/{code}/reviews', 'api_h_mk_recensioni', ['accetta' => $tc]],
        ['POST',   'market/listings/{code}/get',     'api_h_mk_ottieni',    ['accetta' => $tc]],
        ['PUT',    'market/listings/{code}/review',  'api_h_mk_recensisci', ['accetta' => $tc]],
        ['DELETE', 'market/listings/{code}/review',  'api_h_mk_recensione_togli', ['accetta' => $tc]],
        ['POST',   'market/listings/{code}/report',  'api_h_mk_segnala',    ['accetta' => $tc]],
        ['POST',   'market/listings/{code}/save',    'api_h_mk_salva',      ['accetta' => $tc]],
        ['GET',    'market/listings/{code}/file',    'api_h_mk_file',       ['accetta' => $tc]],
        ['POST',   'market/listings/{code}/edit',    'api_h_mk_modifica',   ['accetta' => $tc]],
        ['POST',   'market/listings/{code}/versions', 'api_h_mk_versione',  ['accetta' => $tc]],
        ['POST',   'market/listings/{code}/withdraw', 'api_h_mk_ritira',    ['accetta' => $tc]],
        ['GET',    'market/mod',                     'api_h_mk_mod',        ['accetta' => $tc]],
        ['POST',   'market/mod/reports/{id}',        'api_h_mk_mod_segnalazione', ['accetta' => $tc]],
        ['POST',   'market/mod/listings/{code}',     'api_h_mk_mod_annuncio', ['accetta' => $tc]],
        ['POST',   'market/mod/users/{id}',          'api_h_mk_mod_utente', ['accetta' => $tc]],
    ];
}

/* ================= Aiuti ================= */

function api_mk_uid(array $ctx): int {
    return (int)$ctx['utente']['id'];
}

/** Prima di tutto: la migrazione c'e'? (altrimenti 503 con un codice chiaro, non un errore di database) */
function api_mk_pronto(): void {
    if (!mk_pronto()) api_errore('server_error', 'The market tables are missing: run sql/migrations/2026-11-29_market.sql', 503, ['reason' => 'market_not_ready']);
}

/** Il corpo: JSON, oppure i campi del modulo quando arrivano file (multipart). */
function api_mk_corpo(): array {
    $ct = (string)($_SERVER['CONTENT_TYPE'] ?? '');
    if (stripos($ct, 'multipart/form-data') !== false) return $_POST;
    return api_corpo();
}

function api_mk_file(string $campo): ?array {
    return isset($_FILES[$campo]) && is_array($_FILES[$campo]) && ($_FILES[$campo]['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE ? $_FILES[$campo] : null;
}

/** Un esito di market_core: ok -> 200 con i dati, altrimenti l'errore con il suo codice. */
function api_mk_esito(array $e, int $http = 200): void {
    if (!empty($e['ok'])) { unset($e['ok']); api_ok($e, $http); }
    $codice = (string)($e['code'] ?? 'server_error');
    $extra = array_filter(['field' => $e['field'] ?? null, 'reason' => $e['reason'] ?? null, 'listing' => $e['listing'] ?? null], fn($v) => $v !== null);
    if ($codice === 'blocked') api_errore('forbidden', 'Publishing is blocked for this account', 403, ['reason' => 'blocked']);
    if ($codice === 'payment_required') api_errore('forbidden', 'Payments are not available yet', 402, ['reason' => 'payment_required']);
    if ($codice === 'validation') api_errore('validation', null, null, $extra);
    if (in_array($codice, ['not_found', 'forbidden', 'rate_limited', 'conflict'], true)) api_errore($codice, null, null, $extra);
    api_errore('server_error');
}

function api_mk_scrittura(array $ctx, int $max = 120): void {
    if (!sec_rate_limit('market_write', api_mk_uid($ctx), $max, 60)) api_errore('rate_limited');
}

/* ================= Leggere ================= */

function api_h_mk_vetrina(array $ctx): void {
    api_mk_pronto();
    $uid = api_mk_uid($ctx);
    api_ok(mk_vetrina($uid) + ['updates' => mk_aggiornamenti($uid), 'can_moderate' => mk_moderatore($uid)]);
}

function api_h_mk_cerca(array $ctx): void {
    api_mk_pronto();
    $f = [];
    foreach (['q', 'kind', 'type', 'learn', 'known', 'subject', 'school', 'media', 'min_cards', 'min_rating', 'sort', 'offset'] as $k) {
        if (isset($_GET[$k]) && is_string($_GET[$k])) $f[$k] = $_GET[$k];
    }
    api_ok(mk_cerca(api_mk_uid($ctx), $f));
}

function api_h_mk_suggerisci(array $ctx): void {
    api_mk_pronto();
    api_ok(['suggestions' => mk_suggerimenti(is_string($_GET['q'] ?? null) ? $_GET['q'] : '')]);
}

function api_h_mk_scheda(array $ctx): void {
    api_mk_pronto();
    $s = mk_scheda((string)$ctx['code'], api_mk_uid($ctx));
    if (!$s) api_errore('not_found', 'Listing not found');
    api_ok(['listing' => $s]);
}

function api_h_mk_recensioni(array $ctx): void {
    api_mk_pronto();
    $l = mk_riga((string)$ctx['code'], api_mk_uid($ctx));
    if (!$l) api_errore('not_found');
    api_ok(['reviews' => mk_recensioni((int)$l['id'], api_mk_uid($ctx), sec_int($_GET['offset'] ?? 0, 0, 100000))]);
}

function api_h_mk_miei(array $ctx): void {
    api_mk_pronto();
    $uid = api_mk_uid($ctx);
    api_ok(['listings' => mk_miei($uid), 'blocked' => mk_bloccato($uid)]);
}

function api_h_mk_libreria(array $ctx): void {
    api_mk_pronto();
    api_ok(mk_libreria(api_mk_uid($ctx)));
}

function api_h_mk_fonti(array $ctx): void {
    api_mk_pronto();
    $uid = api_mk_uid($ctx);
    api_ok(['decks' => mk_fonti($uid), 'blocked' => mk_bloccato($uid), 'author_name' => mk_nome_utente($uid),
            'max_cards' => MK_MAX_CARTE, 'max_pdf' => MK_MAX_PDF]);
}

function api_h_mk_fonte_studio(array $ctx): void { api_h_mk_fonte($ctx, 'study'); }
function api_h_mk_fonte_lingua(array $ctx): void { api_h_mk_fonte($ctx, 'vocab'); }
function api_h_mk_fonte(array $ctx, string $tipo): void {
    api_mk_pronto();
    $f = mk_fonte(api_mk_uid($ctx), $tipo, (int)$ctx['id']);
    if (!$f) api_errore('not_found', 'Deck not found');
    api_ok(['deck' => $f]);
}

function api_h_mk_file(array $ctx): void {
    api_mk_pronto();
    mk_pdf_invia(api_mk_uid($ctx), (string)$ctx['code'], isset($_GET['download']));
}

/* ================= Scrivere ================= */

function api_h_mk_pubblica(array $ctx): void {
    api_mk_pronto();
    api_mk_scrittura($ctx, 20);
    $uid = api_mk_uid($ctx);
    if (!sec_rate_limit('market_publish', $uid, 30, 3600)) api_errore('rate_limited');
    api_mk_esito(mk_pubblica($uid, api_mk_corpo(), api_mk_file('file'), api_mk_file('cover'), mk_file_multipli($_FILES['preview'] ?? null)), 201);
}

function api_h_mk_modifica(array $ctx): void {
    api_mk_pronto();
    api_mk_scrittura($ctx);
    api_mk_esito(mk_modifica(api_mk_uid($ctx), (string)$ctx['code'], api_mk_corpo(), api_mk_file('cover')));
}

function api_h_mk_versione(array $ctx): void {
    api_mk_pronto();
    api_mk_scrittura($ctx, 20);
    api_mk_esito(mk_nuova_versione(api_mk_uid($ctx), (string)$ctx['code'], api_mk_corpo(), api_mk_file('file'), mk_file_multipli($_FILES['preview'] ?? null)), 201);
}

function api_h_mk_ritira(array $ctx): void {
    api_mk_pronto();
    api_mk_scrittura($ctx);
    $c = api_corpo();
    api_mk_esito(mk_ritira(api_mk_uid($ctx), (string)$ctx['code'], sec_bool($c['withdrawn'] ?? true)));
}

function api_h_mk_ottieni(array $ctx): void {
    api_mk_pronto();
    api_mk_scrittura($ctx, 30);
    api_mk_esito(mk_ottieni(api_mk_uid($ctx), (string)$ctx['code'], api_corpo()));
}

function api_h_mk_recensisci(array $ctx): void {
    api_mk_pronto();
    api_mk_scrittura($ctx);
    api_mk_esito(mk_recensione_salva(api_mk_uid($ctx), (string)$ctx['code'], api_corpo()));
}

function api_h_mk_recensione_togli(array $ctx): void {
    api_mk_pronto();
    api_mk_scrittura($ctx);
    api_mk_esito(mk_recensione_togli(api_mk_uid($ctx), (string)$ctx['code']));
}

function api_h_mk_segnala(array $ctx): void {
    api_mk_pronto();
    api_mk_scrittura($ctx);
    api_mk_esito(mk_segnala(api_mk_uid($ctx), (string)$ctx['code'], api_corpo()));
}

function api_h_mk_salva(array $ctx): void {
    api_mk_pronto();
    api_mk_scrittura($ctx);
    $c = api_corpo();
    api_mk_esito(mk_salva(api_mk_uid($ctx), (string)$ctx['code'], array_key_exists('saved', $c) ? sec_bool($c['saved']) : null));
}

/* ================= Moderazione ================= */

function api_h_mk_mod(array $ctx): void {
    api_mk_pronto();
    api_mk_esito(mk_mod_elenco(api_mk_uid($ctx), is_string($_GET['status'] ?? null) ? $_GET['status'] : 'open'));
}

function api_h_mk_mod_segnalazione(array $ctx): void {
    api_mk_pronto();
    $c = api_corpo();
    api_mk_esito(mk_mod_segnalazione(api_mk_uid($ctx), (int)$ctx['id'], api_testo($c['status'] ?? 'done')));
}

function api_h_mk_mod_annuncio(array $ctx): void {
    api_mk_pronto();
    $c = api_corpo();
    api_mk_esito(mk_mod_togli(api_mk_uid($ctx), (string)$ctx['code'], api_testo($c['reason'] ?? ''), sec_bool($c['remove'] ?? true)));
}

function api_h_mk_mod_utente(array $ctx): void {
    api_mk_pronto();
    $c = api_corpo();
    api_mk_esito(mk_mod_blocca(api_mk_uid($ctx), (int)$ctx['id'], api_testo($c['reason'] ?? ''), sec_bool($c['blocked'] ?? true)));
}
