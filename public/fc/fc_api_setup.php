<?php
/**
 * fc_api_setup.php — i numeri e l'anteprima della scelta di una nuova partita
 * (fc_game_setup.php), per le categorie scelte:
 *
 *   status  { "0": da imparare, "1": imparate, "all": tutte }  carte padre, livelli esclusi
 *   levels  { nuova: n, ... }   con lo stato scelto, quante carte hanno almeno una
 *                               parte a quel livello (la stessa regola della partita)
 *   total   le carte che la partita giochera' (stato + livelli scelti)
 *   cards   fino a 8 carte di quelle, a caso, per l'anteprima dal vivo
 *
 * GET: cats (id separati da virgole, vuoto = tutte), status (0 | 1 | all),
 * livelli (separati da virgole, vuoto = tutti). Solo lettura.
 * Le regole sono quelle di fc_game_start.php: chi cambia una cambia l'altra.
 */
require_once __DIR__ . '/../../lib/bootstrap.php';
require_once __DIR__ . '/../../lib/auth_check_api.php';
require_once __DIR__ . '/../../lib/fc/fc_type.php';
require_once __DIR__ . '/../../lib/fc/fc_vocab_gioco.php';
require_once __DIR__ . '/../../lib/fc/fc_vocab_gap.php';

header('Content-Type: application/json');

$uid = (int)$utente_corrente['id'];
sec_db();
fc_avvia($uid, true);
sec_require_rate('fc_setup_api', $uid, 120, 60);   // solo lettura: niente CSRF

$status = sec_enum($_GET['status'] ?? null, ['all', '1', '0'], '0');

/* le categorie chieste, tenute solo se sono sue (e di questo corso) */
$chieste = [];
foreach (explode(',', (string)($_GET['cats'] ?? '')) as $c) {
    $n = sec_int($c, 1);
    if ($n > 0) $chieste[$n] = true;
}
$cats = [];
if ($chieste) {
    $ids = array_keys($chieste);
    $ph = implode(',', array_fill(0, count($ids), '?'));
    [$fcW, $fcP] = fc_filtro_corso();
    foreach (sec_all("SELECT id FROM " . fc_t('decks') . " WHERE id IN ($ph) AND user_id = ?" . $fcW,
                     array_merge($ids, [$uid], $fcP)) as $r) $cats[] = (int)$r['id'];
    /* chiesta qualcosa, ma niente di suo: zero, non «tutte» */
    if (!$cats) { echo json_encode(['status' => ['0' => 0, '1' => 0, 'all' => 0], 'levels' => fcv_livelli_vuoti(), 'total' => 0, 'cards' => []]); exit; }
}

$livelli = [];
foreach (explode(',', (string)($_GET['livelli'] ?? '')) as $lv) {
    $lv = trim($lv);
    if (in_array($lv, FCV_LIVELLI, true)) $livelli[$lv] = true;
}

/** Le carte padre delle categorie scelte, con uno stato (come fc_game_start.php). */
function fcs_padri(int $uid, array $cats, string $status): array {
    $par = [$uid];
    $sql = "SELECT i.id, i.category_id FROM " . fc_t('cards') . " i
            JOIN " . fc_t('decks') . " c ON c.id = i.category_id
            WHERE " . fc_sql_stato_imparata('i', $status, $uid) . " AND c.user_id = ?";
    [$fcW, $fcP] = fc_filtro_corso('c');
    $sql .= $fcW;
    $par = array_merge($par, $fcP);
    if ($cats) {
        $sql .= " AND i.category_id IN (" . implode(',', array_fill(0, count($cats), '?')) . ")";
        $par = array_merge($par, $cats);
    }
    return sec_all($sql, $par);
}

$conta = [];
foreach (['0', '1', 'all'] as $s) $conta[$s] = count(fcs_padri($uid, $cats, $s));

/* i livelli di ogni carta: il suo e quelli delle sue sottocarte (un titolo
   di studio non ha livello: conta solo per le sue sottocarte) */
$schede = fcs_padri($uid, $cats, $status);
$idsP = array_map(function ($s) { return (int)$s['id']; }, $schede);
$figliDi = [];
if ($idsP) {
    foreach (array_chunk($idsP, 800) as $blocco) {
        $ph = implode(',', array_fill(0, count($blocco), '?'));
        foreach (sec_all("SELECT id_child, parent_id FROM " . fc_t('subcards') . " WHERE parent_id IN ($ph)", $blocco) as $r) {
            $figliDi[(int)$r['parent_id']][] = (int)$r['id_child'];
        }
    }
}
$st = $idsP ? fcv_stats_carte($idsP, array_merge([], ...array_values($figliDi ?: [[]]))) : [];
$titoli = fc_is_vocab() ? [] : fcv_titoli_studio($uid);

$perLivello = fcv_livelli_vuoti();
$tenute = [];   // id => il livello da mostrare
$mostra = [];   // id => la figlia da mostrare nell'anteprima (se la madre non si gioca)
/* contano le parti con lo stato scelto, come in fc_game_start.php */
$imp_sel = ($status === '0' || $status === '1') ? fc_insiemi_imparate($uid) : null;
foreach ($schede as $s) {
    $id = (int)$s['id'];
    $chiavi = isset($titoli['p' . $id]) ? [] : ['p' . $id];
    foreach ($figliDi[$id] ?? [] as $f) $chiavi[] = 'c' . $f;
    $suoi = [];
    foreach ($chiavi as $k) {
        if ($imp_sel !== null && isset($imp_sel[$k[0]][(int)substr($k, 1)]) !== ($status === '1')) continue;
        $x = $st[$k] ?? ['c' => 0, 'w' => 0, 'u' => ''];
        $suoi[fcv_livello($x['c'], $x['w'], $x['u'])] ??= $k;
    }
    foreach ($suoi as $lv => $_) $perLivello[$lv]++;
    if (!$livelli) { $tenute[$id] = array_key_first($suoi) ?? 'nuova'; continue; }
    foreach ($suoi as $lv => $k) {
        if (isset($livelli[$lv])) { $tenute[$id] = $lv; if ($k[0] === 'c') $mostra[$id] = (int)substr($k, 1); break; }
    }
}

/* L'anteprima: fino a 8 carte vere fra quelle che si giocheranno. */
$carte = [];
if ($tenute) {
    $scelte = array_keys($tenute);
    shuffle($scelte);
    $scelte = array_slice($scelte, 0, 8);
    $ph = implode(',', array_fill(0, count($scelte), '?'));
    $nomi = [];
    foreach (sec_all("SELECT id, name FROM " . fc_t('decks') . " WHERE user_id = ?", [$uid]) as $d) $nomi[(int)$d['id']] = (string)$d['name'];
    if (fc_is_vocab()) {
        $righe = sec_all("SELECT id, word, translation, meaning, category_id FROM fc_vocab_cards WHERE id IN ($ph)", $scelte);
        $esempi = [];
        foreach (sec_all("SELECT parent_id, example_text, gap_text FROM fc_vocab_examples
                          WHERE parent_id IN ($ph) ORDER BY id", $scelte) as $e) {
            $esempi[(int)$e['parent_id']] = $esempi[(int)$e['parent_id']] ?? $e;
        }
        foreach ($righe as $r) {
            $id = (int)$r['id'];
            $pezzi = fcs_esempio($esempi[$id] ?? null, (string)$r['word']);
            $carte[] = ['id' => $id, 'level' => $tenute[$id], 'deck' => $nomi[(int)$r['category_id']] ?? '',
                        'front' => (string)$r['word'], 'back' => (string)$r['translation'],
                        'meaning' => (string)($r['meaning'] ?? ''), 'example' => $pezzi];
        }
    } else {
        foreach (sec_all("SELECT id, question_desc, answer_desc, category_id FROM fc_study_cards WHERE id IN ($ph)", $scelte) as $r) {
            $id = (int)$r['id'];
            $carte[] = ['id' => $id, 'level' => $tenute[$id], 'deck' => $nomi[(int)$r['category_id']] ?? '',
                        'front' => fcs_testo($r['question_desc']), 'back' => fcs_testo($r['answer_desc']),
                        'meaning' => '', 'example' => []];
        }
    }
    /* si gioca solo una figlia: l'anteprima mostra lei, non la madre */
    if ($figlie = array_intersect_key($mostra, array_flip($scelte))) {
        $ph = implode(',', array_fill(0, count($figlie), '?'));
        $campi = fc_is_vocab() ? 'word AS f, translation AS b, meaning AS m' : "question_desc AS f, answer_desc AS b, '' AS m";
        $testi = [];
        foreach (sec_all("SELECT id_child, $campi FROM " . fc_t('subcards') . " WHERE id_child IN ($ph)", array_values($figlie)) as $r) $testi[(int)$r['id_child']] = $r;
        foreach ($carte as &$c) {
            $r = $testi[$figlie[$c['id']] ?? 0] ?? null;
            if (!$r) continue;
            $c['front'] = fc_is_vocab() ? (string)$r['f'] : fcs_testo($r['f']);
            $c['back'] = fc_is_vocab() ? (string)$r['b'] : fcs_testo($r['b']);
            $c['meaning'] = (string)($r['m'] ?? '');
            $c['example'] = !fc_is_vocab() ? [] : fcs_esempio(
                sec_one("SELECT example_text, gap_text FROM fc_vocab_examples WHERE child_id = ? AND example_text <> '' ORDER BY id LIMIT 1", [$figlie[$c['id']]]) ?: null,
                (string)$r['f']);
        }
        unset($c);
    }
    /* nell'ordine estratto, non in quello del database */
    $pos = array_flip($scelte);
    usort($carte, function ($a, $b) use ($pos) { return $pos[$a['id']] <=> $pos[$b['id']]; });
}

/** La frase d'esempio a pezzi: «h» = la parte che la partita nasconde. */
function fcs_esempio(?array $ex, string $parola): array {
    $testo = (string)($ex['example_text'] ?? '');
    if (trim($testo) === '') return [];
    $pezzi = [];
    $da = 0;
    foreach (fcv_lacune($testo, $parola, $ex['gap_text'] ?? null) as $l) {
        if ($l['da'] > $da) $pezzi[] = ['t' => mb_substr($testo, $da, $l['da'] - $da), 'h' => false];
        $pezzi[] = ['t' => mb_substr($testo, $l['da'], $l['a'] - $l['da']), 'h' => true];
        $da = $l['a'];
    }
    if ($da < mb_strlen($testo)) $pezzi[] = ['t' => mb_substr($testo, $da), 'h' => false];
    return $pezzi;
}

/** Il testo semplice di un campo (documento a blocchi di fc_parser.js, o testo), per l'anteprima. */
function fcs_testo($raw): string {
    $raw = trim((string)$raw);
    if ($raw === '') return '';
    $doc = json_decode($raw, true);
    if (!is_array($doc) || !isset($doc['blocks']) || !is_array($doc['blocks'])) {
        return mb_substr(trim(html_entity_decode(strip_tags($raw), ENT_QUOTES, 'UTF-8')), 0, 300);
    }
    $righe = [];
    foreach ($doc['blocks'] as $b) {
        if (!is_array($b)) continue;
        $r = '';
        foreach (($b['runs'] ?? []) as $x) $r .= is_array($x) ? (string)($x['s'] ?? '') : (is_string($x) ? $x : '');
        if (trim($r) !== '') $righe[] = trim($r);
    }
    return mb_substr(implode("\n", $righe), 0, 300);
}

echo json_encode([
    'status' => $conta,
    'levels' => $perLivello,
    'total'  => count($tenute),
    'cards'  => $carte,
], JSON_UNESCAPED_UNICODE);
