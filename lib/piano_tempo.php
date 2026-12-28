<?php
/* =====================================================================
   STANDOUT — quanto posso studiare

   I minuti di ogni giorno della settimana: sempre, per un mese, per una settimana. Vince il piu' preciso (la settimana, poi
   il mese, poi sempre). Un JSON in plan_settings.week_time:
     a      sette minuti, lunedi' primo («sempre»)
     m      {"2027-01": [sette]}         un mese diverso
     w      {"2027-01-04": [sette]}      una settimana diversa (il suo lunedi')
     until  "2027-01-31"                 fino a dove si guarda l'inchiostro (assente = si sceglie da se')
     r      ["2027-01-08", ...]          i giorni in cui riposa solo quello che si ripete (l'altro modo dell'evidenziatore Riposo)
     s      {uuid: {"2027-01-08": 750}}  quanto prende un progetto di un giorno di quello sopra, in millesimi (assente = parti uguali)
   La colonna arriva con sql/migrations/2026-12-28_quanto_posso.sql: finche' manca valgono feriali e festivi di prima.
   Le stesse regole sono nell'app: src/features/plan/time.ts.
   ===================================================================== */

function pt_colonna(): bool {
    static $c = null;
    if ($c === null) $c = (bool)sec_one("SELECT 1 AS x FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'plan_settings' AND COLUMN_NAME = 'week_time'");
    return $c;
}

function pt_sette($v): ?array {
    if (!is_array($v) || count($v) !== 7) return null;
    $out = [];
    foreach ($v as $m) { if (!is_int($m) && !is_float($m)) return null; $out[] = max(0, min(1440, (int)$m)); }
    return $out;
}

/** Il JSON (testo o gia' letto) con solo quello che e' giusto: ['a' => ?sette, 'm' => [...], 'w' => [...], 'until' => ?giorno, 'r' => [giorni], 's' => [uuid => [giorno => millesimi]]]. */
function pt_pulisci($v): array {
    if (is_string($v)) $v = strlen($v) <= 20000 ? json_decode($v, true) : null;
    $out = ['a' => null, 'm' => [], 'w' => [], 'until' => null, 'r' => [], 's' => []];
    if (!is_array($v)) return $out;
    $out['a'] = pt_sette($v['a'] ?? null);
    foreach ((array)($v['m'] ?? []) as $k => $s) if (preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', (string)$k) && ($s = pt_sette($s))) $out['m'][$k] = $s;
    foreach ((array)($v['w'] ?? []) as $k => $s) if (sec_date($k) && date('N', strtotime($k . ' 12:00:00')) === '1' && ($s = pt_sette($s))) $out['w'][$k] = $s;
    $out['until'] = sec_date($v['until'] ?? '', null);
    foreach (is_array($v['r'] ?? null) ? $v['r'] : [] as $g) if (is_string($g) && ($g = sec_date($g, null))) $out['r'][$g] = $g;
    ksort($out['r']); $out['r'] = array_slice(array_values($out['r']), -400);
    $n = 0;
    foreach (is_array($v['s'] ?? null) ? $v['s'] : [] as $u => $gg) {
        if (!is_array($gg) || !preg_match('/^[0-9a-f-]{36}$/i', (string)$u)) continue;
        foreach ($gg as $g => $x) if ((is_int($x) || is_float($x)) && $x >= 1 && $x <= 1000 && sec_date((string)$g, null) && $n++ < 500) $out['s'][$u][$g] = (int)$x;
    }
    ksort($out['m']); ksort($out['w']);
    $out['m'] = array_slice($out['m'], -60, null, true); $out['w'] = array_slice($out['w'], -120, null, true);
    return $out;
}

/** Come si scrive nel database (e come viaggia col telefono): null se non c'e' niente. */
function pt_json(array $t): ?string {
    $o = [];
    if ($t['a']) $o['a'] = $t['a'];
    if ($t['m']) $o['m'] = $t['m'];
    if ($t['w']) $o['w'] = $t['w'];
    if ($t['until']) $o['until'] = $t['until'];
    if (!empty($t['r'])) $o['r'] = $t['r'];
    if (!empty($t['s'])) $o['s'] = $t['s'];
    return $o ? json_encode($o) : null;
}

/** I sette minuti che valgono in un giorno, o null se non e' stato scelto niente. */
function pt_settimana_di(array $t, string $g): ?array {
    $n = (int)date('N', strtotime($g . ' 12:00:00'));
    $lun = date('Y-m-d', strtotime($g . ' 12:00:00 -' . ($n - 1) . ' day'));
    return $t['w'][$lun] ?? $t['m'][substr($g, 0, 7)] ?? $t['a'];
}

/**
 * I minuti di un giorno, o null se non e' stato scelto niente. Un giorno di riposo evidenziato vale come un giorno medio: chi lo
 * evidenzia ha deciso di studiare.
 */
function pt_minuti(array $t, string $g, bool $evidenziato = false): ?int {
    $s = pt_settimana_di($t, $g);
    if (!$s) return null;
    $m = $s[(int)date('N', strtotime($g . ' 12:00:00')) - 1];
    if ($m > 0 || !$evidenziato) return $m;
    $l = array_values(array_filter($s));
    return $l ? (int)(round(array_sum($l) / count($l) / 5) * 5) : 0;
}
