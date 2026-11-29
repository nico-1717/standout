<?php
/* =====================================================================
   STANDOUT — IL MERCATO: il negozio (docs/STANDOUT_PROGETTO.md §14.4.10, «Come si usa»)
   Ricerca con suggerimenti, scorciatoie, la vetrina («Per te», «I più ottenuti della settimana», «Novità»...),
   i risultati con i filtri. Tutto disegnato da market.js (paginaNegozio) con /api/v1/market/home e /search.
   ===================================================================== */
require_once __DIR__ . '/../../lib/bootstrap.php';
require_once __DIR__ . '/../../lib/auth_check.php';
require_once __DIR__ . '/_comune.php';
$uid = (int)$utente_corrente['id'];
mk_pagina_se_manca();

$q = isset($_GET['q']) && is_string($_GET['q']) ? sec_str($_GET['q'], 100) : '';
mk_pagina_inizio(t('market.titolo'), 'negozio', [
    'q' => $q,
    'filtri' => array_filter([
        'kind' => is_string($_GET['kind'] ?? null) ? $_GET['kind'] : null,
        'learn' => is_string($_GET['learn'] ?? null) ? $_GET['learn'] : null,
        'subject' => is_string($_GET['subject'] ?? null) ? $_GET['subject'] : null,
    ]),
    'moderatore' => mk_moderatore($uid),
]);
?>
<header class="mk-hdr">
    <div class="mk-hdr-top">
        <div class="mk-hdr-titoli">
            <h1 class="mk-titolo"><?php te('market.titolo'); ?></h1>
            <div class="mk-sub" id="mkSub"><?php te('market.sottotitolo'); ?></div>
        </div>
        <?php if (mk_moderatore($uid)): ?>
        <a class="mk-ibtn" href="mod.php" aria-label="<?php te('market.moderazione'); ?>" title="<?php te('market.moderazione'); ?>"><?php echo mk_svg('scudo'); ?></a>
        <?php endif; ?>
        <a class="mk-ibtn" href="mine.php" aria-label="<?php te('market.libreria'); ?>" title="<?php te('market.libreria'); ?>">
            <?php echo mk_svg('libreria'); ?><span class="mk-pallino" id="mkAgg" hidden></span>
        </a>
        <a class="mk-ibtn is-pieno" href="sell.php" aria-label="<?php te('market.offri'); ?>" title="<?php te('market.offri'); ?>"><?php echo mk_svg('piu'); ?></a>
    </div>
</header>

<main class="mk-pagina">
    <div class="mk-cerca<?php echo $q !== '' ? ' has-q' : ''; ?>" id="mkCerca">
        <label class="mk-cerca-box">
            <?php echo mk_svg('cerca'); ?>
            <input type="search" id="mkQ" value="<?php echo sec_h($q); ?>" placeholder="<?php te('market.cerca_ph'); ?>"
                   autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" aria-label="<?php te('market.cerca'); ?>">
            <button type="button" class="mk-cerca-x" id="mkQx" aria-label="<?php te('comune.chiudi'); ?>">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
        </label>
        <div class="mk-sugg" id="mkSugg" role="listbox" hidden></div>
    </div>

    <div class="mk-chips" id="mkChips" role="toolbar"></div>

    <div id="mkVetrina"></div>
    <div id="mkRisultati" hidden></div>
</main>

<div class="mk-velo" id="mkFiltri" aria-hidden="true">
    <div class="mk-foglio-p" role="dialog" aria-modal="true" aria-labelledby="mkFiltriTit">
        <div class="mk-maniglia"></div>
        <div class="mk-foglio-testa">
            <h3 id="mkFiltriTit"><?php te('market.filtri'); ?></h3>
            <button type="button" class="mk-x" data-chiudi aria-label="<?php te('comune.chiudi'); ?>"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
        </div>
        <div id="mkFiltriCorpo"></div>
        <div class="mk-azioni">
            <button type="button" class="mk-btn is-tenue" id="mkFiltriReset"><?php te('market.reimposta'); ?></button>
            <button type="button" class="mk-btn" id="mkFiltriOk"><?php te('market.mostra_risultati'); ?></button>
        </div>
    </div>
</div>
<?php mk_pagina_fine(); ?>
