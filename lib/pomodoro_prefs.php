<?php
/* =====================================================================
   STANDOUT — LE PREFERENZE DEL POMODORO CHE NON HANNO UNA COLONNA LORO
   Stanno tutte in pomodoro_settings.prefs (JSON), uguali per il sito e per l'app:
     goal    minuti da studiare in un giorno (0 = nessun obiettivo)
     remind  «HH:MM»: a che ora ricordarlo, se non e' stato raggiunto
     nEnd, nStill, nBreak   quali notifiche mandare
     len     { uuid del progetto: [minuti di studio, minuti di pausa] }
     hideF, hideB   durate di fabbrica che l'utente ha tolto
   La colonna arriva con sql/migrations/2026-12-27_pomodoro_prefs.sql: finche' manca,
   si leggono i valori di partenza e salvare non fa niente (senza errori).
   ===================================================================== */

const POMO_PREFS_BASE = ['goal' => 120, 'remind' => '20:30', 'nEnd' => true, 'nStill' => true, 'nBreak' => true, 'len' => [], 'hideF' => [], 'hideB' => []];

/** Tiene solo quello che ha senso: arriva dal browser e dall'app. */
function pomo_prefs_pulisci($p): array {
    if (!is_array($p)) $p = [];
    $min = fn($v) => is_int($v) && $v >= 1 && $v <= 600;
    $r = POMO_PREFS_BASE;
    if (isset($p['goal']) && is_int($p['goal']) && $p['goal'] >= 0 && $p['goal'] <= 960) $r['goal'] = $p['goal'];
    if (isset($p['remind']) && is_string($p['remind']) && preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $p['remind'])) $r['remind'] = $p['remind'];
    foreach (['nEnd', 'nStill', 'nBreak'] as $k) if (isset($p[$k]) && is_bool($p[$k])) $r[$k] = $p[$k];
    if (isset($p['len']) && is_array($p['len'])) {
        foreach (array_slice($p['len'], 0, 400, true) as $u => $v) {
            if (!is_string($u) || !preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i', $u)) continue;
            if (is_array($v) && isset($v[0], $v[1]) && $min($v[0]) && $min($v[1])) $r['len'][strtolower($u)] = [$v[0], $v[1]];
        }
    }
    foreach (['hideF', 'hideB'] as $k) if (isset($p[$k]) && is_array($p[$k])) $r[$k] = array_values(array_unique(array_filter(array_slice($p[$k], 0, 20), $min)));
    return $r;
}

/** Dalla riga di pomodoro_settings (SELECT *). Null = la colonna non c'e' ancora. */
function pomo_prefs_leggi(?array $riga): ?array {
    if ($riga !== null && !array_key_exists('prefs', $riga)) return null;
    return pomo_prefs_pulisci(json_decode((string)($riga['prefs'] ?? ''), true));
}

/** Come esce in JSON: «len» vuoto dev'essere {} e non []. */
function pomo_prefs_json(?array $p): ?array {
    if ($p === null) return null;
    $p['len'] = (object)$p['len'];
    return $p;
}

function pomo_prefs_colonna(): bool {
    static $c = null;
    if ($c === null) $c = (bool)sec_one("SELECT 1 AS x FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pomodoro_settings' AND COLUMN_NAME = 'prefs'");
    return $c;
}

function pomo_prefs_salva(int $uid, $p): bool {
    if (!pomo_prefs_colonna()) return false;
    $j = json_encode(pomo_prefs_json(pomo_prefs_pulisci($p)), JSON_UNESCAPED_UNICODE);
    sec_q("INSERT INTO pomodoro_settings (user_id, prefs) VALUES (?, ?) ON DUPLICATE KEY UPDATE prefs = VALUES(prefs)", [$uid, $j], 'is');
    return true;
}
