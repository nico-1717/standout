<?php
require_once __DIR__ . '/../../lib/bootstrap.php';
require_once __DIR__ . '/../../lib/security_core.php';
$conn = mysqli_connect(DB_HOST, DB_USER, DB_PASSWORD, DB_NAME);
if (!$conn) { error_log('[standout:db] ' . mysqli_connect_error()); die(t('comune.errore_generico')); } /* il motivo nel log, non a schermo */
require_once __DIR__ . '/../../lib/auth_check.php';
require_once __DIR__ . '/../../lib/pomodoro_prefs.php';
require_once __DIR__ . '/pomodoro_stato.php';   // il tetto delle 10 ore, pomo_color() e pomo_leggi_stato()
$current_user_id = $utente_corrente['id'];
if ($_SERVER['REQUEST_METHOD'] === 'GET' && !isset($_GET['ajax'])) {
    require_once __DIR__ . '/../../lib/fc_tempo.php';
    fc_tempo_passate((int)$current_user_id);   // una volta sola: il tempo delle partite di flashcard giocate prima
}

/* La barra del pomodoro serve sulle ALTRE pagine: qui ci sarebbe il doppione
   di quello che si sta gia' guardando. La costante la legge config.php quando
   decide se innestarla. */
define('STANDOUT_NIENTE_BARRA', true);

/* ==========================================================================
   NOTA SCHEMA: questa pagina usa due colonne in più rispetto allo script SQL
   iniziale. Se non le hai ancora eseguite:

   ALTER TABLE pomodoro_sessioni ADD COLUMN esito VARCHAR(20) NULL DEFAULT NULL AFTER data_fine;
   -- valori usati: NULL (ancora attiva/in corso), 'completato' (finita da sola),
   -- 'interrotto' (fermata a mano), 'pausa' (in pausa a metà, congelata e riprendibile
   --  SENZA creare una nuova riga: la stessa sessione resta "aperta", data_fine resta
   --  NULL finché non viene davvero terminata)

   ALTER TABLE pomodoro_sessioni ADD COLUMN data_ripresa DATETIME NULL DEFAULT NULL AFTER esito;
   -- timestamp dell'ultima "Riprendi" dopo una pausa: se NULL, il segmento attivo
   -- corrente è iniziato a data_inizio; altrimenti è iniziato a data_ripresa.
   -- durata_secondi accumula i secondi di TUTTI i segmenti attivi già conclusi
   -- (aggiornato ad ogni pausa/stop/completamento), cioè il tempo di lavoro reale,
   -- al netto delle pause — è quello che si somma per i totali per progetto.
   ========================================================================== */

if (!function_exists('pomo_json')) { function pomo_json($arr) { header('Content-Type: application/json'); echo json_encode($arr, JSON_UNESCAPED_UNICODE); exit(); } }

/* QUANTO HA ASPETTATO L'AZIONE, in secondi.
   Toccato Avvia senza rete, l'azione resta in coda nel telefono e arriva
   qui quando la rete torna (pomodoro_core.js, la coda). Il telefono manda
   quanti millisecondi sono passati fra il tocco e l'invio, e qui si
   tolgono da NOW(): la sessione comincia quando e' stato premuto il tasto,
   non quando e' arrivata la richiesta. Una differenza e non un orario,
   cosi' l'orologio del telefono avanti o indietro non conta; con il tetto
   delle dieci ore, oltre il quale nessuna sessione ha senso. Senza il
   campo (la richiesta normale) vale zero: NOW() come sempre. */
function pomo_ritardo(): int {
    return intdiv(sec_int($_POST['ritardo_ms'] ?? 0, 0, POMO_LIMITE_SECONDI * 1000, 0), 1000);
}

/* ==========================================================================
   AJAX ACTIONS
   ========================================================================== */
if (isset($_GET['ajax'])) {
    $ajax = $_GET['ajax'];

    /* Le sessioni si avviano, si fermano e si cancellano solo con il token
       della sessione corrente: senza, la richiesta viene rifiutata. */
    if (strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        sec_guard_write((int)($utente_corrente['id'] ?? 0), 'pomodoro', 0, 300, 60);
    }
    /* Con GET si può solo leggere lo stato: le altre azioni sono POST. */
    sec_solo_post_se_scrive(sec_str($ajax, 30), ['stato', 'giornata', 'ripeti']);

    /* Lo stato, cosi' com'e' adesso. Lo chiede il controllo periodico del
       motore (per accorgersi di cosa e' stato fatto da un altro dispositivo)
       ed e' la stessa identica cosa che la pagina si porta dentro al
       caricamento: una sola funzione la costruisce, quindi non possono
       raccontarla in due modi diversi. E' una lettura, non una scrittura,
       percio' non passa dal token. */
    if ($ajax === 'stato') {
        pomo_json(['success' => true, 'stato' => pomo_leggi_stato((int)$current_user_id)]);
    }

    if ($ajax === 'giornata') {
        pomo_json(['success' => true, 'giornata' => pomo_giornata((int)$current_user_id)]);
    }

    /* Quello che si ripete (lib/piano_ripete.php): l'elenco, salvare o togliere un progetto, e i minuti di oggi di un
       blocco del calendario. Dopo una scrittura la risposta porta gia' la giornata nuova. */
    if ($ajax === 'ripeti') {
        pomo_json(['success' => true, 'ripeto' => array_map('pomo_con_colore', pr_elenco((int)$current_user_id))]);
    }
    if ($ajax === 'ripeti_salva' || $ajax === 'oggi_min') {
        $uid = (int)$current_user_id; $pid = sec_int($_POST['project_id'] ?? 0, 0);
        if ($pid <= 0 || !sec_owns('projects', $pid, $uid)) pomo_json(['success' => false]);
        if ($ajax === 'ripeti_salva') {
            $sett = sec_str($_POST['settimana'] ?? '', 40);
            $ok = pr_salva($uid, $pid, pr_leggi_settimana($sett), sec_date($_POST['fino'] ?? '', null), sec_date($_POST['salta'] ?? '', null));
            if (!$ok) pomo_json(['success' => false, 'sql' => true]);
        } else {
            $min = sec_int($_POST['minuti'] ?? 0, 0, 600, 0);
            if ($min <= 0) sec_q("DELETE FROM plan_days WHERE user_id = ? AND day = ? AND project_id = ?", [$uid, date('Y-m-d'), $pid], 'isi');
            else {
                sec_q("DELETE FROM plan_days WHERE user_id = ? AND day = ? AND project_id = ? AND kind = 'review'", [$uid, date('Y-m-d'), $pid], 'isi');   // i minuti scelti sono tutti
                sec_q("INSERT INTO plan_days (user_id, day, project_id, kind, minutes, source) VALUES (?,?,?,?,?, 'manual')
                       ON DUPLICATE KEY UPDATE minutes = VALUES(minutes), source = 'manual'", [$uid, date('Y-m-d'), $pid, 'study', $min], 'isisi');
            }
        }
        pomo_json(['success' => true, 'giornata' => pomo_giornata($uid), 'ripeto' => array_map('pomo_con_colore', pr_elenco($uid))]);
    }

    /* Obiettivo, promemoria, durate dei progetti: tutto insieme (lib/pomodoro_prefs.php). */
    if ($ajax === 'salva_prefs') {
        $ok = pomo_prefs_salva((int)$current_user_id, json_decode((string)($_POST['prefs'] ?? ''), true));
        pomo_json(['success' => $ok]);
    }

    /* «Ho continuato a studiare»: la pausa dimenticata conta come studio e la sessione va avanti.
       duration_seconds prima di resume_time: MySQL assegna nell'ordine in cui e' scritto. */
    if ($ajax === 'conta_pausa') {
        $sid = sec_int($_POST['session_id'] ?? 0, 1);
        if (!sec_owns('pomodoro_sessions', $sid, (int)$current_user_id)) pomo_json(['success' => false]);
        $rit = pomo_ritardo();
        sec_q("UPDATE pomodoro_sessions
               SET duration_seconds = COALESCE(duration_seconds,0) + GREATEST(0, TIMESTAMPDIFF(SECOND, COALESCE(resume_time, NOW()), NOW() - INTERVAL ? SECOND)),
                   status = NULL, resume_time = NOW() - INTERVAL ? SECOND
               WHERE id=? AND user_id=? AND end_time IS NULL AND status='pausa'", [$rit, $rit, $sid, (int)$current_user_id]);
        pomo_json(['success' => true]);
    }

    if ($ajax === 'start') {
        $mode = sec_int($_POST['mode'] ?? 0, 0, 1);
        /* 1..600: senza un tetto "durata 999999999" finiva nel database com'era */
        $durataMin = $mode === 0 ? sec_int($_POST['durata_minuti'] ?? 25, 1, 600, 25) : null;
        $progettoId = sec_int($_POST['project_id'] ?? 0, 0);
        /* «ho iniziato prima»: quanti secondi fa, oltre al ritardo della rete */
        $prima = sec_int($_POST['prima_sec'] ?? 0, 0, POMO_LIMITE_SECONDI, 0);
        /* 0 = durata solo per questa volta (fino a un'ora, o quella propria del progetto): non diventa la solita */
        $ricorda = sec_int($_POST['ricorda'] ?? 1, 0, 1, 1) === 1;

        /* il progetto dev'essere suo: stessa verifica di prima, detta con la
           funzione che il documento indica per questo scopo */
        if ($progettoId > 0 && !sec_owns('projects', $progettoId, (int)$current_user_id)) $progettoId = 0;
        /* null e non la stringa 'NULL': con un segnaposto il valore non viene piu'
           incollato nella query, quindi il NULL va passato come valore vero. */
        $progVal = $progettoId > 0 ? $progettoId : null;
        $durVal = $durataMin !== null ? $durataMin : null;

        /* Due dispositivi, due tasti avvia: senza questo controllo nascevano
           due sessioni aperte insieme, e da quel momento i totali per progetto
           contavano due volte lo stesso tempo. La verifica va fatta QUI e non
           sul telefono: solo il server vede tutti i dispositivi insieme, e fra
           il controllo del client e la sua scrittura ci passa la rete.
           Chi viene rifiutato riceve indietro lo stato vero, cosi' puo'
           mostrarlo invece della propria intenzione. */
        $giaAperta = sec_one("SELECT id FROM pomodoro_sessions
                              WHERE user_id=? AND end_time IS NULL ORDER BY id DESC LIMIT 1",
                             [(int)$current_user_id]);
        if ($giaAperta) {
            pomo_json([
                'success'   => false,
                'conflitto' => 'sessione_gia_attiva',
                'stato'     => pomo_leggi_stato((int)$current_user_id),
            ]);
        }

        sec_q("INSERT INTO pomodoro_sessions (user_id, `mode`, start_time, project_id, planned_duration_min, duration_seconds)
               VALUES (?, ?, NOW() - INTERVAL ? SECOND, ?, ?, 0)", [(int)$current_user_id, $mode, pomo_ritardo() + $prima, $progVal, $durVal]);
        $newId = sec_insert_id();

        // ricorda ultima modalità/durata scelta
        $durForSettings = $durataMin ?: 25;
        /* la parte finale c'e' solo in modalita' pomodoro: si aggiunge alla query E
           ai parametri insieme, cosi' il numero dei ? resta pari a quello dei valori */
        $sqlImp = "INSERT INTO pomodoro_settings (user_id, last_mode, last_pomodoro_duration_min)
                   VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE last_mode=?";
        $parImp = [(int)$current_user_id, $mode, $durForSettings, $mode];
        if ($mode === 0 && $ricorda) { $sqlImp .= ", last_pomodoro_duration_min=?"; $parImp[] = $durForSettings; }
        sec_q($sqlImp, $parImp);

        $row = sec_one("SELECT id, start_time FROM pomodoro_sessions WHERE id=?", [$newId]);
        pomo_json(['success' => true, 'session_id' => (int)$newId, 'data_inizio' => $row['start_time']]);
    }

    if ($ajax === 'set_project') {
        $sid = sec_int($_POST['session_id'] ?? 0, 1);
        if (!sec_owns('pomodoro_sessions', $sid, (int)$current_user_id)) pomo_json(['success' => false]);
        $newProjectId = sec_int($_POST['project_id'] ?? 0, 0);
        if ($newProjectId > 0) {
            $chkRow = sec_one("SELECT color FROM projects WHERE id=? AND user_id=?", [$newProjectId, (int)$current_user_id]);
            if (!$chkRow) { pomo_json(['success' => false]); }
            sec_q("UPDATE pomodoro_sessions SET project_id=? WHERE id=? AND user_id=? AND end_time IS NULL",
                  [$newProjectId, $sid, (int)$current_user_id]);
            pomo_json(['success' => true, 'color' => pomo_color($chkRow['color'])]);
        } else {
            /* era "proyecto_id", colonna che non esiste: la query falliva sempre in
               silenzio, quindi togliere il progetto da una sessione in corso non
               aveva alcun effetto. Il nome giusto e' project_id. */
            sec_q("UPDATE pomodoro_sessions SET project_id=NULL WHERE id=? AND user_id=? AND end_time IS NULL",
                  [$sid, (int)$current_user_id]);
            pomo_json(['success' => true, 'color' => '']);
        }
    }

    if ($ajax === 'pausa_task') {
        $sid = sec_int($_POST['session_id'] ?? 0, 1);
        if (!sec_owns('pomodoro_sessions', $sid, (int)$current_user_id)) pomo_json(['success' => false]);
        /* 0..24 ore in secondi: oltre e' un errore del client, non un dato */
        $tempoEsatto = sec_float($_POST['tempo_esatto'] ?? 0, 0, 86400, 0);
        
        /* resume_time resta valorizzato: da in pausa non serve piu' a contare il
           segmento (il tempo e' fermo, lo ignorano sia il client sia lo stato), e
           diventa il MOMENTO DELLA PAUSA. Serve a «interrompi»: finire un
           pomodoro dopo una lunga pausa deve chiuderlo a quando e' stato messo
           in pausa, non all'ora in cui si preme Fine (con quella la durata era
           giusta ma l'orario di fine no, e modificandola si ricalcolava male). */
        sec_q("UPDATE pomodoro_sessions
               SET duration_seconds = ?, status = 'pausa', resume_time = NOW() - INTERVAL ? SECOND
               WHERE id=? AND user_id=? AND end_time IS NULL",
              [$tempoEsatto, pomo_ritardo(), $sid, (int)$current_user_id]);

        $row = sec_one("SELECT duration_seconds FROM pomodoro_sessions WHERE id=?", [$sid]);
        pomo_json(['success' => true, 'durata_secondi' => $row ? (int)$row['duration_seconds'] : 0]);
    }

    if ($ajax === 'riprendi_task') {
        $sid = sec_int($_POST['session_id'] ?? 0, 1);
        if (!sec_owns('pomodoro_sessions', $sid, (int)$current_user_id)) pomo_json(['success' => false]);
        sec_q("UPDATE pomodoro_sessions SET status=NULL, resume_time=NOW() - INTERVAL ? SECOND
               WHERE id=? AND user_id=? AND end_time IS NULL AND status='pausa'", [pomo_ritardo(), $sid, (int)$current_user_id]);
        $row = sec_one("SELECT resume_time FROM pomodoro_sessions WHERE id=?", [$sid]);
        pomo_json(['success' => true, 'data_ripresa' => $row ? $row['resume_time'] : date('Y-m-d H:i:s')]);
    }

    if ($ajax === 'interrompi') {
        $sid = sec_int($_POST['session_id'] ?? 0, 1);
        if (!sec_owns('pomodoro_sessions', $sid, (int)$current_user_id)) pomo_json(['success' => false]);
        $elimina = sec_bool($_POST['elimina'] ?? 0);
        if ($elimina) {
            sec_q("DELETE FROM pomodoro_sessions WHERE id=? AND user_id=?", [$sid, (int)$current_user_id]);
        } else {
            /* end_time IS NULL: una sessione gia' chiusa non si richiude. Con
               la coda puo' arrivare due volte la stessa azione (la rete cade
               dopo che il server l'ha ricevuta), e la seconda riscriveva
               l'ora di fine e aggiungeva altro tempo. */
            $rit = pomo_ritardo();
            sec_q("UPDATE pomodoro_sessions
                   SET duration_seconds = COALESCE(duration_seconds,0) + CASE WHEN status='pausa' THEN 0 ELSE GREATEST(0, TIMESTAMPDIFF(SECOND, COALESCE(resume_time, start_time), NOW() - INTERVAL ? SECOND)) END,
                       end_time = CASE WHEN status='pausa'
                                       THEN COALESCE(resume_time, DATE_ADD(start_time, INTERVAL COALESCE(duration_seconds,0) SECOND))
                                       ELSE NOW() - INTERVAL ? SECOND END,
                       status='interrotto',
                       resume_time = NULL
                   WHERE id=? AND user_id=? AND end_time IS NULL", [$rit, $rit, $sid, (int)$current_user_id]);
        }
        pomo_json(['success' => true]);
    }

    if ($ajax === 'segna_completato') {
        $sid = sec_int($_POST['session_id'] ?? 0, 1);
        if (!sec_owns('pomodoro_sessions', $sid, (int)$current_user_id)) pomo_json(['success' => false]);
        sec_q("UPDATE pomodoro_sessions SET end_time = DATE_ADD(COALESCE(resume_time, start_time), INTERVAL ((planned_duration_min * 60) - COALESCE(duration_seconds, 0)) SECOND), status='completato', duration_seconds = planned_duration_min * 60, resume_time = NULL WHERE id=? AND user_id=? AND end_time IS NULL",
              [$sid, (int)$current_user_id]);
        $row = sec_one("SELECT end_time FROM pomodoro_sessions WHERE id=?", [$sid]);
        pomo_json(['success' => true, 'data_fine' => $row ? $row['end_time'] : null]);
    }

    if ($ajax === 'estendi') {
        $sid = sec_int($_POST['session_id'] ?? 0, 1);
        if (!sec_owns('pomodoro_sessions', $sid, (int)$current_user_id)) pomo_json(['success' => false]);
        $rit = pomo_ritardo();
        sec_q("UPDATE pomodoro_sessions
               SET duration_seconds = COALESCE(duration_seconds,0) + GREATEST(0, TIMESTAMPDIFF(SECOND, end_time, NOW() - INTERVAL ? SECOND)),
                   end_time = GREATEST(end_time, NOW() - INTERVAL ? SECOND)
               WHERE id=? AND user_id=? AND status='completato'", [$rit, $rit, $sid, (int)$current_user_id]);
        $row = sec_one("SELECT end_time, duration_seconds FROM pomodoro_sessions WHERE id=?", [$sid]);
        pomo_json(['success' => true, 'data_fine' => $row ? $row['end_time'] : null, 'durata_secondi' => $row ? (int)$row['duration_seconds'] : 0]);
    }

    if ($ajax === 'archivia_completato') {
        $sid = sec_int($_POST['session_id'] ?? 0, 1);
        if (!sec_owns('pomodoro_sessions', $sid, (int)$current_user_id)) pomo_json(['success' => false]);
        sec_q("UPDATE pomodoro_sessions SET status='archiviato' WHERE id=? AND user_id=? AND status='completato'",
              [$sid, (int)$current_user_id]);
        pomo_json(['success' => true]);
    }

    if ($ajax === 'avvia_pausa') {
        $progettoId = sec_int($_POST['project_id'] ?? 0, 0);
        $durataMin = sec_int($_POST['durata_minuti'] ?? 5, 1, 600, 5);
        $progVal = $progettoId > 0 ? $progettoId : null;
        $rit = pomo_ritardo();
        sec_q("INSERT INTO pomodoro_current_breaks (user_id, start_time, planned_duration_min, project_id)
               VALUES (?, NOW() - INTERVAL ? SECOND, ?, ?)
               ON DUPLICATE KEY UPDATE start_time = NOW() - INTERVAL ? SECOND, planned_duration_min=?, project_id=?",
              [(int)$current_user_id, $rit, $durataMin, $progVal, $rit, $durataMin, $progVal]);
        sec_q("UPDATE pomodoro_settings SET last_break_duration_min=? WHERE user_id=?",
              [$durataMin, (int)$current_user_id]);
        pomo_json(['success' => true]);
    }

    if ($ajax === 'fine_pausa') {
        sec_q("DELETE FROM pomodoro_current_breaks WHERE user_id=?", [(int)$current_user_id]);
        pomo_json(['success' => true]);
    }

    if ($ajax === 'salva_preset') {
        $tipo = sec_enum($_POST['tipo'] ?? null, ['pomodoro', 'pausa'], 'pomodoro');
        $minuti = sec_int($_POST['minuti'] ?? 0, 1, 600, 1);
        sec_q("INSERT IGNORE INTO pomodoro_custom_durations (user_id, type, minutes) VALUES (?, ?, ?)",
              [(int)$current_user_id, $tipo, $minuti]);
        pomo_json(['success' => true]);
    }

    if ($ajax === 'elimina_preset') {
        $tipo = sec_enum($_POST['tipo'] ?? null, ['pomodoro', 'pausa'], 'pomodoro');
        $minuti = sec_int($_POST['minuti'] ?? 0, 1, 600, 1);
        sec_q("DELETE FROM pomodoro_custom_durations WHERE user_id=? AND type=? AND minutes=?",
              [(int)$current_user_id, $tipo, $minuti]);

        // se la durata eliminata era quella "ultima usata" salvata per l'utente, la
        // riportiamo al default di fabbrica (25 pomodoro / 5 pausa): altrimenti al
        // prossimo caricamento della pagina ricompariva un valore ormai eliminato
        $defaultMin = ($tipo === 'pausa') ? 5 : 25;
        $col = ($tipo === 'pausa') ? 'last_break_duration_min' : 'last_pomodoro_duration_min';
        /* $col non puo' essere un segnaposto: i nomi di colonna non si legano, si
           scrivono. Qui e' sicuro perche' esce da un ternario con due valori fissi,
           non dall'esterno - ed e' l'unico punto della pagina in cui resta cosi'. */
        sec_q("UPDATE pomodoro_settings SET $col = ? WHERE user_id=? AND $col = ?",
              [$defaultMin, (int)$current_user_id, $minuti]);

        pomo_json(['success' => true]);
    }

    if ($ajax === 'set_last_duration') {
        // salva subito la durata scelta come preferenza, senza aspettare l'avvio di
        // una sessione: appena selezioni un valore nel popup, resta lì anche dopo un refresh
        $tipo = sec_enum($_POST['tipo'] ?? null, ['pomodoro', 'pausa'], 'pomodoro');
        $minuti = sec_int($_POST['minuti'] ?? 0, 1, 600, 1);
        $col = ($tipo === 'pausa') ? 'last_break_duration_min' : 'last_pomodoro_duration_min';
        // vale la stessa nota di sopra su $col
        sec_q("UPDATE pomodoro_settings SET $col = ? WHERE user_id=?", [$minuti, (int)$current_user_id]);
        pomo_json(['success' => true]);
    }

    if ($ajax === 'chiudi_avviso') {
        /* L'avviso "non e' stato terminato correttamente" deve sparire per
           sempre una volta letto, anche cambiando dispositivo: percio' il segno
           di lettura sta nel database e non in un cookie. 'abbandonato' vuol
           dire "chiuso d'ufficio e ancora da dire all'utente"; letto l'avviso
           diventa una normale sessione interrotta. */
        $sid = sec_int($_POST['session_id'] ?? 0, 1);
        if (!sec_owns('pomodoro_sessions', $sid, (int)$current_user_id)) pomo_json(['success' => false]);
        sec_q("UPDATE pomodoro_sessions SET status='interrotto' WHERE id=? AND user_id=? AND status='abbandonato'",
              [$sid, (int)$current_user_id]);
        pomo_json(['success' => true]);
    }

    if ($ajax === 'set_display_style') {
        $stile = sec_enum($_POST['stile'] ?? null, ['cerchio', 'clessidra', 'tempo'], 'cerchio');
        sec_q("UPDATE pomodoro_settings SET last_display_style=? WHERE user_id=?", [$stile, (int)$current_user_id]);
        pomo_json(['success' => true]);
    }

    pomo_json(['success' => false, 'error' => t('pomodoro.azione_sconosciuta')]);
}

/* ==========================================================================
   IMPOSTAZIONI UTENTE (crea riga default se non esiste)
   ========================================================================== */
$imp = sec_one("SELECT * FROM pomodoro_settings WHERE user_id=?", [(int)$current_user_id]);
if (!$imp) {
    sec_q("INSERT INTO pomodoro_settings (user_id) VALUES (?)", [(int)$current_user_id]);
    $imp = ['last_mode' => 0, 'last_pomodoro_duration_min' => 25, 'last_break_duration_min' => 5, 'last_display_style' => 'cerchio'];
}

$presetsPomodoro = [25, 50];
$presetsPausa = [5, 10];
foreach (sec_all("SELECT type, minutes FROM pomodoro_custom_durations WHERE user_id=?", [(int)$current_user_id]) as $cpRow) {
    if ($cpRow['type'] === 'pomodoro' && !in_array((int)$cpRow['minutes'], $presetsPomodoro)) $presetsPomodoro[] = (int)$cpRow['minutes'];
    if ($cpRow['type'] === 'pausa' && !in_array((int)$cpRow['minutes'], $presetsPausa)) $presetsPausa[] = (int)$cpRow['minutes'];
}
sort($presetsPomodoro); sort($presetsPausa);

$statoCorrente = pomo_leggi_stato((int)$current_user_id);

$preselectProjectId = sec_int($_GET['project_id'] ?? 0, 0);
$preselectInfo = null;
if ($preselectProjectId > 0) {
    $preselectInfo = sec_one("SELECT id, name, color FROM projects WHERE id=? AND user_id=?",
                             [$preselectProjectId, (int)$current_user_id]);
}

/* richiesta 17: mappa id -> catena antenati (max 3: nonno, padre, progetto)
   per mostrare "nonno • padre • progetto" nel tag del progetto collegato */
$pomoProjMap = [];
$pomoProjUuid = [];
$pomoAlbero = [];   // [id, padre, colore, completato]: la scelta di cosa ripetere
foreach (sec_all("SELECT id, uuid, name, parent_id, color, status FROM projects WHERE user_id = ? ORDER BY custom_order, id", [(int)$current_user_id]) as $pmRow) {
    $pomoAlbero[] = [(int)$pmRow['id'], (int)$pmRow['parent_id'], pomo_color($pmRow['color']), $pmRow['status'] === 'completed' ? 1 : 0];
    $pomoProjMap[(int)$pmRow['id']] = ['name' => $pmRow['name'], 'parent' => $pmRow['parent_id'] === null ? 0 : (int)$pmRow['parent_id']];
    $pomoProjUuid[(int)$pmRow['id']] = (string)$pmRow['uuid'];
}
$pomoProjPaths = [];
foreach ($pomoProjMap as $pid => $info) {
    $chain = []; $cur = $pid; $guard = 0;
    while ($cur > 0 && isset($pomoProjMap[$cur]) && $guard < 40) {
        array_unshift($chain, $pomoProjMap[$cur]['name']);
        $cur = $pomoProjMap[$cur]['parent'];
        $guard++;
    }
    $pomoProjPaths[$pid] = array_slice($chain, -3);
}

/* dati js: stato iniziale.
   La parte che riguarda il pomodoro (sessione, pausa, ultima chiusa, avviso,
   impronta) arriva dalla stessa funzione che risponde a ?ajax=stato: la
   pagina appena aperta e il controllo periodico leggono la stessa cosa. */
$jsState = $statoCorrente + [
    /* 'settings' non si ripete qui: arriva gia' dentro $statoCorrente,
       che e' la stessa pomo_leggi_stato() usata dalla barra sulle altre
       pagine — un solo posto che legge le durate salvate, non due che
       rischiano di scostarsi. */
    'presets_pomodoro' => $presetsPomodoro, 'presets_pausa' => $presetsPausa,
    'preselect' => $preselectInfo ? ['id' => (int)$preselectInfo['id'], 'name' => $preselectInfo['name'], 'color' => pomo_color($preselectInfo['color'])] : null,
    'project_paths' => $pomoProjPaths,
    'project_uuids' => (object)$pomoProjUuid,
    'progetti' => $pomoAlbero,
    'giornata' => pomo_giornata((int)$current_user_id),
    'limite' => POMO_LIMITE_SECONDI,
    'prefs' => pomo_prefs_json(pomo_prefs_leggi($imp)) ?? null,
];
?>
<!DOCTYPE html>
<html lang="<?php echo htmlspecialchars(standout_lingua(), ENT_QUOTES); ?>">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1">
<title>Pomodoro</title>
<meta name="csrf-token" content="<?php echo sec_h(sec_csrf_token()); ?>">
<script src="../_assets/js/standout_fetch.js?v=<?php echo @filemtime(__DIR__ . '/../_assets/js/standout_fetch.js') ?: time(); ?>"></script>
<!-- Il motore del pomodoro: stato, matematica del tempo e chiamate al server.
     Lo stesso file che usera' la barra sulle altre pagine, cosi' le due viste
     non possono divergere. -->
<script src="pomodoro_core.js?v=<?php echo @filemtime(__DIR__ . '/pomodoro_core.js') ?: time(); ?>"></script>
<link rel="stylesheet" href="<?php echo PWA_BASE; ?>_assets/ui/base.css?v=<?php echo @filemtime(__DIR__ . '/../_assets/ui/base.css') ?: 1; ?>">
<link rel="stylesheet" href="<?php echo PWA_BASE; ?>projects/foglio_vetro.css?v=<?php echo @filemtime(__DIR__ . '/foglio_vetro.css') ?: 1; ?>">
<link rel="stylesheet" href="<?php echo PWA_BASE; ?>projects/pomodoro.css?v=<?php echo @filemtime(__DIR__ . '/pomodoro.css') ?: 1; ?>">
<?php
/* Le stringhe che servono al JavaScript di questa pagina. Solo i due gruppi
   che usa davvero: il dizionario intero sono migliaia di voci. */
/* Le stringhe che servono al JavaScript di questa pagina. Il gruppo 'todo'
   c'e' perche' il post-it monta todo_widget, che chiama T('todo.…'): senza,
   il foglietto mostrava <<todo.niente_da_fare>> al posto del testo. Non si
   passa tutto il dizionario perche' sono migliaia di voci. */
echo standout_i18n_json(['comune', 'pomodoro', 'todo']);
?>
</head>
<body data-phase="idle" data-vista="tempo">
<?php
/* La pagina e' una schermata sola del colore del progetto: cosa si vede lo decide body[data-phase]
   (pomodoro_pagina.js). I colori li scrive subito il JS, prima del primo disegno. */
$ic = [
    'orologio' => '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.6V12l3 1.9"/>',
    'campana'  => '<path d="M6 9.5a6 6 0 0 1 12 0c0 5.5 2 6.5 2 7H4c0-.5 2-1.5 2-7"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/>',
    'spunte'   => '<path d="M4 7l2.2 2.2L10 5.5"/><path d="M4 17l2.2 2.2L10 15.5"/><path d="M13 7.5h7M13 17.5h7"/>',
    'cless'    => '<path d="M6 2h12M6 22h12M6 2v3.3c0 .6.24 1.2.66 1.6L12 12l5.34-5.1c.42-.4.66-1 .66-1.6V2M18 22v-3.3c0-.6-.24-1.2-.66-1.6L12 12l-5.34 5.1c-.42.4-.66 1-.66 1.6V22"/>',
];
$svg = fn($n, $extra = '') => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' . $extra . '>' . $ic[$n] . '</svg>';
$pausaIc = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4.5" width="4.2" height="15" rx="1.4"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.4"/></svg>';
$fermaIc = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="3"/></svg>';
$viaIc = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>';
?>
<?php include __DIR__ . '/../partials/sidebar.html'; ?>

<main class="pp" id="pp">
    <header class="pp-top">
        <div class="pp-modo" id="modeSwitch">
            <button type="button" data-mode="0"><?php te('pomodoro.timer'); ?></button>
            <button type="button" data-mode="1"><?php te('pomodoro.cronometro'); ?></button>
        </div>
        <button type="button" class="pp-ic" id="ppVista">
            <svg data-v="cerchio" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/></svg>
            <?php echo $svg('cless', ' data-v="clessidra"'); ?>
            <svg data-v="tempo" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5 6.5 7.5V17"/><path d="M12 10.2v.01M12 14.8v.01"/><path d="M16 9.3c.3-1.2 1.2-1.8 2.2-1.8 1.3 0 2.2.9 2.2 2.100 0 2.2-4.4 4-4.4 7.4h4.6"/></svg>
        </button>
        <button type="button" class="pp-ic" id="pomoTodoBtn" aria-label="<?php te('pomodoro.attivita'); ?>" title="<?php te('pomodoro.attivita'); ?>"><?php echo $svg('spunte'); ?></button>
        <button type="button" class="pp-ic pp-fermo" id="ppCampana" aria-label="<?php te('pomodoro.pp_promemoria'); ?>" title="<?php te('pomodoro.pp_promemoria'); ?>"><?php echo $svg('campana'); ?></button>
        <button type="button" class="pp-ic pp-fermo pp-storico" data-on-click="window.openPomodoroStorico({scope:'all'})" aria-label="<?php te('pomodoro.storico'); ?>" title="<?php te('pomodoro.storico'); ?>"><?php echo $svg('orologio'); ?></button>
        <?php /* pallino del profilo, in fila con i pulsanti dell'intestazione */ $fr_widget_inline = true; include __DIR__ . '/../partials/notifiche_widget.php'; ?>
    </header>

    <div class="pp-mezzo">
        <div class="pp-chi">
            <?php
                $ps_id = 'pomo'; $ps_selected_id = 0; $ps_selected_name = ''; $ps_selected_color = null;
                $ps_placeholder = t('pomodoro.nessun_progetto_collegato'); $ps_title = t('pomodoro.collega_progetto');
                $ps_show_all_option = true; $ps_all_option_label = t('pomodoro.nessun_progetto'); $ps_allow_create = true;
                $ps_hidden_name = 'pomo_project_id';
                $ps_trigger_class = 'ps-trigger-pill';
                include __DIR__ . '/project_selector.php';
            ?>
        </div>
        <h1 class="pp-pausa-t"><?php te('pomodoro.pausa'); ?></h1>

        <div class="pp-quadro">
            <div class="pp-grande">
                <button type="button" id="ppGrande" data-n="5" aria-label="<?php te('pomodoro.durata'); ?>"><?php echo ((int)$imp['last_mode'] === 1) ? '00:00' : ((int)$imp['last_pomodoro_duration_min'] . ':00'); ?></button>
                <span class="pp-filo"><i id="ppFiloDentro"></i></span>
                <span class="pp-sotto" id="ppSotto"></span>
            </div>
            <div class="pp-anello">
                <svg viewBox="0 0 214 214" aria-hidden="true"><circle class="p" cx="107" cy="107" r="100"/><circle class="v" id="ringProgress" cx="107" cy="107" r="100" stroke-dasharray="628.3" stroke-dashoffset="628.3" transform="rotate(-90 107 107)"/></svg>
                <div><b id="ringTime" data-n="5"></b><span id="ringSub"></span></div>
            </div>
            <div class="pp-cless"><?php include __DIR__ . '/clessidra.php'; ?></div>
        </div>

        <?php include __DIR__ . '/pausa_scena.php'; ?>
        <p class="pp-consiglio"><?php te('pomodoro.pausa_consiglio_' . random_int(1, 6)); ?></p>

        <!-- la spia della coda: azioni fatte senza rete che aspettano di partire (pomodoro_core.js) -->
        <div class="pomo-coda" id="pomoCoda" role="status" aria-live="polite" hidden>
            <span class="pomo-coda-giro" aria-hidden="true"></span><span class="pomo-coda-testo"></span>
        </div>

        <div class="pp-tasti idle">
            <button type="button" class="pp-via" id="startBtn"><?php te('pomodoro.start'); ?></button>
            <button type="button" class="pp-link" id="ppPrima"><?php te('pomodoro.pp_prima'); ?></button>
        </div>
        <div class="pp-tasti running">
            <button type="button" class="pp-tondo" id="midPauseBtn" aria-label="<?php te('pomodoro.pausa'); ?>" title="<?php te('pomodoro.pausa'); ?>"><?php echo $pausaIc; ?></button>
            <button type="button" class="pp-tondo pp-ferma" aria-label="<?php te('pomodoro.interrompi'); ?>" title="<?php te('pomodoro.interrompi'); ?>"><?php echo $fermaIc; ?></button>
        </div>
        <div class="pp-tasti paused_task">
            <button type="button" class="pp-tondo pieno" id="resumeBtn" aria-label="<?php te('pomodoro.riprendi'); ?>" title="<?php te('pomodoro.riprendi'); ?>"><?php echo $viaIc; ?></button>
            <button type="button" class="pp-tondo pp-ferma" aria-label="<?php te('pomodoro.interrompi'); ?>" title="<?php te('pomodoro.interrompi'); ?>"><?php echo $fermaIc; ?></button>
        </div>
        <div class="pp-tasti pausa">
            <button type="button" class="pp-via" id="ppPausaVia"><?php te('pomodoro.la_inizia'); ?></button>
            <button type="button" class="pp-link" id="ppPausaBasta"><?php te('pomodoro.nt_b_fine'); ?></button>
        </div>
        <p class="pp-tocca" aria-hidden="true"><?php te('pomodoro.pp_tocca'); ?></p>

        <section class="pp-dim">
            <h2 id="ppDimT"></h2><p id="ppDimS"></p>
            <button type="button" id="ppDimVai"><b><?php te('pomodoro.pp_vai'); ?></b><small id="ppDim1"></small></button>
            <button type="button" id="ppDimFine"><b id="ppDim2T"></b><small id="ppDim2"></small></button>
            <button type="button" id="ppDimConta"><b><?php te('pomodoro.pp_conta'); ?></b><small id="ppDim3"></small></button>
        </section>
    </div>

    <div class="pp-basso">
        <div class="pp-fare-testa"><button type="button" id="ppFareT"></button><button type="button" id="ppFarePiu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><?php te('comune.aggiungi'); ?></button></div>
        <ul id="ppRecenti"></ul>
        <button type="button" class="pp-oggi" id="ppOggi">
            <span><?php te('pomodoro.st_oggi'); ?></span><b id="ppOggiTot"></b>
            <span class="pp-riga-oggi" id="ppOggiRiga"></span>
        </button>
    </div>

    <section class="pp-fine">
        <p class="t"><?php te('pomodoro.pp_fatto'); ?></p>
        <b class="n" id="ppFineDur"></b>
        <p class="chi"><i></i><b id="ppFineNome"></b><span id="ppFineOre"></span></p>
        <button type="button" class="extra" id="overtimeChip"><b id="overtimeValue">+ 00:00</b><span><?php te('pomodoro.pp_ancora'); ?></span></button>
        <div class="conti">
            <p><span><?php te('pomodoro.st_oggi'); ?></span><b id="ppFineOggi"></b></p>
            <p><span id="ppFineSettN"></span><b id="ppFineSett"></b></p>
        </div>
        <button type="button" class="pausa" id="ppFinePausa"></button>
        <button type="button" class="chiudi" id="ppFineChiudi"><?php te('pomodoro.nt_b_fine'); ?></button>
    </section>
</main>

<!-- i fogli (durata, anello, ho iniziato prima, obiettivo): li riempie pomodoro_pagina.js -->
<div class="pp-velo" id="ppVelo"><div class="pp-foglio" id="ppFoglio" role="dialog" aria-modal="true"></div></div>

<div class="confirm-overlay" id="confirmOverlay">
    <div class="confirm-box">
        <div class="confirm-title" id="confirmTitle"><?php te('pomodoro.salvare_sessione'); ?></div>
        <div class="confirm-msg" id="confirmMsg"></div>
        <div class="confirm-actions">
            <button type="button" class="confirm-btn" data-on-click="closeConfirm(false)"><?php te('comune.no'); ?></button>
            <button type="button" class="confirm-btn confirm-btn-primary" data-on-click="closeConfirm(true)"><?php te('pomodoro.si_salva'); ?></button>
        </div>
    </div>
</div>

<!-- Popup di scelta: stesso riquadro del "salvare la sessione?" ma con un
     numero variabile di vie d'uscita, costruite dal JS. Serve a fine tempo
     (chiudi / pausa / continua) e all'interruzione anticipata (pausa /
     chiudi). Non ha una X: chiudere senza scegliere lascerebbe il pomodoro
     in uno stato che l'utente non ha deciso. -->
<div class="confirm-overlay" id="choiceOverlay">
    <div class="confirm-box">
        <div class="confirm-title" id="choiceTitle"></div>
        <div class="confirm-msg" id="choiceMsg"></div>
        <div class="choice-actions" id="choiceActions"></div>
    </div>
</div>

<!-- Avviso del pomodoro chiuso d'ufficio. Sta in basso e non blocca niente:
     la pagina e' gia' pronta per un pomodoro nuovo, questo racconta soltanto
     cos'e' successo all'ultimo. Toccandolo si va a correggerlo. -->
<div class="pomo-avviso" id="pomoAvviso" style="display:none;">
    <button type="button" class="pomo-avviso-body" id="pomoAvvisoBody">
        <span class="pomo-avviso-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 8v5"/><path d="M12 16.5v.01"/><circle cx="12" cy="12" r="9"/></svg>
        </span>
        <span class="pomo-avviso-testo" id="pomoAvvisoTesto"></span>
    </button>
    <button type="button" class="pomo-avviso-x" id="pomoAvvisoX" aria-label="<?php te('comune.chiudi'); ?>">
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
    </button>
</div>

<!-- Attività: un post-it con il timer in piccolo e l'elenco di cosa fare durante questo pomodoro. Si apre dal
     tasto con le spunte in alto. -->
<div class="pomo-todo-ov" id="pomoTodoOv">
    <div class="pomo-postit">
        <span class="pomo-postit-tape" aria-hidden="true"></span>
        <div class="pomo-postit-head">
            <span class="pomo-postit-ring">
                <svg viewBox="0 0 36 36"><circle class="pp-track" cx="18" cy="18" r="15"/><circle class="pp-prog" id="pomoTodoRing" cx="18" cy="18" r="15" stroke-dasharray="94.2" stroke-dashoffset="94.2"/></svg>
                <span id="pomoTodoTime">25:00</span>
            </span>
            <button type="button" class="pomo-postit-close" id="pomoTodoClose"><?php te('comune.chiudi'); ?></button>
        </div>
        <div id="pomoTodoList"></div>
    </div>
</div>

<div class="pomo-toast" id="pomoToast"></div>

<?php
    $ph_id = 'pomo';
    include __DIR__ . '/pomodoro_storico.php';
?>

<script nonce="<?php echo sec_nonce(); ?>">
window.STATE0 = <?php echo json_encode($jsState, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE | JSON_PARTIAL_OUTPUT_ON_ERROR); ?>;
</script>
<script src="pomodoro_pagina_logica.js?v=<?php echo @filemtime(__DIR__ . '/pomodoro_pagina_logica.js') ?: time(); ?>"></script>
<script src="ripete.js?v=<?php echo @filemtime(__DIR__ . '/ripete.js') ?: 1; ?>"></script>
<script src="pomodoro_pagina.js?v=<?php echo @filemtime(__DIR__ . '/pomodoro_pagina.js') ?: time(); ?>"></script>
<?php include __DIR__ . '/../planner/todo_widget.php'; ?>
<script nonce="<?php echo sec_nonce(); ?>">
/* Attività del pomodoro: il post-it con il timer in alto e l'elenco di cosa
   fare. Le attività ereditano orario di inizio e progetto del pomodoro, quindi
   nel post-it non ci sono i campi data, ora, durata e progetto. */
(function pomoTodo(){
    var btn   = document.getElementById('pomoTodoBtn');
    var ov    = document.getElementById('pomoTodoOv');
    var list  = document.getElementById('pomoTodoList');
    var close = document.getElementById('pomoTodoClose');
    if (!btn || !ov || !list) return;

    var inst = null;

    function pad2(n){ return (n < 10 ? '0' : '') + n; }
    function today(){
        var d = new Date();
        return d.getFullYear() + '-' + pad2(d.getMonth()+1) + '-' + pad2(d.getDate());
    }
    function nowHM(){
        var d = new Date();
        return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }

    function mount(){
        if (!window.standoutTodo) return;
        /* se il pomodoro ha già un progetto, si vedono le sue attività */
        /* Il progetto del pomodoro: quello scelto adesso nel selettore, o
           quello arrivato nell'indirizzo. La variabile "projectId" non esiste
           in questa pagina: era quello l'errore all'apertura del post-it. */
        var pid = 0;
        /* la variabile della pagina, se è raggiungibile da qui */
        try { if (typeof projectId !== 'undefined' && projectId) pid = parseInt(projectId, 10) || 0; } catch (e) {}
        if (!pid) {
            var hidden = document.querySelector('input[name="project_id"], #ps-value-pomo');
            if (hidden) pid = parseInt(hidden.value, 10) || 0;
        }
        if (!pid) pid = <?php echo (int)($preselectProjectId ?? 0); ?>;

        var opts = {
            scope: pid ? 'project' : 'pomodoro',
            projectId: pid || 0,
            compact: true,
            defaultDate: today(),
            defaultTime: nowHM(),
            defaultProjectId: pid || 0
        };
        inst = window.standoutTodo.mount(list, opts);
    }

    btn.addEventListener('click', function(){
        ov.classList.add('show');
        btn.classList.add('is-on');
        if (!inst) mount(); else inst.load();
        syncRing();
    });
    function hide(){ ov.classList.remove('show'); btn.classList.remove('is-on'); }
    close.addEventListener('click', hide);
    ov.addEventListener('click', function(e){ if (e.target === ov) hide(); });

    /* il timer in piccolo dentro il post-it segue quello grande */
    function syncRing(){
        var big = document.getElementById('ringTime');
        var small = document.getElementById('pomoTodoTime');
        if (big && small) small.textContent = big.textContent;
        var ring = document.getElementById('pomoTodoRing');
        var prog = document.getElementById('ringProgress');
        if (ring && prog) {
            var full = 628.3, mine = 94.2;
            var off = parseFloat(prog.style.strokeDashoffset || full);
            ring.setAttribute('stroke-dashoffset', (off / full * mine).toFixed(1));
        }
    }
    setInterval(function(){ if (ov.classList.contains('show')) syncRing(); }, 1000);

    /* A fine pomodoro: cosa fare delle attività del post-it. */
    window.pomoTodoAskOnFinish = function(){
        if (!inst || !inst.items || !inst.items.length) return;
        var ids = inst.items.map(function(t){ return t.id; });
        var doneCount = inst.items.filter(function(t){ return t.done; }).length;

        var box = document.createElement('div');
        box.className = 'pomo-todo-ov show';
        /* Il titolo era in Georgia: il post-it di progetti e' passato al
           carattere di sistema perche' quello con le grazie e' faticoso da
           leggere su schermo, e questi due foglietti devono essere lo stesso
           oggetto. Le classi fanno il resto, niente stile scritto qui dentro. */
        box.innerHTML = '<div class="pomo-postit" style="max-width:320px">'
            + '<span class="pomo-postit-tape"></span>'
            + '<div class="pomo-postit-titolo">' + T('pomodoro.attivita_di_questo') + '</div>'
            + '<div class="pomo-postit-sub">'
            + T('pomodoro.n_su_n_spuntate', { fatte: doneCount, totale: ids.length }) + '</div>'
            + '<div class="pt-acts"></div></div>';
        document.body.appendChild(box);

        var acts = box.querySelector('.pt-acts');
        function act(label, mode, primary){
            var b = document.createElement('button');
            b.type = 'button';
            b.textContent = label;
            b.className = 'pomo-postit-act' + (primary ? ' is-primary' : '');
            b.addEventListener('click', function(){
                window.standoutTodo.api('pomodoro_close', { mode: mode, ids: ids }).then(function(){
                    box.remove();
                    if (inst) inst.load();
                });
            });
            acts.appendChild(b);
        }
        act(T('pomodoro.elimina_spuntate'), 'done', true);
        act(T('pomodoro.elimina_tutte'), 'all', false);
        act(T('pomodoro.tienile_tutte'), 'keep', false);
    };
})();
</script>
</body>
</html>