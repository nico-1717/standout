<?php
require_once __DIR__ . '/../../lib/bootstrap.php';
require_once __DIR__ . '/../../lib/auth_check.php'; // Inserito il controllo login!

$current_user_id = $utente_corrente['id'];

// Categoria da pre-selezionare in automatico (arrivo da un link tipo "gioca con questa categoria")
$preselect_category_id = sec_int($_GET['preselect_category'] ?? 0, 0);

/* sec_db() DOPO auth_check: e' quest'ultimo a caricare security_core.php. */
$conn = sec_db();

/* Studio o lingua (?course=N): per le lingue si scelgono i mazzi del corso
   e, in piu', il verso della partita. Vedi fc_type.php. */
require_once __DIR__ . '/../../lib/fc/fc_type.php';
require_once __DIR__ . '/../../lib/fc/fc_icone.php';
fc_avvia((int)$current_user_id);
$fc_vocab = fc_is_vocab();

$cats = [];
$refs = []; // Usato per costruire l'albero a infiniti livelli

// SOLO le categorie di questo utente
[$fcW, $fcP] = fc_filtro_corso();
foreach (sec_all("SELECT * FROM " . fc_t('decks') . " WHERE user_id = ?" . $fcW . " ORDER BY name",
                 array_merge([(int)$current_user_id], $fcP)) as $row) {
    $row['children'] = [];
    $cats[] = $row;
}

// Assegnazione per referenza
foreach ($cats as &$c) {
    $refs[$c['id']] = &$c;
}

$tree = [];
foreach ($cats as &$c) {
    $pid = isset($c['parent_id']) ? (int)$c['parent_id'] : 0;
    if ($pid == 0) {
        $tree[$c['id']] = &$c;
    } else {
        if (isset($refs[$pid])) {
            $refs[$pid]['children'][] = &$c;
        } else {
            $tree[$c['id']] = &$c; // Fallback se il padre è sparito
        }
    }
}

// Helper: Ottiene tutti gli ID annidati per sommare i conteggi
function getAllCategoryIds($node) {
    $ids = [$node['id']];
    foreach ($node['children'] as $child) {
        $ids = array_merge($ids, getAllCategoryIds($child));
    }
    return $ids;
}

/* Una riga dell'elenco delle categorie (nel foglio «Cambia»): si spunta per
   giocarla, con la freccia si aprono le sottocategorie. Spuntare una categoria
   vuol dire anche tutte le sue sottocategorie (il valore le porta con se'). */
function renderGameCatRow($node, $level = 0) {
    $hasChildren = !empty($node['children']);
    $idsStr = implode(',', getAllCategoryIds($node));
    $pad = 10 + $level * 22;
    $color = (!empty($node['color']) && preg_match('/^#[0-9A-Fa-f]{6}$/', $node['color'])) ? $node['color'] : '#FF9500';
?>
<div class="cat-row" id="row-<?php echo (int)$node['id']; ?>" data-level="<?php echo (int)$level; ?>" style="--row-color:<?php echo sec_h($color); ?>;">
    <label class="cat-row-main" for="gsCat-<?php echo (int)$node['id']; ?>" style="padding-left:<?php echo (int)$pad; ?>px;">
        <?php if ($hasChildren): ?>
        <button type="button" class="cat-arrow" data-group="<?php echo (int)$node['id']; ?>" aria-expanded="false" aria-label="<?php te('fc.cs_espandi'); ?>">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>
        </button>
        <?php else: ?>
        <span class="cat-arrow-spacer"></span>
        <?php endif; ?>
        <span class="cat-icon"><?php echo fc_icona_svg(fc_icona_mazzo_di($node)); ?></span>
        <span class="cat-name"><?php echo sec_h($node['name']); ?></span>
        <span class="cat-badge count-badge" data-ids="<?php echo sec_h($idsStr); ?>">···</span>
        <span class="cat-check">
            <input type="checkbox" class="cat-checkbox" id="gsCat-<?php echo (int)$node['id']; ?>" value="<?php echo sec_h($idsStr); ?>" data-id="<?php echo (int)$node['id']; ?>" data-name="<?php echo sec_h($node['name']); ?>" aria-label="<?php te('fc.cg_seleziona_nome', ['nome' => $node['name']]); ?>">
            <i aria-hidden="true"></i>
        </span>
    </label>
    <?php if ($hasChildren): ?>
    <div class="cat-children" id="children-<?php echo (int)$node['id']; ?>">
        <?php foreach ($node['children'] as $child) { renderGameCatRow($child, $level + 1); } ?>
    </div>
    <?php endif; ?>
</div>
<?php
}
?>
<!DOCTYPE html>
<html lang="<?php echo htmlspecialchars(standout_lingua(), ENT_QUOTES); ?>">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=0, viewport-fit=cover">
<title><?php te('fc.cg_titolo'); ?></title>
<?php echo fc_boot_json(); ?>
<link rel="stylesheet" href="<?php echo PWA_BASE; ?>_assets/ui/base.css?v=<?php echo @filemtime(__DIR__ . '/../_assets/ui/base.css') ?: 1; ?>">
<link rel="stylesheet" href="<?php echo PWA_BASE; ?>fc/fc_game_setup.css?v=<?php echo @filemtime(__DIR__ . '/fc_game_setup.css') ?: 1; ?>">
</head>
<body>

<div class="app-header">
    <?php /* Si arriva qui dallo Storico (il tasto Gioca): la freccia ci riporta. */ ?>
    <a class="hdr-back" href="<?php echo sec_h(fc_url('fc_history.php')); ?>" aria-label="<?php te('fc.js_storico'); ?>" title="<?php te('fc.js_storico'); ?>">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
    </a>
    <div class="hdr-testi">
    <div class="hdr-title"><?php te('fc.cg_nuova_partita'); ?></div>
    <div class="hdr-sub"><?php if ($fc_vocab): $fcC = fc_corso(); ?><img class="fcv-hdr-flag" src="<?php echo sec_h(fc_lingua_bandiera($fcC['learn_lang'])); ?>" alt=""> <?php echo sec_h(fc_lingua_nome($fcC['learn_lang'])); ?><?php else: te('fc.cg_scegli_come'); endif; ?></div>
    </div>
</div>

<?php include __DIR__ . '/../partials/sidebar.html'; ?>

<?php
require_once __DIR__ . '/../../lib/fc/fc_impostazioni.php';
$fc_imp = fc_impostazioni((int)$current_user_id);
$fc_indizi = ($fc_imp['significato'] === 'aperto' && $fc_imp['esempi'] === 'aperto');
$fc_livelli_scelta = ['nuova', 'da_imparare', 'insidiosa', 'difficile', 'difficilissima', 'in_ripresa', 'quasi', 'sembra_facile', 'facile', 'la_sai'];
$fc_n_cat = count($cats);
$IC_SHUFFLE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg>';
$IC_BULB = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2Z"/></svg>';
$IC_FLAME = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-7 0 2 1 3 3 3 0-3-1-5 0-8Z"/></svg>';
?>
<div class="page gs-page" id="pageContent">

    <?php /* Il titolo sono le categorie scelte (nessuna = tutte). */ ?>
    <h1 class="gs-title" id="gsTitle" aria-live="polite"><?php te('fc.cg_tutte'); ?></h1>

    <button type="button" class="gs-cats" id="gsCatsBtn" aria-haspopup="dialog">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><path d="M17.5 14v7M14 17.5h7"/></svg>
        <span class="gs-cats-txt"><b><?php te('fc.cg_categorie'); ?></b> <span id="gsCatsInfo"></span></span>
        <span class="gs-cats-pill"><?php te('fc.cg_cambia'); ?></span>
    </button>

    <?php /* L'anteprima dal vivo: una carta vera di quelle che si giocheranno,
             come apparira' con le scelte di sotto. Un tocco: un'altra. */ ?>
    <div class="gs-preview">
        <button type="button" class="gs-card" id="gsCard" aria-label="<?php te('fc.cg_altra_carta'); ?>">
            <span class="gs-card-top">
                <span class="gs-lv" id="gsCardLv"></span>
                <span class="gs-live"><i></i><?php te('fc.cg_anteprima'); ?></span>
            </span>
            <span class="gs-card-body" id="gsCardBody"><span class="gs-card-front">···</span></span>
            <span class="gs-card-next"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg><?php te('fc.cg_altra_carta'); ?></span>
        </button>
        <?php if ($fc_vocab):
            /* Il verso: di partenza «dalla traduzione alla parola» (t2w), come gli avvii rapidi. */
            $fcC = fc_corso();
            $fcBi = '<img src="' . sec_h(fc_lingua_bandiera($fcC['learn_lang'])) . '" alt="">';
            $fcBk = '<img src="' . sec_h(fc_lingua_bandiera($fcC['known_lang'])) . '" alt="">';
            ?>
        <?php /* Il verso (opzione B): le due lingue con il tasto per scambiarle in
                 mezzo (a sinistra quella che si vede, a destra quella da dire),
                 e «Misto» accanto. Si parte dalla traduzione (t2w). */
            $fcNi = sec_h(fc_lingua_nome($fcC['learn_lang'], false));
            $fcNk = sec_h(fc_lingua_nome($fcC['known_lang'], false)); ?>
        <div class="gs-dir" data-learn="<?php echo $fcNi; ?>" data-known="<?php echo $fcNk; ?>">
            <div class="gs-swap" id="gsSwapBox">
                <span class="gs-side" id="gsSideA"><?php echo $fcBk; ?><span><?php echo $fcNk; ?></span></span>
                <button type="button" class="gs-swap-btn" id="gsSwap" aria-label="<?php te('fcv.verso'); ?>: <?php te('fcv.verso_t2w'); ?>">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7h13l-4-4M17 17H4l4 4"/></svg>
                </button>
                <span class="gs-side" id="gsSideB"><span><?php echo $fcNi; ?></span><?php echo $fcBi; ?></span>
            </div>
            <label class="gs-mixed"><input type="checkbox" id="gsMixed"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg><?php te('fcv.verso_mix'); ?></span></label>
        </div>
        <?php endif; ?>
    </div>

    <?php /* Le piastrelle: accese = arancioni. «Solo difficili» sceglie i livelli
             da ripassare (gli stessi di «solo le difficili» nel mazzo). */ ?>
    <div class="gs-tiles<?php echo $fc_vocab ? ' gs-tiles-2' : ''; ?>">
        <label class="gs-tile"><input type="checkbox" id="gsShuffle"<?php echo $fc_vocab ? ' checked' : ''; ?>><span><?php echo $IC_SHUFFLE; ?><?php te('fc.cg_mescola'); ?></span></label>
        <label class="gs-tile"><input type="checkbox" id="gsKids"><span><?php echo $IC_SHUFFLE; ?><?php te('fc.cg_mescola_figlie'); ?></span></label>
        <?php if ($fc_vocab): ?>
        <label class="gs-tile" title="<?php echo sec_h(t('fcv.indizi_aperti') . ' — ' . t('fcv.indizi_aperti_sub')); ?>"><input type="checkbox" id="fcvIndiziAperti"<?php echo $fc_indizi ? ' checked' : ''; ?>><span><?php echo $IC_BULB; ?><?php te('fc.cg_indizi'); ?></span></label>
        <?php endif; ?>
        <label class="gs-tile gs-tile-hard"><input type="checkbox" id="gsHard"><span><?php echo $IC_FLAME; ?><?php te('fc.cg_solo_difficili'); ?></span></label>
    </div>

    <div class="gs-seg gs-status" role="radiogroup" aria-label="<?php te('fc.cg_stato_carte'); ?>">
        <input type="radio" id="gs_tolearn" name="game_status" value="0" checked><label for="gs_tolearn"><?php te('fc.cg_to_learn'); ?> <b id="gsN0">·</b></label>
        <input type="radio" id="gs_learnt" name="game_status" value="1"><label for="gs_learnt"><?php te('fc.cg_learnt'); ?> <b id="gsN1">·</b></label>
        <input type="radio" id="gs_all" name="game_status" value="all"><label for="gs_all"><?php te('fc.cg_tutti_stati'); ?> <b id="gsNall">·</b></label>
    </div>

    <?php /* I livelli: niente di spuntato = tutti (la regola di fc_game_start.php). */ ?>
    <div class="gs-levels" role="group" aria-labelledby="gsLvTitle">
        <div class="gs-levels-head"><span id="gsLvTitle"><?php te('fc.cg_livelli'); ?></span><span id="gsLvInfo"><?php te('fc.cg_tutti_livelli'); ?></span></div>
        <div class="gs-levels-grid">
            <?php foreach ($fc_livelli_scelta as $lv): ?>
            <label class="gs-lv-dot lv-<?php echo $lv; ?>">
                <input type="checkbox" name="game_level" value="<?php echo $lv; ?>">
                <b data-lv="<?php echo $lv; ?>">·</b><span><?php te('fcv.liv_' . $lv); ?></span>
            </label>
            <?php endforeach; ?>
        </div>
    </div>
</div>

<div class="gs-bar">
    <div class="gs-recap" aria-live="polite"><b id="gsTotal">···</b><span id="gsTime"></span></div>
    <a class="gs-play is-off" id="gsPlay" href="#" aria-disabled="true">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4v16l13-8Z"/></svg><?php te('fc.cg_gioca'); ?>
    </a>
</div>

<?php /* Il foglio delle categorie: si spuntano (l'ordine in cui si spuntano e'
         quello della partita, se «in ordine»), «Tutte le categorie» le toglie. */ ?>
<div class="gs-sheet" id="gsSheet" role="dialog" aria-modal="true" aria-labelledby="gsSheetTitle" hidden>
    <div class="gs-sheet-back" data-close></div>
    <div class="gs-sheet-box">
        <div class="gs-sheet-head">
            <span id="gsSheetTitle"><?php te('fc.cg_scegli_categorie'); ?></span>
            <button type="button" class="gs-sheet-done" data-close><?php te('fc.cg_fatto'); ?></button>
        </div>
        <div class="gs-sheet-list">
            <label class="cat-row-main gs-all-row" for="gsAllCats">
                <span class="cat-arrow-spacer"></span>
                <span class="cat-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a14.5 14.5 0 0 1 0 18M12 3a14.5 14.5 0 0 0 0 18"/></svg></span>
                <span class="cat-name"><?php te('fc.cg_tutte'); ?></span>
                <span class="cat-badge" id="gsCountAll">···</span>
                <span class="cat-check"><input type="checkbox" id="gsAllCats" checked aria-label="<?php te('fc.cg_tutte'); ?>"><i aria-hidden="true"></i></span>
            </label>
            <?php foreach ($tree as $rootNode) renderGameCatRow($rootNode, 0); ?>
        </div>
        <div class="gs-sheet-note" id="gsOrderNote" hidden><?php te('fc.cg_ordine_scelta'); ?></div>
    </div>
</div>

<?php echo standout_i18n_json(['comune', 'fc', 'vocab', 'fcv']); ?>
<script nonce="<?php echo sec_nonce(); ?>">
(function () {
    'use strict';
    var USER = <?php echo (int)$current_user_id; ?>;
    var PRESELECT = <?php echo (int)$preselect_category_id; ?>;
    var VOCAB = <?php echo $fc_vocab ? 'true' : 'false'; ?>;
    var TOKEN = <?php echo json_encode(sec_csrf_token()); ?>;
    var N_CAT = <?php echo (int)$fc_n_cat; ?>;
    var HARD = ['da_imparare', 'difficile', 'difficilissima'];   /* fcv_da_ripassare() */
    var SECONDI_A_CARTA = 10;
    var $ = function (id) { return document.getElementById(id); };
    var esc = function (s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; };

    /* La scelta: le categorie nell'ordine in cui sono state spuntate (vuoto = tutte). */
    var chosen = [];       // [{id, ids, name}]
    var data = null;       // l'ultima risposta di fc_api_setup.php
    var shown = 0;         // quale carta dell'anteprima

    var status = function () { return document.querySelector('input[name="game_status"]:checked').value; };
    /* the direction: the side shown first (t2w = from the translation), and «Mixed» on top of it */
    var base = 't2w';
    var dir = function () { if (!VOCAB) return ''; return $('gsMixed').checked ? 'mix' : base; };
    var levels = function () { return Array.from(document.querySelectorAll('input[name="game_level"]:checked')).map(function (x) { return x.value; }); };
    var ids = function () { var all = []; chosen.forEach(function (c) { c.ids.split(',').forEach(function (i) { if (all.indexOf(i) < 0) all.push(i); }); }); return all; };

    /* ---------- the title, the bar of the categories ---------- */
    function paintChoice() {
        var t = $('gsTitle');
        if (!chosen.length) t.innerHTML = esc(T('fc.cg_tutte'));
        else t.innerHTML = esc(chosen[0].name) + chosen.slice(1).map(function (c) { return '<span>+ ' + esc(c.name) + '</span>'; }).join('');
        var n = chosen.length || N_CAT;
        $('gsCatsInfo').textContent = '· ' + T('fc.cg_n_di', { n: n, tot: N_CAT });
    }

    /* ---------- the numbers and the cards (fc_api_setup.php) ---------- */
    var asking = 0, timer = null;
    function refresh() {
        clearTimeout(timer);
        timer = setTimeout(function () {
            var mine = ++asking;
            var q = 'fc_api_setup.php?status=' + encodeURIComponent(status()) + '&cats=' + encodeURIComponent(ids().join(',')) + '&livelli=' + encodeURIComponent(levels().join(','));
            fetch(fcUrl(q), { credentials: 'same-origin' })
                .then(function (r) { return r.json(); })
                .then(function (j) { if (mine !== asking) return; data = j; shown = 0; paintNumbers(); paintCard(); paintChoice(); })
                .catch(function () {});
        }, 120);
    }

    function paintNumbers() {
        $('gsN0').textContent = data.status['0'];
        $('gsN1').textContent = data.status['1'];
        $('gsNall').textContent = data.status.all;
        document.querySelectorAll('.gs-lv-dot b').forEach(function (b) { b.textContent = data.levels[b.dataset.lv] || 0; });
        var lv = levels();
        $('gsLvInfo').textContent = lv.length ? T('fc.cg_n_di', { n: lv.length, tot: 10 }) : T('fc.cg_tutti_livelli');
        $('gsTotal').textContent = T('fc.cg_n_carte', { n: data.total });
        $('gsTime').textContent = data.total ? T('fc.cg_minuti', { n: Math.max(1, Math.ceil(data.total * SECONDI_A_CARTA / 60)) }) : T('fc.cg_nessuna_carta');
        var play = $('gsPlay');
        play.classList.toggle('is-off', !data.total);
        play.setAttribute('aria-disabled', data.total ? 'false' : 'true');
        play.href = data.total ? startUrl() : '#';
        $('gsHard').checked = lv.length === HARD.length && HARD.every(function (h) { return lv.indexOf(h) >= 0; });
    }

    /* the card as the game will show it: the side asked, and the hints (open or covered) */
    function paintCard() {
        var body = $('gsCardBody'), lvEl = $('gsCardLv');
        var c = data && data.cards.length ? data.cards[shown % data.cards.length] : null;
        $('gsCard').classList.toggle('is-empty', !c);
        if (!c) { lvEl.className = 'gs-lv'; lvEl.textContent = ''; body.innerHTML = '<span class="gs-card-empty">' + esc(T('fc.cg_nessuna_carta')) + '</span>'; return; }
        lvEl.className = 'gs-lv lv-' + c.level;
        lvEl.innerHTML = '<i></i>' + esc(T('fcv.liv_' + c.level));
        var d = dir(), wordSide = VOCAB && (d === 'w2t' || (d === 'mix' && shown % 2 === 1));
        var front = VOCAB ? (wordSide ? c.front : (c.back || c.front)) : c.front;
        var blank = function (t) { return '_'.repeat(Math.max(3, Math.min(10, t.length))); };
        /* no translation: the card asks to complete its example, in either direction */
        var completion = VOCAB && !String(c.back || '').trim() && c.example.length > 0;
        if (completion) front = c.example.map(function (p) { return p.h ? blank(p.t) : p.t; }).join('');
        var html = '<span class="gs-card-front">' + esc(front) + '</span>';
        if (VOCAB) {
            var open = $('fcvIndiziAperti') && $('fcvIndiziAperti').checked;
            var ex = c.example.map(function (p) {
                if (!p.h) return esc(p.t);
                return wordSide ? '<b>' + esc(p.t) + '</b>' : '<span class="gs-gap">' + blank(p.t) + '</span>';
            }).join('');
            if (c.meaning) html += open ? '<span class="gs-card-meaning">' + esc(c.meaning) + '</span>' : '<span class="gs-card-hidden"></span>';
            if (ex && !completion) html += open ? '<span class="gs-card-ex">“' + ex + '”</span>' : '<span class="gs-card-hidden gs-short"></span>';
        } else if (!c.front && c.back) {
            html = '<span class="gs-card-front">' + esc(c.back) + '</span>';
        }
        body.innerHTML = html;
    }

    function startUrl() {
        var all = ids();
        var q = 'fc_game_start.php?category_id=' + encodeURIComponent(all.length ? all.join(',') : '0')
              + (chosen.length === 1 ? '&category_name=' + encodeURIComponent(chosen[0].name) : '')
              + '&status=' + encodeURIComponent(status()) + '&order=' + ($('gsShuffle').checked ? 'random' : 'in_order')
              + '&user_id=' + USER;
        if (dir()) q += '&dir=' + encodeURIComponent(dir());
        var lv = levels();
        if (lv.length) q += '&livelli=' + encodeURIComponent(lv.join(','));
        if ($('gsKids').checked) q += '&figlie=1';
        return fcUrl(q);
    }

    /* ---------- events ---------- */
    $('gsCard').addEventListener('click', function () { if (data && data.cards.length > 1) { shown++; paintCard(); } });
    function dirChanged() {
        var box = document.querySelector('.gs-dir');
        if (box) {
            var a = $('gsSideA'), b = $('gsSideB'), flagA = a.querySelector('img'), flagB = b.querySelector('img');
            /* left: what the card shows; right: what you answer */
            var shownName = base === 't2w' ? box.dataset.known : box.dataset.learn;
            var answerName = base === 't2w' ? box.dataset.learn : box.dataset.known;
            if ((a.dataset.side || 'k') !== (base === 't2w' ? 'k' : 'l')) {
                var fa = flagA.src; flagA.src = flagB.src; flagB.src = fa;
                a.dataset.side = base === 't2w' ? 'k' : 'l';
            }
            a.querySelector('span').textContent = shownName;
            b.querySelector('span').textContent = answerName;
            $('gsSwapBox').classList.toggle('is-off', $('gsMixed').checked);
            $('gsSwap').setAttribute('aria-label', T('fcv.verso') + ': ' + T(base === 't2w' ? 'fcv.verso_t2w' : 'fcv.verso_w2t'));
        }
        paintCard();
        if (data) $('gsPlay').href = data.total ? startUrl() : '#';
    }
    if (VOCAB) {
        $('gsSwap').addEventListener('click', function () {
            base = base === 't2w' ? 'w2t' : 't2w';
            $('gsMixed').checked = false;
            var btn = this; btn.classList.remove('spin'); void btn.offsetWidth; btn.classList.add('spin');
            dirChanged();
        });
        $('gsMixed').addEventListener('change', dirChanged);
    }
    document.querySelectorAll('input[name="game_status"], input[name="game_level"]').forEach(function (r) { r.addEventListener('change', refresh); });
    $('gsShuffle').addEventListener('change', function () { if (data && data.total) $('gsPlay').href = startUrl(); paintOrderNote(); });
    /* le sottocarte mescolate: la scelta resta per la prossima partita (questo browser) */
    try { $('gsKids').checked = localStorage.getItem('fc_mescola_figlie') === '1'; } catch (e) {}
    $('gsKids').addEventListener('change', function () {
        try { localStorage.setItem('fc_mescola_figlie', this.checked ? '1' : '0'); } catch (e) {}
        if (data && data.total) $('gsPlay').href = startUrl();
    });
    $('gsHard').addEventListener('change', function () {
        var on = this.checked;
        document.querySelectorAll('input[name="game_level"]').forEach(function (x) { x.checked = on && HARD.indexOf(x.value) >= 0; });
        refresh();
    });
    var hints = $('fcvIndiziAperti');
    if (hints) hints.addEventListener('change', function () {
        /* the same choice as the cog in the game, saved on the profile */
        var v = hints.checked ? 'aperto' : 'tocco';
        var fd = new FormData();
        fd.append('significato', v); fd.append('esempi', v); fd.append('csrf_token', TOKEN);
        fetch('fc_settings_api.php', { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-CSRF-Token': TOKEN } }).catch(function () {});
        paintCard();
    });
    $('gsPlay').addEventListener('click', function (e) { if (this.classList.contains('is-off')) e.preventDefault(); });

    /* ---------- the categories sheet ---------- */
    var sheet = $('gsSheet');
    function openSheet() { sheet.hidden = false; requestAnimationFrame(function () { sheet.classList.add('open'); }); countCats(); }
    function closeSheet() { sheet.classList.remove('open'); setTimeout(function () { sheet.hidden = true; }, 280); }
    $('gsCatsBtn').addEventListener('click', openSheet);
    sheet.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', closeSheet); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });

    sheet.querySelectorAll('.cat-arrow').forEach(function (b) {
        b.addEventListener('click', function (e) {
            e.preventDefault(); e.stopPropagation();
            var box = $('children-' + b.dataset.group), open = !box.classList.contains('open');
            box.classList.toggle('open', open);
            b.classList.toggle('open', open);
            b.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
    });

    function paintChecks() {
        sheet.querySelectorAll('.cat-checkbox').forEach(function (cb) {
            var i = chosen.findIndex(function (c) { return c.id === cb.dataset.id; });
            cb.checked = i >= 0;
            cb.nextElementSibling.textContent = i >= 0 && chosen.length > 1 ? String(i + 1) : '';
        });
        $('gsAllCats').checked = !chosen.length;
        paintOrderNote();
    }
    function paintOrderNote() { $('gsOrderNote').hidden = !(chosen.length > 1 && !$('gsShuffle').checked); }
    sheet.querySelectorAll('.cat-checkbox').forEach(function (cb) {
        cb.addEventListener('change', function () {
            if (cb.checked) chosen.push({ id: cb.dataset.id, ids: cb.value, name: cb.dataset.name });
            else chosen = chosen.filter(function (c) { return c.id !== cb.dataset.id; });
            paintChecks(); paintChoice(); refresh();
        });
    });
    $('gsAllCats').addEventListener('change', function () {
        chosen = []; paintChecks(); paintChoice(); refresh();
    });

    /* how many cards in each category, with the card status chosen */
    function countCats() {
        fetch(fcUrl('fc_api_counts.php?status=' + encodeURIComponent(status()) + '&user_id=' + USER), { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (d) {
                $('gsCountAll').textContent = d.all || 0;
                sheet.querySelectorAll('.count-badge').forEach(function (b) {
                    var n = 0;
                    b.dataset.ids.split(',').forEach(function (id) { n += parseInt(d['cat_' + id], 10) || 0; });
                    b.textContent = n;
                });
            }).catch(function () {});
    }

    /* arriving with «play this category» */
    if (PRESELECT) {
        var cb = sheet.querySelector('.cat-checkbox[data-id="' + PRESELECT + '"]');
        if (cb) chosen.push({ id: cb.dataset.id, ids: cb.value, name: cb.dataset.name });
    }
    paintChecks(); paintChoice(); refresh();
})();
</script>

</body>
</html>
