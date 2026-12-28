<?php

/* ==========================================================================

   ENDPOINT AJAX: creazione rapida di un nuovo progetto dal popup

   (chiamato direttamente come project_selector.php?ps_ajax=create_project,

   non tramite include, quindi apre una propria connessione se necessario)



   Il colore NON viene mai accettato dal client: viene sempre risolto lato

   server dalla catena dei padri, e color_edited viene sempre impostato a 0

   (un progetto appena creato eredita sempre, finché l'utente non gli assegna

   esplicitamente un colore dalla pagina progetti.php).

   ========================================================================== */

if (isset($_GET['ps_ajax']) && $_GET['ps_ajax'] === 'create_project') {

    header('Content-Type: application/json');

    if (!isset($conn) || !$conn) {

        require_once __DIR__ . '/../../lib/bootstrap.php';

        $conn = mysqli_connect(DB_HOST, DB_USER, DB_PASSWORD, DB_NAME);

        require_once __DIR__ . '/../../lib/auth_check_api.php';

        $current_user_id = $utente_corrente['id'];

    }

    /* creare un progetto è una scrittura: serve il token della sessione */

    if (function_exists('sec_guard_write')) {

        sec_guard_write((int)($current_user_id ?? ($utente_corrente['id'] ?? 0)), 'selector', 0, 120, 60);

    }

    if (!function_exists('ps_resolve_color')) {

        function ps_resolve_color($conn, $parentId, $userId) {

            $parentId = intval($parentId);

            $guard = 0;

            while ($parentId > 0 && $guard < 50) {

                $guard++;

                $row = sec_one("SELECT parent_id, color, color_edited FROM projects WHERE id = ? AND user_id = ?", [(int)$parentId, (int)$userId], 'ii');

                if (!$row) break;

                if (intval($row['color_edited']) === 1 && !empty($row['color'])) {

                    return $row['color'];

                }

                $parentId = intval($row['parent_id']);

            }

            return '#8E8E93';

        }

    }



    $name = trim($_POST['name'] ?? '');

    $parentId = intval($_POST['parent_id'] ?? 0);



    if ($name === '') {

        echo json_encode(['success' => false, 'error' => t('progetti.ps_nome_obbligatorio')]);

        exit();

    }

    if (!$conn) {

        echo json_encode(['success' => false, 'error' => t('progetti.ps_db_non_disponibile')]);

        exit();

    }



    // Verifica che il padre (se indicato) appartenga davvero all'utente corrente

    if ($parentId > 0) {

        $chk = sec_one("SELECT id FROM projects WHERE id = ? AND user_id = ?", [(int)$parentId, (int)$current_user_id], 'ii');

        if (!$chk) { $parentId = 0; }

    }



    $resolvedColor = ps_resolve_color($conn, $parentId, $current_user_id);

    /* Query preparate: nome e colore arrivano dal client e non finiscono mai dentro il testo SQL. */
    $ordRow = sec_one("SELECT COALESCE(MAX(custom_order), -1) + 1 AS next_order FROM projects WHERE user_id = ? AND " . ($parentId > 0 ? "parent_id = ?" : "parent_id IS NULL"),
        $parentId > 0 ? [(int)$current_user_id, (int)$parentId] : [(int)$current_user_id], $parentId > 0 ? 'ii' : 'i');
    $nextOrder = $ordRow ? (int)$ordRow['next_order'] : 0;

    sec_q("INSERT INTO projects (user_id, parent_id, name, color, color_edited, status, custom_order, created_at)
           VALUES (?, ?, ?, ?, 0, 'in_progress', ?, NOW())",
        [(int)$current_user_id, $parentId > 0 ? (int)$parentId : null, $name, $resolvedColor, $nextOrder], 'iissi');
    $newId = sec_insert_id();

    if ($newId > 0) {

        echo json_encode(['success' => true, 'id' => $newId, 'name' => $name, 'parent_id' => $parentId, 'color' => $resolvedColor], JSON_UNESCAPED_UNICODE);

    } else {

        echo json_encode(['success' => false, 'error' => t('progetti.ps_errore_salvataggio')]);

    }

    exit();

}


/* ==========================================================================

   RESA AUTONOMA: project_selector.php?ps_render=1&...

   Serve al popup della barra del pomodoro, che vive su pagine qualunque e

   non puo' includere questo file da PHP: se lo includesse, il selettore

   finirebbe su tutte le pagine anche quando nessuno lo aprira' mai.

   Cosi' invece se lo va a prendere con una fetch al primo tocco, esattamente

   come fa con la clessidra — e resta UN solo selettore, questo, non una

   seconda copia semplificata da tenere allineata a mano.

   Come il ramo qui sopra, apre da se' quello che gli serve: chiamato

   direttamente non c'e' nessuna pagina che abbia gia' preparato $conn.

   E' una lettura e basta: nessuna scrittura, quindi nessun token da

   verificare, ma il login sì — l'albero dei progetti e' roba dell'utente.

   ========================================================================== */

if (isset($_GET['ps_render'])) {

    if (!isset($conn) || !$conn) {

        require_once __DIR__ . '/../../lib/bootstrap.php';

        $conn = mysqli_connect(DB_HOST, DB_USER, DB_PASSWORD, DB_NAME);

        require_once __DIR__ . '/../../lib/auth_check_api.php';

        $current_user_id = $utente_corrente['id'];

    }

    if (!$conn) { http_response_code(500); exit(); }

    /* I testi arrivano dall'indirizzo perche' chi chiama sa in che contesto

       sta ("Collega progetto" nel pomodoro, altro altrove) e questo file non

       deve conoscere i suoi chiamanti. Escono tutti da htmlspecialchars piu'

       in basso, come quelli passati per include. */

    $ps_id               = (string)($_GET['ps_id'] ?? 'std');

    $ps_selected_id      = (int)($_GET['ps_selected_id'] ?? 0);

    $ps_selected_name    = (string)($_GET['ps_selected_name'] ?? '');

    $ps_selected_color   = ($_GET['ps_selected_color'] ?? '') !== '' ? (string)$_GET['ps_selected_color'] : null;

    $ps_title            = (string)($_GET['ps_title'] ?? t('progetti.ps_seleziona'));

    $ps_placeholder      = (string)($_GET['ps_placeholder'] ?? $ps_title);

    $ps_show_all_option  = !empty($_GET['ps_show_all_option']);

    $ps_all_option_label = (string)($_GET['ps_all_option_label'] ?? t('progetti.ps_nessuno'));

    $ps_allow_create     = !isset($_GET['ps_allow_create']) || !empty($_GET['ps_allow_create']);

    /* Niente pulsante: chi chiede la resa autonoma ha gia' il suo, e apre il

       popup con window.psOpen(). Renderne un secondo, invisibile in fondo a

       una pagina che non se lo aspetta, sarebbe solo un modo di sbagliare. */

    $ps_render_trigger   = false;

    /* Da qui in poi prosegue il file normale: stessa resa dell'include. */

}



/* ==========================================================================

   PROJECT SELECTOR — componente riutilizzabile (include in qualsiasi pagina)

   ==========================================================================

   Stesso identico contratto di category_selector.php, per coerenza:



     $ps_id               (string) chiave univoca se in una pagina servono più

                                    selettori (es. uno per il progetto della

                                    sessione pomodoro, uno per il "padre" di un

                                    progetto). Obbligatoria se usi più istanze.

     $ps_selected_id      (int)    progetto preselezionato (default 0)

     $ps_selected_name    (string) nome da mostrare per la preselezione

     $ps_selected_color   (string) colore da mostrare (se omesso, cercato in albero)

     $ps_placeholder      (string) testo del pulsante quando nulla è selezionato

     $ps_title            (string) titolo mostrato in cima al popup

     $ps_show_all_option  (bool)   se true, aggiunge in cima un'opzione jolly

     $ps_all_option_label (string) etichetta dell'opzione jolly (es. "Nessun progetto")

     $ps_render_trigger   (bool)   se mostrare il pulsante pronto all'uso (default true)

     $ps_allow_create     (bool)   se mostrare il tasto "+" per creare un progetto al volo

     $ps_exclude_id       (int)    esclude un progetto (e i suoi figli) dall'albero:

                                    serve quando scegli il PADRE di un progetto che stai

                                    spostando, per non poterlo mai rendere figlio di se stesso



   La selezione viene comunicata in due modi:

     1) input nascosto con il valore dell'id (per i form classici / fetch manuali)

     2) evento "projectselected" (bubbles) con detail {uid, id, name, color} —

        ascolta con document.addEventListener('projectselected', function(e){})

   ========================================================================== */



if (!isset($ps_id)) $ps_id = '';

if (!isset($ps_selected_id)) $ps_selected_id = 0;

if (!isset($ps_selected_name)) $ps_selected_name = '';

if (!isset($ps_selected_color)) $ps_selected_color = null;

if (!isset($ps_placeholder)) $ps_placeholder = t('progetti.ps_seleziona');

if (!isset($ps_title)) $ps_title = t('progetti.ps_seleziona');

if (!isset($ps_show_all_option)) $ps_show_all_option = false;

if (!isset($ps_all_option_label)) $ps_all_option_label = t('progetti.ps_nessuno');

if (!isset($ps_allow_create)) $ps_allow_create = true;

if (!isset($ps_hidden_name)) $ps_hidden_name = 'project_id';

if (!isset($ps_exclude_id)) $ps_exclude_id = 0;

if (!isset($ps_trigger_class)) $ps_trigger_class = ''; // es. 'ps-trigger-pill' per il tasto a pillola



$ps_is_legacy = ($ps_id === '');

if (!isset($ps_render_trigger)) $ps_render_trigger = true;



$ps_uid = preg_replace('/[^a-zA-Z0-9_-]/', '', (string)$ps_id);

if ($ps_uid === '') $ps_uid = 'i' . substr(md5(uniqid('', true)), 0, 6);



$ps_modal_id  = 'ps-modal-' . $ps_uid;

$ps_hidden_id = 'ps-value-' . $ps_uid;

$ps_text_id   = 'ps-trigger-text-' . $ps_uid;

$ps_widget_id = 'ps-widget-' . $ps_uid;



$ps_has_value = ((int)$ps_selected_id > 0 && $ps_selected_name !== '');

$ps_initial_text = $ps_has_value ? $ps_selected_name : $ps_placeholder;



if (!function_exists('ps_lower')) {

    function ps_lower($s) {

        return function_exists('mb_strtolower') ? mb_strtolower((string)$s, 'UTF-8') : strtolower((string)$s);

    }

}



if (!function_exists('ps_resolve_color')) {

    function ps_resolve_color($conn, $parentId, $userId) {

        $parentId = intval($parentId);

        $guard = 0;

        while ($parentId > 0 && $guard < 50) {

            $guard++;

            $row = sec_one("SELECT parent_id, color, color_edited FROM projects WHERE id = ? AND user_id = ?", [(int)$parentId, (int)$userId], 'ii');

            if (!$row) break;

            if (intval($row['color_edited']) === 1 && !empty($row['color'])) return $row['color'];

            $parentId = intval($row['parent_id']);

        }

        return '#8E8E93';

    }

}



if (!function_exists('ps_build_branch')) {

    function ps_build_branch($id, $byId, $childrenOf, $disabledIds = []) {

        if (!isset($byId[$id])) return null;

        $node = $byId[$id];

        // Controlla se questo nodo fa parte di quelli da disabilitare

        $node['is_disabled'] = in_array($id, $disabledIds);



        if (!empty($childrenOf[$id])) {

            foreach ($childrenOf[$id] as $childId) {

                $childNode = ps_build_branch($childId, $byId, $childrenOf, $disabledIds);

                if ($childNode) $node['children'][] = $childNode;

            }

        }

        return $node;

    }

}



if (!function_exists('ps_get_project_tree')) {

    function ps_get_project_tree($conn, $userId, $excludeId = 0) {

        $byId = [];

        $childrenOf = [];

        $treeRows = sec_all("SELECT id, parent_id, name, color, color_edited, status AS stato, is_favorite FROM projects WHERE user_id = ? ORDER BY custom_order ASC, id ASC", [(int)$userId], 'i');

        foreach ($treeRows as $row) {

            $row['children'] = [];

            $byId[(int)$row['id']] = $row;

            $pid = $row['parent_id'] === null ? 0 : (int)$row['parent_id'];

            $childrenOf[$pid][] = (int)$row['id'];

        }



        // --- ABBIAMO RIMOSSO IL BLOCCO "unset($byId[$cur])" CHE CANCELLAVA I DATI ---

        // Recuperiamo comunque la lista dei nodi disabilitati (il progetto stesso e i suoi figli)

        $disabledIds = [];

        if ($excludeId > 0 && isset($byId[$excludeId])) {

            $toDrop = [$excludeId];

            while (!empty($toDrop)) {

                $cur = array_pop($toDrop);

                $disabledIds[] = $cur;

                if (!empty($childrenOf[$cur])) {

                    foreach ($childrenOf[$cur] as $childId) { $toDrop[] = $childId; }

                }

            }

        }



        $tree = [];

        foreach (($childrenOf[0] ?? []) as $rootId) {

            // Passiamo anche l'array dei disabilitati alla funzione di build

            $node = ps_build_branch($rootId, $byId, $childrenOf, $disabledIds);

            if ($node) $tree[] = $node;

        }

        return $tree;

    }

}



if (!function_exists('ps_render_node')) {

    function ps_render_node($node) {
        $color = (!empty($node['color']) && preg_match('/^#[0-9A-Fa-f]{6}$/', $node['color'])) ? $node['color'] : '#8E8E93';
        $hasChildren = !empty($node['children']);
        $nameEsc = htmlspecialchars($node['name'], ENT_QUOTES);
        $searchKey = htmlspecialchars(ps_lower($node['name']), ENT_QUOTES);
        $isDone = ($node['stato'] === 'completed');
        $isDisabled = !empty($node['is_disabled']);
        $id = (int)$node['id'];
        ?>
        <div class="ps-row-wrap" data-ps-id="<?php echo $id; ?>" style="--row-color:<?php echo $color; ?>;">
            <div class="ps-row">
                <span class="ps-dot"></span>
                <span class="ps-name<?php echo $isDone ? ' ps-name-done' : ''; ?><?php echo $isDisabled ? ' ps-name-disabled' : ''; ?>"
                      <?php if (!$isDisabled): ?>data-ps-select="<?php echo $id; ?>"<?php endif; ?>
                      data-ps-name="<?php echo $nameEsc; ?>"
                      data-ps-color="<?php echo $color; ?>"
                      data-ps-search="<?php echo $searchKey; ?>"><?php echo $nameEsc; ?><?php if ($isDone): ?><span class="ps-done-check">✓</span><?php endif; ?></span>
                <?php /* la spunta: la accende il JS sul progetto scelto adesso */ ?>
                <svg class="ps-si" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>
                <?php if ($hasChildren): ?>
                <button type="button" class="ps-arrow" data-on-click="window.psToggleTree(<?php echo $id; ?>, this)" aria-label="<?php te('progetti.ps_espandi'); ?>">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>
                </button>
                <?php endif; ?>
                <button type="button" class="ps-stella<?php echo !empty($node['is_favorite']) ? ' on' : ''; ?>" data-ps-stella="<?php echo $id; ?>" aria-pressed="<?php echo !empty($node['is_favorite']) ? 'true' : 'false'; ?>" aria-label="<?php te('progetti.ps_preferito'); ?>">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.6l6.3-.8z"/></svg>
                </button>
            </div>
            <?php if ($hasChildren): ?>
            <div class="ps-children collapsed">
                <?php foreach ($node['children'] as $child) { ps_render_node($child); } ?>
            </div>
            <?php endif; ?>
        </div>
        <?php
    }
}

/* I progetti usati per ultimi (dai pomodori), per la sezione «Recenti». Uguali
   per tutti i selettori della pagina: si chiedono una volta. Quelli scelti da
   poco in altre pagine li aggiunge il browser (ps_recenti). */
if (!function_exists('ps_recenti')) {
    function ps_recenti(int $userId): array {
        static $ids = null;
        if ($ids === null) {
            $ids = array_map(fn($r) => (int)$r['project_id'],
                sec_all("SELECT project_id FROM pomodoro_sessions WHERE user_id = ? AND project_id IS NOT NULL AND `mode` <> 2
                         GROUP BY project_id ORDER BY MAX(start_time) DESC LIMIT 12", [$userId], 'i'));
        }
        return $ids;
    }
}

$ps_tree = ps_get_project_tree($conn, $current_user_id, $ps_exclude_id);

/* Lo stesso albero srotolato in un elenco piatto, con la profondita' di ogni
   riga. Serve alla tendina "dentro a" della creazione: una tendina non puo'
   essere annidata, quindi il rientro lo si fa con gli spazi. Si costruisce da
   $ps_tree e non con una seconda query: e' esattamente lo stesso insieme di
   progetti, comprese le esclusioni, e leggerlo due volte vorrebbe dire poterlo
   leggere in due modi diversi. */
if (!function_exists('ps_flatten')) {
    function ps_flatten(array $nodi, int $depth = 0, array $out = []): array {
        foreach ($nodi as $n) {
            $out[] = ['id' => (int)$n['id'], 'name' => (string)$n['name'], 'depth' => $depth];
            if (!empty($n['children'])) $out = ps_flatten($n['children'], $depth + 1, $out);
        }
        return $out;
    }
}
$ps_flat = ps_flatten($ps_tree);



if (!empty($ps_selected_id) && $ps_has_value === false) {

    // preselezionato ma senza nome/colore espliciti: prova a recuperarli

}

?>

<?php if (!defined('PS_ASSETS_EMITTED')): define('PS_ASSETS_EMITTED', true); ?>

<style nonce="<?php echo sec_nonce(); ?>">
.ps-widget{ display:inline-block; width:100%; }
.ps-trigger{
    display:flex; align-items:center; gap:10px; width:100%;
    background:var(--surface-2, #F5F1EA); border:none; border-radius:var(--r-btn, 15px);
    padding:13px 14px; font-size:15px; font-weight:600; color:var(--text, #4A443D);
    box-shadow:inset 0 0 0 .5px var(--hairline, rgba(74,68,61,.12)); cursor:pointer; text-align:left;
    transition:transform .18s var(--spring), background-color .2s;
}
.ps-trigger:active{ transform:scale(.98); background:var(--surface); }
.ps-trigger::before{
    content:''; width:11px; height:11px; border-radius:50%; flex-shrink:0;
    background:var(--row-color, var(--text-3, #B7AEA3));
    box-shadow:0 0 0 3px color-mix(in srgb, var(--row-color, var(--text-3, #B7AEA3)) 20%, transparent);
}
.ps-trigger:not(.ps-has-value)::before{ background:var(--text-3, #B7AEA3); box-shadow:none; }
.ps-trigger-text{ flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.ps-trigger:not(.ps-has-value) .ps-trigger-text{ color:var(--text-2, #8A8177); font-weight:500; }
.ps-trigger-chev{ color:var(--text-3, #B7AEA3); flex-shrink:0; width:16px; height:16px; }

/* ---------------- variante "a pillola" (riusabile ovunque: sopra al timer,
   ecc.) — attivata passando $ps_trigger_class = 'ps-trigger-pill' ---------------- */
.ps-trigger.ps-trigger-pill{
    background:color-mix(in srgb, var(--surface) 78%, transparent);
    -webkit-backdrop-filter:blur(18px) saturate(180%); backdrop-filter:blur(18px) saturate(180%);
    box-shadow:inset 0 0 0 .5px var(--hairline, rgba(74,68,61,.12)), 0 4px 14px -6px rgba(0,0,0,.18);
    border-radius:999px; padding:9px 16px 9px 12px;
}
.ps-trigger.ps-trigger-pill:active{ transform:scale(.98); background:var(--surface-2, #F5F1EA); }
.ps-trigger.ps-trigger-pill .ps-trigger-text{ font-weight:600; font-size:14.5px; }
.ps-trigger.ps-trigger-pill .ps-trigger-chev{ display:none; }

/* ================================================================
   IL FOGLIO (rifatto il 27/12/2026): ricerca, preferiti, recenti e poi
   tutti, ad albero o a cerchi. Linee sottili e testo, niente riquadri.
   Le variabili --surface, --text ecc. esistono in progetti e pomodoro ma
   non in planner, diario e attività: da qui i valori di ripiego.
   ================================================================ */
.ps-modal-overlay{
    --ps-t:var(--text, #1C1C1E); --ps-t2:color-mix(in srgb, var(--text, #1C1C1E) 80%, var(--surface, #fff)); --ps-t3:color-mix(in srgb, var(--text, #1C1C1E) 60%, var(--surface, #fff));
    --ps-linea:var(--hairline, rgba(120,120,128,.24)); --ps-blu:var(--blue, #007AFF); --ps-fondo:var(--surface, #fff);
    position:fixed; inset:0; z-index:9800; display:flex; align-items:flex-end; justify-content:center;
    background:rgba(0,0,0,.4); -webkit-backdrop-filter:blur(6px); backdrop-filter:blur(6px);
    opacity:0; pointer-events:none; transition:opacity .28s var(--spring, ease);
}
.ps-modal-overlay.ps-open{ opacity:1; pointer-events:auto; }
.ps-modal-overlay button{ font-family:inherit; -webkit-tap-highlight-color:transparent; }
.ps-sheet-panel{
    position:relative; width:100%; max-width:560px; height:min(740px, 86vh); height:min(740px, 86dvh); background:var(--ps-fondo); color:var(--ps-t);
    border-radius:26px 26px 0 0; box-shadow:0 -14px 44px rgba(0,0,0,.34);
    display:flex; flex-direction:column; transform:translateY(100%);
    transition:transform .38s var(--spring, ease); padding:14px 20px var(--safe-bottom, 0px); box-sizing:border-box;
}
.ps-sheet-panel::before{ content:''; position:absolute; top:7px; left:50%; width:38px; height:5px; margin-left:-19px; border-radius:3px; background:var(--ps-linea); }
.ps-modal-overlay.ps-open .ps-sheet-panel{ transform:none; }
@media (min-width:700px){ .ps-modal-overlay{ align-items:center; } .ps-sheet-panel{ border-radius:26px; } }
.ps-sheet-head{ display:flex; align-items:center; gap:8px; flex-shrink:0; }
.ps-lato{ flex:1; min-width:0; display:flex; }
.ps-lato:last-child{ justify-content:flex-end; }
.ps-sheet-title{ margin:0; max-width:56%; font-size:17px; font-weight:800; text-align:center; line-height:1.2; }
.ps-all-option, .ps-annulla, .ps-sheet-close{ min-height:44px; padding:0; border:none; background:none; font-size:16px; cursor:pointer; }
.ps-all-option, .ps-annulla{ max-width:100%; color:var(--ps-t2); font-weight:600; text-align:left; line-height:1.15; }
.ps-all-option.is-scelta{ color:var(--ps-t); font-weight:800; }
.ps-sheet-close{ color:var(--ps-blu); font-weight:700; }
.ps-all-option:active, .ps-annulla:active, .ps-sheet-close:active{ opacity:.55; }

.ps-search-box{ display:flex; align-items:center; gap:10px; min-height:46px; padding:0 4px; border-bottom:1px solid var(--ps-linea); flex-shrink:0; transition:border-color .2s; }
.ps-search-box:focus-within{ border-color:var(--ps-blu); }
.ps-search-box svg{ width:18px; height:18px; color:var(--ps-t3); flex-shrink:0; }
.ps-search-box input{ flex:1; min-width:0; padding:0; border:none; outline:none; background:transparent; color:var(--ps-t); font-size:16.5px; font-weight:500; font-family:inherit; box-shadow:none; -webkit-appearance:none; appearance:none; }
.ps-search-box input::placeholder{ color:var(--ps-t3); opacity:1; }
.ps-view-tree{ display:flex; flex-direction:column; flex:1; min-height:0; }

.ps-strada{ display:flex; align-items:center; gap:6px; overflow-x:auto; border-bottom:1px solid var(--ps-linea); flex-shrink:0; scrollbar-width:none; }
.ps-strada[hidden]{ display:none; }
.ps-strada::-webkit-scrollbar{ display:none; }
.ps-strada button{ min-height:42px; padding:0; border:none; background:none; color:var(--ps-blu); font-size:14px; font-weight:600; white-space:nowrap; cursor:pointer; }
.ps-strada button:last-child{ color:var(--ps-t); font-weight:800; }
.ps-strada svg{ width:12px; height:12px; color:var(--ps-t3); flex-shrink:0; }

/* la barra di scorrimento si vede: con molti livelli dice quanto c'e' sotto */
.ps-tree-scroll{ flex:1; min-height:0; overflow-y:auto; -webkit-overflow-scrolling:touch; overscroll-behavior:contain; margin:0 -14px; padding:0 14px 20px; scrollbar-width:thin; scrollbar-color:color-mix(in srgb, var(--ps-t) 32%, transparent) transparent; }
.ps-tree-scroll::-webkit-scrollbar{ width:5px; }
.ps-tree-scroll::-webkit-scrollbar-thumb{ border-radius:3px; background:color-mix(in srgb, var(--ps-t) 32%, transparent); }
.ps-testo-sez{ padding:14px 0 4px; color:var(--ps-t2); font-size:13px; font-weight:700; }

/* righe: preferiti, recenti, risultati e albero */
.ps-riga{ display:flex; align-items:center; gap:6px; border-bottom:1px solid var(--ps-linea); }
.ps-riga:last-child{ border-bottom:0; }
.ps-riga-tasto{ flex:1; min-width:0; min-height:48px; display:flex; align-items:center; gap:12px; padding:0; border:none; background:none; color:var(--ps-t); text-align:left; cursor:pointer; }
.ps-riga-tasto:active{ opacity:.55; }
.ps-riga-testi{ flex:1; min-width:0; display:flex; flex-direction:column; }
.ps-riga-testi b{ font-size:16px; font-weight:600; line-height:1.25; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.ps-riga-testi small{ font-size:12.5px; font-weight:600; color:var(--ps-t3); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.ps-riga-testi mark{ background:none; color:var(--ps-blu); }
.is-scelta > .ps-riga-tasto b{ font-weight:800; }
.ps-punto, .ps-dot{ width:9px; height:9px; border-radius:50%; background:var(--row-color, #8E8E93); flex-shrink:0; }
.ps-si{ width:17px; height:17px; color:var(--ps-blu); flex-shrink:0; }
.ps-stella{ width:36px; min-height:42px; padding:0; border:none; background:none; color:var(--ps-t3); display:flex; align-items:center; justify-content:flex-end; flex-shrink:0; cursor:pointer; }
.ps-stella svg{ width:19px; height:19px; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linejoin:round; }
.ps-stella.on{ color:#FF9F0A; }
.ps-stella.on svg{ fill:currentColor; }

.ps-tutti-testa{ display:flex; align-items:center; gap:18px; margin-top:6px; padding-top:4px; border-top:1px solid var(--ps-linea); }
.ps-tutti-testa > span{ flex:1; color:var(--ps-t2); font-size:13px; font-weight:700; }
.ps-tutti-testa button{ position:relative; min-height:44px; padding:0; border:none; background:none; color:var(--ps-t3); font-size:13.5px; font-weight:600; cursor:pointer; }
.ps-tutti-testa button.on{ color:var(--ps-t); font-weight:800; }
.ps-tutti-testa button.on::after{ content:''; position:absolute; left:0; right:0; bottom:6px; height:2px; border-radius:2px; background:var(--ps-blu); }

/* l'albero */
.ps-row-wrap{ position:relative; }
.ps-row{ display:flex; align-items:center; gap:11px; min-height:44px; }
.ps-name{ flex:1; min-width:0; padding:10px 0; font-size:16px; font-weight:600; line-height:1.25; color:var(--ps-t2); cursor:pointer; overflow:hidden; text-overflow:ellipsis; }
.ps-tree-radice > .ps-row-wrap > .ps-row .ps-name{ color:var(--ps-t); font-weight:700; }
.ps-row-wrap.is-scelta > .ps-row .ps-name{ color:var(--ps-t); font-weight:800; }
.ps-row > .ps-si{ display:none; }
.ps-row-wrap.is-scelta > .ps-row > .ps-si{ display:block; }
.ps-name-done{ opacity:.7; }
.ps-name.ps-name-disabled{ color:var(--ps-t3) !important; opacity:.6; cursor:not-allowed; font-style:italic; }
.ps-done-check{ color:var(--green, #34C759); margin-left:6px; font-weight:700; }
.ps-arrow{ width:34px; height:42px; padding:0; border:none; background:none; color:var(--ps-t3); display:flex; align-items:center; justify-content:center; cursor:pointer; flex-shrink:0; }
.ps-arrow svg{ width:14px; height:14px; transition:transform .24s var(--spring, ease); }
.ps-arrow.open svg{ transform:rotate(90deg); }
.ps-row .ps-arrow + .ps-stella{ margin-left:-8px; }
.ps-children{ margin-left:4px; padding-left:19px; border-left:1px solid color-mix(in srgb, var(--ps-t) 20%, transparent); }
.ps-children.collapsed{ display:none; }

/* i cerchi */
.ps-cerchi{ display:grid; grid-template-columns:repeat(auto-fill, minmax(62px, 1fr)); row-gap:8px; padding:6px 0 4px; }
.ps-cerchio{ min-width:0; min-height:62px; padding:0 2px; border:none; background:none; color:var(--ps-t2); display:flex; flex-direction:column; align-items:center; gap:5px; cursor:pointer; }
.ps-cerchio i{ position:relative; width:38px; height:38px; box-sizing:border-box; border-radius:50%; border:1.5px solid color-mix(in srgb, var(--ps-t) 20%, transparent); display:flex; align-items:center; justify-content:center; color:var(--row-color, #8E8E93); font-style:normal; font-size:15.5px; font-weight:800; transition:transform .16s var(--spring, ease), border-color .2s; }
.ps-cerchio:active i{ transform:scale(.9); }
.ps-cerchio.is-scelta i{ border:2.5px solid var(--row-color, #8E8E93); }
.ps-cerchio span{ max-width:100%; font-size:12px; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.ps-cerchio.is-scelta span{ color:var(--ps-t); font-weight:800; }
.ps-cerchio.is-spento{ opacity:.4; }
.ps-cerchio i svg{ position:absolute; top:-5px; right:-6px; width:12px; height:12px; padding:1px; border-radius:8px; background:var(--ps-fondo); fill:#FF9F0A; }

.ps-vuoto{ padding:24px 8px; text-align:center; color:var(--ps-t2); font-size:14px; font-weight:600; }
.ps-create-trigger{ display:flex; align-items:center; gap:10px; width:100%; min-height:48px; padding:0; border:none; background:none; color:var(--ps-blu); font-size:15.5px; font-weight:600; text-align:left; cursor:pointer; }
.ps-create-trigger:active{ opacity:.55; }
.ps-view-create{ display:none; flex-direction:column; gap:16px; padding:12px 0 18px; }
.ps-view-create.ps-active{ display:flex; }
.ps-view-tree.ps-hidden{ display:none; }
.ps-field label{ display:block; font-size:13px; font-weight:700; color:var(--ps-t2); }
.ps-field input, .ps-new-parent{ width:100%; box-sizing:border-box; padding:11px 0; border:none; border-bottom:1px solid var(--ps-linea); border-radius:0; background:transparent; color:var(--ps-t); font-family:inherit; font-size:16.5px; font-weight:600; outline:none; box-shadow:none; -webkit-appearance:none; appearance:none; }
.ps-field input:focus, .ps-new-parent:focus{ border-color:var(--ps-blu); }
.ps-new-parent option{ color:#111; }
.ps-create-actions{ display:flex; justify-content:space-between; }
.ps-btn{ min-height:46px; padding:0; border:none; background:none; font-size:16px; font-weight:700; cursor:pointer; }
.ps-btn-cancel{ color:var(--ps-t2); font-weight:600; }
.ps-btn-save{ color:var(--ps-blu); }
.ps-toast{
    position:fixed; left:50%; bottom:calc(28px + var(--safe-bottom, 0px)); transform:translate(-50%, 12px);
    background:rgba(28,28,30,.92); color:#fff; padding:11px 18px; border-radius:14px; font-size:13.5px; font-weight:600;
    z-index:9900; opacity:0; pointer-events:none; transition:opacity .25s, transform .25s var(--spring, ease);
}
.ps-toast.show{ opacity:1; transform:translate(-50%, 0); }
@media (prefers-reduced-motion: reduce){ .ps-sheet-panel, .ps-arrow svg, .ps-cerchio i{ transition:none; } }
</style>

<?php endif; ?>



<div class="ps-widget" id="<?php echo $ps_widget_id; ?>">

    <?php if ($ps_render_trigger): ?>

    <button type="button" class="ps-trigger<?php echo $ps_has_value ? ' ps-has-value' : ''; ?><?php echo $ps_trigger_class !== '' ? ' ' . htmlspecialchars($ps_trigger_class, ENT_QUOTES) : ''; ?>" data-ps-open="<?php echo $ps_modal_id; ?>" style="<?php echo $ps_has_value ? ('--row-color:' . htmlspecialchars($ps_selected_color ?: '#8E8E93', ENT_QUOTES) . ';') : ''; ?>">

        <span class="ps-trigger-text" id="<?php echo $ps_text_id; ?>"><?php echo htmlspecialchars($ps_initial_text, ENT_QUOTES); ?></span>

        <svg class="ps-trigger-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>

    </button>

    <?php endif; ?>

    <input type="hidden" name="<?php echo htmlspecialchars($ps_hidden_name, ENT_QUOTES); ?>" id="<?php echo $ps_hidden_id; ?>" value="<?php echo (int)$ps_selected_id; ?>">

</div>



<div id="<?php echo $ps_modal_id; ?>" class="ps-modal-overlay" data-sb-popup<?php echo !empty($ps_modo) ? ' data-ps-modo="' . htmlspecialchars((string)$ps_modo, ENT_QUOTES) . '"' : ''; ?> data-ps-uid="<?php echo htmlspecialchars($ps_uid, ENT_QUOTES); ?>" data-ps-hidden="<?php echo $ps_hidden_id; ?>" data-ps-text="<?php echo $ps_text_id; ?>" data-ps-widget="<?php echo $ps_widget_id; ?>" data-ps-title="<?php echo htmlspecialchars($ps_title, ENT_QUOTES); ?>" data-ps-current="<?php echo (int)$ps_selected_id; ?>" data-ps-recenti="<?php echo implode(',', ps_recenti((int)$current_user_id)); ?>">
    <div class="ps-sheet-panel" role="dialog" aria-modal="true">
        <div class="ps-sheet-head">
            <span class="ps-lato">
                <?php if ($ps_show_all_option): ?>
                <button type="button" class="ps-all-option" data-ps-select="0" data-ps-name="<?php echo htmlspecialchars($ps_all_option_label, ENT_QUOTES); ?>" data-ps-color=""><?php echo htmlspecialchars($ps_all_option_label, ENT_QUOTES); ?></button>
                <?php else: ?>
                <button type="button" class="ps-annulla" data-on-click="window.psClose(this.closest('.ps-modal-overlay'))"><?php te('comune.annulla'); ?></button>
                <?php endif; ?>
            </span>
            <h3 class="ps-sheet-title"><?php echo htmlspecialchars($ps_title, ENT_QUOTES); ?></h3>
            <span class="ps-lato"><button type="button" class="ps-sheet-close" data-on-click="window.psFatto(this.closest('.ps-modal-overlay'))"><?php te('progetti.ps_fatto'); ?></button></span>
        </div>

        <div class="ps-view-tree">
            <label class="ps-search-box">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
                <input type="text" placeholder="<?php te($ps_allow_create ? 'progetti.ps_cerca_o_crea' : 'progetti.ps_cerca'); ?>" aria-label="<?php te('progetti.ps_cerca'); ?>" autocomplete="off" autocapitalize="off">
            </label>
            <div class="ps-strada" hidden></div>
            <?php /* Preferiti, recenti, risultati e cerchi li disegna il JS leggendo
                     l'ALBERO: e' l'unico posto dove sta chi c'e', chi e' spento e
                     chi e' nascosto (progetti.php e l'import lo ritoccano). */ ?>
            <div class="ps-tree-scroll">
                <div class="ps-sezioni"></div>
                <div class="ps-tutti-testa"><span><?php te('progetti.ps_tutti'); ?></span>
                    <button type="button" data-ps-vista="albero"><?php te('progetti.ps_albero'); ?></button>
                    <button type="button" data-ps-vista="cerchi"><?php te('progetti.ps_cerchi'); ?></button>
                </div>
                <div class="ps-tree-radice"><?php foreach ($ps_tree as $ps_node) { ps_render_node($ps_node); } ?></div>
                <div class="ps-cerchi-tutti" hidden></div>
                <?php if (empty($ps_tree)): ?><div class="ps-vuoto"><?php te('progetti.ps_vuoto'); ?></div><?php endif; ?>
                <div class="ps-trovati" hidden></div>
                <?php if ($ps_allow_create): ?>
                <button type="button" class="ps-create-trigger" data-on-click="window.psSwitchView(this.closest('.ps-modal-overlay'), 'create')">
                    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
                    <span><?php te('progetti.nuovo_progetto'); ?></span>
                </button>
                <?php endif; ?>
            </div>
        </div>

        <?php if ($ps_allow_create): ?>
        <div class="ps-view-create">
            <div class="ps-field">
                <label><?php te('progetti.ps_nome'); ?></label>
                <input type="text" class="ps-new-name" placeholder="<?php te('progetti.ps_esempio'); ?>">
            </div>
            <!-- Dove va a finire: si sceglie subito, e il valore proposto e'
                 quello che si stava guardando. -->
            <div class="ps-field">
                <label><?php te('progetti.ps_dentro_a'); ?></label>
                <select class="ps-new-parent">
                    <option value="0"><?php echo sec_h(t('progetti.nessun_padre')); ?></option>
<?php foreach ($ps_flat as $ps_riga): ?>
                    <option value="<?php echo (int)$ps_riga['id']; ?>"><?php echo str_repeat('&nbsp;&nbsp;', (int)$ps_riga['depth']) . sec_h($ps_riga['name']); ?></option>
<?php endforeach; ?>
                </select>
            </div>
            <div class="ps-create-actions">
                <button type="button" class="ps-btn ps-btn-cancel" data-on-click="window.psSwitchView(this.closest('.ps-modal-overlay'), 'tree')"><?php te('comune.annulla'); ?></button>
                <button type="button" class="ps-btn ps-btn-save" data-on-click="window.psSubmitCreate(this.closest('.ps-modal-overlay'))"><?php te('progetti.ps_crea'); ?></button>
            </div>
        </div>
        <?php endif; ?>
    </div>
</div>

<?php if (!defined('PS_SCRIPT_EMITTED')): define('PS_SCRIPT_EMITTED', true); ?>
<script type="application/json" id="psTesti"><?php echo json_encode([
    'preferiti' => t('progetti.ps_preferiti'), 'recenti' => t('progetti.ps_recenti'), 'dentro' => t('progetti.ps_dentro_nome'),
    'nessuno' => t('progetti.ps_nessun_risultato'), 'crea' => t('progetti.ps_crea_nome'), 'preferito' => t('progetti.ps_preferito'),
    'errCrea' => t('progetti.ps_errore_creazione'), 'creato' => t('progetti.ps_creato'), 'errRete' => t('progetti.ps_errore_rete'),
], JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP); ?></script>
<script nonce="<?php echo sec_nonce(); ?>" src="<?php echo PWA_BASE; ?>projects/project_selector.js?v=<?php echo @filemtime(__DIR__ . '/project_selector.js') ?: 1; ?>"></script>
<?php endif; ?>
