<?php
/**
 * ============================================================
 *  STANDOUT — NUCLEO DI SICUREZZA
 * ============================================================
 * Da includere in cima a OGNI pagina e a OGNI endpoint, subito
 * dopo bootstrap.php:
 *
 *   require_once __DIR__ . '/bootstrap.php';
 *   require_once __DIR__ . '/security_core.php';   // header + utility
 *   require_once __DIR__ . '/auth_check.php';      // oppure auth_check_api.php
 *
 * Cosa offre:
 *  - header HTTP di sicurezza + redirect a HTTPS
 *  - una connessione mysqli unica e una funzione per le query
 *    SEMPRE con prepared statement (sec_q / sec_one / sec_all)
 *  - validatori/sanificatori per ogni tipo di input
 *  - verifica CSRF per tutte le richieste che scrivono
 *  - controllo dei ruoli (RBAC) con livelli numerici
 *  - rate limiting per azione
 *  - registro delle azioni sensibili
 *
 * Nessuna funzione qui dentro si fida MAI di un controllo fatto
 * dal client.
 * ============================================================
 */

require_once __DIR__ . '/bootstrap.php';

/* Il server di Altervista gira su PHP 8.0: array_is_list() esiste solo dalla 8.1 e, mancando, faceva dare 500 a tutta la
   sincronizzazione dell'app (Call to undefined function array_is_list). Stessa regola della funzione vera. */
if (!function_exists('array_is_list')) {
    function array_is_list(array $a): bool {
        $i = 0;
        foreach ($a as $k => $_) { if ($k !== $i++) return false; }
        return true;
    }
}

/* Errori PHP: nel log del server, mai a schermo. Un avviso mostra il percorso
   delle cartelle e a volte pezzi di query (SICUREZZA.md §7). Se un giorno serve
   vederli mentre si sviluppa, in config.php basta define('STANDOUT_DEBUG', true). */
if (!defined('STANDOUT_DEBUG') || !STANDOUT_DEBUG) {
    ini_set('display_errors', '0');
    ini_set('display_startup_errors', '0');
    ini_set('log_errors', '1');
}

/* ============================================================
   1. HEADER DI SICUREZZA  +  HTTPS OBBLIGATORIO
   ============================================================ */

function sec_is_https(): bool {
    if (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off') return true;
    if (!empty($_SERVER['HTTP_X_FORWARDED_PROTO']) && strtolower((string)$_SERVER['HTTP_X_FORWARDED_PROTO']) === 'https') return true;
    if (!empty($_SERVER['REQUEST_SCHEME']) && strtolower((string)$_SERVER['REQUEST_SCHEME']) === 'https') return true;
    return false;
}

function sec_is_local(): bool {
    $host = strtolower((string)($_SERVER['HTTP_HOST'] ?? ''));
    return $host === 'localhost' || strpos($host, 'localhost:') === 0
        || strpos($host, '127.0.0.1') === 0 || strpos($host, '192.168.') === 0;
}

/** Chiamata automaticamente al primo include: forza https e manda gli header. */
/* Il "nonce" della Content-Security-Policy: un codice casuale nuovo a ogni
   richiesta. La CSP dice al browser "esegui solo gli <script> e applica solo gli
   <style> che portano questo codice"; chi riesce a infilare un suo <script> nella
   pagina non lo conosce e il browser lo rifiuta. Va scritto a mano nei template:
       <script nonce="<?php echo sec_nonce(); ?>">
   NON si puo' aggiungere "da fuori" a tutta la pagina con un filtro d'uscita:
   metterebbe il codice anche sugli script dell'attaccante e non servirebbe a niente. */
function sec_nonce(): string {
    static $n = null;
    if ($n === null) $n = rtrim(strtr(base64_encode(random_bytes(16)), '+/', '-_'), '=');
    return $n;
}

/* Cartella degli asset (con la barra finale), per le poche pagine di servizio che
   non passano da pwa_head_html(). */
function sec_base_assets(): string {
    $base = defined('PWA_BASE') ? (string)PWA_BASE : '/';
    return $base . '_assets/js/';
}

function sec_boot_headers(): void {
    static $done = false;
    if ($done) return;
    $done = true;

    // se la pagina ha già iniziato a stampare (include a metà file) non
    // possiamo più toccare gli header: usciamo senza fare danni
    if (headers_sent()) return;

    // HTTPS su ogni pagina (in locale non forziamo, altrimenti non si sviluppa)
    if (!sec_is_https() && !sec_is_local()) {
        /* Il nome del sito NON si prende da HTTP_HOST: quell'intestazione la sceglie
           chi manda la richiesta, e un link con un Host falso farebbe rimbalzare
           l'utente su un sito altrui (host header injection). SERVER_NAME lo fissa
           il server; STANDOUT_HOST in config.php, se esiste, vince su tutto. */
        $nome = defined('STANDOUT_HOST') ? (string)STANDOUT_HOST : (string)($_SERVER['SERVER_NAME'] ?? '');
        if (!preg_match('/^[A-Za-z0-9.-]+$/', $nome)) { http_response_code(400); exit; }
        $url = 'https://' . $nome . ($_SERVER['REQUEST_URI'] ?? '/');
        header('Location: ' . $url, true, 301);
        exit;
    }

    header_remove('X-Powered-By');
    if (sec_is_https()) {
        header('Strict-Transport-Security: max-age=31536000; includeSubDomains; preload');
    }
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    /* geolocation=(self): la posizione la chiede solo il meteo del planner
       (03_meteo.js), e solo dopo un tocco su "Meteo". Con geolocation=() il
       browser la rifiutava sempre, e accendere il meteo finiva ogni volta
       nella richiesta di scrivere il posto a mano. Siti esterni e iframe
       restano esclusi. */
    header('Permissions-Policy: geolocation=(self), microphone=(self), camera=(), payment=(), usb=()');
    header('Cross-Origin-Opener-Policy: same-origin');
    header('X-Permitted-Cross-Domain-Policies: none');

    // Content Security Policy.
    // Script e stili inline SOLO se portano il nonce di questa richiesta (sec_nonce):
    // un <script> infilato da un attaccante non lo ha e il browser lo rifiuta.
    // Gli attributi onclick="..." non esistono piu': si scrive data-on-click="..." e
    // li esegue public/_assets/js/standout_events.js (che non usa eval). Per questo
    // script-src-attr e' 'none': anche se un onclick ricomparisse, non partirebbe.
    // style="" negli attributi resta ammesso (style-src-attr): puo' cambiare
    // l'aspetto ma non eseguire codice, e sono ~600 in tutto il sito.
    $nonce = sec_nonce();
    $csp = "default-src 'self'; "
         . "base-uri 'self'; "
         . "object-src 'none'; "
         . "frame-ancestors 'self'; "
         . "form-action 'self'; "
         /* Riquadri: la mappa incorporata di Google (nel popup dell'evento del
            planner) e le nostre stesse pagine. Senza questa riga valeva il
            default-src 'self' e il browser rifiutava la mappa mostrando un
            riquadro grigio ("This content is blocked"). L'elenco resta corto
            apposta: ogni voce di terze parti qui e' un sito a cui si permette
            di disegnare dentro le nostre pagine.

            'self' serve perche' una direttiva frame-src SOSTITUISCE il
            default-src, non lo integra: elencando solo google.com si era tolto
            al sito il permesso di incorniciare SE STESSO, e il popup di
            modifica della flashcard (fc_edit_popup.js, che apre
            modifica_immagine_fc.php in un iframe) finiva nello stesso riquadro
            grigio descritto qui sopra. Non e' un allentamento: frame-ancestors
            'self' qui sotto continua a impedire che siano ALTRI a incorniciare
            noi, che e' la difesa dal clickjacking. */
         . "frame-src 'self' https://www.google.com; "
         . "img-src 'self' data: blob: https:; "
         . "font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net; "         
         . "style-src 'self' 'nonce-" . $nonce . "' https://fonts.googleapis.com; "
         . "style-src-attr 'unsafe-inline'; "
         . "script-src 'self' 'nonce-" . $nonce . "' https://cdn.jsdelivr.net; "
         . "script-src-attr 'none'; "
         . "connect-src 'self' https://www.googleapis.com https://oauth2.googleapis.com";
    header('Content-Security-Policy: ' . $csp);
}
sec_boot_headers();

/* ============================================================
   2. DATABASE: connessione unica + prepared statement sempre
   ============================================================ */

function sec_db(): mysqli {
    static $conn = null;
    if ($conn instanceof mysqli) return $conn;

    // se la pagina ha gia' aperto la sua connessione, la riusiamo
    if (isset($GLOBALS['conn']) && $GLOBALS['conn'] instanceof mysqli) {
        $conn = $GLOBALS['conn'];
        mysqli_set_charset($conn, 'utf8mb4');
        return $conn;
    }

    mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
    try {
        $conn = mysqli_connect(DB_HOST, DB_USER, DB_PASSWORD, DB_NAME);
    } catch (Throwable $e) {
        sec_log_error('db_connect', $e->getMessage());
        sec_die_json(t('api.servizio_non_disponibile'), 503);
    }
    mysqli_set_charset($conn, 'utf8mb4');
    $GLOBALS['conn'] = $conn;
    return $conn;
}

/**
 * Esegue una query con prepared statement.
 * $types e' la stringa mysqli ('i','d','s','b'); se omessa viene dedotta.
 * Ritorna mysqli_result per le SELECT, true/false altrimenti.
 */
function sec_q(string $sql, array $params = [], ?string $types = null) {
    $conn = sec_db();
    $stmt = mysqli_prepare($conn, $sql);
    if (!$stmt) {
        sec_log_error('sql_prepare', mysqli_error($conn) . ' | ' . substr($sql, 0, 120));
        sec_die_json(t('api.errore_database'), 500);
    }
    if (!empty($params)) {
        if ($types === null) {
            $types = '';
            foreach ($params as $p) {
                if (is_int($p))         $types .= 'i';
                elseif (is_float($p))   $types .= 'd';
                else                    $types .= 's';
            }
        }
        mysqli_stmt_bind_param($stmt, $types, ...$params);
    }
    /* Registro dei cambiamenti per l'app (lib/sync.php): per le scritture sulle tabelle
       sincronizzate legge PRIMA quali righe verranno toccate. Per tutto il resto e' un nulla. */
    $sync = sync_osserva_prima($sql, $params);
    try {
        mysqli_stmt_execute($stmt);
    } catch (Throwable $e) {
        sec_log_error('sql_execute', $e->getMessage() . ' | ' . substr($sql, 0, 120));
        mysqli_stmt_close($stmt);
        /* Nell'invio dell'app (sync/push) un errore di database NON deve fermare tutto il processo: si lancia, e il
           push lo segna su QUELLA modifica (con l'errore, per il registro del telefono) mentre le altre passano. */
        if (!empty($GLOBALS['SEC_Q_LANCIA'])) {
            throw new RuntimeException(substr(preg_replace('/\s+/', ' ', $e->getMessage()), 0, 160) . ' | ' . substr(trim(preg_replace('/\s+/', ' ', $sql)), 0, 100), 0, $e);
        }
        sec_die_json(t('api.errore_database'), 500);
    }
    $isSelect = stripos(ltrim($sql), 'SELECT') === 0 || stripos(ltrim($sql), 'SHOW') === 0;
    if ($isSelect) {
        $res = mysqli_stmt_get_result($stmt);
        $rows = [];
        if ($res) { while ($r = mysqli_fetch_assoc($res)) $rows[] = $r; }
        mysqli_stmt_close($stmt);
        return $rows;
    }
    $GLOBALS['SEC_LAST_INSERT_ID'] = mysqli_insert_id($conn);
    $GLOBALS['SEC_LAST_AFFECTED']  = mysqli_stmt_affected_rows($stmt);
    mysqli_stmt_close($stmt);
    if ($sync !== null) sync_osserva_dopo($sync, (int)$GLOBALS['SEC_LAST_AFFECTED'], (int)$GLOBALS['SEC_LAST_INSERT_ID']);
    return true;
}

/** Prima riga di una SELECT, oppure null. */
function sec_one(string $sql, array $params = [], ?string $types = null): ?array {
    $rows = sec_q($sql, $params, $types);
    return is_array($rows) && !empty($rows) ? $rows[0] : null;
}

/** Tutte le righe di una SELECT. */
function sec_all(string $sql, array $params = [], ?string $types = null): array {
    $rows = sec_q($sql, $params, $types);
    return is_array($rows) ? $rows : [];
}

function sec_insert_id(): int   { return (int)($GLOBALS['SEC_LAST_INSERT_ID'] ?? 0); }
function sec_affected(): int    { return (int)($GLOBALS['SEC_LAST_AFFECTED'] ?? 0); }

/* ============================================================
   3. RISPOSTE JSON
   ============================================================ */

function sec_json($payload, int $code = 200): void {
    if (!headers_sent()) {
        http_response_code($code);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store, private');
    }
    // Un solo byte non valido (dati vecchi scritti con un'altra codifica) non deve svuotare la risposta intera:
    // senza queste opzioni json_encode() restituisce false e l'app riceve un corpo vuoto (la sincronizzazione si ferma).
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE | JSON_PARTIAL_OUTPUT_ON_ERROR);
    exit;
}

function sec_die_json(string $message, int $code = 400, string $error = 'error'): void {
    sec_json(['ok' => false, 'error' => $error, 'message' => $message], $code);
}

/* ============================================================
   4. LETTURA DELL'INPUT
   ============================================================ */

/** Corpo della richiesta: JSON oppure form. Ritorna sempre un array. */
function sec_body(): array {
    static $body = null;
    if ($body !== null) return $body;

    $raw = file_get_contents('php://input');
    $body = [];
    if ($raw !== '' && $raw !== false) {
        $decoded = json_decode($raw, true);
        if (is_array($decoded)) $body = $decoded;
    }
    if (empty($body) && !empty($_POST)) $body = $_POST;
    return $body;
}

function sec_in(string $key, $default = null) {
    $body = sec_body();
    if (array_key_exists($key, $body)) return $body[$key];
    if (isset($_GET[$key])) return $_GET[$key];
    return $default;
}

/* ============================================================
   5. VALIDATORI  (mai fidarsi del client)
   ============================================================ */

/** Testo su una riga: toglie tag, caratteri di controllo, taglia la lunghezza. */
function sec_str($value, int $max = 255, string $fallback = ''): string {
    if (is_array($value) || is_object($value)) return $fallback;
    $s = (string)$value;
    $s = str_replace(["\r\n", "\r"], "\n", $s);
    $s = str_replace("\n", ' ', $s);
    $s = preg_replace('/[\x00-\x1F\x7F]/u', '', $s);
    /* Stesso difetto corretto poco sopra in sec_text(), e per lo stesso
       motivo: strip_tags() su un '<' senza '>' di chiusura non toglie quel
       carattere, elimina tutto cio' che segue fino alla fine della
       stringa. Qui il rischio e' lo stesso su nomi e titoli brevi — una
       materia chiamata "Grafi (n<m)" sarebbe sparita a meta'. sec_h() in
       uscita scappa gia' correttamente '<'/'>', quindi qui non serviva. */
    $s = trim($s);
    if ($s === '') return $fallback;
    return mb_substr($s, 0, $max, 'UTF-8');
}

/** Testo multiriga (note, diario): conserva gli a capo, niente tag. */
function sec_text($value, int $max = 8000, string $fallback = ''): string {
    if (is_array($value) || is_object($value)) return $fallback;
    $s = (string)$value;
    $s = str_replace(["\r\n", "\r"], "\n", $s);
    $s = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $s);
    /* CORREZIONE — bug grave, dati persi in silenzio.
       C'era qui strip_tags($s). Il suo scopo era ragionevole (un livello in
       piu' di difesa, oltre a sec_h() usato ovunque in uscita), ma
       strip_tags() ha un difetto notissimo di PHP: se trova un '<' senza
       una '>' di chiusura corrispondente, non toglie solo quel carattere —
       tratta TUTTO cio' che segue come se fosse ancora dentro un tag
       aperto, e lo elimina fino alla FINE della stringa. Un testo con
       "n<m" (una disuguaglianza matematica, non un tag) perdeva cosi'
       tutto quello che veniva dopo, senza nessun errore: pareva un
       salvataggio riuscito, e in un campo lungo il taglio poteva passare
       inosservato per righe intere.
       Il contenuto che passa da sec_text() — testo semplice, o il
       documento JSON delle flashcard — non viene mai stampato cosi' com'e':
       ogni punto di uscita di questo progetto usa sec_h() per l'HTML o
       fcdEscape() (in fc_parser.js) per il documento delle carte, ed
       entrambi scappano '<'/'>'/'&'/'"' correttamente. strip_tags() qui non
       aggiungeva percio' nessuna protezione reale — solo il rischio di
       perdere dati per un carattere del tutto legittimo. */
    $s = preg_replace("/\n{4,}/", "\n\n\n", $s);
    return mb_substr(trim($s), 0, $max, 'UTF-8');
}

function sec_int($value, int $min = PHP_INT_MIN, int $max = PHP_INT_MAX, int $fallback = 0): int {
    if (is_array($value) || is_object($value)) return $fallback;
    if (!is_numeric($value)) return $fallback;
    $n = (int)$value;
    if ($n < $min) return $min;
    if ($n > $max) return $max;
    return $n;
}

function sec_float($value, float $min, float $max, float $fallback = 0.0): float {
    if (!is_numeric($value)) return $fallback;
    $n = (float)$value;
    return $n < $min ? $min : ($n > $max ? $max : $n);
}

function sec_bool($value): bool {
    if (is_bool($value)) return $value;
    $s = strtolower(trim((string)$value));
    return in_array($s, ['1', 'true', 'yes', 'on', 'si'], true);
}

function sec_enum($value, array $allowed, string $fallback): string {
    $s = is_string($value) || is_numeric($value) ? trim((string)$value) : '';
    return in_array($s, $allowed, true) ? $s : $fallback;
}

/** Data YYYY-MM-DD realmente esistente. */
function sec_date($value, ?string $fallback = null): ?string {
    $s = trim((string)$value);
    if (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $s, $m)) {
        if (checkdate((int)$m[2], (int)$m[3], (int)$m[1])) return $s;
    }
    return $fallback;
}

/** Orario HH:MM (o HH:MM:SS) normalizzato a HH:MM:SS. */
function sec_time($value, ?string $fallback = null): ?string {
    $s = trim((string)$value);
    if (preg_match('/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/', $s, $m)) {
        return $m[1] . ':' . $m[2] . ':' . (isset($m[3]) && $m[3] !== '' ? $m[3] : '00');
    }
    return $fallback;
}

/** Colore esadecimale #RRGGBB. */
function sec_color($value, string $fallback = '#C8DAD3'): string {
    $s = strtoupper(trim((string)$value));
    if (preg_match('/^#[0-9A-F]{3}$/', $s)) {
        return '#' . $s[1] . $s[1] . $s[2] . $s[2] . $s[3] . $s[3];
    }
    return preg_match('/^#[0-9A-F]{6}$/', $s) ? $s : $fallback;
}

/** Email valida e normalizzata, oppure null. */
function sec_email($value): ?string {
    $s = trim((string)$value);
    $s = filter_var($s, FILTER_VALIDATE_EMAIL);
    return $s === false ? null : mb_strtolower($s, 'UTF-8');
}

/** Escape per l'output HTML. Da usare SEMPRE quando si stampa un dato utente. */
function sec_h($value): string {
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** Chiave di ricerca normalizzata (minuscola, accenti tenuti, spazi compressi). */
function sec_key($value, int $max = 60): string {
    $s = sec_str($value, $max);
    $s = mb_strtolower($s, 'UTF-8');
    return preg_replace('/\s+/u', ' ', $s);
}

/* ------------------------------------------------------------
   Upload di file: nessuna fiducia nell'estensione dichiarata
   ------------------------------------------------------------ */
/**
 * Valida un file caricato. $allowed e' una mappa mime => estensione.
 * Ritorna ['ok'=>true,'ext'=>..,'mime'=>..,'tmp'=>..] oppure ['ok'=>false,'message'=>..].
 */
function sec_file(array $file, array $allowed = null, int $maxBytes = 5242880): array {
    if ($allowed === null) {
        $allowed = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif'];
    }
    if (!isset($file['tmp_name'], $file['error'])) return ['ok' => false, 'message' => t('api.file_non_ricevuto')];
    if ($file['error'] !== UPLOAD_ERR_OK)          return ['ok' => false, 'message' => t('api.caricamento_non_riuscito')];
    if (!is_uploaded_file($file['tmp_name']))      return ['ok' => false, 'message' => t('api.file_non_valido')];
    if (($file['size'] ?? 0) <= 0)                 return ['ok' => false, 'message' => t('api.file_vuoto')];
    if ($file['size'] > $maxBytes) {
        return ['ok' => false, 'message' => t('api.file_supera', ['mb' => round($maxBytes / 1048576, 1)])];
    }
    $mime = null;
    if (function_exists('finfo_open')) {
        $fi = finfo_open(FILEINFO_MIME_TYPE);
        $mime = finfo_file($fi, $file['tmp_name']);
        finfo_close($fi);
    }
    if ($mime === null || !isset($allowed[$mime])) {
        return ['ok' => false, 'message' => t('api.formato_non_consentito')];
    }
    if (strpos($mime, 'image/') === 0 && @getimagesize($file['tmp_name']) === false) {
        return ['ok' => false, 'message' => t('api.immagine_non_leggibile')];
    }
    return ['ok' => true, 'ext' => $allowed[$mime], 'mime' => $mime, 'tmp' => $file['tmp_name']];
}

/** Nome file sicuro, generato dal server (mai quello del client). */
function sec_safe_filename(string $ext): string {
    return date('Ymd_His') . '_' . bin2hex(random_bytes(8)) . '.' . preg_replace('/[^a-z0-9]/', '', strtolower($ext));
}

/* ============================================================
   6. CSRF
   ============================================================ */

function sec_csrf_token(): string {
    if (session_status() === PHP_SESSION_NONE) {
        /* Richiesta con token (l'app): la sessione non e' partita apposta (vedi
           auth_core.php) e qui non deve partire per sbaglio, o l'API diventerebbe
           "a stato" e manderebbe un cookie. Un token CSRF non ha senso senza sessione. */
        if (function_exists('standout_token_intestazione') && standout_token_intestazione() !== null) return '';
        // auth_core.php avvia la sessione; qui e' solo una rete di sicurezza
        session_start();
    }
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

function sec_csrf_ok(?string $token): bool {
    if (session_status() === PHP_SESSION_NONE) return false;
    return !empty($_SESSION['csrf_token']) && is_string($token) && $token !== ''
        && hash_equals($_SESSION['csrf_token'], $token);
}

/**
 * Da chiamare in cima a OGNI endpoint che scrive.
 * Cerca il token nell'header X-CSRF-Token, poi nel corpo.
 * Controlla anche che l'origine della richiesta sia il nostro dominio.
 */
function sec_require_csrf(): void {
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    if ($method === 'GET' || $method === 'HEAD' || $method === 'OPTIONS') return;

    /* Il CSRF difende le richieste che il browser autentica DA SOLO, col cookie:
       un altro sito puo' far partire una richiesta e il browser ci attacca il
       cookie. Un token di accesso invece lo manda solo chi lo possiede, e un
       browser non lo aggiunge mai a una richiesta partita da un altro sito.
       Quindi una richiesta autenticata da un token VALIDO non ha bisogno del
       token CSRF (l'app non ha una sessione che lo contenga).
       Occhio a cosa NON basta: un'intestazione Authorization qualunque. Conta
       solo se standout_accesso_via_token() dice che il token e' stato verificato
       nel database in questa richiesta; con un Bearer finto o scaduto la risposta
       e' false e si prosegue con tutti i controlli di sempre. */
    if (function_exists('standout_accesso_via_token') && standout_accesso_via_token()) return;

    $host = strtolower((string)($_SERVER['HTTP_HOST'] ?? ''));
    $origin = $_SERVER['HTTP_ORIGIN'] ?? $_SERVER['HTTP_REFERER'] ?? '';
    if ($origin !== '') {
        $originHost = strtolower((string)parse_url($origin, PHP_URL_HOST));
        $hostOnly   = preg_replace('/:\d+$/', '', $host);
        if ($originHost !== '' && $originHost !== $hostOnly) {
            sec_audit('csrf_origin', 'denied', $originHost);
            sec_die_json(t('api.origine_non_riconosciuta'), 403, 'origin');
        }
    }

    $token = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? null;
    if (!$token) {
        $body = sec_body();
        $token = $body['csrf_token'] ?? ($_POST['csrf_token'] ?? null);
    }
    if (!sec_csrf_ok(is_string($token) ? $token : null)) {
        sec_audit('csrf_token', 'denied', null);
        /* Se è una normale navigazione (un modulo inviato, non una chiamata in
           background) l'utente si ritroverebbe JSON grezzo a schermo intero:
           meglio una paginetta leggibile con il tasto per tornare indietro. */
        $accept = (string)($_SERVER['HTTP_ACCEPT'] ?? '');
        $isAjax = !empty($_SERVER['HTTP_X_CSRF_TOKEN'])
               || !empty($_SERVER['HTTP_X_REQUESTED_WITH'])
               || strpos($accept, 'application/json') !== false
               || strpos($accept, 'text/html') === false;
        if (!$isAjax) {
            http_response_code(403);
            header('Content-Type: text/html; charset=utf-8');
            $h = function (string $k): string { return htmlspecialchars(t($k), ENT_QUOTES, 'UTF-8'); };
            echo '<!DOCTYPE html><html lang="' . standout_lingua() . '"><head><meta charset="utf-8">'
               . '<meta name="viewport" content="width=device-width,initial-scale=1">'
               . '<title>' . $h('api.csrf_titolo') . '</title><style nonce="' . sec_nonce() . '">'
               . 'body{margin:0;min-height:100vh;display:grid;place-items:center;background:#FBF9F6;'
               . 'color:#4C463F;font-family:system-ui,-apple-system,sans-serif;padding:28px;text-align:center}'
               . 'h1{font-weight:500;font-size:22px;margin:0 0 10px}p{color:#8A8177;margin:0 0 22px;line-height:1.5}'
               . 'a{display:inline-block;padding:12px 22px;border-radius:14px;background:#A9C3AE;color:#FFFDFA;'
               . 'text-decoration:none;font-size:15px}</style></head><body><div>'
               . '<h1>' . $h('api.csrf_titolo') . '</h1>'
               . '<p>' . $h('api.csrf_testo_1') . '<br>' . $h('api.csrf_testo_2') . '</p>'
               . '<a href="#" data-on-click="history.back(); return false">' . $h('api.torna_indietro') . '</a>'
               . '</div><script src="' . sec_base_assets() . 'standout_events.js"></script></body></html>';
            exit;
        }
        sec_die_json(t('api.sessione_scaduta'), 403, 'csrf');
    }
}

/* ============================================================
   7. RUOLI (RBAC)
   ============================================================ */

function sec_user_level(?int $userId = null): int {
    static $cache = [];
    if ($userId === null) {
        $userId = (int)($_SESSION['user_id'] ?? 0);
    }
    if ($userId <= 0) return -1;
    if (isset($cache[$userId])) return $cache[$userId];

    $row = sec_one("SELECT role_level FROM user_roles WHERE user_id = ?", [$userId], 'i');
    if (!$row) {
        sec_q("INSERT IGNORE INTO user_roles (user_id, role_level) VALUES (?, 0)", [$userId], 'i');
        $cache[$userId] = 0;
        return 0;
    }
    $cache[$userId] = (int)$row['role_level'];
    return $cache[$userId];
}

function sec_can(int $minLevel, ?int $userId = null): bool {
    return sec_user_level($userId) >= $minLevel;
}

/** Blocca la richiesta se l'utente non ha il livello richiesto. */
function sec_require_level(int $minLevel, bool $isApi = true): void {
    if (sec_can($minLevel)) return;
    sec_audit('rbac', 'denied', 'richiesto livello ' . $minLevel);
    if ($isApi) sec_die_json(t('api.non_hai_permessi'), 403, 'forbidden');
    http_response_code(403);
    echo t('api.accesso_non_consentito');
    exit;
}

/**
 * Controllo di proprieta: la riga appartiene davvero all'utente?
 * Da usare SEMPRE prima di modificare o cancellare qualcosa.
 */
function sec_owns(string $table, int $id, int $userId, string $idColumn = 'id'): bool {
    if ($id <= 0 || $userId <= 0) return false;
    if (!preg_match('/^[a-z_][a-z0-9_]*$/', $table) || !preg_match('/^[a-z_][a-z0-9_]*$/', $idColumn)) return false;
    $row = sec_one("SELECT 1 AS ok FROM `$table` WHERE `$idColumn` = ? AND user_id = ? LIMIT 1", [$id, $userId], 'ii');
    return $row !== null;
}

/* ============================================================
   8. RATE LIMITING
   ============================================================ */

function sec_ip(): string {
    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    return filter_var($ip, FILTER_VALIDATE_IP) ? $ip : '0.0.0.0';
}

/**
 * true se la richiesta puo' proseguire, false se ha superato il limite.
 * Esempio: sec_rate_limit('planner_write', $userId, 240, 60)
 */
function sec_rate_limit(string $action, $subject, int $max, int $seconds): bool {
    $bucket = mb_substr($action . ':' . $subject, 0, 80);
    $ip = sec_ip();

    // pulizia occasionale delle righe vecchie
    if (random_int(1, 40) === 1) {
        sec_q("DELETE FROM rate_limits WHERE created_at < (NOW() - INTERVAL 1 DAY)");
    }
    /* Le scadenze promesse nell'informativa privacy (lib/legale/privacy_*.php):
       tentativi di accesso 30 giorni, registro di sicurezza 12 mesi. WHY qui:
       questa funzione gira a ogni scrittura, quindi la pulizia avviene senza
       un cron (su Altervista gratuito non c'e'); una volta ogni ~2000 chiamate basta. */
    if (random_int(1, 2000) === 1) {
        sec_q("DELETE FROM login_attempts WHERE attempted_at < (NOW() - INTERVAL 30 DAY)");
        sec_q("DELETE FROM security_audit_log WHERE created_at < (NOW() - INTERVAL 12 MONTH)");
    }
    $row = sec_one(
        "SELECT COUNT(*) AS c FROM rate_limits WHERE bucket = ? AND created_at > (NOW() - INTERVAL ? SECOND)",
        [$bucket, $seconds], 'si'
    );
    if ($row && (int)$row['c'] >= $max) return false;

    sec_q("INSERT INTO rate_limits (bucket, ip_address) VALUES (?, ?)", [$bucket, $ip], 'ss');
    return true;
}

/** Come sopra, ma interrompe subito la richiesta se il limite e' superato. */
function sec_require_rate(string $action, $subject, int $max, int $seconds): void {
    if (sec_rate_limit($action, $subject, $max, $seconds)) return;
    sec_audit($action, 'denied', 'rate limit');
    sec_die_json(t('api.troppe_richieste'), 429, 'rate_limit');
}

/* ============================================================
   9. REGISTRO
   ============================================================ */

function sec_audit(string $action, string $outcome = 'ok', ?string $detail = null): void {
    $userId = isset($_SESSION['user_id']) ? (int)$_SESSION['user_id'] : null;
    $ua = mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255);
    @sec_q(
        "INSERT INTO security_audit_log (user_id, action, outcome, detail, ip_address, user_agent)
         VALUES (?, ?, ?, ?, ?, ?)",
        [$userId, mb_substr($action, 0, 60), $outcome, $detail !== null ? mb_substr($detail, 0, 255) : null, sec_ip(), $ua]
    );
}

/** Errore tecnico: nel log del server, mai a schermo. */
function sec_log_error(string $where, string $message): void {
    error_log('[standout:' . $where . '] ' . $message);
}

/* ============================================================
   10. Scorciatoia per gli endpoint che scrivono
   ============================================================ */

/**
 * Indirizzo di Gemini SENZA la chiave, e intestazioni con la chiave.
 *
 * In config.php GEMINI_API_URL e' scritto col "?key=..." in coda (cosi' e' sempre
 * stato). Gli indirizzi finiscono nei log dei server: la chiave si toglie qui e
 * viaggia nell'intestazione x-goog-api-key, che Google accetta uguale. Cosi'
 * config.php non va toccato.
 */
function sec_gemini_url(string $url): string {
    return preg_replace('/[?&]key=[^&]*/', '', $url);
}
function sec_gemini_intestazioni(string $chiave = ''): array {
    return ['Content-Type: application/json', 'x-goog-api-key: ' . ($chiave !== '' ? $chiave : GEMINI_API_KEY)];
}

/* ----------------------------------------------------------------------------
   PRIMA LA CHIAVE GRATUITA, POI QUELLA A PAGAMENTO (20/12/2026, chiesto da Nico)

   Il progetto Google con la fatturazione e' a pagamento per ogni chiamata, il
   piano gratuito vale solo per un progetto SENZA fatturazione. Con due chiavi
   (GEMINI_API_KEY_FREE di un progetto senza fatturazione, GEMINI_API_KEY di
   quello con il credito) si prova prima la gratuita; quando Google la rifiuta
   per i limiti (429), per un modello che gratis non c'e' (429 con limite 0, 404),
   perche' la chiave non va (401/403) o la richiesta non le piace (400), la
   stessa richiesta parte subito con
   quella a pagamento. Chi usa poco l'IA non paga niente.

   Per non sprecare un giro ogni volta, il rifiuto si ricorda per modello in
   ai_perf_stats (mode 'gf_<modello>'): fino alla mezzanotte del Pacifico se era
   il limite del giorno (e' li' che Google lo azzera: le 9 in Italia), per un
   minuto se era quello al minuto.
   ---------------------------------------------------------------------------- */

/** Il nome corto del modello dall'indirizzo («flash», «flash-lite», «flash-image»...). */
function sec_gemini_modello(string $url): string {
    $m = preg_match('#/models/([^:/]+):#', $url, $x) ? $x[1] : 'altro';
    return substr('gf_' . preg_replace('/^gemini-[0-9.]+-/', '', $m), 0, 20);
}

/** La chiave gratuita, se c'e' e se per questo modello non e' stata appena rifiutata. */
function sec_gemini_chiave_gratis(string $url): string {
    $k = defined('GEMINI_API_KEY_FREE') ? trim((string)GEMINI_API_KEY_FREE) : '';
    if ($k === '' || $k === 'YOUR_FREE_GEMINI_API_KEY') return '';
    try {
        $r = sec_one("SELECT avg_duration_ms AS giorno, last_measured_at AS quando FROM ai_perf_stats WHERE mode = ?",
                     [sec_gemini_modello($url)], 's');
    } catch (Throwable $e) {
        $r = null;
    }
    if (!$r || !$r['quando']) return $k;
    $quando = strtotime((string)$r['quando']);
    if ((int)$r['giorno'] === 1) {
        $pacifico = new DateTime('today', new DateTimeZone('America/Los_Angeles'));
        return $quando < $pacifico->getTimestamp() ? $k : '';
    }
    return $quando < time() - 60 ? $k : '';
}

/** Ricorda che la chiave gratuita per questo modello e' finita (del giorno o del minuto). */
function sec_gemini_segna_gratis(string $url, int $http, $risposta): void {
    $msg = is_string($risposta) ? $risposta : '';
    // al minuto solo se Google lo dice; il resto (giorno, limite 0, chiave rifiutata) vale fino all'azzeramento
    $giorno = ($http === 429 && preg_match('/PerMinute/i', $msg) && !preg_match('/PerDay|limit: 0\b/i', $msg)) ? 0 : 1;
    try {
        sec_q("INSERT INTO ai_perf_stats (mode, avg_duration_ms, samples, last_duration_ms, last_measured_at)
               VALUES (?, ?, 1, ?, NOW())
               ON DUPLICATE KEY UPDATE avg_duration_ms = VALUES(avg_duration_ms), samples = samples + 1,
                                       last_duration_ms = VALUES(last_duration_ms), last_measured_at = NOW()",
              [sec_gemini_modello($url), $giorno, $http], 'sii');
    } catch (Throwable $e) {
        /* e' un aiuto: se non si scrive, si riprova la gratuita la volta dopo */
    }
}

/* IL MODELLO DELLA CHIAVE GRATUITA (20/12/2026). Un progetto NUOVO non puo' piu'
   usare gemini-2.5-flash («no longer available to new users», 404): Google indica
   gemini-3.5-flash-lite, che e' il sostituto di 2.5 Flash. Con la chiave gratuita
   i modelli di testo si chiamano quindi col modello di GEMINI_MODEL_FREE (di serie
   gemini-3.5-flash-lite); quelli delle immagini restano i loro (gratis non ci sono:
   si passa subito alla chiave a pagamento). I Gemini 3 non vogliono thinkingBudget
   ma thinkingLevel: 0 diventa 'minimal', un budget piccolo 'low', il resto 'medium'. */
function sec_gemini_modello_gratis(): string {
    return defined('GEMINI_MODEL_FREE') && trim((string)GEMINI_MODEL_FREE) !== '' ? trim((string)GEMINI_MODEL_FREE) : 'gemini-3.5-flash-lite';
}
/** [indirizzo, corpo] per la chiave gratuita. */
function sec_gemini_per_gratis(string $url, string $corpo): array {
    if (!preg_match('#/models/([^:/]+):#', $url, $x) || strpos($x[1], 'image') !== false) return [$url, $corpo];
    $nuovo = sec_gemini_modello_gratis();
    $url = str_replace('/models/' . $x[1] . ':', '/models/' . $nuovo . ':', $url);
    if (!preg_match('/^gemini-[3-9]/', $nuovo)) return [$url, $corpo];
    $j = json_decode($corpo);   // oggetti, non array: {} resta {}
    if (is_object($j) && isset($j->generationConfig->thinkingConfig->thinkingBudget)) {
        $b = (int)$j->generationConfig->thinkingConfig->thinkingBudget;
        unset($j->generationConfig->thinkingConfig->thinkingBudget);
        $j->generationConfig->thinkingConfig->thinkingLevel = $b <= 0 ? 'minimal' : ($b <= 2048 ? 'low' : 'medium');
        $corpo = json_encode($j, JSON_UNESCAPED_UNICODE);
    }
    return [$url, $corpo];
}

/**
 * Una chiamata a Gemini, prima con la chiave gratuita e poi, se Google la
 * rifiuta per i limiti, con quella a pagamento.
 *
 * @param array $curl opzioni curl in piu' (timeout, user agent...)
 * @return array{risposta:string|false, http:int, errno:int, err:string, ms:int, chiave:string}
 *   chiave = 'gratis' | 'pagamento'
 */
function sec_gemini_post(string $url, string $corpo, array $curl = []): array {
    $url = sec_gemini_url($url);
    $prove = [];
    $gratis = sec_gemini_chiave_gratis($url);
    if ($gratis !== '') $prove['gratis'] = $gratis;
    $prove['pagamento'] = GEMINI_API_KEY;
    $esito = null;
    foreach ($prove as $nome => $chiave) {
        [$dove, $testo] = $nome === 'gratis' ? sec_gemini_per_gratis($url, $corpo) : [$url, $corpo];
        $ch = curl_init($dove);
        curl_setopt_array($ch, $curl + [
            CURLOPT_POST => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 60,
            CURLOPT_CONNECTTIMEOUT => 10,
        ]);
        curl_setopt($ch, CURLOPT_POSTFIELDS, $testo);
        curl_setopt($ch, CURLOPT_HTTPHEADER, array_merge(sec_gemini_intestazioni($chiave), ['Expect:']));
        $t0 = microtime(true);
        $r = curl_exec($ch);
        $esito = [
            'risposta' => $r,
            'http' => (int)curl_getinfo($ch, CURLINFO_HTTP_CODE),
            'errno' => curl_errno($ch),
            'err' => curl_error($ch),
            'ms' => (int)round((microtime(true) - $t0) * 1000),
            'chiave' => $nome,
        ];
        curl_close($ch);
        if ($nome === 'gratis' && $esito['errno'] === 0 && in_array($esito['http'], [400, 401, 402, 403, 404, 429], true)) {
            sec_gemini_segna_gratis($url, $esito['http'], $r);
            sec_log_error('gemini_gratis', "chiave gratuita rifiutata http={$esito['http']}: si passa a quella a pagamento");
            continue;
        }
        break;
    }
    return $esito;
}

/**
 * Un'azione che cambia qualcosa si accetta solo con POST.
 *
 * Perché: sec_require_csrf() lascia passare GET, HEAD e OPTIONS senza token,
 * ed è giusto per le letture. Ma molti endpoint leggono i parametri con
 * sec_in(), che guarda anche la query string: un link come
 *   todo_api.php?ajax=delete&id=5
 * aperto da un altro sito si porta dietro il cookie di sessione (SameSite=Lax
 * lo permette per le navigazioni) e cancellerebbe senza che nessuno controlli
 * il token. Qui l'elenco è quello delle sole LETTURE: tutto il resto, anche
 * un'azione aggiunta domani e dimenticata, è POST per forza.
 *
 *   sec_solo_post_se_scrive($ajax, ['list', 'summary']);
 */
function sec_solo_post_se_scrive(string $azione, array $solaLettura = []): void {
    $metodo = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    /* Azione vuota = caricamento normale della pagina, non c'è niente da scrivere. */
    if ($metodo === 'POST' || $azione === '' || in_array($azione, $solaLettura, true)) return;
    if (!headers_sent()) header('Allow: POST');
    sec_audit('metodo_non_consentito', 'denied', $azione);
    sec_die_json(t('api.metodo_non_consentito'), 405, 'method');
}

/**
 * Una riga sola in cima a ogni endpoint di scrittura:
 *   sec_guard_write($current_user_id, 'planner');
 * Verifica CSRF, origine, livello minimo e rate limit.
 */
function sec_guard_write(int $userId, string $action, int $minLevel = 0, int $max = 300, int $seconds = 60): void {
    sec_require_csrf();
    if ($minLevel > 0) sec_require_level($minLevel);
    sec_require_rate($action . '_write', $userId, $max, $seconds);
}

/* Registro dei cambiamenti per l'app: il gancio che sec_q() richiama (lib/sync.php) */
require_once __DIR__ . '/sync.php';
