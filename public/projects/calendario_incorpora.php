<?php
/* =====================================================================
   STANDOUT — IL CALENDARIO DEI PROGETTI IN UN'ALTRA PAGINA
   Quello che serve per montarlo fuori da progetti.php: foglio di stile,
   testi, selettore dei progetti (di chi e' una data) e script. La pagina deve:
     1. avere un contenitore che scorre con la pagina (non un riquadro);
     2. chiamare StandoutCalendario.incorpora(contenitore), e
        StandoutCalendario.mostra(true|false) quando lo copre o lo riapre.
   Se sopra c'e' una barra fissa, --cl-cima dice quanto e' alta. I colori
   che si aspetta sono --bg, --text, --safe-top e --safe-bottom.
   Lo usa il planner (sezione Progetti).
   ===================================================================== */
$cl_v = fn(string $f): int => @filemtime(__DIR__ . '/' . $f) ?: 1;
?>
<link rel="stylesheet" href="<?php echo PWA_BASE; ?>projects/calendario.css?v=<?php echo $cl_v('calendario.css'); ?>">
<?php
echo standout_i18n_json(['comune', 'cal']);
$ps_id = 'cal'; $ps_selected_id = 0; $ps_selected_name = ''; $ps_title = t('cal.quale_progetto');
$ps_show_all_option = true; $ps_all_option_label = t('cal.senza_progetto'); $ps_allow_create = true;
$ps_render_trigger = false; $ps_hidden_name = 'cl_progetto';
include __DIR__ . '/project_selector.php';
unset($ps_id, $ps_title, $ps_show_all_option, $ps_all_option_label, $ps_allow_create, $ps_render_trigger, $ps_hidden_name);
?>
<script src="<?php echo PWA_BASE; ?>projects/calendario.js?v=<?php echo $cl_v('calendario.js'); ?>"></script>
