<?php
/* «Da fare oggi» (20/12/2026): una partita con le carte da ripassare oggi
 * (fc_dovute.php), di tutti i mazzi dello studio o del corso di lingua
 * dell'indirizzo (?course=). Le posizioni si giocano intere e mescolate.
 * Nessuna carta da ripassare: si torna alla pagina delle flashcard.
 */
require_once __DIR__ . '/../../lib/bootstrap.php';
require_once __DIR__ . '/../../lib/auth_check.php';

$current_user_id = (int)$utente_corrente['id'];
$conn = sec_db();

require_once __DIR__ . '/../../lib/fc/fc_type.php';
fc_avvia($current_user_id);
require_once __DIR__ . '/../../lib/fc/fc_dovute.php';

/* Crea una partita: raggiunta con GET (un tocco), come fc_game_retry.php. */
sec_guard_write($current_user_id, 'fc_start', 0, 60, 60);

$corso = fc_is_vocab() ? fc_corso_id() : 0;
$padri = fc_dovute($current_user_id, fc_tipo())[$corso]['padri'] ?? [];
if (!$padri) {
    header('Location: fc_home.php');
    exit();
}

$ph = implode(',', array_fill(0, count($padri), '?'));
$mazzi = array_values(array_unique(array_map('intval', array_column(
    sec_all("SELECT category_id FROM " . fc_t('cards') . " WHERE id IN ($ph)", $padri), 'category_id'))));
$figli = (int)(sec_one("SELECT COUNT(*) AS n FROM " . fc_t('subcards') . " WHERE parent_id IN ($ph)", $padri)['n'] ?? 0);

/* lingue: il verso dell'ultima partita del corso (chi gioca sempre dalla traduzione alla parola resta li') */
$tipo = 'fc';
if (fc_is_vocab()) {
    $ultima = sec_one("SELECT type FROM fc_games WHERE user_id = ? AND kind = 'vocab' AND course_id = ?
                        ORDER BY game_date DESC, id DESC LIMIT 1", [$current_user_id, $corso], 'ii');
    $tipo = $ultima ? fc_verso_da_tipo((string)$ultima['type']) : 't2w';
}

sec_q("INSERT INTO fc_games (game_date, score, type, kind, course_id, card_status, game_order, user_id,
                          total_father_words, total_words_with_children)
       VALUES (NOW(), 0, ?, ?, ?, '0', 'random', ?, ?, ?)",
      [$tipo, fc_tipo(), fc_is_vocab() ? $corso : null, $current_user_id, count($padri), count($padri) + $figli]);
$id = sec_insert_id();

require_once __DIR__ . '/../../lib/fc/fc_nuove_carte.php';
fc_nuove_carte_segna_base($id);
sec_q("INSERT INTO fc_game_durations (game_id, start_time, duration_seconds, updated_at) VALUES (?, NOW(), 0, NOW())", [$id]);
foreach ($mazzi as $i => $m) {
    sec_q("INSERT INTO " . fc_t('game_decks') . " (game_id, fc_category_id, category_order) VALUES (?, ?, ?)", [$id, $m, $i]);
}

shuffle($padri);
foreach (array_chunk($padri, 300, true) as $blocco) {
    $valori = []; $righe = [];
    foreach ($blocco as $i => $p) { $righe[] = '(?, ?, ?)'; array_push($valori, $id, $i + 1, $p); }
    sec_q("INSERT INTO " . fc_t('sequence') . " (game_id, position, fc_image_id) VALUES " . implode(',', $righe), $valori);
}

header('Location: ' . fc_url('fc_game.php', ['game_id' => $id, 'position' => 1, 'status' => '0', 'order' => 'random']));
exit();
