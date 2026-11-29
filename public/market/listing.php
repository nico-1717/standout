<?php
/* =====================================================================
   STANDOUT — IL MERCATO: la scheda di un annuncio. Anche il link pubblico /market/d/{codice} arriva qui
   (regola in .htaccess): si apre SENZA accesso, con l'anteprima per WhatsApp e Telegram (Open Graph);
   per ottenere, recensire o segnalare bisogna entrare.
   I dati della scheda (mk_scheda) viaggiano dentro la pagina: market.js (paginaScheda) la disegna subito,
   senza una seconda richiesta.
   ===================================================================== */
require_once __DIR__ . '/../../lib/bootstrap.php';
require_once __DIR__ . '/../../lib/auth_core.php';
require_once __DIR__ . '/_comune.php';
mk_pagina_se_manca();

$utente = standout_utente_corrente();
$uid = $utente ? (int)$utente['id'] : 0;
$codice = is_string($_GET['c'] ?? null) ? strtolower(trim($_GET['c'])) : '';
$scheda = mk_scheda($codice, $uid);

if (!$scheda) {
    http_response_code(404);
    mk_pagina_inizio(t('market.titolo'), 'nontrovato');
    echo '<div class="mk-pagina"><div class="mk-vuoto"><div class="mk-vuoto-ic">' . mk_svg('negozio') . '</div><h3>'
       . sec_h(t('market.non_trovato')) . '</h3><p>' . sec_h(t('market.non_trovato_testo')) . '</p><a class="mk-btn" href="'
       . sec_h(PWA_BASE . 'market/index.php') . '">' . sec_h(t('market.vai_al_mercato')) . '</a></div></div>';
    mk_pagina_fine($uid > 0);
    exit;
}

$assoluto = function (string $percorso): string {
    if (preg_match('#^https?://#', $percorso)) return $percorso;
    $host = defined('STANDOUT_HOST') ? (string)STANDOUT_HOST : (string)($_SERVER['SERVER_NAME'] ?? '');
    return 'https://' . $host . $percorso;
};
$desc = trim(mb_strimwidth(preg_replace('/\s+/u', ' ', (string)$scheda['description']), 0, 180, '…'));
if ($desc === '') $desc = t('market.og_descrizione', ['n' => $scheda['kind'] === 'notes' ? $scheda['pages'] : $scheda['cards']]);
$meta = [
    'og:type' => 'website', 'og:site_name' => 'Standout', 'og:title' => (string)$scheda['title'],
    'og:description' => $desc, 'og:url' => $assoluto($scheda['link']),
];
if (!empty($scheda['cover']['url'])) $meta['og:image'] = $assoluto((string)$scheda['cover']['url']);

mk_pagina_inizio($scheda['title'] . ' · ' . t('market.titolo'), 'scheda', [
    'scheda' => $scheda, 'connesso' => $uid > 0,
    'accesso' => PWA_BASE . 'index.php?auth=richiesto',
]);
?>
<header class="mk-hdr">
    <div class="mk-hdr-top">
        <a class="mk-ibtn" href="<?php echo sec_h(PWA_BASE . 'market/index.php'); ?>" id="mkIndietro" aria-label="<?php te('market.indietro'); ?>"><?php echo mk_svg('indietro'); ?></a>
        <div class="mk-hdr-titoli">
            <h1 class="mk-titolo" style="font-size:17px"><?php te('market.titolo'); ?></h1>
        </div>
        <button type="button" class="mk-ibtn" id="mkCondividi" aria-label="<?php te('market.condividi'); ?>"><?php echo mk_svg('condividi'); ?></button>
        <?php if ($uid > 0): ?>
        <button type="button" class="mk-ibtn" id="mkSalvaTesta" aria-label="<?php te('market.salva'); ?>">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19.5 12.6 12 20l-7.5-7.4A4.6 4.6 0 0 1 12 6.6a4.6 4.6 0 0 1 7.5 6Z"/></svg>
        </button>
        <?php endif; ?>
    </div>
</header>
<main class="mk-pagina" id="mkScheda"></main>

<div class="mk-velo" id="mkSegnala" aria-hidden="true">
    <div class="mk-foglio-p" role="dialog" aria-modal="true" aria-labelledby="mkSegnalaTit">
        <div class="mk-maniglia"></div>
        <div class="mk-foglio-testa">
            <h3 id="mkSegnalaTit"><?php te('market.segnala_tit'); ?></h3>
            <button type="button" class="mk-x" data-chiudi aria-label="<?php te('comune.chiudi'); ?>"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
        </div>
        <p style="margin:0 0 8px;color:var(--text-2);font-size:14px;line-height:1.4"><?php te('market.segnala_testo'); ?></p>
        <div class="mk-campo"><div class="mk-seg" id="mkSegnalaMotivi" style="flex-direction:column"></div></div>
        <div class="mk-campo"><textarea class="mk-area" id="mkSegnalaTesto" maxlength="1000" placeholder="<?php te('market.segnala_ph'); ?>"></textarea></div>
        <div class="mk-azioni"><button type="button" class="mk-btn is-rosso" id="mkSegnalaInvia"><?php te('market.segnala_invia'); ?></button></div>
    </div>
</div>
<?php mk_pagina_fine($uid > 0); ?>
