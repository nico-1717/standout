<?php
/* =====================================================================
   STANDOUT — IL MERCATO: la moderazione (§14.4.7). Solo per i moderatori (livello 10, come admin_ai.php):
   le segnalazioni, il ritiro di un annuncio con il motivo (lo vedono l'autore e chi l'ha ottenuto), il blocco
   di un autore (i suoi annunci spariscono dal negozio e non puo' pubblicarne altri). market.js: paginaModera.
   ===================================================================== */
require_once __DIR__ . '/../../lib/bootstrap.php';
require_once __DIR__ . '/../../lib/auth_check.php';
require_once __DIR__ . '/_comune.php';
$uid = (int)$utente_corrente['id'];
mk_pagina_se_manca();
sec_require_level(MK_LIVELLO_MODERATORE, false);
mk_pagina_inizio(t('market.moderazione'), 'modera');
?>
<header class="mk-hdr">
    <div class="mk-hdr-top">
        <a class="mk-ibtn" href="index.php" aria-label="<?php te('market.indietro'); ?>"><?php echo mk_svg('indietro'); ?></a>
        <div class="mk-hdr-titoli">
            <h1 class="mk-titolo"><?php te('market.moderazione'); ?></h1>
            <div class="mk-sub"><?php te('market.moderazione_sub'); ?></div>
        </div>
    </div>
</header>
<main class="mk-pagina" style="max-width:760px">
    <div class="mk-schede" role="tablist" id="mkSchede">
        <button type="button" data-tab="open"><?php te('market.mod_aperte'); ?></button>
        <button type="button" data-tab="done"><?php te('market.mod_chiuse'); ?></button>
        <button type="button" data-tab="dismissed"><?php te('market.mod_scartate'); ?></button>
    </div>
    <div id="mkModera"></div>
</main>
<?php mk_pagina_fine(); ?>
