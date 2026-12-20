<?php
/**
 * fc_ai_esegui.php — le azioni dell'IA delle flashcard (stima, concetti, densita, carte, migliora, parole), una
 * volta sola per le due porte: fc_ai.php (il sito, con la sessione) e POST /api/v1/fc/ai (l'app, con il token).
 *
 * Ritorna sempre ['http' => stato, 'corpo' => risposta]: la stessa risposta che fc_ai.php ha sempre dato, campo per
 * campo, cosi' i client del sito non cambiano. Chi chiama ha gia' controllato login, frequenza e tempo
 * (fc_ai_scadenza_imposta); qui si legge la richiesta, si guarda il portafoglio, si chiama l'azione, si addebita.
 */
require_once __DIR__ . '/fc_ai_lib.php';

function fc_ai_esegui(int $uid, array $in, string $origine = ''): array {
    $azione = fc_ai_enum($in['azione'] ?? '', ['stima', 'concetti', 'densita', 'carte', 'migliora', 'parole'], '');
    if ($azione === '') {
        return ['http' => 400, 'corpo' => ['ok' => false, 'error' => 'azione_sconosciuta']];
    }

    /* ============================================================
       stima — nessuna chiamata all'IA, nessun addebito
       ============================================================ */

    if ($azione === 'stima') {
        $stima = fc_ai_preventivo(fc_ai_enum($in['per'] ?? 'concetti', ['concetti', 'densita', 'carte', 'parole'], 'concetti'), $in);
        $b = fc_ai_controlla_budget($uid, $stima);
        return ['http' => 200, 'corpo' => [
            'ok' => true,
            'stima' => $b['stima'],
            'disponibili' => $b['disponibili'],
            'sufficiente' => $b['ok'],
        ]];
    }

    /* Da qui in poi si chiama davvero l'IA: prima si guarda il portafoglio.
       Se non bastano, la risposta dice "ripiego" e il client offre il prompt da
       copiare negli appunti — che e' la stessa strada di chi non ha abbonamento. */
    $preventivo = fc_ai_preventivo($azione, $in);
    $budget = fc_ai_controlla_budget($uid, $preventivo);
    if (!$budget['ok']) {
        return ['http' => 200, 'corpo' => [
            'ok' => false,
            'error' => 'limite_piano',
            'stima' => $budget['stima'],
            'disponibili' => $budget['disponibili'],
            'ripiego' => true,
        ]];
    }

    $lingua = fc_ai_enum($in['lingua'] ?? 'italiano', ['italiano', 'inglese'], 'italiano');

    /* Le parole di un corso di lingua: le due lingue vengono dal corso, che deve
       essere dell'utente — mai dal browser. I nomi si passano in inglese, la
       lingua delle istruzioni al modello. */
    $fc_ai_lingue = null;
    if ($azione === 'parole') {
        require_once __DIR__ . '/fc_type.php';
        $corso = sec_one("SELECT known_lang, learn_lang FROM fc_vocab_courses WHERE id = ? AND user_id = ?",
                         [(int)($in['corso'] ?? 0), $uid], 'ii');
        if (!$corso) return ['http' => 404, 'corpo' => ['ok' => false, 'error' => 'corso']];
        $fc_ai_lingue = [fc_lingua_nome($corso['learn_lang'], true, 'en'), fc_lingua_nome($corso['known_lang'], false, 'en')];
    }

    switch ($azione) {
        case 'parole':   $esito = fc_ai_azione_parole($in, $fc_ai_lingue[0], $fc_ai_lingue[1]); break;
        case 'concetti': $esito = fc_ai_azione_concetti($in, $lingua); break;
        case 'densita':  $esito = fc_ai_azione_densita($in, $lingua);  break;
        case 'carte':    $esito = fc_ai_azione_carte($in, $lingua);    break;
        default:         $esito = fc_ai_azione_migliora($in, $lingua); break;
    }

    /* ============================================================
       ADDEBITO — solo se il lavoro e' stato consegnato
       ============================================================
       Prima si addebitava tutto, anche le chiamate fallite e i tentativi
       ritentati. Ora si addebitano i token del tentativo riuscito, e solo quando
       l'azione ha restituito qualcosa di usabile: un errore non costa niente
       all'utente. I token dei tentativi falliti li paghiamo noi, e restano
       scritti nel libro mastro accanto all'addebito (provider_tokens), cosi' si
       vede quanto ci costa davvero ogni funzione. */

    $crediti = 0;
    if ($esito['ok']) {
        $crediti = ai_crediti_da_token($esito['token']['utili'], $esito['modello']);
        ai_crediti_addebita($uid, $crediti, [
            'model'           => $esito['modello'],
            'provider_tokens' => $esito['token']['totali'],
            // la firma dello stile: per scoprire, dai conti, quali scelte costano di piu'
            'note'            => 'fc_ai:' . $azione . $origine . ' ' . fc_ai_stile_firma(
                fc_ai_stile_leggi($in['opzioni']['stile'] ?? []),
                fc_ai_impegno_leggi($in['opzioni']['impegno'] ?? 'medio')),
        ]);
    } elseif ($esito['token']['totali'] > 0) {
        // niente addebito, ma il costo nostro va scritto da qualche parte
        sec_log_error('fc_ai', "azione $azione fallita ({$esito['error']}), token pagati da noi: {$esito['token']['totali']}");
    }

    if (!$esito['ok']) {
        return ['http' => (int)$esito['http'], 'corpo' => [
            'ok' => false,
            'error' => $esito['error'],
            'riprovabile' => $esito['riprovabile'],
            'token' => 0,
        ]];
    }

    /* 'token' resta il nome del campo perche' il client lo legge cosi'; il valore
       ora sono i crediti addebitati, che con Flash coincidono con i token. */
    return ['http' => 200, 'corpo' => array_merge(['ok' => true], $esito['dati'], ['token' => $crediti])];
}
