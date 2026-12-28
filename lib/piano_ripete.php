<?php
/* =====================================================================
   STANDOUT — quello che si ripete (ogni giorno, ogni lunedi'…)

   Un progetto si puo' ripetere: i minuti per ogni giorno della settimana, fino a quando, e «oggi no».
   Sta nella riga del progetto in plan_goals:
     week_minutes   'lun,mar,mer,gio,ven,sab,dom' in minuti (NULL = le righe di prima: kind 'daily', `minutes` tutti i giorni)
     repeat_until   l'ultimo giorno (NULL = finche' non lo tolgo)
     repeat_skip    il giorno saltato («oggi no»: uno solo, l'ultimo chiesto)
   Vale per ogni tipo di obiettivo: un esame da 45 ore si puo' fare anche mezz'ora tutti i lunedi', e quel tempo conta
   dentro le 45 ore. Le colonne arrivano con sql/migrations/2026-12-28_si_ripete.sql: finche' mancano funzionano solo i
   progetti «ogni giorno» con gli stessi minuti tutti i giorni.
   Le stesse regole sono nell'app: src/features/plan/repeat.ts.
   ===================================================================== */
require_once __DIR__ . '/piano_tempo.php';

function pr_colonne(): bool {
    static $c = null;
    if ($c === null) $c = (bool)sec_one("SELECT 1 AS x FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'plan_goals' AND COLUMN_NAME = 'week_minutes'");
    return $c;
}

/** 'lun,…,dom' (o un elenco) → sette numeri fra 0 e 600, o null se non lo e' o se sono tutti zero. */
function pr_leggi_settimana($v): ?array {
    if (is_string($v)) $v = $v === '' ? [] : explode(',', $v);
    if (!is_array($v) || count($v) !== 7) return null;
    $out = [];
    foreach ($v as $m) {
        if (!is_int($m) && !(is_string($m) && ctype_digit($m))) return null;
        $out[] = min(600, max(0, (int)$m));
    }
    return array_sum($out) > 0 ? $out : null;
}

/** I minuti di ogni giorno della settimana (lunedi' primo) di un obiettivo, o null se non si ripete. */
function pr_settimana(array $o): ?array {
    if (!(int)$o['active']) return null;
    $w = pr_leggi_settimana($o['week_minutes'] ?? null);
    if ($w) return $w;
    return $o['kind'] === 'daily' && (int)$o['minutes'] > 0 ? array_fill(0, 7, (int)$o['minutes']) : null;
}

/** I minuti chiesti in un giorno dalla ripetizione da sola: la settimana, «fino a», «oggi no». Le date ereditate le guarda chi chiama. */
function pr_minuti(array $o, string $giorno): int {
    $w = pr_settimana($o);
    if (!$w || (!empty($o['repeat_until']) && $giorno > $o['repeat_until']) || ($o['repeat_skip'] ?? null) === $giorno) return 0;
    return $w[(int)date('N', strtotime($giorno)) - 1];
}

/** La riga e' di prima (minuti uguali tutti i giorni, senza settimana)? Solo quelle si fermano ai giorni evidenziati. */
function pr_di_prima(array $o): bool { return pr_leggi_settimana($o['week_minutes'] ?? null) === null; }

/** Progetti, obiettivi e colori dell'utente, letti una volta: [progetti per id, obiettivi per progetto]. */
function pr_leggi(int $uid): array {
    $p = [];
    foreach (sec_all("SELECT id, parent_id, name, color, status FROM projects WHERE user_id = ? ORDER BY custom_order, id", [$uid], 'i') as $r) $p[(int)$r['id']] = $r;
    $g = [];
    if (sec_one("SHOW TABLES LIKE 'plan_goals'"))
        foreach (sec_all("SELECT * FROM plan_goals WHERE user_id = ?", [$uid], 'i') as $r) $g[(int)$r['project_id']] = $r;
    return [$p, $g];
}

/** Salendo dal progetto: [spento da un antenato, inizio, fine] con le date ereditate. */
function pr_sopra(array $p, array $g, int $id): array {
    $spento = false; $inizio = null; $fine = null; $guard = 0;
    for ($a = $id; $a && isset($p[$a]) && $guard++ < 30; $a = (int)$p[$a]['parent_id']) {
        // un antenato spento o completato spegne tutto il ramo
        if ($p[$a]['status'] === 'completed' || (isset($g[$a]) && !(int)$g[$a]['active'] && (int)$g[$a]['minutes'] > 0)) $spento = true;
        $inizio = $inizio ?: ($g[$a]['start_date'] ?? null); $fine = $fine ?: ($g[$a]['deadline'] ?? null);
    }
    return [$spento, $inizio ?: null, $fine ?: null];
}

/** Un giorno di riposo (l'evidenziatore Riposo del calendario): in plan_settings.overrides vale zero minuti. Quel giorno non si chiede niente. */
function pr_riposo(int $uid, string $giorno): bool {
    static $ov = [];
    if (!isset($ov[$uid])) {
        $r = sec_one("SHOW TABLES LIKE 'plan_settings'") ? sec_one("SELECT overrides FROM plan_settings WHERE user_id = ?", [$uid], 'i') : null;
        $j = $r && $r['overrides'] ? json_decode((string)$r['overrides'], true) : null; $ov[$uid] = is_array($j) ? $j : [];
    }
    return isset($ov[$uid][$giorno]) && (int)$ov[$uid][$giorno] === 0;
}

/** Un giorno in cui riposa solo quello che si ripete: il suo tempo va agli altri progetti. */
function pr_leggero(int $uid, string $giorno): bool {
    static $l = [];
    if (!isset($l[$uid])) {
        $r = pt_colonna() ? sec_one("SELECT week_time FROM plan_settings WHERE user_id = ?", [$uid], 'i') : null;
        $l[$uid] = array_flip(pt_pulisci($r['week_time'] ?? null)['r']);
    }
    return isset($l[$uid][$giorno]);
}
/** Quel giorno quello che si ripete non si chiede: riposa tutto, o solo lui. */
function pr_fermo(int $uid, string $giorno): bool { return pr_riposo($uid, $giorno) || pr_leggero($uid, $giorno); }

/**
 * Come si divide un giorno: da i minuti di un progetto (0 = il tempo libero del giorno) a chi li ha davvero, cioe' alle sue parti evidenziate
 * quel giorno, fino a quelle piu' in fondo, come sono state divise o in parti uguali; quello che e' ancora da dare non e' di nessuno.
 * $p = progetti [id => parent, status]; $evid, $quote = [id => …] di quel giorno; $conOre = ha ore sue; $chiuso = non puo' avere quel giorno.
 * Come shareOut nell'app (parts.ts) e parteIl nella pagina.
 */
function pr_dividi(array $p, array $evid, array $quote, callable $conOre, ?callable $chiuso = null): callable {
    $figli = []; foreach ($p as $id => $n) if ($n['status'] !== 'completed') { $su = (int)($n['parent_id'] ?? $n['parent'] ?? 0); $figli[$su && isset($p[$su]) ? $su : 0][] = (int)$id; }
    $acceso = function (int $id, int $giro = 0) use (&$acceso, $figli, $evid): bool { if (isset($evid[$id])) return true; if ($giro < 30) foreach ($figli[$id] ?? [] as $k) if ($acceso($k, $giro + 1)) return true; return false; };
    $vuole = function (int $id, int $giro = 0) use (&$vuole, $figli, $conOre, $chiuso, $acceso): bool {
        if ($conOre($id) || ($chiuso && $chiuso($id))) return false;
        $l = array_filter($figli[$id] ?? [], fn($k) => $acceso($k)); if (!$l) return $acceso($id);
        if ($giro < 30) foreach ($l as $k) if ($vuole($k, $giro + 1)) return true;
        return false;
    };
    return function (int $da, float $minuti) use ($figli, $quote, $vuole): array {
        $out = [];
        $dai = function (int $id, float $m, int $giro) use (&$dai, &$out, $figli, $quote, $vuole): void {
            $qui = $giro < 30 ? array_values(array_filter($figli[$id] ?? [], fn($k) => $vuole($k))) : [];
            if (!$qui) { if ($id) $out[$id] = ($out[$id] ?? 0) + $m; return; }
            $scelte = array_filter($figli[$id], fn($k) => !empty($quote[$k])); $tot = array_sum(array_map(fn($k) => $quote[$k], $scelte));
            $come = count($scelte) === count($qui) && !array_filter($qui, fn($k) => empty($quote[$k]));
            foreach ($qui as $k) $dai($k, $come ? $m * $quote[$k] / max(1000, $tot) : $m / count($qui), $giro + 1);
        };
        $dai($da, $minuti, 0);
        return $out;
    };
}
/** Le quote dei giorni ('s' del tempo) coi progetti per id: [giorno => [id => millesimi]]. */
function pr_quote(int $uid, array $s): array {
    $out = []; if (!$s) return $out;
    foreach (sec_all("SELECT id, uuid FROM projects WHERE user_id = ?", [$uid], 'i') as $x) foreach ($s[$x['uuid']] ?? [] as $d => $q) $out[$d][(int)$x['id']] = $q;
    return $out;
}

/**
 * I minuti di un giorno [progetto => minuti] dati a chi quel giorno ce l'ha davvero: le ore di un progetto vanno alle sue parti evidenziate
 * quel giorno. Come toParts nell'app.
 */
function pr_alle_parti(int $uid, array $blocchi, string $giorno): array {
    [$p, $g] = pr_leggi($uid);
    $conOre = fn(int $id) => isset($g[$id]) && (int)$g[$id]['active'] && $g[$id]['kind'] !== 'daily' && (int)$g[$id]['minutes'] > 0;
    if (!array_filter(array_keys($blocchi), $conOre) || !sec_one("SHOW TABLES LIKE 'plan_paint'")) return $blocchi;
    $evid = []; foreach (sec_all("SELECT project_id FROM plan_paint WHERE user_id = ? AND day = ?", [$uid, $giorno], 'is') as $r) $evid[(int)$r['project_id']] = true;
    $r = pt_colonna() ? sec_one("SELECT week_time FROM plan_settings WHERE user_id = ?", [$uid], 'i') : null;
    $dai = pr_dividi($p, $evid, pr_quote($uid, pt_pulisci($r['week_time'] ?? null)['s'])[$giorno] ?? [], $conOre);
    $out = []; $metti = function (int $id, float $m) use (&$out): void { $out[$id] = ($out[$id] ?? 0) + $m; };
    foreach ($blocchi as $id => $m) {
        if (!$conOre($id)) { $metti($id, $m); continue; }
        $rip = min($m, pr_minuti($g[$id], $giorno)); if ($rip) $metti($id, $rip);   // quello che si ripete e' suo
        if ($m > $rip) foreach ($dai($id, $m - $rip) as $k => $x) $metti($k, $x);
    }
    return array_map(fn($m) => (int)round($m), $out);
}

/**
 * Da fare in un giorno: quello che si ripete e i blocchi messi sul calendario, con quanto e' gia' fatto (contando anche i
 * sotto-progetti). Nove decimi del tempo valgono come fatto. Prima quello che manca, dal piu' importante.
 */
function pr_da_fare(int $uid, string $giorno, ?bool $riposo = null): array {
    if ($riposo ?? pr_riposo($uid, $giorno)) return [];
    [$p, $g] = pr_leggi($uid);
    if (!$p) return [];
    $fatti = [];
    foreach (sec_all("SELECT project_id, SUM(duration_seconds) AS n FROM pomodoro_sessions
                      WHERE user_id = ? AND project_id IS NOT NULL AND end_time IS NOT NULL AND start_time >= ? AND start_time < ? + INTERVAL 1 DAY
                      GROUP BY project_id", [$uid, $giorno, $giorno], 'iss') as $r) $fatti[(int)$r['project_id']] = (int)$r['n'];
    $ramo = [];   // [progetto] => secondi suoi e dei suoi sotto-progetti
    foreach ($fatti as $id => $s) { $guard = 0; for ($a = $id; $a && isset($p[$a]) && $guard++ < 30; $a = (int)$p[$a]['parent_id']) $ramo[$a] = ($ramo[$a] ?? 0) + $s; }
    $blocchi = [];
    if (sec_one("SHOW TABLES LIKE 'plan_days'"))
        foreach (sec_all("SELECT project_id, SUM(minutes) AS m FROM plan_days WHERE user_id = ? AND day = ? GROUP BY project_id", [$uid, $giorno], 'is') as $r) $blocchi[(int)$r['project_id']] = (int)$r['m'];
    $blocchi = pr_alle_parti($uid, $blocchi, $giorno);
    $evid = [];
    if (sec_one("SHOW TABLES LIKE 'plan_paint'"))
        foreach (sec_all("SELECT project_id, day FROM plan_paint WHERE user_id = ? AND day >= ?", [$uid, $giorno], 'is') as $r) $evid[(int)$r['project_id']][(string)$r['day']] = true;
    $out = []; $pos = 0; $leggero = pr_leggero($uid, $giorno);
    foreach ($p as $id => $n) {
        $o = $g[$id] ?? null; $pos++;
        $rip = $o && !$leggero ? pr_minuti($o, $giorno) : 0; $blocco = $blocchi[$id] ?? 0;
        if (!$rip && !$blocco) continue;
        // «oggi no» toglie anche il blocco che il piano aveva messo per la ripetizione
        if ($o && !$rip && (($o['repeat_skip'] ?? null) === $giorno || ($leggero && $o['kind'] === 'daily'))) continue;
        [$spento, $inizio, $fine] = pr_sopra($p, $g, $id);
        if ($spento) continue;
        if ($rip) {
            if (($inizio && $giorno < $inizio) || ($fine && $giorno > $fine)) $rip = 0;
            elseif (pr_di_prima($o)) {
                $dip = null; $guard = 0;
                for ($a = $id; $a && isset($p[$a]) && $guard++ < 30 && $dip === null; $a = (int)$p[$a]['parent_id']) $dip = $evid[$a] ?? null;
                if ($dip !== null && empty($dip[$giorno])) $rip = 0;
            }
        }
        $min = max($rip, $blocco);
        if ($min <= 0) continue;
        $sec = $ramo[$id] ?? 0; $fatto = $sec >= $min * 60 * 0.9;
        $out[] = ['id' => $id, 'nome' => $n['name'], 'colore' => $n['color'], 'min' => $min, 'fatti' => min($min, (int)floor($sec / 60)),
                  'manca' => $fatto ? 0 : max(1, (int)round($min - $sec / 60)), 'ripete' => $rip > 0,
                  'settimana' => $rip > 0 ? pr_settimana($o) : null,
                  '_o' => [$fatto ? 1 : 0, ['must' => 0, 'should' => 1, 'nice' => 2][$o['priority'] ?? 'should'] ?? 1, $rip > 0 ? 0 : 1, $pos]];
    }
    usort($out, fn($x, $y) => $x['_o'] <=> $y['_o']);
    return array_map(function ($r) { unset($r['_o']); return $r; }, $out);
}

/** Tutto quello che si ripete, per la finestra «Cosa ripeto» e per modificarlo. */
function pr_elenco(int $uid): array {
    [$p, $g] = pr_leggi($uid);
    $out = [];
    foreach ($p as $id => $n) {
        $o = $g[$id] ?? null; $w = $o ? pr_settimana($o) : null;
        if (!$w || $n['status'] === 'completed') continue;
        [, , $fine] = pr_sopra($p, $g, $id);
        $fino = array_filter([$o['repeat_until'] ?? null, $o['kind'] === 'daily' ? $fine : null]);
        $out[] = ['id' => $id, 'nome' => $n['name'], 'colore' => $n['color'], 'settimana' => $w, 'fino' => $fino ? min($fino) : null, 'salta' => $o['repeat_skip'] ?? null];
    }
    return $out;
}

/**
 * Un progetto che si ripete, per la sua pagina: i minuti chiesti e quelli fatti (coi sotto-progetti) nei sette giorni di questa
 * settimana, i giorni di riposo, fino a quando e «oggi no». Null se non si ripete.
 */
function pr_questa_settimana(int $uid, int $id): ?array {
    foreach (pr_elenco($uid) as $r) if ($r['id'] === $id) {
        [$p] = pr_leggi($uid);
        $ramo = [$id]; for ($i = 0; $i < count($ramo) && $i < 5000; $i++) foreach ($p as $k => $n) if ((int)$n['parent_id'] === $ramo[$i] && !in_array($k, $ramo, true)) $ramo[] = $k;
        $lun = strtotime('monday this week', strtotime(date('Y-m-d') . ' 12:00:00')); $giorni = [];
        for ($i = 0; $i < 7; $i++) $giorni[] = date('Y-m-d', strtotime("+$i day", $lun));
        $fatti = array_fill(0, 7, 0);
        foreach (sec_all("SELECT DATE(start_time) AS g, SUM(duration_seconds) AS s FROM pomodoro_sessions WHERE user_id = ? AND end_time IS NOT NULL AND start_time >= ? AND start_time < ? + INTERVAL 1 DAY
                          AND project_id IN (" . implode(',', array_fill(0, count($ramo), '?')) . ") GROUP BY DATE(start_time)", array_merge([$uid, $giorni[0], $giorni[6]], $ramo)) as $x)
            if (($k = array_search((string)$x['g'], $giorni, true)) !== false) $fatti[$k] = (int)floor((int)$x['s'] / 60);
        return $r + ['fatti' => $fatti, 'riposi' => array_map(fn($g) => pr_fermo($uid, $g), $giorni), 'giorni' => $giorni, 'oggi' => (int)date('N') - 1];
    }
    return null;
}

/**
 * Salva la ripetizione di un progetto. $settimana null = non si ripete piu'. Ritorna false se servono le colonne nuove.
 * Un progetto senza ore proprie diventa «ogni giorno» (kind daily, come lo capiva gia' il piano); uno che ha le sue ore
 * le tiene, e la ripetizione si aggiunge.
 */
function pr_salva(int $uid, int $id, ?array $settimana, ?string $fino, ?string $salta): bool {
    $o = sec_one("SELECT * FROM plan_goals WHERE user_id = ? AND project_id = ?", [$uid, $id], 'ii');
    $col = pr_colonne(); $oggi = date('Y-m-d');
    $suo = $o && $o['kind'] !== 'daily' && (int)$o['minutes'] > 0;   // ha gia' un tempo totale suo
    if ($settimana === null) {
        if (!$o) return true;
        if ($o['kind'] === 'daily') sec_q("UPDATE plan_goals SET kind = 'plain', minutes = 0, deadline = NULL WHERE user_id = ? AND project_id = ?", [$uid, $id], 'ii');
        if ($col) sec_q("UPDATE plan_goals SET week_minutes = NULL, repeat_until = NULL, repeat_skip = NULL WHERE user_id = ? AND project_id = ?", [$uid, $id], 'ii');
        return true;
    }
    $uguali = count(array_unique($settimana)) === 1;
    if (!$col && ($suo || !$uguali || $salta !== null)) return false;
    $csv = implode(',', $settimana); $max = max($settimana);
    if ($suo) {
        sec_q("UPDATE plan_goals SET active = 1, week_minutes = ?, repeat_until = ?, repeat_skip = ? WHERE user_id = ? AND project_id = ?", [$csv, $fino, $salta, $uid, $id], 'sssii');
        return true;
    }
    if (!$o) sec_q("INSERT INTO plan_goals (user_id, project_id, active, minutes, kind, since) VALUES (?, ?, 1, ?, 'daily', ?)", [$uid, $id, $max, $oggi], 'iiis');
    // «ogni giorno»: la fine e' la sua scadenza, come nel piano
    sec_q("UPDATE plan_goals SET active = 1, minutes = ?, kind = 'daily', deadline = ? WHERE user_id = ? AND project_id = ?", [$max, $fino, $uid, $id], 'isii');
    if ($col) sec_q("UPDATE plan_goals SET week_minutes = ?, repeat_until = NULL, repeat_skip = ? WHERE user_id = ? AND project_id = ?", [$csv, $salta, $uid, $id], 'ssii');
    return true;
}

/**
 * Il tempo o il tipo cambiati da un posto che non conosce la settimana (l'editor del piano, un'app di prima): chi resta
 * «ogni giorno» con altri minuti li ha tutti i giorni, chi smette di essere «ogni giorno» non si ripete piu'.
 */
function pr_allinea(int $uid, int $id, ?array $prima, string $tipo, int $minuti): void {
    if (!pr_colonne() || !$prima || $prima['kind'] !== 'daily') return;
    if ($tipo !== 'daily') sec_q("UPDATE plan_goals SET week_minutes = NULL, repeat_until = NULL, repeat_skip = NULL WHERE user_id = ? AND project_id = ?", [$uid, $id], 'ii');
    elseif ($minuti !== (int)$prima['minutes'] && !empty($prima['week_minutes']))
        sec_q("UPDATE plan_goals SET week_minutes = ? WHERE user_id = ? AND project_id = ?", [$minuti > 0 ? implode(',', array_fill(0, 7, min(600, $minuti))) : null, $uid, $id], 'sii');
}
