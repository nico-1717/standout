<?php
/* =====================================================================
   STANDOUT — LO STATO DEL POMODORO
   Un file a se' perche' la stessa lettura serve a tre posti: la pagina
   pomodoro quando si apre, la risposta a ?ajax=stato che il motore
   interroga, e la barra in cima a tutte le altre pagine. Tre copie
   della stessa query, prima o poi, non dicono piu' la stessa cosa.

   Si appoggia a security_core.php (sec_q, sec_one, sec_all): va incluso
   dopo, non prima.
   ===================================================================== */

/* Il tetto di un pomodoro: dieci ore. Oltre non e' piu' una sessione di
   studio, e' una pagina rimasta aperta. Sta qui in cima perche' serve sia al
   blocco ajax sia alla pulizia in fondo. */
const POMO_LIMITE_SECONDI = 36000;

/* ==========================================================================
   STATO ATTUALE
   ========================================================================== */
function pomo_color($hex) { 
    $hex = trim($hex ?? '');
    return (!empty($hex) && (preg_match('/^#([0-9a-fA-F]{3,8})$/', $hex) || strpos($hex, 'rgb') === 0)) ? $hex : ''; 
}

/* ==========================================================================
   LO STATO DEL POMODORO — UN POSTO SOLO
   Serve a tre padroni: la pagina quando si apre, la risposta a ?ajax=stato
   che il motore interroga ogni minuto, e la risposta a un'azione rifiutata.
   Scritta una volta sola perche' tre copie della stessa lettura, prima o
   poi, non dicono piu' la stessa cosa.

   POMODORO LASCIATI APERTI
   Un pomodoro dimenticato acceso (telefono chiuso, scheda persa) restava "in
   corso" per giorni: riaprendo la pagina lo si ritrovava vivo, con la
   possibilita' di aggiungere alla sessione tutto il tempo passato. Qui si
   taglia, PRIMA di leggere lo stato attuale, cosi' la pagina si apre pulita.

   La durata salvata e' la piu' piccola fra il tempo davvero trascorso e la
   durata prevista: un pomodoro da 50 minuti dimenticato per tre giorni vale
   50 minuti, e uno messo in pausa dopo 12 vale 12. Il cronometro non ha una
   durata prevista, quindi il suo tetto e' il limite stesso.

   Il calcolo si fa qui e non dentro l'UPDATE apposta: in SQL avrebbe dovuto
   rileggere la colonna appena scritta nella stessa istruzione, che funziona
   ma dipende dall'ordine di valutazione ed e' illeggibile fra sei mesi.
   ========================================================================== */
function pomo_leggi_stato(int $uid): array
{
    foreach (sec_all("SELECT id, start_time, resume_time, status, duration_seconds, planned_duration_min
                      FROM pomodoro_sessions
                      WHERE user_id = ? AND end_time IS NULL
                        AND TIMESTAMPDIFF(SECOND, start_time, NOW()) > ?",
                     [$uid, POMO_LIMITE_SECONDI]) as $ab) {
        $accumulati = (int)($ab['duration_seconds'] ?? 0);
        // in pausa il segmento corrente non scorre: conta solo quello gia' accumulato
        $segmento = ($ab['status'] === 'pausa')
            ? 0
            : max(0, time() - strtotime($ab['resume_time'] ?: $ab['start_time']));
        $tetto  = $ab['planned_duration_min'] !== null ? ((int)$ab['planned_duration_min']) * 60 : POMO_LIMITE_SECONDI;
        $durata = min($accumulati + $segmento, $tetto);

        /* is_manual = 2, non 1. Sono tre cose diverse e meritano tre codici:
             0 = misurata dal timer, gli orari sono un fatto
             1 = scritta a mano dall'utente, gli orari li ha decisi lui
             2 = chiusa d'ufficio da qui, gli orari sono una nostra stima
           Con 1 non si sarebbe piu' potuto distinguere una sessione che l'utente
           ha scritto da una che abbiamo ricostruito noi — e serve distinguerle:
           la 2 va mostrata come "automatica" e ha diritto all'avviso, la 1 no.
           Correggendola a mano diventa 1: da quel momento gli orari sono suoi. */
        sec_q("UPDATE pomodoro_sessions
               SET duration_seconds = ?, end_time = ?, status = 'abbandonato', resume_time = NULL, is_manual = 2
               WHERE id = ? AND user_id = ?",
              [$durata, date('Y-m-d H:i:s', strtotime($ab['start_time']) + $durata),
               (int)$ab['id'], $uid]);
    }

    /* Anche una pausa puo' restare aperta: non c'e' niente da salvare, si butta. */
    sec_q("DELETE FROM pomodoro_current_breaks WHERE user_id = ? AND TIMESTAMPDIFF(SECOND, start_time, NOW()) > ?",
          [$uid, POMO_LIMITE_SECONDI]);

    /* La piu' recente chiusa d'ufficio e non ancora segnalata: e' quella di cui
       parla l'avviso in fondo alla pagina. */
    $avvisoAbbandono = sec_one("SELECT id, start_time, end_time, duration_seconds
                                FROM pomodoro_sessions
                                WHERE user_id = ? AND status = 'abbandonato'
                                ORDER BY id DESC LIMIT 1", [$uid]);

    $activeSession = sec_one("SELECT s.*, p.name AS pn, p.color AS pcolor FROM pomodoro_sessions s LEFT JOIN projects p ON p.id=s.project_id AND p.user_id=s.user_id WHERE s.user_id=? AND s.end_time IS NULL ORDER BY s.id DESC LIMIT 1",
                             [$uid]);

    /* La colonna e' project_id, non progetto_id: il resto del file (l'INSERT in
       avvia_pausa) scrive gia' project_id. Questo JOIN era rimasto con il nome
       vecchio, e da quando le query passano da sec_q l'errore non e' piu'
       zittito come faceva mysqli_query: la pagina moriva subito con
       "Errore nella richiesta al database". */
    $pausaAttiva = sec_one("SELECT pc.*, p.name AS pn, p.color AS pcolor FROM pomodoro_current_breaks pc LEFT JOIN projects p ON p.id=pc.project_id AND p.user_id=pc.user_id WHERE pc.user_id=?",
                           [$uid]);

    $lastSession = null;
    if (!$activeSession && !$pausaAttiva) {
        $lastSession = sec_one("SELECT s.*, p.name AS pn, p.color AS pcolor FROM pomodoro_sessions s LEFT JOIN projects p ON p.id=s.project_id AND p.user_id=s.user_id WHERE s.user_id=? AND s.mode <> 2 ORDER BY s.id DESC LIMIT 1",
                               [$uid]);
        if ($lastSession && $lastSession['status'] !== 'completato') { $lastSession = null; }
    }

    /* Le durate scelte l'ultima volta (e lo stile del quadrante). Mancavano
       qui: le prendeva solo pomodoro.php per conto suo, in un pezzo di
       bootstrap che la barra non vede — cosi' un pomodoro o una pausa
       avviati dal popup delle altre pagine partivano sempre con 25 e 5
       minuti, i valori di fabbrica, invece di quelli salvati. Letta qui
       vale per chiunque chiami questa funzione, pagina pomodoro compresa. */
    $imp = sec_one("SELECT * FROM pomodoro_settings WHERE user_id=?", [$uid]);
    if (!$imp) {
        $imp = ['last_mode' => 0, 'last_pomodoro_duration_min' => 25, 'last_break_duration_min' => 5, 'last_display_style' => 'cerchio'];
    }

    $stato = [
        'active' => $activeSession ? [
            'id' => (int)$activeSession['id'], 'mode' => (int)$activeSession['mode'],
            'data_inizio' => $activeSession['start_time'], 'durata_prevista_minuti' => $activeSession['planned_duration_min'] !== null ? (int)$activeSession['planned_duration_min'] : null,
            'project_id' => $activeSession['project_id'] !== null ? (int)$activeSession['project_id'] : 0,
            'progetto_nome' => $activeSession['pn'], 'progetto_colore' => pomo_color($activeSession['pcolor']),
            'esito' => $activeSession['status'], 'durata_secondi' => (int)($activeSession['duration_seconds'] ?? 0),
            'data_ripresa' => $activeSession['resume_time'],
        ] : null,
        /* 'data_inizio' e non 'ora_inizio', ed e' la correzione di un guasto
           serio: il JavaScript ha sempre letto data_inizio, qui invece la
           chiave si chiamava ora_inizio. Con una pausa aperta l'idratazione
           moriva sulla prima riga (undefined.replace), quindi il quadrante
           restava sul 25:00 scritto a mano nell'HTML e la pagina sembrava
           semplicemente "a riposo" pur avendo una pausa in corso. */
        'pausa' => $pausaAttiva ? [
            'data_inizio' => $pausaAttiva['start_time'], 'durata_prevista_minuti' => (int)$pausaAttiva['planned_duration_min'],
            'project_id' => $pausaAttiva['project_id'] !== null ? (int)$pausaAttiva['project_id'] : 0,
            'progetto_nome' => $pausaAttiva['pn'], 'progetto_colore' => pomo_color($pausaAttiva['pcolor']),
        ] : null,
        'last' => $lastSession ? [
            'id' => (int)$lastSession['id'], 'mode' => (int)$lastSession['mode'], 'esito' => $lastSession['status'],
            'data_inizio' => $lastSession['start_time'], 'data_fine' => $lastSession['end_time'],
            'durata_prevista_minuti' => $lastSession['planned_duration_min'] !== null ? (int)$lastSession['planned_duration_min'] : null,
            'project_id' => $lastSession['project_id'] !== null ? (int)$lastSession['project_id'] : 0,
            'progetto_nome' => $lastSession['pn'], 'progetto_colore' => pomo_color($lastSession['pcolor']),
            'durata_secondi' => (int)($lastSession['duration_seconds'] ?? 0)
        ] : null,
        /* L'avviso del pomodoro chiuso d'ufficio. Le stringhe le compone il JS,
           che sa gia' in che lingua siamo: qui viaggiano solo i dati grezzi. */
        'avviso' => $avvisoAbbandono ? [
            'id' => (int)$avvisoAbbandono['id'],
            'data_inizio' => $avvisoAbbandono['start_time'],
            'durata_secondi' => (int)($avvisoAbbandono['duration_seconds'] ?? 0),
        ] : null,
        'settings' => [
            'ultima_modalita' => (int)$imp['last_mode'],
            'ultima_durata_pomodoro_min' => (int)$imp['last_pomodoro_duration_min'],
            'ultima_durata_pausa_min' => (int)$imp['last_break_duration_min'],
            'stile' => $imp['last_display_style'],
        ],
    ];

    /* L'impronta dello stato. Il controllo periodico confronta questa stringa
       con quella che aveva: se e' identica non c'e' niente da ridisegnare, e
       il giro al minuto costa una query e nient'altro. L'avviso resta fuori
       apposta: chiuderlo non e' un cambiamento del pomodoro. */
    $stato['revisione'] = md5(json_encode([$stato['active'], $stato['pausa'], $stato['last']]));

    return $stato;
}

/* =====================================================================
   LA GIORNATA — per la pagina pomodoro: i pezzi di studio di oggi (la riga in basso), quello che c'e' da
   fare ogni giorno e oggi manca ancora, i progetti da
   riprendere con un tocco (gli ultimi studiati, con la durata dell'ultima volta) e quanto si e' fatto
   questa settimana per ogni progetto (la schermata finale).
   ===================================================================== */
function pomo_giornata(int $uid): array
{
    $oggi = [];
    foreach (sec_all("SELECT s.start_time, s.duration_seconds, p.color FROM pomodoro_sessions s
                      LEFT JOIN projects p ON p.id = s.project_id AND p.user_id = s.user_id
                      WHERE s.user_id = ? AND s.end_time IS NOT NULL AND s.start_time >= CURDATE() ORDER BY s.start_time", [$uid], 'i') as $r) {
        $oggi[] = ['da' => $r['start_time'], 'sec' => (int)$r['duration_seconds'], 'colore' => pomo_color($r['color'])];
    }
    $settimana = [];
    foreach (sec_all("SELECT COALESCE(project_id, 0) AS p, SUM(duration_seconds) AS n FROM pomodoro_sessions
                      WHERE user_id = ? AND end_time IS NOT NULL AND start_time >= CURDATE() - INTERVAL WEEKDAY(CURDATE()) DAY
                      GROUP BY COALESCE(project_id, 0)", [$uid], 'i') as $r) {
        $settimana[(int)$r['p']] = (int)$r['n'];
    }
    $recenti = [];
    foreach (sec_all("SELECT s.project_id, s.mode, s.is_manual, s.planned_duration_min, p.name, p.color FROM pomodoro_sessions s
                      JOIN projects p ON p.id = s.project_id AND p.user_id = s.user_id
                      WHERE s.user_id = ? AND s.mode <> 2 ORDER BY s.start_time DESC LIMIT 200", [$uid], 'i') as $r) {
        $id = (int)$r['project_id'];
        if (!isset($recenti[$id])) {
            if (count($recenti) >= 4) continue;
            $recenti[$id] = ['id' => $id, 'nome' => $r['name'], 'colore' => pomo_color($r['color']), 'min' => null];
        }
        // la durata e' quella dell'ultimo timer: le sessioni scritte a mano hanno durate qualsiasi
        if ($recenti[$id]['min'] === null && (int)$r['mode'] === 0 && (int)$r['is_manual'] === 0 && $r['planned_duration_min'] !== null) $recenti[$id]['min'] = (int)$r['planned_duration_min'];
    }
    return ['oggi' => $oggi, 'settimana' => (object)$settimana, 'recenti' => array_values($recenti), 'ogni_giorno' => pomo_ogni_giorno($uid)];
}

/* I progetti «ogni giorno» del Piano ancora da fare oggi, con i minuti che mancano, prima i piu' importanti:
   accesi, dentro le loro date (anche ereditate) e nei giorni evidenziati se ce ne sono. Come nella pagina del
   progetto, nove decimi del tempo valgono come fatto. Le stesse regole sono nell'app: features/plan/daily.ts. */
function pomo_ogni_giorno(int $uid): array
{
    if (!sec_one("SHOW TABLES LIKE 'plan_goals'")) return [];
    $g = [];
    foreach (sec_all("SELECT project_id, active, minutes, kind, priority, start_date, deadline FROM plan_goals WHERE user_id = ?", [$uid], 'i') as $r) $g[(int)$r['project_id']] = $r;
    if (!in_array('daily', array_column($g, 'kind'), true)) return [];
    $p = [];
    foreach (sec_all("SELECT id, parent_id, name, color, status FROM projects WHERE user_id = ? ORDER BY custom_order, id", [$uid], 'i') as $r) $p[(int)$r['id']] = $r;
    $fatti = [];
    foreach (sec_all("SELECT project_id, SUM(duration_seconds) AS n FROM pomodoro_sessions
                      WHERE user_id = ? AND project_id IS NOT NULL AND start_time >= CURDATE() AND start_time < CURDATE() + INTERVAL 1 DAY
                      GROUP BY project_id", [$uid], 'i') as $r) $fatti[(int)$r['project_id']] = (int)$r['n'];
    $oggi = date('Y-m-d');
    $evid = [];
    if (sec_one("SHOW TABLES LIKE 'plan_paint'"))
        foreach (sec_all("SELECT project_id, day FROM plan_paint WHERE user_id = ? AND day >= ?", [$uid, $oggi], 'is') as $r) $evid[(int)$r['project_id']][(string)$r['day']] = true;
    $out = [];
    foreach ($p as $id => $n) {
        $o = $g[$id] ?? null;
        if (!$o || $o['kind'] !== 'daily' || !(int)$o['active'] || (int)$o['minutes'] <= 0 || $n['status'] === 'completed') continue;
        $inizio = $o['start_date'] ?: null; $fine = $o['deadline'] ?: null; $giorni = $evid[$id] ?? null;
        $spento = false; $guard = 0;
        for ($a = (int)$n['parent_id']; $a && isset($p[$a]) && $guard++ < 30; $a = (int)$p[$a]['parent_id']) {
            // un antenato spento o completato spegne tutto il ramo
            if ($p[$a]['status'] === 'completed' || (isset($g[$a]) && !(int)$g[$a]['active'] && (int)$g[$a]['minutes'] > 0)) $spento = true;
            $inizio = $inizio ?: ($g[$a]['start_date'] ?? null); $fine = $fine ?: ($g[$a]['deadline'] ?? null);
            $giorni = $giorni ?? ($evid[$a] ?? null);
        }
        if ($spento || ($inizio && $oggi < $inizio) || ($fine && $oggi > $fine) || ($giorni !== null && empty($giorni[$oggi]))) continue;
        $min = (int)$o['minutes']; $sec = $fatti[$id] ?? 0;
        if ($sec >= $min * 60 * 0.9) continue;
        $out[] = ['id' => $id, 'nome' => $n['name'], 'colore' => pomo_color($n['color']), 'min' => max(1, (int)round($min - $sec / 60)), 'daily' => t('piano.tipo_daily'),
                  'rango' => ['must' => 0, 'should' => 1, 'nice' => 2][$o['priority']] ?? 1];
    }
    usort($out, function ($x, $y) { return $x['rango'] <=> $y['rango']; });
    return $out;
}
