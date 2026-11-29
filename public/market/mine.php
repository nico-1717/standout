<?php
/* =====================================================================
   STANDOUT — IL MERCATO: la mia libreria (quello che ho ottenuto, con l'avviso delle versioni nuove), i salvati
   e i miei annunci (con i numeri, il ritiro, la versione nuova). market.js: paginaMia.
   ===================================================================== */
require_once __DIR__ . '/../../lib/bootstrap.php';
require_once __DIR__ . '/../../lib/auth_check.php';
require_once __DIR__ . '/_comune.php';
$uid = (int)$utente_corrente['id'];
mk_pagina_se_manca();
$tab = sec_enum($_GET['tab'] ?? 'library', ['library', 'saved', 'mine'], 'library');
mk_pagina_inizio(t('market.libreria'), 'mia', ['tab' => $tab]);
?>
<header class="mk-hdr">
    <div class="mk-hdr-top">
        <a class="mk-ibtn" href="index.php" aria-label="<?php te('market.indietro'); ?>"><?php echo mk_svg('indietro'); ?></a>
        <div class="mk-hdr-titoli">
            <h1 class="mk-titolo"><?php te('market.libreria'); ?></h1>
            <div class="mk-sub"><?php te('market.libreria_sub'); ?></div>
        </div>
        <a class="mk-ibtn is-pieno" href="sell.php" aria-label="<?php te('market.offri'); ?>"><?php echo mk_svg('piu'); ?></a>
    </div>
</header>
<main class="mk-pagina" style="max-width:760px">
    <div class="mk-schede" role="tablist" id="mkSchede">
        <button type="button" role="tab" data-tab="library"><?php te('market.tab_ottenuti'); ?> <b id="mkTabAgg" hidden></b></button>
        <button type="button" role="tab" data-tab="saved"><?php te('market.tab_salvati'); ?></button>
        <button type="button" role="tab" data-tab="mine"><?php te('market.tab_miei'); ?></button>
    </div>
    <div id="mkMia"></div>
</main>
<?php mk_pagina_fine(); ?>
