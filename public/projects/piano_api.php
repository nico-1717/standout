<?php
/* =====================================================================
   STANDOUT — API DEL PIANO (calendario dei progetti)
   Sostituisce il vecchio «to study»: invece di contare pomodori per
   argomento, ragiona in MINUTI su tutto l'albero dei progetti, dal
   grande obiettivo (un esame, l'inglese) fino all'ultima voce.

     piano_api.php?ajax=cal          (POST) tutto il calendario: progetti, giorni evidenziati, minuti, date, tempo
     piano_api.php?ajax=segna        (POST) evidenzia / cancella giorni
     piano_api.php?ajax=inchiostro   (POST) le ore dei progetti
     piano_api.php?ajax=priorita     (POST) cosa viene prima
     piano_api.php?ajax=tempo        (POST) quanto posso studiare (sempre, un mese, una settimana, un giorno)
     piano_api.php?ajax=giorno       (POST) minuti di un progetto in un giorno, a mano
                                     (tutte queste rispondono con tutto il calendario rifatto)
     piano_api.php?ajax=proponi      (GET)  «evidenzia per me»: i giorni che propone, o cosa non ci sta
     piano_api.php?ajax=today        (GET)  cosa fare oggi, cosa è saltato, la settimana (pagina iniziale)
     piano_api.php?ajax=skip_fix     (POST) sposta o lascia ciò che ieri non è stato fatto
     piano_api.php?ajax=daily_log    (POST) «l'ho già fatto» di un progetto che si ripete
     piano_api.php?ajax=kd_update    (POST) nome, giorno e importanza di una data

   Perché i minuti: «100 ore» si spezza fra i figli senza resti strani, e
   il pomodoro resta solo il modo in cui si misura ciò che è stato fatto.

   Le tabelle si creano da sole alla prima richiesta (CREATE TABLE IF NOT
   EXISTS): così il deploy non rompe niente se la migrazione SQL non è
   ancora stata eseguita a mano.
   ===================================================================== */
require_once __DIR__ . '/../../lib/bootstrap.php';
require_once __DIR__ . '/../../lib/security_core.php';
require_once __DIR__ . '/../../lib/auth_check_api.php';
require_once __DIR__ . '/../../lib/piano_ripete.php';
require_once __DIR__ . '/../../lib/piano_tempo.php';

$uid = (int)$utente_corrente['id'];
date_default_timezone_set('Europe/Rome');

if (strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    sec_guard_write($uid, 'piano', 0, 400, 60);
}
$ajax = isset($_GET['ajax']) ? sec_str($_GET['ajax'], 20) : '';
/* Solo le letture possono arrivare con GET: il resto è POST, dove il token CSRF
   viene davvero controllato (vedi sec_solo_post_se_scrive in security_core.php). */
sec_solo_post_se_scrive($ajax, ['today', 'proponi']);

const PN_PRIO  = ['must', 'should', 'nice'];

/* ---------------------------------------------------------------------
   Tabelle
   --------------------------------------------------------------------- */
function pn_tabelle(): void {
    static $fatto = false;
    if ($fatto) return;
    $fatto = true;
    $tail = ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    sec_q("CREATE TABLE IF NOT EXISTS plan_goals (
             user_id INT NOT NULL,
             project_id INT NOT NULL,
             active TINYINT(1) NOT NULL DEFAULT 1,
             minutes INT NOT NULL DEFAULT 0,
             locked TINYINT(1) NOT NULL DEFAULT 0,
             kind VARCHAR(10) NOT NULL DEFAULT 'plain',
             priority VARCHAR(10) NOT NULL DEFAULT 'should',
             start_date DATE NULL,
             deadline DATE NULL,
             since DATE NULL,
             items INT NULL,
             unit_minutes INT NULL,
             updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
             PRIMARY KEY (user_id, project_id)
           )" . $tail);
    sec_q("CREATE TABLE IF NOT EXISTS plan_paint (
             user_id INT NOT NULL,
             project_id INT NOT NULL,
             day DATE NOT NULL,
             PRIMARY KEY (user_id, project_id, day),
             KEY idx_day (user_id, day)
           )" . $tail);
    sec_q("CREATE TABLE IF NOT EXISTS plan_days (
             user_id INT NOT NULL,
             day DATE NOT NULL,
             project_id INT NOT NULL,
             kind VARCHAR(8) NOT NULL DEFAULT 'study',
             minutes INT NOT NULL DEFAULT 0,
             source VARCHAR(8) NOT NULL DEFAULT 'auto',
             PRIMARY KEY (user_id, day, project_id, kind),
             KEY idx_proj (user_id, project_id)
           )" . $tail);
    sec_q("CREATE TABLE IF NOT EXISTS plan_settings (
             user_id INT NOT NULL,
             weekday_min INT NULL,
             weekend_min INT NULL,
             rest_dow TINYINT NOT NULL DEFAULT 0,
             buffer_days TINYINT NOT NULL DEFAULT 0,
             floor_min SMALLINT NOT NULL DEFAULT 15,
             max_subjects TINYINT NOT NULL DEFAULT 3,
             reviews TINYINT(1) NOT NULL DEFAULT 0,
             overrides TEXT NULL,
             updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
             PRIMARY KEY (user_id)
           )" . $tail);
    sec_q("CREATE TABLE IF NOT EXISTS plan_templates (
             id INT UNSIGNED NOT NULL AUTO_INCREMENT,
             user_id INT NOT NULL,
             name VARCHAR(80) NOT NULL,
             body TEXT NOT NULL,
             created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
             PRIMARY KEY (id),
             KEY idx_user (user_id)
           )" . $tail);
}
pn_tabelle();

/* ---------------------------------------------------------------------
   Date: tutto passa da stringhe YYYY-MM-DD, così un cambio d'ora non
   sposta mai un giorno (si somma sempre a mezzogiorno).
   --------------------------------------------------------------------- */
function pn_oggi(): string { return date('Y-m-d'); }
function pn_piu(string $d, int $n): string { return date('Y-m-d', strtotime($d . ' 12:00:00 ' . ($n >= 0 ? '+' : '') . $n . ' day')); }
function pn_dow(string $d): int { return (int)date('N', strtotime($d . ' 12:00:00')); }   // 1 = lunedì … 7 = domenica
function pn_lunedi(string $d): string { return pn_piu($d, -(pn_dow($d) - 1)); }
function pn_diff(string $a, string $b): int { return (int)round((strtotime($b . ' 12:00:00') - strtotime($a . ' 12:00:00')) / 86400); }

/* ---------------------------------------------------------------------
   Impostazioni + ritmo misurato.
   L'utente non deve dire quante ore libere ha: il sito le ricava dai
   pomodori degli ultimi 60 giorni (media nei giorni in cui ha lavorato,
   feriali e festivi a parte) e lui corregge solo se sbaglia.
   --------------------------------------------------------------------- */
function pn_ritmo_misurato(int $uid): array {
    $righe = sec_all("SELECT DATE(start_time) AS g, SUM(COALESCE(duration_seconds,0)) / 60 AS m
                      FROM pomodoro_sessions
                      WHERE user_id = ? AND start_time >= DATE_SUB(CURDATE(), INTERVAL 60 DAY)
                        AND start_time < CURDATE()
                      GROUP BY DATE(start_time)", [$uid], 'i');
    $wd = []; $we = [];
    foreach ($righe as $r) {
        $m = (float)$r['m'];
        if ($m < 10) continue;
        if (pn_dow((string)$r['g']) >= 6) $we[] = $m; else $wd[] = $m;
    }
    $avg = function (array $a, int $def): int {
        if (count($a) < 4) return $def;          // pochi dati: meglio un valore prudente che uno finto
        return (int)min(960, round(array_sum($a) / count($a) / 5) * 5);   // un cronometro dimenticato acceso non fa una giornata di 40 ore
    };
    return ['weekday' => $avg($wd, 120), 'weekend' => $avg($we, 120), 'days' => count($wd) + count($we),
            'enough' => (count($wd) + count($we)) >= 8];
}

/* I giorni evidenziati che valgono per un progetto: i suoi; se non ne ha, quelli del primo antenato che ne ha, tolti i
   giorni che sono li' perche' li ha evidenziati un altro dei suoi figli (evidenziare un figlio evidenzia anche i padri).
   null = nessuno ha evidenziato niente. */
function pn_dipinti_di(array $p, array $dipinti, int $id): ?array {
    if (!empty($dipinti[$id])) return $dipinti[$id];
    for ($a = $p[$id]['parent'] ?? null, $guard = 0; $a !== null && isset($p[$a]) && $guard++ < 30; $a = $p[$a]['parent']) {
        if (empty($dipinti[$a])) continue;
        $d = $dipinti[$a];
        foreach ($p[$a]['kids'] as $k) foreach ($dipinti[$k] ?? [] as $g => $_) unset($d[$g]);
        return $d;
    }
    return null;
}

function pn_impostazioni(int $uid): array {
    $r = sec_one("SELECT * FROM plan_settings WHERE user_id = ?", [$uid], 'i');
    $mis = pn_ritmo_misurato($uid);
    $ov = [];
    if ($r && !empty($r['overrides'])) {
        $j = json_decode((string)$r['overrides'], true);
        if (is_array($j)) foreach ($j as $d => $m) if (sec_date($d) && is_numeric($m)) $ov[$d] = max(0, min(1440, (int)$m));
    }
    $wd = ($r && $r['weekday_min'] !== null) ? (int)$r['weekday_min'] : null;
    $we = ($r && $r['weekend_min'] !== null) ? (int)$r['weekend_min'] : null;
    return [
        'weekday_min' => $wd, 'weekend_min' => $we,
        'weekday_eff' => $wd ?? $mis['weekday'], 'weekend_eff' => $we ?? $mis['weekend'],
        'rest_dow'    => $r ? (int)$r['rest_dow'] : 0,
        'buffer_days' => $r ? (int)$r['buffer_days'] : 0,
        'floor_min'   => $r ? (int)$r['floor_min'] : 15,
        'max_subjects'=> $r ? (int)$r['max_subjects'] : 3,
        'reviews'     => $r ? (int)$r['reviews'] === 1 : false,
        'overrides'   => $ov,
        'times'       => pt_pulisci($r['week_time'] ?? null),
        'measured'    => $mis,
    ];
}

/* Minuti già presi dal planner (lezioni, visite…) per ogni giorno: tolti
   dal tempo libero. Si contano solo gli eventi veri, con orario, e quelli
   di tutto il giorno marcati importanti. Gli eventi che sono già blocchi di
   studio (hanno un progetto) non si contano due volte. */
function pn_occupato(int $uid, string $da, string $a): array {
    $out = [];
    $righe = sec_all("SELECT event_date, is_all_day, importance,
                             TIME_TO_SEC(TIMEDIFF(end_time, start_time)) / 60 AS m
                      FROM planner_events
                      WHERE user_id = ? AND event_date BETWEEN ? AND ?
                        AND rrule IS NULL AND COALESCE(is_cancelled,0) = 0
                        AND item_type = 'event' AND project_id IS NULL AND COALESCE(is_completed,0) = 0",
                     [$uid, $da, $a], 'iss');
    foreach ($righe as $r) {
        $g = (string)$r['event_date'];
        if ((int)$r['is_all_day'] === 1) $m = ($r['importance'] === 'normal') ? 0 : ($r['importance'] === 'high' ? 120 : 240);
        else $m = max(0, min(600, (float)$r['m']));
        $out[$g] = ($out[$g] ?? 0) + (int)round($m);
    }
    return $out;
}

/* Capienza di un giorno: base (feriale/festivo) o valore messo a mano per
   quella data, zero nel giorno di riposo, meno ciò che è già occupato. */
function pn_capienza(string $g, array $imp, array $occ, bool $dipinto = false): int {
    if (isset($imp['overrides'][$g])) return (int)$imp['overrides'][$g];
    $t = pt_minuti($imp['times'], $g, $dipinto);
    if ($t !== null) return max(0, $t - ($occ[$g] ?? 0));
    $base = pn_dow($g) >= 6 ? $imp['weekend_eff'] : $imp['weekday_eff'];
    if ($imp['rest_dow'] > 0 && pn_dow($g) === $imp['rest_dow'] && !$dipinto) return 0;
    return max(0, $base - ($occ[$g] ?? 0));
}

/* Un giorno di riposo: zero minuti messi apposta per quella data (l'evidenziatore Riposo). Non si mette niente: ne' le ore dei
   progetti, ne' quello che si ripete, ne' i blocchi messi a mano, che tornano se il riposo si toglie. */
function pn_riposo(string $g, array $imp): bool { return ($imp['overrides'][$g] ?? null) === 0; }

/* ---------------------------------------------------------------------
   L'albero dei progetti dell'utente e i suoi obiettivi.
   --------------------------------------------------------------------- */
function pn_progetti(int $uid): array {
    $p = [];
    foreach (sec_all("SELECT id, parent_id, name, color, status, study_pomodori_stimati, custom_order, due_date, target_date
                      FROM projects WHERE user_id = ? ORDER BY custom_order ASC, id ASC", [$uid], 'i') as $r) {
        $p[(int)$r['id']] = [
            'id' => (int)$r['id'], 'parent' => $r['parent_id'] === null ? null : (int)$r['parent_id'],
            'name' => (string)$r['name'], 'color' => (string)$r['color'], 'status' => (string)$r['status'],
            'pom' => $r['study_pomodori_stimati'] === null ? null : (int)$r['study_pomodori_stimati'],
            'due' => $r['due_date'] ?: null, 'target' => $r['target_date'] ?: null,
            'kids' => [],
        ];
    }
    foreach ($p as $id => $n) if ($n['parent'] !== null && isset($p[$n['parent']])) $p[$n['parent']]['kids'][] = $id;
    return $p;
}

function pn_obiettivi(int $uid): array {
    $g = [];
    foreach (sec_all("SELECT * FROM plan_goals WHERE user_id = ?", [$uid], 'i') as $r) {
        $g[(int)$r['project_id']] = [
            'active' => (int)$r['active'] === 1, 'minutes' => (int)$r['minutes'], 'locked' => (int)$r['locked'] === 1,
            'kind' => (string)$r['kind'], 'priority' => (string)$r['priority'],
            'start' => $r['start_date'], 'deadline' => $r['deadline'], 'since' => $r['since'],
            'items' => $r['items'] === null ? null : (int)$r['items'],
            'unit_minutes' => $r['unit_minutes'] === null ? null : (int)$r['unit_minutes'],
            'week' => pr_leggi_settimana($r['week_minutes'] ?? null), 'until' => $r['repeat_until'] ?? null, 'skip' => $r['repeat_skip'] ?? null,
        ];
    }
    return $g;
}

function pn_sottoalbero(array $p, int $root): array {
    $out = []; $pila = [$root];
    while ($pila) {
        $id = array_pop($pila);
        if (!isset($p[$id]) || isset($out[$id])) continue;
        $out[$id] = true;
        foreach ($p[$id]['kids'] as $k) $pila[] = $k;
    }
    return array_keys($out);
}

function pn_radice(array $p, int $id): int {
    $guard = 0;
    while (isset($p[$id]) && $p[$id]['parent'] !== null && isset($p[$p[$id]['parent']]) && $guard++ < 30) $id = $p[$id]['parent'];
    return $id;
}

/* Una proprietà non scritta sul figlio (scadenza, inizio) si eredita dal
   primo antenato che la ha: se l'esame è il 12 gennaio, lo sono anche i
   suoi argomenti. */
function pn_eredita(array $p, array $g, int $id, string $campo) {
    $guard = 0;
    while ($id && $guard++ < 30) {
        if (isset($g[$id]) && !empty($g[$id][$campo])) return $g[$id][$campo];
        $id = $p[$id]['parent'] ?? 0;
        if ($id === null) break;
    }
    return null;
}

/* La data entro cui finire un progetto: la sua o la prima salendo. Quella messa nel piano vince; se no la scadenza o la data
   obiettivo del progetto, se non sono gia' passate. Un «ogni giorno» ha una fine, non una scadenza. */
function pn_scadenza(array $p, array $g, int $id, string $oggi): ?string {
    for ($guard = 0; $id && isset($p[$id]) && $guard++ < 30; $id = (int)$p[$id]['parent']) {
        if (!empty($g[$id]['deadline']) && $g[$id]['kind'] !== 'daily') return $g[$id]['deadline'];
        foreach (['due', 'target'] as $c) if (!empty($p[$id][$c]) && $p[$id][$c] >= $oggi) return $p[$id][$c];
    }
    return null;
}

/* Minuti fatti (pomodori) per progetto e giorno, da una data in poi. */
function pn_fatto(int $uid, string $da): array {
    $out = [];
    foreach (sec_all("SELECT project_id, DATE(start_time) AS g, SUM(COALESCE(duration_seconds,0)) / 60 AS m
                      FROM pomodoro_sessions
                      WHERE user_id = ? AND project_id IS NOT NULL AND start_time >= ?
                      GROUP BY project_id, DATE(start_time)", [$uid, $da . ' 00:00:00'], 'is') as $r) {
        $out[(int)$r['project_id']][(string)$r['g']] = (int)round((float)$r['m']);
    }
    return $out;
}

function pn_fatto_nodo(array $p, array $fatto, int $id, ?string $dal): int {
    $tot = 0;
    foreach (pn_sottoalbero($p, $id) as $x) {
        foreach ($fatto[$x] ?? [] as $g => $m) if ($dal === null || $g >= $dal) $tot += $m;
    }
    return $tot;
}

/* ---------------------------------------------------------------------
   Il pianificatore.
   Per ogni «unità» (un progetto con tempo e senza figli che ne abbiano) si
   conta quanto resta e in quanti giorni utili. Ogni giorno si dà a ciascuna
   la sua parte di quello che resta diviso i giorni che restano; se la
   giornata è piena vincono prima le cose «da fare», poi le «dovrebbe», poi
   le «se avanza». Quello che non entra non si perde: il giorno dopo resta
   più da fare, quindi l'urgenza cresce da sola. Sotto la soglia minima
   (15 min) la parte si accumula e si dà a giorni alterni, perché 5 minuti
   di inglese non servono a nessuno.
   --------------------------------------------------------------------- */
/* $soloDipinti: le ore vanno solo sui giorni evidenziati (il calendario: si evidenzia, le ore si dividono da sole). Senza,
   chi non ha giorni evidenziati prende tutti quelli fino alla sua data: e' «evidenzia per me», che propone i giorni.
   $liberi: i progetti che per questo conto non hanno giorni evidenziati (per proporne altri).
   $perGiorni: chi ha giorni evidenziati non ha ore sue (pn_con_giorni); quei giorni li riempie pn_riempi.
   Il conto e' quello di stamattina: quello che si studia oggi non cambia i minuti di oggi. */
function pn_pianifica(int $uid, int $radice, array $imp, bool $soloDipinti = false, array $liberi = [], bool $perGiorni = false): array {
    $oggi = pn_oggi();
    $p = pn_progetti($uid);
    $g = pn_obiettivi($uid);
    $dipinti = pn_dipinti($uid);     // [progetto] => [giorno => true], solo da oggi in poi
    if ($perGiorni) $g = pn_con_giorni($g, $dipinti);
    $ambito = $radice > 0 ? pn_sottoalbero($p, $radice) : array_keys($p);
    $inAmbito = array_flip($ambito);

    /* le unità */
    $unita = [];
    $giornalieri = [];           // [progetto] => obiettivo, quello che si ripete (kind=daily o con una settimana)
    foreach ($ambito as $id) {
        $o = $g[$id] ?? null;
        if (!$o || !$o['active'] || ($o['minutes'] <= 0 && !$o['week'])) continue;
        if (($p[$id]['status'] ?? '') === 'completed') continue;
        // un antenato spento o completato spegne tutto il ramo
        $ok = true; $a = $p[$id]['parent']; $guard = 0;
        while ($a !== null && isset($p[$a]) && $guard++ < 30) {
            if (isset($g[$a]) && !$g[$a]['active'] && $g[$a]['minutes'] > 0) { $ok = false; break; }
            if (($p[$a]['status'] ?? '') === 'completed') { $ok = false; break; }
            $a = $p[$a]['parent'];
        }
        if (!$ok) continue;
        /* «ogni giorno»: i minuti sono PER GIORNO e non si dividono né si
           accumulano (un podcast da 10 minuti ogni giorno). Non entra nel
           calcolo del bisogno: si appoggia prima, sui giorni, e toglie la
           sua parte alla capienza degli altri. Un progetto con le sue ore può
           anche ripetersi: quei minuti si mettono prima e contano nelle ore. */
        if ($o['kind'] === 'daily' || $o['week']) $giornalieri[$id] = $o;
        if ($o['kind'] === 'daily' || $o['minutes'] <= 0) continue;
        // se i figli hanno il loro tempo, al padre resta quello che non ha dato a loro (si conta sotto)
        $unita[$id] = $o;
    }

    $fatto = pn_fatto($uid, '2000-01-01');
    foreach ($fatto as $id => $gg) unset($fatto[$id][$oggi]);
    $manuali = [];     // [giorno][progetto] => minuti messi a mano, da oggi in poi
    foreach (sec_all("SELECT day, project_id, minutes FROM plan_days WHERE user_id = ? AND source = 'manual' AND kind = 'study' AND day >= ?",
                     [$uid, $oggi], 'is') as $r) if (!pn_riposo((string)$r['day'], $imp)) $manuali[(string)$r['day']][(int)$r['project_id']] = (int)$r['minutes'];

    $info = [];
    /* chi non ha una data ha tempo fino a qui: il giorno scelto nella finestra dell'inchiostro, o l'ultima data in gioco, o la
       fine del mese prossimo (la stessa regola di pn_calendario) */
    $scelto = $imp['times']['until'] !== null && $imp['times']['until'] >= $oggi ? $imp['times']['until'] : null;
    $orizzonteFine = null;
    foreach ($unita as $id => $o) {
        $scad = pn_scadenza($p, $g, $id, $oggi);
        $ini  = pn_eredita($p, $g, $id, 'start');
        $dip = in_array($id, $liberi, true) ? null : pn_dipinti_di($p, $dipinti, $id);
        $info[$id] = ['resta' => 0, 'scad' => $scad, 'ini' => $ini, 'dip' => $dip, 'carry' => 0.0, 'tot' => 0,
                      'kind' => $o['kind'], 'prio' => $o['priority'], 'root' => pn_radice($p, $id)];
        if ($scad && ($orizzonteFine === null || $scad > $orizzonteFine)) $orizzonteFine = $scad;
        if ($dip) $orizzonteFine = max($orizzonteFine ?? $oggi, (string)max(array_keys($dip)));   // anche dopo l'ultima scadenza
    }
    $fino = $scelto ?? $orizzonteFine ?? date('Y-m-t', strtotime(date('Y-m-01') . ' 12:00:00 +1 month'));
    $orizzonteFine = max($orizzonteFine ?? $fino, $fino, $oggi);
    if (pn_diff($oggi, $orizzonteFine) > 400) $orizzonteFine = pn_piu($oggi, 400);

    $occ = pn_occupato($uid, $oggi, $orizzonteFine);
    $giorni = [];
    for ($d = $oggi; $d <= $orizzonteFine; $d = pn_piu($d, 1)) $giorni[] = $d;

    /* capienza di ogni giorno, calcolata una volta: un giorno dipinto da
       qualcuno vale anche se è il giorno di riposo, e i blocchi messi a
       mano si tolgono subito */
    $capGiorno = [];
    foreach ($giorni as $d) {
        $dip = false;
        foreach ($info as $u) if ($u['dip'] !== null && !empty($u['dip'][$d])) { $dip = true; break; }
        $c = pn_capienza($d, $imp, $occ, $dip);
        foreach ($manuali[$d] ?? [] as $m) $c = max(0, $c - $m);
        $capGiorno[$d] = $c;
    }

    /* le attività «ogni giorno»: i loro minuti si mettono per primi, ogni giorno
       con posto, dentro le loro date (e sui giorni dipinti, se ce ne sono).
       Tolgono tempo alla capienza degli altri, perché ci sono comunque. */
    $senza = array_flip($imp['times']['r']);     // i giorni in cui riposa solo quello che si ripete
    $righeGiornaliere = []; $giaMessi = [];      // [progetto] => minuti messi dalla ripetizione
    foreach ($giornalieri as $id => $o) {
        $ini = pn_eredita($p, $g, $id, 'start');
        $scad = pn_eredita($p, $g, $id, 'deadline');
        // con una settimana scelta i giorni li dice lei: gli evidenziati e il giorno di riposo non la fermano
        $dip = $o['week'] ? null : pn_dipinti_di($p, $dipinti, $id);
        foreach ($giorni as $d) {
            if ($ini && $d < $ini) continue;
            if ($scad && $d > $scad) continue;
            if (pn_riposo($d, $imp) || isset($senza[$d])) continue;
            if (($o['until'] && $d > $o['until']) || $o['skip'] === $d) continue;
            if (isset($manuali[$d][$id])) continue;   // un blocco messo a mano vince
            if ($o['week']) $m = $o['week'][(int)date('N', strtotime($d)) - 1];
            else {
                if ($dip !== null && empty($dip[$d])) continue;
                if ($capGiorno[$d] <= 0) continue;
                $m = min((int)$o['minutes'], (int)$capGiorno[$d]);
            }
            if ($m <= 0) continue;
            $righeGiornaliere[$d][$id]['study'] = $m;
            if (isset($info[$id])) $info[$id]['fisso'][$d] = $m;
            $capGiorno[$d] = max(0, $capGiorno[$d] - $m);
            $giaMessi[$id] = ($giaMessi[$id] ?? 0) + $m;
        }
    }

    /* quanto resta, dalle foglie in su: a un padre resta quello che non ha dato ai figli. I blocchi messi a mano e le
       ripetizioni del ramo sono gia' al loro posto, quindi si tolgono. */
    foreach ($manuali as $pm) foreach ($pm as $id => $m) $giaMessi[$id] = ($giaMessi[$id] ?? 0) + $m;
    $conta = function (int $id, int $giro) use (&$conta, $p, $unita, $fatto, $giaMessi, &$info): array {   // [resta, gia' messi]
        $figli = 0; $messi = $giaMessi[$id] ?? 0;
        if ($giro < 40) foreach ($p[$id]['kids'] as $k) { [$x, $y] = $conta($k, $giro + 1); $figli += $x; $messi += $y; }
        if (!isset($unita[$id])) return [$figli, $messi];
        $suo = max(0, $unita[$id]['minutes'] - pn_fatto_nodo($p, $fatto, $id, $unita[$id]['since'] ?: null) - $messi);
        $info[$id]['resta'] = $info[$id]['tot'] = max(0, $suo - $figli);
        return [max($suo, $figli), $messi];
    };
    foreach ($ambito as $id) if ($p[$id]['parent'] === null || !isset($inAmbito[$p[$id]['parent']])) $conta($id, 0);

    /* i giorni utili di ogni unità: dentro le sue date, sui giorni dipinti
       se ce ne sono, e solo dove c'è posto */
    foreach ($info as $id => &$u) {
        $fineStudio = $u['scad'] ? pn_piu($u['scad'], -1) : ($u['dip'] !== null ? $orizzonteFine : $fino);     // il giorno dell'esame non si studia
        $inizio = ($u['ini'] && $u['ini'] > $oggi) ? $u['ini'] : $oggi;
        $u['utili'] = [];
        foreach ($giorni as $d) {
            if ($d < $inizio || $d > $fineStudio || $capGiorno[$d] <= 0 || isset($manuali[$d][$id])) continue;   // un giorno deciso a mano resta com'e': il resto va sugli altri
            if ($u['dip'] !== null && empty($u['dip'][$d])) continue;
            $u['utili'][] = $d;
        }
        if ($soloDipinti && $u['dip'] === null) $u['utili'] = [];
        // evidenziatore tutto nel passato o fuori scadenza: per proporre i giorni lo si ignora
        if (!$soloDipinti && !$u['utili'] && $u['dip'] !== null) {
            $u['dip'] = null;
            foreach ($giorni as $d) if ($d >= $inizio && $d <= $fineStudio && $capGiorno[$d] > 0 && !isset($manuali[$d][$id])) $u['utili'][] = $d;
        }
        $u['rimasti'] = count($u['utili']);
        $u['idx'] = array_flip($u['utili']);
    }
    unset($u);

    $rango = ['must' => 0, 'should' => 1, 'nice' => 2];
    $peso = ['must' => 3, 'should' => 2, 'nice' => 1];
    $ultimoGiorno = [];
    $righe = $righeGiornaliere;  // [giorno][progetto][kind] => minuti (si parte dalle attività «ogni giorno»)
    $avanza = $capGiorno;        // [giorno] => minuti ancora liberi
    /* Quanto è piena la strada: bisogno totale diviso tempo totale. Se è
       comoda, ogni giorno prende solo la sua parte e resta tempo libero. Se è
       stretta, il tempo che avanza si usa per portarsi avanti, altrimenti il
       lavoro si ammucchia in fondo e ci si accorge troppo tardi. */
    $totBisogno = 0; foreach ($info as $u) $totBisogno += $u['resta'];
    $totTempo = 0; foreach ($capGiorno as $c) $totTempo += $c;
    $tensione = $totTempo > 0 ? $totBisogno / $totTempo : 9.0;
    $mira = $tensione > 0.6 ? min(1.0, $tensione + 0.12) : 0.0;     // quota del tempo del giorno da riempire
    $soglia = max(5, $imp['floor_min']);
    $maxSogg = max(1, $imp['max_subjects']);

    foreach ($giorni as $d) {
        $cap = $capGiorno[$d];
        if ($cap <= 0) continue;
        /* chi ha qualcosa da fare oggi */
        $cand = [];
        foreach ($info as $id => &$u) {
            if (!isset($u['idx'][$d]) || $u['resta'] <= 0) continue;
            $need = $u['resta'] / max(1, $u['rimasti']);
            $cand[] = ['id' => $id, 'need' => $need, 'rango' => $rango[$u['prio']] ?? 1,
                       'urg' => $need / max(1, $cap)];
            $u['rimasti']--;
        }
        unset($u);
        if (!$cand) continue;
        /* chi viene scelto oggi: il bisogno pesato per priorità, più un po' per
           ogni giorno che la cosa aspetta, così una «se avanza» non resta
           ferma per sempre dietro agli esami */
        foreach ($cand as &$c) {
            $ult = $ultimoGiorno[$c['id']] ?? null;
            $eta = $ult === null ? 7 : min(14, pn_diff($ult, $d));
            $c['score'] = $c['need'] * $peso[$info[$c['id']]['prio']] * (1 + $eta / 7);
        }
        unset($c);
        usort($cand, function ($a, $b) { return $b['score'] <=> $a['score']; });
        /* sotto la soglia: la parte si accumula e si dà a giorni alterni */
        $scelti = [];
        foreach ($cand as $c) {
            $u = &$info[$c['id']];
            $nec = $c['need'] + $u['carry'];
            $ultimo = ($u['rimasti'] <= 0);                  // oggi è l'ultimo giorno utile: si dà tutto
            if ($nec < $soglia && !$ultimo) { $u['carry'] = $nec; unset($u); continue; }
            $u['carry'] = 0.0;
            $c['need'] = $ultimo ? $u['resta'] : $nec;
            $scelti[] = $c;
            unset($u);
        }
        /* «al massimo N cose al giorno» vale quando la giornata è piena. Se i
           primi N bastano a riempire meno dell'85% del tempo, se ne aggiungono
           altri: lasciare ore libere oggi vorrebbe dire dover recuperare domani. */
        $presi = []; $somma = 0;
        foreach ($scelti as $c) {
            if (!$soloDipinti && count($presi) >= $maxSogg && $somma >= $cap * 0.85) break;   // chi evidenzia l'ha gia' deciso
            $presi[] = $c; $somma += $c['need'];
        }
        $scelti = $presi;
        /* il tempo del giorno si divide in proporzione al bisogno pesato:
           nessuno resta a zero, chi pesa di più ha di più, e chi ha bisogno
           di meno della sua parte prende solo quello che gli serve (il resto
           passa agli altri) */
        $libero = $cap;
        $dare = [];
        $attivi = $scelti;
        for ($giro = 0; $giro < 8 && $attivi; $giro++) {
            $sw = 0; foreach ($attivi as $c) $sw += $c['need'] * $peso[$info[$c['id']]['prio']];
            if ($sw <= 0) break;
            $piccoli = []; $resto = [];
            foreach ($attivi as $c) {
                $quota = $libero * ($c['need'] * $peso[$info[$c['id']]['prio']]) / $sw;
                if ($quota >= $c['need']) $piccoli[] = $c; else $resto[] = $c;
            }
            if (!$piccoli) {
                foreach ($attivi as $c) $dare[$c['id']] = $libero * ($c['need'] * $peso[$info[$c['id']]['prio']]) / $sw;
                $attivi = [];
                break;
            }
            foreach ($piccoli as $c) { $dare[$c['id']] = $c['need']; $libero -= $c['need']; }
            $attivi = $resto;
        }
        $libero = $cap;
        foreach ($scelti as $c) {
            $x = $dare[$c['id']] ?? 0;
            $m = (int)(round($x / 5) * 5);
            if ($m <= 0 && $x >= 1) $m = 5;
            $u = &$info[$c['id']];
            $m = min($m, $u['resta'], $libero);
            if ($u['resta'] - $m > 0 && $u['resta'] - $m < 10 && $libero - $m >= $u['resta'] - $m) $m = $u['resta'];   // niente avanzi da 5 minuti
            if ($m > 0) {
                $righe[$d][$c['id']]['study'] = ($righe[$d][$c['id']]['study'] ?? 0) + $m;
                $u['resta'] -= $m;
                $libero -= $m;
                $ultimoGiorno[$c['id']] = $d;
            }
            unset($u);
        }
        /* portarsi avanti: solo con la strada stretta, e solo sulle cose già in programma oggi */
        if ($mira > 0 && !empty($righe[$d])) {
            $usato = $cap - $libero;
            $stanza = min($libero, (int)round($cap * $mira) - $usato);
            if ($stanza >= 15) {
                $pool = []; $sw = 0;
                foreach ($righe[$d] as $pid => $kk) {
                    if (!isset($kk['study']) || ($info[$pid]['resta'] ?? 0) <= 0) continue;
                    $w = $info[$pid]['resta'] * $peso[$info[$pid]['prio']];
                    $pool[$pid] = $w; $sw += $w;
                }
                foreach ($pool as $pid => $w) {
                    $m = (int)(round(($stanza * $w / $sw) / 5) * 5);
                    $m = min($m, $info[$pid]['resta'], $libero);
                    if ($m < 10) continue;
                    $righe[$d][$pid]['study'] += $m;
                    $info[$pid]['resta'] -= $m;
                    $libero -= $m;
                }
            }
        }
        $avanza[$d] = $libero;
    }
    pn_incastra($righe, $avanza, $info);

    /* cosa non è entrato: il «deficit» di ogni unità */
    $deficit = [];
    foreach ($info as $id => $u) if ($u['resta'] > 0) $deficit[$id] = $u['resta'];

    return ['righe' => $righe, 'deficit' => $deficit, 'info' => $info, 'giorni' => $giorni,
            'occ' => $occ, 'p' => $p, 'g' => $g, 'fine' => $orizzonteFine,
            // le attività «ogni giorno» non stanno in info, ma sono lavoro da pianificare: contano
            'n_giornalieri' => count($giornalieri)];
}

/* L'incastro: dividendo giorno per giorno puo' restare corto chi ha pochi giorni, mentre chi ne ha tanti gli occupa i suoi.
   Per chi e' rimasto corto si cerca una catena di spostamenti (A lascia il lunedi' a B perche' ha posto il giovedi', ...)
   finche' ce n'e' una: alla fine «non ci sta» si dice solo quando e' vero. Se manca ancora tempo, chi viene prima
   (must, should, nice) lo prende a chi viene dopo. */
function pn_incastra(array &$righe, array &$avanza, array &$info): void {
    $rango = ['must' => 0, 'should' => 1, 'nice' => 2];
    $corti = [];
    foreach ($info as $id => $u) if ($u['resta'] > 0 && $u['utili']) $corti[] = $id;
    $ordine = [];
    for ($r = 0; $r < 3; $r++) foreach ($info as $id => $u) if ($u['utili'] && ($rango[$u['prio']] ?? 1) === $r) $ordine[] = $id;
    if (!$corti) return;
    $su = [];            // [giorno][progetto] => minuti che si possono spostare (non i blocchi a mano, non le ripetizioni)
    foreach ($info as $id => $u) foreach ($u['utili'] as $d) {
        $m = ($righe[$d][$id]['study'] ?? 0) - ($u['fisso'][$d] ?? 0);
        if ($m > 0) $su[$d][$id] = $m;
    }
    $metti = function (string $d, int $id, int $m) use (&$righe, &$su): void {
        $x = ($righe[$d][$id]['study'] ?? 0) + $m;
        if ($x > 0) $righe[$d][$id]['study'] = $x; else unset($righe[$d][$id]);
        $su[$d][$id] = ($su[$d][$id] ?? 0) + $m;
        if ($su[$d][$id] <= 0) unset($su[$d][$id]);
    };
    foreach ($ordine as $id) {
        for ($giro = 0; $giro < 400 && $info[$id]['resta'] > 0; $giro++) {
            /* in largo, dai suoi giorni: il primo giro in cui si trova posto e' la catena piu' corta */
            $da = []; $coda = []; $visti = []; $meta = null; $piu = 4;
            foreach ($info[$id]['utili'] as $d) { $da[$d] = [null, $id]; $coda[] = $d; if ($avanza[$d] > $piu) { $piu = $avanza[$d]; $meta = $d; } }
            $visti[$id] = true;
            for ($i = 0; $meta === null && $i < count($coda); $i++) {
                $d = $coda[$i];
                foreach ($su[$d] ?? [] as $v => $m) {
                    if (isset($visti[$v]) || $m < 5) continue;
                    $visti[$v] = true;
                    foreach ($info[$v]['utili'] as $e) {
                        if (isset($da[$e])) continue;
                        $da[$e] = [$d, $v]; $coda[] = $e;
                        if ($avanza[$e] > $piu) { $piu = $avanza[$e]; $meta = $e; }
                    }
                    if ($meta !== null) break;
                }
            }
            if ($meta === null) break;
            $m = min($info[$id]['resta'], $avanza[$meta]);
            for ($d = $meta; $da[$d][0] !== null; $d = $da[$d][0]) $m = min($m, $su[$da[$d][0]][$da[$d][1]]);
            if ($m >= 5) $m -= $m % 5;
            $avanza[$meta] -= $m;
            for ($d = $meta; $da[$d][0] !== null; $d = $da[$d][0]) { $metti($d, $da[$d][1], $m); $metti($da[$d][0], $da[$d][1], -$m); }
            $metti($d, $id, $m);
            $info[$id]['resta'] -= $m;
        }
        /* chi viene dopo gli lascia il posto */
        if ($info[$id]['resta'] <= 0) continue;
        $mio = $rango[$info[$id]['prio']] ?? 1;
        foreach ($info[$id]['utili'] as $d) {
            foreach ($su[$d] ?? [] as $v => $m) {
                if ($info[$id]['resta'] <= 0) break 2;
                if (($rango[$info[$v]['prio']] ?? 1) <= $mio) continue;
                $m = min($m, $info[$id]['resta']);
                $metti($d, $v, -$m); $metti($d, $id, $m);
                $info[$v]['resta'] += $m; $info[$id]['resta'] -= $m;
            }
        }
    }
    /* le briciole sotto il quarto d'ora vanno in un altro giorno dello stesso progetto che ha ancora posto */
    foreach ($su as $d => $per) foreach ($per as $id => $m) {
        if ($m >= 15) continue;
        foreach ($info[$id]['utili'] as $e) {
            if ($e === $d || $avanza[$e] < $m || ($su[$e][$id] ?? 0) < 15) continue;
            $metti($e, $id, $m); $metti($d, $id, -$m);
            $avanza[$e] -= $m; $avanza[$d] += $m;
            break;
        }
    }
}

/* ---------------------------------------------------------------------
   IL CALENDARIO: si evidenziano i giorni, le ore si dividono da sole.
   pn_ridistribuisci rifa' il conto e scrive in plan_days solo quello che
   cambia; si chiama dopo ogni modifica e quando si apre il calendario
   (ogni mattina quello che ieri non e' stato fatto va sui giorni dopo).
   --------------------------------------------------------------------- */
/* Gli avanzi della vecchia pagina Piano, che segnava mesi interi su un sotto-progetto senza segnare chi lo contiene: il calendario
   nuovo segna sempre anche i padri, quindi un giorno senza il padre non l'ha evidenziato nessuno e si toglie. Solo in questi giorni:
   dopo, un progetto spostato sotto un altro deve tenersi i suoi. */
function pn_togli_avanzi(int $uid, array $p): void {
    if (pn_oggi() > '2026-12-31') return;
    $dip = []; foreach (sec_all("SELECT project_id, day FROM plan_paint WHERE user_id = ?", [$uid], 'i') as $r) $dip[(int)$r['project_id']][(string)$r['day']] = true;
    foreach ($dip as $id => $gg) foreach ($gg as $d => $_)
        for ($a = $p[$id]['parent'] ?? null, $n = 0; $a !== null && isset($p[$a]) && $p[$a]['status'] !== 'completed' && $n++ < 30;   // un padre finito non e' sul calendario: li' suo figlio sta da solo
             $a = $p[$a]['parent'])
            if (empty($dip[$a][$d])) {
                sec_q("DELETE FROM plan_paint WHERE user_id = ? AND project_id = ? AND day = ?", [$uid, $id, $d], 'iis');
                sec_q("DELETE FROM plan_days WHERE user_id = ? AND day = ? AND project_id = ? AND day >= ?", [$uid, $d, $id, pn_oggi()], 'isis');
                break;
            }
}
/* Chi ha giorni evidenziati da oggi in poi prende il tempo di quei giorni, tutto: le ore date a mano non si guardano (restano scritte: senza
   giorni contano di nuovo). Come `byDays` nell'app. */
function pn_con_giorni(array $g, array $dipinti): array {
    foreach ($g as $id => $o) if ($o['kind'] !== 'daily' && !empty($dipinti[$id])) $g[$id]['minutes'] = 0;
    return $g;
}
/* I giorni evidenziati da oggi in poi: [progetto => [giorno => true]] */
function pn_dipinti(int $uid): array {
    $out = []; foreach (sec_all("SELECT project_id, day FROM plan_paint WHERE user_id = ? AND day >= ?", [$uid, pn_oggi()], 'is') as $r) $out[(int)$r['project_id']][(string)$r['day']] = true;
    return $out;
}
/* Il tempo che i giorni evidenziati hanno ancora libero, dato alle parti che li hanno: [[giorno, progetto, minuti]]. E' quello che si vede sul
   calendario, scritto fra i blocchi perche' lo sappiano anche le liste del giorno. Come `fill` nell'app. */
function pn_riempi(int $uid, array $r, array $imp): array {
    $oggi = pn_oggi(); $p = $r['p']; $dipinti = pn_dipinti($uid); $g = pn_con_giorni(pn_obiettivi($uid), $dipinti); $giorni = [];
    foreach ($dipinti as $gg) foreach ($gg as $d => $_) $giorni[$d] = true;
    if (!$giorni) return [];
    ksort($giorni); $occ = pn_occupato($uid, $oggi, (string)array_key_last($giorni)); $quote = pr_quote($uid, $imp['times']['s']); $mano = []; $out = [];
    foreach (sec_all("SELECT day, SUM(minutes) AS m FROM plan_days WHERE user_id = ? AND source = 'manual' AND kind = 'study' AND day >= ? GROUP BY day", [$uid, $oggi], 'is') as $x) $mano[(string)$x['day']] = (int)$x['m'];
    $conOre = fn(int $id) => isset($g[$id]) && $g[$id]['active'] && $g[$id]['kind'] !== 'daily' && $g[$id]['minutes'] > 0;
    foreach ($giorni as $d => $_) {
        if (pn_riposo($d, $imp)) continue;
        $libero = pn_capienza($d, $imp, $occ) - ($mano[$d] ?? 0); foreach ($r['righe'][$d] ?? [] as $k) $libero -= $k['study'] ?? 0;
        if ($libero < 5) continue;
        $dai = pr_dividi($p, array_filter(array_map(fn($gg) => $gg[$d] ?? false, $dipinti)), $quote[$d] ?? [], $conOre, fn(int $id) => (pn_scadenza($p, $g, $id, $oggi) ?? '9999') <= $d);
        foreach ($dai(0, $libero) as $id => $m) if (($m = (int)round($m / 5) * 5) > 0) $out[] = [$d, $id, $m];
    }
    return $out;
}
function pn_ridistribuisci(int $uid): array {
    $oggi = pn_oggi(); $p = pn_progetti($uid); $g = pn_obiettivi($uid);
    pn_togli_avanzi($uid, $p);
    $dipinti = pn_dipinti($uid);
    $ora = [];      // [giorno|progetto|tipo] => [minuti, manual?]
    foreach (sec_all("SELECT day, project_id, kind, minutes, source FROM plan_days WHERE user_id = ? AND day >= ?", [$uid, $oggi], 'is') as $r)
        $ora[$r['day'] . '|' . $r['project_id'] . '|' . $r['kind']] = [(int)$r['minutes'], $r['source'] === 'manual'];
    /* i blocchi del piano di prima (o di un'app di prima), di progetti senza giorni evidenziati: i loro giorni si evidenziano,
       cosi' non si perde niente */
    $segna = [];
    foreach ($ora as $k => [$m, $aMano]) {
        [$d, $id, $tipo] = explode('|', $k); $id = (int)$id;
        if ($aMano || $tipo !== 'study' || !isset($p[$id]) || ($g[$id]['kind'] ?? '') === 'daily' || !empty($g[$id]['week']) || pn_dipinti_di($p, $dipinti, $id) !== null) continue;
        for ($a = $id, $guard = 0; $a !== null && isset($p[$a]) && $guard++ < 30; $a = $p[$a]['parent']) $segna[$a][$d] = true;
    }
    foreach ($segna as $id => $gg) foreach ($gg as $d => $_)
        if (empty($dipinti[$id][$d])) sec_q("INSERT IGNORE INTO plan_paint (user_id, project_id, day) VALUES (?,?,?)", [$uid, $id, $d], 'iis');

    $imp = pn_impostazioni($uid);
    $r = pn_pianifica($uid, 0, $imp, true, [], true);
    $nuovo = [];
    foreach ($r['righe'] as $d => $per) foreach ($per as $id => $k) foreach ($k as $tipo => $m) if ($m > 0) $nuovo["$d|$id|$tipo"] = $m;
    foreach (pn_riempi($uid, $r, $imp) as [$d, $id, $m]) $nuovo["$d|$id|study"] = ($nuovo["$d|$id|study"] ?? 0) + $m;
    global $conn;
    mysqli_begin_transaction($conn);
    try {
        foreach ($ora as $k => [$m, $aMano]) {
            if ($aMano || isset($nuovo[$k])) continue;
            [$d, $id, $tipo] = explode('|', $k);
            sec_q("DELETE FROM plan_days WHERE user_id = ? AND day = ? AND project_id = ? AND kind = ?", [$uid, $d, (int)$id, $tipo], 'isis');
        }
        foreach ($nuovo as $k => $m) {
            if (isset($ora[$k]) && ($ora[$k][1] || $ora[$k][0] === $m)) continue;
            [$d, $id, $tipo] = explode('|', $k);
            sec_q("INSERT INTO plan_days (user_id, day, project_id, kind, minutes, source) VALUES (?,?,?,?,?, 'auto')
                   ON DUPLICATE KEY UPDATE minutes = VALUES(minutes)", [$uid, $d, (int)$id, $tipo, $m], 'isisi');
        }
        mysqli_commit($conn);
    } catch (Throwable $e) { mysqli_rollback($conn); throw $e; }
    return $r;
}

/* Tutto quello che serve a disegnare il calendario fra due giorni. $r = l'ultimo conto di pn_ridistribuisci. */
function pn_calendario(int $uid, string $da, string $a, array $r): array {
    $oggi = pn_oggi(); $p = $r['p']; $suoi = pn_obiettivi($uid); $g = pn_con_giorni($suoi, pn_dipinti($uid)); $imp = pn_impostazioni($uid);
    $fatto = pn_fatto($uid, '2000-01-01');
    $dip = [];
    foreach (sec_all("SELECT project_id, day FROM plan_paint WHERE user_id = ? ORDER BY day", [$uid], 'i') as $x) $dip[(int)$x['project_id']][] = (string)$x['day'];
    /* dove dovresti essere oggi: la parte dei giorni evidenziati gia' passata, pesata col tempo di ogni giorno */
    $dovrei = function (int $id, array $o) use ($p, $g, $imp, $dip, $oggi): ?int {
        $tot = 0; $prima = 0; $fine = pn_scadenza($p, $g, $id, $oggi); $da = $o['since'] ?: null;
        $giorni = array_filter($dip[$id] ?? [], fn($d) => ($da === null || $d >= $da) && ($fine === null || $d <= $fine));
        foreach ($giorni as $d) { $c = pn_capienza($d, $imp, [], true); $tot += $c; if ($d < $oggi) $prima += $c; }
        if ($tot > 0) return (int)round($o['minutes'] * $prima / $tot);
        if (!$da || !$fine || $fine <= $da) return null;
        return (int)round($o['minutes'] * min(1, max(0, pn_diff($da, $oggi) / pn_diff($da, $fine))));
    };
    $nodi = [];
    foreach ($p as $id => $n) {
        if ($n['status'] === 'completed') continue;
        $o = $g[$id] ?? null;
        $ore = $o && $o['active'] && $o['kind'] !== 'daily' ? $o['minutes'] : 0;   // un «ogni giorno» non ha ore sue
        $f = $ore ? pn_fatto_nodo($p, $fatto, $id, $o['since'] ?: null) : 0;
        $corto = 0; foreach (pn_sottoalbero($p, $id) as $x) $corto += $r['deficit'][$x] ?? 0;
        $nodi[] = ['id' => $id, 'padre' => $n['parent'] !== null && isset($p[$n['parent']]) ? $n['parent'] : 0, 'nome' => $n['name'], 'colore' => $n['color'],
                   'ore' => $ore, 'fatto' => $f, 'corto' => $corto, 'dovrei' => $ore ? $dovrei($id, $o) : null,
                   'fine' => pn_scadenza($p, $g, $id, $oggi), 'esame' => ($o['kind'] ?? '') === 'exam', 'prio' => $o['priority'] ?? 'should',
                   'due' => $n['due'], 'target' => $n['target'],
                   'sett' => $o && $o['active'] ? ($o['week'] ?? ($o['kind'] === 'daily' && $o['minutes'] > 0 ? array_fill(0, 7, $o['minutes']) : null)) : null,
                   'fino' => $o ? ($o['until'] ?? ($o['kind'] === 'daily' ? $o['deadline'] : null)) : null, 'salta' => $o['skip'] ?? null];
    }
    /* i giorni passati com'erano; da oggi in poi i blocchi a mano e il conto: con che cosa si riempiono i giorni evidenziati lo conta la pagina */
    $piano = [];
    foreach (sec_all("SELECT day, project_id, SUM(minutes) AS m, MAX(source = 'manual') AS man FROM plan_days WHERE user_id = ? AND day BETWEEN ? AND ? AND (day < ? OR source = 'manual') GROUP BY day, project_id", [$uid, $da, $a, $oggi], 'isss') as $x)
        if (!pn_riposo((string)$x['day'], $imp)) $piano[(string)$x['day']][(int)$x['project_id']] = [(int)$x['m'], (int)$x['man']];
    foreach ($r['righe'] as $d => $per) if ($d >= $da && $d <= $a) foreach ($per as $id => $k) if (!empty($k['study'])) $piano[$d][$id] = [($piano[$d][$id][0] ?? 0) + (int)$k['study'], $piano[$d][$id][1] ?? 0];
    $fatti = [];
    foreach ($fatto as $id => $gg) foreach ($gg as $d => $m) if ($d >= $da && $d <= $a && $m > 0) $fatti[$d][$id] = $m;
    /* le date importanti del planner, un giorno per volta */
    $eventi = [];
    foreach (sec_all("SELECT id, project_id, rrule, title, importance, is_all_day, start_time, event_date, COALESCE(end_date, event_date) AS fine
                      FROM planner_events WHERE user_id = ? AND importance <> 'normal' AND item_type = 'event' AND COALESCE(is_cancelled,0) = 0
                        AND event_date <= ? AND COALESCE(end_date, event_date) >= ? ORDER BY event_date, start_time LIMIT 1000", [$uid, $a, $da], 'iss') as $x)
        $eventi[] = ['id' => (int)$x['id'], 'p' => (int)$x['project_id'], 'nome' => (string)$x['title'], 'alta' => $x['importance'] === 'highest', 'da' => (string)$x['event_date'], 'a' => (string)$x['fine'],
                     'ora' => (int)$x['is_all_day'] === 1 ? null : substr((string)$x['start_time'], 0, 5), 'ripete' => !empty($x['rrule'])];
    /* fino a dove si guarda l'inchiostro: scelto, o la data piu' lontana di un progetto con le ore (senza data, il suo ultimo
       giorno evidenziato), o la fine del mese prossimo */
    $fino = $imp['times']['until'] !== null && $imp['times']['until'] >= $oggi ? $imp['times']['until'] : null;
    $auto = null;   // qui le ore date a mano contano anche per chi ha i giorni: dicono fin dove si guarda
    $manca = function (int $id) use ($suoi, $p, $fatto): bool { $o = $suoi[$id] ?? null; return $o && $o['active'] && $o['kind'] !== 'daily' && $o['minutes'] > pn_fatto_nodo($p, $fatto, $id, $o['since'] ?: null); };
    foreach ($nodi as $n) if ($manca($n['id']) && ($x = $n['fine'] ?? (empty($dip[$n['id']]) ? null : max($dip[$n['id']]))) && $x >= $oggi) $auto = max($auto ?? '', $x);
    $auto = $auto ?? date('Y-m-t', strtotime(date('Y-m-01') . ' 12:00:00 +1 month'));
    $auto = min($auto, pn_piu($oggi, 400));
    $occ = pn_occupato($uid, min($da, $oggi), max($a, $fino ?? $auto));
    return ['ok' => true, 'oggi' => $oggi, 'da' => $da, 'a' => $a, 'nodi' => $nodi, 'dip' => (object)$dip, 'piano' => (object)$piano, 'fatti' => (object)$fatti, 'eventi' => $eventi,
            'occ' => (object)$occ, 'fino' => $fino ?? $auto, 'scelto' => $fino !== null,
            'tempo' => ['a' => $imp['times']['a'], 'm' => (object)$imp['times']['m'], 'w' => (object)$imp['times']['w'], 'giorni' => (object)$imp['overrides'], 'r' => $imp['times']['r'], 's' => (object)pn_quote($uid, $imp['times']['s'], false),
                        'feriali' => $imp['weekday_eff'], 'festivi' => $imp['weekend_eff'], 'riposo' => $imp['rest_dow'], 'media' => [$imp['measured']['weekday'], $imp['measured']['weekend']], 'sql' => pt_colonna()],
            'saltati' => pn_saltati($uid, $p, $g, $imp), 'fare' => pr_da_fare($uid, $oggi, pn_riposo($oggi, $imp))];
}

/* Quello che ieri non e' andato: un blocco fatto per meno di meta'. Non si dice di quello che si ripete: domani c'e' comunque. */
function pn_saltati(int $uid, array $p, array $g, array $imp): array {
    $oggi = pn_oggi(); $ieri = pn_piu($oggi, -1); $out = [];
    if (pn_riposo($ieri, $imp)) return [];
    $fatto = pn_fatto($uid, $ieri);
    foreach (sec_all("SELECT project_id, minutes FROM plan_days WHERE user_id = ? AND day = ? AND kind = 'study'", [$uid, $ieri], 'is') as $r) {
        $id = (int)$r['project_id'];
        if (!isset($p[$id]) || $p[$id]['status'] === 'completed' || !empty($g[$id]['week']) || ($g[$id]['kind'] ?? '') === 'daily') continue;
        $f = 0; foreach (pn_sottoalbero($p, $id) as $x) $f += $fatto[$x][$ieri] ?? 0;
        if ((int)$r['minutes'] - $f >= 10 && $f < (int)$r['minutes'] * 0.5) $out[] = ['p' => $id, 'manca' => (int)$r['minutes'] - $f, 'a' => null];
    }
    if (!$out) return [];
    $occ = pn_occupato($uid, $oggi, pn_piu($oggi, 8)); $pieni = [];
    foreach (sec_all("SELECT day, SUM(minutes) AS m FROM plan_days WHERE user_id = ? AND day BETWEEN ? AND ? GROUP BY day", [$uid, $oggi, pn_piu($oggi, 8)], 'iss') as $r) $pieni[(string)$r['day']] = (int)$r['m'];
    foreach ($out as &$s) for ($i = 0; $i <= 7 && $s['a'] === null; $i++) { $d = pn_piu($oggi, $i); if (pn_capienza($d, $imp, $occ) - ($pieni[$d] ?? 0) >= $s['manca']) $s['a'] = $d; }
    return $out;
}

/* Come si dividono i giorni ('s' del tempo): nel database i progetti sono uuid, come sul telefono; nella pagina sono id. */
function pn_quote(int $uid, $s, bool $versoUuid): array {
    if (!is_array($s) || !$s) return [];
    $m = []; foreach (sec_all("SELECT id, uuid FROM projects WHERE user_id = ?", [$uid], 'i') as $x) { if ($versoUuid) $m[(string)$x['id']] = (string)$x['uuid']; else $m[(string)$x['uuid']] = (string)$x['id']; }
    $out = []; foreach ($s as $k => $v) if (isset($m[(string)$k]) && is_array($v)) $out[$m[(string)$k]] = $v;
    return $out;
}

/* «Evidenzia per me»: i giorni da evidenziare per chi non ci sta coi suoi (o non ne ha). Propone e basta, non scrive niente.
   $solo = il progetto scelto con le sue parti, 0 = tutti. */
function pn_proponi(int $uid, int $solo): array {
    $imp = pn_impostazioni($uid);
    /* chi ha gia' i suoi giorni ma non ci sta: si rifa' il conto lasciandolo libero, cosi' si vede quali giorni aggiungere */
    $prima = pn_pianifica($uid, 0, $imp, true, [], true);
    $ramo = $solo > 0 && isset($prima['p'][$solo]) ? array_flip(pn_sottoalbero($prima['p'], $solo)) : null;
    $liberi = array_filter(array_keys($prima['deficit']), fn($id) => $ramo === null || isset($ramo[$id]));
    $r = pn_pianifica($uid, 0, $imp, false, $liberi, true);
    $giorni = []; $corti = []; $tot = 0; $primo = null; $ultimo = null;
    foreach ($r['righe'] as $d => $per) foreach ($per as $id => $k) {
        if (empty($k['study']) || !in_array($id, $liberi, true)) continue;
        $giorni[$id][] = $d; $tot += $k['study'];
        if ($primo === null || $d < $primo) $primo = $d;
        if ($ultimo === null || $d > $ultimo) $ultimo = $d;
    }
    foreach ($r['deficit'] as $id => $m) if ($m >= 5 && ($ramo === null || isset($ramo[$id]))) $corti[] = ['id' => $id, 'min' => $m, 'fine' => $r['info'][$id]['scad'] ?? null];
    usort($corti, fn($x, $y) => $y['min'] <=> $x['min']);
    return ['giorni' => (object)$giorni, 'tot' => $tot, 'primo' => $primo, 'ultimo' => $ultimo, 'corti' => $corti, 'manca' => array_sum(array_column($corti, 'min'))];
}

/* ---------------------------------------------------------------------
   Piccoli accessori
   --------------------------------------------------------------------- */
function pn_posseduto(int $uid, int $id): bool {
    return $id > 0 && sec_owns('projects', $id, $uid);
}

/* ---------------------------------------------------------------------
   Il calendario (calendario.js). Ogni modifica rifa' il conto e risponde
   con tutto quello che si vede: cal, segna, inchiostro, tempo, giorno,
   proponi (evidenzia per me: propone i giorni, non scrive niente).
   --------------------------------------------------------------------- */
if (in_array($ajax, ['cal', 'segna', 'inchiostro', 'tempo', 'giorno', 'priorita', 'dividi'], true)) {
    $da = sec_date(sec_in('from'), null) ?? pn_piu(date('Y-m-01'), -7);
    $a = sec_date(sec_in('to'), null) ?? pn_piu($da, 60);
    if ($a < $da || pn_diff($da, $a) > 1000) $a = pn_piu($da, 400);
    $suoi = []; foreach (sec_all("SELECT id FROM projects WHERE user_id = ?", [$uid], 'i') as $x) $suoi[(int)$x['id']] = true;

    /* evidenziare e cancellare: [{id, piu:[giorni], meno:[giorni]}]; padri e figli li ha gia' messi la pagina */
    /* «dividi» = i giorni di un progetto fra le sue parti: tre cose insieme, chi e' evidenziato, le ore che non servono piu', le quote */
    if ($ajax === 'segna' || $ajax === 'dividi') {
        $n = 0; global $conn; mysqli_begin_transaction($conn);
        foreach ((array)sec_in('cambi', []) as $c) {
            $id = is_array($c) ? sec_int($c['id'] ?? 0, 0) : 0;
            if (!isset($suoi[$id])) continue;
            foreach ((array)($c['piu'] ?? []) as $d) if (($d = sec_date($d, null)) && $n++ < 4000) sec_q("INSERT IGNORE INTO plan_paint (user_id, project_id, day) VALUES (?,?,?)", [$uid, $id, $d], 'iis');
            foreach ((array)($c['meno'] ?? []) as $d) if (($d = sec_date($d, null)) && $n++ < 4000) {
                sec_q("DELETE FROM plan_paint WHERE user_id = ? AND project_id = ? AND day = ?", [$uid, $id, $d], 'iis');
                sec_q("DELETE FROM plan_days WHERE user_id = ? AND day = ? AND project_id = ? AND day >= ?", [$uid, $d, $id, pn_oggi()], 'isis');
            }
        }
        mysqli_commit($conn);
    }
    /* le ore dei progetti: [{id, min}] in minuti, tutte insieme (un padre e le sue parti) */
    if ($ajax === 'inchiostro' || $ajax === 'dividi') {
        foreach (array_slice((array)sec_in('ore', []), 0, 300) as $c) {
            $id = is_array($c) ? sec_int($c['id'] ?? 0, 0) : 0; $m = is_array($c) ? sec_int($c['min'] ?? 0, 0, 600000, 0) : 0;
            if (!isset($suoi[$id])) continue;
            $o = sec_one("SELECT * FROM plan_goals WHERE user_id = ? AND project_id = ?", [$uid, $id], 'ii');
            if (!$o) { if ($m > 0) sec_q("INSERT INTO plan_goals (user_id, project_id, active, minutes, kind, since) VALUES (?,?,1,?,'plain',?)", [$uid, $id, $m, pn_oggi()], 'iiis'); continue; }
            if ($o['kind'] === 'daily') {   // si ripeteva e basta: ora ha anche le sue ore, e continua a ripetersi
                if ($m <= 0) continue;
                $sett = pr_settimana($o);
                sec_q("UPDATE plan_goals SET active = 1, kind = 'plain', minutes = ?, deadline = NULL, since = ? WHERE user_id = ? AND project_id = ?", [$m, pn_oggi(), $uid, $id], 'isii');
                if ($sett && pr_colonne()) sec_q("UPDATE plan_goals SET week_minutes = ?, repeat_until = ? WHERE user_id = ? AND project_id = ?", [implode(',', $sett), $o['deadline'], $uid, $id], 'ssii');
                continue;
            }
            $da0 = (int)$o['minutes'] === 0 || !$o['since'] ? pn_oggi() : $o['since'];
            sec_q("UPDATE plan_goals SET active = 1, minutes = ?, since = ?, items = NULL, unit_minutes = NULL, kind = IF(kind = 'count', 'plain', kind) WHERE user_id = ? AND project_id = ?", [$m, $da0, $uid, $id], 'isii');
        }
    }
    if ($ajax === 'priorita') {
        $id = sec_int(sec_in('id'), 0);
        if (isset($suoi[$id])) sec_q("INSERT INTO plan_goals (user_id, project_id, active, minutes, priority) VALUES (?,?,1,0,?) ON DUPLICATE KEY UPDATE priority = VALUES(priority)", [$uid, $id, sec_enum(sec_in('prio'), PN_PRIO, 'should')], 'iis');
    }
    /* quanto posso studiare: sempre, i mesi, le settimane, fino a quando; e i giorni con un tempo loro */
    if ($ajax === 'tempo' || $ajax === 'dividi') {
        $b = sec_body(); $riga = sec_one("SELECT user_id FROM plan_settings WHERE user_id = ?", [$uid], 'i');
        if (!$riga) sec_q("INSERT INTO plan_settings (user_id) VALUES (?)", [$uid], 'i');
        if (array_key_exists('tempo', $b)) {
            if (!pt_colonna()) sec_die_json(t('piano.sql_manca'), 409, 'sql');
            sec_q("UPDATE plan_settings SET week_time = ? WHERE user_id = ?", [pt_json(pt_pulisci(is_array($b['tempo']) ? ['s' => pn_quote($uid, $b['tempo']['s'] ?? null, true)] + $b['tempo'] : null)), $uid], 'si');
        }
        /* l'evidenziatore Riposo nell'altro modo {leggeri: {data: 1|0}}: riposa solo quello che si ripete */
        if (is_array($b['leggeri'] ?? null)) {
            if (!pt_colonna()) sec_die_json(t('piano.sql_manca'), 409, 'sql');
            $tt = pn_impostazioni($uid)['times']; $r = array_flip($tt['r']);
            foreach (array_slice($b['leggeri'], 0, 400, true) as $d => $si) if ($d = sec_date((string)$d, null)) { if ($si) $r[$d] = 1; else unset($r[$d]); }
            foreach (array_keys($r) as $k) if ($k < pn_piu(pn_oggi(), -60)) unset($r[$k]);
            $tt['r'] = array_map('strval', array_keys($r));
            sec_q("UPDATE plan_settings SET week_time = ? WHERE user_id = ?", [pt_json(pt_pulisci($tt)), $uid], 'si');
        }
        /* un giorno solo {giorno, minuti} o tanti insieme {giorni: {data: minuti}} (l'evidenziatore Riposo); null = come gli altri */
        $giorni = is_array($b['giorni'] ?? null) ? array_slice($b['giorni'], 0, 400, true) : [];
        if (isset($b['giorno'])) $giorni[(string)$b['giorno']] = $b['minuti'] ?? null;
        if ($giorni) {
            $ov = pn_impostazioni($uid)['overrides'];
            foreach ($giorni as $d => $m) if ($d = sec_date((string)$d, null)) { if ($m === null) unset($ov[$d]); else $ov[$d] = sec_int($m, 0, 1440, 0); }
            foreach (array_keys($ov) as $k) if ($k < pn_piu(pn_oggi(), -60)) unset($ov[$k]);
            sec_q("UPDATE plan_settings SET overrides = ? WHERE user_id = ?", [$ov ? json_encode($ov) : null, $uid], 'si');
        }
    }
    /* i minuti di un progetto in un giorno, a mano; null = torna a farli il calcolo */
    if ($ajax === 'giorno') {
        $id = sec_int(sec_in('id'), 0); $d = sec_date(sec_in('giorno'), null); $m = sec_in('minuti');
        if (isset($suoi[$id]) && $d) {
            sec_q("DELETE FROM plan_days WHERE user_id = ? AND day = ? AND project_id = ?", [$uid, $d, $id], 'isi');
            if ($m !== null && ($m = sec_int($m, 0, 1440, 0)) > 0) sec_q("INSERT INTO plan_days (user_id, day, project_id, kind, minutes, source) VALUES (?,?,?,?,?, 'manual')", [$uid, $d, $id, 'study', $m], 'isisi');
        }
    }
    sec_json(pn_calendario($uid, $da, $a, pn_ridistribuisci($uid)));
}

if ($ajax === 'proponi') sec_json(['ok' => true] + pn_proponi($uid, sec_int(sec_in('project'), 0, PHP_INT_MAX, 0)));

/* ---------------------------------------------------------------------
   daily_log: «l'ho già fatto». Per un'attività «ogni giorno» (30 minuti di
   Netflix) si può dire a che ora è stata fatta senza avviare il timer: nasce
   una sessione a mano della durata del suo obiettivo, e da lì in poi vale
   come ogni altro pomodoro (il blocco di oggi diventa verde da solo, perché
   il «fatto» si calcola dalle sessioni).
   --------------------------------------------------------------------- */
if ($ajax === 'daily_log') {
    $id = sec_int(sec_in('project'), 0, PHP_INT_MAX, 0);
    if (!pn_posseduto($uid, $id)) sec_die_json(t('piano.api_progetto_non_trovato'), 404, 'not_found');
    $ora = sec_str(sec_in('start'), 5);
    if (!preg_match('/^([01][0-9]|2[0-3]):[0-5][0-9]$/', $ora)) sec_die_json(t('piano.api_dati_non_validi'), 400, 'bad_request');
    $g = sec_one("SELECT * FROM plan_goals WHERE user_id = ? AND project_id = ?", [$uid, $id], 'ii');
    $min = $g && !pr_fermo($uid, pn_oggi()) ? pr_minuti($g, pn_oggi()) : 0;
    if ($min <= 0) sec_die_json(t('piano.api_dati_non_validi'), 400, 'bad_request');
    $inizio = pn_oggi() . ' ' . $ora . ':00';
    $fine = date('Y-m-d H:i:s', strtotime($inizio . ' +' . $min . ' minutes'));
    sec_q("INSERT INTO pomodoro_sessions (user_id, `mode`, start_time, end_time, duration_seconds, planned_duration_min, status, project_id, is_manual)
           VALUES (?, 0, ?, ?, ?, ?, 'archiviato', ?, 1)", [$uid, $inizio, $fine, $min * 60, $min, $id], 'issiii');
    sec_json(['ok' => true, 'minutes' => $min]);
}

/* ---------------------------------------------------------------------
   today: cosa fare oggi
   --------------------------------------------------------------------- */
if ($ajax === 'today') {
    pn_ridistribuisci($uid);      // ogni mattina quello che ieri non e' stato fatto passa ai giorni dopo
    $oggi = pn_oggi();
    $ieri = pn_piu($oggi, -1);
    $p = pn_progetti($uid);
    $g = pn_obiettivi($uid);
    $fatto = pn_fatto($uid, pn_piu($oggi, -14));
    $blocchi = [];
    $righe = sec_all("SELECT project_id, kind, minutes FROM plan_days WHERE user_id = ? AND day = ? ORDER BY kind ASC, minutes DESC", [$uid, $oggi], 'is');
    $studio = []; foreach ($righe as $r) if ($r['kind'] === 'study') $studio[(int)$r['project_id']] = (int)$r['minutes'];
    $studio = pr_alle_parti($uid, $studio, $oggi); arsort($studio);   // a chi oggi ce l'ha davvero, non al progetto che gli sta sopra
    $righe = array_merge(array_filter($righe, fn($r) => $r['kind'] !== 'study'), array_map(fn($id, $m) => ['project_id' => $id, 'kind' => 'study', 'minutes' => $m], array_keys($studio), $studio));
    foreach ($righe as $r) {
        if ((int)$r['minutes'] <= 0) continue;
        $pid = (int)$r['project_id'];
        if (!isset($p[$pid])) continue;
        $rad = pn_radice($p, $pid);
        $f = $fatto[$pid][$oggi] ?? 0;
        $blocchi[] = [
            'project' => $pid, 'name' => $p[$pid]['name'], 'color' => $p[$pid]['color'],
            'root' => $rad, 'root_name' => $p[$rad]['name'] ?? '', 'root_color' => $p[$rad]['color'] ?? '',
            'kind' => (string)$r['kind'], 'minutes' => (int)$r['minutes'], 'done' => $f,
        ];
    }
    $saltati = [];
    foreach (sec_all("SELECT project_id, minutes FROM plan_days WHERE user_id = ? AND day = ? AND kind = 'study'", [$uid, $ieri], 'is') as $r) {
        $pid = (int)$r['project_id'];
        if (!isset($p[$pid])) continue;
        $f = $fatto[$pid][$ieri] ?? 0;
        $manca = (int)$r['minutes'] - $f;
        if ($manca >= 10 && $f < (int)$r['minutes'] * 0.5) {
            $saltati[] = ['project' => $pid, 'name' => $p[$pid]['name'], 'missing' => $manca, 'planned' => (int)$r['minutes'], 'done' => $f];
        }
    }
    $imp = pn_impostazioni($uid);
    $lun = pn_lunedi($oggi); $dom = pn_piu($lun, 6);
    $occ = pn_occupato($uid, $oggi, pn_piu($oggi, 10));
    foreach ($saltati as &$s) {
        /* il giorno più vicino con abbastanza posto libero (entro 7 giorni) */
        $s['move_to'] = null;
        for ($i = 0; $i <= 7; $i++) {
            $d = pn_piu($oggi, $i);
            $cap = pn_capienza($d, $imp, $occ, false);
            $us = sec_one("SELECT COALESCE(SUM(minutes),0) AS m FROM plan_days WHERE user_id = ? AND day = ?", [$uid, $d], 'is');
            if ($cap - (int)($us['m'] ?? 0) >= $s['missing']) { $s['move_to'] = $d; $s['free_min'] = $cap - (int)($us['m'] ?? 0); break; }
        }
    }
    unset($s);
    $sett = sec_one("SELECT COALESCE(SUM(minutes),0) AS m FROM plan_days WHERE user_id = ? AND day BETWEEN ? AND ? AND kind = 'study'", [$uid, $lun, $dom], 'iss');
    $fattoSett = 0;
    foreach (sec_all("SELECT SUM(COALESCE(duration_seconds,0)) / 60 AS m FROM pomodoro_sessions
                      WHERE user_id = ? AND project_id IS NOT NULL AND DATE(start_time) BETWEEN ? AND ?", [$uid, $lun, $dom], 'iss') as $r)
        $fattoSett = (int)round((float)($r['m'] ?? 0));
    $esame = null;
    foreach ($g as $id => $o) {
        if (!$o['active'] || $o['kind'] !== 'exam' || !$o['deadline'] || $o['deadline'] < $oggi || !isset($p[$id])) continue;
        if ($esame === null || $o['deadline'] < $esame['date']) $esame = ['project' => $id, 'name' => $p[$id]['name'], 'date' => $o['deadline'], 'days' => pn_diff($oggi, $o['deadline'])];
    }
    sec_json(['ok' => true, 'today' => $oggi, 'blocks' => $blocchi, 'skipped' => $saltati,
              'week' => ['planned' => (int)($sett['m'] ?? 0), 'done' => $fattoSett], 'next_exam' => $esame]);
}

/* ---------------------------------------------------------------------
   skip_fix: ieri non è andata. Si sposta, o si lascia perdere.
   --------------------------------------------------------------------- */
if ($ajax === 'skip_fix') {
    $id = sec_int(sec_in('project'), 0, PHP_INT_MAX, 0);
    if (!pn_posseduto($uid, $id)) sec_die_json(t('piano.api_progetto_non_trovato'), 404, 'not_found');
    $ieri = pn_piu(pn_oggi(), -1);
    $mode = sec_enum(sec_in('mode'), ['move', 'leave'], 'leave');
    /* un'attività «ogni giorno» non si recupera: domani c'è comunque la sua parte */
    $og = sec_one("SELECT * FROM plan_goals WHERE user_id = ? AND project_id = ?", [$uid, $id], 'ii');
    if ($og && pr_settimana($og)) $mode = 'leave';
    $riga = sec_one("SELECT minutes FROM plan_days WHERE user_id = ? AND day = ? AND project_id = ? AND kind = 'study'", [$uid, $ieri, $id], 'isi');
    if ($riga) {
        $fatto = pn_fatto($uid, $ieri);
        $f = $fatto[$id][$ieri] ?? 0;
        $manca = max(0, (int)$riga['minutes'] - $f);
        /* ieri si riduce a ciò che è stato fatto davvero: non risulterà più «saltato» */
        if ($f > 0) sec_q("UPDATE plan_days SET minutes = ? WHERE user_id = ? AND day = ? AND project_id = ? AND kind = 'study'", [$f, $uid, $ieri, $id], 'iisi');
        else sec_q("DELETE FROM plan_days WHERE user_id = ? AND day = ? AND project_id = ? AND kind = 'study'", [$uid, $ieri, $id], 'isi');
        if ($mode === 'move' && $manca > 0) {
            $to = sec_date(sec_in('to'), pn_oggi());
            if ($to < pn_oggi()) $to = pn_oggi();
            sec_q("INSERT INTO plan_days (user_id, day, project_id, kind, minutes, source) VALUES (?,?,?,?,?,'manual')
                   ON DUPLICATE KEY UPDATE minutes = minutes + VALUES(minutes), source='manual'", [$uid, $to, $id, 'study', $manca], 'isisi');
        }
    }
    sec_json(['ok' => true]);
}

/* ---------------------------------------------------------------------
   kd_update: cambia una data importante già nel planner (titolo, giorno,
   importanza, e il progetto se c'è project_id: 0 = nessuno) senza toccare il resto (orari, ripetizione, notifiche): il
   salvataggio completo del planner riscrive ogni campo. Il giorno cambia solo
   per gli eventi che non si ripetono; uno su più giorni si sposta intero.
   --------------------------------------------------------------------- */
if ($ajax === 'kd_update') {
    $id  = sec_int(sec_in('id'), 1, PHP_INT_MAX, 0);
    $tit = sec_str(sec_in('title'), 180);
    $imp = sec_enum(sec_in('importance'), ['high', 'highest'], 'high');
    $dat = sec_date(sec_in('date'), null);
    if ($id < 1 || $tit === '') sec_die_json(t('piano.api_dati_non_validi'), 400, 'bad_request');
    $righe = sec_all("SELECT event_date, end_date, rrule FROM planner_events WHERE id = ? AND user_id = ? AND item_type = 'event'", [$id, $uid], 'ii');
    if (!$righe) sec_die_json(t('api.evento_non_trovato'), 404, 'not_found');
    $r = $righe[0];
    $giorno = (string)$r['event_date']; $fine = $r['end_date'] !== null ? (string)$r['end_date'] : null;
    if ($dat && empty($r['rrule']) && $dat !== $giorno) {
        if ($fine !== null) $fine = pn_piu($dat, pn_diff($giorno, $fine));
        $giorno = $dat;
    }
    $prog = sec_in('project_id') === null ? null : sec_int(sec_in('project_id'), 0, PHP_INT_MAX, 0);
    if ($prog && !sec_owns('projects', $prog, $uid)) sec_die_json(t('piano.api_dati_non_validi'), 400, 'bad_request');
    sec_q("UPDATE planner_events SET title = ?, importance = ?, event_date = ?, end_date = ? WHERE id = ? AND user_id = ?",
          [$tit, $imp, $giorno, $fine, $id, $uid], 'ssssii');
    if ($prog !== null) sec_q("UPDATE planner_events SET project_id = ? WHERE id = ? AND user_id = ?", [$prog ?: null, $id, $uid], 'iii');
    sec_json(['ok' => true]);
}

sec_die_json(t('piano.api_azione_sconosciuta'), 400, 'bad_request');
