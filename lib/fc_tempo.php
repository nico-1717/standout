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
     - una sessione corretta a mano nello storico (is_manual <> 0) non si tocca piu';
     - un mazzo (o una lingua) sta in un progetto solo: collegandolo a un altro ci va, con tutte le sue partite.
     - le partite giocate prima che esistesse questa regola si contano una volta sola (fc_tempo_passate).
   ===================================================================== */

require_once __DIR__ . '/sync_manifest.php';

const FC_TEMPO_MODO = 2;
const FC_TEMPO_MINIMO = 60;
const FC_TEMPO_DAL = '2026-12-27 21:00:00';   // da qui in poi ogni partita segna il suo tempo mentre si gioca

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

/** mazzo => quante carte della partita (di studio); se l'ordine non c'e', i mazzi scelti, e se no quelli delle risposte. */
function fc_tempo_mazzi_partita(int $gameId): array {
    $n = [];
    foreach (sec_all("SELECT c.category_id AS m, COUNT(*) AS n FROM fc_study_sequence s JOIN fc_study_cards c ON c.id = s.fc_image_id
                      WHERE s.game_id = ? GROUP BY c.category_id", [$gameId], 'i') as $r) $n[(int)$r['m']] = (int)$r['n'];
    if (!$n) foreach (sec_all("SELECT fc_category_id AS m FROM fc_study_game_decks WHERE game_id = ?", [$gameId], 'i') as $r) $n[(int)$r['m']] = 1;
    if (!$n) foreach (sec_all("SELECT c.category_id AS m, COUNT(*) AS n FROM fc_study_plays s JOIN fc_study_cards c ON c.id = s.fc_image_id
                               WHERE s.game_id = ? GROUP BY c.category_id", [$gameId], 'i') as $r) $n[(int)$r['m']] = (int)$r['n'];
    return $n;
}

/** Il progetto di una partita, o null. $di = fc_tempo_mazzi_progetti(), se chi chiama l'ha gia' letta. */
function fc_tempo_progetto(int $uid, array $gioco, ?array $di = null): ?int {
    if (($gioco['kind'] ?? 'study') === 'vocab') {
        $k = sec_one("SELECT k.project_id FROM fc_vocab_courses k JOIN projects p ON p.id = k.project_id AND p.user_id = k.user_id WHERE k.id = ? AND k.user_id = ?", [(int)$gioco['course_id'], $uid], 'ii');
        return $k ? (int)$k['project_id'] : null;
    }
    $di = $di ?? fc_tempo_mazzi_progetti($uid); $peso = [];
    foreach (fc_tempo_mazzi_partita((int)$gioco['id']) as $m => $n) if (isset($di[$m])) $peso[$di[$m]] = ($peso[$di[$m]] ?? 0) + $n;
    if (count($peso) < 2) return array_key_first($peso);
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

/**
 * Dopo aver collegato un mazzo o una lingua a $prog: il tempo di TUTTE le sue partite viene qui, dovunque fosse (28/12/2026: prima
 * si muoveva solo quello senza progetto, e chi cambiava collegamento trovava il progetto nuovo vuoto). Una sessione sta in un
 * progetto solo, quindi le ore non si contano mai due volte. Quelle con gli orari corretti a mano restano dove sono.
 * Ritorna quante si sono mosse.
 */
function fc_tempo_segui(int $uid, int $prog): int {
    $altrove = [];
    foreach (sec_all("SELECT id, uuid FROM pomodoro_sessions WHERE user_id = ? AND `mode` = " . FC_TEMPO_MODO . " AND is_manual = 0 AND (project_id IS NULL OR project_id <> ?)", [$uid, $prog], 'ii') as $r) $altrove[$r['uuid']] = (int)$r['id'];
    if (!$altrove) return 0;
    $di = fc_tempo_mazzi_progetti($uid); $di_partita = []; $vengono = [];
    foreach (sec_all("SELECT d.uuid, g.id, g.kind, g.course_id FROM fc_game_durations d JOIN fc_games g ON g.id = d.game_id WHERE g.user_id = ? AND d.duration_seconds >= " . FC_TEMPO_MINIMO, [$uid], 'i') as $d) {
        $s = $altrove[fc_tempo_uuid((string)$d['uuid'])] ?? 0;
        if (!$s) continue;
        $g = (int)$d['id'];
        if (!array_key_exists($g, $di_partita)) $di_partita[$g] = fc_tempo_progetto($uid, $d, $di);
        if ($di_partita[$g] === $prog) $vengono[] = $s;
    }
    foreach (array_chunk($vengono, 200) as $b)
        sec_q("UPDATE pomodoro_sessions SET project_id = ? WHERE user_id = ? AND id IN (" . implode(',', array_fill(0, count($b), '?')) . ")", array_merge([$prog, $uid], $b));
    return count($vengono);
}

/**
 * Collega un mazzo a un progetto: un mazzo sta in un progetto solo (lascia quello di prima) e un progetto ha un mazzo O una
 * lingua. Il tempo delle sue partite viene con lui. Chi chiama ha gia' controllato che siano dell'utente.
 */
function fc_tempo_collega_mazzo(int $uid, int $mazzo, int $progetto): void {
    if (!sec_one("SELECT 1 AS x FROM fc_study_deck_projects WHERE fc_category_id = ? AND project_id = ?", [$mazzo, $progetto], 'ii')) {
        sec_q("DELETE FROM fc_study_deck_projects WHERE project_id = ? OR fc_category_id = ?", [$progetto, $mazzo], 'ii');
        sec_q("INSERT INTO fc_study_deck_projects (project_id, fc_category_id) VALUES (?, ?)", [$progetto, $mazzo], 'ii');
    }
    sec_q("UPDATE fc_vocab_courses SET project_id = NULL WHERE project_id = ? AND user_id = ?", [$progetto, $uid], 'ii');
    fc_tempo_segui($uid, $progetto);
}

/* ---------------------------------------------------------------------
   LE PARTITE DI PRIMA (28/12/2026): anche il loro tempo entra nei totali dei progetti
   --------------------------------------------------------------------- */

/**
 * Quanto credere a una vecchia durata. Una volta il cronometro contava anche le ore fra una ripresa e l'altra: se i secondi
 * scritti sono molti di piu' di quelli che si vedono dalle risposte (una pausa vale al massimo 5 minuti), valgono questi.
 * $risposte = le ore delle risposte date in quella sessione, in ordine.
 */
function fc_tempo_creduto(int $sec, int $inizio, array $risposte): int {
    $visti = 0; $x = $inizio;
    foreach ($risposte as $r) { $visti += min(300, max(0, $r - $x)); $x = max($x, $r); }
    return $sec <= $visti * 1.5 + 600 ? $sec : max($visti, min($sec, 600));
}

/** Intervalli [inizio, fine) uniti, in ordine e senza sovrapposizioni. */
function fc_tempo_unisci(array $v): array {
    sort($v); $out = [];
    foreach ($v as [$a, $b]) {
        if ($b <= $a) continue;
        $n = count($out);
        if ($n && $a <= $out[$n - 1][1]) $out[$n - 1][1] = max($out[$n - 1][1], $b);
        else $out[] = [$a, $b];
    }
    return $out;
}

/**
 * Le sessioni di concentrazione delle partite giocate prima di FC_TEMPO_DAL. Si fa UNA volta per utente, tutta insieme o
 * niente (il segno e' in sync_meta): cosi' una sessione tolta poi a mano dallo storico non ritorna. Il telefono le riceve
 * con la sincronizzazione. Non fa mai fallire la pagina che la chiama.
 */
function fc_tempo_passate(int $uid): void {
    if ($uid <= 0 || !function_exists('sync_attivo') || !sync_attivo()) return;
    $segno = 'fc_passate:' . $uid; $lancia = $GLOBALS['SEC_Q_LANCIA'] ?? null; $chiuso = false; $dentro = false;
    $GLOBALS['SEC_Q_LANCIA'] = true;   // un errore qui si lancia e si scrive nel log, non ferma la pagina
    try {
        if (sec_one("SELECT v FROM sync_meta WHERE k = ?", [$segno], 's')) return;
        $chiuso = (int)(sec_one("SELECT GET_LOCK(?, 0) AS l", ['standout_' . $segno], 's')['l'] ?? 0) === 1;
        if (!$chiuso || sec_one("SELECT v FROM sync_meta WHERE k = ?", [$segno], 's')) return;   // lo sta facendo (o l'ha appena fatto) un'altra richiesta
        $righe = fc_tempo_passate_righe($uid);
        mysqli_begin_transaction(sec_db()); $dentro = true;
        foreach (array_chunk($righe, 150) as $b) {
            $p = [];
            foreach ($b as $r) array_push($p, $uid, FC_TEMPO_MODO, $r['da'], $r['a'], 'archiviato', $r['sec'], $r['prog'], 0, $r['uuid']);
            sec_q("INSERT INTO pomodoro_sessions (user_id, `mode`, start_time, end_time, status, duration_seconds, project_id, is_manual, uuid) VALUES "
                  . implode(',', array_fill(0, count($b), '(?,?,?,?,?,?,?,?,?)')), $p, str_repeat('iisssiiis', count($b)));
        }
        sec_q("INSERT INTO sync_meta (k, v) VALUES (?, ?)", [$segno, count($righe)], 'si');
        mysqli_commit(sec_db()); $dentro = false;
    } catch (Throwable $e) {
        if ($dentro) mysqli_rollback(sec_db());
        sec_log_error('fc_tempo_passate', $e->getMessage());
    } finally {
        if ($chiuso) { try { sec_one("SELECT RELEASE_LOCK(?) AS l", ['standout_' . $segno], 's'); } catch (Throwable $e) {} }
        if ($lancia === null) unset($GLOBALS['SEC_Q_LANCIA']); else $GLOBALS['SEC_Q_LANCIA'] = $lancia;
    }
}

/** Le righe da scrivere: [['uuid', 'da', 'a', 'sec', 'prog'], ...], in ordine di inizio. Non scrive niente. */
function fc_tempo_passate_righe(int $uid): array {
    $t = fn(string $s): int => (int)strtotime($s . ' UTC');   // ore «da orologio», come in fc_tempo_segna
    $dur = sec_all("SELECT d.uuid, d.start_time, d.duration_seconds AS sec, g.id, g.kind, g.course_id FROM fc_game_durations d
                    JOIN fc_games g ON g.id = d.game_id WHERE g.user_id = ? ORDER BY d.start_time, d.id", [$uid], 'i');
    $fine = $t(FC_TEMPO_DAL); $dopo = []; $prese = [];   // $dopo: quando la stessa partita ricomincia
    for ($i = count($dur) - 1; $i >= 0; $i--) {
        $dur[$i]['x'] = $t((string)$dur[$i]['start_time']);
        $dur[$i]['dopo'] = $dopo[$dur[$i]['id']] ?? PHP_INT_MAX;
        $dopo[$dur[$i]['id']] = $dur[$i]['x'];
    }
    $occ = [];
    foreach (sec_all("SELECT uuid, `mode` AS m, start_time, end_time, duration_seconds AS sec FROM pomodoro_sessions WHERE user_id = ?", [$uid], 'i') as $s) {
        if ((int)$s['m'] === FC_TEMPO_MODO) $prese[$s['uuid']] = true;
        // una sessione mai chiusa copre solo i suoi secondi, non tutto quello che viene dopo
        $a = $t((string)$s['start_time']);
        $occ[] = [$a, $s['end_time'] !== null ? $t($s['end_time']) : $a + (int)$s['sec']];
    }
    $occ = fc_tempo_unisci($occ);
    $dur = array_values(array_filter($dur, fn($d) => $d['uuid'] && $d['x'] > 0 && $d['x'] < $fine && (int)$d['sec'] >= FC_TEMPO_MINIMO && !isset($prese[fc_tempo_uuid((string)$d['uuid'])])));

    /* le ore delle risposte, solo delle partite con una durata lunga: le altre non possono sbagliare di molto */
    $lunghe = ['study' => [], 'vocab' => []]; $ore = [];
    foreach ($dur as $d) if ((int)$d['sec'] > 900) $lunghe[$d['kind'] === 'vocab' ? 'vocab' : 'study'][(int)$d['id']] = true;
    foreach ($lunghe as $tipo => $ids) foreach (array_chunk(array_keys($ids), 100) as $b)
        foreach (sec_all("SELECT game_id AS g, play_date AS q FROM fc_{$tipo}_plays WHERE play_date IS NOT NULL AND game_id IN (" . implode(',', array_fill(0, count($b), '?')) . ") ORDER BY play_date", $b) as $r)
            $ore[(int)$r['g']][] = $t((string)$r['q']);

    $di = fc_tempo_mazzi_progetti($uid); $di_partita = []; $out = []; $k = 0; $mio = 0;
    foreach ($dur as $d) {
        $g = (int)$d['id']; $sec = (int)$d['sec'];
        if ($sec > 900) $sec = fc_tempo_creduto($sec, $d['x'], array_values(array_filter($ore[$g] ?? [], fn($o) => $o >= $d['x'] && $o < $d['dopo'])));
        $da = max($d['x'], $mio); $a = $d['x'] + $sec;   // due partite aperte insieme: lo stesso minuto si conta una volta
        if ($a - $da < FC_TEMPO_MINIMO) continue;
        while (isset($occ[$k]) && $occ[$k][1] <= $da) $k++;
        $qui = [];
        for ($j = $k; isset($occ[$j]) && $occ[$j][0] < $a; $j++) $qui[] = $occ[$j];
        $liberi = fc_tempo_liberi($da, $a, $qui);
        $netti = array_sum(array_map(fn($p) => $p[1] - $p[0], $liberi));
        if ($netti < FC_TEMPO_MINIMO) continue;
        if (!array_key_exists($g, $di_partita)) $di_partita[$g] = fc_tempo_progetto($uid, $d, $di);
        $mio = end($liberi)[1];
        $out[] = ['uuid' => fc_tempo_uuid((string)$d['uuid']), 'da' => gmdate('Y-m-d H:i:s', $liberi[0][0]), 'a' => gmdate('Y-m-d H:i:s', $mio), 'sec' => $netti, 'prog' => $di_partita[$g]];
    }
    return $out;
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
 * Collega un mazzo a un progetto scelto: si usa (o nasce) il sotto-progetto «Flashcards»; se ha gia' un altro mazzo o una
 * lingua (un progetto ne ha uno solo), il sotto-progetto prende il nome del mazzo. Ritorna il progetto usato e se e' nuovo.
 */
function fc_tempo_collega(int $uid, int $mazzo, int $progetto): ?array {
    $p = sec_one("SELECT id, name FROM projects WHERE id = ? AND user_id = ?", [$progetto, $uid], 'ii');
    $m = sec_one("SELECT id, name FROM fc_study_decks WHERE id = ? AND user_id = ?", [$mazzo, $uid], 'ii');
    if (!$p || !$m) return null;
    $libero = fn(int $id): bool => !sec_one("SELECT 1 AS x FROM fc_study_deck_projects WHERE project_id = ? AND fc_category_id <> ?", [$id, $mazzo], 'ii')
        && !sec_one("SELECT 1 AS x FROM fc_vocab_courses WHERE project_id = ? AND user_id = ?", [$id, $uid], 'ii');   // la sua lingua non si scollega da sola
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
    fc_tempo_collega_mazzo($uid, $mazzo, (int)$uso['id']);
    return ['id' => (int)$uso['id'], 'name' => $uso['name'], 'created' => $creato, 'color' => fc_tempo_colore($uid, (int)$uso['id'])];
}

/**
 * Collega una lingua (un corso) a un progetto scelto, o la scollega ($progetto = 0). Il tempo gia' giocato in quella lingua
 * viene con lei (fc_tempo_segui).
 * Un progetto ha una lingua sola: con $scambia l'altra lo lascia, senza si torna ['altro' => corso].
 */
function fc_tempo_collega_corso(int $uid, int $corso, int $progetto, bool $scambia = false): ?array {
    $k = sec_one("SELECT id, project_id FROM fc_vocab_courses WHERE id = ? AND user_id = ?", [$corso, $uid], 'ii');
    $p = $progetto > 0 ? sec_one("SELECT id, name FROM projects WHERE id = ? AND user_id = ?", [$progetto, $uid], 'ii') : null;
    if (!$k || ($progetto > 0 && !$p)) return null;
    if ($p && ($altro = sec_one("SELECT * FROM fc_vocab_courses WHERE project_id = ? AND user_id = ? AND id <> ?", [$progetto, $uid, $corso], 'iii'))) {
        if (!$scambia) return ['altro' => $altro];
        sec_q("UPDATE fc_vocab_courses SET project_id = NULL WHERE project_id = ? AND user_id = ? AND id <> ?", [$progetto, $uid, $corso], 'iii');
    }
    $prima = (int)($k['project_id'] ?? 0);
    if ($prima !== $progetto) sec_q("UPDATE fc_vocab_courses SET project_id = ? WHERE id = ? AND user_id = ?", [$progetto ?: null, $corso, $uid], 'iii');
    if (!$p) return ['id' => 0, 'name' => '', 'color' => ''];
    fc_tempo_segui($uid, $progetto);
    return ['id' => (int)$p['id'], 'name' => $p['name'], 'color' => fc_tempo_colore($uid, (int)$p['id'])];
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
