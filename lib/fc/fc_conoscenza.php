<?php
/**
 * LA VISTA "CONOSCENZA" DELLE CATEGORIE (21/12/2026, chiesta da Nico)
 *
 * Col tasto a occhio la lista delle categorie dice quanto bene si conosce
 * ognuna: un punteggio da 0 a 100 con il suo colore, lo sfondo della riga
 * tinto dello stesso colore, una barra con i livelli raggruppati in quattro
 * (Difficili, Da imparare, Le sai, Nuove), quante partite, l'ultimo
 * punteggio e da quanti giorni non la si gioca.
 *
 * IL PUNTEGGIO
 *   Ogni carta vale dei punti secondo il suo livello (FCK_PUNTI): una nuova 0,
 *   una che "la sai" 100. Se dall'ultima risposta e' passato piu' tempo di
 *   quello del suo ripasso (FCK_GIORNI), i punti calano: si dimezzano ogni tre
 *   intervalli di ritardo, mai sotto un quarto. Il punteggio della categoria
 *   e' la media su tutte le sue carte, sottocategorie comprese.
 *   Con meno di una risposta per carta il colore e' piu' pallido: il numero
 *   c'e', ma poggia su poco.
 *
 * Gli stessi numeri e le stesse soglie stanno nell'app
 * (src/features/flashcards/knowledge.ts): cambiarli in tutti e due i posti.
 */

require_once __DIR__ . '/fc_vocab_gioco.php';

/** Quanto vale una carta, per livello. */
const FCK_PUNTI = [
    'la_sai' => 100, 'quasi' => 85, 'facile' => 75, 'sembra_facile' => 60, 'in_ripresa' => 50,
    'da_imparare' => 30, 'insidiosa' => 25, 'difficile' => 15, 'difficilissima' => 5, 'nuova' => 0,
];

/** Dopo quanti giorni dall'ultima risposta la carta andrebbe ripassata. */
const FCK_GIORNI = [
    'difficilissima' => 1, 'difficile' => 1, 'insidiosa' => 1, 'da_imparare' => 1,
    'in_ripresa' => 2, 'sembra_facile' => 3, 'facile' => 5, 'quasi' => 7, 'la_sai' => 14,
];

/** I quattro gruppi della barra, nell'ordine in cui si vedono. */
const FCK_GRUPPI = [
    'hard'     => ['difficilissima', 'difficile'],
    'learning' => ['insidiosa', 'da_imparare', 'in_ripresa'],
    'known'    => ['sembra_facile', 'facile', 'quasi', 'la_sai'],
    'fresh'    => ['nuova'],
];

/** Le fasce del punteggio: soglia minima => nome (il colore sta nel CSS). */
const FCK_FASCE = [85 => 'mastered', 70 => 'good', 50 => 'getting', 25 => 'shaky', 0 => 'weak'];

/** I punti di una carta: il suo livello, calato se il ripasso e' in ritardo. */
function fck_punti(string $livello, ?int $giorni): float {
    $punti = (float)(FCK_PUNTI[$livello] ?? 0);
    if ($punti <= 0 || $giorni === null) return $punti;
    $giro = FCK_GIORNI[$livello] ?? 1;
    $ritardo = $giorni - $giro;
    if ($ritardo <= 0) return $punti;
    return $punti * max(0.25, pow(0.5, $ritardo / (3 * $giro)));
}

/** Il ripasso di questa carta e' in ritardo (i suoi punti stanno calando)? */
function fck_in_ritardo(string $livello, ?int $giorni): bool {
    return (FCK_PUNTI[$livello] ?? 0) > 0 && $giorni !== null && $giorni > (FCK_GIORNI[$livello] ?? 1);
}

/** La fascia di un punteggio. */
function fck_fascia(int $punteggio): string {
    foreach (FCK_FASCE as $min => $nome) if ($punteggio >= $min) return $nome;
    return 'weak';
}

/** I livelli contati carta per carta, raccolti nei quattro gruppi. */
function fck_gruppi(array $livelli): array {
    $out = [];
    foreach (FCK_GRUPPI as $g => $ls) {
        $out[$g] = 0;
        foreach ($ls as $l) $out[$g] += (int)($livelli[$l] ?? 0);
    }
    return $out;
}

/** Giorni interi da una data ('Y-m-d ...') a oggi. */
function fck_giorni_da(?string $data): ?int {
    if (!$data) return null;
    return max(0, (int)floor((strtotime(date('Y-m-d')) - strtotime(substr($data, 0, 10))) / 86400));
}
