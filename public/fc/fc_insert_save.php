<?php
/* Salvataggio della modifica in blocco delle flashcard di una categoria.
 *
 * COSA E' CAMBIATO E PERCHE'
 *
 * 1. I file caricati - dodici punti, tutti con lo stesso difetto. L'estensione
 *    veniva presa dal nome scelto dal client (pathinfo del nome originale) e il
 *    file spostato senza guardarne il contenuto: bastava caricare "x.php" per
 *    ritrovarsi un file eseguibile in una cartella raggiungibile dal browser.
 *    Ora tutto passa da fc_salva_file(), che usa sec_file() (tipo vero letto con
 *    finfo) e sec_safe_filename() (nome generato dal server).
 *
 * 2. Le query. Erano costruite incollando pezzi di SET calcolati a mano
 *    (", question_image = '$final'") dentro la stringa. Con i segnaposto quel
 *    modo non regge: ora le colonne da aggiornare si raccolgono in due elenchi
 *    paralleli - i "campo = ?" e i valori - che crescono insieme e non possono
 *    sfasarsi.
 *
 * 3. CSRF e limite di frequenza: non c'erano.
 *
 * 4. La stessa logica di caricamento era ripetuta tre volte identica. Ora e' una
 *    funzione sola: tre copie divergono al primo ritocco, ed e' esattamente cosi'
 *    che un difetto sopravvive in due posti su tre.
 *
 * 5. AGGIUNTA (salvataggio automatico). La risposta ora contiene "map": per
 *    ogni indice di riga inviato, l'id vero della carta nel database e se e'
 *    padre o figlio. Serve alla pagina per aggiornarsi da sola invece di
 *    ricaricarsi: con il salvataggio automatico un ricaricamento ogni due
 *    secondi sarebbe insopportabile, e per le carte nuove e' l'unico modo di
 *    sapere l'id appena nato (senza id non si possono agganciare esempi).
 *
 * 6. AGGIUNTA (big insert). Con "append=1" il custom_order dei padri non
 *    riparte da 1 ma dal primo numero libero della categoria: big_edit ha in
 *    pagina tutte le carte e le puo' rinumerare, big insert ne ha solo un
 *    pezzo e rinumerando da 1 calpesterebbe quelle che gia' c'erano.
 *
 * 7. CORREZIONE. Le tre query su fc_study_subcards (aggiornamento veloce,
 *    aggiornamento nel percorso completo, cancellazione) cercavano la riga
 *    con "WHERE id = ?", ma su questa tabella la chiave si chiama id_child,
 *    non id (id e' la chiave di fc_study_cards). La query falliva sempre - non
 *    con un errore silenzioso, con un errore fatale non gestito, quindi il
 *    file finiva senza mandare risposta: da qui il "risposta vuota" visto
 *    dal browser come "Unexpected end of JSON input" a ogni salvataggio
 *    successivo di una carta figlia gia' esistente (la primissima INSERT,
 *    che non usa questa clausola, andava sempre a buon fine).
 *
 * 8. CORREZIONE (cambio di livello). Quando una carta cambia natura, la sua
 *    riga viene cancellata da una tabella e ricreata nell'altra: e' una carta
 *    che rinasce con un id nuovo, non una riga modificata. fc_study_examples e
 *    fc_study_plays puntano alle carte con ON DELETE CASCADE, quindi sarebbero
 *    sparite insieme alla vecchia riga; ora il legame si stacca prima della
 *    cancellazione e si riattacca dopo, alla colonna dell'altro livello.
 *    Nella stessa occasione: i figli del padre retrocesso passano al nuovo
 *    padre (fc_study_subcards non ha la cascata, sarebbero rimasti appesi a un
 *    id inesistente) e is_father viene ricalcolato anche per il padre che
 *    resta svuotato.
 *    Restano fuori le partite gia' iniziate (fc_study_sequence conosce solo i
 *    padri, con una colonna NOT NULL). I preferiti seguono la carta appena
 *    migrazione_preferiti_figli.sql insegna a fc_study_favorites a puntare
 *    anche a un figlio; finche' quella non e' stata eseguita quella tabella
 *    viene semplicemente saltata, senza che nulla si rompa.
 */
require_once __DIR__ . '/../../lib/bootstrap.php';
require_once __DIR__ . '/../../lib/auth_check.php';

$current_user_id = (int)$utente_corrente['id'];
$conn = sec_db();

header('Content-Type: application/json');

/* Studio o lingua: con "course" nel corpo si salvano parole (parola,
   traduzione, significato, un'immagine, l'esempio scritto al volo) nelle
   tabelle fc_vocab_*. Il percorso e' lo stesso; cambiano solo le colonne,
   e le decide fc_contenuto() qui sotto. */
require_once __DIR__ . '/../../lib/fc/fc_type.php';
require_once __DIR__ . '/../../lib/fc/fc_vocab_gap.php';
fc_avvia($current_user_id, true);

/* Token di sessione, origine riconosciuta e limite di frequenza. */
sec_guard_write($current_user_id, 'fc_big_edit_save', 0, 200, 60);

$categoryId = sec_int($_POST['category_id'] ?? 0, 1);
if (!fc_mazzo_mio($categoryId, $current_user_id)) {
    echo json_encode(['success' => false, 'error' => t('fc.non_autorizzato_categoria')]);
    exit;
}

$cards     = (isset($_POST['cards']) && is_array($_POST['cards'])) ? $_POST['cards'] : [];
$reordered = sec_int($_POST['reordered'] ?? 1, 0, 1, 1);
$append    = sec_int($_POST['append'] ?? 0, 0, 1, 0);
/* Modifica delle sole carte filtrate: in pagina c'e' solo una parte della
   categoria, quindi l'ordine delle carte esistenti non va toccato. */
$subset    = sec_int($_POST['subset'] ?? 0, 0, 1, 0);

/* CORREZIONE — bug grave: agganciare una carta come figlia (o l'inverso,
   scollegarla) sembrava salvarsi ma non cambiava niente nel database.
   Il percorso veloce piu' sotto fa solo un UPDATE nella tabella che
   $orig_type indica, senza mai spostare la riga fra fc_study_cards e
   fc_study_subcards: e' pensato per quando NESSUNA struttura e' cambiata, solo
   testo e allegati. Sapere se e' davvero cosi' dipendeva pero' del tutto da
   $reordered, un valore mandato dal client — e un aggancio cambia la
   struttura (padre diventa figlio o viceversa) senza necessariamente far
   scattare quel flag, se la pagina che invia non lo prevede. Il risultato:
   l'UPDATE va a buon fine, il server risponde successo, ma la carta resta
   esattamente dov'era.
   Invece di fidarsi ciecamente di $reordered, lo si verifica qui: se anche
   una sola carta ha is_child in disaccordo con orig_type (una struttura e'
   davvero cambiata, qualunque cosa dica il client), si passa al percorso
   completo, che sa gestire la migrazione fra le due tabelle. */
if ($reordered === 0) {
    foreach ($cards as $c) {
        if (!is_array($c)) continue;
        $era_figlio  = sec_enum($c['orig_type'] ?? null, ['parent', 'child'], 'parent') === 'child';
        $ora_figlio  = (int)($c['is_child'] ?? 0) === 1;
        if ($era_figlio !== $ora_figlio) { $reordered = 1; break; }
    }
}

/* indice della riga inviata -> id vero e tipo. La pagina la usa per
   aggiornarsi senza ricaricarsi. */
$mappa = [];

/* Le cartelle di destinazione e i tipi ammessi. L'audio non e' un'immagine,
   quindi ha il suo elenco: sec_file() controlla il tipo vero, non l'estensione. */
const FC_AUDIO_DIR = STANDOUT_DATA_DIR . '../media/flashcard_audio/';
const FC_AUDIO_MIME = [
    'audio/mpeg' => 'mp3', 'audio/mp3' => 'mp3', 'audio/wav' => 'wav',
    'audio/x-wav' => 'wav', 'audio/webm' => 'webm', 'audio/ogg' => 'ogg',
    'audio/mp4' => 'm4a', 'audio/aac' => 'aac',
];

/* Salva un file di una riga del modulo. Restituisce il nome scritto dal server,
   oppure null se non e' stato caricato niente o se il contenuto non e' del tipo
   giusto. Il nome scelto dall'utente non viene mai usato. */
function fc_salva_file(string $campo, int $i, bool $audio): ?string {
    if (!isset($_FILES[$campo]['name'][$i])) return null;
    if ((int)$_FILES[$campo]['error'][$i] !== UPLOAD_ERR_OK) return null;

    $file = [
        'tmp_name' => $_FILES[$campo]['tmp_name'][$i],
        'error'    => $_FILES[$campo]['error'][$i],
        'size'     => $_FILES[$campo]['size'][$i],
    ];
    $ris = $audio
        ? sec_file($file, FC_AUDIO_MIME, 10485760)   // 10 MB: un audio pesa piu' di un'immagine
        : sec_file($file);
    if (empty($ris['ok'])) return null;

    $nome = sec_safe_filename($ris['ext']);
    $dest = ($audio ? FC_AUDIO_DIR : fc_cartella_immagini_disco()) . $nome;
    if (!move_uploaded_file($ris['tmp'], $dest)) return null;
    /* Le misure si prendono adesso, con il file appena scritto sotto mano:
       e' l'unico momento in cui leggerlo costa una apertura sola invece di
       una per ogni volta che la carta verra' mostrata. */
    if (!$audio) fc_misura_registra($nome, $dest);
    return $nome;
}

/* Un'immagine da un indirizzo, per le righe importate con una colonna
   "link"/"immagine" (Excel, JSON). Si scarica qui, sul server: dal browser
   quasi tutti i siti lo vietano (CORS).
   Le difese, perche' e' un indirizzo scelto da chi usa la pagina:
   - solo http/https, e l'host deve risolvere a un indirizzo pubblico (niente
     127.0.0.1, reti private, metadati del server): si controlla a ogni salto
     di reindirizzamento, che si seguono a mano e al massimo tre;
   - al massimo 5 MB, letti a pezzi: oltre si interrompe;
   - dopo, lo stesso controllo dei file caricati (tipo vero e immagine
     leggibile). Il nome lo decide il server.
   Un link che non va resta semplicemente senza immagine: non deve far
   fallire il salvataggio di tutte le altre carte. */
/* L'indirizzo da contattare ("host:porta:ip", per CURLOPT_RESOLVE), o null se
   il link non va bene. Si fissa l'IP controllato: se curl risolvesse di nuovo
   il nome per conto suo, nel frattempo potrebbe puntare altrove. */
function fc_link_sicuro(string $url): ?string {
    $p = parse_url($url);
    $schema = strtolower($p['scheme'] ?? '');
    if (!$p || !in_array($schema, ['http', 'https'], true) || empty($p['host'])) return null;
    if (isset($p['user']) || isset($p['pass'])) return null;
    $ips = @gethostbynamel($p['host']);
    if (!$ips) return null;
    foreach ($ips as $ip) {
        if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) return null;
    }
    $porta = (int)($p['port'] ?? ($schema === 'https' ? 443 : 80));
    return $p['host'] . ':' . $porta . ':' . $ips[0];
}
function fc_immagine_da_link(string $url): ?string {
    $url = trim($url);
    if ($url === '' || strlen($url) > 2000 || !function_exists('curl_init')) return null;
    $max = 5242880;
    for ($salti = 0; $salti <= 3; $salti++) {
        $fissa = fc_link_sicuro($url);
        if ($fissa === null) return null;
        $dati = ''; $troppo = false;
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RESOLVE => [$fissa],
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 12,
            CURLOPT_USERAGENT => 'Standout/1.0 (+image import)',
            CURLOPT_HEADER => false,
            CURLOPT_WRITEFUNCTION => function ($ch, $pezzo) use (&$dati, &$troppo, $max) {
                $dati .= $pezzo;
                if (strlen($dati) > $max) { $troppo = true; return 0; }
                return strlen($pezzo);
            },
        ]);
        curl_exec($ch);
        $codice = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $dove = (string)curl_getinfo($ch, CURLINFO_REDIRECT_URL);
        curl_close($ch);
        if ($troppo) return null;
        if ($codice >= 300 && $codice < 400 && $dove !== '') { $url = $dove; continue; }
        if ($codice !== 200 || $dati === '') return null;

        $tmp = tempnam(sys_get_temp_dir(), 'fcimg');
        if ($tmp === false || file_put_contents($tmp, $dati) === false) return null;
        $tipi = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif'];
        $mime = null;
        if (function_exists('finfo_open')) {
            $fi = finfo_open(FILEINFO_MIME_TYPE);
            $mime = finfo_file($fi, $tmp);
            finfo_close($fi);
        }
        if ($mime === null || !isset($tipi[$mime]) || @getimagesize($tmp) === false) { @unlink($tmp); return null; }
        $nome = sec_safe_filename($tipi[$mime]);
        $dest = fc_cartella_immagini_disco() . $nome;
        if (!@rename($tmp, $dest)) { if (!@copy($tmp, $dest)) { @unlink($tmp); return null; } @unlink($tmp); }
        @chmod($dest, 0644);
        fc_misura_registra($nome, $dest);
        return $nome;
    }
    return null;
}

/* I quattro allegati di una riga, in una volta sola. */
function fc_allegati(int $i, array $c = []): array {
    return [
        'question_image' => fc_salva_file('row_q_img', $i, false) ?? fc_immagine_da_link((string)($c['img_url'] ?? '')),
        'answer_image'   => fc_salva_file('row_a_img', $i, false),
        'question_audio' => fc_salva_file('audio_q',   $i, true),
        'answer_audio'   => fc_salva_file('audio_a',   $i, true),
    ];
}

/* Da un elenco di allegati costruisce le clausole "campo = ?" e i valori.
   Restituiti insieme apposta: separati, prima o poi si sfasano.

   $c e' la riga inviata dal client. Serve per i segnali "svuota questa
   colonna" (clear_audio_q/a, clear_image_q/a), che non sono file caricati ma
   richieste di cancellazione: l'utente ha tolto un audio o un'immagine che
   erano gia' nel database, e senza questo il salvataggio non avrebbe modo di
   dirlo — manda i file quando ce ne sono di nuovi, e una colonna che nessuno
   tocca resta com'era. */
function fc_set_allegati(array $all, array $c = []): array {
    $sets = []; $vals = [];
    foreach ($all as $campo => $nome) {
        if ($nome === null) continue;         // non caricato: la colonna non si tocca
        $sets[] = "$campo = ?";
        $vals[] = $nome;
    }

    /* La cancellazione vale solo se per quel campo NON e' arrivato anche un
       file nuovo: se nello stesso salvataggio l'utente ha cancellato e poi
       ricaricato, vince il nuovo. $all ha sempre tutte e quattro le chiavi
       (fc_allegati le riempie tutte, con null dove non c'e' niente), quindi
       basta guardare se quel valore e' rimasto null. */
    $segnali = [
        'clear_audio_q' => 'question_audio', 'clear_audio_a' => 'answer_audio',
        'clear_image_q' => 'question_image', 'clear_image_a' => 'answer_image',
    ];
    foreach ($segnali as $segnale => $colonna) {
        if (!empty($c[$segnale]) && ($all[$colonna] ?? null) === null) {
            $sets[] = "$colonna = NULL";      // niente segnaposto: e' un valore fisso, non arriva dal client
        }
    }

    return [$sets, $vals];
}

/* NON e' testo semplice: e' il documento intero della domanda o della
   risposta, cosi' come lo salva fc_parser.js — un JSON con dentro
   paragrafi, elenchi, formule. sec_str() era pensata per un campo di
   testo su una riga, e toglie i tag HTML per proteggersi da chi scrive
   "<script>" in una casella — ma qui un "<" dentro una formula o in mezzo
   a una frase ("<0", "x < y") non e' un tag, e' un dato dentro una
   stringa JSON, e strip_tags() non lo sa distinguere: se non trova mai il
   ">" che "chiuderebbe" quel presunto tag, cancella tutto da li' alla
   fine della stringa. Cosi' spariva meta' risposta a ogni salvataggio —
   ed e' esattamente quello che succedeva.
   Il confine giusto qui non e' "niente HTML dentro": e' "questo testo non
   deve MAI essere stampato cosi' com'e' in una pagina", ed e' un impegno
   che fc_parser.js gia' rispetta ogni volta che lo rilegge (fcdEscape,
   verificato). Al salvataggio restano da togliere solo i caratteri di
   controllo (mai legittimi in un JSON) e un tetto di lunghezza — ampio,
   perche' un documento con anche solo qualche formula supera presto i
   2000 caratteri che bastavano al vecchio testo semplice. */
function fc_testo($v): string {
    $s = is_string($v) ? $v : '';
    $s = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $s) ?? '';
    if (strlen($s) > 50000) $s = substr($s, 0, 50000);
    return $s;
}

/* IL CONTENUTO DI UNA RIGA, NELLE COLONNE DEL TIPO GIUSTO
   Studio: domanda e risposta (documenti di fc_parser), due immagini, due
   audio. Lingua: parola, traduzione e significato (testo semplice), una
   immagine sola. Restituisce [colonne => valori] dei testi e degli allegati:
   le INSERT e gli UPDATE qui sotto li usano senza sapere di che tipo sono.
   $figlio serve ai limiti di lunghezza: nelle figlie di lingua la traduzione
   e' un varchar(255), nei padri un text — tagliare a 255 anche un padre
   gli farebbe perdere testo al primo salvataggio da questa pagina. */
function fc_contenuto(array $c, int $i, bool $figlio): array {
    if (fc_is_vocab()) {
        $m = sec_str($c['meaning'] ?? '', 400);
        $testi = [
            'word'        => sec_str($c['q'] ?? '', 255),
            'translation' => sec_str($c['a'] ?? '', $figlio ? 255 : 500),
            'meaning'     => $m !== '' ? $m : null,
        ];
        /* le note: solo se la pagina le ha mandate (una pagina vecchia rimasta
           aperta non le manda, e non deve cancellarle) */
        if (array_key_exists('notes', $c)) {
            $n = trim(sec_text($c['notes'] ?? '', 3000));
            $testi['notes'] = $n !== '' ? $n : null;
        }
        return [$testi, ['image' => fc_salva_file('row_q_img', $i, false) ?? fc_immagine_da_link((string)($c['img_url'] ?? ''))]];
    }
    return [['question_desc' => fc_testo($c['q'] ?? ''), 'answer_desc' => fc_testo($c['a'] ?? '')], fc_allegati($i, $c)];
}

/* Testi e allegati come clausole "campo = ?" per un UPDATE. */
function fc_set_contenuto(array $testi, array $all, array $c): array {
    $sets = []; $vals = [];
    foreach ($testi as $col => $v) { $sets[] = "$col = ?"; $vals[] = $v; }
    if (fc_is_vocab()) {
        if ($all['image'] !== null) { $sets[] = 'image = ?'; $vals[] = $all['image']; }
        elseif (!empty($c['clear_image_q'])) $sets[] = 'image = NULL';
        return [$sets, $vals];
    }
    [$s2, $v2] = fc_set_allegati($all, $c);
    return [array_merge($sets, $s2), array_merge($vals, $v2)];
}

/* Testi e allegati come colonne e valori per una INSERT. */
function fc_ins_contenuto(array $testi, array $all): array {
    $cols = array_merge(array_keys($testi), array_keys($all));
    $vals = array_merge(array_values($testi), array_values($all));
    return [$cols, $vals];
}

/* Gli esempi di una riga di parole. Dal 24/12/2026 restano nei loro campi anche
   dopo il salvataggio, quindi la pagina ne manda tre specie:
   - $c['examples'][k] = [text, gap] senza id: un esempio nuovo;
   - $c['examples'][k] = [id, text, gap]: uno gia' salvato, cambiato;
   - $c['ex_del'][] = id: uno tolto (dal cestino, o svuotando il suo campo).
   Gli id valgono solo se l'esempio e' di QUESTA carta (il WHERE lo controlla).
   Restituisce null se non c'era niente da fare; altrimenti 'ids' = [k => id]
   degli esempi scritti, con cui la pagina continua a lavorare.
   Il formato di prima, un solo example / example_gap, resta accettato: una
   pagina rimasta aperta da prima del rilascio manda ancora quello. */
function fc_esempi_riga(array $c, int $id, string $tipo): ?array {
    if (!fc_is_vocab() || $id <= 0) return null;
    $voci = [];
    if (isset($c['examples']) && is_array($c['examples'])) {
        /* Venti per carta in un colpo solo: piu' che a sufficienza per una parola,
           e un tetto a quante query puo' provocare una sola richiesta. */
        foreach (array_slice($c['examples'], 0, 20, true) as $k => $e) {
            if (is_array($e)) $voci[(int)$k] = [sec_int($e['id'] ?? 0, 0), sec_str($e['text'] ?? '', 1000), sec_str($e['gap'] ?? '', 1000)];
        }
    } else {
        $voci[0] = [0, sec_str($c['example'] ?? '', 1000), sec_str($c['example_gap'] ?? '', 1000)];
    }
    $col = $tipo === 'child' ? 'child_id' : 'parent_id';
    $toccati = false;
    $ids = [];
    foreach ($voci as $k => [$ex, $testo, $gap]) {
        if ($testo === '') continue;
        /* La parte da nascondere scelta nella riga (fcvGap.monta); vuota = automatica. */
        $gap = fcv_gap_pulisci($gap);
        $gap = $gap !== '' ? $gap : null;
        if ($ex > 0 && sec_one("SELECT id FROM " . fc_t('examples') . " WHERE id = ? AND $col = ?", [$ex, $id])) {
            sec_q("UPDATE " . fc_t('examples') . " SET example_text = ?, gap_text = ? WHERE id = ? AND $col = ?", [$testo, $gap, $ex, $id]);
        } else {
            sec_q("INSERT INTO " . fc_t('examples') . " ($col, example_text, gap_text) VALUES (?, ?, ?)", [$id, $testo, $gap]);
            $ex = sec_insert_id();
        }
        $ids[$k] = $ex;
        $toccati = true;
    }
    if (isset($c['ex_del']) && is_array($c['ex_del'])) {
        foreach (array_slice($c['ex_del'], 0, 50) as $via) {
            $via = sec_int($via, 0);
            if ($via <= 0) continue;
            sec_q("DELETE FROM " . fc_t('examples') . " WHERE id = ? AND $col = ?", [$via, $id]);
            $toccati = true;
        }
    }
    return $toccati ? ['ids' => $ids] : null;
}

/* La voce della mappa per una carta salvata. 'ex' = quanti esempi ha adesso in
   tutto (la pagina lo scrive sul pulsante): si conta solo quando puo' essere
   cambiato, cioe' con esempi scritti ora o quando la carta ha un id nuovo
   (agganciata, sganciata: gli esempi l'hanno seguita). */
function fc_voce_mappa(array $c, int $id, string $tipo): array {
    $es = fc_esempi_riga($c, $id, $tipo);
    $voce = ['id' => $id, 'type' => $tipo];
    if ($es !== null || $id !== sec_int($c['id'] ?? 0, 0)) {
        $col = $tipo === 'child' ? 'child_id' : 'parent_id';
        $voce['ex'] = (int)(sec_one("SELECT COUNT(*) AS n FROM " . fc_t('examples') . " WHERE $col = ?", [$id])['n'] ?? 0);
    }
    if ($es !== null) $voce['exIds'] = (object)$es['ids'];
    return $voce;
}

/* ============================================================
   PERCORSO VELOCE: nessun cambio di struttura, solo testi e allegati
   ============================================================ */
if ($reordered === 0) {
    foreach ($cards as $i => $c) {
        if (!is_array($c)) continue;
        $status = sec_enum($c['status'] ?? null, ['clean', 'new', 'edited', 'deleted'], 'clean');
        if ($status === 'clean' || $status === 'deleted') continue;

        $id        = sec_int($c['id'] ?? 0, 1);
        $orig_type = sec_enum($c['orig_type'] ?? null, ['parent', 'child'], 'parent');
        [$testi, $all] = fc_contenuto($c, (int)$i, $orig_type === 'child');
        [$clausole, $valori] = fc_set_contenuto($testi, $all, $c);

        if ($orig_type === 'parent') {
            sec_q("UPDATE " . fc_t('cards') . " SET " . implode(', ', $clausole) . " WHERE id = ? AND category_id = ?",
                  array_merge($valori, [$id, $categoryId]));
        } else {
            sec_q("UPDATE " . fc_t('subcards') . " SET " . implode(', ', $clausole) . "
                    WHERE id_child = ? AND parent_id IN (SELECT id FROM " . fc_t('cards') . " WHERE category_id = ?)",
                  array_merge($valori, [$id, $categoryId]));
        }
        $mappa[(int)$i] = fc_voce_mappa($c, $id, $orig_type);
    }
    echo json_encode(['success' => true, 'map' => $mappa]);
    exit;
}

/* ============================================================
   CIO' CHE SEGUE UNA CARTA QUANDO CAMBIA LIVELLO
   ============================================================
   Cambiare livello significa cancellare una riga da una tabella e ricrearla
   nell'altra: non e' una modifica, e' una carta che rinasce con un id nuovo.
   Le tabelle qui sotto puntano alle carte con ON DELETE CASCADE (vedi il
   dump), quindi la cancellazione si porta via anche loro — e un UPDATE fatto
   dopo non trova piu' niente da aggiornare. Il legame va staccato PRIMA, e
   riattaccato all'id nuovo DOPO.
   Per ogni tabella: la colonna che lega a un padre e quella che lega a un
   figlio. Resta fuori solo fc_study_sequence, che conosce i padri e basta con
   una colonna NOT NULL: una carta che scende di livello perde per forza il
   posto in una partita gia' iniziata, perche' non c'e' dove scriverlo.
   Nomi di tabelle e colonne stanno qui, scritti a mano: non arrivano mai dal
   client, ed e' per questo che si possono incollare nella query dove un
   segnaposto non e' ammesso. */
/* Una funzione e non una costante: i nomi delle tabelle dipendono dal tipo
   (fc_t), e una costante PHP non puo' chiamare funzioni. */
function fc_seguono(): array { return [
    fc_t('examples')  => ['parent_id',   'child_id'],
    fc_t('plays')     => ['fc_image_id', 'fc_child_id'],
    /* I preferiti sanno puntare a un figlio solo dopo
       migrazione_preferiti_figli.sql. Finche' non e' stata eseguita questa
       riga si salta da sola (vedi fc_colonna_esiste), quindi il file funziona
       sia prima sia dopo. */
    fc_t('favorites') => ['fc_image_id', 'fc_child_id'],
]; }

/* Vero se quella colonna esiste davvero. Serve perche' l'elenco qui sopra
   guarda un po' avanti: una migrazione puo' non essere ancora stata eseguita,
   e legare l'ordine di caricamento dei file all'ordine delle migrazioni e' il
   modo piu' facile per ritrovarsi un errore fatale in mezzo a un salvataggio.
   La risposta si tiene da parte: la si chiede una volta per richiesta, e solo
   quando una carta cambia davvero livello — non a ogni salvataggio. */
function fc_colonna_esiste(string $tabella, string $colonna): bool {
    static $viste = [];
    $chiave = $tabella . '.' . $colonna;
    if (!isset($viste[$chiave])) {
        $r = sec_one("SELECT COUNT(*) AS c FROM information_schema.COLUMNS
                       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?",
                     [$tabella, $colonna]);
        $viste[$chiave] = ((int)($r['c'] ?? 0)) > 0;
    }
    return $viste[$chiave];
}

function fc_ids(array $righe): array {
    return array_map(function ($r) { return (int)$r['id']; }, $righe);
}

/* Stacca dalla carta che sta per essere cancellata tutto quello che la
   seguirebbe nella tomba, e restituisce gli id delle righe staccate: dopo
   l'azzeramento non c'e' piu' nessun altro modo di ritrovarle.
   $daPadre dice da quale delle due colonne staccare. */
function fc_stacca(int $id, bool $daPadre): array {
    $tenute = [];
    foreach (fc_seguono() as $tabella => $colonne) {
        /* Si guarda la colonna dei figli, che e' quella che puo' mancare. Se
           non c'e', questa tabella si lascia proprio stare: staccare senza
           poter riagganciare sarebbe peggio che non fare niente — la riga
           resterebbe senza padrone da tutte e due le parti. */
        if (!fc_colonna_esiste($tabella, $colonne[1])) continue;
        $col = $daPadre ? $colonne[0] : $colonne[1];
        $ids = fc_ids(sec_all("SELECT id FROM $tabella WHERE $col = ?", [$id]));
        if ($ids) sec_q("UPDATE $tabella SET $col = NULL WHERE $col = ?", [$id]);
        $tenute[$tabella] = $ids;
    }
    return $tenute;
}

/* ...e le riattacca alla riga nuova, dall'altra parte del confine. */
function fc_riattacca(array $tenute, int $nuovoId, bool $aPadre): void {
    if ($nuovoId <= 0) return;
    foreach (fc_seguono() as $tabella => $colonne) {
        $ids = $tenute[$tabella] ?? [];
        if (!$ids) continue;
        $col   = $aPadre ? $colonne[0] : $colonne[1];
        $segna = implode(',', array_fill(0, count($ids), '?'));
        sec_q("UPDATE $tabella SET $col = ? WHERE id IN ($segna)", array_merge([$nuovoId], $ids));
    }
}

/* ============================================================
   PERCORSO COMPLETO: riordino e cambi di struttura
   ============================================================ */

/* Elimina una riga, padre o figlio che sia. La categoria resta sempre nella
   clausola: una riga di un'altra categoria non si tocca. */
function fc_elimina(string $tipo, int $id, int $categoryId): void {
    if ($id <= 0) return;
    if ($tipo === 'parent') {
        sec_q("DELETE FROM " . fc_t('cards') . " WHERE id = ? AND category_id = ?", [$id, $categoryId]);
    } else {
        sec_q("DELETE FROM " . fc_t('subcards') . "
                WHERE id_child = ? AND parent_id IN (SELECT id FROM " . fc_t('cards') . " WHERE category_id = ?)",
              [$id, $categoryId]);
    }
}

$parent_real_ids = [];

/* In big_edit la pagina contiene tutte le carte della categoria, quindi
   rinumerare da 1 e' giusto. In big insert ce ne sono solo di nuove: si parte
   dal primo numero libero, altrimenti le carte gia' esistenti si ritroverebbero
   lo stesso ordine di quelle appena inserite. */
$custom_order_parent = 1;
if ($append || $subset) {
    $custom_order_parent = (int)(sec_one("SELECT MAX(custom_order) AS m FROM " . fc_t('cards') . " WHERE category_id = ?",
                                         [$categoryId])['m'] ?? 0) + 1;
}

/* Una carta che cambia livello nasce come riga nuova: si porta dietro le
   immagini e gli audio che aveva. Prima restavano sulla riga vecchia, che si
   cancella, e la carta agganciata li perdeva. Quelli caricati o tolti adesso
   vincono. Va chiamata PRIMA di fc_elimina. */
function fc_eredita_allegati(array $all, array $c, int $id, bool $daPadre): array {
    $vecchia = sec_one("SELECT " . implode(', ', array_keys($all)) . " FROM " . fc_t($daPadre ? 'cards' : 'subcards') . " WHERE " . ($daPadre ? 'id' : 'id_child') . " = ?", [$id]);
    $tolto = ['image' => 'clear_image_q', 'question_image' => 'clear_image_q', 'answer_image' => 'clear_image_a',
              'question_audio' => 'clear_audio_q', 'answer_audio' => 'clear_audio_a'];
    foreach ($all as $campo => $nome) {
        if ($nome === null && empty($c[$tolto[$campo] ?? ''])) $all[$campo] = $vecchia[$campo] ?? null;
    }
    return $all;
}

// --- FASE 1: i padri ---
foreach ($cards as $i => $c) {
    if (!is_array($c) || (int)($c['is_child'] ?? 0) === 1) continue;

    $status    = sec_enum($c['status'] ?? null, ['clean', 'new', 'edited', 'deleted'], 'clean');
    $id        = sec_int($c['id'] ?? 0, 0);
    $orig_type = sec_enum($c['orig_type'] ?? null, ['parent', 'child'], 'parent');

    if ($status === 'deleted') {
        fc_elimina($orig_type, $id, $categoryId);
        $mappa[(int)$i] = ['id' => 0, 'type' => 'deleted'];
        continue;
    }

    [$testi, $all] = fc_contenuto($c, (int)$i, false);

    $real_parent_id = 0;

    if ($status === 'new' || $orig_type === 'child') {
        /* Una riga nuova, oppure un figlio promosso a padre: in entrambi i casi
           nasce una riga in fc_study_cards. Se era un figlio, la vecchia si toglie. */
        $ex_da_promuovere = ($orig_type === 'child' && $id > 0) ? $id : 0;
        /* Va letto PRIMA della cancellazione: dopo, la riga che dice di chi
           era figlia questa carta non c'e' piu'. */
        $padre_lasciato = $ex_da_promuovere > 0
            ? (int)(sec_one("SELECT parent_id FROM " . fc_t('subcards') . " WHERE id_child = ?", [$id])['parent_id'] ?? 0)
            : 0;
        /* Esempi e partite giocate della carta, messi al riparo dalla cascata
           un attimo prima che la vecchia riga sparisca. */
        $al_seguito = $ex_da_promuovere > 0 ? fc_stacca($id, false) : [];
        if ($ex_da_promuovere > 0) $all = fc_eredita_allegati($all, $c, $id, false);
        if ($orig_type === 'child') fc_elimina('child', $id, $categoryId);

        [$cols, $vals] = fc_ins_contenuto($testi, $all);
        sec_q("INSERT INTO " . fc_t('cards') . " (category_id, " . implode(', ', $cols) . ", is_father, custom_order)
               VALUES (?, " . implode(', ', array_fill(0, count($cols), '?')) . ", 0, ?)",
              array_merge([$categoryId], $vals, [$custom_order_parent]));
        $real_parent_id = sec_insert_id();

        /* Verso opposto della retrocessione (vedi FASE 2): la carta e' la
           stessa, ma la riga e' nuova e sta in un'altra tabella. Esempi e
           partite si riagganciano qui, alla colonna "padre". */
        if ($ex_da_promuovere > 0) fc_riattacca($al_seguito, $real_parent_id, true);

        /* Il padre da cui la carta se n'e' andata puo' essere rimasto senza
           figli: se non si ricalcola, continua a mostrarsi come se ne avesse
           ancora. Stessa cura che la FASE 2 ha gia' per il cambio di padre. */
        if ($padre_lasciato > 0) {
            $restano = (int)(sec_one("SELECT COUNT(*) AS c FROM " . fc_t('subcards') . " WHERE parent_id = ?", [$padre_lasciato])['c'] ?? 0);
            sec_q("UPDATE " . fc_t('cards') . " SET is_father = ? WHERE id = ? AND category_id = ?",
                  [$restano > 0 ? 1 : 0, $padre_lasciato, $categoryId]);
        }
    } else {
        [$sets, $vals] = fc_set_contenuto($testi, $all, $c);
        /* Nel sottoinsieme la posizione resta quella che era: rinumerare da
           1 solo le carte in pagina le farebbe finire in mezzo alle altre. */
        $clausole = $subset ? $sets : array_merge(['custom_order = ?'], $sets);
        $valori   = $subset ? $vals : array_merge([$custom_order_parent], $vals);
        sec_q("UPDATE " . fc_t('cards') . " SET " . implode(', ', $clausole) . " WHERE id = ? AND category_id = ?",
              array_merge($valori, [$id, $categoryId]));
        $real_parent_id = $id;
    }

    $parent_real_ids[$i] = $real_parent_id;
    $mappa[(int)$i] = fc_voce_mappa($c, $real_parent_id, 'parent');
    $custom_order_parent++;
}

// --- FASE 2: i figli ---
$custom_order_child = [];
foreach ($cards as $i => $c) {
    if (!is_array($c) || (int)($c['is_child'] ?? 0) === 0) continue;

    $status    = sec_enum($c['status'] ?? null, ['clean', 'new', 'edited', 'deleted'], 'clean');
    $id        = sec_int($c['id'] ?? 0, 0);
    $orig_type = sec_enum($c['orig_type'] ?? null, ['parent', 'child'], 'child');

    /* In PHP una variabile assegnata dentro un giro di ciclo resta viva anche
       nei giri successivi: senza questi azzeramenti, il controllo sul vecchio
       padre in fondo poteva usare il valore rimasto dalla carta precedente, e
       fc_riattacca appiccicare a questa carta gli esempi di quell'altra. */
    $vecchio_padre_id = 0;
    $al_seguito       = [];

    if ($status === 'deleted') {
        fc_elimina($orig_type, $id, $categoryId);
        $mappa[(int)$i] = ['id' => 0, 'type' => 'deleted'];
        continue;
    }

    $idx = sec_int($c['parent_idx'] ?? 0, 0);
    $real_parent_id = $parent_real_ids[$idx] ?? 0;
    if ($real_parent_id <= 0) continue;

    if (!isset($custom_order_child[$real_parent_id])) {
        /* Nel sottoinsieme i fratelli non in pagina hanno gia' le loro
           posizioni: i figli nuovi si accodano dopo l'ultima. */
        $custom_order_child[$real_parent_id] = $subset
            ? (int)(sec_one("SELECT MAX(custom_order) AS m FROM " . fc_t('subcards') . " WHERE parent_id = ?", [$real_parent_id])['m'] ?? 0) + 1
            : 1;
    }
    $ordine = $custom_order_child[$real_parent_id];

    [$testi, $all] = fc_contenuto($c, (int)$i, true);

    if ($status === 'new' || $orig_type === 'parent') {
        /* Riga nuova, oppure un padre retrocesso a figlio: nasce una riga in
           fc_study_subcards, e se era un padre la vecchia si toglie. */
        if ($orig_type === 'parent' && $id > 0) {
            /* Prima di cancellare la vecchia riga bisogna occuparsi di cio'
               che le sta attaccato, altrimenti se ne va con lei.
               1. I suoi figli: fc_study_subcards.parent_id non ha una chiave
                  esterna, quindi non vengono cancellati — resterebbero pero'
                  appesi a un id che non esiste piu'. Passano al nuovo padre,
                  che e' anche quello che l'utente vede in pagina: la carta
                  scende di un livello e si porta dietro i suoi, che le
                  diventano fratelli. Vale anche come rete di sicurezza, se la
                  pagina non li avesse mandati.
               2. Esempi e partite giocate: quelli hanno la cascata, e si
                  staccano un attimo prima (vedi fc_stacca). */
            sec_q("UPDATE " . fc_t('subcards') . " SET parent_id = ? WHERE parent_id = ?", [$real_parent_id, $id]);
            $all = fc_eredita_allegati($all, $c, $id, true);
            $al_seguito = fc_stacca($id, true);   // si riattaccano dopo l'INSERT, che da' l'id nuovo
            fc_elimina('parent', $id, $categoryId);
        }

        [$cols, $vals] = fc_ins_contenuto($testi, $all);
        sec_q("INSERT INTO " . fc_t('subcards') . " (parent_id, " . implode(', ', $cols) . ", custom_order)
               VALUES (?, " . implode(', ', array_fill(0, count($cols), '?')) . ", ?)",
              array_merge([$real_parent_id], $vals, [$ordine]));
        $id = sec_insert_id();   // serve alla mappa: e' l'id con cui la pagina continuera' a lavorare

        /* Adesso che l'id nuovo esiste, esempi e partite tornano al loro
           posto — dall'altra parte del confine, sulla colonna "figlio". */
        fc_riattacca($al_seguito, $id, false);
    } else {
        /* Il vecchio padre serve DOPO l'update, per capire se e' rimasto
           orfano di figli — va letto ORA, prima che parent_id venga
           sovrascritto qui sotto. */
        $vecchio_padre_id = (int)(sec_one("SELECT parent_id FROM " . fc_t('subcards') . " WHERE id_child = ?", [$id])['parent_id'] ?? 0);

        [$sets, $vals] = fc_set_contenuto($testi, $all, $c);
        $clausole = $subset ? array_merge(['parent_id = ?'], $sets) : array_merge(['parent_id = ?', 'custom_order = ?'], $sets);
        $valori   = $subset ? array_merge([$real_parent_id], $vals) : array_merge([$real_parent_id, $ordine], $vals);
        sec_q("UPDATE " . fc_t('subcards') . " SET " . implode(', ', $clausole) . "
                WHERE id_child = ? AND parent_id IN (SELECT id FROM " . fc_t('cards') . " WHERE category_id = ?)",
              array_merge($valori, [$id, $categoryId]));
    }

    /* Il vecchio padre, se questa carta ne aveva uno diverso, potrebbe aver
       appena perso il suo ultimo figlio: is_father andrebbe ricalcolato per
       lui too, non solo acceso per il nuovo. Non e' la causa nota del bug
       segnalato (la carta appartiene comunque al padre giusto in
       fc_study_subcards, questo flag serve solo a sapere se mostrare la
       freccia "ha figli"), ma lasciarlo sbagliato avrebbe fatto vedere un
       padre svuotato come se ne avesse ancora. */
    if (isset($vecchio_padre_id) && $vecchio_padre_id > 0 && $vecchio_padre_id !== $real_parent_id) {
        $ha_ancora_figli = sec_one("SELECT COUNT(*) AS c FROM " . fc_t('subcards') . " WHERE parent_id = ?", [$vecchio_padre_id])['c'] ?? 0;
        sec_q("UPDATE " . fc_t('cards') . " SET is_father = ? WHERE id = ? AND category_id = ?",
              [(int)$ha_ancora_figli > 0 ? 1 : 0, $vecchio_padre_id, $categoryId]);
    }

    sec_q("UPDATE " . fc_t('cards') . " SET is_father = 1 WHERE id = ? AND category_id = ?", [$real_parent_id, $categoryId]);
    $mappa[(int)$i] = fc_voce_mappa($c, $id, 'child');
    $custom_order_child[$real_parent_id]++;
}

echo json_encode(['success' => true, 'map' => $mappa]);
