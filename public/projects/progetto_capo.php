<?php
/* =====================================================================
   progetto_capo.php — la testa della pagina di un progetto (incluso da progetti.php):
   il nome grande, il tempo e la spunta, l'onda col punto dove si e' arrivati, la riga con la data, le attivita' e la nota,
   le tre schede. La nota e le attivita' si aprono in una finestra sola; il resto sta nel menu dei tre puntini (progetto.js).
   ===================================================================== */
/* chi si scorre di lato: i fratelli nell'ordine in cui si vedono nell'elenco, compreso lui */
$pgPadre = (int)($selectedProject['parent_id'] ?? 0); if (!isset($byId[$pgPadre])) $pgPadre = 0;
$pgFila = array_map('intval', $pgPadre ? ($childrenOf[$pgPadre] ?? []) : array_column($rootProjects, 'id')); if (!in_array($selId, $pgFila, true)) $pgFila = [$selId];
$pgTeste = prog_teste((int)$current_user_id, $byId, $totalMemo, $pgFila);
$pgOnda = $pgTeste[array_search($selId, array_column($pgTeste, 'id'), true)]['w'];
$pgFatto = $selectedProject['stato'] === 'completed';
$pgAttN = (int)(sec_one("SELECT COUNT(*) AS n FROM todos WHERE user_id = ? AND project_id = ? AND list_type = 'todo' AND is_done = 0", [(int)$current_user_id, $selId], 'ii')['n'] ?? 0);
$pgOggi = 0; foreach (pr_da_fare((int)$current_user_id, date('Y-m-d')) as $x) if ($x['id'] === $selId) $pgOggi = (int)$x['manca'];
/* un tocco sul tempo o sul tasto apre lo storico di questo progetto, e da li' parte il suo pomodoro */
$statsHero = ' data-stats-id="' . $selId . '" data-stats-nome="' . sec_h($selectedProject['name']) . '" data-stats-colore="' . sec_h($accent) . '"'
           . ' data-stats-min="' . ($dailyMin > 0 ? $dailyMin : min(600, max(0, $pgOggi))) . '" data-stats-daily="' . ($dailyMin > 0 && !$dailyFatto ? 1 : '') . '"'
           . ' data-on-click="prOpenStats(+this.dataset.statsId, this.dataset.statsNome, this.dataset.statsColore, this.dataset.statsMin, this.dataset.statsDaily)"';
$pgDati = [
    'id' => $selId, 'nome' => (string)$selectedProject['name'], 'colore' => $accent, 'suo' => (int)$selectedProject['color_edited'] === 1,
    'fila' => $pgTeste, 'pref' => $heroFav, 'figli' => !empty($selectedTree['children']),
    'padre' => $pgPadre > 0 ? ['id' => $pgPadre, 'nome' => (string)$byId[$pgPadre]['name'], 'colore' => (string)$byId[$pgPadre]['color']] : null,
    'scadenza' => $selectedProject['data_scadenza'], 'obiettivo' => $selectedProject['data_obiettivo'], 'att' => $pgAttN, 'attiva' => $heroTodo,
    'ripete' => pr_questa_settimana((int)$current_user_id, $selId),   // i sette giorni («1h ogni giorno»)
    // il suo mazzo, la sua lingua, quelli di chi sta sotto
    'mazzo' => $corsoHero && $deckStato !== 'proprio' ? ['corso' => (int)$corsoHero['id'], 'nome' => (string)$corsoHero['breve']]
             : ($deckStato === 'proprio' ? ['id' => (int)$deckDati['id'], 'nome' => (string)$deckDati['name']]
             : ($deckStato === 'figli' ? ['figli' => true] : null)),
];
/* 28 January, con l'anno solo se non e' questo o quello dopo da vicino */
$pgData = function (string $d): string {
    $ts = strtotime($d . ' 12:00:00'); $mesi = abs($ts - time()) / 86400 / 30;
    return class_exists('IntlDateFormatter')
        ? (string)(new IntlDateFormatter(standout_lingua() === 'en' ? 'en_GB' : standout_lingua(), IntlDateFormatter::NONE, IntlDateFormatter::NONE, null, null, $mesi < 11 ? 'd MMMM' : 'd MMMM y'))->format($ts)
        : prog_data_breve($d);
};
?>
<script nonce="<?php echo sec_nonce(); ?>">window.PG = <?php echo json_encode($pgDati, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE); ?>;</script>
<div class="pg-capo" id="pgCapo" style="--accent:<?php echo sec_h($accent); ?>; --row-color:<?php echo sec_h($accent); ?>;">
    <?php /* I fratelli: i loro nomi in fila, e di lato alla pagina le loro teste (progetto.js li mette prima e dopo questa). */ ?>
    <?php if (count($pgTeste) > 1): ?>
    <nav class="pg-tab" id="pgTab" aria-label="<?php te('prima.fratelli'); ?>">
        <?php foreach ($pgTeste as $k => $x): ?><a href="progetti.php?id=<?php echo $x['id']; ?>" data-v="<?php echo $k; ?>"<?php echo $x['id'] === $selId ? ' aria-current="page"' : ''; ?> style="--c:<?php echo sec_h($x['colore']); ?>"><?php echo sec_h($x['nome']); ?></a><?php endforeach; ?>
    </nav>
    <?php endif; ?>
    <div class="pf-eroe" id="pgFila"><section class="pf-uno" id="pgIo">
    <div class="pf-nome">
        <div class="pg-testi">
            <?php /* il nome si modifica scrivendoci sopra */ ?>
            <span class="pr-hero-name<?php echo $pgFatto ? ' fatto' : ''; ?>" id="prHeroName" contenteditable="true" spellcheck="false" data-id="<?php echo $selId; ?>" data-prima="<?php echo sec_h($selectedProject['name']); ?>"><?php echo sec_h($selectedProject['name']); ?></span>
            <div class="pg-sotto">
                <button type="button" class="pr-check pr-check-<?php echo sec_h($selectedProject['stato']); ?>" data-id="<?php echo $selId; ?>" aria-label="<?php te('progetti.cambia_stato'); ?>">
                    <svg class="pr-ic-empty" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="12" cy="12" r="9.5"/></svg>
                    <svg class="pr-ic-done" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.5" fill="currentColor"/><path d="M7.6 12.4l3 3 5.8-6.3" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
                    <svg class="pr-ic-planned" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9.5"/><path d="M12 7.5v4.8l3 2" stroke-linecap="round"/></svg>
                </button>
                <button type="button" class="pg-tempo"<?php echo $statsHero; ?> title="<?php te('prima.statistiche'); ?>"><?php
                    $pgTot = (int)($totalMemo[$selId] ?? 0);
                    echo sec_h($pgTot <= 0 ? t('prima.mai') : ($pgOnda[11] > 0 ? t('prima.in_tutto_sett', ['a' => prog_fmt_duration($pgTot), 'b' => prog_fmt_duration($pgOnda[11])]) : t('prima.in_tutto', ['a' => prog_fmt_duration($pgTot)])));
                ?></button>
            </div>
        </div>
        <?php if (isset($pomoRamo[$selId])): ?>
        <a class="pf-via vivo" href="pomodoro.php" aria-label="<?php te('progetti.in_corso'); ?>"><i></i><span data-pomo-live><?php echo sec_h(prog_tempo_vivo($pomoAttivo)); ?></span></a>
        <?php elseif ($dailyMin > 0): ?>
        <button type="button" class="pf-via pr-focus<?php echo $dailyFatto ? ' is-done' : ''; ?>" data-daily-min="<?php echo $dailyMin; ?>" data-daily-id="<?php echo $selId; ?>"<?php echo $statsHero; ?> aria-label="<?php te('prima.concentra'); ?>"><?php
            echo $dailyFatto ? '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
                             : '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>'; ?></button>
        <?php else: ?>
        <button type="button" class="pf-via"<?php echo $statsHero; ?> aria-label="<?php te('prima.concentra'); ?>"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg></button>
        <?php endif; ?>
    </div>
    <div class="pf-campo" id="pgOnda"></div>
    </section></div>

    <?php /* Se si ripete: questa settimana, un giorno per colonna, che si riempie con quello che si e' fatto (progetto.js). Un tocco la cambia. */ ?>
    <button type="button" class="pg-sette" id="pgSette"<?php echo $pgDati['ripete'] ? '' : ' hidden'; ?>></button>

    <div class="pg-linea" id="pgLinea">
        <?php foreach ($dTag as $dt): $pgCampo = $dt['campo'] === 'scadenza' ? 'scadenza' : 'obiettivo'; $pgVal = (string)$selectedProject[$pgCampo === 'scadenza' ? 'data_scadenza' : 'data_obiettivo']; ?>
        <button type="button" class="pr-md-<?php echo sec_h($dt['status']); ?>" data-valore="<?php echo sec_h($pgVal); ?>" data-on-click="prScegliData(<?php echo $selId; ?>, '<?php echo $pgCampo; ?>', this)" aria-label="<?php te('prima.' . $pgCampo); ?> <?php echo sec_h($pgData($pgVal)); ?>">
            <?php if ($pgCampo === 'scadenza'): ?><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4h13l-3 4 3 4H5"/></svg>
            <?php else: ?><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/></svg><?php endif; ?>
            <?php echo sec_h($pgData($pgVal)); ?>
        </button>
        <?php endforeach; ?>
        <button type="button" id="pgAtt" data-pg="att"<?php echo $pgAttN || $heroTodo ? '' : ' hidden'; ?>><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.6 4.6L19 7.4"/></svg><span><?php echo sec_h($pgAttN === 1 ? t('prima.una_att') : ($pgAttN ? t('prima.n_att', ['n' => $pgAttN]) : t('prima.attivita'))); ?></span></button>
        <button type="button" id="pgNotaTasto" data-pg="nota"<?php echo $heroNote === '' ? ' hidden' : ''; ?>><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h14v16H5zM9 9h6M9 13h6"/></svg><?php te('prima.nota'); ?></button>
    </div>

    <?php /* La nota, in breve: un tocco apre la finestra per leggerla tutta e scriverci. */ ?>
    <div class="pg-nota" id="pgNota"<?php echo $heroNote === '' ? ' hidden' : ''; ?>>
        <div class="t"><span><?php te('prima.nota'); ?></span><button type="button" data-pg="nota"><?php te('prima.apri'); ?></button></div>
        <div class="pr-hero-note<?php echo $heroNote === '' ? ' pr-nota-vuota' : ' raw-text-content'; ?>" id="prNota" data-id="<?php echo $selId; ?>" data-raw="<?php echo $heroNote; ?>"><?php if ($heroNote === '') te('progetti.aggiungi_nota'); ?></div>
    </div>

    <?php /* Le tre viste: Elenco (i sotto-progetti), Calendario (calendario.js dentro #ppHost) e Tracker. */ ?>
    <nav class="pp-views" id="ppViews" aria-label="<?php te('piano.v_elenco'); ?>">
        <button type="button" data-pp="list" class="on"><?php te('piano.v_elenco'); ?></button>
        <button type="button" data-pp="cal"><?php te('piano.v_calendario'); ?></button>
        <button type="button" data-pp="trk"><?php te('tracker.tab'); ?></button>
    </nav>
</div>

<?php /* La finestra della nota e delle attivita'. */ ?>
<div class="pg-velo" id="pgVelo" data-sb-popup hidden>
    <div class="pg-fin" role="dialog" aria-modal="true" aria-label="<?php te('prima.nota'); ?>" style="--accent:<?php echo sec_h($accent); ?>">
        <span class="pg-presa" aria-hidden="true"></span>
        <div class="t"><button type="button" data-w="nota"><?php te('prima.nota'); ?></button><button type="button" data-w="att"><?php te('prima.attivita'); ?><small id="pgNAtt"><?php echo $pgAttN ?: ''; ?></small></button><span></span><button type="button" class="fine" data-w="fine"><?php te('prima.fine'); ?></button></div>
        <div class="c" data-c="nota">
            <div class="pr-nota-edit" id="prNotaEdit" hidden>
                <?php
                    $ft_editor_id = 'prNotaEditor'; $ft_field = 'prNotaField'; $ft_raw = $selectedProject['note'] ?? '';
                    $ft_placeholder = t('progetti.scrivi_nota'); $ft_open = true;
                    include __DIR__ . '/../partials/format_toolbar.php';
                ?>
            </div>
        </div>
        <div class="c" data-c="att"><div class="pr-hero-todo<?php echo $heroTodo ? '' : ' pr-hidden'; ?>" id="prHeroTodo"></div></div>
        <button type="button" id="prTodoBtn" class="<?php echo $heroTodo ? 'is-on' : ''; ?>" data-project="<?php echo $selId; ?>" hidden></button>
    </div>
</div>
