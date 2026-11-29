<?php
/* =====================================================================
   STANDOUT — IL MERCATO: offrire un mazzo o degli appunti (e cambiarli: ?edit={codice})
   I passi (docs §14.4.10): cosa → quale mazzo / quale PDF → i dati (titolo, descrizione, materia, parole chiave,
   copertina scelta fra le immagini del mazzo, immagini si/no) → il prezzo, disattivato a 0 € con l'avviso →
   l'anteprima come la vedrebbe chi ottiene → le due caselle obbligatorie → pubblica.
   Gli appunti: il browser disegna le prime pagine del PDF con pdf.js (_assets/vendor/pdfjs) e le carica come
   immagini di anteprima: il server non sa leggere un PDF.
   ===================================================================== */
require_once __DIR__ . '/../../lib/bootstrap.php';
require_once __DIR__ . '/../../lib/auth_check.php';
require_once __DIR__ . '/_comune.php';
$uid = (int)$utente_corrente['id'];
mk_pagina_se_manca();

$modifica = null;
if (is_string($_GET['edit'] ?? null)) {
    $s = mk_scheda(strtolower($_GET['edit']), $uid);
    if ($s && $s['is_mine'] && $s['status'] !== 'removed') $modifica = $s;
}
$mazzo = null;
if (!$modifica && isset($_GET['deck'], $_GET['type'])) {
    $mazzo = ['id' => sec_int($_GET['deck'], 1), 'type' => sec_enum($_GET['type'], ['study', 'vocab'], 'study')];
}
mk_pagina_inizio(t($modifica ? 'market.modifica_tit' : 'market.offri_tit'), 'offri', [
    'fonti' => mk_fonti($uid), 'autore' => mk_nome_utente($uid), 'bloccato' => mk_bloccato($uid),
    'modifica' => $modifica, 'mazzo' => $mazzo, 'max_pdf' => MK_MAX_PDF, 'max_carte' => MK_MAX_CARTE,
    'pdfjs' => PWA_BASE . '_assets/vendor/pdfjs/',
]);
?>
<header class="mk-hdr">
    <div class="mk-hdr-top">
        <a class="mk-ibtn" href="<?php echo sec_h($modifica ? 'mine.php?tab=mine' : 'index.php'); ?>" id="mkIndietro" aria-label="<?php te('market.indietro'); ?>"><?php echo mk_svg('indietro'); ?></a>
        <div class="mk-hdr-titoli">
            <h1 class="mk-titolo"><?php te($modifica ? 'market.modifica_tit' : 'market.offri_tit'); ?></h1>
            <div class="mk-sub" id="mkSub"><?php te($modifica ? 'market.modifica_sub' : 'market.offri_sub'); ?></div>
        </div>
    </div>
</header>
<main class="mk-pagina" style="max-width:680px" id="mkOffri"></main>
<?php mk_pagina_fine(); ?>
