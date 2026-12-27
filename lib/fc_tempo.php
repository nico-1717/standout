<?php
/* =====================================================================
   STANDOUT — il tempo di gioco delle flashcard e' tempo di concentrazione (27/12/2026)

   Ogni «sessione» di una partita (fc_game_durations) ha accanto una sessione in pomodoro_sessions con
   `mode` = 2: cosi' totali, onde, riga di oggi, obiettivo del giorno, Piano e storico la contano da soli,
   senza sapere niente delle flashcard. L'uuid nasce da quello della durata (UUIDv5): sito e telefono
   parlano della stessa riga, e riscriverla non ne crea un'altra.

   LE REGOLE (le stesse dell'app: src/features/flashcards/focusTime.ts):
     - il progetto: per le lingue quello del corso; per lo studio quello collegato al mazzo delle carte in
       gioco, o al suo antenato piu' vicino. Se la partita mescola mazzi di progetti diversi vince quello
       con piu' carte;
     - il tempo gia' coperto da un pomodoro (aperto o chiuso) non si conta due volte: resta al pomodoro.
       Un pomodoro in pausa copre solo fino all'inizio della pausa;
     - sotto il minuto non e' una sessione;
     - una sessione corretta a mano nello storico (is_manual <> 0) non si tocca piu', e il progetto scelto
       a mano resta.
   ===================================================================== */

require_once __DIR__ . '/sync_manifest.php';

const FC_TEMPO_MODO = 2;
const FC_TEMPO_MINIMO = 60;

/** L'identita' della sessione che nasce da una durata. */
function fc_tempo_uuid(string $durataUuid): string { return sync_uuid5('fc_focus|' . strtolower($durataUuid)); }

/** mazzo => progetto, salendo la catena dei padri fino al primo collegato. */
function fc_tempo_mazzi_progetti(int $uid): array {
    $padre = []; $link = []; $out = [];
    foreach (sec_all("SELECT id, parent_id FROM fc_study_decks WHERE user_id = ?", [$uid], 'i') as $r) $padre[(int)$r['id']] = (int)$r['parent_id'];
    foreach (sec_all("SELECT l.fc_category_id AS m, l.project_id AS p FROM fc_study_deck_projects l JOIN projects p ON p.id = l.project_id WHERE p.user_id = ?", [$uid], 'i') as $r) $link[(int)$r['m']] = (int)$r['p'];
    foreach ($padre as $id => $_) {
        for ($m = $id, $g = 0; $m > 0 && $g < 100; $g++, $m = $padre[$m] ?? 0) if (isset($link[$m])) { $out[$id] = $link[$m]; break; }
    }
    return $out;
}

/** mazzo => quante carte della partita (di studio); se l'ordine non c'e', i mazzi scelti. */
function fc_tempo_mazzi_partita(int $gameId): array {
    $n = [];
    foreach (sec_all("SELECT c.category_id AS m, COUNT(*) AS n FROM fc_study_sequence s JOIN fc_study_cards c ON c.id = s.fc_image_id
                      WHERE s.game_id = ? GROUP BY c.category_id", [$gameId], 'i') as $r) $n[(int)$r['m']] = (int)$r['n'];
    if (!$n) foreach (sec_all("SELECT fc_category_id AS m FROM fc_study_game_decks WHERE game_id = ?", [$gameId], 'i') as $r) $n[(int)$r['m']] = 1;
    return $n;
}

/** Il progetto di una partita, o null. */
function fc_tempo_progetto(int $uid, array $gioco): ?int {
    if (($gioco['kind'] ?? 'study') === 'vocab') {
        $k = sec_one("SELECT k.project_id FROM fc_vocab_courses k JOIN projects p ON p.id = k.project_id AND p.user_id = k.user_id WHERE k.id = ? AND k.user_id = ?", [(int)$gioco['course_id'], $uid], 'ii');
        return $k ? (int)$k['project_id'] : null;
    }
    $di = fc_tempo_mazzi_progetti($uid); $peso = [];
    foreach (fc_tempo_mazzi_partita((int)$gioco['id']) as $m => $n) if (isset($di[$m])) $peso[$di[$m]] = ($peso[$di[$m]] ?? 0) + $n;
    if (!$peso) return null;
    $uuid = [];
    foreach (sec_all("SELECT id, uuid FROM projects WHERE id IN (" . implode(',', array_fill(0, count($peso), '?')) . ")", array_keys($peso)) as $r) $uuid[(int)$r['id']] = (string)$r['uuid'];
    $id = array_keys($peso);
    usort($id, fn($a, $b) => ($peso[$b] <=> $peso[$a]) ?: strcmp($uuid[$a] ?? '', $uuid[$b] ?? ''));
    return $id[0];
}

/** I pezzi di [$da, $a) (secondi) lasciati liberi dagli intervalli [inizio, fine) dati. */
function fc_tempo_liberi(int $da, int $a, array $occupati): array {
    sort($occupati);
    $out = []; $x = $da;
    foreach ($occupati as [$i, $f]) {
        if ($f <= $x || $i >= $a) continue;
        if ($i > $x) $out[] = [$x, min($i, $a)];
        $x = max($x, $f);
        if ($x >= $a) break;
    }
    if ($x < $a) $out[] = [$x, $a];
    return $out;
}

/** Scrive (o aggiorna, o toglie) la sessione di concentrazione di una durata di gioco. Non fa mai fallire il gioco. */
function fc_tempo_segna(int $uid, int $durataId): void {
    try {
        $d = sec_one("SELECT d.uuid, d.start_time, d.duration_seconds, g.id, g.kind, g.course_id FROM fc_game_durations d
                      JOIN fc_games g ON g.id = d.game_id WHERE d.id = ? AND g.user_id = ?", [$durataId, $uid], 'ii');
        if (!$d || !$d['uuid'] || !$d['start_time']) return;
        $uuid = fc_tempo_uuid((string)$d['uuid']);
        $riga = sec_one("SELECT id, project_id, is_manual, start_time, duration_seconds FROM pomodoro_sessions WHERE uuid = ? AND user_id = ?", [$uuid, $uid], 'si');
        if ($riga && (int)$riga['is_manual'] !== 0) return;
        $sec = max(0, (int)$d['duration_seconds']);
        if ($sec < FC_TEMPO_MINIMO && !$riga) return;

        /* le ore si trattano come testo UTC: sono ore «da orologio», senza fuso, come le scrive il sito */
        $t = fn(string $s): int => (int)strtotime($s . ' UTC');
        $da = $t((string)$d['start_time']); $a = $da + $sec; $occ = [];
        foreach (sec_all("SELECT start_time, end_time, status, resume_time FROM pomodoro_sessions
                          WHERE user_id = ? AND `mode` <> " . FC_TEMPO_MODO . " AND start_time < ? AND (end_time IS NULL OR end_time > ?)",
                         [$uid, gmdate('Y-m-d H:i:s', $a), $d['start_time']], 'iss') as $s) {
            $fine = $s['end_time'] !== null ? $t($s['end_time']) : ($s['status'] === 'pausa' && $s['resume_time'] ? $t($s['resume_time']) : PHP_INT_MAX);
            $occ[] = [$t($s['start_time']), $fine];
        }
        $liberi = fc_tempo_liberi($da, $a, $occ);
        $netti = array_sum(array_map(fn($p) => $p[1] - $p[0], $liberi));
        if ($netti < FC_TEMPO_MINIMO) {
            if ($riga) sec_q("DELETE FROM pomodoro_sessions WHERE id = ? AND user_id = ?", [(int)$riga['id'], $uid], 'ii');
            return;
        }
        $inizio = gmdate('Y-m-d H:i:s', $liberi[0][0]); $fine = gmdate('Y-m-d H:i:s', end($liberi)[1]);
        if ($riga) {
            $prog = $riga['project_id'] !== null ? (int)$riga['project_id'] : fc_tempo_progetto($uid, $d);
            if ($riga['start_time'] === $inizio && (int)$riga['duration_seconds'] === $netti && $riga['project_id'] !== null) return;
            sec_q("UPDATE pomodoro_sessions SET start_time = ?, end_time = ?, duration_seconds = ?, project_id = ? WHERE id = ? AND user_id = ?",
                  [$inizio, $fine, $netti, $prog, (int)$riga['id'], $uid]);
            return;
        }
        $GLOBALS['SYNC_UUID_NUOVO'] = ['tbl' => 'pomodoro_sessions', 'uuid' => $uuid];
        try {
            sec_q("INSERT INTO pomodoro_sessions (user_id, `mode`, start_time, end_time, status, duration_seconds, project_id, is_manual) VALUES (?,?,?,?,?,?,?,?)",
                  [$uid, FC_TEMPO_MODO, $inizio, $fine, 'archiviato', $netti, fc_tempo_progetto($uid, $d), 0]);
        } finally { unset($GLOBALS['SYNC_UUID_NUOVO']); }
    } catch (Throwable $e) {
        sec_log_error('fc_tempo', $e->getMessage());
    }
}

/** La durata piu' recente di una partita (quella che sta scorrendo adesso). */
function fc_tempo_partita(int $uid, int $gameId): void {
    $d = sec_one("SELECT id FROM fc_game_durations WHERE game_id = ? ORDER BY id DESC LIMIT 1", [$gameId], 'i');
    if ($d) fc_tempo_segna($uid, (int)$d['id']);
}

/** Dopo aver collegato un mazzo: le sessioni di gioco rimaste senza progetto prendono il loro. */
function fc_tempo_orfane(int $uid): void {
    $orfane = [];
    foreach (sec_all("SELECT uuid FROM pomodoro_sessions WHERE user_id = ? AND `mode` = " . FC_TEMPO_MODO . " AND project_id IS NULL AND is_manual = 0", [$uid], 'i') as $r) $orfane[$r['uuid']] = true;
    if (!$orfane) return;
    foreach (sec_all("SELECT d.id, d.uuid FROM fc_game_durations d JOIN fc_games g ON g.id = d.game_id WHERE g.user_id = ? AND d.duration_seconds >= " . FC_TEMPO_MINIMO, [$uid], 'i') as $d)
        if (isset($orfane[fc_tempo_uuid((string)$d['uuid'])])) fc_tempo_segna($uid, (int)$d['id']);
}

/**
 * I mazzi di una partita di studio senza un progetto: [['id', 'nome']]. Di ognuno si propone l'antenato piu' in alto che
 * non ha sotto di se' mazzi gia' collegati ad altro: cosi' una scelta sola basta per tutto il ramo. A chi non ha
 * nemmeno un progetto non si chiede niente.
 */
function fc_tempo_senza_progetto(int $uid, int $gameId): array {
    if (!sec_one("SELECT id FROM projects WHERE user_id = ? LIMIT 1", [$uid], 'i')) return [];
    $di = fc_tempo_mazzi_progetti($uid); $padre = []; $nome = []; $out = [];
    foreach (sec_all("SELECT id, parent_id, name FROM fc_study_decks WHERE user_id = ?", [$uid], 'i') as $r) { $padre[(int)$r['id']] = (int)$r['parent_id']; $nome[(int)$r['id']] = $r['name']; }
    $sopra = [];   // gli antenati di un mazzo collegato
    foreach (array_keys($di) as $m) for ($a = $padre[$m] ?? 0, $g = 0; $a > 0 && $g < 100; $g++, $a = $padre[$a] ?? 0) $sopra[$a] = true;
    foreach (fc_tempo_mazzi_partita($gameId) as $m => $_) {
        if (isset($di[$m]) || !isset($nome[$m])) continue;
        for ($g = 0; $g < 100 && ($padre[$m] ?? 0) > 0 && isset($nome[$padre[$m]]) && !isset($sopra[$padre[$m]]); $g++) $m = $padre[$m];
        $out[$m] = ['id' => $m, 'nome' => $nome[$m]];
    }
    return array_values($out);
}

/**
 * Collega un mazzo a un progetto scelto: si usa (o nasce) il sotto-progetto «Flashcards»; se e' gia' di un altro mazzo
 * (un progetto ne ha uno solo), il sotto-progetto prende il nome del mazzo. Ritorna il progetto usato e se e' nuovo.
 */
function fc_tempo_collega(int $uid, int $mazzo, int $progetto): ?array {
    $p = sec_one("SELECT id, name FROM projects WHERE id = ? AND user_id = ?", [$progetto, $uid], 'ii');
    $m = sec_one("SELECT id, name FROM fc_study_decks WHERE id = ? AND user_id = ?", [$mazzo, $uid], 'ii');
    if (!$p || !$m) return null;
    $libero = fn(int $id): bool => !sec_one("SELECT 1 AS x FROM fc_study_deck_projects WHERE project_id = ? AND fc_category_id <> ?", [$id, $mazzo], 'ii');
    $figlio = fn(string $n) => sec_one("SELECT id, name FROM projects WHERE user_id = ? AND parent_id = ? AND LOWER(name) = LOWER(?) ORDER BY id LIMIT 1", [$uid, $progetto, $n], 'iis');
    $uso = null; $nuovo = 'Flashcards';
    if (mb_strtolower(trim($p['name'])) === 'flashcards') { if ($libero((int)$p['id'])) $uso = $p; else $nuovo = $m['name']; }
    elseif ($f = $figlio('Flashcards')) { if ($libero((int)$f['id'])) $uso = $f; else $nuovo = $m['name']; }
    if (!$uso && $nuovo !== 'Flashcards' && ($f = $figlio($nuovo)) && $libero((int)$f['id'])) $uso = $f;
    $creato = false;
    if (!$uso) {
        $ord = (int)(sec_one("SELECT COALESCE(MAX(custom_order), -1) + 1 AS n FROM projects WHERE user_id = ? AND parent_id = ?", [$uid, $progetto], 'ii')['n'] ?? 0);
        sec_q("INSERT INTO projects (user_id, parent_id, name, color, color_edited, status, custom_order, created_at) VALUES (?, ?, ?, ?, 0, 'in_progress', ?, NOW())",
              [$uid, $progetto, $nuovo, fc_tempo_colore($uid, $progetto), $ord]);
        $uso = ['id' => (int)sec_insert_id(), 'name' => $nuovo]; $creato = true;
        if ($uso['id'] <= 0) return null;
    }
    sec_q("DELETE FROM fc_study_deck_projects WHERE fc_category_id = ? AND project_id IN (SELECT id FROM projects WHERE user_id = ?)", [$mazzo, $uid], 'ii');
    sec_q("INSERT INTO fc_study_deck_projects (project_id, fc_category_id) VALUES (?, ?)", [(int)$uso['id'], $mazzo], 'ii');
    fc_tempo_orfane($uid);
    return ['id' => (int)$uso['id'], 'name' => $uso['name'], 'created' => $creato, 'color' => fc_tempo_colore($uid, (int)$uso['id'])];
}

/** Il colore di un progetto: il suo se scelto a mano, se no quello del primo antenato che ne ha uno; in mancanza, quello che mostra. */
function fc_tempo_colore(int $uid, int $id): string {
    $visto = null;
    for ($g = 0; $id > 0 && $g < 50; $g++) {
        $r = sec_one("SELECT parent_id, color, color_edited FROM projects WHERE id = ? AND user_id = ?", [$id, $uid], 'ii');
        if (!$r) break;
        if ((int)$r['color_edited'] === 1 && !empty($r['color'])) return $r['color'];
        $visto = $visto ?? ($r['color'] ?: null);
        $id = (int)$r['parent_id'];
    }
    return $visto ?? '#8E8E93';
}
