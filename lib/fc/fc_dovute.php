<?php
/* ============================================================================
   fc_dovute.php — LE CARTE DA RIPASSARE OGGI («Da fare oggi», 20/12/2026)

   Una carta e' da ripassare oggi quando dall'ultima risposta sono passati
   almeno i giorni del suo livello: piu' la carta e' difficile, prima torna.

     difficilissima, difficile, insidiosa, da imparare   1 giorno
     in ripresa                                           2 giorni
     sembra facile                                        3 giorni
     facile                                               5 giorni
     ci sei quasi                                         7 giorni
     la sai                                              14 giorni

   Non sono da ripassare: le carte mai giocate (nuove: non e' un ripasso), le
   carte segnate imparate col tastino, quelle dei mazzi archiviati (anche per
   un ramo archiviato, come in fcv_conosciute) e i titoli dello studio.
   Gemella di dueToday() nell'app (src/features/flashcards/due.ts): se cambia
   qui va cambiata li'.
   ============================================================================ */

require_once __DIR__ . '/fc_type.php';
require_once __DIR__ . '/fc_vocab_gioco.php';

define('FC_DOVUTE_GIORNI', [
    'difficilissima' => 1, 'difficile' => 1, 'insidiosa' => 1, 'da_imparare' => 1,
    'in_ripresa' => 2, 'sembra_facile' => 3, 'facile' => 5, 'quasi' => 7, 'la_sai' => 14,
]);

/**
 * Le carte da ripassare oggi di un utente, per corso (0 = studio).
 *
 * @return array<int, array{n:int, padri:int[]}>
 *   n     = quante carte (sottocarte comprese)
 *   padri = le carte padre delle loro posizioni (una partita le gioca intere)
 */
function fc_dovute(int $uid, string $tipo): array {
    $vocab = $tipo === 'vocab';
    $T = $vocab
        ? ['c' => 'fc_vocab_cards', 's' => 'fc_vocab_subcards', 'd' => 'fc_vocab_decks', 'p' => 'fc_vocab_plays', 'l' => 'fc_vocab_learnt']
        : ['c' => 'fc_study_cards', 's' => 'fc_study_subcards', 'd' => 'fc_study_decks', 'p' => 'fc_study_plays', 'l' => 'fc_study_learnt'];
    $corsoCol = $vocab ? 'd.course_id' : '0';

    /* i mazzi, per sapere quali stanno in un ramo archiviato */
    $mazzi = [];
    foreach (sec_all("SELECT id, parent_id, archived FROM {$T['d']} WHERE user_id = ?", [$uid]) as $r) {
        $mazzi[(int)$r['id']] = ['p' => (int)$r['parent_id'], 'a' => (int)$r['archived'] === 1];
    }
    $arch = [];
    $archiviato = function (int $id) use (&$mazzi, &$arch): bool {
        if (isset($arch[$id])) return $arch[$id];
        for ($x = $id, $passi = 0; $x > 0 && isset($mazzi[$x]) && $passi < 50; $passi++) {
            if ($mazzi[$x]['a']) return $arch[$id] = true;
            $x = $mazzi[$x]['p'];
        }
        return $arch[$id] = false;
    };

    /* le carte che contano: chiave => [padre, corso] */
    $unita = [];
    foreach (sec_all("SELECT c.id, c.category_id, $corsoCol AS corso FROM {$T['c']} c
                        JOIN {$T['d']} d ON d.id = c.category_id WHERE d.user_id = ?", [$uid]) as $r) {
        if ($archiviato((int)$r['category_id'])) continue;
        $unita['p' . (int)$r['id']] = [(int)$r['id'], (int)$r['corso']];
    }
    foreach (sec_all("SELECT s.id_child, s.parent_id, c.category_id, $corsoCol AS corso FROM {$T['s']} s
                        JOIN {$T['c']} c ON c.id = s.parent_id
                        JOIN {$T['d']} d ON d.id = c.category_id WHERE d.user_id = ?", [$uid]) as $r) {
        if ($archiviato((int)$r['category_id'])) continue;
        $unita['c' . (int)$r['id_child']] = [(int)$r['parent_id'], (int)$r['corso']];
    }
    if (!$vocab) foreach (fcv_titoli_studio($uid) as $k => $_) unset($unita[$k]);
    foreach (sec_all("SELECT DISTINCT fc_image_id, is_child FROM {$T['l']} WHERE user_id = ?", [$uid]) as $r) {
        unset($unita[((int)$r['is_child'] === 1 ? 'c' : 'p') . (int)$r['fc_image_id']]);
    }

    /* la storia di ogni carta: il livello di adesso e il giorno dell'ultima risposta */
    $stato = []; $ultima = [];
    [$profJ, $profE] = fcv_sql_prof('g');
    foreach (sec_all("SELECT p.fc_image_id, p.fc_child_id, p.user_answer, DATE(p.play_date) AS d, $profE AS ripasso
                        FROM {$T['p']} p JOIN fc_games g ON g.id = p.game_id$profJ
                       WHERE g.user_id = ? AND p.user_answer IN ('Correct', 'Wrong') AND p.play_date IS NOT NULL
                       ORDER BY p.play_date ASC, p.id ASC", [$uid]) as $r) {
        $k = $r['fc_child_id'] !== null && (int)$r['fc_child_id'] > 0 ? 'c' . (int)$r['fc_child_id'] : 'p' . (int)$r['fc_image_id'];
        if (!isset($unita[$k])) continue;
        $stato[$k] = fcv_livello_avanza($stato[$k] ?? ['s' => '', 'n' => 0, 'rec' => false, 'liv' => 'nuova'],
                                        fcv_lettera($r['user_answer'] === 'Correct', (int)$r['ripasso']));
        $ultima[$k] = (string)$r['d'];
    }

    $oggi = new DateTimeImmutable('today');
    $out = [];
    foreach ($stato as $k => $st) {
        $giorni = FC_DOVUTE_GIORNI[$st['liv']] ?? null;
        if ($giorni === null) continue;
        $quando = DateTimeImmutable::createFromFormat('!Y-m-d', $ultima[$k]);
        if (!$quando || $quando->modify("+$giorni day") > $oggi) continue;
        [$padre, $corso] = $unita[$k];
        $out[$corso]['n'] = ($out[$corso]['n'] ?? 0) + 1;
        $out[$corso]['padri'][$padre] = $padre;
    }
    foreach ($out as $c => $v) $out[$c]['padri'] = array_values($v['padri']);
    return $out;
}
