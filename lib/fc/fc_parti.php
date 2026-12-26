<?php
/* ============================================================================
   fc_parti.php — UNA PARTITA SU ALCUNI LIVELLI GIOCA SOLO LE PARTI DI QUEI LIVELLI

   (22/12/2026, chiesto da Nico) Scegliendo «difficile», una carta madre
   difficile con le figlie facili si gioca da sola, e una madre facile con una
   figlia difficile mostra solo la figlia. Prima bastava una parte al livello
   giusto e usciva la carta intera.

   I livelli scelti stanno in fc_games.part_levels (separati da virgole; NULL =
   tutti). Le parti fuori scelta si decidono con i livelli di QUANDO LA PARTITA
   E' COMINCIATA: una carta che sale di livello mentre si gioca non sparisce.
   La loro riga nasce lo stesso, con user_answer = 'Fuori': non si vede, non si
   conta e non e' un voto, ma la posizione sa di che carta madre si tratta.

   Un ripasso non ha livelli suoi: lascia fuori quello che era fuori nella
   partita di origine.

   Senza la colonna (migrazione non ancora eseguita) si gioca la carta intera.
   La stessa regola sta nell'app: src/features/flashcards/game.ts (skippedParts).
   ============================================================================ */

require_once __DIR__ . '/fc_type.php';
require_once __DIR__ . '/fc_vocab_gioco.php';

const FC_FUORI = 'Fuori';

function fc_parti_attiva(): bool {
    static $ok = null;
    if ($ok === null) $ok = (bool)sec_one("SHOW COLUMNS FROM fc_games LIKE 'part_levels'");
    return $ok;
}

/** "difficile,insidiosa" -> ['difficile' => true, ...]; i nomi sconosciuti cadono. */
function fc_parti_leggi(?string $testo): array {
    $out = [];
    foreach (explode(',', (string)$testo) as $lv) {
        $lv = trim($lv);
        if (in_array($lv, FCV_LIVELLI, true)) $out[$lv] = true;
    }
    return $out;
}

function fc_parti_scrivi(int $gameId, array $livelli): void {
    if (!$livelli || !fc_parti_attiva()) return;
    sec_q("UPDATE fc_games SET part_levels = ? WHERE id = ?", [implode(',', array_keys($livelli)), $gameId]);
}

/* LE FIGLIE MESCOLATE (26/12/2026): «Mescola sottocarte» nella nuova partita.
   La madre resta prima; le figlie vengono in un ordine a caso che pero' e' sempre
   lo stesso dentro la partita (tornare indietro o riaprirla non le rimescola) e
   uguale nell'app: lo SHA1 di uuid della partita + uuid della figlia. */
function fc_figlie_attiva(): bool {
    static $ok = null;
    if ($ok === null) $ok = (bool)sec_one("SHOW COLUMNS FROM fc_games LIKE 'shuffle_children'");
    return $ok;
}

function fc_figlie_scrivi(int $gameId, bool $mescola): void {
    if ($mescola && fc_figlie_attiva()) sec_q("UPDATE fc_games SET shuffle_children = 1 WHERE id = ?", [$gameId]);
}

/** Il pezzo di ORDER BY delle figlie ($ch = l'alias della tabella delle figlie). */
function fc_figlie_ordine(?array $game, string $ch = 'ch'): string {
    $u = (string)($game['uuid'] ?? '');
    if (empty($game['shuffle_children']) || !preg_match('/^[0-9a-f-]{36}$/i', $u)) return "$ch.custom_order ASC";
    return "SHA1(LOWER(CONCAT('$u', $ch.uuid))) ASC";
}

/** Le figlie di ogni madre vera (is_father = 1): [id => [id_child, ...]]. */
function fc_parti_figlie(array $padri): array {
    $out = [];
    foreach (array_chunk(array_values(array_unique(array_map('intval', $padri))), 800) as $b) {
        $ph = implode(',', array_fill(0, count($b), '?'));
        foreach (sec_all("SELECT ch.id_child, ch.parent_id FROM " . fc_t('subcards') . " ch
                            JOIN " . fc_t('cards') . " i ON i.id = ch.parent_id AND i.is_father = 1
                           WHERE ch.parent_id IN ($ph)", $b) as $r) {
            $out[(int)$r['parent_id']][] = (int)$r['id_child'];
        }
    }
    return $out;
}

/**
 * Le parti che questa partita NON gioca, fra quelle delle carte madri date:
 * ['p12' => true, 'c34' => true]. $game e' la riga di fc_games.
 */
function fc_parti_fuori(array $game, array $padri): array {
    $padri = array_values(array_unique(array_map('intval', $padri)));
    $gid = (int)($game['id'] ?? 0);
    if (!$padri || $gid <= 0) return [];

    $origine = (int)($game['parent_id'] ?? 0);
    if ($origine > 0) {
        $out = [];
        foreach (sec_all("SELECT fc_image_id, fc_child_id FROM " . fc_t('plays') . "
                           WHERE game_id = ? AND user_answer = ?", [$origine, FC_FUORI]) as $r) {
            $out[$r['fc_child_id'] !== null ? 'c' . (int)$r['fc_child_id'] : 'p' . (int)$r['fc_image_id']] = true;
        }
        return $out;
    }

    if (!fc_parti_attiva()) return [];
    $livelli = fc_parti_leggi($game['part_levels'] ?? null);
    if (!$livelli) return [];

    $figlie = fc_parti_figlie($padri);
    $st = fcv_stats_carte($padri, array_merge([], ...array_values($figlie ?: [[]])), (string)($game['game_date'] ?? ''), $gid);
    $titoli = fc_is_vocab() ? [] : fcv_titoli_studio((int)($game['user_id'] ?? 0));
    $out = [];
    foreach ($padri as $id) {
        /* un titolo non ha livello: resta, come intestazione delle sue figlie */
        $chiavi = isset($titoli['p' . $id]) ? [] : ['p' . $id];
        foreach ($figlie[$id] ?? [] as $f) $chiavi[] = 'c' . $f;
        $via = array_values(array_filter($chiavi, function ($k) use ($st, $livelli) {
            $x = $st[$k] ?? ['c' => 0, 'w' => 0, 'u' => ''];
            return !isset($livelli[fcv_livello($x['c'], $x['w'], $x['u'])]);
        }));
        /* nessuna parte al livello giusto (una carta aggiunta dopo l'avvio): si gioca intera */
        if (count($via) < count($chiavi)) foreach ($via as $k) $out[$k] = true;
    }
    return $out;
}

/**
 * Quante parti di queste carte madri non si giocheranno: da togliere al conto
 * delle carte che restano, che ha gia' tolto quelle fuori dallo stato ($status:
 * '0' = da imparare, '1' = imparate).
 */
function fc_parti_quante_fuori(array $game, array $padri, string $status = 'all', int $uid = 0): int {
    $fuori = fc_parti_fuori($game, $padri);
    if (!$fuori) return 0;
    $qui = [];
    foreach ($padri as $id) $qui['p' . (int)$id] = true;
    foreach (fc_parti_figlie($padri) as $ff) foreach ($ff as $f) $qui['c' . $f] = true;
    $imp = ($status === '0' || $status === '1') ? fc_insiemi_imparate($uid) : null;
    $n = 0;
    foreach ($fuori as $k => $_) {
        if (!isset($qui[$k])) continue;
        if ($imp !== null && isset($imp[$k[0]][(int)substr($k, 1)]) !== ($status === '1')) continue;
        $n++;
    }
    return $n;
}
