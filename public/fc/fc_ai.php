<?php
/**
 * fc_ai.php — l'endpoint della generazione IA delle flashcard.
 *
 * Serve fc_insert.php e risponde SEMPRE in JSON. Cinque azioni:
 *
 *   stima     quanto costerebbe (in crediti) una richiesta, senza chiamare l'IA
 *   concetti  dal testo (o da un elenco/argomento) l'elenco dei concetti chiave
 *   densita   "piu' concetti" / "meno concetti" sull'elenco gia' ottenuto
 *   carte     genera un LOTTO di flashcard dai concetti scelti
 *   migliora  riscrive (o scrive da zero) una carta sola
 *
 * Il lavoro vero sta in fc_ai_lib.php: qui si legge la richiesta, si controlla
 * il budget, si chiama la funzione dell'azione, si addebita e si risponde.
 * Le risposte hanno la stessa forma di prima, campo per campo, quindi
 * fc_ai_client.js e fc_improve_card.js non vanno toccati; in piu', negli
 * errori, c'e' "riprovabile".
 *
 * PERCHE' IL TESTO INTEGRALE VIAGGIA UNA VOLTA SOLA
 *
 * Il costo di questa funzione non e' la lunghezza del documento: sono le
 * chiamate ripetute con il documento allegato. Qui il testo integrale viaggia
 * UNA volta sola, nell'azione "concetti". Da li' in poi il client manda solo i
 * concetti e, per la generazione, la finestra di testo attorno all'ancora di
 * ciascuno (campo "estratto"): su un documento da 30.000 caratteri e 60 carte
 * si passa da ~180.000 caratteri inviati a ~25.000.
 */

require_once __DIR__ . '/../../lib/bootstrap.php';
require_once __DIR__ . '/../../lib/security_core.php';
require_once __DIR__ . '/../../lib/auth_check_api.php'; // versione API: se manca il login risponde JSON, non reindirizza
require_once __DIR__ . '/../../lib/fc/fc_ai_lib.php';
require_once __DIR__ . '/../../lib/fc/fc_ai_esegui.php';

$fc_ai_user_id = (int)($utente_corrente['id'] ?? 0);
if ($fc_ai_user_id <= 0) sec_die_json(t('api.sessione_non_valida'), 401, 'auth');

/* Una riga sola: CSRF, origine, livello e limite di frequenza. 30 chiamate al
   minuto sono gia' molte per un uso umano e fermano sul nascere uno script
   impazzito — che qui non farebbe danni ai dati, ma brucerebbe i crediti
   dell'utente, che e' il danno che conta. */
sec_guard_write($fc_ai_user_id, 'fc_ai', 0, 30, 60);

/* Il tempo di questa richiesta, da max_execution_time. Da qui in poi nessuna
   chiamata a Gemini parte se non fa in tempo a finire. */
fc_ai_scadenza_imposta();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sec_json(['ok' => false, 'error' => 'metodo'], 405);
}

$fc_ai_in = sec_body();
if (!$fc_ai_in) {
    sec_json(['ok' => false, 'error' => 'corpo_non_valido'], 400);
}

/* Il lavoro sta in lib/fc/fc_ai_esegui.php, condiviso con l'app (POST /api/v1/fc/ai). */
$fc_ai_esito = fc_ai_esegui($fc_ai_user_id, $fc_ai_in);
sec_json($fc_ai_esito['corpo'], $fc_ai_esito['http']);
