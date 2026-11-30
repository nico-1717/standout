<?php
/* =====================================================================
   STANDOUT — IL MERCATO: mazzi di flashcard e appunti che si condividono
   (docs/STANDOUT_PROGETTO.md §14.4 e §14.4.10; migrazione sql/migrations/2026-11-29_market.sql)

   Tutta la logica sta qui, in funzioni che non sanno chi le chiama: le pagine del sito (public/market/) e l'app
   (/api/v1/market/*, public/api/v1/index.php) usano le stesse. Le pagine sono sottili.

   Le regole di fondo, decise nel documento e da non cambiare senza rileggerlo:
   - EDIZIONE CONGELATA. Pubblicare copia il mazzo dell'autore in un mazzo bloccato (is_locked = 1, user_id = 0):
     quello e' cio' che gli altri ottengono. L'autore puo' cambiare il suo mazzo quanto vuole: gli altri non lo
     vedono finche' non pubblica una versione nuova.
   - COPIA CON GENEALOGIA. Chi ottiene riceve una copia sua (id nuovi, progresso da zero), che ricorda annuncio e
     versione (source_listing_id, source_version). Mai carte che puntano a quelle dell'autore.
   - I FILE NON SI COPIANO. Le copie nominano gli stessi file; lib/fc/fc_files.php li cancella solo quando nessuna
     riga di nessun utente li nomina piu' (il mazzo congelato compreso, quindi sopravvivono anche all'autore).
   - IL PREZZO C'E' MA E' ZERO. Un solo punto d'ingresso per ottenere (mk_ottieni), un solo punto per pagare
     (mk_paga, lib/market/market_pay.php): oggi a 0 € salta il pagamento.
   - MODERAZIONE DAL PRIMO GIORNO: segnalazione, ritiro con avviso, blocco dell'autore (mk_mod_*).

   Gli errori si restituiscono come ['ok' => false, 'code' => '...', 'field' => ...]: il testo per l'utente lo
   sceglie chi chiama (lang: gruppo «market»).
   ===================================================================== */

require_once __DIR__ . '/../fc/fc_frantuma.php';
require_once __DIR__ . '/../fc/fc_icone.php';
require_once __DIR__ . '/market_pay.php';

if (!defined('MK_MAX_CARTE')) {
    define('MK_MAX_CARTE', 5000);                 // carte per versione: oltre, la copia diventa troppo lenta qui
    define('MK_MAX_PDF', 20971520);               // 20 MB per gli appunti
    define('MK_MAX_COPERTINA', 3145728);          // 3 MB per una copertina caricata
    define('MK_PAGINA', 24);                      // risultati per pagina
    define('MK_LIVELLO_MODERATORE', 10);          // come admin_ai.php
}

/* ================= Le tabelle dei due tipi di mazzo ================= */

/** Nomi delle tabelle e delle colonne di un tipo di mazzo: 'study' o 'vocab'. */
function mk_t(string $tipo): array {
    if ($tipo === 'vocab') return [
        'decks' => 'fc_vocab_decks', 'cards' => 'fc_vocab_cards', 'subs' => 'fc_vocab_subcards', 'ex' => 'fc_vocab_examples',
        'card_cols' => ['image', 'translation', 'word', 'meaning', 'is_father', 'custom_order', 'notes'],
        'sub_cols'  => ['image', 'word', 'translation', 'meaning', 'custom_order', 'notes'],
        'ex_cols'   => ['example_text', 'gap_text', 'example_image', 'example_audio'],
        'media' => [
            'cards' => ['image' => 'vocab_images'], 'subs' => ['image' => 'vocab_images'],
            'ex' => ['example_image' => 'example_images', 'example_audio' => 'flashcard_audio'],
        ],
    ];
    return [
        'decks' => 'fc_study_decks', 'cards' => 'fc_study_cards', 'subs' => 'fc_study_subcards', 'ex' => 'fc_study_examples',
        'card_cols' => ['question_image', 'answer_image', 'question_desc', 'answer_desc', 'question_audio', 'answer_audio', 'is_father', 'custom_order'],
        'sub_cols'  => ['question_desc', 'question_image', 'question_audio', 'answer_desc', 'answer_image', 'answer_audio', 'custom_order'],
        'ex_cols'   => ['example_text', 'example_image', 'example_audio'],
        'media' => [
            'cards' => ['question_image' => 'flashcard_images', 'answer_image' => 'flashcard_images',
                        'question_audio' => 'flashcard_audio', 'answer_audio' => 'flashcard_audio'],
            'subs'  => ['question_image' => 'flashcard_images', 'answer_image' => 'flashcard_images',
                        'question_audio' => 'flashcard_audio', 'answer_audio' => 'flashcard_audio'],
            'ex'    => ['example_image' => 'example_images', 'example_audio' => 'flashcard_audio'],
        ],
    ];
}

/** La migrazione e' stata eseguita? Le pagine mostrano un avviso invece di un errore di database. */
function mk_pronto(): bool {
    static $ok = null;
    if ($ok !== null) return $ok;
    try {
        $ok = (bool)sec_one("SHOW TABLES LIKE 'market_listings'")
           && (bool)sec_one("SHOW COLUMNS FROM fc_study_decks LIKE 'is_locked'");
    } catch (Throwable $e) {
        $ok = false;
    }
    return $ok;
}

/* ================= File e indirizzi ================= */

/** La cartella dei dati (media/) sul disco. */
function mk_dati(): string {
    return defined('STANDOUT_DATA_DIR') ? rtrim(STANDOUT_DATA_DIR, '/') . '/' : dirname(__DIR__, 2) . '/media/';
}

/** L'indirizzo pubblico di un file in una cartella di media/ (le immagini delle carte sono gia' pubbliche). */
function mk_media_url(string $cartella, ?string $nome): ?string {
    $nome = basename((string)$nome);
    if ($nome === '' || $nome === '.' || !preg_match('/^[a-z_]{3,30}$/', $cartella)) return null;
    $base = defined('FC_IMAGE_PATH_VIEW') ? dirname(FC_IMAGE_PATH_VIEW) : '/media';
    return rtrim($base, '/') . '/' . $cartella . '/' . rawurlencode($nome);
}

/** Il peso di un file di media/ (0 se non c'e'). */
function mk_media_peso(string $cartella, ?string $nome): int {
    $nome = basename((string)$nome);
    if ($nome === '' || $nome === '.') return 0;
    $f = mk_dati() . $cartella . '/' . $nome;
    return is_file($f) ? (int)@filesize($f) : 0;
}

/** Il link pubblico di un annuncio, apribile senza accesso. */
function mk_link(string $codice): string {
    $base = defined('PWA_BASE') ? (string)PWA_BASE : '/';
    return $base . 'market/d/' . $codice;
}

/** Un codice nuovo per il link: 10 caratteri minuscoli (le rotte dell'API accettano solo [a-z0-9]). */
function mk_codice_nuovo(): string {
    $alfa = 'abcdefghijkmnpqrstuvwxyz23456789';   // niente l, o, 0, 1: si confondono quando li si detta
    for ($prova = 0; $prova < 8; $prova++) {
        $c = '';
        $b = random_bytes(10);
        for ($i = 0; $i < 10; $i++) $c .= $alfa[ord($b[$i]) % strlen($alfa)];
        if (!sec_one("SELECT 1 AS x FROM market_listings WHERE code = ?", [$c], 's')) return $c;
    }
    throw new RuntimeException('codice');
}

/* ================= Chi e' chi ================= */

function mk_moderatore(int $uid): bool {
    return $uid > 0 && sec_can(MK_LIVELLO_MODERATORE, $uid);
}

function mk_bloccato(int $uid): bool {
    return (bool)sec_one("SELECT 1 AS x FROM market_blocked WHERE user_id = ?", [$uid], 'i');
}

/** Il nome che l'autore mostra di default: il suo nome utente. */
function mk_nome_utente(int $uid): string {
    $r = sec_one("SELECT username FROM users WHERE id = ?", [$uid], 'i');
    return $r ? mb_substr((string)$r['username'], 0, 40) : '';
}

/* ================= Gli alberi dei mazzi ================= */

/**
 * Il mazzo e tutti i suoi sotto-mazzi NON archiviati (un ramo archiviato resta fuori, con tutto quello che ha sotto).
 * Ritorna [id => riga], la radice per prima. $uid = proprietario atteso (0 per i mazzi congelati).
 */
function mk_albero(string $tipo, int $uid, int $radice): array {
    $T = mk_t($tipo);
    $tutti = [];
    $extra = $tipo === 'vocab' ? ', course_id' : '';
    foreach (sec_all("SELECT id, parent_id, name, color, color_edited, archived, icon, notes$extra FROM {$T['decks']} WHERE user_id = ?", [$uid], 'i') as $r) {
        $tutti[(int)$r['id']] = $r;
    }
    if (!isset($tutti[$radice])) return [];
    $figli = [];
    foreach ($tutti as $id => $r) $figli[(int)$r['parent_id']][] = $id;
    $out = [$radice => $tutti[$radice]];
    $coda = [$radice];
    /* un mazzo normale porta con se' i sotto-mazzi non archiviati; un mazzo archiviato (offerto dalla sezione "Archiviati") tutto il suo ramo */
    $ramoArchiviato = (int)$tutti[$radice]['archived'] === 1;
    while ($coda) {
        $p = array_shift($coda);
        foreach ($figli[$p] ?? [] as $f) {
            if (((int)$tutti[$f]['archived'] === 1 && !$ramoArchiviato) || isset($out[$f])) continue;
            $out[$f] = $tutti[$f];
            $coda[] = $f;
        }
    }
    return $out;
}

/** Le carte, le sotto-carte e gli esempi di un insieme di mazzi. */
function mk_contenuto(string $tipo, array $mazzi): array {
    $T = mk_t($tipo);
    $ids = array_map('intval', array_keys($mazzi));
    if (!$ids) return ['cards' => [], 'subs' => [], 'ex' => []];
    $ph = implode(',', array_fill(0, count($ids), '?'));
    $cc = implode(', ', array_map(fn($c) => "`$c`", $T['card_cols']));
    $cards = sec_all("SELECT id, category_id, $cc FROM {$T['cards']} WHERE category_id IN ($ph) ORDER BY category_id, custom_order, id", $ids);
    $subs = []; $ex = [];
    if ($cards) {
        $cid = array_map(fn($c) => (int)$c['id'], $cards);
        foreach (array_chunk($cid, 500) as $pezzo) {
            $p2 = implode(',', array_fill(0, count($pezzo), '?'));
            $sc = implode(', ', array_map(fn($c) => "`$c`", $T['sub_cols']));
            foreach (sec_all("SELECT id_child, parent_id, $sc FROM {$T['subs']} WHERE parent_id IN ($p2) ORDER BY parent_id, custom_order, id_child", $pezzo) as $s) $subs[] = $s;
            $ec = implode(', ', array_map(fn($c) => "`$c`", $T['ex_cols']));
            foreach (sec_all("SELECT id, parent_id, child_id, $ec FROM {$T['ex']} WHERE parent_id IN ($p2) ORDER BY id", $pezzo) as $e) $ex[] = $e;
        }
        /* gli esempi delle sotto-carte possono avere parent_id vuoto: si prendono anche per child_id */
        if ($subs) {
            $sid = array_map(fn($s) => (int)$s['id_child'], $subs);
            $visti = [];
            foreach ($ex as $e) $visti[(int)$e['id']] = true;
            foreach (array_chunk($sid, 500) as $pezzo) {
                $p2 = implode(',', array_fill(0, count($pezzo), '?'));
                $ec = implode(', ', array_map(fn($c) => "`$c`", $T['ex_cols']));
                foreach (sec_all("SELECT id, parent_id, child_id, $ec FROM {$T['ex']} WHERE child_id IN ($p2) ORDER BY id", $pezzo) as $e) {
                    if (!isset($visti[(int)$e['id']])) $ex[] = $e;
                }
            }
        }
    }
    return ['cards' => $cards, 'subs' => $subs, 'ex' => $ex];
}

/**
 * Quante carte «vere» (studio: le carte senza figlie e le figlie, come fc_riepilogo; lingue: parole e sotto-parole),
 * quanti file e quanto pesano, e le immagini fra cui scegliere la copertina.
 */
function mk_numeri(string $tipo, array $contenuto, int $maxImmagini = 24): array {
    $T = mk_t($tipo);
    $carte = 0;
    foreach ($contenuto['cards'] as $c) {
        if ($tipo === 'study' && (int)$c['is_father'] === 1) continue;
        $carte++;
    }
    $carte += count($contenuto['subs']);
    $file = []; $immagini = [];
    foreach (['cards', 'subs', 'ex'] as $k) {
        foreach ($contenuto[$k] as $r) {
            foreach ($T['media'][$k] as $col => $cartella) {
                $n = basename((string)($r[$col] ?? ''));
                if ($n === '' || isset($file[$cartella . '/' . $n])) continue;
                $file[$cartella . '/' . $n] = mk_media_peso($cartella, $n);
                if (str_contains($col, 'image') && count($immagini) < $maxImmagini && $file[$cartella . '/' . $n] > 0) {
                    $immagini[] = ['file' => $n, 'folder' => $cartella, 'url' => mk_media_url($cartella, $n)];
                }
            }
        }
    }
    return ['cards' => $carte, 'media' => count($file), 'bytes' => array_sum($file), 'images' => $immagini];
}

/**
 * Copia un albero di mazzi (con carte, sotto-carte, esempi) da un proprietario a un altro, con id nuovi.
 * $opz: user (nuovo proprietario), locked (0/1), listing, version, media (false = senza immagini e audio),
 *       course (vocabolario: il corso di destinazione), name (nome della radice, facoltativo).
 * I file non si duplicano: le righe nuove nominano gli stessi file. Ritorna l'id della nuova radice.
 */
function mk_copia(string $tipo, array $mazzi, array $contenuto, array $opz): int {
    /* il mazzo congelato non e' di nessuno: niente registro per l'app (non c'e' un telefono che debba riceverlo) */
    if ((int)$opz['user'] === 0) {
        $prima = $GLOBALS['SYNC_SPENTO'] ?? null;
        $GLOBALS['SYNC_SPENTO'] = true;
        try {
            return mk_copia_righe($tipo, $mazzi, $contenuto, $opz);
        } finally {
            $GLOBALS['SYNC_SPENTO'] = $prima;
        }
    }
    return mk_copia_righe($tipo, $mazzi, $contenuto, $opz);
}

function mk_copia_righe(string $tipo, array $mazzi, array $contenuto, array $opz): int {
    $T = mk_t($tipo);
    $uid = (int)$opz['user'];
    $media = (bool)($opz['media'] ?? true);
    $mappaMazzi = []; $mappaCarte = []; $mappaFigli = [];
    $radice = (int)array_key_first($mazzi);

    /* i mazzi in ordine di albero: un genitore prima dei figli (mk_albero li da' gia' cosi') */
    foreach ($mazzi as $id => $m) {
        $padre = $id === $radice ? 0 : ($mappaMazzi[(int)$m['parent_id']] ?? 0);
        $nome = $id === $radice && !empty($opz['name']) ? (string)$opz['name'] : (string)$m['name'];
        $col = ['name', 'parent_id', 'color', 'color_edited', 'archived', 'user_id', 'icon', 'notes', 'source_listing_id', 'source_version', 'is_locked'];
        $val = [mb_substr($nome, 0, 200), $padre, (string)$m['color'], (int)$m['color_edited'], 0, $uid, $m['icon'], $m['notes'],
                $opz['listing'] ?? null, $opz['version'] ?? null, (int)($opz['locked'] ?? 0)];
        if ($tipo === 'vocab') { $col[] = 'course_id'; $val[] = $opz['course'] ?? null; }
        $ph = implode(',', array_fill(0, count($col), '?'));
        sec_q("INSERT INTO {$T['decks']} (`" . implode('`,`', $col) . "`) VALUES ($ph)", $val);
        $mappaMazzi[(int)$id] = sec_insert_id();
    }

    $togli = function (array $r, string $k) use ($T, $media): array {
        if ($media) return $r;
        foreach (array_keys($T['media'][$k]) as $c) if (array_key_exists($c, $r)) $r[$c] = null;
        return $r;
    };

    foreach ($contenuto['cards'] as $c) {
        $c = $togli($c, 'cards');
        $col = array_merge(['category_id'], $T['card_cols']);
        $val = [$mappaMazzi[(int)$c['category_id']] ?? 0];
        foreach ($T['card_cols'] as $k) $val[] = $c[$k];
        $ph = implode(',', array_fill(0, count($col), '?'));
        sec_q("INSERT INTO {$T['cards']} (`" . implode('`,`', $col) . "`) VALUES ($ph)", $val);
        $mappaCarte[(int)$c['id']] = sec_insert_id();
    }
    foreach ($contenuto['subs'] as $s) {
        if (!isset($mappaCarte[(int)$s['parent_id']])) continue;
        $s = $togli($s, 'subs');
        $col = array_merge(['parent_id'], $T['sub_cols']);
        $val = [$mappaCarte[(int)$s['parent_id']]];
        foreach ($T['sub_cols'] as $k) $val[] = $s[$k];
        $ph = implode(',', array_fill(0, count($col), '?'));
        sec_q("INSERT INTO {$T['subs']} (`" . implode('`,`', $col) . "`) VALUES ($ph)", $val);
        $mappaFigli[(int)$s['id_child']] = sec_insert_id();
    }
    foreach ($contenuto['ex'] as $e) {
        $p = $e['parent_id'] !== null ? ($mappaCarte[(int)$e['parent_id']] ?? null) : null;
        $f = $e['child_id'] !== null ? ($mappaFigli[(int)$e['child_id']] ?? null) : null;
        if ($p === null && $f === null) continue;
        $e = $togli($e, 'ex');
        $col = array_merge(['parent_id', 'child_id'], $T['ex_cols']);
        $val = [$p, $f];
        foreach ($T['ex_cols'] as $k) $val[] = $e[$k];
        $ph = implode(',', array_fill(0, count($col), '?'));
        sec_q("INSERT INTO {$T['ex']} (`" . implode('`,`', $col) . "`) VALUES ($ph)", $val);
    }
    return $mappaMazzi[$radice];
}

/** Esegue $fn in una transazione: un errore a meta' non lascia mezzo mazzo. */
function mk_transazione(callable $fn) {
    $db = sec_db();
    $prima = $GLOBALS['SEC_Q_LANCIA'] ?? null;
    $GLOBALS['SEC_Q_LANCIA'] = true;   // sec_q lancia invece di morire: si puo' tornare indietro
    mysqli_begin_transaction($db);
    try {
        $r = $fn();
        mysqli_commit($db);
        return $r;
    } catch (Throwable $e) {
        mysqli_rollback($db);
        throw $e;
    } finally {
        $GLOBALS['SEC_Q_LANCIA'] = $prima;
    }
}

/* ================= Le fonti: cosa posso offrire ================= */

/**
 * I mazzi dell'utente che si possono offrire, ad albero: i mazzi di studio e, per ogni corso, quelli di vocabolario,
 * non archiviati. Ogni mazzo porta i suoi sotto-mazzi (`children`): si puo' offrire un mazzo intero (con tutto quello
 * che ha dentro) oppure aprirlo e sceglierne uno solo. `cards` conta il mazzo con i suoi sotto-mazzi.
 * Le immagini per la copertina si chiedono a parte (mk_fonte).
 */
function mk_fonti(int $uid): array {
    $out = [];
    foreach (['study', 'vocab'] as $tipo) {
        $T = mk_t($tipo);
        $extra = $tipo === 'vocab' ? ', d.course_id, c.known_lang, c.learn_lang, c.custom_order AS corso_ord' : '';
        $join = $tipo === 'vocab' ? ' JOIN fc_vocab_courses c ON c.id = d.course_id AND c.user_id = d.user_id' : '';
        $mazzi = [];
        $archiviati = [];   // i mazzi archiviati: anche tutto quello che hanno dentro e' archiviato
        $tutti = sec_all("SELECT d.id, d.parent_id, d.archived, d.is_locked, d.name, d.color, d.icon$extra FROM {$T['decks']} d$join
                           WHERE d.user_id = ? ORDER BY d.name", [$uid], 'i');
        $padreDi = [];
        foreach ($tutti as $r) {
            $padreDi[(int)$r['id']] = (int)$r['parent_id'];
            if ((int)$r['archived'] === 1) $archiviati[(int)$r['id']] = true;
        }
        $inArchivio = function (int $id) use ($padreDi, $archiviati): bool {
            for ($i = 0; $id > 0 && isset($padreDi[$id]) && $i < 50; $i++) {   // 50 salti: protegge solo da un ciclo nei dati
                if (isset($archiviati[$id])) return true;
                $id = $padreDi[$id];
            }
            return false;
        };
        $arch = [];   // id => true se il mazzo sta in un ramo archiviato
        foreach ($tutti as $r) {
            if ((int)$r['is_locked'] === 1) continue;
            $mazzi[(int)$r['id']] = $r;
            $arch[(int)$r['id']] = $inArchivio((int)$r['id']);
        }
        if (!$mazzi) continue;
        /* le carte di ogni mazzo (solo il suo livello): due conti in tutto, non uno per mazzo */
        $proprie = [];
        $cond = $tipo === 'study' ? ' AND c.is_father = 0' : '';
        foreach (sec_all("SELECT c.category_id AS d, COUNT(*) AS n FROM {$T['cards']} c JOIN {$T['decks']} k ON k.id = c.category_id
                           WHERE k.user_id = ?$cond GROUP BY c.category_id", [$uid], 'i') as $r) $proprie[(int)$r['d']] = (int)$r['n'];
        foreach (sec_all("SELECT c.category_id AS d, COUNT(*) AS n FROM {$T['subs']} s JOIN {$T['cards']} c ON c.id = s.parent_id
                           JOIN {$T['decks']} k ON k.id = c.category_id WHERE k.user_id = ? GROUP BY c.category_id", [$uid], 'i') as $r) {
            $proprie[(int)$r['d']] = ($proprie[(int)$r['d']] ?? 0) + (int)$r['n'];
        }
        $annunci = [];
        foreach (sec_all("SELECT source_deck_id, code, status FROM market_listings WHERE user_id = ? AND kind = 'deck' AND deck_type = ?
                           AND status IN ('published','withdrawn','draft') ORDER BY id", [$uid, $tipo], 'is') as $r) {
            $annunci[(int)$r['source_deck_id']] = ['code' => (string)$r['code'], 'status' => (string)$r['status']];
        }
        /* i mazzi normali e quelli archiviati stanno in due alberi separati: un sotto-mazzo archiviato di un mazzo normale
           non entra nel padre, ma e' la radice di un ramo nella sezione "Archiviati" */
        $figli = [];
        foreach ($mazzi as $id => $m) {
            $pa = (int)$m['parent_id'];
            if (isset($mazzi[$pa]) && $arch[$pa] === $arch[$id]) $figli[$pa][] = $id;
        }
        $nodo = function (int $id, int $prof) use (&$nodo, $mazzi, $figli, $proprie, $annunci, $tipo, $arch): array {
            $m = $mazzi[$id];
            $sotto = [];
            foreach ($figli[$id] ?? [] as $f) {
                if ($prof < 30) $sotto[] = $nodo($f, $prof + 1);   // 30 livelli: protegge da un ciclo nei dati
            }
            $carte = ($proprie[$id] ?? 0) + array_sum(array_map(fn($x) => $x['cards'], $sotto));
            $mazziN = 1 + array_sum(array_map(fn($x) => $x['decks'], $sotto));
            return [
                'id' => $id, 'type' => $tipo, 'name' => (string)$m['name'], 'color' => (string)$m['color'],
                'icon' => fc_icona_mazzo_di($m), 'decks' => $mazziN, 'cards' => $carte,
                'known_lang' => $m['known_lang'] ?? null, 'learn_lang' => $m['learn_lang'] ?? null,
                'listing' => $annunci[$id] ?? null,
                'archived' => $arch[$id],
                /* i sotto-mazzi vuoti non si offrono: restano fuori anche dall'elenco */
                'children' => array_values(array_filter($sotto, fn($x) => $x['cards'] > 0)),
            ];
        };
        /* le radici: i mazzi in cima, e quelli il cui genitore e' archiviato o non c'e' (non si raggiungerebbero) */
        $radici = array_filter(array_keys($mazzi), function ($id) use ($mazzi, $arch) {
            $pa = (int)$mazzi[$id]['parent_id'];
            return !isset($mazzi[$pa]) || $arch[$pa] !== $arch[$id];
        });
        usort($radici, fn($a, $b) => [(int)$arch[$a], $tipo === 'vocab' ? (int)$mazzi[$a]['corso_ord'] : 0, $mazzi[$a]['name']]
                                    <=> [(int)$arch[$b], $tipo === 'vocab' ? (int)$mazzi[$b]['corso_ord'] : 0, $mazzi[$b]['name']]);
        foreach ($radici as $id) {
            $n = $nodo($id, 0);
            if ($n['cards'] > 0) $out[] = $n;
        }
    }
    /* gli archiviati in fondo, nell'ordine di prima (usort non e' stabile: ordino per chiave composta) */
    $ordine = array_keys($out);
    usort($ordine, fn($a, $b) => [(int)$out[$a]['archived'], $a] <=> [(int)$out[$b]['archived'], $b]);
    return array_map(fn($i) => $out[$i], $ordine);
}

/** Un mazzo da offrire, con i numeri completi e le immagini fra cui scegliere la copertina. */
function mk_fonte(int $uid, string $tipo, int $id): ?array {
    /* anche un sotto-mazzo: si offre lui con quello che ha sotto (mai un mazzo archiviato) */
    $albero = mk_albero($tipo, $uid, $id);
    if (!$albero) return null;
    $n = mk_numeri($tipo, mk_contenuto($tipo, $albero));
    $d = $albero[$id];
    $corso = null;
    if ($tipo === 'vocab') {
        $corsoId = (int)($d['course_id'] ?? 0);
        $su = (int)$d['parent_id'];
        for ($i = 0; !$corsoId && $su && $i < 30; $i++) {     // il corso, se manca, dal mazzo piu' in alto che ce l'ha
            $p = sec_one("SELECT parent_id, course_id FROM fc_vocab_decks WHERE id = ? AND user_id = ?", [$su, $uid], 'ii');
            if (!$p) break;
            $corsoId = (int)($p['course_id'] ?? 0);
            $su = (int)$p['parent_id'];
        }
        $corso = sec_one("SELECT known_lang, learn_lang FROM fc_vocab_courses WHERE id = ? AND user_id = ?", [$corsoId, $uid], 'ii');
        if (!$corso) return null;
    }
    return [
        'id' => $id, 'type' => $tipo, 'name' => (string)$d['name'], 'color' => (string)$d['color'], 'icon' => fc_icona_mazzo_di($d),
        'decks' => count($albero), 'cards' => $n['cards'], 'media' => $n['media'], 'bytes' => $n['bytes'], 'images' => $n['images'],
        'known_lang' => $corso['known_lang'] ?? null, 'learn_lang' => $corso['learn_lang'] ?? null,
    ];
}

/* ================= Pubblicare ================= */

/** I campi di un annuncio, ripuliti. Gli errori di forma tornano con il campo. */
function mk_campi(array $in, bool $tutti): array {
    $f = [];
    if ($tutti || array_key_exists('title', $in)) {
        $f['title'] = trim(sec_str($in['title'] ?? '', 120));
        if (mb_strlen($f['title']) < 3) return ['ok' => false, 'code' => 'validation', 'field' => 'title'];
    }
    if ($tutti || array_key_exists('description', $in)) $f['description'] = trim(sec_text($in['description'] ?? '', 4000));
    if ($tutti || array_key_exists('tags', $in)) {
        $tags = is_array($in['tags'] ?? null) ? $in['tags'] : explode(',', (string)($in['tags'] ?? ''));
        $pulite = [];
        foreach ($tags as $t) {
            $t = mb_strtolower(trim(preg_replace('/\s+/u', ' ', sec_str((string)$t, 30))));
            $t = trim($t, " #,");
            if ($t !== '' && !in_array($t, $pulite, true)) $pulite[] = $t;
            if (count($pulite) >= 10) break;
        }
        $f['tags'] = mb_substr(implode(',', $pulite), 0, 300);
    }
    if ($tutti || array_key_exists('subject', $in)) $f['subject'] = trim(sec_str($in['subject'] ?? '', 60));
    if ($tutti || array_key_exists('school', $in)) $f['school'] = sec_enum($in['school'] ?? '', ['', 'university', 'high_school', 'other'], '');
    if ($tutti || array_key_exists('anonymous', $in)) $f['anonymous'] = sec_bool($in['anonymous'] ?? false);
    return ['ok' => true, 'f' => $f];
}

/**
 * Pubblica un annuncio nuovo: mazzo (study/vocab) o appunti (PDF caricato a parte, $file = elemento di $_FILES).
 * $in: kind, deck_type, deck_id, title, description, tags, subject, school, anonymous, with_media, cover_image,
 *      cover_folder, consent_own, consent_stays, version_notes. Ritorna ['ok' => true, 'code' => ...].
 */
function mk_pubblica(int $uid, array $in, ?array $file = null, ?array $copertina = null, array $anteprime = []): array {
    if (mk_bloccato($uid)) return ['ok' => false, 'code' => 'blocked'];
    if (!sec_bool($in['consent_own'] ?? false)) return ['ok' => false, 'code' => 'validation', 'field' => 'consent_own'];
    if (!sec_bool($in['consent_stays'] ?? false)) return ['ok' => false, 'code' => 'validation', 'field' => 'consent_stays'];
    $c = mk_campi($in, true);
    if (!$c['ok']) return $c;
    $f = $c['f'];
    $kind = sec_enum($in['kind'] ?? 'deck', ['deck', 'notes'], 'deck');
    $autore = $f['anonymous'] ? '' : mk_nome_utente($uid);

    if ($kind === 'notes') {
        if (!$file) return ['ok' => false, 'code' => 'validation', 'field' => 'file'];
        $pdf = mk_pdf_controlla($file);
        if (!$pdf['ok']) return $pdf;
        $codice = mk_codice_nuovo();
        $id = mk_transazione(function () use ($uid, $f, $autore, $codice, $in) {
            sec_q("INSERT INTO market_listings (code, user_id, kind, title, description, tags, subject, school, author_name, with_media, color, icon, status)
                   VALUES (?, ?, 'notes', ?, ?, ?, ?, ?, ?, 1, ?, 'libro', 'draft')",
                  [$codice, $uid, $f['title'], $f['description'], $f['tags'], $f['subject'], $f['school'], $autore, mk_colore_appunti($in['color'] ?? '')]);
            return sec_insert_id();
        });
        if ($copertina) mk_copertina_salva($id, $copertina);
        $v = mk_versione_appunti($id, $pdf, trim(sec_str($in['version_notes'] ?? '', 500)));
        if (!$v['ok']) { sec_q("DELETE FROM market_listings WHERE id = ?", [$id], 'i'); return $v; }
        mk_anteprime_salva($id, $anteprime);
        sec_audit('market_publish', 'ok', 'notes ' . $codice);
        return ['ok' => true, 'code' => $codice];
    }

    $tipo = sec_enum($in['deck_type'] ?? 'study', ['study', 'vocab'], 'study');
    $mazzo = sec_int($in['deck_id'] ?? 0, 1);
    $fonte = mk_fonte($uid, $tipo, $mazzo);
    if (!$fonte) return ['ok' => false, 'code' => 'not_found', 'field' => 'deck_id'];
    /* un mazzo ha un annuncio solo: per cambiarlo si pubblica una versione nuova (mk_nuova_versione) */
    $gia = sec_one("SELECT code FROM market_listings WHERE user_id = ? AND kind = 'deck' AND deck_type = ? AND source_deck_id = ? AND status IN ('published','withdrawn')",
                   [$uid, $tipo, $mazzo], 'isi');
    if ($gia) return ['ok' => false, 'code' => 'conflict', 'field' => 'deck_id', 'reason' => 'already_listed', 'listing' => (string)$gia['code']];
    if ($fonte['cards'] < 1) return ['ok' => false, 'code' => 'validation', 'field' => 'deck_id', 'reason' => 'empty'];
    if ($fonte['cards'] > MK_MAX_CARTE) return ['ok' => false, 'code' => 'validation', 'field' => 'deck_id', 'reason' => 'too_big'];
    $media = sec_bool($in['with_media'] ?? true);
    [$cop, $cartella] = mk_copertina_scelta($fonte, $in, $media);

    $codice = mk_codice_nuovo();
    $id = mk_transazione(function () use ($uid, $f, $autore, $codice, $tipo, $mazzo, $fonte, $media, $cop, $cartella) {
        sec_q("INSERT INTO market_listings (code, user_id, kind, deck_type, source_deck_id, title, description, tags, subject, school,
                                            known_lang, learn_lang, author_name, with_media, cover_image, cover_folder, color, icon, status)
               VALUES (?, ?, 'deck', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft')",
              [$codice, $uid, $tipo, $mazzo, $f['title'], $f['description'], $f['tags'], $f['subject'], $f['school'],
               $fonte['known_lang'], $fonte['learn_lang'], $autore, $media ? 1 : 0, $cop, $cartella,
               sec_color($fonte['color'], '#5856D6'), $fonte['icon']]);
        return sec_insert_id();
    });
    if ($copertina) mk_copertina_salva($id, $copertina);
    $v = mk_versione_mazzo($uid, $id, trim(sec_str($in['version_notes'] ?? '', 500)));
    if (!$v['ok']) { sec_q("DELETE FROM market_listings WHERE id = ?", [$id], 'i'); return $v; }
    sec_audit('market_publish', 'ok', 'deck ' . $codice);
    return ['ok' => true, 'code' => $codice];
}

/** La copertina scelta fra le immagini del mazzo (mai un file qualunque: solo uno di quelli che il mazzo usa). */
function mk_copertina_scelta(array $fonte, array $in, bool $media): array {
    if (!$media) return [null, null];
    $nome = basename(sec_str($in['cover_image'] ?? '', 255));
    if ($nome === '') return [null, null];
    foreach ($fonte['images'] as $im) {
        if ($im['file'] === $nome) return [$im['file'], $im['folder']];
    }
    return [null, null];
}

function mk_colore_appunti($c): string {
    $ok = ['#5856D6', '#007AFF', '#34C759', '#FF9500', '#FF2D55', '#AF52DE', '#30B0C7', '#FF3B30'];
    return in_array($c, $ok, true) ? $c : '#AF52DE';
}

/** Una copertina caricata (appunti, o un mazzo senza immagini): jpg/png/webp, salvata in media/market_covers/. */
function mk_copertina_salva(int $id, array $file): bool {
    $v = sec_file($file, ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'], MK_MAX_COPERTINA);
    if (!$v['ok']) return false;
    $dir = mk_dati() . 'market_covers/';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $nome = sec_safe_filename($v['ext']);
    if (!@move_uploaded_file($v['tmp'], $dir . $nome)) return false;
    $vecchia = sec_one("SELECT cover_image, cover_folder FROM market_listings WHERE id = ?", [$id], 'i');
    sec_q("UPDATE market_listings SET cover_image = ?, cover_folder = 'market_covers' WHERE id = ?", [$nome, $id]);
    if ($vecchia && $vecchia['cover_folder'] === 'market_covers' && $vecchia['cover_image']) @unlink($dir . basename($vecchia['cover_image']));
    return true;
}

/** I file di un campo multiplo di $_FILES (preview[]), uno per elemento. */
function mk_file_multipli(?array $f): array {
    if (!$f || !isset($f['tmp_name'])) return [];
    if (!is_array($f['tmp_name'])) return [$f];
    $out = [];
    foreach ($f['tmp_name'] as $i => $tmp) {
        $out[] = ['name' => $f['name'][$i] ?? '', 'type' => $f['type'][$i] ?? '', 'tmp_name' => $tmp,
                  'error' => $f['error'][$i] ?? UPLOAD_ERR_NO_FILE, 'size' => $f['size'][$i] ?? 0];
    }
    return $out;
}

/**
 * Le prime pagine degli appunti come immagini (le disegna il browser con pdf.js prima di caricare: il server non
 * sa leggere un PDF). Massimo 4, sostituiscono quelle di prima. Se manca una copertina, la prima pagina lo diventa.
 */
function mk_anteprime_salva(int $id, array $files): void {
    $files = array_slice(array_filter($files, fn($f) => ($f['error'] ?? 1) === UPLOAD_ERR_OK), 0, 4);
    if (!$files) return;
    $dir = mk_dati() . 'market_previews/';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $nomi = [];
    foreach ($files as $f) {
        $v = sec_file($f, ['image/jpeg' => 'jpg', 'image/webp' => 'webp', 'image/png' => 'png'], 2097152);
        if (!$v['ok']) continue;
        $nome = $id . '_' . sec_safe_filename($v['ext']);
        if (@move_uploaded_file($v['tmp'], $dir . $nome)) $nomi[] = $nome;
    }
    if (!$nomi) return;
    $l = sec_one("SELECT preview_images, cover_image, cover_folder FROM market_listings WHERE id = ?", [$id], 'i');
    $vecchie = json_decode((string)($l['preview_images'] ?? ''), true) ?: [];
    sec_q("UPDATE market_listings SET preview_images = ? WHERE id = ?", [json_encode($nomi), $id]);
    if (!$l['cover_image'] || $l['cover_folder'] === 'market_previews') {
        sec_q("UPDATE market_listings SET cover_image = ?, cover_folder = 'market_previews' WHERE id = ?", [$nomi[0], $id]);
    }
    foreach ($vecchie as $n) @unlink($dir . basename((string)$n));
}

/**
 * Congela il mazzo sorgente dell'autore in una versione nuova (la prima o la successiva) e la rende quella in vetrina.
 * Le versioni vecchie restano: chi le ha ottenute ha gia' la sua copia, e il mazzo congelato tiene vivi i file.
 */
function mk_versione_mazzo(int $uid, int $listingId, string $note): array {
    $l = sec_one("SELECT * FROM market_listings WHERE id = ? AND user_id = ? AND kind = 'deck'", [$listingId, $uid], 'ii');
    if (!$l) return ['ok' => false, 'code' => 'not_found'];
    $tipo = (string)$l['deck_type'];
    $albero = mk_albero($tipo, $uid, (int)$l['source_deck_id']);
    if (!$albero) return ['ok' => false, 'code' => 'not_found', 'field' => 'deck_id', 'reason' => 'source_gone'];
    $cont = mk_contenuto($tipo, $albero);
    $n = mk_numeri($tipo, $cont);
    if ($n['cards'] < 1) return ['ok' => false, 'code' => 'validation', 'field' => 'deck_id', 'reason' => 'empty'];
    if ($n['cards'] > MK_MAX_CARTE) return ['ok' => false, 'code' => 'validation', 'field' => 'deck_id', 'reason' => 'too_big'];
    $media = (int)$l['with_media'] === 1;
    $numero = (int)$l['version'] + 1;
    try {
        mk_transazione(function () use ($tipo, $albero, $cont, $listingId, $numero, $media, $n, $note) {
            $congelato = mk_copia($tipo, $albero, $cont, ['user' => 0, 'locked' => 1, 'listing' => $listingId, 'version' => $numero, 'media' => $media]);
            sec_q("INSERT INTO market_versions (listing_id, number, notes, frozen_deck_id, cards_count) VALUES (?, ?, ?, ?, ?)",
                  [$listingId, $numero, $note, $congelato, $n['cards']]);
            sec_q("UPDATE market_listings SET version = ?, cards_count = ?, decks_count = ?, media_count = ?, status = 'published',
                          published_at = COALESCE(published_at, NOW()) WHERE id = ?",
                  [$numero, $n['cards'], count($albero), $media ? $n['media'] : 0, $listingId]);
        });
    } catch (Throwable $e) {
        sec_log_error('market', 'versione: ' . $e->getMessage());
        return ['ok' => false, 'code' => 'server_error'];
    }
    return ['ok' => true, 'version' => $numero];
}

/* ================= Appunti (PDF) ================= */

/** Il PDF caricato: tipo vero (finfo), peso e numero di pagine. */
function mk_pdf_controlla(array $file): array {
    $v = sec_file($file, ['application/pdf' => 'pdf'], MK_MAX_PDF);
    if (!$v['ok']) return ['ok' => false, 'code' => 'validation', 'field' => 'file', 'reason' => $v['message'] ?? ''];
    $testa = (string)@file_get_contents($v['tmp'], false, null, 0, 5);
    if ($testa !== '%PDF-') return ['ok' => false, 'code' => 'validation', 'field' => 'file'];
    $dati = (string)@file_get_contents($v['tmp']);
    $pagine = preg_match_all('#/Type\s*/Page(?![a-zA-Z])#', $dati);
    return ['ok' => true, 'tmp' => $v['tmp'], 'size' => (int)filesize($v['tmp']), 'pages' => max(1, (int)$pagine)];
}

/** La cartella dei PDF: fuori dalla vista del pubblico (si scaricano solo da mk_pdf_invia, dopo i controlli). */
function mk_cartella_appunti(): string {
    $dir = mk_dati() . 'market_notes/';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    if (!is_file($dir . '.htaccess')) @file_put_contents($dir . '.htaccess', "Require all denied\n");
    return $dir;
}

function mk_versione_appunti(int $listingId, array $pdf, string $note): array {
    $l = sec_one("SELECT version FROM market_listings WHERE id = ?", [$listingId], 'i');
    if (!$l) return ['ok' => false, 'code' => 'not_found'];
    $numero = (int)$l['version'] + 1;
    $nome = $listingId . '_v' . $numero . '_' . bin2hex(random_bytes(8)) . '.pdf';
    if (!@move_uploaded_file($pdf['tmp'], mk_cartella_appunti() . $nome)) return ['ok' => false, 'code' => 'server_error'];
    sec_q("INSERT INTO market_versions (listing_id, number, notes, file_name, pages_count, file_size) VALUES (?, ?, ?, ?, ?, ?)",
          [$listingId, $numero, $note, $nome, $pdf['pages'], $pdf['size']]);
    sec_q("UPDATE market_listings SET version = ?, pages_count = ?, file_size = ?, status = 'published', published_at = COALESCE(published_at, NOW()) WHERE id = ?",
          [$numero, $pdf['pages'], $pdf['size'], $listingId]);
    return ['ok' => true, 'version' => $numero];
}

/** Pubblica una versione nuova di un annuncio dell'utente (mazzo: dal mazzo sorgente di adesso; appunti: un PDF nuovo). */
function mk_nuova_versione(int $uid, string $codice, array $in, ?array $file = null, array $anteprime = []): array {
    if (mk_bloccato($uid)) return ['ok' => false, 'code' => 'blocked'];
    $l = sec_one("SELECT id, kind, status FROM market_listings WHERE code = ? AND user_id = ?", [$codice, $uid], 'si');
    if (!$l || $l['status'] === 'removed') return ['ok' => false, 'code' => 'not_found'];
    $note = trim(sec_str($in['version_notes'] ?? ($in['notes'] ?? ''), 500));
    if ($l['kind'] === 'notes') {
        if (!$file) return ['ok' => false, 'code' => 'validation', 'field' => 'file'];
        $pdf = mk_pdf_controlla($file);
        if (!$pdf['ok']) return $pdf;
        $v = mk_versione_appunti((int)$l['id'], $pdf, $note);
        if ($v['ok']) mk_anteprime_salva((int)$l['id'], $anteprime);
        return $v;
    }
    return mk_versione_mazzo($uid, (int)$l['id'], $note);
}

/** Cambia i dati di un annuncio (non il contenuto: quello cambia solo con una versione nuova). */
function mk_modifica(int $uid, string $codice, array $in, ?array $copertina = null): array {
    $l = sec_one("SELECT * FROM market_listings WHERE code = ? AND user_id = ?", [$codice, $uid], 'si');
    if (!$l || $l['status'] === 'removed') return ['ok' => false, 'code' => 'not_found'];
    $c = mk_campi($in, false);
    if (!$c['ok']) return $c;
    $f = $c['f'];
    $set = []; $val = [];
    foreach (['title', 'description', 'tags', 'subject', 'school'] as $k) {
        if (array_key_exists($k, $f)) { $set[] = "`$k` = ?"; $val[] = $f[$k]; }
    }
    if (array_key_exists('anonymous', $f)) { $set[] = 'author_name = ?'; $val[] = $f['anonymous'] ? '' : mk_nome_utente($uid); }
    if ($l['kind'] === 'deck' && array_key_exists('cover_image', $in)) {
        $fonte = mk_fonte($uid, (string)$l['deck_type'], (int)$l['source_deck_id']);
        if ($fonte) {
            [$cop, $cart] = mk_copertina_scelta($fonte, $in, (int)$l['with_media'] === 1);
            $set[] = 'cover_image = ?'; $val[] = $cop;
            $set[] = 'cover_folder = ?'; $val[] = $cart;
        }
    }
    if ($l['kind'] === 'notes' && array_key_exists('color', $in)) { $set[] = 'color = ?'; $val[] = mk_colore_appunti($in['color']); }
    if ($set) {
        $val[] = (int)$l['id'];
        sec_q("UPDATE market_listings SET " . implode(', ', $set) . " WHERE id = ?", $val);
    }
    if ($copertina) mk_copertina_salva((int)$l['id'], $copertina);
    return ['ok' => true];
}

/** L'autore ritira il suo annuncio (o lo rimette): chi l'ha gia' ottenuto tiene la sua copia. */
function mk_ritira(int $uid, string $codice, bool $ritira): array {
    $l = sec_one("SELECT id, status FROM market_listings WHERE code = ? AND user_id = ?", [$codice, $uid], 'si');
    if (!$l || $l['status'] === 'removed') return ['ok' => false, 'code' => 'not_found'];
    if (!$ritira && mk_bloccato($uid)) return ['ok' => false, 'code' => 'blocked'];
    sec_q("UPDATE market_listings SET status = ? WHERE id = ?", [$ritira ? 'withdrawn' : 'published', (int)$l['id']]);
    return ['ok' => true];
}

/* ================= Ottenere ================= */

/**
 * L'UNICO punto d'ingresso per ottenere un annuncio. Controlla, paga (oggi: a 0 € non c'e' niente da pagare),
 * copia, registra. Ottenere di nuovo un annuncio gia' ottenuto prende l'ultima versione (una copia nuova: quella
 * vecchia resta com'e', con i progressi). Ritorna ['ok' => true, 'deck_id' => N, 'course_id' => N|null, 'url' => ...].
 */
function mk_ottieni(int $uid, string $codice, array $in = []): array {
    $l = sec_one("SELECT * FROM market_listings WHERE code = ?", [$codice], 's');
    if (!$l || $l['status'] !== 'published' || mk_bloccato((int)$l['user_id'])) return ['ok' => false, 'code' => 'not_found'];
    if ((int)$l['user_id'] === $uid) return ['ok' => false, 'code' => 'forbidden', 'reason' => 'own'];
    $v = sec_one("SELECT * FROM market_versions WHERE listing_id = ? AND number = ?", [(int)$l['id'], (int)$l['version']], 'ii');
    if (!$v) return ['ok' => false, 'code' => 'not_found'];

    $pag = mk_paga($uid, $l, $in);
    if (!$pag['ok']) return $pag;

    $mazzo = null; $corso = null;
    try {
        if ($l['kind'] === 'deck') {
            $tipo = (string)$l['deck_type'];
            $albero = mk_albero($tipo, 0, (int)$v['frozen_deck_id']);
            if (!$albero) return ['ok' => false, 'code' => 'not_found'];
            if ($tipo === 'vocab') $corso = mk_corso_per($uid, (string)$l['known_lang'], (string)$l['learn_lang']);
            $cont = mk_contenuto($tipo, $albero);
            $mazzo = mk_transazione(fn() => mk_copia($tipo, $albero, $cont, [
                'user' => $uid, 'locked' => 0, 'listing' => (int)$l['id'], 'version' => (int)$v['number'],
                'media' => true, 'course' => $corso,
            ]));
        }
        $primaVolta = !sec_one("SELECT 1 AS x FROM market_purchases WHERE user_id = ? AND listing_id = ?", [$uid, (int)$l['id']], 'ii');
        sec_q("INSERT INTO market_purchases (user_id, listing_id, version_id, version_number, price_paid_cents, currency, payment_status,
                                             external_tx_id, immediate_consent_at, deck_copy_id, course_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
              [$uid, (int)$l['id'], (int)$v['id'], (int)$v['number'], $pag['paid_cents'], (string)$l['currency'], $pag['status'],
               $pag['tx'], $pag['consent_at'], $mazzo, $corso]);
        if ($primaVolta) sec_q("UPDATE market_listings SET gets_count = gets_count + 1 WHERE id = ?", [(int)$l['id']], 'i');
    } catch (Throwable $e) {
        sec_log_error('market', 'ottieni: ' . $e->getMessage());
        return ['ok' => false, 'code' => 'server_error'];
    }
    $base = defined('PWA_BASE') ? (string)PWA_BASE : '/';
    $url = $l['kind'] === 'notes'
        ? $base . 'market/listing.php?c=' . $codice
        : ($l['deck_type'] === 'vocab' ? $base . 'fc/fc_decks.php?course=' . (int)$corso : $base . 'fc/fc_decks.php');
    return ['ok' => true, 'deck_id' => $mazzo, 'course_id' => $corso, 'version' => (int)$v['number'], 'url' => $url,
            'deck_uuid' => $mazzo ? mk_uuid_mazzo((string)$l['deck_type'], $mazzo) : null];
}

function mk_uuid_mazzo(string $tipo, int $id): ?string {
    $T = mk_t($tipo);
    $r = sec_one("SELECT uuid FROM {$T['decks']} WHERE id = ?", [$id], 'i');
    return $r ? (string)$r['uuid'] : null;
}

/** Il corso dell'utente con la stessa coppia di lingue (o un corso nuovo, con il suo progetto come dal sito). */
function mk_corso_per(int $uid, string $conosce, string $impara): int {
    $c = sec_one("SELECT id FROM fc_vocab_courses WHERE user_id = ? AND known_lang = ? AND learn_lang = ?", [$uid, $conosce, $impara], 'iss');
    if ($c) return (int)$c['id'];
    $ord = (int)(sec_one("SELECT COALESCE(MAX(custom_order), -1) + 1 AS n FROM fc_vocab_courses WHERE user_id = ?", [$uid], 'i')['n'] ?? 0);
    sec_q("INSERT INTO fc_vocab_courses (user_id, known_lang, learn_lang, custom_order) VALUES (?, ?, ?, ?)", [$uid, $conosce, $impara, $ord], 'issi');
    $id = sec_insert_id();
    try {
        require_once __DIR__ . '/../sync_lingue.php';
        if (function_exists('sync_lingue_progetto')) sync_lingue_progetto($uid, $id, $impara);
    } catch (Throwable $e) {
        sec_log_error('market', 'progetto del corso: ' . $e->getMessage());
    }
    return $id;
}

/* ================= Come si mostra un annuncio ================= */

/** La forma pubblica di un annuncio (uguale per il sito e per l'app). $io = chi guarda (0 = nessuno). */
function mk_forma(array $l, int $io = 0, array $extra = []): array {
    $tags = array_values(array_filter(explode(',', (string)$l['tags']), fn($t) => $t !== ''));
    $cop = $l['cover_image'] ? mk_media_url((string)$l['cover_folder'], (string)$l['cover_image']) : null;
    $media = (int)$l['rating_count'] > 0 ? round((int)$l['rating_sum'] / (int)$l['rating_count'], 1) : null;
    return [
        'id' => (int)$l['id'], 'code' => (string)$l['code'], 'kind' => (string)$l['kind'], 'deck_type' => $l['deck_type'],
        'title' => (string)$l['title'], 'description' => (string)($l['description'] ?? ''), 'tags' => $tags,
        'subject' => (string)$l['subject'], 'school' => (string)$l['school'],
        'known_lang' => $l['known_lang'], 'learn_lang' => $l['learn_lang'],
        'price_cents' => (int)$l['price_cents'], 'currency' => (string)$l['currency'], 'status' => (string)$l['status'],
        'author' => (string)$l['author_name'], 'is_mine' => $io > 0 && (int)$l['user_id'] === $io,
        'with_media' => (int)$l['with_media'] === 1,
        'cover' => ['url' => $cop, 'color' => (string)$l['color'], 'icon' => (string)($l['icon'] ?: ($l['kind'] === 'notes' ? 'libro' : 'cartella'))],
        'version' => (int)$l['version'], 'cards' => (int)$l['cards_count'], 'decks' => (int)$l['decks_count'],
        'media' => (int)$l['media_count'], 'pages' => (int)$l['pages_count'], 'size' => (int)$l['file_size'],
        'gets' => (int)$l['gets_count'], 'rating' => ['avg' => $media, 'count' => (int)$l['rating_count']],
        'published_at' => $l['published_at'], 'updated_at' => $l['updated_at'],
        'link' => mk_link((string)$l['code']),
        'previews' => array_values(array_filter(array_map(fn($n) => mk_media_url('market_previews', (string)$n),
                         json_decode((string)($l['preview_images'] ?? ''), true) ?: []))),
    ] + $extra;
}

/** Per un elenco: quali annunci ho salvato e quali ho gia' ottenuto (con quale versione). */
function mk_miei_segni(int $io, array $righe): array {
    if ($io <= 0 || !$righe) return [[], []];
    $ids = array_map(fn($r) => (int)$r['id'], $righe);
    $ph = implode(',', array_fill(0, count($ids), '?'));
    $salvati = [];
    foreach (sec_all("SELECT listing_id FROM market_saved WHERE user_id = ? AND listing_id IN ($ph)", array_merge([$io], $ids)) as $r) $salvati[(int)$r['listing_id']] = true;
    $ottenuti = [];
    foreach (sec_all("SELECT listing_id, MAX(version_number) AS v FROM market_purchases WHERE user_id = ? AND listing_id IN ($ph) GROUP BY listing_id", array_merge([$io], $ids)) as $r) $ottenuti[(int)$r['listing_id']] = (int)$r['v'];
    return [$salvati, $ottenuti];
}

function mk_forme(array $righe, int $io): array {
    [$salvati, $ottenuti] = mk_miei_segni($io, $righe);
    return array_map(function ($l) use ($io, $salvati, $ottenuti) {
        $id = (int)$l['id'];
        $ott = $ottenuti[$id] ?? null;
        return mk_forma($l, $io, [
            'saved' => isset($salvati[$id]),
            'obtained' => $ott,
            'update_available' => $ott !== null && (int)$l['version'] > $ott,
        ]);
    }, $righe);
}

/* ================= Cercare ================= */

/** Le condizioni comuni: pubblicato e di un autore non bloccato. */
function mk_visibili(): string {
    return "l.status = 'published' AND NOT EXISTS (SELECT 1 FROM market_blocked b WHERE b.user_id = l.user_id)";
}

/**
 * La ricerca con i filtri. $f: q, kind (deck|notes), type (study|vocab), learn, known, subject, school,
 * media (1 = con immagini), min_cards, min_rating, sort (relevance|popular|new|rating|cards), offset.
 */
function mk_cerca(int $io, array $f): array {
    $dove = [mk_visibili()]; $par = [];
    $q = trim(sec_str($f['q'] ?? '', 100));
    if ($q !== '') {
        /* FULLTEXT in modalita' booleana con il prefisso (anat* trova anatomia) e, accanto, un LIKE: le parole brevi
           (meno di 3-4 lettere) il FULLTEXT non le indicizza. */
        $parole = array_slice(array_filter(preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower($q)), fn($p) => mb_strlen($p) >= 3), 0, 8);
        $bool = implode(' ', array_map(fn($p) => '+' . $p . '*', $parole));
        $like = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $q) . '%';
        if ($bool !== '') {
            $dove[] = "(MATCH(l.title, l.description, l.tags, l.subject) AGAINST (? IN BOOLEAN MODE) OR l.title LIKE ? OR l.tags LIKE ? OR l.subject LIKE ?)";
            array_push($par, $bool, $like, $like, $like);
        } else {
            $dove[] = "(l.title LIKE ? OR l.tags LIKE ?)";
            array_push($par, $like, $like);
        }
    }
    $kind = sec_enum($f['kind'] ?? '', ['', 'deck', 'notes'], '');
    if ($kind !== '') { $dove[] = 'l.kind = ?'; $par[] = $kind; }
    $tipo = sec_enum($f['type'] ?? '', ['', 'study', 'vocab'], '');
    if ($tipo !== '') { $dove[] = "l.kind = 'deck' AND l.deck_type = ?"; $par[] = $tipo; }
    $impara = sec_str($f['learn'] ?? '', 10);
    if ($impara !== '') { $dove[] = '(l.learn_lang = ? OR l.learn_lang LIKE ?)'; array_push($par, $impara, $impara . '-%'); }
    $conosce = sec_str($f['known'] ?? '', 10);
    if ($conosce !== '') { $dove[] = 'l.known_lang = ?'; $par[] = $conosce; }
    $materia = trim(sec_str($f['subject'] ?? '', 60));
    if ($materia !== '') { $dove[] = 'l.subject = ?'; $par[] = $materia; }
    $scuola = sec_enum($f['school'] ?? '', ['', 'university', 'high_school', 'other'], '');
    if ($scuola !== '') { $dove[] = 'l.school = ?'; $par[] = $scuola; }
    if (sec_bool($f['media'] ?? false)) $dove[] = "l.kind = 'deck' AND l.with_media = 1 AND l.media_count > 0";
    $minC = sec_int($f['min_cards'] ?? 0, 0, 100000);
    if ($minC > 0) { $dove[] = 'l.cards_count >= ?'; $par[] = $minC; }
    $minV = sec_int($f['min_rating'] ?? 0, 0, 5);
    if ($minV > 0) { $dove[] = 'l.rating_count > 0 AND l.rating_sum >= ? * l.rating_count'; $par[] = $minV; }

    $ordine = sec_enum($f['sort'] ?? '', ['relevance', 'popular', 'new', 'rating', 'cards'], $q !== '' ? 'relevance' : 'popular');
    $ord = [
        'popular' => 'l.gets_count DESC, l.published_at DESC',
        'new' => 'l.published_at DESC',
        'rating' => '(l.rating_sum + 3 * 2) / (l.rating_count + 2) DESC, l.rating_count DESC',   // media «bayesiana»: 1 voto da 5 non batte 40 voti da 4,8
        'cards' => 'l.cards_count DESC',
        'relevance' => 'l.gets_count DESC',
    ][$ordine];
    $selPar = [];
    if ($ordine === 'relevance' && $q !== '') {
        $ord = "(l.title LIKE ?) DESC, l.gets_count DESC, l.published_at DESC";
        $selPar[] = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $q) . '%';
    }
    $off = sec_int($f['offset'] ?? 0, 0, 100000);
    $where = implode(' AND ', $dove);
    $tot = (int)(sec_one("SELECT COUNT(*) AS n FROM market_listings l WHERE $where", $par)['n'] ?? 0);
    $righe = sec_all("SELECT l.* FROM market_listings l WHERE $where ORDER BY $ord LIMIT " . MK_PAGINA . " OFFSET $off", array_merge($par, $selPar));
    return ['total' => $tot, 'offset' => $off, 'items' => mk_forme($righe, $io), 'more' => $off + count($righe) < $tot];
}

/** Suggerimenti mentre si scrive: titoli, materie e parole chiave che cominciano o contengono quello che si e' scritto. */
function mk_suggerimenti(string $q): array {
    $q = trim(sec_str($q, 60));
    if (mb_strlen($q) < 2) return [];
    $like = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $q) . '%';
    $out = []; $visti = [];
    foreach (sec_all("SELECT l.title, l.subject, l.tags FROM market_listings l WHERE " . mk_visibili() . "
                        AND (l.title LIKE ? OR l.subject LIKE ? OR l.tags LIKE ?) ORDER BY l.gets_count DESC LIMIT 40", [$like, $like, $like]) as $r) {
        $candidati = [['subject', $r['subject']], ['title', $r['title']]];
        foreach (explode(',', (string)$r['tags']) as $t) $candidati[] = ['tag', $t];
        foreach ($candidati as [$k, $t]) {
            $t = trim((string)$t);
            if ($t === '' || mb_stripos($t, $q) === false) continue;
            $chiave = mb_strtolower($t);
            if (isset($visti[$chiave])) continue;
            $visti[$chiave] = true;
            $out[] = ['text' => $t, 'kind' => $k];
            if (count($out) >= 8) return $out;
        }
    }
    return $out;
}

/**
 * La vetrina: «Per te» (le lingue dei tuoi corsi e le materie dei tuoi mazzi), «I più ottenuti della settimana»,
 * «Novità», «I più votati», e le materie piu' presenti (le scorciatoie). Regole SQL semplici, senza IA.
 */
function mk_vetrina(int $io): array {
    $vis = mk_visibili();
    $sezioni = [];
    $perTe = [];
    if ($io > 0) {
        $lingue = array_map(fn($r) => (string)$r['learn_lang'], sec_all("SELECT learn_lang FROM fc_vocab_courses WHERE user_id = ?", [$io], 'i'));
        $nomi = [];
        foreach (sec_all("SELECT name FROM fc_study_decks WHERE user_id = ? AND parent_id = 0 AND archived = 0 AND is_locked = 0 LIMIT 30", [$io], 'i') as $r) {
            foreach (preg_split('/[^\p{L}]+/u', mb_strtolower((string)$r['name'])) as $p) if (mb_strlen($p) >= 4) $nomi[$p] = true;
        }
        $cond = []; $par = [$io];
        foreach (array_slice($lingue, 0, 6) as $lg) { $cond[] = '(l.learn_lang = ? OR l.learn_lang LIKE ?)'; array_push($par, $lg, explode('-', $lg)[0] . '%'); }
        foreach (array_slice(array_keys($nomi), 0, 10) as $p) { $cond[] = '(l.title LIKE ? OR l.subject LIKE ? OR l.tags LIKE ?)'; $lk = '%' . $p . '%'; array_push($par, $lk, $lk, $lk); }
        if ($cond) {
            $perTe = sec_all("SELECT l.* FROM market_listings l WHERE $vis AND l.user_id <> ? AND (" . implode(' OR ', $cond) . ")
                              AND NOT EXISTS (SELECT 1 FROM market_purchases p WHERE p.listing_id = l.id AND p.user_id = $io)
                              ORDER BY l.gets_count DESC, l.published_at DESC LIMIT 12", $par);
        }
    }
    if ($perTe) $sezioni[] = ['key' => 'for_you', 'items' => mk_forme($perTe, $io)];
    $settimana = sec_all("SELECT l.*, COUNT(p.id) AS n7 FROM market_listings l JOIN market_purchases p ON p.listing_id = l.id AND p.created_at >= NOW() - INTERVAL 7 DAY
                          WHERE $vis GROUP BY l.id ORDER BY n7 DESC, l.gets_count DESC LIMIT 12");
    if ($settimana) $sezioni[] = ['key' => 'popular_week', 'items' => mk_forme($settimana, $io)];
    $nuovi = sec_all("SELECT l.* FROM market_listings l WHERE $vis ORDER BY l.published_at DESC LIMIT 12");
    if ($nuovi) $sezioni[] = ['key' => 'new', 'items' => mk_forme($nuovi, $io)];
    $votati = sec_all("SELECT l.* FROM market_listings l WHERE $vis AND l.rating_count > 0 ORDER BY (l.rating_sum + 6) / (l.rating_count + 2) DESC LIMIT 12");
    if ($votati) $sezioni[] = ['key' => 'top_rated', 'items' => mk_forme($votati, $io)];
    $appunti = sec_all("SELECT l.* FROM market_listings l WHERE $vis AND l.kind = 'notes' ORDER BY l.gets_count DESC, l.published_at DESC LIMIT 12");
    if ($appunti) $sezioni[] = ['key' => 'notes', 'items' => mk_forme($appunti, $io)];
    $materie = array_map(fn($r) => ['subject' => (string)$r['subject'], 'n' => (int)$r['n']],
        sec_all("SELECT l.subject, COUNT(*) AS n FROM market_listings l WHERE $vis AND l.subject <> '' GROUP BY l.subject ORDER BY n DESC LIMIT 12"));
    $lingue = array_map(fn($r) => ['learn' => (string)$r['learn_lang'], 'n' => (int)$r['n']],
        sec_all("SELECT l.learn_lang, COUNT(*) AS n FROM market_listings l WHERE $vis AND l.learn_lang IS NOT NULL GROUP BY l.learn_lang ORDER BY n DESC LIMIT 12"));
    $tot = (int)(sec_one("SELECT COUNT(*) AS n FROM market_listings l WHERE $vis")['n'] ?? 0);
    return ['sections' => $sezioni, 'subjects' => $materie, 'languages' => $lingue, 'total' => $tot];
}

/* ================= La scheda di un annuncio ================= */

/** Un annuncio per codice, visibile a $io (pubblicato, oppure suo, oppure moderatore). */
function mk_riga(string $codice, int $io): ?array {
    if (!preg_match('/^[a-z0-9]{10}$/', $codice)) return null;
    $l = sec_one("SELECT * FROM market_listings WHERE code = ?", [$codice], 's');
    if (!$l) return null;
    $mio = $io > 0 && (int)$l['user_id'] === $io;
    if ($mio || mk_moderatore($io)) return $l;
    if ($l['status'] !== 'published' || mk_bloccato((int)$l['user_id'])) {
        /* chi l'aveva gia' ottenuto vede ancora la scheda (con l'avviso del ritiro) */
        if ($io > 0 && sec_one("SELECT 1 AS x FROM market_purchases WHERE user_id = ? AND listing_id = ?", [$io, (int)$l['id']], 'ii')) return $l;
        return null;
    }
    return $l;
}

/** Le prime carte dell'ultima versione, come le vedra' chi ottiene: testo semplice e, se ci sono, le immagini. */
function mk_anteprima(array $l, int $quante = 8): array {
    $v = sec_one("SELECT frozen_deck_id FROM market_versions WHERE listing_id = ? AND number = ?", [(int)$l['id'], (int)$l['version']], 'ii');
    if (!$v || !$v['frozen_deck_id']) return [];
    $tipo = (string)$l['deck_type'];
    $T = mk_t($tipo);
    $albero = mk_albero($tipo, 0, (int)$v['frozen_deck_id']);
    if (!$albero) return [];
    $ids = array_map('intval', array_keys($albero));
    $ph = implode(',', array_fill(0, count($ids), '?'));
    $out = [];
    $taglia = fn($s) => mb_strimwidth(trim(preg_replace('/\s+/u', ' ', (string)$s)), 0, 220, '…');
    if ($tipo === 'study') {
        $carte = sec_all("SELECT c.id, c.category_id, c.question_desc, c.answer_desc, c.question_image, c.answer_image, c.is_father
                            FROM fc_study_cards c WHERE c.category_id IN ($ph) ORDER BY FIELD(c.category_id, $ph), c.custom_order, c.id LIMIT 60", array_merge($ids, $ids));
        foreach ($carte as $c) {
            if ((int)$c['is_father'] === 1) {
                /* un titolo con le figlie: si mostra la prima figlia, che e' una carta vera */
                $f = sec_one("SELECT question_desc, answer_desc, question_image, answer_image FROM fc_study_subcards WHERE parent_id = ? ORDER BY custom_order, id_child LIMIT 1", [(int)$c['id']], 'i');
                if (!$f) continue;
                $c = array_merge($c, $f);
            }
            $out[] = [
                'q' => $taglia(fc_frantuma_in_testo((string)$c['question_desc'])), 'a' => $taglia(fc_frantuma_in_testo((string)$c['answer_desc'])),
                'q_image' => $c['question_image'] ? mk_media_url('flashcard_images', $c['question_image']) : null,
                'a_image' => $c['answer_image'] ? mk_media_url('flashcard_images', $c['answer_image']) : null,
                'deck' => (string)($albero[(int)$c['category_id']]['name'] ?? ''),
            ];
            if (count($out) >= $quante) break;
        }
    } else {
        foreach (sec_all("SELECT c.category_id, c.word, c.translation, c.meaning, c.image FROM fc_vocab_cards c WHERE c.category_id IN ($ph)
                          ORDER BY FIELD(c.category_id, $ph), c.custom_order, c.id LIMIT $quante", array_merge($ids, $ids)) as $c) {
            $out[] = [
                'q' => $taglia($c['word']), 'a' => $taglia($c['translation']), 'meaning' => $taglia($c['meaning'] ?? ''),
                'q_image' => $c['image'] ? mk_media_url('vocab_images', $c['image']) : null, 'a_image' => null,
                'deck' => (string)($albero[(int)$c['category_id']]['name'] ?? ''),
            ];
        }
    }
    return $out;
}

/** I mazzi dentro un annuncio (il nome e quante carte), per la scheda. */
function mk_indice(array $l): array {
    $v = sec_one("SELECT frozen_deck_id FROM market_versions WHERE listing_id = ? AND number = ?", [(int)$l['id'], (int)$l['version']], 'ii');
    if (!$v || !$v['frozen_deck_id']) return [];
    $tipo = (string)$l['deck_type'];
    $T = mk_t($tipo);
    $albero = mk_albero($tipo, 0, (int)$v['frozen_deck_id']);
    $out = [];
    $prof = [];
    foreach ($albero as $id => $m) {
        $p = (int)$m['parent_id'];
        $prof[$id] = isset($prof[$p]) ? $prof[$p] + 1 : 0;
        $cond = $tipo === 'study' ? ' AND is_father = 0' : '';
        $n = (int)(sec_one("SELECT COUNT(*) AS n FROM {$T['cards']} WHERE category_id = ?$cond", [$id], 'i')['n'] ?? 0)
           + (int)(sec_one("SELECT COUNT(*) AS n FROM {$T['subs']} s JOIN {$T['cards']} c ON c.id = s.parent_id WHERE c.category_id = ?", [$id], 'i')['n'] ?? 0);
        $out[] = ['name' => (string)$m['name'], 'depth' => $prof[$id], 'cards' => $n, 'color' => (string)$m['color'], 'icon' => fc_icona_mazzo_di($m)];
        if (count($out) >= 60) break;
    }
    return $out;
}

/** Tutta la scheda: annuncio, anteprima, versioni, recensioni, la mia situazione e «chi l'ha preso ha preso anche». */
function mk_scheda(string $codice, int $io): ?array {
    $l = mk_riga($codice, $io);
    if (!$l) return null;
    $id = (int)$l['id'];
    $forma = mk_forme([$l], $io)[0];
    $versioni = array_map(fn($v) => ['number' => (int)$v['number'], 'notes' => (string)$v['notes'], 'cards' => (int)$v['cards_count'],
                                     'pages' => (int)$v['pages_count'], 'published_at' => $v['published_at']],
        sec_all("SELECT number, notes, cards_count, pages_count, published_at FROM market_versions WHERE listing_id = ? ORDER BY number DESC LIMIT 20", [$id], 'i'));
    $recensioni = mk_recensioni($id, $io, 0);
    $mia = $io > 0 ? sec_one("SELECT rating, body, updated_at FROM market_reviews WHERE listing_id = ? AND user_id = ?", [$id, $io], 'ii') : null;
    $stelle = [0, 0, 0, 0, 0];
    foreach (sec_all("SELECT rating, COUNT(*) AS n FROM market_reviews WHERE listing_id = ? GROUP BY rating", [$id], 'i') as $r) {
        $k = (int)$r['rating'] - 1;
        if ($k >= 0 && $k < 5) $stelle[$k] = (int)$r['n'];
    }
    $anche = sec_all("SELECT l.*, COUNT(*) AS n FROM market_purchases a JOIN market_purchases b ON b.user_id = a.user_id AND b.listing_id <> a.listing_id
                       JOIN market_listings l ON l.id = b.listing_id
                      WHERE a.listing_id = ? AND " . mk_visibili() . " GROUP BY l.id ORDER BY n DESC LIMIT 8", [$id], 'i');
    if (count($anche) < 4) {
        $giaVisti = array_merge([$id], array_map(fn($r) => (int)$r['id'], $anche));
        $ph = implode(',', array_fill(0, count($giaVisti), '?'));
        $cond = $l['kind'] === 'deck' && $l['deck_type'] === 'vocab' ? "l.learn_lang = ?" : "l.subject = ?";
        $val = $l['kind'] === 'deck' && $l['deck_type'] === 'vocab' ? (string)$l['learn_lang'] : (string)$l['subject'];
        if ($val !== '') {
            foreach (sec_all("SELECT l.* FROM market_listings l WHERE " . mk_visibili() . " AND $cond AND l.id NOT IN ($ph) ORDER BY l.gets_count DESC LIMIT 8",
                             array_merge([$val], $giaVisti)) as $r) $anche[] = $r;
        }
    }
    $ultimaMia = $io > 0 ? sec_one("SELECT version_number, deck_copy_id, course_id, created_at FROM market_purchases WHERE user_id = ? AND listing_id = ? ORDER BY id DESC LIMIT 1", [$io, $id], 'ii') : null;
    return $forma + [
        'preview' => $l['kind'] === 'deck' ? mk_anteprima($l) : [],
        'contents' => $l['kind'] === 'deck' ? mk_indice($l) : [],
        'versions' => $versioni,
        'reviews' => $recensioni,
        'stars' => $stelle,
        'my_review' => $mia ? ['rating' => (int)$mia['rating'], 'body' => (string)$mia['body']] : null,
        'can_review' => $io > 0 && $ultimaMia !== null && (int)$l['user_id'] !== $io,
        'my_copy' => $ultimaMia ? [
            'version' => (int)$ultimaMia['version_number'],
            'deck_uuid' => $ultimaMia['deck_copy_id'] ? mk_uuid_mazzo((string)$l['deck_type'], (int)$ultimaMia['deck_copy_id']) : null,
            'deck_id' => $ultimaMia['deck_copy_id'] ? (int)$ultimaMia['deck_copy_id'] : null,
            'course_id' => $ultimaMia['course_id'] ? (int)$ultimaMia['course_id'] : null,
            'at' => $ultimaMia['created_at'],
        ] : null,
        'also' => mk_forme(array_slice($anche, 0, 8), $io),
        'removed_reason' => $l['status'] === 'removed' ? (string)$l['removed_reason'] : null,
        'can_moderate' => mk_moderatore($io),
        'author_blocked' => mk_bloccato((int)$l['user_id']),
    ] + (mk_moderatore($io) ? ['author_id' => (int)$l['user_id']] : []);
}

/** Le recensioni, le piu' recenti prima (la mia esclusa: si mostra a parte). */
function mk_recensioni(int $listingId, int $io, int $offset): array {
    $righe = sec_all("SELECT r.rating, r.body, r.version_number, r.updated_at, r.user_id, u.username
                        FROM market_reviews r LEFT JOIN users u ON u.id = r.user_id
                       WHERE r.listing_id = ? AND r.user_id <> ? ORDER BY (r.body <> '') DESC, r.updated_at DESC LIMIT 20 OFFSET ?",
                     [$listingId, $io, $offset], 'iii');
    return array_map(fn($r) => [
        'rating' => (int)$r['rating'], 'body' => (string)$r['body'], 'version' => (int)$r['version_number'],
        'at' => $r['updated_at'], 'name' => mb_substr((string)($r['username'] ?? ''), 0, 1) . '•••',   // niente profili pubblici: un'iniziale
    ], $righe);
}

/* ================= Recensioni, segnalazioni, salvati ================= */

function mk_recensione_salva(int $uid, string $codice, array $in): array {
    $l = mk_riga($codice, $uid);
    if (!$l) return ['ok' => false, 'code' => 'not_found'];
    if ((int)$l['user_id'] === $uid) return ['ok' => false, 'code' => 'forbidden', 'reason' => 'own'];
    $p = sec_one("SELECT MAX(version_number) AS v FROM market_purchases WHERE user_id = ? AND listing_id = ?", [$uid, (int)$l['id']], 'ii');
    if (!$p || $p['v'] === null) return ['ok' => false, 'code' => 'forbidden', 'reason' => 'not_obtained'];
    $voto = sec_int($in['rating'] ?? 0, 0, 5);
    if ($voto < 1) return ['ok' => false, 'code' => 'validation', 'field' => 'rating'];
    $testo = trim(sec_text($in['body'] ?? '', 1500));
    sec_q("INSERT INTO market_reviews (listing_id, user_id, rating, body, version_number) VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE rating = VALUES(rating), body = VALUES(body), version_number = VALUES(version_number)",
          [(int)$l['id'], $uid, $voto, $testo, (int)$p['v']]);
    mk_ricalcola_voti((int)$l['id']);
    return ['ok' => true];
}

function mk_recensione_togli(int $uid, string $codice): array {
    $l = mk_riga($codice, $uid);
    if (!$l) return ['ok' => false, 'code' => 'not_found'];
    sec_q("DELETE FROM market_reviews WHERE listing_id = ? AND user_id = ?", [(int)$l['id'], $uid], 'ii');
    mk_ricalcola_voti((int)$l['id']);
    return ['ok' => true];
}

function mk_ricalcola_voti(int $id): void {
    sec_q("UPDATE market_listings l SET
             rating_sum = (SELECT COALESCE(SUM(rating), 0) FROM market_reviews r WHERE r.listing_id = l.id),
             rating_count = (SELECT COUNT(*) FROM market_reviews r WHERE r.listing_id = l.id)
           WHERE l.id = ?", [$id], 'i');
}

function mk_segnala(int $uid, string $codice, array $in): array {
    $l = mk_riga($codice, $uid);
    if (!$l) return ['ok' => false, 'code' => 'not_found'];
    if ((int)$l['user_id'] === $uid) return ['ok' => false, 'code' => 'forbidden', 'reason' => 'own'];
    if (!sec_rate_limit('market_report', $uid, 10, 3600)) return ['ok' => false, 'code' => 'rate_limited'];
    $motivo = sec_enum($in['reason'] ?? 'other', ['copyright', 'wrong', 'offensive', 'spam', 'other'], 'other');
    $testo = trim(sec_text($in['body'] ?? '', 1000));
    if (sec_one("SELECT 1 AS x FROM market_reports WHERE listing_id = ? AND user_id = ? AND status = 'open'", [(int)$l['id'], $uid], 'ii')) {
        return ['ok' => true, 'already' => true];
    }
    sec_q("INSERT INTO market_reports (listing_id, user_id, reason, body) VALUES (?, ?, ?, ?)", [(int)$l['id'], $uid, $motivo, $testo]);
    sec_audit('market_report', 'ok', $codice . ' ' . $motivo);
    return ['ok' => true];
}

function mk_salva(int $uid, string $codice, ?bool $on = null): array {
    $l = mk_riga($codice, $uid);
    if (!$l) return ['ok' => false, 'code' => 'not_found'];
    $gia = (bool)sec_one("SELECT 1 AS x FROM market_saved WHERE user_id = ? AND listing_id = ?", [$uid, (int)$l['id']], 'ii');
    $vuole = $on ?? !$gia;
    if ($vuole && !$gia) sec_q("INSERT IGNORE INTO market_saved (user_id, listing_id) VALUES (?, ?)", [$uid, (int)$l['id']], 'ii');
    if (!$vuole && $gia) sec_q("DELETE FROM market_saved WHERE user_id = ? AND listing_id = ?", [$uid, (int)$l['id']], 'ii');
    return ['ok' => true, 'saved' => $vuole];
}

/* ================= I miei annunci, la mia libreria ================= */

function mk_miei(int $uid): array {
    $righe = sec_all("SELECT * FROM market_listings WHERE user_id = ? ORDER BY updated_at DESC", [$uid], 'i');
    $out = [];
    foreach ($righe as $l) {
        $extra = ['source_deck' => null, 'reports_open' => 0];
        if ($l['kind'] === 'deck') {
            $T = mk_t((string)$l['deck_type']);
            $m = sec_one("SELECT name FROM {$T['decks']} WHERE id = ? AND user_id = ?", [(int)$l['source_deck_id'], $uid], 'ii');
            $extra['source_deck'] = $m ? (string)$m['name'] : null;
        }
        $extra['gets_week'] = (int)(sec_one("SELECT COUNT(DISTINCT user_id) AS n FROM market_purchases WHERE listing_id = ? AND created_at >= NOW() - INTERVAL 7 DAY", [(int)$l['id']], 'i')['n'] ?? 0);
        $extra['removed_reason'] = $l['status'] === 'removed' ? (string)$l['removed_reason'] : null;
        $out[] = mk_forma($l, $uid, $extra);
    }
    return $out;
}

/** La libreria: quello che ho ottenuto (l'ultima volta per annuncio) e quello che ho salvato. */
function mk_libreria(int $uid): array {
    $ott = sec_all("SELECT l.*, p.version_number AS mine_v, p.deck_copy_id, p.course_id, p.created_at AS got_at
                      FROM market_purchases p JOIN market_listings l ON l.id = p.listing_id
                     WHERE p.user_id = ? AND p.id = (SELECT MAX(p2.id) FROM market_purchases p2 WHERE p2.user_id = p.user_id AND p2.listing_id = p.listing_id)
                     ORDER BY p.created_at DESC", [$uid], 'i');
    $ottenuti = array_map(function ($l) use ($uid) {
        $mazzoEsiste = false;
        if ($l['kind'] === 'deck' && $l['deck_copy_id']) {
            $T = mk_t((string)$l['deck_type']);
            $mazzoEsiste = (bool)sec_one("SELECT 1 AS x FROM {$T['decks']} WHERE id = ? AND user_id = ?", [(int)$l['deck_copy_id'], $uid], 'ii');
        }
        return mk_forma($l, $uid, [
            'obtained' => (int)$l['mine_v'], 'got_at' => $l['got_at'],
            'update_available' => $l['status'] === 'published' && (int)$l['version'] > (int)$l['mine_v'],
            'deck_id' => $mazzoEsiste ? (int)$l['deck_copy_id'] : null,
            'deck_uuid' => $mazzoEsiste ? mk_uuid_mazzo((string)$l['deck_type'], (int)$l['deck_copy_id']) : null,
            'course_id' => $l['course_id'] ? (int)$l['course_id'] : null,
        ]);
    }, $ott);
    $salvati = sec_all("SELECT l.* FROM market_saved s JOIN market_listings l ON l.id = s.listing_id
                         WHERE s.user_id = ? AND " . mk_visibili() . " ORDER BY s.created_at DESC", [$uid], 'i');
    return ['obtained' => $ottenuti, 'saved' => mk_forme($salvati, $uid)];
}

/** Quanti annunci ottenuti hanno una versione nuova (il pallino sul Mercato). */
function mk_aggiornamenti(int $uid): int {
    return (int)(sec_one("SELECT COUNT(*) AS n FROM market_listings l
                           WHERE l.status = 'published' AND l.version > (SELECT MAX(p.version_number) FROM market_purchases p WHERE p.user_id = ? AND p.listing_id = l.id)",
                         [$uid], 'i')['n'] ?? 0);
}

/* ================= Il file degli appunti ================= */

/** Puo' scaricare il PDF? L'autore, un moderatore, o chi l'ha ottenuto (anche dopo un ritiro). */
function mk_pdf_permesso(int $uid, array $l): bool {
    if ($uid <= 0) return false;
    if ((int)$l['user_id'] === $uid || mk_moderatore($uid)) return true;
    return (bool)sec_one("SELECT 1 AS x FROM market_purchases WHERE user_id = ? AND listing_id = ?", [$uid, (int)$l['id']], 'ii');
}

/** Manda il PDF: la versione che si e' ottenuta (l'autore e il moderatore: l'ultima). Termina la richiesta. */
function mk_pdf_invia(int $uid, string $codice, bool $scarica = false): void {
    $l = sec_one("SELECT * FROM market_listings WHERE code = ?", [$codice], 's');
    if (!$l || $l['kind'] !== 'notes' || !mk_pdf_permesso($uid, $l)) { http_response_code(404); exit; }
    $numero = (int)$l['version'];
    if ((int)$l['user_id'] !== $uid && !mk_moderatore($uid)) {
        $p = sec_one("SELECT MAX(version_number) AS v FROM market_purchases WHERE user_id = ? AND listing_id = ?", [$uid, (int)$l['id']], 'ii');
        $numero = (int)($p['v'] ?? $numero);
    }
    $v = sec_one("SELECT file_name FROM market_versions WHERE listing_id = ? AND number = ?", [(int)$l['id'], $numero], 'ii');
    $f = $v ? mk_cartella_appunti() . basename((string)$v['file_name']) : '';
    if ($f === '' || !is_file($f)) { http_response_code(404); exit; }
    $nome = preg_replace('/[^A-Za-z0-9 _.-]+/', '', (string)$l['title']) ?: 'notes';
    while (ob_get_level() > 0) ob_end_clean();
    header('Content-Type: application/pdf');
    header('Content-Length: ' . filesize($f));
    header('Content-Disposition: ' . ($scarica ? 'attachment' : 'inline') . '; filename="' . $nome . '.pdf"');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: private, max-age=0');
    readfile($f);
    exit;
}

/* ================= Moderazione ================= */

function mk_mod_elenco(int $uid, string $stato = 'open'): array {
    if (!mk_moderatore($uid)) return ['ok' => false, 'code' => 'forbidden'];
    $stato = sec_enum($stato, ['open', 'done', 'dismissed'], 'open');
    $righe = sec_all("SELECT r.id, r.reason, r.body, r.status, r.created_at, r.user_id AS reporter, l.code, l.title, l.status AS listing_status,
                             l.user_id AS author_id, u.username AS author_username,
                             (SELECT COUNT(*) FROM market_reports r2 WHERE r2.listing_id = l.id) AS reports_total
                        FROM market_reports r JOIN market_listings l ON l.id = r.listing_id LEFT JOIN users u ON u.id = l.user_id
                       WHERE r.status = ? ORDER BY r.created_at DESC LIMIT 200", [$stato], 's');
    $bloccati = sec_all("SELECT b.user_id, b.reason, b.blocked_at, u.username FROM market_blocked b LEFT JOIN users u ON u.id = b.user_id ORDER BY b.blocked_at DESC");
    return ['ok' => true, 'reports' => $righe, 'blocked' => $bloccati];
}

function mk_mod_segnalazione(int $uid, int $id, string $azione): array {
    if (!mk_moderatore($uid)) return ['ok' => false, 'code' => 'forbidden'];
    $azione = sec_enum($azione, ['done', 'dismissed', 'open'], 'done');
    sec_q("UPDATE market_reports SET status = ?, handled_by = ?, handled_at = NOW() WHERE id = ?", [$azione, $uid, $id], 'sii');
    return ['ok' => true];
}

/** Toglie un annuncio dal Mercato (con il motivo, che vedono l'autore e chi l'ha ottenuto). */
function mk_mod_togli(int $uid, string $codice, string $motivo, bool $togli = true): array {
    if (!mk_moderatore($uid)) return ['ok' => false, 'code' => 'forbidden'];
    $l = sec_one("SELECT id FROM market_listings WHERE code = ?", [$codice], 's');
    if (!$l) return ['ok' => false, 'code' => 'not_found'];
    sec_q("UPDATE market_listings SET status = ?, removed_reason = ? WHERE id = ?",
          [$togli ? 'removed' : 'published', $togli ? mb_substr(trim($motivo), 0, 300) : null, (int)$l['id']]);
    if ($togli) sec_q("UPDATE market_reports SET status = 'done', handled_by = ?, handled_at = NOW() WHERE listing_id = ? AND status = 'open'", [$uid, (int)$l['id']], 'ii');
    sec_audit('market_remove', 'ok', $codice);
    return ['ok' => true];
}

function mk_mod_blocca(int $uid, int $autore, string $motivo, bool $blocca = true): array {
    if (!mk_moderatore($uid)) return ['ok' => false, 'code' => 'forbidden'];
    if ($blocca) sec_q("INSERT INTO market_blocked (user_id, reason, blocked_by) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE reason = VALUES(reason)",
                       [$autore, mb_substr(trim($motivo), 0, 300), $uid]);
    else sec_q("DELETE FROM market_blocked WHERE user_id = ?", [$autore], 'i');
    sec_audit('market_block', 'ok', (string)$autore);
    return ['ok' => true];
}
