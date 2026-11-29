-- =====================================================================
-- Il Mercato: mazzi di flashcard e appunti (PDF) che si condividono, e un giorno si vendono
-- (docs/STANDOUT_PROGETTO.md §14.4 e §14.4.10)
--
-- Le regole di fondo, scritte qui perche' lo schema le porta:
--   - si offre un'EDIZIONE CONGELATA (market_versions): alla pubblicazione il mazzo dell'autore viene copiato in un
--     mazzo bloccato (is_locked = 1, user_id = 0) che nessuno puo' modificare. L'autore continua sul suo mazzo e,
--     quando vuole, pubblica la versione successiva;
--   - chi OTTIENE un mazzo ne riceve una copia sua, con id nuovi, che ricorda da dove viene
--     (source_listing_id, source_version): copia con genealogia;
--   - i file (immagini, audio) NON si copiano: le copie nominano gli stessi file, e lib/fc/fc_files.php
--     li cancella solo quando nessuna carta di nessun utente li nomina piu' (anche il mazzo congelato conta);
--   - il prezzo c'e' gia' (price_cents, currency) ma oggi e' sempre 0: i pagamenti si accenderanno senza migrazioni.
--     Le colonne del pagamento (payment_status, external_tx_id, immediate_consent_at) restano vuote per ora.
--
-- Si puo' rilanciare senza danni. Da eseguire in phpMyAdmin (scheda SQL).
-- =====================================================================

CREATE TABLE IF NOT EXISTS `market_listings` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` CHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'Il codice del link pubblico: /market/d/{code}',
  `user_id` INT NOT NULL COMMENT 'L''autore',
  `kind` ENUM('deck','notes') NOT NULL DEFAULT 'deck' COMMENT 'deck = mazzo di flashcard, notes = appunti in PDF',
  `deck_type` ENUM('study','vocab') NULL DEFAULT NULL COMMENT 'Solo per i mazzi: studio o vocabolario',
  `source_deck_id` INT UNSIGNED NULL DEFAULT NULL COMMENT 'Il mazzo privato dell''autore da cui nasce l''annuncio',
  `title` VARCHAR(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` TEXT COLLATE utf8mb4_unicode_ci NULL,
  `tags` VARCHAR(300) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT 'Parole chiave separate da virgole',
  `subject` VARCHAR(60) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT 'La materia (testo libero, per i filtri)',
  `school` ENUM('','university','high_school','other') NOT NULL DEFAULT '' COMMENT 'Per chi e'' pensato',
  `known_lang` VARCHAR(10) NULL DEFAULT NULL COMMENT 'Mazzi di vocabolario: la lingua da cui si parte (dal corso)',
  `learn_lang` VARCHAR(10) NULL DEFAULT NULL COMMENT 'Mazzi di vocabolario: la lingua che si impara (dal corso)',
  `price_cents` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Oggi sempre 0: in futuro il prezzo',
  `currency` CHAR(3) NOT NULL DEFAULT 'EUR',
  `status` ENUM('draft','published','withdrawn','removed') NOT NULL DEFAULT 'draft' COMMENT 'removed = tolto dalla moderazione',
  `removed_reason` VARCHAR(300) NULL DEFAULT NULL,
  `author_name` VARCHAR(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT 'Il nome che si mostra; vuoto = anonimo',
  `with_media` TINYINT(1) NOT NULL DEFAULT 1 COMMENT '1 = la versione pubblicata porta immagini e audio',
  `cover_image` VARCHAR(255) NULL DEFAULT NULL COMMENT 'La copertina: un''immagine del mazzo (nome del file)',
  `cover_folder` VARCHAR(30) NULL DEFAULT NULL COMMENT 'In quale cartella di media/ sta la copertina',
  `preview_images` TEXT NULL COMMENT 'Appunti: le prime pagine come immagini (JSON di nomi in media/market_previews/)',
  `color` VARCHAR(20) NOT NULL DEFAULT '#5856D6' COMMENT 'Il colore della copertina disegnata',
  `icon` VARCHAR(24) NULL DEFAULT NULL COMMENT 'L''icona della copertina disegnata (chiave di fc_icone.php)',
  `version` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'L''ultima versione pubblicata (0 = mai)',
  `cards_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `decks_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `media_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `pages_count` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Appunti: le pagine del PDF',
  `file_size` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Appunti: il peso del PDF in byte',
  `gets_count` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Quante persone l''hanno ottenuto',
  `rating_sum` INT UNSIGNED NOT NULL DEFAULT 0,
  `rating_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `published_at` DATETIME NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_market_code` (`code`),
  KEY `idx_market_user` (`user_id`),
  KEY `idx_market_status` (`status`, `published_at`),
  FULLTEXT KEY `ft_market` (`title`, `description`, `tags`, `subject`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Il Mercato: un annuncio (mazzo o appunti) e i suoi numeri';

CREATE TABLE IF NOT EXISTS `market_versions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `listing_id` INT UNSIGNED NOT NULL,
  `number` INT UNSIGNED NOT NULL COMMENT '1, 2, 3...',
  `notes` VARCHAR(500) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT 'Cosa cambia, scritto dall''autore',
  `frozen_deck_id` INT UNSIGNED NULL DEFAULT NULL COMMENT 'Il mazzo congelato (is_locked = 1, user_id = 0)',
  `file_name` VARCHAR(120) NULL DEFAULT NULL COMMENT 'Appunti: il PDF in media/market_notes/',
  `cards_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `pages_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `file_size` INT UNSIGNED NOT NULL DEFAULT 0,
  `published_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_market_version` (`listing_id`, `number`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Le edizioni congelate di un annuncio';

CREATE TABLE IF NOT EXISTS `market_purchases` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL COMMENT 'Chi ha ottenuto',
  `listing_id` INT UNSIGNED NOT NULL,
  `version_id` INT UNSIGNED NOT NULL,
  `version_number` INT UNSIGNED NOT NULL,
  `price_paid_cents` INT UNSIGNED NOT NULL DEFAULT 0,
  `currency` CHAR(3) NOT NULL DEFAULT 'EUR',
  `payment_status` ENUM('free','pending','paid','refunded') NOT NULL DEFAULT 'free',
  `external_tx_id` VARCHAR(100) NULL DEFAULT NULL COMMENT 'Il pagamento presso il fornitore (in futuro)',
  `immediate_consent_at` DATETIME NULL DEFAULT NULL COMMENT 'Consenso alla consegna immediata (in futuro, con i prezzi)',
  `deck_copy_id` INT UNSIGNED NULL DEFAULT NULL COMMENT 'Il mazzo copiato nell''account (mazzi)',
  `course_id` INT UNSIGNED NULL DEFAULT NULL COMMENT 'Il corso in cui e'' finito (vocabolario)',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_mp_user` (`user_id`, `listing_id`),
  KEY `idx_mp_listing` (`listing_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Chi ha ottenuto quale versione (oggi gratis, domani acquisti)';

CREATE TABLE IF NOT EXISTS `market_reviews` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `listing_id` INT UNSIGNED NOT NULL,
  `user_id` INT NOT NULL,
  `rating` TINYINT UNSIGNED NOT NULL COMMENT '1-5',
  `body` VARCHAR(1500) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `version_number` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Su quale versione',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_mr_one` (`listing_id`, `user_id`),
  KEY `idx_mr_listing` (`listing_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Le recensioni: una per persona per annuncio';

CREATE TABLE IF NOT EXISTS `market_reports` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `listing_id` INT UNSIGNED NOT NULL,
  `user_id` INT NOT NULL COMMENT 'Chi segnala',
  `reason` ENUM('copyright','wrong','offensive','spam','other') NOT NULL DEFAULT 'other',
  `body` VARCHAR(1000) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `status` ENUM('open','done','dismissed') NOT NULL DEFAULT 'open',
  `handled_by` INT NULL DEFAULT NULL,
  `handled_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_mrep_status` (`status`, `created_at`),
  KEY `idx_mrep_listing` (`listing_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Segnalazioni sugli annunci (diritto d''autore, errori...)';

CREATE TABLE IF NOT EXISTS `market_blocked` (
  `user_id` INT NOT NULL,
  `reason` VARCHAR(300) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `blocked_by` INT NULL DEFAULT NULL,
  `blocked_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Autori a cui la moderazione ha tolto la pubblicazione';

CREATE TABLE IF NOT EXISTS `market_saved` (
  `user_id` INT NOT NULL,
  `listing_id` INT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `listing_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Gli annunci salvati per dopo (il cuore)';

-- Le tre colonne sui mazzi (§14.4.3): da dove viene una copia, e il mazzo congelato di una versione.
SET @ok := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'fc_study_decks' AND COLUMN_NAME = 'source_listing_id');
SET @sql := IF(@ok = 0, 'ALTER TABLE `fc_study_decks` ADD COLUMN `source_listing_id` INT UNSIGNED NULL DEFAULT NULL COMMENT ''Annuncio del Mercato da cui viene questa copia'', ADD COLUMN `source_version` INT UNSIGNED NULL DEFAULT NULL COMMENT ''Versione copiata'', ADD COLUMN `is_locked` TINYINT(1) NOT NULL DEFAULT 0 COMMENT ''1 = mazzo congelato di una versione pubblicata''', 'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @ok := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'fc_vocab_decks' AND COLUMN_NAME = 'source_listing_id');
SET @sql := IF(@ok = 0, 'ALTER TABLE `fc_vocab_decks` ADD COLUMN `source_listing_id` INT UNSIGNED NULL DEFAULT NULL COMMENT ''Annuncio del Mercato da cui viene questa copia'', ADD COLUMN `source_version` INT UNSIGNED NULL DEFAULT NULL COMMENT ''Versione copiata'', ADD COLUMN `is_locked` TINYINT(1) NOT NULL DEFAULT 0 COMMENT ''1 = mazzo congelato di una versione pubblicata''', 'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
