<?php
/**
 * fc_ai_immagine.php — l'immagine di una parola, disegnata dall'IA.
 *
 * Era una funzione della vecchia pagina del vocabolario («Genera immagine»,
 * con le indicazioni, lo stile vettoriale e «usa l'esempio») ed e' sparita
 * nell'unione delle flashcard: la si rimette qui, sul motore di Gemini, per le
 * carte di lingua.
 *
 * Risponde in JSON con l'immagine in base64. Non la salva: la mette il browser
 * nel riquadro dell'immagine della carta, come se l'utente l'avesse scelta lui,
 * e da li' passa dallo stesso salvataggio (e dagli stessi controlli) di
 * qualunque immagine caricata. Cosi' un'immagine generata e poi scartata non
 * resta sul disco.
 *
 * Il costo non e' in crediti di testo: un'immagine conta come un'immagine,
 * contro il limite del piano (images_limit / monthly_generated_images), che e'
 * quello che la pagina principale mostra come «immagini generate». Si conta
 * solo se l'immagine e' arrivata.
 */

require_once __DIR__ . '/../../lib/bootstrap.php';
require_once __DIR__ . '/../../lib/security_core.php';
require_once __DIR__ . '/../../lib/auth_check_api.php';
require_once __DIR__ . '/../../lib/piano_helpers.php';
require_once __DIR__ . '/../../lib/fc/fc_ai_parola.php';   // il lavoro vero, lo stesso dell'app

$uid = (int)($utente_corrente['id'] ?? 0);
if ($uid <= 0) sec_die_json(t('api.sessione_non_valida'), 401, 'auth');
/* dieci al minuto: un'immagine si chiede una alla volta, guardandola */
sec_guard_write($uid, 'fc_ai_img', 0, 10, 60);

if ($_SERVER['REQUEST_METHOD'] !== 'POST') sec_json(['ok' => false, 'error' => 'metodo'], 405);
$in = sec_body();
if (!$in) sec_json(['ok' => false, 'error' => 'corpo_non_valido'], 400);

/* il corso dev'essere dell'utente: le lingue vengono da li', mai dal browser */
$corso = fc_ai_parola_corso($uid, (int)($in['corso'] ?? 0));
if (!$corso) sec_json(['ok' => false, 'error' => 'corso'], 404);

$r = fc_ai_parola_immagine($uid, $corso, $in);
$http = (int)($r['http'] ?? 200);
unset($r['http']);
sec_json($r, $http);
