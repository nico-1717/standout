<?php
/* =====================================================================
   STANDOUT — i mazzi stanno sempre dentro un progetto (27/12/2026)

   Il tempo giocato con le flashcard e' tempo di concentrazione del progetto a cui il mazzo e' collegato
   (lib/fc_tempo.php). Chi include questa pagina passa $fc_collega = [['id', 'nome'], ...]: i mazzi che
   non hanno ancora un progetto. Per ognuno si apre il selettore di sempre; «Annulla» rimanda alla
   prossima volta (non si blocca chi vuole giocare).
   Lo usano fc_game.php (apri una partita) e fc_decks.php (mazzo appena creato).
   ===================================================================== */
if (empty($fc_collega)) return;
$ps_id = 'fccollega'; $ps_selected_id = 0; $ps_selected_name = ''; $ps_selected_color = null;
$ps_placeholder = t('progetti.seleziona_progetto'); $ps_title = t('fc.vis_collega_progetto');
$ps_show_all_option = false; $ps_allow_create = true; $ps_render_trigger = false;
$ps_hidden_name = 'fc_collega_id'; $ps_exclude_id = 0;
include __DIR__ . '/../projects/project_selector.php';
?>
<style nonce="<?php echo sec_nonce(); ?>">.fc-collega-nota{ margin:0; padding:0 20px 12px; font-size:14px; line-height:1.4; text-align:center; opacity:.72; }</style>
<script nonce="<?php echo sec_nonce(); ?>">
(function () {
    var coda = <?php echo json_encode(array_values($fc_collega), JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_UNICODE); ?>;
    var chiave = 'fc_collega_dopo';
    function rimandati() { try { return JSON.parse(sessionStorage.getItem(chiave) || '[]'); } catch (e) { return []; } }
    coda = coda.filter(function (m) { return rimandati().indexOf(m.id) < 0; });
    var ov = document.getElementById('ps-modal-fccollega'), nota = document.createElement('p'), ora = null;
    if (!ov || !coda.length) return;
    nota.className = 'fc-collega-nota';
    ov.querySelector('.ps-sheet-head').after(nota);
    function prossimo() {
        ora = coda.shift() || null;
        if (!ora) return;
        nota.textContent = T('fc.collega_nota').replace('{mazzo}', ora.nome);
        ov.setAttribute('data-ps-current', '0');
        window.psOpen(ov);
    }
    document.addEventListener('projectselected', function (e) {
        if (!e.detail || e.detail.uid !== 'fccollega' || !ora || !e.detail.id) return;
        var m = ora; ora = null;
        fetch(fcUrl('fc_view.php'), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'action=fc_link_project&csrf_token=' + encodeURIComponent(<?php echo json_encode(sec_csrf_token(), JSON_HEX_TAG); ?>) + '&category_id=' + m.id + '&project_id=' + encodeURIComponent(e.detail.id) })
            .then(function (r) { return r.json(); })
            .then(function (d) { if (!d || !d.success) throw new Error(d && d.error); if (window.showToast) showToast(T('fc.vis_categoria_collegata')); })
            .catch(function (x) { if (window.showToast) showToast((x && x.message) || T('fc.vis_errore_collegamento')); });
        setTimeout(prossimo, 420);
    });
    /* «Annulla»: per questa visita non si chiede piu' */
    ov.querySelector('.ps-annulla').addEventListener('click', function () {
        try { sessionStorage.setItem(chiave, JSON.stringify(rimandati().concat(ora ? [ora.id] : [], coda.map(function (m) { return m.id; })))); } catch (e) {}
        ora = null; coda = [];
    });
    function via() { setTimeout(prossimo, 350); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', via); else via();
})();
</script>
