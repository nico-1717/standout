<?php
/* Prova del tempo delle vecchie partite di flashcard nei totali dei progetti (lib/fc_tempo.php, fc_tempo_passate).
   Uso, SOLO sul database di prova (il nome deve finire con «_test»): php tools/prova_fc_passate.php
   Crea un utente («fcpassate»), le sue partite, e alla fine lo toglie. */
$_SERVER['SERVER_NAME'] = $_SERVER['HTTP_HOST'] = 'localhost'; $_SERVER['REMOTE_ADDR'] = '127.0.0.1';
require_once __DIR__ . '/../lib/bootstrap.php';
require_once __DIR__ . '/../lib/security_core.php';
require_once __DIR__ . '/../lib/fc_tempo.php';
if (substr(DB_NAME, -5) !== '_test') { fwrite(STDERR, "Solo sul database di prova\n"); exit(1); }

$male = 0; $bene = 0;
function ok(bool $c, string $m): void { global $male, $bene; if ($c) $bene++; else { $male++; echo "  NO  $m\n"; } }
function via(): void { sec_q("DELETE FROM users WHERE username = 'fcpassate'"); }
function utente(): int {
    via(); sec_q("INSERT INTO users (username, password_hash, is_active) VALUES ('fcpassate', 'x', 1)");
    $u = (int)sec_insert_id(); sec_q("DELETE FROM sync_meta WHERE k = ?", ['fc_passate:' . $u]); return $u;
}
function progetto(int $u, string $n, int $padre = 0): int { sec_q("INSERT INTO projects (user_id, name, parent_id, status) VALUES (?, ?, ?, 'in_progress')", [$u, $n, $padre ?: null]); return (int)sec_insert_id(); }
function mazzo(int $u, string $n, int $padre = 0): int { sec_q("INSERT INTO fc_study_decks (user_id, name, parent_id) VALUES (?, ?, ?)", [$u, $n, $padre]); return (int)sec_insert_id(); }
function carta(int $m): int { sec_q("INSERT INTO fc_study_cards (category_id, question_desc) VALUES (?, 'x')", [$m]); return (int)sec_insert_id(); }
function lega(int $m, int $p): void { sec_q("INSERT INTO fc_study_deck_projects (project_id, fc_category_id) VALUES (?, ?)", [$p, $m]); }
function partita(int $u, array $carte, bool $ordine = true): int {
    sec_q("INSERT INTO fc_games (user_id, game_date, type, kind) VALUES (?, '2026-11-01 10:00:00', 'x', 'study')", [$u]); $g = (int)sec_insert_id();
    if ($ordine) foreach (array_values($carte) as $i => $c) sec_q("INSERT INTO fc_study_sequence (game_id, position, fc_image_id) VALUES (?, ?, ?)", [$g, $i + 1, $c]);
    return $g;
}
function durata(int $g, string $da, int $sec): string {
    sec_q("INSERT INTO fc_game_durations (game_id, start_time, duration_seconds, updated_at) VALUES (?, ?, ?, ?)", [$g, $da, $sec, $da]);
    return fc_tempo_uuid((string)sec_one("SELECT uuid FROM fc_game_durations WHERE id = ?", [(int)sec_insert_id()])['uuid']);
}
function risposta(int $g, int $c, int $pos, string $quando): void { sec_q("INSERT INTO fc_study_plays (game_id, fc_image_id, user_answer, position, play_date) VALUES (?, ?, 'Correct', ?, ?)", [$g, $c, $pos, $quando]); }
function pomo(int $u, string $da, ?string $a, int $sec, int $modo = 0): void { sec_q("INSERT INTO pomodoro_sessions (user_id, `mode`, start_time, end_time, status, duration_seconds) VALUES (?, ?, ?, ?, 'completato', ?)", [$u, $modo, $da, $a, $sec]); }
function riga(string $uuid): ?array { return sec_one("SELECT * FROM pomodoro_sessions WHERE uuid = ?", [$uuid]) ?: null; }

echo "I casi, uno per uno\n";
$u = utente();
$p1 = progetto($u, 'Polimi'); $p2 = progetto($u, 'English'); $figlio = progetto($u, 'Flashcards', $p1);
$m1 = mazzo($u, 'Reti'); $m1b = mazzo($u, 'Reti, capitolo 1', $m1); $m2 = mazzo($u, 'Parole'); $m3 = mazzo($u, 'Senza progetto');
lega($m1, $figlio); lega($m2, $p2);
$c1 = [carta($m1b), carta($m1b), carta($m1)]; $c2 = [carta($m2), carta($m2)]; $c3 = [carta($m3)];
$a = durata(partita($u, $c1), '2026-11-02 10:00:00', 600);
$b = durata(partita($u, [$c1[0], $c2[0], $c2[1]]), '2026-11-02 11:00:00', 300);
$corta = durata(partita($u, $c1), '2026-11-02 12:00:00', 59);
$sola = durata(partita($u, $c3), '2026-11-02 13:00:00', 120);
$g = partita($u, $c2, false); risposta($g, $c2[0], 1, '2026-11-02 14:00:30'); $senza_ordine = durata($g, '2026-11-02 14:00:00', 200);
pomo($u, '2026-11-02 15:00:00', '2026-11-02 15:25:00', 1500);
$dentro = durata(partita($u, $c1), '2026-11-02 15:05:00', 600);
$meta = durata(partita($u, $c1), '2026-11-02 15:20:00', 600);
/* gia' segnata, e corretta a mano */
$g = partita($u, $c1); $fatta = durata($g, '2026-11-06 09:00:00', 600); fc_tempo_partita($u, $g);
sec_q("UPDATE pomodoro_sessions SET duration_seconds = 77, is_manual = 2 WHERE uuid = ?", [$fatta]);
pomo($u, '2026-11-02 16:00:00', null, 60);   // mai chiuso
$dopo_aperto = durata(partita($u, $c1), '2026-11-02 17:00:00', 300);
/* il vecchio cronometro: dieci minuti di gioco, ma con sei ore di pausa dentro */
$g = partita($u, $c1); for ($i = 0; $i < 10; $i++) risposta($g, $c1[$i % 3], $i + 1, gmdate('Y-m-d H:i:s', strtotime('2026-11-03 09:01:00 UTC') + 60 * $i));
risposta($g, $c1[0], 11, '2026-11-03 15:00:00'); $gonfia = durata($g, '2026-11-03 09:00:00', 21600);
/* una partita lunga vera */
$g = partita($u, $c1); for ($i = 1; $i <= 40; $i++) risposta($g, $c1[$i % 3], $i, gmdate('Y-m-d H:i:s', strtotime('2026-11-04 09:00:00 UTC') + 120 * $i)); $lunga = durata($g, '2026-11-04 09:00:00', 5000);
/* la stessa partita aperta due volte insieme */
$due1 = durata(partita($u, $c1), '2026-11-05 09:00:00', 600); $due2 = durata(partita($u, $c1), '2026-11-05 09:05:00', 600);
/* una giocata dopo il cambio */
$nuova = durata(partita($u, $c1), FC_TEMPO_DAL, 600);

$testa = (int)(sec_one("SELECT COALESCE(MAX(seq), 0) AS s FROM sync_changes")['s']);
fc_tempo_passate($u);
ok(($r = riga($a)) && (int)$r['project_id'] === $figlio && (int)$r['duration_seconds'] === 600 && $r['start_time'] === '2026-11-02 10:00:00' && $r['end_time'] === '2026-11-02 10:10:00' && (int)$r['mode'] === 2 && $r['status'] === 'archiviato' && (int)$r['is_manual'] === 0, 'una partita va al progetto del mazzo, anche da un sotto-mazzo');
ok((int)(riga($b)['project_id'] ?? 0) === $p2, 'mazzi mescolati: il progetto con piu\' carte');
ok(!riga($corta), 'sotto il minuto niente');
ok(($r = riga($sola)) && $r['project_id'] === null, 'senza progetto resta senza progetto');
ok((int)(riga($senza_ordine)['project_id'] ?? 0) === $p2, 'una partita vecchia senza ordine: il mazzo delle risposte');
ok(!riga($dentro), 'dentro un pomodoro: resta al pomodoro');
ok(($r = riga($meta)) && (int)$r['duration_seconds'] === 300 && $r['start_time'] === '2026-11-02 15:25:00', 'meta\' dentro: conta la parte fuori');
ok((int)(riga($dopo_aperto)['duration_seconds'] ?? 0) === 300, 'un pomodoro mai chiuso non copre il resto della vita');
ok((int)(riga($gonfia)['duration_seconds'] ?? 0) === 900, 'una durata gonfiata da una pausa vale il tempo delle risposte');
ok((int)(riga($lunga)['duration_seconds'] ?? 0) === 5000, 'una partita lunga vera resta com\'e\'');
ok((int)(riga($due1)['duration_seconds'] ?? 0) === 600 && (int)(riga($due2)['duration_seconds'] ?? 0) === 300, 'due partite insieme: lo stesso minuto una volta');
ok((int)(riga($fatta)['duration_seconds'] ?? 0) === 77, 'una corretta a mano non si tocca');
ok(!riga($nuova), 'quelle di dopo no: si segnano giocando');
$n = (int)sec_one("SELECT COUNT(*) AS n FROM sync_changes WHERE seq > ? AND user_id = ? AND tbl = 'pomodoro_sessions' AND op = 'upsert'", [$testa, $u])['n'];
ok($n === (int)sec_one("SELECT v FROM sync_meta WHERE k = ?", ['fc_passate:' . $u])['v'] && $n === 10, "ogni riga nuova e' nel registro per il telefono ($n)");
sec_q("DELETE FROM pomodoro_sessions WHERE uuid = ?", [$a]); fc_tempo_passate($u);
ok(!riga($a), 'una volta sola: quella tolta a mano non ritorna');
lega($m3, $p1); fc_tempo_segui($u, $p1);
ok(($r = riga($sola)) && (int)$r['project_id'] === $p1 && (int)$r['duration_seconds'] === 120, 'collegato il mazzo, il tempo di prima va al suo progetto');
sec_q("UPDATE pomodoro_sessions SET project_id = NULL WHERE uuid = ?", [$gonfia]); fc_tempo_segui($u, $figlio);
ok(($r = riga($gonfia)) && (int)$r['project_id'] === $figlio && (int)$r['duration_seconds'] === 900, 'e il tempo corretto resta corretto');

echo "Le lingue\n";
$u = utente(); $casa = progetto($u, 'Inglese'); $eng = progetto($u, 'English'); $ted = progetto($u, 'Tedesco');
$corso = function (string $l, int $p) use ($u): int { sec_q("INSERT INTO fc_vocab_courses (user_id, known_lang, learn_lang, project_id) VALUES (?, 'it', ?, ?)", [$u, $l, $p]); return (int)sec_insert_id(); };
$en = $corso('en-GB', $casa); $de = $corso('de', $ted);
$gv = function (int $c, string $da, int $sec) use ($u): string { sec_q("INSERT INTO fc_games (user_id, game_date, type, kind, course_id) VALUES (?, ?, 'x', 'vocab', ?)", [$u, $da, $c]); return durata((int)sec_insert_id(), $da, $sec); };
$x1 = $gv($en, '2026-11-02 10:00:00', 600); $x2 = $gv($en, '2026-11-02 11:00:00', 300); $x3 = $gv($de, '2026-11-02 12:00:00', 300);
fc_tempo_passate($u);
$dove = fn(string $q): int => (int)(riga($q)['project_id'] ?? 0); $di = fn(int $c): int => (int)(sec_one("SELECT project_id FROM fc_vocab_courses WHERE id = ?", [$c])['project_id'] ?? 0);
ok($dove($x1) === $casa && $dove($x3) === $ted, 'le vecchie partite di una lingua vanno al progetto della lingua');
sec_q("UPDATE pomodoro_sessions SET is_manual = 2 WHERE uuid = ?", [$x2]);
$r = fc_tempo_collega_corso($u, $en, $eng);
ok(($r['id'] ?? 0) === $eng && $di($en) === $eng && $dove($x1) === $eng && $dove($x2) === $casa && $dove($x3) === $ted, 'cambiando progetto il tempo viene con la lingua; quello corretto a mano resta');
$r = fc_tempo_collega_corso($u, $de, $eng);
ok(isset($r['altro']) && $di($de) === $ted, 'un progetto con gia\' una lingua: si dice quale');
$r = fc_tempo_collega_corso($u, $de, $eng, true);
ok(($r['id'] ?? 0) === $eng && $di($de) === $eng && $di($en) === 0 && $dove($x3) === $eng && $dove($x1) === $eng, 'dal progetto si puo\' scambiare');
ok(($r = fc_tempo_collega_corso($u, $de, 0)) && $r['id'] === 0 && $di($de) === 0 && $dove($x3) === $eng, 'scollegata: il tempo gia\' fatto resta');
ok(fc_tempo_collega_corso($u, $en, 999999999) === null && fc_tempo_collega_corso($u, 999999999, $eng) === null, 'niente di chi non c\'e\'');

echo "Un mazzo in un progetto solo\n";
$u = utente(); $su = progetto($u, 'English'); $fc = progetto($u, 'Flashcards', $su); $al = progetto($u, 'Altro');
$m = mazzo($u, 'English'); $mv = mazzo($u, 'Verbs', $m); $mx = mazzo($u, 'Fisica'); lega($m, $su); lega($mx, $al);
$q1 = durata(partita($u, [carta($mv)]), '2026-11-03 10:00:00', 600); $q2 = durata(partita($u, [carta($mx)]), '2026-11-03 12:00:00', 600); fc_tempo_passate($u);
$legati = fn(int $c): array => array_map(fn($r) => (int)$r['project_id'], sec_all("SELECT project_id FROM fc_study_deck_projects WHERE fc_category_id = ?", [$c]));
ok($dove($q1) === $su, 'prima e\' del progetto sopra');
fc_tempo_collega_mazzo($u, $m, $fc);
ok($legati($m) === [$fc] && $dove($q1) === $fc && $dove($q2) === $al, 'spostato: lascia quello di prima e porta le sue partite, non quelle degli altri');
sec_q("DELETE FROM fc_study_deck_projects WHERE fc_category_id = ?", [$m]); fc_tempo_collega_mazzo($u, $m, $al);
ok($legati($m) === [$al] && $legati($mx) === [] && $dove($q1) === $al, 'scollegato e poi collegato altrove: le partite vengono lo stesso; il progetto aveva un mazzo, ora ha questo');
$cl = progetto($u, 'Con lingua'); $fl = progetto($u, 'Flashcards', $cl);
sec_q("INSERT INTO fc_vocab_courses (user_id, known_lang, learn_lang, project_id) VALUES (?, 'it', 'fr-FR', ?)", [$u, $fl]); $kl = (int)sec_insert_id();
$uso = fc_tempo_collega($u, $mx, $cl);
ok($uso && $uso['created'] && $uso['id'] !== $fl && $uso['name'] === 'Fisica' && (int)sec_one("SELECT project_id FROM fc_vocab_courses WHERE id = ?", [$kl])['project_id'] === $fl && $dove($q2) === $uso['id'], 'il sotto-progetto «Flashcards» ha una lingua: resta sua, il mazzo ne ha uno col suo nome');
$tot = (int)sec_one("SELECT SUM(duration_seconds) AS s FROM pomodoro_sessions WHERE user_id = ?", [$u])['s'];
ok($tot === 1200, "le ore sono sempre quelle ($tot)");

echo "A caso, secondo per secondo\n";
for ($giro = 0; $giro < 40; $giro++) {
    mt_srand(1000 + $giro); $u = utente(); $m = mazzo($u, 'M'); $c = [carta($m)]; $t0 = strtotime('2026-12-01 08:00:00 UTC'); $z = fn($x) => gmdate('Y-m-d H:i:s', $x);
    $coperto = [];
    for ($i = 0, $n = mt_rand(0, 12); $i < $n; $i++) { $x = $t0 + mt_rand(0, 9000); $l = mt_rand(1, 1500); pomo($u, $z($x), $z($x + $l), $l); for ($s = $x; $s < $x + $l; $s++) $coperto[$s] = true; }
    $gioco = [];
    for ($i = 0, $n = mt_rand(1, 25); $i < $n; $i++) { $x = $t0 + mt_rand(0, 9000); $l = mt_rand(1, 900); $q = durata(partita($u, $c), $z($x), $l); if ($l >= 60) $gioco[$q] = [$x, $x + $l]; }
    fc_tempo_passate($u);
    $scritti = 0; $contati = []; $bene_qui = true;
    foreach (sec_all("SELECT * FROM pomodoro_sessions WHERE user_id = ? AND `mode` = 2", [$u]) as $r) {
        [$x, $y] = $gioco[$r['uuid']] ?? [0, 0]; $da = strtotime($r['start_time'] . ' UTC'); $a = strtotime($r['end_time'] . ' UTC');
        $liberi = 0; for ($s = $da; $s < $a; $s++) if (!isset($coperto[$s])) { $liberi++; if (isset($contati[$s])) $bene_qui = false; $contati[$s] = true; }
        $bene_qui = $bene_qui && $da >= $x && $a <= $y && $liberi === (int)$r['duration_seconds'] && $liberi >= 60; $scritti += $liberi;
    }
    /* quello che manca puo' mancare solo perche' erano avanzi sotto il minuto */
    $tutti = []; foreach ($gioco as [$x, $y]) for ($s = $x; $s < $y; $s++) if (!isset($coperto[$s])) $tutti[$s] = true;
    ok($bene_qui && $scritti <= count($tutti) && count($tutti) - $scritti < 60 * (count($gioco) + 1), "giro $giro: " . count($tutti) . " secondi di gioco fuori dai pomodori, $scritti scritti");
}

echo "Tanta roba\n";
$u = utente(); $p = progetto($u, 'P'); $m = mazzo($u, 'M'); lega($m, $p); $c = []; for ($i = 0; $i < 30; $i++) $c[] = carta($m);
for ($i = 0; $i < 1500; $i++) { $g = partita($u, array_slice($c, 0, 10)); durata($g, gmdate('Y-m-d H:i:s', strtotime('2025-01-01 08:00:00 UTC') + $i * 20000), 300 + $i % 900); if ($i % 3 === 0) pomo($u, gmdate('Y-m-d H:i:s', strtotime('2025-01-01 08:02:00 UTC') + $i * 20000), gmdate('Y-m-d H:i:s', strtotime('2025-01-01 08:04:00 UTC') + $i * 20000), 120); }
$t = microtime(true); fc_tempo_passate($u); $t = microtime(true) - $t;
$n = (int)sec_one("SELECT COUNT(*) AS n FROM pomodoro_sessions WHERE user_id = ? AND `mode` = 2", [$u])['n'];
ok($n === 1500, "1500 partite: $n righe"); printf("  1500 partite in %.1f s\n", $t);
$p2 = progetto($u, 'P2'); $t = microtime(true); fc_tempo_collega_mazzo($u, $m, $p2); printf("  spostate in un altro progetto in %.1f s\n", microtime(true) - $t);
ok((int)sec_one("SELECT COUNT(*) AS n FROM pomodoro_sessions WHERE user_id = ? AND project_id = ?", [$u, $p2])['n'] === 1500, 'tutte nel progetto nuovo');
$t = microtime(true); fc_tempo_passate($u); printf("  e dopo, ogni volta, %.2f ms\n", (microtime(true) - $t) * 1000);

foreach (sec_all("SELECT k FROM sync_meta WHERE k LIKE 'fc_passate:%'") as $r) if (!sec_one("SELECT id FROM users WHERE id = ? AND username <> 'fcpassate'", [(int)substr($r['k'], 11)])) sec_q("DELETE FROM sync_meta WHERE k = ?", [$r['k']]);
via();
echo $male ? "$male NO, $bene bene\n" : "Tutto bene: $bene prove\n";
exit($male ? 1 : 0);
