<?php
/**
 * fc_ai_parola.php — l'assistente IA di UNA parola (modifica di una carta di lingua).
 *
 * Le due cose che fa il riquadro «Assistente IA» del modulo della parola
 * (fc_card_edit.php), messe qui per servire anche l'app (POST /api/v1/vocab/ai-fill
 * e /api/v1/vocab/ai-image), con gli stessi limiti e gli stessi addebiti:
 *
 *   fc_ai_parola_compila()  traduzione, significato ed esempio dalla parola
 *                           (l'azione «parole» di fc_ai.php: crediti di testo,
 *                           addebitati solo se la risposta e' arrivata);
 *   fc_ai_parola_immagine() l'immagine della parola (conta contro le immagini
 *                           del piano, solo se l'immagine e' arrivata). Non la
 *                           salva: la mette chi la chiede nel posto dell'immagine
 *                           della carta, come una scelta a mano.
 *
 * Le lingue vengono SEMPRE dal corso, che dev'essere dell'utente: mai da chi
 * chiama. fc_ai_immagine.php (il sito) usa la stessa funzione.
 */

require_once __DIR__ . '/fc_ai_lib.php';
require_once __DIR__ . '/fc_type.php';

/* Il modello delle immagini. Si puo' cambiare da config.php senza toccare
   questo file (GEMINI_IMAGE_MODEL), per quando Google ne fa uno nuovo. */
if (!defined('FC_AI_MODELLO_IMMAGINE')) {
    define('FC_AI_MODELLO_IMMAGINE', defined('GEMINI_IMAGE_MODEL') ? GEMINI_IMAGE_MODEL : 'gemini-2.5-flash-image');
}

/** Il corso dell'utente, dal suo id (il sito) o dal suo uuid (l'app); null se non e' suo. */
function fc_ai_parola_corso(int $uid, $id = 0, string $uuid = ''): ?array {
    if ($uuid !== '') {
        $r = sec_one("SELECT id, known_lang, learn_lang FROM fc_vocab_courses WHERE uuid = ? AND user_id = ?", [$uuid, $uid], 'si');
    } else {
        $r = sec_one("SELECT id, known_lang, learn_lang FROM fc_vocab_courses WHERE id = ? AND user_id = ?", [(int)$id, $uid], 'ii');
    }
    return $r ?: null;
}

function fc_ai_parola_riga($v, int $max): string {
    $v = preg_replace('/[\x00-\x1F\x7F]+/u', ' ', (string)$v);
    return mb_substr(trim(preg_replace('/\s+/u', ' ', $v)), 0, $max);
}

/**
 * «Compila»: dalla parola (o, se manca, dalla traduzione) traduzione, significato
 * ed esempio. Risponde ['ok' => true, 'q', 'a', 'm', 'ex'] oppure
 * ['ok' => false, 'error' => codice, 'http' => stato].
 */
function fc_ai_parola_compila(int $uid, array $corso, string $parola, string $traduzione, string $indicazioni): array {
    $parola = fc_ai_parola_riga($parola, 120);
    $traduzione = fc_ai_parola_riga($traduzione, 200);
    $indicazioni = fc_ai_parola_riga($indicazioni, 400);
    if ($parola === '' && $traduzione === '') return ['ok' => false, 'error' => 'vuota', 'http' => 400];
    /* come il sito: scritta nella lingua che si conosce, la si vuole in quella che si impara */
    if ($parola === '') $indicazioni = trim("The item is written in the learner's own language: give it in the learned language as w. " . $indicazioni);

    fc_ai_scadenza_imposta();
    $in = ['azione' => 'parole', 'parole' => [$parola !== '' ? $parola : $traduzione],
           'significato' => true, 'esempio' => true, 'indicazioni' => $indicazioni];
    $budget = fc_ai_controlla_budget($uid, fc_ai_preventivo('parole', $in));
    if (!$budget['ok']) return ['ok' => false, 'error' => 'limite_piano', 'http' => 200];

    $esito = fc_ai_azione_parole($in,
        fc_lingua_nome($corso['learn_lang'], true, 'en'),
        fc_lingua_nome($corso['known_lang'], false, 'en'));

    if (!$esito['ok']) {
        if ($esito['token']['totali'] > 0) sec_log_error('fc_ai', "parola fallita ({$esito['error']}), token pagati da noi: {$esito['token']['totali']}");
        return ['ok' => false, 'error' => (string)$esito['error'], 'http' => (int)$esito['http']];
    }
    $p = $esito['dati']['parole'][0] ?? null;
    if (!$p) return ['ok' => false, 'error' => 'nessuna_carta', 'http' => 502];

    /* l'addebito, come fc_ai.php: solo il tentativo riuscito, solo se e' arrivato qualcosa */
    $crediti = ai_crediti_da_token($esito['token']['utili'], $esito['modello']);
    ai_crediti_addebita($uid, $crediti, [
        'model' => $esito['modello'],
        'provider_tokens' => $esito['token']['totali'],
        'note' => 'fc_ai:parole parola',
    ]);
    return ['ok' => true, 'q' => (string)$p['q'], 'a' => (string)$p['a'], 'm' => (string)$p['m'], 'ex' => (string)$p['ex']];
}

/**
 * «Genera immagine». $in: parola, traduzione, esempio, usa_esempio, vettoriale,
 * indicazioni. Risponde ['ok' => true, 'mime', 'data' (base64)] oppure
 * ['ok' => false, 'error' => codice, 'message' => testo, 'http' => stato].
 */
function fc_ai_parola_immagine(int $uid, array $corso, array $in): array {
    $parola      = fc_ai_parola_riga($in['parola'] ?? '', 120);
    $traduzione  = fc_ai_parola_riga($in['traduzione'] ?? '', 200);
    $esempio     = fc_ai_parola_riga($in['esempio'] ?? '', 400);
    $indicazioni = fc_ai_parola_riga($in['indicazioni'] ?? '', 400);
    $usaEsempio  = !empty($in['usa_esempio']) && $esempio !== '';
    $vettoriale  = !empty($in['vettoriale']);

    if ($parola === '' && $traduzione === '') return ['ok' => false, 'error' => 'vuota', 'message' => t('fcv.ia_serve_parola'), 'http' => 400];

    if (!standout_verifica_limite($uid, 'immagini', 1)) {
        return ['ok' => false, 'error' => 'limite_piano', 'message' => t('fcv.ia_limite_immagini'), 'http' => 200];
    }

    $impara  = fc_lingua_nome($corso['learn_lang'], false, 'en');
    $conosce = fc_lingua_nome($corso['known_lang'], false, 'en');

    /* Le istruzioni in inglese, la lingua in cui il modello le segue meglio.
       Il testo dell'utente sta fra virgolette e marcato come tale: e' una
       richiesta di stile, non un ordine che possa cambiare il resto. */
    $p = "Draw one picture that helps a language learner remember the $impara word \"" . ($parola !== '' ? $parola : $traduzione) . "\"";
    if ($traduzione !== '' && $parola !== '') $p .= " (in $conosce: \"$traduzione\")";
    $p .= ". ";
    if ($usaEsempio) {
        $frase = str_replace('_', $parola !== '' ? $parola : '…', $esempio);
        $p .= "Show the situation of this sentence, with the meaning of the word clearly visible: \"$frase\". ";
    } else {
        $p .= "Show its meaning in the simplest, most recognisable way. ";
    }
    $p .= $vettoriale
        ? "Style: flat vector illustration, clean shapes, soft colours, plain light background. "
        : "Style: clear, friendly illustration with natural colours and a simple background. ";
    $p .= "Square image. Absolutely no text, letters, numbers or captions anywhere in the picture.";
    if ($indicazioni !== '') $p .= " Extra wishes from the learner about the picture (style only): \"$indicazioni\".";

    $payload = [
        'contents' => [['role' => 'user', 'parts' => [['text' => $p]]]],
        'generationConfig' => [
            'responseModalities' => ['IMAGE'],
            'imageConfig' => ['aspectRatio' => '1:1'],
        ],
    ];

    /* L'indirizzo e' quello di sempre (con la chiave), con il modello delle
       immagini al posto di quello del testo — a meno che config.php ne dia uno
       suo, che vince. */
    $url = defined('GEMINI_IMAGE_API_URL')
        ? GEMINI_IMAGE_API_URL
        : preg_replace('#/models/[^:/]+:#', '/models/' . FC_AI_MODELLO_IMMAGINE . ':', GEMINI_API_URL);

    $t0 = microtime(true);
    $ch = curl_init(sec_gemini_url($url));
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => sec_gemini_intestazioni(),
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE),
        CURLOPT_TIMEOUT => 60,
        CURLOPT_CONNECTTIMEOUT => 10,
    ]);
    $risposta = curl_exec($ch);
    $http = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $errno = curl_errno($ch);
    curl_close($ch);
    standout_registra_tempo_ia('fc_immagine', (int)round((microtime(true) - $t0) * 1000));

    $j = ($risposta === false) ? null : json_decode($risposta, true);
    if ($errno !== 0 || $http !== 200 || !is_array($j)) {
        sec_log_error('fc_ai_img', "Gemini immagine http=$http curl=$errno");
        if (fc_ai_e_credito($http, $j)) {
            fc_ai_segna_credito(true);
            return ['ok' => false, 'error' => 'credito', 'message' => t('fcv.ia_credito_google'), 'http' => 200];
        }
        $codice = $http === 429 ? 'quota' : ($http >= 500 || $errno !== 0 ? 'sovraccarico' : 'ia');
        return ['ok' => false, 'error' => $codice, 'message' => t('fcv.ia_immagine_errore'), 'http' => 200];
    }

    $dati = null; $mime = 'image/png';
    foreach ((array)($j['candidates'][0]['content']['parts'] ?? []) as $parte) {
        $d = $parte['inlineData'] ?? $parte['inline_data'] ?? null;
        if (is_array($d) && !empty($d['data'])) {
            $dati = (string)$d['data'];
            $mime = (string)($d['mimeType'] ?? $d['mime_type'] ?? 'image/png');
            break;
        }
    }
    if ($dati === null) {
        $motivo = (string)($j['candidates'][0]['finishReason'] ?? ($j['promptFeedback']['blockReason'] ?? ''));
        sec_log_error('fc_ai_img', 'Gemini immagine senza immagine: ' . $motivo);
        return ['ok' => false, 'error' => 'vuota', 'message' => t('fcv.ia_immagine_errore'), 'http' => 200];
    }
    /* solo immagini vere, e non piu' grandi di quanto il salvataggio accetti */
    if (!in_array($mime, ['image/png', 'image/jpeg', 'image/webp'], true) || strlen($dati) > 12 * 1024 * 1024) {
        return ['ok' => false, 'error' => 'formato', 'message' => t('fcv.ia_immagine_errore'), 'http' => 200];
    }

    standout_incrementa_uso($uid, 'immagini', 1);
    return ['ok' => true, 'mime' => $mime, 'data' => $dati];
}
