<?php
/* =====================================================================
   STANDOUT — IL MERCATO: la testa e il piede comuni delle pagine (public/market/*).
   Non e' una pagina: lo includono index.php, listing.php, sell.php, mine.php, mod.php.

   Ogni pagina passa i dati iniziali a market.js in un <script type="application/json" id="mkDati">: il codice di
   pagina (data-pagina sul body) sceglie quale parte di market.js parte. Le chiamate vanno tutte a /api/v1/market/*
   (lib/market/market_api.php) con il cookie: standout_fetch.js aggiunge da solo il token CSRF alle scritture.
   ===================================================================== */

require_once __DIR__ . '/../../lib/market/market_core.php';
require_once __DIR__ . '/../../lib/fc/fc_type.php';

/** Le lingue (nome nella lingua dell'interfaccia e bandiera) per le etichette e i filtri disegnati da market.js. */
function mk_pagina_lingue(): array {
    $out = [];
    foreach (FC_LINGUE as $c => $v) $out[$c] = ['n' => fc_lingua_nome($c, true), 'b' => fc_lingua_nome($c, false), 'f' => fc_lingua_bandiera($c)];
    return $out;
}

function mk_pagina_inizio(string $titolo, string $pagina, array $dati = [], array $meta = []): void {
    $lingua = function_exists('standout_lingua') ? standout_lingua() : 'it';
    $v = fn(string $f) => @filemtime(__DIR__ . '/' . $f) ?: 1;
    $icone = fc_icone_mazzo();
    ?>
<!DOCTYPE html>
<html lang="<?php echo sec_h($lingua); ?>">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="format-detection" content="telephone=no">
<meta name="theme-color" content="#F2F2F7" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">
<meta name="csrf-token" content="<?php echo sec_h(sec_csrf_token()); ?>">
<title><?php echo sec_h($titolo); ?></title>
<?php foreach ($meta as $k => $val): /* anteprima per WhatsApp e Telegram (Open Graph) */ ?>
<meta property="<?php echo sec_h($k); ?>" content="<?php echo sec_h($val); ?>">
<?php endforeach; ?>
<link rel="stylesheet" href="<?php echo PWA_BASE; ?>_assets/ui/base.css?v=<?php echo @filemtime(__DIR__ . '/../_assets/ui/base.css') ?: 1; ?>">
<link rel="stylesheet" href="<?php echo PWA_BASE; ?>market/market.css?v=<?php echo $v('market.css'); ?>">
<script src="<?php echo PWA_BASE; ?>_assets/js/standout_fetch.js?v=<?php echo @filemtime(__DIR__ . '/../_assets/js/standout_fetch.js') ?: 1; ?>"></script>
<?php echo standout_i18n_json(['comune', 'market']); ?>
</head>
<body class="mk-body" data-pagina="<?php echo sec_h($pagina); ?>">
<script type="application/json" id="mkDati"><?php echo json_encode($dati + [
    'base' => PWA_BASE, 'lingue' => mk_pagina_lingue(), 'icone' => $icone, 'ui' => $lingua,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP); ?></script>
<?php
}

function mk_pagina_fine(bool $sidebar = true): void {
    $v = @filemtime(__DIR__ . '/market.js') ?: 1;
    ?>
<div class="mk-toast" id="mkToast" role="status" aria-live="polite"></div>
<?php if ($sidebar) include __DIR__ . '/../partials/sidebar.php'; ?>
<script src="<?php echo PWA_BASE; ?>market/market.js?v=<?php echo $v; ?>"></script>
</body>
</html>
<?php
}

/** Se la migrazione non c'e', una pagina gentile al posto di un errore di database. */
function mk_pagina_se_manca(): void {
    if (mk_pronto()) return;
    mk_pagina_inizio(t('market.titolo'), 'manca');
    echo '<div class="mk-pagina"><div class="mk-manca"><h2>' . sec_h(t('market.non_pronto_tit')) . '</h2><p>'
       . sec_h(t('market.non_pronto_testo')) . '</p><code>sql/migrations/2026-11-29_market.sql</code></div></div>';
    mk_pagina_fine();
    exit;
}

/** Le icone disegnate a mano (stessa famiglia di quelle delle flashcard), usate da PHP. */
function mk_svg(string $nome): string {
    $p = [
        'cerca'   => '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
        'piu'     => '<path d="M12 5v14M5 12h14"/>',
        'libreria'=> '<path d="M4 19.5V5a2 2 0 0 1 2-2h3v18H6a2 2 0 0 1-2-1.5Z"/><path d="M9 3h4v18H9"/><path d="m14.5 4.2 3.7-1 3.6 16.5-3.7 1Z"/>',
        'indietro'=> '<path d="m15 18-6-6 6-6"/>',
        'condividi'=> '<path d="M12 3v13"/><path d="m7 8 5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
        'scudo'   => '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>',
        'negozio' => '<path d="M3 9.5 5 4h14l2 5.5"/><path d="M3 9.5a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12.5V20h14v-7.5"/><path d="M10 20v-4.5h4V20"/>',
    ][$nome] ?? '';
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' . $p . '</svg>';
}
