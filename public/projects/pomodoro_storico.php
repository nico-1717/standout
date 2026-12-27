<?php
/* ==========================================================================
   POMODORO STORICO — popup riutilizzabile per lo storico delle sessioni
   (include in progetti.php e pomodoro.php). Tutta l'interazione avviene via
   fetch/JSON su questo stesso file, per non dover ricaricare la pagina ogni
   volta che si filtra, ordina, o si carica un'altra pagina di risultati.

   Uso:
     include __DIR__ . '/pomodoro_storico.php';               // renderizza il popup (vuoto)
     window.openPomodoroStorico({ scope: 'all' });  // apre in JS, storico globale
     window.openPomodoroStorico({ scope: 'project', projectId: 5, projectName: 'Tesi' });
   ========================================================================== */

if (!isset($conn) || !$conn) {
    require_once __DIR__ . '/../../lib/bootstrap.php';
    /* auth_check PRIMA di sec_db(): e' quello a caricare security_core.php. */
    require_once __DIR__ . '/../../lib/auth_check.php';
    $current_user_id = (int)$utente_corrente['id'];
    $conn = sec_db();
}

/* Tutte le azioni di questo file arrivano come POST su ?ph_ajax=...: qui il
   token CSRF vale davvero. Prima non c'era nulla, e sono endpoint che
   cancellano sessioni e le spostano fra progetti. */
if (isset($_GET['ph_ajax']) && $_SERVER['REQUEST_METHOD'] === 'POST') {
    sec_guard_write((int)$current_user_id, 'pomodoro_storico', 0, 300, 60);
}
/* Il client chiama sempre con POST: con GET non passa nessuna azione. */
if (isset($_GET['ph_ajax'])) sec_solo_post_se_scrive(sec_str($_GET['ph_ajax'], 30), []);

/* Una sessione come la vuole la pagina (pomodoro_storico_logica.js): i nomi sono
   corti perche' arrivano tutte insieme. */
if (!function_exists('ph_compatta')) {
    function ph_compatta(array $r): array {
        return ['id' => (int)$r['id'], 's' => $r['start_time'], 'f' => $r['end_time'], 'sec' => (int)$r['duration_seconds'],
                'p' => (int)$r['project_id'], 'man' => (int)$r['is_manual'], 'mode' => (int)$r['mode']];
    }
    function ph_leggi(array $ids, int $uid): array {
        if (!$ids) return [];
        return array_map('ph_compatta', sec_all("SELECT id, mode, start_time, end_time, duration_seconds, project_id, is_manual
            FROM pomodoro_sessions WHERE user_id = ? AND id IN (" . implode(',', array_fill(0, count($ids), '?')) . ")", array_merge([$uid], $ids)));
    }
    function ph_ids(string $campo): array {
        return array_slice(array_values(array_unique(array_filter(array_map('intval', explode(',', sec_str($_POST[$campo] ?? '', 200000)))))), 0, 5000);
    }
    /* il progetto scelto dev'essere suo, altrimenti la sessione resta senza */
    function ph_progetto(int $id, int $uid): ?int {
        return ($id > 0 && sec_owns('projects', $id, $uid)) ? $id : null;
    }
    /* Data e ore dal modulo, o null. Le ore devono avere la forma hh:mm; una fine
       prima dell'inizio e' una sessione a cavallo della mezzanotte. */
    function ph_orari(string $data): ?array {
        $inizio = sec_str($_POST['ora_inizio'] ?? '', 5); $fine = sec_str($_POST['ora_fine'] ?? '', 5);
        $forma = '/^([01][0-9]|2[0-3]):[0-5][0-9]$/';
        if ($data === '' || !preg_match($forma, $inizio) || !preg_match($forma, $fine)) return null;
        $da = $data . ' ' . $inizio . ':00'; $a = $data . ' ' . $fine . ':00';
        if (strtotime($a) <= strtotime($da)) $a = date('Y-m-d H:i:s', strtotime($a . ' +1 day'));
        return [$da, $a, max(0, strtotime($a) - strtotime($da))];
    }
    function ph_rispondi(array $dati): void {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        echo json_encode($dati, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        exit();
    }
}

/* -------------------------------------------------------------------------
   AJAX: tutto lo storico, in una volta (27/12/2026)
   Le cinque viste, i filtri con i loro numeri e la ricerca lavorano sulle stesse
   sessioni: chiederle a pezzi voleva dire una richiesta a ogni tocco, e totali
   che non tornavano fra una vista e l'altra. Sono sette valori per riga.
   ------------------------------------------------------------------------- */
if (isset($_GET['ph_ajax']) && $_GET['ph_ajax'] === 'tutto') {
    $uid = (int)$current_user_id;
    $progetti = [];
    foreach (sec_all("SELECT id, name, color, parent_id FROM projects WHERE user_id = ?", [$uid]) as $r) {
        $progetti[(int)$r['id']] = ['nome' => $r['name'], 'colore' => preg_match('/^#[0-9A-Fa-f]{6}$/', (string)$r['color']) ? $r['color'] : '#8E8E93', 'padre' => (int)$r['parent_id']];
    }
    ph_rispondi(['success' => true, 'oggi' => date('Y-m-d'), 'progetti' => (object)$progetti,
        'sessioni' => array_map('ph_compatta', sec_all("SELECT id, mode, start_time, end_time, duration_seconds, project_id, is_manual
            FROM pomodoro_sessions WHERE user_id = ? AND end_time IS NOT NULL ORDER BY start_time DESC, id DESC LIMIT 30000", [$uid]))]);
}

/* AJAX: «va bene cosi'» su una sessione fermata dall'app: gli orari li ha
   confermati lui, e l'avviso non torna piu' */
if (isset($_GET['ph_ajax']) && $_GET['ph_ajax'] === 'conferma') {
    $id = sec_int($_POST['id'] ?? 0, 1);
    sec_q("UPDATE pomodoro_sessions SET is_manual = 1, status = 'archiviato' WHERE id = ? AND user_id = ? AND is_manual = 2", [$id, (int)$current_user_id]);
    ph_rispondi(['success' => true, 'sessioni' => ph_leggi([$id], (int)$current_user_id)]);
}

/* AJAX: eliminare una o piu' sessioni */
if (isset($_GET['ph_ajax']) && $_GET['ph_ajax'] === 'elimina') {
    $ids = ph_ids('ids');
    if (!$ids) ph_rispondi(['success' => false]);
    sec_q("DELETE FROM pomodoro_sessions WHERE user_id = ? AND id IN (" . implode(',', array_fill(0, count($ids), '?')) . ")", array_merge([(int)$current_user_id], $ids));
    ph_rispondi(['success' => true]);
}

/* -------------------------------------------------------------------------
   AJAX: modificarne tante insieme
   Arriva il cambiamento INTERO rispetto a com'erano (progetto, giorno, minuti in
   piu' o in meno), non l'ultimo tocco: si riparte ogni volta dalla copia messa da
   parte alla prima scrittura. Cosi' «+5, +5, -5» non accumula errori, e
   «Ripristina» e' lo stesso conto con tutto a zero.
   ------------------------------------------------------------------------- */
if (isset($_GET['ph_ajax']) && $_GET['ph_ajax'] === 'molti') {
    $uid = (int)$current_user_id;
    $ids = ph_ids('ids');
    if (!$ids) ph_rispondi(['success' => false]);
    sort($ids);
    $firma = md5(implode(',', $ids));
    if (sec_str($_POST['prima'] ?? '', 1) === '1' || ($_SESSION['ph_molti']['firma'] ?? '') !== $firma) {
        $righe = [];
        foreach (sec_all("SELECT id, start_time, end_time, duration_seconds, planned_duration_min, project_id, status, is_manual FROM pomodoro_sessions
                          WHERE user_id = ? AND end_time IS NOT NULL AND id IN (" . implode(',', array_fill(0, count($ids), '?')) . ")", array_merge([$uid], $ids)) as $r) $righe[(int)$r['id']] = $r;
        $_SESSION['ph_molti'] = ['firma' => $firma, 'righe' => $righe];
    }
    $cambiaProg = isset($_POST['project_id']) && $_POST['project_id'] !== '';
    $prog   = $cambiaProg ? ph_progetto(sec_int($_POST['project_id'], 0), $uid) : null;
    $giorno = sec_date($_POST['data'] ?? null, '');
    $sposta = sec_int($_POST['sposta'] ?? 0, -1439, 1439, 0);
    $allunga = sec_int($_POST['allunga'] ?? 0, -1439, 1439, 0);
    foreach ($_SESSION['ph_molti']['righe'] as $id => $r) {
        $da = $r['start_time']; $sec = (int)$r['duration_seconds']; $a = $r['end_time']; $stato = $r['status']; $man = (int)$r['is_manual']; $prev = $r['planned_duration_min'];
        if ($giorno !== '' || $sposta || $allunga) {
            $t = strtotime(($giorno !== '' ? $giorno : substr($da, 0, 10)) . ' ' . substr($da, 11)) + $sposta * 60;
            $sec = max(60, $sec + $allunga * 60);
            $da = date('Y-m-d H:i:s', $t); $a = date('Y-m-d H:i:s', $t + $sec);
            $stato = 'archiviato'; $man = 1; $prev = (int)round($sec / 60);
        }
        sec_q("UPDATE pomodoro_sessions SET start_time = ?, end_time = ?, duration_seconds = ?, planned_duration_min = ?, project_id = ?, status = ?, is_manual = ? WHERE id = ? AND user_id = ?",
              [$da, $a, $sec, $prev, $cambiaProg ? $prog : ph_progetto((int)$r['project_id'], $uid), $stato, $man, $id, $uid]);
    }
    ph_rispondi(['success' => true, 'sessioni' => ph_leggi($ids, $uid)]);
}

/* -------------------------------------------------------------------------
   AJAX: inserimento manuale, anche su piu' giorni con gli stessi orari
   ------------------------------------------------------------------------- */
if (isset($_GET['ph_ajax']) && $_GET['ph_ajax'] === 'manual_insert') {
    $uid = (int)$current_user_id;
    $prog = ph_progetto(sec_int($_POST['project_id'] ?? 0, 0), $uid);
    $nuovi = [];
    foreach (array_slice(array_unique(explode(',', sec_str($_POST['data'] ?? '', 4000))), 0, 100) as $g) {
        $o = ph_orari(sec_date($g, ''));
        if (!$o) ph_rispondi(['success' => false, 'error' => t('pomodoro.storico_compila')]);
        $nuovi[] = $o;
    }
    $ids = [];
    foreach ($nuovi as [$da, $a, $sec]) {
        sec_q("INSERT INTO pomodoro_sessions (user_id, `mode`, start_time, end_time, duration_seconds, planned_duration_min, status, project_id, is_manual)
               VALUES (?, 0, ?, ?, ?, ?, 'archiviato', ?, 1)", [$uid, $da, $a, $sec, (int)round($sec / 60), $prog]);
        $ids[] = (int)sec_insert_id();
    }
    if (in_array(0, $ids, true)) {
        /* Il messaggio del database non torna al client: finisce nel log. */
        sec_log_error('pomodoro_storico', 'inserimento manuale non riuscito');
        ph_rispondi(['success' => false, 'error' => t('pomodoro.storico_errore_salva')]);
    }
    ph_rispondi(['success' => true, 'sessioni' => ph_leggi($ids, $uid)]);
}

/* -------------------------------------------------------------------------
   AJAX: modifica di una sessione
   ------------------------------------------------------------------------- */
if (isset($_GET['ph_ajax']) && $_GET['ph_ajax'] === 'manual_update') {
    $uid = (int)$current_user_id;
    $id = sec_int($_POST['id'] ?? 0, 1);
    /* Qualunque sessione sua si puo' correggere, misurata dal cronometro
       compresa: is_manual racconta la provenienza, non blocca la modifica. */
    if (!sec_owns('pomodoro_sessions', $id, $uid)) ph_rispondi(['success' => false]);
    $o = ph_orari(sec_date($_POST['data'] ?? null, ''));
    if (!$o) ph_rispondi(['success' => false, 'error' => t('pomodoro.storico_compila')]);
    $prog = ph_progetto(sec_int($_POST['project_id'] ?? 0, 0), $uid);

    /* La modifica si salva da sola: alla PRIMA scrittura di ogni apertura si mette
       da parte com'era la riga, ed e' quello che «Ripristina» rimette (edit_reset).
       Sta nella sessione PHP: gli orari misurati tornano con i loro secondi, e la
       copia non la puo' scrivere nessuno da fuori. */
    if (sec_str($_POST['prima'] ?? '', 1) === '1') {
        $_SESSION['ph_prima'] = ['id' => $id, 'riga' => sec_one(
            "SELECT start_time, end_time, duration_seconds, planned_duration_min, project_id, status, is_manual
             FROM pomodoro_sessions WHERE id = ? AND user_id = ?", [$id, $uid])];
    }
    if (sec_str($_POST['solo_progetto'] ?? '', 1) === '1') {
        /* gli orari misurati restano quelli, e la sessione non diventa «manuale» */
        sec_q("UPDATE pomodoro_sessions SET project_id = ? WHERE id = ? AND user_id = ?", [$prog, $id, $uid]);
    } else {
        /* da adesso gli orari li ha decisi l'utente: anche una chiusura d'ufficio
           (2, 'abbandonato') non e' piu' in sospeso */
        sec_q("UPDATE pomodoro_sessions SET start_time = ?, end_time = ?, duration_seconds = ?, planned_duration_min = ?, project_id = ?, status = 'archiviato', is_manual = 1
               WHERE id = ? AND user_id = ?", [$o[0], $o[1], $o[2], (int)round($o[2] / 60), $prog, $id, $uid]);
    }
    ph_rispondi(['success' => true, 'sessioni' => ph_leggi([$id], $uid)]);
}

/* AJAX: «Ripristina» — la sessione torna com'era quando si e' aperta la modifica */
if (isset($_GET['ph_ajax']) && $_GET['ph_ajax'] === 'edit_reset') {
    $uid = (int)$current_user_id;
    $id    = sec_int($_POST['id'] ?? 0, 1);
    $prima = $_SESSION['ph_prima'] ?? null;
    if (!is_array($prima) || (int)($prima['id'] ?? 0) !== $id || empty($prima['riga']) || !sec_owns('pomodoro_sessions', $id, $uid)) ph_rispondi(['success' => false]);
    $r = $prima['riga'];
    sec_q("UPDATE pomodoro_sessions SET start_time = ?, end_time = ?, duration_seconds = ?, planned_duration_min = ?, project_id = ?, status = ?, is_manual = ?
           WHERE id = ? AND user_id = ?",
          [$r['start_time'], $r['end_time'], (int)$r['duration_seconds'], $r['planned_duration_min'], ph_progetto((int)$r['project_id'], $uid), $r['status'], (int)$r['is_manual'], $id, $uid]);
    ph_rispondi(['success' => true, 'sessioni' => ph_leggi([$id], $uid)]);
}

/* ==========================================================================
   IL POPUP (vuoto: lo riempie pomodoro_storico.js quando si apre)
   ========================================================================== */
if (!isset($ph_id)) $ph_id = 'default';
$ph_uid = preg_replace('/[^a-zA-Z0-9_-]/', '', (string)$ph_id);
?>
<?php if (!defined('PH_ASSETS_EMITTED')): define('PH_ASSETS_EMITTED', true); ?>
<link rel="stylesheet" href="<?php echo PWA_BASE; ?>projects/pomodoro_storico.css?v=<?php echo @filemtime(__DIR__ . '/pomodoro_storico.css') ?: 1; ?>">
<?php endif; ?>

<div class="ph-overlay" id="phOverlay" data-ps-uid="manual-<?php echo sec_h($ph_uid); ?>">
    <div class="ph-sheet" role="dialog" aria-modal="true" aria-labelledby="phTitle">
        <div id="phTesta"></div>
        <div class="ph-corpo" id="phCorpo"></div>
        <div id="phPiede"></div>
    </div>
    <div class="ph-velo" id="phVelo" hidden><div class="ph-foglio" id="phFoglio" role="dialog" aria-modal="true"></div></div>
</div>
<div class="ph-toast" id="phToast" role="status" aria-live="polite"></div>

<?php
    /* Il selettore dei progetti, uno per tutti gli usi dello storico: lo apre il
       JS dicendo per cosa (scegliProgetto). Il tasto non serve. */
    $ps_id = 'manual-' . $ph_uid; $ps_selected_id = 0; $ps_selected_name = ''; $ps_selected_color = null;
    $ps_placeholder = T('pomodoro.storico_nessun_progetto'); $ps_title = T('pomodoro.storico_collega');
    $ps_show_all_option = true; $ps_all_option_label = T('pomodoro.storico_nessun_progetto'); $ps_allow_create = true;
    $ps_hidden_name = 'manual_project_id'; $ps_exclude_id = 0; $ps_trigger_class = '';
    $ps_render_trigger = false;
    include __DIR__ . '/project_selector.php';
    /* chi include un selettore dopo di noi non deve ritrovarsi le nostre scelte */
    $ps_render_trigger = true;

    /* Popup di import/export: si apre dal menu «…» (openPomodoroImport ed
       exportPomodoroFile). Porta con se' un altro project_selector tutto suo. */
    include __DIR__ . '/pomodoro_import.php';
?>

<?php if (!defined('PH_SCRIPT_EMITTED')): define('PH_SCRIPT_EMITTED', true); ?>
<script src="<?php echo PWA_BASE; ?>projects/pomodoro_storico_logica.js?v=<?php echo @filemtime(__DIR__ . '/pomodoro_storico_logica.js') ?: 1; ?>"></script>
<script src="<?php echo PWA_BASE; ?>projects/pomodoro_storico.js?v=<?php echo @filemtime(__DIR__ . '/pomodoro_storico.js') ?: 1; ?>"></script>
<?php endif; ?>
