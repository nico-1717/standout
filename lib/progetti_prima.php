<?php
/* =====================================================================
   STANDOUT — la prima pagina dei Progetti: i dati

   Un oggetto solo per prima.js (public/projects/), che disegna: il progetto grande con la sua onda, i preferiti, tutti i
   progetti, la ricerca, la finestra della stella.
     w    i secondi di concentrazione delle ultime 12 settimane (lunedi' prima), sotto-progetti compresi: e' l'onda
     d7   gli ultimi sette giorni di un preferito, oggi per ultimo: si e' studiato o no
     oggi i minuti di oggi che restano da fare di un progetto (si ripete, o sono sul calendario): il tasto parte con quelli
   L'ordine dei preferiti sta in projects.fav_order (sql/migrations/2026-12-28_ordine_preferiti.sql): finche' la colonna
   manca vanno per nome.
   ===================================================================== */

require_once __DIR__ . '/piano_ripete.php';

function prog_ha_ordine_preferiti(): bool {
    static $c = null;
    if ($c === null) $c = (bool)sec_one("SELECT 1 AS x FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'projects' AND COLUMN_NAME = 'fav_order'");
    return $c;
}

/** I preferiti in ordine: [id, id, ...] */
function prog_preferiti(int $uid): array {
    $ord = prog_ha_ordine_preferiti() ? 'fav_order IS NULL, fav_order, name' : 'name';
    return array_map(fn($r) => (int)$r['id'], sec_all("SELECT id FROM projects WHERE user_id = ? AND is_favorite = 1 ORDER BY $ord", [$uid], 'i'));
}

/**
 * $byId = tutti i progetti (anche quelli che le impostazioni nascondono: il «2 di 4» li conta), $tot = secondi col ramo,
 * $radici = gli id dei progetti principali nell'ordine della pagina, $ultimo = il progetto aperto l'ultima volta (0 = nessuno).
 */
function prog_prima_dati(int $uid, array $byId, array $tot, array $radici, int $ultimo): array {
    $radice = function (int $id) use ($byId): int {
        for ($g = 0; $g < 60 && !empty($byId[$id]['parent_id']) && isset($byId[(int)$byId[$id]['parent_id']]); $g++) $id = (int)$byId[$id]['parent_id'];
        return $id;
    };
    $oggi = date('Y-m-d');
    $lun = date('Y-m-d', strtotime($oggi . ' 12:00:00 -' . ((int)date('N') - 1 + 77) . ' day'));   // il lunedi' di undici settimane fa
    $w = [];
    foreach (sec_all("SELECT project_id, FLOOR(DATEDIFF(DATE(start_time), ?) / 7) AS s, SUM(duration_seconds) AS n FROM pomodoro_sessions
                       WHERE user_id = ? AND project_id IS NOT NULL AND start_time >= ? GROUP BY project_id, s", [$lun, $uid, $lun], 'sis') as $r) {
        $id = (int)$r['project_id']; $s = (int)$r['s'];
        if (!isset($byId[$id]) || $s < 0 || $s > 11) continue;
        $x = $radice($id); $w[$x] = $w[$x] ?? array_fill(0, 12, 0); $w[$x][$s] += (int)$r['n'];
    }
    /* i sette puntini: un preferito e tutto quello che c'e' sotto */
    $pref = array_values(array_filter(prog_preferiti($uid), fn($id) => isset($byId[$id])));
    $da7 = date('Y-m-d', strtotime($oggi . ' 12:00:00 -6 day')); $d7 = [];
    foreach ($pref as $id) $d7[$id] = array_fill(0, 7, 0);
    if ($pref) foreach (sec_all("SELECT project_id, DATEDIFF(DATE(start_time), ?) AS g FROM pomodoro_sessions
                                  WHERE user_id = ? AND project_id IS NOT NULL AND start_time >= ? AND duration_seconds > 0 GROUP BY project_id, g", [$da7, $uid, $da7], 'sis') as $r) {
        $g = (int)$r['g']; if ($g < 0 || $g > 6) continue;
        for ($x = (int)$r['project_id'], $n = 0; $x && isset($byId[$x]) && $n++ < 60; $x = (int)($byId[$x]['parent_id'] ?? 0)) if (isset($d7[$x])) $d7[$x][$g] = 1;
    }
    /* il primo da mostrare: quello aperto l'ultima volta, altrimenti quello su cui si e' lavorato per ultimo */
    $primo = isset($byId[$ultimo]) ? $radice($ultimo) : 0;
    if (!$primo) {
        $u = sec_one("SELECT project_id FROM pomodoro_sessions WHERE user_id = ? AND project_id IS NOT NULL ORDER BY start_time DESC LIMIT 1", [$uid], 'i');
        if ($u && isset($byId[(int)$u['project_id']])) $primo = $radice((int)$u['project_id']);
    }
    $nodi = [];
    foreach ($byId as $id => $p) {
        $c = preg_match('/^#[0-9A-Fa-f]{6}$/', (string)$p['color']) ? (string)$p['color'] : '#8E8E93';
        $nodi[] = [(int)$id, (int)($p['parent_id'] ?? 0), (string)$p['name'], $c, ($p['status'] ?? '') === 'completed' ? 1 : 0, (int)($tot[$id] ?? 0)];
    }
    $fare = [];
    foreach (pr_da_fare($uid, $oggi) as $r) if ($r['manca'] > 0) $fare[(int)$r['id']] = (int)$r['manca'];
    return ['nodi' => $nodi, 'radici' => array_values($radici), 'primo' => $primo, 'w' => (object)$w, 'pref' => $pref, 'd7' => (object)$d7,
            'oggi' => (object)$fare, 'ordina' => prog_ha_ordine_preferiti()];
}

/** L'onda di un progetto qualunque: i secondi delle ultime 12 settimane, sotto-progetti compresi. */
function prog_onda(int $uid, array $byId, int $id): array {
    $figli = []; foreach ($byId as $x => $p) $figli[(int)($p['parent_id'] ?? 0)][] = (int)$x;
    $ramo = [$id]; for ($i = 0; $i < count($ramo) && $i < 5000; $i++) foreach ($figli[$ramo[$i]] ?? [] as $k) $ramo[] = $k;
    $dentro = array_flip($ramo); $oggi = date('Y-m-d'); $w = array_fill(0, 12, 0);
    $lun = date('Y-m-d', strtotime($oggi . ' 12:00:00 -' . ((int)date('N') - 1 + 77) . ' day'));
    foreach (sec_all("SELECT project_id, FLOOR(DATEDIFF(DATE(start_time), ?) / 7) AS s, SUM(duration_seconds) AS n FROM pomodoro_sessions
                       WHERE user_id = ? AND project_id IS NOT NULL AND start_time >= ? GROUP BY project_id, s", [$lun, $uid, $lun], 'sis') as $r)
        if (isset($dentro[(int)$r['project_id']]) && isset($w[(int)$r['s']])) $w[(int)$r['s']] += (int)$r['n'];
    return $w;
}

/** Le carte di un mazzo con quelli che ha dentro, e quante sono da ripassare: ['carte' => n, 'ripasso' => n]. */
function prog_mazzo_conta(int $uid, int $mazzo): array {
    require_once __DIR__ . '/fc/fc_type.php';
    require_once __DIR__ . '/fc/fc_vocab_gioco.php';
    $figli = []; $suoi = [];
    foreach (sec_all("SELECT id, parent_id FROM fc_study_decks WHERE user_id = ?", [$uid], 'i') as $r) { $figli[(int)($r['parent_id'] ?? 0)][] = (int)$r['id']; $suoi[(int)$r['id']] = true; }
    if (!isset($suoi[$mazzo])) return ['carte' => 0, 'ripasso' => 0];
    $ramo = [$mazzo]; for ($i = 0; $i < count($ramo) && $i < 2000; $i++) foreach ($figli[$ramo[$i]] ?? [] as $k) $ramo[] = $k;
    $padri = array_map(fn($r) => (int)$r['id'], sec_all("SELECT id FROM fc_study_cards WHERE category_id IN (" . implode(',', array_fill(0, count($ramo), '?')) . ")", $ramo));
    if (!$padri) return ['carte' => 0, 'ripasso' => 0];
    $sotto = array_map(fn($r) => (int)$r['id'], sec_all("SELECT id_child AS id FROM fc_study_subcards WHERE parent_id IN (" . implode(',', array_fill(0, count($padri), '?')) . ")", $padri));
    $titoli = fcv_titoli_studio($uid); $n = 0; $rip = 0;
    foreach (fcv_stats_carte($padri, $sotto) as $k => $st) {
        if (isset($titoli[$k])) continue;
        $n++; if (fcv_da_ripassare(fcv_livello($st['c'], $st['w'], $st['u']))) $rip++;
    }
    return ['carte' => $n, 'ripasso' => $rip];
}

/** Lo stesso per una lingua: le sue parole, e quante da ripassare. */
function prog_lingua_conta(int $uid, int $corso): array {
    require_once __DIR__ . '/fc/fc_type.php';
    require_once __DIR__ . '/fc/fc_vocab_gioco.php';
    $k = fc_leggi_corso($corso, $uid);
    if (!$k) return ['carte' => 0, 'ripasso' => 0];
    fc_usa_tipo('vocab', $k);
    $padri = array_map(fn($r) => (int)$r['id'], sec_all("SELECT c.id FROM fc_vocab_cards c JOIN fc_vocab_decks d ON d.id = c.category_id WHERE d.user_id = ? AND d.course_id = ?", [$uid, $corso], 'ii'));
    if (!$padri) return ['carte' => 0, 'ripasso' => 0];
    $sotto = []; foreach (array_chunk($padri, 1000) as $b) foreach (sec_all("SELECT id_child AS id FROM fc_vocab_subcards WHERE parent_id IN (" . implode(',', array_fill(0, count($b), '?')) . ")", $b) as $r) $sotto[] = (int)$r['id'];
    $n = 0; $rip = 0;
    foreach (fcv_stats_carte($padri, $sotto) as $st) { $n++; if (fcv_da_ripassare(fcv_livello($st['c'], $st['w'], $st['u']))) $rip++; }
    return ['carte' => $n, 'ripasso' => $rip];
}
