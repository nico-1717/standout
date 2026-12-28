-- =====================================================================
-- STANDOUT — database schema (structure only, no data)
-- MySQL 8.0+ (utf8mb4). Import into an empty database:
--     mysql -u USER -p DATABASE < sql/schema.sql
-- =====================================================================

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;


-- --------------------------------------------------------

--
-- Table `ai_credit_ledger`
--

CREATE TABLE `ai_credit_ledger` (
  `id` bigint UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `job_id` bigint UNSIGNED DEFAULT NULL,
  `step_id` bigint UNSIGNED DEFAULT NULL,
  `delta` int NOT NULL COMMENT 'negativo = consumo, positivo = accredito',
  `reason` enum('usage','refund_error','refund_manual','plan_bonus','purchase') NOT NULL,
  `model` varchar(30) DEFAULT NULL,
  `provider_tokens` int UNSIGNED DEFAULT NULL COMMENT 'token reali dietro questi crediti, per ricostruire i conti',
  `note` varchar(200) DEFAULT NULL,
  `month` date NOT NULL COMMENT 'primo giorno del mese di competenza, come user_plans.reference_month',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ;

-- --------------------------------------------------------

--
-- Table `ai_jobs`
--

CREATE TABLE `ai_jobs` (
  `id` bigint UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `context_type` varchar(30) NOT NULL COMMENT 'su cosa lavora il job: oggi solo fc_deck',
  `context_id` int UNSIGNED NOT NULL COMMENT 'con fc_deck: fc_categories.id',
  `status` enum('queued','running','paused','done','failed','cancelled') NOT NULL DEFAULT 'queued',
  `pause_reason` varchar(30) DEFAULT NULL COMMENT 'credits = crediti finiti, breaker = troppi errori di fila, busy = server pieno',
  `options` json NOT NULL COMMENT 'stile, impegno, modello, fonte, lingua: letti uguali da ogni passo',
  `steps_total` int UNSIGNED NOT NULL DEFAULT '0',
  `steps_done` int UNSIGNED NOT NULL DEFAULT '0',
  `steps_failed` int UNSIGNED NOT NULL DEFAULT '0',
  `credits_estimated` int UNSIGNED NOT NULL DEFAULT '0' COMMENT 'preventivo mostrato prima di partire',
  `credits_used` int UNSIGNED NOT NULL DEFAULT '0' COMMENT 'addebitati davvero, somma dei passi riusciti',
  `provider_tokens` int UNSIGNED NOT NULL DEFAULT '0' COMMENT 'token pagati al fornitore, ritentativi compresi: costo nostro, non dell utente',
  `consecutive_failures` tinyint UNSIGNED NOT NULL DEFAULT '0' COMMENT 'per il circuit breaker',
  `request_id` char(32) DEFAULT NULL COMMENT 'generato dal client al clic su Genera: un doppio invio ritrova lo stesso job',
  `notified` tinyint(1) NOT NULL DEFAULT '0' COMMENT 'notifica di fine lavoro gia inviata',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `last_tick_at` datetime(3) DEFAULT NULL COMMENT 'ultima volta che qualcuno lo ha fatto avanzare, al millisecondo: ai_worker.php sceglie il job fermo da piu tempo',
  `finished_at` datetime DEFAULT NULL,
  `active_user_id` int GENERATED ALWAYS AS ((case when (`status` in (_utf8mb4'queued',_utf8mb4'running',_utf8mb4'paused')) then `user_id` end)) VIRTUAL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Coda di generazione IA: una riga per richiesta, fatta avanzare un passo alla volta';

-- --------------------------------------------------------

--
-- Table `ai_job_steps`
--

CREATE TABLE `ai_job_steps` (
  `id` bigint UNSIGNED NOT NULL,
  `job_id` bigint UNSIGNED NOT NULL,
  `seq` int UNSIGNED NOT NULL COMMENT 'ordine di esecuzione dentro il job',
  `kind` enum('concepts','cards','improve') NOT NULL,
  `input` json NOT NULL COMMENT 'blocco di testo, oppure concetti ed estratti del lotto',
  `status` enum('todo','running','done','failed') NOT NULL DEFAULT 'todo',
  `attempts` tinyint UNSIGNED NOT NULL DEFAULT '0',
  `claimed_at` datetime DEFAULT NULL,
  `claim_token` char(16) DEFAULT NULL,
  `last_error` varchar(40) DEFAULT NULL COMMENT 'codice classificato: sovraccarico, lento, quota, troncata...',
  `model` varchar(30) DEFAULT NULL COMMENT 'modello che ha prodotto l output, anche se diverso da quello chiesto',
  `output` json DEFAULT NULL,
  `credits` int UNSIGNED NOT NULL DEFAULT '0',
  `provider_tokens` int UNSIGNED NOT NULL DEFAULT '0',
  `duration_ms` int UNSIGNED DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `finished_at` datetime DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Un passo di un job IA: un blocco di documento letto o un lotto di carte scritto';

-- --------------------------------------------------------

--
-- Table `ai_perf_stats`
--

CREATE TABLE `ai_perf_stats` (
  `mode` varchar(20) NOT NULL COMMENT 'explain, metaphor, example, shatter, trivia...',
  `avg_duration_ms` int NOT NULL DEFAULT '0' COMMENT 'Media storica (running average) della durata in ms',
  `samples` int NOT NULL DEFAULT '0' COMMENT 'Numero di misurazioni incluse nella media',
  `last_duration_ms` int DEFAULT NULL COMMENT 'Durata (ms) dell''ultima chiamata registrata',
  `last_measured_at` datetime DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Table `contacts`
--

CREATE TABLE `contacts` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `name` varchar(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'come lo chiami tu: "luchino"',
  `email` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `diary_list_items`
--

CREATE TABLE `diary_list_items` (
  `id` bigint UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `entry_date` date NOT NULL,
  `list_type` enum('good','learned') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `content` varchar(300) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `diary_settings`
--

CREATE TABLE `diary_settings` (
  `user_id` int NOT NULL,
  `font_key` varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'caveat' COMMENT 'caveat | kalam | patrick | cormorant | jost',
  `paper_key` varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'lined',
  `font_size` tinyint UNSIGNED NOT NULL DEFAULT '18',
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `event_guests`
--

CREATE TABLE `event_guests` (
  `id` bigint UNSIGNED NOT NULL,
  `event_id` bigint UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `contact_id` int UNSIGNED DEFAULT NULL COMMENT 'NULL se l indirizzo è stato scritto a mano',
  `email` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `fc_games`
--

CREATE TABLE `fc_games` (
  `id` int UNSIGNED NOT NULL,
  `game_date` datetime DEFAULT NULL,
  `score` decimal(5,2) DEFAULT NULL,
  `type` varchar(20) NOT NULL,
  `kind` enum('study','vocab') NOT NULL DEFAULT 'study',
  `course_id` int UNSIGNED DEFAULT NULL,
  `card_status` varchar(10) DEFAULT NULL,
  `part_levels` varchar(160) DEFAULT NULL COMMENT 'Livelli scelti, separati da virgole: si giocano solo le parti a quei livelli (NULL = tutti)',
  `shuffle_children` tinyint NOT NULL DEFAULT '0' COMMENT '1 = anche le sottocarte in ordine casuale (la carta madre resta prima)',
  `user_id` int DEFAULT NULL,
  `parent_id` int DEFAULT NULL,
  `total_father_words` int DEFAULT '0',
  `game_order` varchar(20) DEFAULT 'random',
  `total_words_with_children` int NOT NULL DEFAULT '1',
  `max_card_id` bigint DEFAULT NULL COMMENT 'Id piu alto tra le carte quando la partita e partita (o quando si e risposto "no" alle carte nuove): le carte con id maggiore sono nuove'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Partite di flashcard, di entrambi i tipi (colonna kind)';

-- --------------------------------------------------------

--
-- Table `fc_game_durations`
--

CREATE TABLE `fc_game_durations` (
  `id` int UNSIGNED NOT NULL,
  `game_id` int UNSIGNED NOT NULL,
  `start_time` datetime NOT NULL,
  `duration_seconds` int UNSIGNED NOT NULL DEFAULT '0',
  `updated_at` datetime NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Tempo passato in una partita, a sessioni';

-- --------------------------------------------------------

--
-- Table `fc_goals`
--

CREATE TABLE `fc_goals` (
  `user_id` int NOT NULL,
  `daily_goal` int NOT NULL DEFAULT '20',
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Obiettivo giornaliero di carte, per utente';

-- --------------------------------------------------------

--
-- Table `fc_image_meta`
--

CREATE TABLE `fc_image_meta` (
  `filename` varchar(190) COLLATE utf8mb4_unicode_ci NOT NULL,
  `w` smallint UNSIGNED NOT NULL,
  `h` smallint UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Larghezza e altezza delle immagini delle carte, per non misurarle a ogni pagina';

-- --------------------------------------------------------

--
-- Table `fc_settings`
--

CREATE TABLE `fc_settings` (
  `user_id` int NOT NULL,
  `vocab_meaning` varchar(8) NOT NULL DEFAULT 'aperto' COMMENT 'aperto | tocco | dopo',
  `vocab_examples` varchar(8) NOT NULL DEFAULT 'aperto' COMMENT 'aperto | tocco | dopo',
  `voice_read` varchar(4) DEFAULT NULL COMMENT 'lettura vocale: domanda, risposta (1-2), significato, esempi (0-2)',
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Scelte di gioco delle flashcard, una riga per utente';

-- --------------------------------------------------------

--
-- Table `fc_study_ai`
--

CREATE TABLE `fc_study_ai` (
  `card_id` int NOT NULL,
  `ai_explanation` text,
  `ai_metaphor` text
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Spiegazione e metafora generate dall IA per una flashcard di studio';

-- --------------------------------------------------------

--
-- Table `fc_study_ai_child`
--

CREATE TABLE `fc_study_ai_child` (
  `child_id` int NOT NULL,
  `ai_explanation` text,
  `ai_metaphor` text
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Spiegazione e metafora salvate per una carta figlia di studio (fc_study_subcards.id_child). Si crea da sola: lib/fc/fc_ai_saved.php';

-- --------------------------------------------------------

--
-- Table `fc_study_cards`
--

CREATE TABLE `fc_study_cards` (
  `id` bigint NOT NULL,
  `question_image` varchar(300) DEFAULT NULL,
  `answer_image` varchar(300) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL,
  `question_desc` text CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci,
  `answer_desc` text CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci,
  `category_id` int UNSIGNED NOT NULL,
  `question_audio` varchar(255) DEFAULT NULL,
  `answer_audio` varchar(255) DEFAULT NULL,
  `is_father` tinyint(1) NOT NULL DEFAULT '0',
  `custom_order` int DEFAULT '0'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Flashcard di studio: domanda e risposta, con testo, immagine e audio';

-- --------------------------------------------------------

--
-- Table `fc_study_decks`
--

CREATE TABLE `fc_study_decks` (
  `id` int UNSIGNED NOT NULL,
  `name` varchar(200) NOT NULL,
  `parent_id` int UNSIGNED NOT NULL DEFAULT '0',
  `color` varchar(20) NOT NULL DEFAULT '#007AFF',
  `color_edited` tinyint(1) NOT NULL DEFAULT '0',
  `archived` tinyint(1) NOT NULL DEFAULT '0',
  `user_id` int NOT NULL,
  `icon` varchar(24) DEFAULT NULL COMMENT 'icona del mazzo (chiave di fc_icone.php)',
  `notes` text COMMENT 'note del mazzo, scritte dall utente',
  `pinned` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1 = fissato in cima all elenco',
  `exam_date` date DEFAULT NULL COMMENT 'data dell esame, per il conto alla rovescia',
  `source_listing_id` int UNSIGNED DEFAULT NULL COMMENT 'Annuncio del Mercato da cui viene questa copia',
  `source_version` int UNSIGNED DEFAULT NULL COMMENT 'Versione copiata',
  `is_locked` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1 = mazzo congelato di una versione pubblicata (user_id = 0)'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Mazzi delle flashcard di studio, annidati con parent_id';

-- --------------------------------------------------------

--
-- Table `fc_study_deck_projects`
--

CREATE TABLE `fc_study_deck_projects` (
  `project_id` int NOT NULL,
  `fc_category_id` int UNSIGNED NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Mazzo di studio collegato a un progetto (al massimo uno per progetto)';

-- --------------------------------------------------------

--
-- Table `fc_study_examples`
--

CREATE TABLE `fc_study_examples` (
  `id` int NOT NULL,
  `parent_id` bigint DEFAULT NULL,
  `child_id` int DEFAULT NULL COMMENT 'fc_child_cards.id_child, se l''esempio è di un figlio',
  `example_text` text,
  `example_image` varchar(255) DEFAULT NULL,
  `example_audio` varchar(255) DEFAULT NULL
) ;

-- --------------------------------------------------------

--
-- Table `fc_study_favorites`
--

CREATE TABLE `fc_study_favorites` (
  `id` int NOT NULL,
  `user_id` int UNSIGNED NOT NULL,
  `fc_image_id` bigint DEFAULT NULL,
  `fc_child_id` int DEFAULT NULL,
  `favorited_date` date NOT NULL
) ;

-- --------------------------------------------------------

--
-- Table `fc_study_game_decks`
--

CREATE TABLE `fc_study_game_decks` (
  `game_id` int UNSIGNED NOT NULL,
  `fc_category_id` int UNSIGNED NOT NULL,
  `category_order` int DEFAULT '0'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Mazzi scelti per una partita di studio';

-- --------------------------------------------------------

--
-- Table `fc_study_learnt`
--

CREATE TABLE `fc_study_learnt` (
  `user_id` int NOT NULL,
  `fc_image_id` int NOT NULL,
  `is_child` tinyint(1) NOT NULL DEFAULT '0' COMMENT '0 = carta padre, 1 = carta figlia (id_child)',
  `learnt_date` date NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Flashcard di studio segnate come imparate';

-- --------------------------------------------------------

--
-- Table `fc_study_plays`
--

CREATE TABLE `fc_study_plays` (
  `id` int NOT NULL,
  `game_id` int UNSIGNED NOT NULL,
  `fc_image_id` bigint DEFAULT NULL,
  `fc_child_id` int DEFAULT NULL,
  `correct_answer` varchar(255) DEFAULT NULL,
  `user_answer` varchar(255) DEFAULT NULL,
  `position` int NOT NULL DEFAULT '0',
  `play_date` datetime DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Risposte date nelle partite di studio, una riga per carta e posizione';

-- --------------------------------------------------------

--
-- Table `fc_study_records`
--

CREATE TABLE `fc_study_records` (
  `user_id` int NOT NULL,
  `kind` varchar(20) NOT NULL,
  `value` decimal(10,2) NOT NULL,
  `game_id` int UNSIGNED DEFAULT NULL,
  `achieved_at` datetime NOT NULL,
  PRIMARY KEY (`user_id`,`kind`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Record personali del gioco delle flashcard di studio';

-- --------------------------------------------------------

--
-- Table `fc_study_sequence`
--

CREATE TABLE `fc_study_sequence` (
  `game_id` int UNSIGNED NOT NULL,
  `position` int NOT NULL,
  `fc_image_id` bigint NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Ordine delle posizioni di una partita di studio, deciso all avvio';

-- --------------------------------------------------------

--
-- Table `fc_study_subcards`
--

CREATE TABLE `fc_study_subcards` (
  `id_child` int NOT NULL,
  `parent_id` int NOT NULL,
  `question_desc` text,
  `question_image` varchar(255) DEFAULT NULL,
  `question_audio` varchar(255) DEFAULT NULL,
  `answer_desc` text,
  `answer_image` varchar(255) DEFAULT NULL,
  `answer_audio` varchar(255) DEFAULT NULL,
  `custom_order` int DEFAULT '0'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Carte figlie di una flashcard di studio';

-- --------------------------------------------------------

--
-- Table `fc_vocab_cards`
--

CREATE TABLE `fc_vocab_cards` (
  `id` int NOT NULL,
  `image` varchar(255) DEFAULT NULL,
  `translation` text COMMENT 'la traduzione, nella lingua che si conosce',
  `word` text COMMENT 'la parola da imparare, nella lingua del corso',
  `meaning` varchar(400) DEFAULT NULL COMMENT 'il significato, nella lingua da imparare',
  `category_id` int UNSIGNED DEFAULT NULL,
  `is_father` tinyint(1) NOT NULL DEFAULT '0',
  `custom_order` int DEFAULT '0',
  `notes` text COMMENT 'note della parola, scritte dall utente'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Carte di vocabolario: parola, traduzione, significato, immagine';

-- --------------------------------------------------------

--
-- Table `fc_vocab_courses`
--

CREATE TABLE `fc_vocab_courses` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `known_lang` varchar(10) NOT NULL COMMENT 'la lingua che l utente conosce: it, en, es...',
  `learn_lang` varchar(10) NOT NULL COMMENT 'la lingua che impara, con la variante se serve: en-GB, pt-BR, de...',
  `project_id` int DEFAULT NULL COMMENT 'progetto collegato in progetti.php: nasce insieme al corso',
  `custom_order` int NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Corsi di lingua: una riga per utente + lingua conosciuta + lingua da imparare';

-- --------------------------------------------------------

--
-- Table `fc_vocab_decks`
--

CREATE TABLE `fc_vocab_decks` (
  `id` int UNSIGNED NOT NULL,
  `name` varchar(200) NOT NULL DEFAULT '',
  `parent_id` int UNSIGNED NOT NULL DEFAULT '0',
  `color` varchar(20) NOT NULL DEFAULT '#007AFF',
  `color_edited` tinyint(1) NOT NULL DEFAULT '0',
  `archived` tinyint(1) NOT NULL DEFAULT '0',
  `user_id` int DEFAULT NULL,
  `course_id` int UNSIGNED DEFAULT NULL COMMENT 'il corso: vale anche per le sottocategorie, non solo per quelle in cima',
  `icon` varchar(24) DEFAULT NULL COMMENT 'icona del mazzo (chiave di fc_icone.php)',
  `notes` text COMMENT 'note del mazzo, scritte dall utente',
  `pinned` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1 = fissato in cima all elenco',
  `exam_date` date DEFAULT NULL COMMENT 'data dell esame, per il conto alla rovescia',
  `source_listing_id` int UNSIGNED DEFAULT NULL COMMENT 'Annuncio del Mercato da cui viene questa copia',
  `source_version` int UNSIGNED DEFAULT NULL COMMENT 'Versione copiata',
  `is_locked` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1 = mazzo congelato di una versione pubblicata (user_id = 0)'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Mazzi del vocabolario, annidati con parent_id, dentro un corso';

-- --------------------------------------------------------

--
-- Table `fc_vocab_examples`
--

CREATE TABLE `fc_vocab_examples` (
  `id` int NOT NULL,
  `parent_id` int DEFAULT NULL COMMENT 'fc_vocab_cards.id, se l esempio e di una carta padre',
  `child_id` int DEFAULT NULL COMMENT 'fc_vocab_subcards.id_child, se e di una figlia',
  `example_text` text COMMENT 'nella lingua da imparare; una fila di _ indica il posto della parola',
  `gap_text` varchar(1000) DEFAULT NULL COMMENT 'parti della frase nascoste nel gioco: testo, o [[pos,"testo"],...] (NULL = automatica)',
  `example_image` varchar(255) DEFAULT NULL,
  `example_audio` varchar(255) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Esempi delle carte di vocabolario, piu di uno per carta';

-- --------------------------------------------------------

--
-- Table `fc_vocab_favorites`
--

CREATE TABLE `fc_vocab_favorites` (
  `id` int NOT NULL,
  `user_id` int UNSIGNED NOT NULL,
  `fc_image_id` int DEFAULT NULL,
  `fc_child_id` int DEFAULT NULL,
  `favorited_date` date NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Table `fc_vocab_game_decks`
--

CREATE TABLE `fc_vocab_game_decks` (
  `game_id` int UNSIGNED NOT NULL,
  `fc_category_id` int UNSIGNED NOT NULL,
  `category_order` int DEFAULT '0'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Mazzi scelti per una partita di vocabolario';

-- --------------------------------------------------------

--
-- Table `fc_vocab_learnt`
--

CREATE TABLE `fc_vocab_learnt` (
  `user_id` int NOT NULL,
  `fc_image_id` int UNSIGNED NOT NULL,
  `is_child` tinyint(1) NOT NULL DEFAULT '0' COMMENT '0 = carta padre, 1 = carta figlia (id_child)',
  `learnt_date` date NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Parole segnate come imparate';

-- --------------------------------------------------------

--
-- Table `fc_vocab_plays`
--

CREATE TABLE `fc_vocab_plays` (
  `id` int NOT NULL,
  `fc_image_id` int DEFAULT NULL,
  `fc_child_id` int DEFAULT NULL,
  `correct_answer` varchar(255) DEFAULT NULL,
  `user_answer` varchar(255) DEFAULT NULL,
  `position` int NOT NULL DEFAULT '0',
  `game_id` int UNSIGNED NOT NULL,
  `play_date` datetime DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Risposte date nelle partite di vocabolario';

-- --------------------------------------------------------

--
-- Table `fc_vocab_records`
--

CREATE TABLE `fc_vocab_records` (
  `user_id` int NOT NULL,
  `course_id` int UNSIGNED NOT NULL,
  `kind` varchar(20) NOT NULL,
  `value` decimal(10,2) NOT NULL,
  `game_id` int UNSIGNED DEFAULT NULL,
  `achieved_at` datetime NOT NULL,
  PRIMARY KEY (`user_id`,`course_id`,`kind`),
  KEY `fk_vocab_records_course` (`course_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Record personali del gioco delle lingue, uno per tipo e per corso';

-- --------------------------------------------------------

--
-- Table `fc_vocab_sequence`
--

CREATE TABLE `fc_vocab_sequence` (
  `game_id` int UNSIGNED NOT NULL,
  `position` int NOT NULL,
  `fc_image_id` int NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Ordine delle posizioni di una partita di vocabolario, deciso all avvio';

-- --------------------------------------------------------

--
-- Table `fc_vocab_subcards`
--

CREATE TABLE `fc_vocab_subcards` (
  `id_child` int NOT NULL,
  `parent_id` int NOT NULL,
  `image` varchar(255) DEFAULT NULL,
  `word` varchar(255) NOT NULL,
  `translation` varchar(255) NOT NULL,
  `meaning` text,
  `custom_order` int DEFAULT '0',
  `notes` text COMMENT 'note della parola, scritte dall utente'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Carte figlie di una carta di vocabolario';

-- --------------------------------------------------------

--
-- Table `friends`
--

CREATE TABLE `friends` (
  `user_id_a` int NOT NULL COMMENT 'Always the lower user ID',
  `user_id_b` int NOT NULL COMMENT 'Always the higher user ID',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Table `friends_notifications`
--

CREATE TABLE `friends_notifications` (
  `id` int NOT NULL,
  `from_user_id` int NOT NULL COMMENT 'User who sends/triggers',
  `to_user_id` int NOT NULL COMMENT 'User who receives',
  `is_accepted` tinyint NOT NULL DEFAULT '0' COMMENT '0 = pending request, 1 = accepted notification',
  `is_read` tinyint NOT NULL DEFAULT '0' COMMENT '0 = unread, 1 = read',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Table `google_calendar_accounts`
--

CREATE TABLE `google_calendar_accounts` (
  `user_id` int NOT NULL,
  `google_email` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `access_token` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT 'cifrato con GC_ENC_KEY',
  `refresh_token` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT 'cifrato con GC_ENC_KEY',
  `token_expires` datetime DEFAULT NULL,
  `calendar_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'primary',
  `sync_token` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `last_sync_at` datetime DEFAULT NULL,
  `is_enabled` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `google_calendar_map`
--

CREATE TABLE `google_calendar_map` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `google_ref` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'id del calendario su Google',
  `google_name` varchar(160) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `google_color` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `is_primary` tinyint(1) NOT NULL DEFAULT '0',
  `can_write` tinyint(1) NOT NULL DEFAULT '0' COMMENT 'se si può anche scrivere su questo calendario (falso per compleanni/festività)',
  `calendar_id` int UNSIGNED DEFAULT NULL COMMENT 'mio calendario di destinazione; NULL = non importare',
  `decided` tinyint(1) NOT NULL DEFAULT '0' COMMENT '0 = mai scelto, va chiesto',
  `sync_token` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `last_seen_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `google_sync_log`
--

CREATE TABLE `google_sync_log` (
  `id` bigint UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `direction` enum('pull','push','delete','auth') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `outcome` enum('ok','error') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ok',
  `items` int NOT NULL DEFAULT '0',
  `detail` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `google_sync_queue`
--

CREATE TABLE `google_sync_queue` (
  `id` bigint UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `google_event_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `google_calendar_id` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `action` enum('delete') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'delete',
  `attempts` tinyint UNSIGNED NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `habits`
--

CREATE TABLE `habits` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `category_id` int UNSIGNED DEFAULT NULL,
  `preset_key` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'chiave del preset in habits_presets.json, NULL se creata a mano',
  `name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `icon` varchar(24) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '⭐',
  `color` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '#7C5CFF',
  `motivation` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'frase motivazionale mostrata nel dettaglio',
  `habit_kind` enum('build','quit') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'build',
  `goal_type` enum('completion','quantity') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'completion',
  `target_amount` decimal(10,2) NOT NULL DEFAULT '1.00' COMMENT 'quanto serve per considerarla completata',
  `step_amount` decimal(10,2) NOT NULL DEFAULT '1.00' COMMENT 'incremento per ogni spunta',
  `unit` varchar(24) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT 'bicchieri, min, km, pagine...',
  `frequency_type` enum('daily','weekly','monthly','interval') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'daily',
  `weekdays` char(7) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '1111111' COMMENT 'bitmask lun..dom, usata se frequency_type = daily',
  `times_per_week` tinyint UNSIGNED NOT NULL DEFAULT '7' COMMENT 'usato se frequency_type = weekly',
  `times_per_month` tinyint UNSIGNED NOT NULL DEFAULT '30' COMMENT 'usato se frequency_type = monthly',
  `interval_days` smallint UNSIGNED NOT NULL DEFAULT '1' COMMENT 'usato se frequency_type = interval',
  `day_part` enum('any','morning','afternoon','evening','night') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'any',
  `duration_type` enum('forever','days','end_date') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'forever',
  `duration_days` smallint UNSIGNED DEFAULT NULL,
  `start_date` date NOT NULL,
  `end_date` date DEFAULT NULL COMMENT 'calcolata da duration_days oppure scelta a mano',
  `sort_order` int NOT NULL DEFAULT '0',
  `is_archived` tinyint(1) NOT NULL DEFAULT '0',
  `archived_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `planner_minutes` smallint UNSIGNED DEFAULT NULL COMMENT 'durata stimata in minuti, usata dal planner. NULL = usa lo scatto corrente'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `habit_achievements`
--

CREATE TABLE `habit_achievements` (
  `id` int UNSIGNED NOT NULL,
  `code` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `icon` varchar(24) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 0xF09F8F86,
  `tier` enum('bronze','silver','gold','platinum') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'bronze',
  `metric` enum('streak','total_checkins','perfect_days','completion_rate','habit_count','comeback') COLLATE utf8mb4_unicode_ci NOT NULL,
  `threshold` int NOT NULL DEFAULT '1',
  `scope` enum('habit','global') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'habit',
  `sort_order` int NOT NULL DEFAULT '0'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `habit_categories`
--

CREATE TABLE `habit_categories` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL DEFAULT '0' COMMENT '0 = categoria di sistema, altrimenti proprietario',
  `slug` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'chiave stabile usata da JSON/preset',
  `name` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `icon` varchar(24) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `color` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '#0A84FF',
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `habit_daily_journal`
--

CREATE TABLE `habit_daily_journal` (
  `id` bigint UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `entry_date` date NOT NULL,
  `mood` tinyint DEFAULT NULL COMMENT '1..5',
  `energy` tinyint DEFAULT NULL COMMENT '1..5',
  `note` text COLLATE utf8mb4_unicode_ci,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `habit_logs`
--

CREATE TABLE `habit_logs` (
  `id` bigint UNSIGNED NOT NULL,
  `habit_id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `log_date` date NOT NULL,
  `status` enum('done','partial','skipped','failed') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'partial',
  `amount` decimal(10,2) NOT NULL DEFAULT '0.00' COMMENT 'quantità accumulata nel giorno',
  `target_amount` decimal(10,2) NOT NULL DEFAULT '1.00' COMMENT 'snapshot del target del giorno',
  `completions` int NOT NULL DEFAULT '0' COMMENT 'numero di spunte ricevute',
  `note` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'pensiero del check-in',
  `mood` tinyint DEFAULT NULL COMMENT '1..5, opzionale',
  `first_logged_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `habit_log_events`
--

CREATE TABLE `habit_log_events` (
  `id` bigint UNSIGNED NOT NULL,
  `habit_id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `log_date` date NOT NULL,
  `delta` decimal(10,2) NOT NULL DEFAULT '1.00' COMMENT 'positivo = spunta, negativo = rimozione',
  `source` enum('swipe','tap','table','detail','quick_add','undo','auto') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'tap',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `habit_reminders`
--

CREATE TABLE `habit_reminders` (
  `id` int UNSIGNED NOT NULL,
  `habit_id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `remind_at` time NOT NULL DEFAULT '09:00:00',
  `weekdays` char(7) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '1111111',
  `message` varchar(160) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `is_enabled` tinyint(1) NOT NULL DEFAULT '1',
  `last_sent_on` date DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `habit_settings`
--

CREATE TABLE `habit_settings` (
  `user_id` int NOT NULL,
  `week_start` tinyint UNSIGNED NOT NULL DEFAULT '1' COMMENT '1 = lunedì, 7 = domenica',
  `default_view` enum('list','table','stats') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'list',
  `visible_days` tinyint UNSIGNED NOT NULL DEFAULT '11' COMMENT 'giorni mostrati nella barra in alto (oggi + ultimi N)',
  `accent_color` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '#7C5CFF',
  `theme_mode` enum('auto','light','dark') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'auto',
  `show_archived` tinyint(1) NOT NULL DEFAULT '0',
  `group_by_day_part` tinyint(1) NOT NULL DEFAULT '1',
  `haptics_enabled` tinyint(1) NOT NULL DEFAULT '1',
  `sound_enabled` tinyint(1) NOT NULL DEFAULT '1',
  `confetti_enabled` tinyint(1) NOT NULL DEFAULT '1',
  `carousel_autoplay` tinyint(1) NOT NULL DEFAULT '1',
  `carousel_interval_s` tinyint UNSIGNED NOT NULL DEFAULT '6',
  `chart_range_days` smallint UNSIGNED NOT NULL DEFAULT '30',
  `streak_freezes` tinyint UNSIGNED NOT NULL DEFAULT '3' COMMENT 'salvataggi streak disponibili',
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `habit_streak_records`
--

CREATE TABLE `habit_streak_records` (
  `habit_id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `best_streak` int NOT NULL DEFAULT '0',
  `best_streak_end` date DEFAULT NULL,
  `total_checkins` int NOT NULL DEFAULT '0',
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `habit_user_achievements`
--

CREATE TABLE `habit_user_achievements` (
  `id` bigint UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `achievement_id` int UNSIGNED NOT NULL,
  `habit_id` int UNSIGNED DEFAULT NULL COMMENT 'NULL se il traguardo è globale',
  `value_reached` int NOT NULL DEFAULT '0',
  `unlocked_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `is_seen` tinyint(1) NOT NULL DEFAULT '0'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `login_attempts`
--

CREATE TABLE `login_attempts` (
  `id` int NOT NULL,
  `identifier` varchar(255) NOT NULL COMMENT 'email o username usato nel tentativo',
  `ip_address` varchar(45) NOT NULL,
  `success` tinyint(1) NOT NULL DEFAULT '0',
  `attempted_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Table `pill_doses`
--

CREATE TABLE `pill_doses` (
  `id` bigint UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `plan_id` int UNSIGNED NOT NULL,
  `due_date` date NOT NULL,
  `due_time` time NOT NULL,
  `seq` tinyint UNSIGNED NOT NULL DEFAULT '1' COMMENT 'quale delle prese previste per quell ora',
  `status` enum('pending','taken','skipped') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pending',
  `taken_at` datetime DEFAULT NULL COMMENT 'l ora vera della spunta, che non è quella prevista',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `pill_plans`
--

CREATE TABLE `pill_plans` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `name` varchar(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `dose` varchar(60) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT 'mezza compressa, 10 gocce, 1 bustina',
  `notes` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT 'a stomaco pieno, lontano dal caffè...',
  `color` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '#B7A6D6',
  `freq_type` enum('daily','monthly','interval') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'daily' COMMENT 'daily = certi giorni della settimana; monthly = certi giorni del mese; interval = ogni N giorni',
  `weekdays` char(7) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '1111111' COMMENT 'lun..dom, come in habits',
  `month_days` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT 'giorni del mese separati da virgola: 13,27',
  `interval_days` smallint UNSIGNED NOT NULL DEFAULT '1' COMMENT 'ogni quanti giorni, contati dalla data di inizio',
  `times` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '08:00x1' COMMENT 'orari e quante volte per orario: 10:00x2,20:00x1',
  `schedule_from` date DEFAULT NULL COMMENT 'da quando vale l orario corrente: prima di questa data le prese non si rigenerano',
  `start_date` date NOT NULL,
  `end_date` date DEFAULT NULL COMMENT 'NULL = a tempo indeterminato; una cura di sette giorni finisce da sola',
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `place_cache`
--

CREATE TABLE `place_cache` (
  `id` int UNSIGNED NOT NULL,
  `q_key` char(40) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'sha1 della ricerca in minuscolo',
  `payload` mediumtext CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'risultati già ripuliti, in JSON',
  `fetched_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `planner_calendars`
--

CREATE TABLE `planner_calendars` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `name` varchar(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `color` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'NULL = nessun colore proprio (il principale)',
  `is_visible` tinyint(1) NOT NULL DEFAULT '1',
  `is_default` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1 = ci finiscono gli eventi senza calendario scelto',
  `google_ref` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'calendario Google da cui arrivano questi eventi',
  `google_push_ref` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'id del calendario Google in cui mandare questi eventi; NULL = quello principale',
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `keywords` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `def_repeat` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'none',
  `def_notify` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'none',
  `role` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'ruolo speciale: planner = le cose del planner (abitudini, routine, ore dei progetti), study = i blocchi del to study. NULL = calendario normale'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `planner_categories`
--

CREATE TABLE `planner_categories` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `name` varchar(60) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `color` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '#C8DAD3',
  `sort_order` int NOT NULL DEFAULT '0',
  `is_hidden` tinyint(1) NOT NULL DEFAULT '0' COMMENT 'filtro rapido: 1 = eventi nascosti',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `role` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'ruolo speciale: study = categoria degli eventi di studio'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `planner_category_keywords`
--

CREATE TABLE `planner_category_keywords` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `category_id` int UNSIGNED NOT NULL,
  `keyword` varchar(60) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'salvata minuscola, senza accenti doppi',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `planner_events`
--

CREATE TABLE `planner_events` (
  `id` bigint UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `title` varchar(180) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `notes` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `place_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `place_lat` decimal(10,7) DEFAULT NULL,
  `place_lon` decimal(10,7) DEFAULT NULL,
  `place_ref` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'identificativo del luogo restituito dal servizio di mappe',
  `duration_locked` tinyint(1) NOT NULL DEFAULT '1' COMMENT 'lucchetto: 1 = durata fissa, spostando un estremo si muove l altro',
  `location` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'indirizzo o nome del posto',
  `event_date` date NOT NULL,
  `end_date` date DEFAULT NULL COMMENT 'ultimo giorno dell evento; NULL = finisce nello stesso giorno in cui comincia',
  `start_time` time NOT NULL DEFAULT '09:00:00',
  `end_time` time NOT NULL DEFAULT '10:00:00',
  `is_all_day` tinyint(1) NOT NULL DEFAULT '0',
  `category_id` int UNSIGNED DEFAULT NULL,
  `calendar_id` int UNSIGNED DEFAULT NULL COMMENT 'calendario di appartenenza',
  `project_id` int DEFAULT NULL,
  `study_exam_id` int DEFAULT NULL COMMENT 'esame di university_exams a cui questo evento si riferisce',
  `habit_id` int UNSIGNED DEFAULT NULL COMMENT 'evento generato da un habit: la spunta si sincronizza con habit_logs',
  `routine_id` int UNSIGNED DEFAULT NULL,
  `routine_group` char(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'stesso valore per tutti i pezzi di un blocco routine inserito',
  `routine_collapsed` tinyint(1) NOT NULL DEFAULT '1' COMMENT '1 = blocco unico, 0 = eventi separati',
  `importance` enum('normal','high','highest') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'normal',
  `color` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'NULL = eredita da categoria/progetto',
  `item_type` enum('event','task') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'event',
  `is_completed` tinyint(1) NOT NULL DEFAULT '0',
  `completed_at` datetime DEFAULT NULL,
  `notify_type` enum('none','at_time','m30','h1','d1','custom') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'h1',
  `notify_minutes` int NOT NULL DEFAULT '60' COMMENT 'minuti di anticipo effettivi, calcolati anche per i preset',
  `repeat_type` enum('none','daily','weekly','monthly','yearly','custom') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'none',
  `repeat_interval` smallint UNSIGNED NOT NULL DEFAULT '1',
  `repeat_unit` enum('day','week','month','year') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'week',
  `repeat_until` date DEFAULT NULL,
  `series_id` bigint UNSIGNED DEFAULT NULL COMMENT 'id del primo evento della serie ripetuta',
  `google_event_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `google_calendar_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'calendario Google in cui vive questo evento',
  `google_source_ref` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'calendario Google da cui è stato importato',
  `google_synced_at` datetime DEFAULT NULL COMMENT 'ultimo allineamento con Google',
  `google_origin` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1 = nato su Google, non nel planner',
  `sort_order` int NOT NULL DEFAULT '0' COMMENT 'ordine tra eventi sovrapposti / eventi tutto il giorno',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `rrule` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `original_date` date DEFAULT NULL,
  `is_cancelled` tinyint(1) NOT NULL DEFAULT '0'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `planner_places`
--

CREATE TABLE `planner_places` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `label` varchar(60) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'come lo chiami tu: casa, lavoro, palestra',
  `keywords` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT 'parole separate da virgola: se una compare nel titolo, il luogo si aggancia da solo',
  `place_name` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'nome del posto come lo chiama la mappa',
  `address` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT 'testo da scrivere nel campo luogo dell evento',
  `place_lat` decimal(10,7) DEFAULT NULL,
  `place_lon` decimal(10,7) DEFAULT NULL,
  `place_ref` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'identificativo del luogo sul servizio di mappe',
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `planner_priorities`
--

CREATE TABLE `planner_priorities` (
  `id` bigint UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `priority_date` date NOT NULL,
  `position` tinyint UNSIGNED NOT NULL DEFAULT '1' COMMENT '1..6, due per riga',
  `content` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `is_done` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `planner_routines`
--

CREATE TABLE `planner_routines` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `name` varchar(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `color` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '#E3D9EE',
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `planner_routine_items`
--

CREATE TABLE `planner_routine_items` (
  `id` int UNSIGNED NOT NULL,
  `routine_id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `name` varchar(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `duration_minutes` smallint UNSIGNED NOT NULL DEFAULT '5',
  `sort_order` int NOT NULL DEFAULT '0'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `planner_settings`
--

CREATE TABLE `planner_settings` (
  `user_id` int NOT NULL,
  `palette_key` varchar(24) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'sage' COMMENT 'sage | mint | blush | lavender | butter | sky | clay',
  `default_zoom` enum('agenda','h3','h1','m30','m15','m5') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'm30',
  `day_start_hour` tinyint UNSIGNED NOT NULL DEFAULT '6' COMMENT 'primo orario mostrato allo scroll iniziale',
  `show_motivational` tinyint(1) NOT NULL DEFAULT '1',
  `show_affirmations` tinyint(1) NOT NULL DEFAULT '1',
  `default_view` enum('day','month') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'day',
  `first_week_start` date DEFAULT NULL COMMENT 'lunedi della settimana 1 del planner',
  `first_week_number` int NOT NULL DEFAULT '1',
  `ambient_enabled` tinyint(1) NOT NULL DEFAULT '1' COMMENT 'insetti/alberi animati nella barra',
  `ambient_opacity` tinyint UNSIGNED NOT NULL DEFAULT '9' COMMENT 'quanto si vede la scena del mese: 0 invisibile, 10 piena',
  `contrast_level` tinyint UNSIGNED NOT NULL DEFAULT '3' COMMENT '1 = molto tenue ... 5 = molto marcato',
  `days_visible` tinyint UNSIGNED NOT NULL DEFAULT '3' COMMENT 'quanti giorni affiancati su schermi larghi (1..7)',
  `google_sync_enabled` tinyint(1) NOT NULL DEFAULT '0',
  `gc_dedicated_mode` enum('none','all','high','highest') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'all' COMMENT 'quali eventi vanno nel calendario dedicato',
  `gc_primary_mode` enum('none','high','highest') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'none' COMMENT 'quali eventi vanno invece nel calendario principale di Google',
  `gc_push_high` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `gc_push_highest` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `weather_enabled` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1 = modalità meteo attiva',
  `weather_lat` decimal(8,5) DEFAULT NULL,
  `weather_lon` decimal(8,5) DEFAULT NULL,
  `weather_place` varchar(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'nome della località, se lo ricaviamo',
  `weather_auto` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1 = il luogo del meteo segue la posizione viva; 0 = resta il posto scelto',
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `fabs_open` tinyint(1) NOT NULL DEFAULT '1' COMMENT 'colonna dei tastini a destra: 1 aperta, 0 richiusa sotto le abitudini',
  `default_notify` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'h1' COMMENT 'avviso con cui parte un evento nuovo: none | at_time | m30 | h1 | d1',
  `study_filtri` text COLLATE utf8mb4_unicode_ci COMMENT 'JSON: cosa mostrare nel to study oltre ai blocchi di studio',
  `progetti_opzioni` text COLLATE utf8mb4_unicode_ci COMMENT 'JSON: come mostrare la pagina progetti (completati, ordine, tag, rami)'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `planner_weeks`
--

CREATE TABLE `planner_weeks` (
  `id` bigint UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `week_start` date NOT NULL COMMENT 'sempre il lunedi',
  `week_number` int NOT NULL DEFAULT '1' COMMENT 'progressivo del planner, modificabile a mano',
  `number_edited` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1 = impostato a mano: da qui in avanti si ricalcola',
  `is_completed` tinyint(1) NOT NULL DEFAULT '0',
  `learned_note` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT 'cosa ho imparato questa settimana',
  `quote_id` varchar(40) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'frase motivazionale estratta dal json',
  `affirmation_id` varchar(40) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `planner_week_lists`
--

CREATE TABLE `planner_week_lists` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `week_start` date NOT NULL,
  `list_type` enum('todo','buy','study') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'todo',
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `planner_week_list_items`
--

CREATE TABLE `planner_week_list_items` (
  `id` bigint UNSIGNED NOT NULL,
  `list_id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `content` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `is_done` tinyint(1) NOT NULL DEFAULT '0',
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `plans`
--

CREATE TABLE `plans` (
  `id` int NOT NULL,
  `name` varchar(50) NOT NULL COMMENT 'es. free, premium, pro',
  `monthly_price` decimal(6,2) NOT NULL DEFAULT '0.00',
  `audio_chars_limit` int DEFAULT NULL COMMENT 'Caratteri TTS utilizzabili al mese. NULL = illimitato',
  `images_limit` int DEFAULT NULL COMMENT 'Immagini generabili con IA al mese. NULL = illimitato',
  `text_tokens_limit` int DEFAULT NULL COMMENT 'Crediti IA testuali al mese (token pesati per modello, Flash = 1). NULL = illimitato',
  `free_trial_days` int NOT NULL DEFAULT '0',
  `description` varchar(500) DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '1'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Table `pomodoro_current_breaks`
--

CREATE TABLE `pomodoro_current_breaks` (
  `user_id` int NOT NULL,
  `start_time` datetime NOT NULL,
  `planned_duration_min` int NOT NULL,
  `project_id` int DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `pomodoro_custom_durations`
--

CREATE TABLE `pomodoro_custom_durations` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `type` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `minutes` int NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `pomodoro_sessions`
--

CREATE TABLE `pomodoro_sessions` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `mode` tinyint(1) NOT NULL,
  `start_time` datetime NOT NULL,
  `end_time` datetime DEFAULT NULL,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `resume_time` datetime DEFAULT NULL,
  `duration_seconds` int DEFAULT NULL,
  `planned_duration_min` int DEFAULT NULL,
  `project_id` int DEFAULT NULL,
  `previous_session_id` int DEFAULT NULL,
  `root_session_id` int DEFAULT NULL,
  `is_manual` tinyint(1) NOT NULL DEFAULT '0'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `pomodoro_settings`
--

CREATE TABLE `pomodoro_settings` (
  `user_id` int NOT NULL,
  `last_mode` tinyint(1) NOT NULL DEFAULT '0',
  `last_pomodoro_duration_min` int NOT NULL DEFAULT '25',
  `last_break_duration_min` int NOT NULL DEFAULT '5',
  `last_display_style` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'cerchio'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `projects`
--

CREATE TABLE `projects` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `parent_id` int DEFAULT NULL,
  `study_event_id` bigint UNSIGNED DEFAULT NULL COMMENT 'evento di studio di cui questo progetto e un sotto-task; NULL = progetto normale',
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `notes` text COLLATE utf8mb4_unicode_ci,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'in_progress',
  `color` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '#007AFF',
  `color_edited` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `target_date` date DEFAULT NULL,
  `due_date` date DEFAULT NULL,
  `custom_order` int NOT NULL DEFAULT '0',
  `todo_enabled` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1 = mostra la sezione attività dentro il progetto',
  `is_favorite` tinyint(1) NOT NULL DEFAULT '0' COMMENT '1 = preferito: compare nel selettore e nel planner',
  `fav_order` int(11) DEFAULT NULL COMMENT 'posto fra i preferiti (NULL = in fondo, per nome)',
  `study_start` date DEFAULT NULL COMMENT 'primo giorno del sotto-task, sempre dentro il periodo dell evento padre',
  `study_end` date DEFAULT NULL COMMENT 'ultimo giorno; NULL = finisce dove comincia, come su planner_events',
  `study_pomodori_stimati` smallint UNSIGNED DEFAULT NULL COMMENT 'quanti pomodori l utente pensa che servano: il confronto con quelli fatti misura quanto sa stimarsi',
  `study_ripasso_di` int DEFAULT NULL COMMENT 'argomento di cui questo e un ripasso; NULL = argomento normale',
  `study_ripasso_n` tinyint UNSIGNED DEFAULT NULL COMMENT 'quale ripasso e: 1 = a un giorno, 2 = a tre, 3 = a sette',
  `study_fc_categoria` int UNSIGNED DEFAULT NULL COMMENT 'mazzo di flashcard collegato: giocandolo bene il ripasso si spunta da se',
  `updated_at` datetime DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP COMMENT 'Ultima modifica (si aggiorna da sola)'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `push_subscriptions`
--

CREATE TABLE `push_subscriptions` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `endpoint` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `p256dh_key` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `auth_key` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `rate_limits`
--

CREATE TABLE `rate_limits` (
  `id` bigint UNSIGNED NOT NULL,
  `bucket` varchar(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'es. planner_write:42 oppure register:1.2.3.4',
  `ip_address` varchar(45) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `remember_tokens`
--

CREATE TABLE `remember_tokens` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `selector` varchar(24) NOT NULL,
  `token_hash` varchar(255) NOT NULL,
  `expires_at` datetime NOT NULL,
  `user_agent` varchar(255) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Table `roles`
--

CREATE TABLE `roles` (
  `id` tinyint UNSIGNED NOT NULL,
  `level` tinyint UNSIGNED NOT NULL COMMENT '0 = base, valori piu alti = piu permessi',
  `code` varchar(40) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `security_audit_log`
--

CREATE TABLE `security_audit_log` (
  `id` bigint UNSIGNED NOT NULL,
  `user_id` int DEFAULT NULL,
  `action` varchar(60) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `outcome` enum('ok','denied','error') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ok',
  `detail` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ip_address` varchar(45) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `user_agent` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `study_templates`
--

CREATE TABLE `study_templates` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `name` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `voci` text COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'JSON: [{nome, giorni, pomodori}, ...] nell ordine di studio',
  `usato` int UNSIGNED NOT NULL DEFAULT '0' COMMENT 'quante volte e stato applicato',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `todos`
--

CREATE TABLE `todos` (
  `id` bigint UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `list_type` enum('todo','buy','study') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'todo',
  `parent_id` bigint UNSIGNED DEFAULT NULL COMMENT 'sotto-attività: punta a un altro todo',
  `project_id` int DEFAULT NULL COMMENT 'progetto collegato',
  `buy_category_id` int UNSIGNED DEFAULT NULL,
  `buy_priority` tinyint UNSIGNED NOT NULL DEFAULT '3' COMMENT '1 = più alta, 3 = più bassa',
  `buy_price_cents` int UNSIGNED DEFAULT NULL COMMENT 'in centesimi: i totali devono tornare al centesimo',
  `buy_url` varchar(2048) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `buy_image` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'nome del file caricato, non il percorso completo',
  `title` varchar(300) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `is_done` tinyint(1) NOT NULL DEFAULT '0',
  `done_at` datetime DEFAULT NULL,
  `due_date` date DEFAULT NULL COMMENT 'quando va fatta. NULL = senza data',
  `due_time` time DEFAULT NULL COMMENT 'a che ora. NULL = tutto il giorno',
  `duration_minutes` smallint UNSIGNED NOT NULL DEFAULT '30',
  `sort_order` int NOT NULL DEFAULT '0',
  `source` enum('page','project','pomodoro') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'page' COMMENT 'da dove è stata creata',
  `planner_event_id` bigint UNSIGNED DEFAULT NULL COMMENT 'evento del planner collegato, se ha una data',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `todo_notes`
--

CREATE TABLE `todo_notes` (
  `user_id` int NOT NULL,
  `body` mediumtext CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'nota veloce: appunti da smistare dopo',
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `plan_goals`
--

CREATE TABLE `plan_goals` (
  `user_id` int NOT NULL,
  `project_id` int NOT NULL,
  `active` tinyint(1) NOT NULL DEFAULT '1' COMMENT '1 = il progetto è nel piano',
  `minutes` int NOT NULL DEFAULT '0' COMMENT 'tempo da dedicargli, in minuti; i figli con tempo propio dividono questo',
  `locked` tinyint(1) NOT NULL DEFAULT '0' COMMENT 'lucchetto: quando si sposta un fratello, questo non cambia',
  `kind` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'plain' COMMENT 'plain | exam | steady | course | count',
  `priority` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'should' COMMENT 'must | should | nice',
  `start_date` date DEFAULT NULL,
  `deadline` date DEFAULT NULL COMMENT 'NULL = eredita dal primo antenato che ce l ha',
  `since` date DEFAULT NULL COMMENT 'da quando si contano i pomodori fatti',
  `items` int DEFAULT NULL COMMENT 'solo kind=count: quante voci',
  `unit_minutes` int DEFAULT NULL COMMENT 'solo kind=count: minuti per voce',
  `week_minutes` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'si ripete: minuti lun,mar,mer,gio,ven,sab,dom (lib/piano_ripete.php)',
  `repeat_until` date DEFAULT NULL COMMENT 'si ripete fino a questo giorno',
  `repeat_skip` date DEFAULT NULL COMMENT 'il giorno saltato («oggi no»)',
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `plan_paint`
--

CREATE TABLE `plan_paint` (
  `user_id` int NOT NULL,
  `project_id` int NOT NULL,
  `day` date NOT NULL COMMENT 'giorno evidenziato dall utente per questo progetto'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `plan_days`
--

CREATE TABLE `plan_days` (
  `user_id` int NOT NULL,
  `day` date NOT NULL,
  `project_id` int NOT NULL,
  `kind` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'study' COMMENT 'study | review',
  `minutes` int NOT NULL DEFAULT '0',
  `source` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'auto' COMMENT 'auto = lo ha messo il pianificatore; manual = a mano, non si tocca'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `plan_settings`
--

CREATE TABLE `plan_settings` (
  `user_id` int NOT NULL,
  `weekday_min` int DEFAULT NULL COMMENT 'NULL = usa il ritmo misurato dai pomodori',
  `weekend_min` int DEFAULT NULL,
  `rest_dow` tinyint NOT NULL DEFAULT '0' COMMENT '0 = nessun giorno di riposo, 1 lunedì … 7 domenica',
  `buffer_days` tinyint NOT NULL DEFAULT '0' COMMENT 'giorni prima di un esame solo di ripasso',
  `floor_min` smallint NOT NULL DEFAULT '15' COMMENT 'blocco minimo; sotto, la cosa salta a giorni alterni',
  `max_subjects` tinyint NOT NULL DEFAULT '3',
  `reviews` tinyint(1) NOT NULL DEFAULT '0' COMMENT 'ripassi a 1, 3 e 7 giorni',
  `overrides` text COLLATE utf8mb4_unicode_ci COMMENT 'JSON: data => minuti liberi di quel giorno',
  `week_time` text COLLATE utf8mb4_unicode_ci COMMENT 'JSON: minuti per giorno della settimana, sempre / mese / settimana (lib/piano_tempo.php)',
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `plan_templates`
--

CREATE TABLE `plan_templates` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `name` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `body` text COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'JSON: tempo, tipo e priorità per percorso di nome',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `todo_buy_categories`
--

CREATE TABLE `todo_buy_categories` (
  `id` int UNSIGNED NOT NULL,
  `user_id` int NOT NULL,
  `name` varchar(60) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `color` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '#B7AEA3',
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `university_bonuses`
--

CREATE TABLE `university_bonuses` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `name` varchar(120) NOT NULL,
  `bonus_type` varchar(20) NOT NULL DEFAULT 'fixed',
  `points` decimal(4,2) NOT NULL DEFAULT '0.00',
  `threshold_value` int DEFAULT NULL COMMENT 'Es. numero di lodi richiesto',
  `cap_points` decimal(4,2) NOT NULL DEFAULT '0.00' COMMENT 'Tetto massimo (0 = nessun tetto)',
  `is_enabled` tinyint(1) NOT NULL DEFAULT '1',
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Table `university_exams`
--

CREATE TABLE `university_exams` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `name` varchar(200) NOT NULL,
  `cfu` decimal(4,1) NOT NULL DEFAULT '0.0',
  `status` varchar(10) NOT NULL DEFAULT 'todo' COMMENT 'todo | done',
  `grade` tinyint DEFAULT NULL COMMENT '18..30, NULL se non valutato o idoneità',
  `has_honors` tinyint(1) NOT NULL DEFAULT '0' COMMENT '30 e lode',
  `is_pass_fail` tinyint(1) NOT NULL DEFAULT '0' COMMENT 'Idoneità / senza voto',
  `counts_for_graduation` tinyint(1) NOT NULL DEFAULT '1' COMMENT 'Se i CFU concorrono alla laurea',
  `exam_date` date DEFAULT NULL COMMENT 'Data superamento (per l''andamento)',
  `predicted_grade` tinyint DEFAULT NULL COMMENT 'Voto stimato per simulazione/proiezione',
  `predicted_honors` tinyint(1) NOT NULL DEFAULT '0',
  `catalog_code` varchar(60) DEFAULT NULL COMMENT 'Riferimento all''esame nel catalogo JSON',
  `ssd` varchar(20) DEFAULT NULL COMMENT 'Settore scientifico disciplinare',
  `study_year` tinyint DEFAULT NULL COMMENT 'Anno di corso (1/2/3...)',
  `national_avg` decimal(4,2) DEFAULT NULL COMMENT 'Media di corso indicativa (stile AlmaLaurea)',
  `group_id` int DEFAULT NULL COMMENT 'Gruppo esami a scelta: i CFU del gruppo contano una sola volta',
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Table `university_exam_groups`
--

CREATE TABLE `university_exam_groups` (
  `id` int NOT NULL,
  `user_id` int NOT NULL,
  `name` varchar(120) NOT NULL DEFAULT 'Gruppo',
  `group_type` enum('choice','split') NOT NULL DEFAULT 'choice',
  `cfu` decimal(4,1) NOT NULL DEFAULT '0.0' COMMENT 'CFU conteggiati una sola volta per tutto il gruppo',
  `overall_grade` tinyint DEFAULT NULL,
  `overall_honors` tinyint(1) NOT NULL DEFAULT '0',
  `overall_predicted_grade` tinyint DEFAULT NULL,
  `overall_predicted_honors` tinyint(1) NOT NULL DEFAULT '0',
  `sort_order` int NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Table `university_settings`
--

CREATE TABLE `university_settings` (
  `user_id` int NOT NULL,
  `program_key` varchar(80) DEFAULT NULL COMMENT 'Chiave del corso in exams_catalog.json (NULL = personalizzato)',
  `program_label` varchar(160) DEFAULT NULL COMMENT 'Nome del corso di laurea mostrato',
  `faculty_key` varchar(60) DEFAULT NULL COMMENT 'Chiave facoltà per i colori (es. psychology, engineering)',
  `accent_color` varchar(20) NOT NULL DEFAULT '#0A84FF' COMMENT 'Colore accento della pagina (deriva dalla facoltà, personalizzabile)',
  `total_cfu` int NOT NULL DEFAULT '180' COMMENT 'CFU necessari alla laurea',
  `grade_base` int NOT NULL DEFAULT '110' COMMENT 'Base di laurea (di norma 110)',
  `honors_value` decimal(4,2) NOT NULL DEFAULT '30.00' COMMENT 'Quanto vale un 30 e lode nella media ponderata (30, 30.5, 31, 33...)',
  `target_average` decimal(5,2) DEFAULT NULL COMMENT 'Obiettivo espresso come media esami (/30)',
  `target_source` varchar(12) NOT NULL DEFAULT 'manual' COMMENT 'manual | simulation',
  `thesis_min_points` decimal(4,2) NOT NULL DEFAULT '0.00' COMMENT 'Punti minimi della tesi',
  `thesis_max_points` decimal(4,2) NOT NULL DEFAULT '0.00' COMMENT 'Punti massimi della tesi',
  `round_half_up` tinyint(1) NOT NULL DEFAULT '1' COMMENT 'Arrotondamento base/110: 1 = commerciale, 0 = tronca',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Table `users`
--

CREATE TABLE `users` (
  `id` int NOT NULL,
  `username` varchar(50) NOT NULL,
  `email` varchar(255) DEFAULT NULL,
  `email_verified_at` datetime DEFAULT NULL COMMENT 'Quando ha confermato l''email dal link ricevuto (NULL = non ancora)',
  `lang` varchar(5) DEFAULT NULL,
  `ui_style` varchar(10) DEFAULT NULL COMMENT 'Stile delle pagine planner/diario/to do/to study: standard | paper (NULL = standard)',
  `ui_accent` varchar(10) DEFAULT NULL COMMENT 'Colore del sito: indigo | violet | teal | coral | rose (NULL = blu)',
  `password_hash` varchar(255) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_login_at` datetime DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `terms_accepted_at` datetime DEFAULT NULL COMMENT 'quando ha accettato privacy e condizioni (NULL = account precedente alla richiesta)',
  `terms_version` varchar(20) DEFAULT NULL COMMENT 'versione dei testi accettata (data, es. 2026-10-27)',
  `session_version` int NOT NULL DEFAULT '0' COMMENT 'Sale di uno quando cambia la password o esce da tutti i dispositivi (invalida le sessioni del browser aperte prima)'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Table `user_plans`
--

CREATE TABLE `user_plans` (
  `user_id` int NOT NULL,
  `piano_id` int NOT NULL DEFAULT '1',
  `subscribed_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Da quando ha questo piano',
  `free_trial_used` tinyint(1) NOT NULL DEFAULT '0',
  `monthly_audio_chars` int NOT NULL DEFAULT '0' COMMENT 'Caratteri audio (TTS) usati nel mese di mese_riferimento',
  `monthly_audio_calls` int NOT NULL DEFAULT '0' COMMENT 'Numero di richieste TTS effettuate nel mese di reference_month',
  `monthly_generated_images` int NOT NULL DEFAULT '0' COMMENT 'Immagini IA generate nel mese di mese_riferimento',
  `monthly_generated_images_calls` int NOT NULL DEFAULT '0' COMMENT 'Numero di immagini IA generate (chiamate) nel mese di reference_month',
  `monthly_text_tokens` int NOT NULL DEFAULT '0' COMMENT 'Crediti IA testuali usati nel mese di reference_month (token pesati per modello, Flash = 1)',
  `monthly_text_tokens_calls` int NOT NULL DEFAULT '0' COMMENT 'Numero di chiamate testuali IA (Gemini) effettuate nel mese di reference_month',
  `reference_month` date NOT NULL COMMENT 'Primo giorno del mese a cui si riferiscono i 3 contatori: permette di azzerarli automaticamente al cambio mese',
  `daily_goal` int NOT NULL DEFAULT '1',
  `historical_avg_tokens_per_call` decimal(10,2) DEFAULT NULL COMMENT 'Media storica (media delle medie mensili) di token spesi per chiamata IA testuale'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Table `user_roles`
--

CREATE TABLE `user_roles` (
  `user_id` int NOT NULL,
  `role_level` tinyint UNSIGNED NOT NULL DEFAULT '0',
  `assigned_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `assigned_by` int DEFAULT NULL COMMENT 'user_id di chi ha assegnato il ruolo, NULL = automatico'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table `weather_cache`
--

CREATE TABLE `weather_cache` (
  `id` int UNSIGNED NOT NULL,
  `grid_key` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'coordinate arrotondate: la cache è condivisa fra utenti vicini',
  `payload` mediumtext CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'risposta del servizio, in JSON',
  `fetched_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Indexes
--

--
-- Indexes for table `ai_credit_ledger`
--
ALTER TABLE `ai_credit_ledger`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_ai_ledger_step_reason` (`step_id`,`reason`),
  ADD KEY `idx_ai_ledger_user_month` (`user_id`,`month`),
  ADD KEY `idx_ai_ledger_job` (`job_id`);

--
-- Indexes for table `ai_jobs`
--
ALTER TABLE `ai_jobs`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_ai_jobs_request` (`user_id`,`request_id`),
  ADD UNIQUE KEY `uq_ai_jobs_active_user` (`active_user_id`),
  ADD KEY `idx_ai_jobs_user_status` (`user_id`,`status`),
  ADD KEY `idx_ai_jobs_status_tick` (`status`,`last_tick_at`),
  ADD KEY `idx_ai_jobs_context` (`context_type`,`context_id`);

--
-- Indexes for table `ai_job_steps`
--
ALTER TABLE `ai_job_steps`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_ai_steps_seq` (`job_id`,`seq`),
  ADD KEY `idx_ai_steps_job_status` (`job_id`,`status`,`seq`),
  ADD KEY `idx_ai_steps_claim` (`status`,`claimed_at`);

--
-- Indexes for table `ai_perf_stats`
--
ALTER TABLE `ai_perf_stats`
  ADD PRIMARY KEY (`mode`);

--
-- Indexes for table `contacts`
--
ALTER TABLE `contacts`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_contact_email` (`user_id`,`email`),
  ADD KEY `idx_contact_name` (`user_id`,`name`);

--
-- Indexes for table `diary_list_items`
--
ALTER TABLE `diary_list_items`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_dli_user_date` (`user_id`,`entry_date`,`list_type`,`sort_order`);

--
-- Indexes for table `diary_settings`
--
ALTER TABLE `diary_settings`
  ADD PRIMARY KEY (`user_id`);

--
-- Indexes for table `event_guests`
--
ALTER TABLE `event_guests`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_guest` (`event_id`,`email`),
  ADD KEY `idx_guest_user` (`user_id`);

--
-- Indexes for table `fc_games`
--
ALTER TABLE `fc_games`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_games_user_date` (`user_id`,`game_date`),
  ADD KEY `idx_games_parent` (`parent_id`),
  ADD KEY `idx_games_kind` (`user_id`,`kind`,`game_date`),
  ADD KEY `fk_games_course` (`course_id`);

--
-- Indexes for table `fc_game_durations`
--
ALTER TABLE `fc_game_durations`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_durata_sessione_game` (`game_id`);

--
-- Indexes for table `fc_goals`
--
ALTER TABLE `fc_goals`
  ADD PRIMARY KEY (`user_id`);

--
-- Indexes for table `fc_image_meta`
--
ALTER TABLE `fc_image_meta`
  ADD PRIMARY KEY (`filename`);

--
-- Indexes for table `fc_settings`
--
ALTER TABLE `fc_settings`
  ADD PRIMARY KEY (`user_id`);

--
-- Indexes for table `fc_study_ai`
--
ALTER TABLE `fc_study_ai`
  ADD PRIMARY KEY (`card_id`);

--
-- Indexes for table `fc_study_ai_child`
--
ALTER TABLE `fc_study_ai_child`
  ADD PRIMARY KEY (`child_id`);

--
-- Indexes for table `fc_study_cards`
--
ALTER TABLE `fc_study_cards`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_fc_images_category` (`category_id`);

--
-- Indexes for table `fc_study_decks`
--
ALTER TABLE `fc_study_decks`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_fc_categories_user` (`user_id`),
  ADD KEY `idx_fc_cat_user_archived` (`user_id`,`archived`);

--
-- Indexes for table `fc_study_deck_projects`
--
ALTER TABLE `fc_study_deck_projects`
  ADD PRIMARY KEY (`project_id`),
  ADD UNIQUE KEY `uniq_fc_category` (`fc_category_id`);

--
-- Indexes for table `fc_study_examples`
--
ALTER TABLE `fc_study_examples`
  ADD PRIMARY KEY (`id`),
  ADD KEY `fk_ex_parent` (`parent_id`),
  ADD KEY `fk_ex_child` (`child_id`);

--
-- Indexes for table `fc_study_favorites`
--
ALTER TABLE `fc_study_favorites`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_fav_padre` (`user_id`,`fc_image_id`),
  ADD UNIQUE KEY `uq_fav_figlio` (`user_id`,`fc_child_id`),
  ADD KEY `fk_user_favorites_fc_image` (`fc_image_id`),
  ADD KEY `fk_user_favorites_fc_child` (`fc_child_id`);

--
-- Indexes for table `fc_study_game_decks`
--
ALTER TABLE `fc_study_game_decks`
  ADD PRIMARY KEY (`game_id`,`fc_category_id`),
  ADD KEY `fk_gfc_category` (`fc_category_id`);

--
-- Indexes for table `fc_study_learnt`
--
ALTER TABLE `fc_study_learnt`
  ADD PRIMARY KEY (`user_id`,`fc_image_id`,`is_child`);

--
-- Indexes for table `fc_study_plays`
--
ALTER TABLE `fc_study_plays`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_pos_parent` (`game_id`,`position`,`fc_image_id`),
  ADD UNIQUE KEY `uniq_pos_child` (`game_id`,`position`,`fc_child_id`),
  ADD KEY `idx_fc_gameplays_game` (`game_id`),
  ADD KEY `idx_fc_gameplays_fc_image` (`fc_image_id`),
  ADD KEY `fk_fc_gameplays_fc_child` (`fc_child_id`);

--
-- Indexes for table `fc_study_sequence`
--
ALTER TABLE `fc_study_sequence`
  ADD PRIMARY KEY (`game_id`,`position`),
  ADD KEY `fk_fc_game_sequence_image` (`fc_image_id`);

--
-- Indexes for table `fc_study_subcards`
--
ALTER TABLE `fc_study_subcards`
  ADD PRIMARY KEY (`id_child`);

--
-- Indexes for table `fc_vocab_cards`
--
ALTER TABLE `fc_vocab_cards`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_vcard_category` (`category_id`);

--
-- Indexes for table `fc_vocab_courses`
--
ALTER TABLE `fc_vocab_courses`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_course_pair` (`user_id`,`known_lang`,`learn_lang`),
  ADD KEY `idx_course_project` (`project_id`);

--
-- Indexes for table `fc_vocab_decks`
--
ALTER TABLE `fc_vocab_decks`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_vdeck_user` (`user_id`,`archived`),
  ADD KEY `idx_vdeck_course` (`course_id`);

--
-- Indexes for table `fc_vocab_examples`
--
ALTER TABLE `fc_vocab_examples`
  ADD PRIMARY KEY (`id`),
  ADD KEY `fk_vex_parent` (`parent_id`),
  ADD KEY `fk_vex_child` (`child_id`);

--
-- Indexes for table `fc_vocab_favorites`
--
ALTER TABLE `fc_vocab_favorites`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_vfav_padre` (`user_id`,`fc_image_id`),
  ADD UNIQUE KEY `uq_vfav_figlio` (`user_id`,`fc_child_id`),
  ADD KEY `fk_vfav_card` (`fc_image_id`),
  ADD KEY `fk_vfav_child` (`fc_child_id`);

--
-- Indexes for table `fc_vocab_game_decks`
--
ALTER TABLE `fc_vocab_game_decks`
  ADD PRIMARY KEY (`game_id`,`fc_category_id`),
  ADD KEY `fk_gc_category` (`fc_category_id`);

--
-- Indexes for table `fc_vocab_learnt`
--
ALTER TABLE `fc_vocab_learnt`
  ADD PRIMARY KEY (`user_id`,`fc_image_id`,`is_child`),
  ADD KEY `image_id` (`fc_image_id`);

--
-- Indexes for table `fc_vocab_plays`
--
ALTER TABLE `fc_vocab_plays`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_vplay_parent` (`game_id`,`position`,`fc_image_id`),
  ADD UNIQUE KEY `uq_vplay_child` (`game_id`,`position`,`fc_child_id`),
  ADD KEY `idimmagine` (`fc_image_id`),
  ADD KEY `idpartita` (`game_id`),
  ADD KEY `fk_gameplays_child` (`fc_child_id`);

--
-- Indexes for table `fc_vocab_sequence`
--
ALTER TABLE `fc_vocab_sequence`
  ADD PRIMARY KEY (`game_id`,`position`),
  ADD KEY `fk_vseq_card` (`fc_image_id`);

--
-- Indexes for table `fc_vocab_subcards`
--
ALTER TABLE `fc_vocab_subcards`
  ADD PRIMARY KEY (`id_child`),
  ADD KEY `fk_english_child_parent` (`parent_id`);

--
-- Indexes for table `friends`
--
ALTER TABLE `friends`
  ADD PRIMARY KEY (`user_id_a`,`user_id_b`),
  ADD KEY `idx_friends_b` (`user_id_b`);

--
-- Indexes for table `friends_notifications`
--
ALTER TABLE `friends_notifications`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_notification` (`from_user_id`,`to_user_id`,`is_accepted`),
  ADD KEY `idx_fn_to` (`to_user_id`,`is_read`),
  ADD KEY `idx_fn_from` (`from_user_id`);

--
-- Indexes for table `google_calendar_accounts`
--
ALTER TABLE `google_calendar_accounts`
  ADD PRIMARY KEY (`user_id`);

--
-- Indexes for table `google_calendar_map`
--
ALTER TABLE `google_calendar_map`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_gcm` (`user_id`,`google_ref`),
  ADD KEY `idx_gcm_cal` (`calendar_id`);

--
-- Indexes for table `google_sync_log`
--
ALTER TABLE `google_sync_log`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_gsl_user` (`user_id`,`created_at`);

--
-- Indexes for table `google_sync_queue`
--
ALTER TABLE `google_sync_queue`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_gsq_user` (`user_id`,`created_at`);

--
-- Indexes for table `habits`
--
ALTER TABLE `habits`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_habits_user` (`user_id`,`is_archived`,`sort_order`),
  ADD KEY `idx_habits_category` (`category_id`);

--
-- Indexes for table `habit_achievements`
--
ALTER TABLE `habit_achievements`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_hach_code` (`code`);

--
-- Indexes for table `habit_categories`
--
ALTER TABLE `habit_categories`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_hcat_user_slug` (`user_id`,`slug`),
  ADD KEY `idx_hcat_user` (`user_id`,`sort_order`);

--
-- Indexes for table `habit_daily_journal`
--
ALTER TABLE `habit_daily_journal`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_hjournal_user_date` (`user_id`,`entry_date`);

--
-- Indexes for table `habit_logs`
--
ALTER TABLE `habit_logs`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_hlog_habit_date` (`habit_id`,`log_date`),
  ADD KEY `idx_hlog_user_date` (`user_id`,`log_date`),
  ADD KEY `idx_hlog_date_status` (`log_date`,`status`);

--
-- Indexes for table `habit_log_events`
--
ALTER TABLE `habit_log_events`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_hev_habit_date` (`habit_id`,`log_date`),
  ADD KEY `idx_hev_user_time` (`user_id`,`created_at`);

--
-- Indexes for table `habit_reminders`
--
ALTER TABLE `habit_reminders`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_hrem_habit` (`habit_id`),
  ADD KEY `idx_hrem_due` (`is_enabled`,`remind_at`),
  ADD KEY `fk_hrem_user` (`user_id`);

--
-- Indexes for table `habit_settings`
--
ALTER TABLE `habit_settings`
  ADD PRIMARY KEY (`user_id`);

--
-- Indexes for table `habit_streak_records`
--
ALTER TABLE `habit_streak_records`
  ADD PRIMARY KEY (`habit_id`),
  ADD KEY `idx_hsr_user` (`user_id`);

--
-- Indexes for table `habit_user_achievements`
--
ALTER TABLE `habit_user_achievements`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_hua` (`user_id`,`achievement_id`,`habit_id`),
  ADD KEY `idx_hua_user` (`user_id`,`unlocked_at`),
  ADD KEY `fk_hua_ach` (`achievement_id`),
  ADD KEY `fk_hua_habit` (`habit_id`);

--
-- Indexes for table `login_attempts`
--
ALTER TABLE `login_attempts`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_identifier_time` (`identifier`,`attempted_at`),
  ADD KEY `idx_ip_time` (`ip_address`,`attempted_at`);

--
-- Indexes for table `pill_doses`
--
ALTER TABLE `pill_doses`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `presa_unica` (`plan_id`,`due_date`,`due_time`,`seq`),
  ADD KEY `user_giorno` (`user_id`,`due_date`);

--
-- Indexes for table `pill_plans`
--
ALTER TABLE `pill_plans`
  ADD PRIMARY KEY (`id`),
  ADD KEY `user_id` (`user_id`);

--
-- Indexes for table `place_cache`
--
ALTER TABLE `place_cache`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_ricerca` (`q_key`),
  ADD KEY `idx_eta` (`fetched_at`);

--
-- Indexes for table `planner_calendars`
--
ALTER TABLE `planner_calendars`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_cal_user` (`user_id`,`sort_order`),
  ADD KEY `idx_cal_google` (`user_id`,`google_ref`(64));

--
-- Indexes for table `planner_categories`
--
ALTER TABLE `planner_categories`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_pcat_user` (`user_id`,`sort_order`);

--
-- Indexes for table `planner_category_keywords`
--
ALTER TABLE `planner_category_keywords`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_pkw_user_keyword` (`user_id`,`keyword`) COMMENT 'una parola appartiene a una sola categoria',
  ADD KEY `idx_pkw_cat` (`category_id`);

--
-- Indexes for table `planner_events`
--
ALTER TABLE `planner_events`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_pev_user_date` (`user_id`,`event_date`),
  ADD KEY `idx_pev_user_title` (`user_id`,`title`(40)),
  ADD KEY `idx_pev_series` (`series_id`),
  ADD KEY `idx_pev_habit` (`habit_id`,`event_date`),
  ADD KEY `idx_pev_project` (`project_id`),
  ADD KEY `idx_pev_google` (`google_event_id`(64)),
  ADD KEY `idx_pev_gsync` (`user_id`,`google_synced_at`),
  ADD KEY `idx_pev_calendar` (`user_id`,`calendar_id`),
  ADD KEY `idx_gc_event` (`user_id`,`google_event_id`),
  ADD KEY `idx_pev_gsource` (`user_id`,`google_source_ref`),
  ADD KEY `idx_pe_user_periodo` (`user_id`,`event_date`,`end_date`),
  ADD KEY `idx_pe_esame` (`user_id`,`study_exam_id`);

--
-- Indexes for table `planner_places`
--
ALTER TABLE `planner_places`
  ADD PRIMARY KEY (`id`),
  ADD KEY `user_id` (`user_id`);

--
-- Indexes for table `planner_priorities`
--
ALTER TABLE `planner_priorities`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_pprio_slot` (`user_id`,`priority_date`,`position`);

--
-- Indexes for table `planner_routines`
--
ALTER TABLE `planner_routines`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_prout_user` (`user_id`,`sort_order`);

--
-- Indexes for table `planner_routine_items`
--
ALTER TABLE `planner_routine_items`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_prit_routine` (`routine_id`,`sort_order`),
  ADD KEY `idx_prit_user` (`user_id`);

--
-- Indexes for table `planner_settings`
--
ALTER TABLE `planner_settings`
  ADD PRIMARY KEY (`user_id`);

--
-- Indexes for table `planner_weeks`
--
ALTER TABLE `planner_weeks`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_pweek` (`user_id`,`week_start`);

--
-- Indexes for table `planner_week_lists`
--
ALTER TABLE `planner_week_lists`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_pwlist` (`user_id`,`week_start`,`list_type`);

--
-- Indexes for table `planner_week_list_items`
--
ALTER TABLE `planner_week_list_items`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_pwli_list` (`list_id`,`sort_order`),
  ADD KEY `idx_pwli_user` (`user_id`);

--
-- Indexes for table `plans`
--
ALTER TABLE `plans`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `pomodoro_current_breaks`
--
ALTER TABLE `pomodoro_current_breaks`
  ADD PRIMARY KEY (`user_id`),
  ADD KEY `idx_pausa_progetto` (`project_id`);

--
-- Indexes for table `pomodoro_custom_durations`
--
ALTER TABLE `pomodoro_custom_durations`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_durata_utente` (`user_id`,`type`,`minutes`),
  ADD KEY `idx_durate_user` (`user_id`);

--
-- Indexes for table `pomodoro_sessions`
--
ALTER TABLE `pomodoro_sessions`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_sessioni_user_inizio` (`user_id`,`start_time`),
  ADD KEY `idx_sessioni_progetto` (`project_id`),
  ADD KEY `idx_sessioni_durata` (`duration_seconds`),
  ADD KEY `idx_sessioni_precedente` (`previous_session_id`),
  ADD KEY `idx_sessioni_radice` (`root_session_id`);

--
-- Indexes for table `pomodoro_settings`
--
ALTER TABLE `pomodoro_settings`
  ADD PRIMARY KEY (`user_id`);

--
-- Indexes for table `projects`
--
ALTER TABLE `projects`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_progetti_user` (`user_id`),
  ADD KEY `idx_progetti_parent_order` (`parent_id`,`custom_order`),
  ADD KEY `idx_proj_fav` (`user_id`,`is_favorite`),
  ADD KEY `idx_proj_study_evento` (`user_id`,`study_event_id`,`study_start`),
  ADD KEY `idx_proj_ripasso` (`user_id`,`study_ripasso_di`);

--
-- Indexes for table `push_subscriptions`
--
ALTER TABLE `push_subscriptions`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_push_endpoint` (`endpoint`),
  ADD KEY `idx_push_user` (`user_id`);

--
-- Indexes for table `rate_limits`
--
ALTER TABLE `rate_limits`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_rate_bucket_time` (`bucket`,`created_at`);

--
-- Indexes for table `remember_tokens`
--
ALTER TABLE `remember_tokens`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uniq_selector` (`selector`),
  ADD KEY `idx_remember_tokens_user_id` (`user_id`);

--
-- Indexes for table `roles`
--
ALTER TABLE `roles`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_roles_level` (`level`),
  ADD UNIQUE KEY `uq_roles_code` (`code`);

--
-- Indexes for table `security_audit_log`
--
ALTER TABLE `security_audit_log`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_audit_user_time` (`user_id`,`created_at`),
  ADD KEY `idx_audit_action` (`action`,`created_at`);

--
-- Indexes for table `study_templates`
--
ALTER TABLE `study_templates`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_st_user` (`user_id`,`name`);

--
-- Indexes for table `todos`
--
ALTER TABLE `todos`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_todo_user_due` (`user_id`,`due_date`,`due_time`),
  ADD KEY `idx_todo_user_done` (`user_id`,`is_done`,`done_at`),
  ADD KEY `idx_todo_parent` (`parent_id`),
  ADD KEY `idx_todo_project` (`project_id`),
  ADD KEY `idx_todo_event` (`planner_event_id`),
  ADD KEY `idx_lista` (`user_id`,`list_type`,`is_done`),
  ADD KEY `idx_buy` (`user_id`,`list_type`,`buy_category_id`,`buy_priority`);

--
-- Indexes for table `todo_notes`
--
ALTER TABLE `todo_notes`
  ADD PRIMARY KEY (`user_id`);

--
-- Indexes for table `plan_goals`
--
ALTER TABLE `plan_goals`
  ADD PRIMARY KEY (`user_id`,`project_id`);

--
-- Indexes for table `plan_paint`
--
ALTER TABLE `plan_paint`
  ADD PRIMARY KEY (`user_id`,`project_id`,`day`),
  ADD KEY `idx_day` (`user_id`,`day`);

--
-- Indexes for table `plan_days`
--
ALTER TABLE `plan_days`
  ADD PRIMARY KEY (`user_id`,`day`,`project_id`,`kind`),
  ADD KEY `idx_proj` (`user_id`,`project_id`);

--
-- Indexes for table `plan_settings`
--
ALTER TABLE `plan_settings`
  ADD PRIMARY KEY (`user_id`);

--
-- Indexes for table `plan_templates`
--
ALTER TABLE `plan_templates`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_user` (`user_id`);

--
-- Indexes for table `todo_buy_categories`
--
ALTER TABLE `todo_buy_categories`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_utente_nome` (`user_id`,`name`),
  ADD KEY `idx_utente` (`user_id`,`sort_order`);

--
-- Indexes for table `university_bonuses`
--
ALTER TABLE `university_bonuses`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_unibonus_user_order` (`user_id`,`sort_order`);

--
-- Indexes for table `university_exams`
--
ALTER TABLE `university_exams`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_uniexams_user_order` (`user_id`,`sort_order`),
  ADD KEY `idx_uniexams_user_status` (`user_id`,`status`),
  ADD KEY `idx_uniexams_group` (`group_id`);

--
-- Indexes for table `university_exam_groups`
--
ALTER TABLE `university_exam_groups`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_unigroups_user` (`user_id`,`sort_order`);

--
-- Indexes for table `university_settings`
--
ALTER TABLE `university_settings`
  ADD PRIMARY KEY (`user_id`);

--
-- Indexes for table `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `username` (`username`),
  ADD UNIQUE KEY `uniq_email` (`email`);

--
-- Indexes for table `user_plans`
--
ALTER TABLE `user_plans`
  ADD PRIMARY KEY (`user_id`),
  ADD KEY `idx_user_piano_piano_id` (`piano_id`);

--
-- Indexes for table `user_roles`
--
ALTER TABLE `user_roles`
  ADD PRIMARY KEY (`user_id`),
  ADD KEY `idx_user_roles_level` (`role_level`);

--
-- Indexes for table `weather_cache`
--
ALTER TABLE `weather_cache`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_weather_grid` (`grid_key`),
  ADD KEY `idx_weather_time` (`fetched_at`);

--
-- AUTO_INCREMENT
--

--
-- AUTO_INCREMENT for table `ai_credit_ledger`
--
ALTER TABLE `ai_credit_ledger`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `ai_jobs`
--
ALTER TABLE `ai_jobs`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `ai_job_steps`
--
ALTER TABLE `ai_job_steps`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `contacts`
--
ALTER TABLE `contacts`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `diary_list_items`
--
ALTER TABLE `diary_list_items`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `event_guests`
--
ALTER TABLE `event_guests`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fc_games`
--
ALTER TABLE `fc_games`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fc_game_durations`
--
ALTER TABLE `fc_game_durations`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fc_study_cards`
--
ALTER TABLE `fc_study_cards`
  MODIFY `id` bigint NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fc_study_decks`
--
ALTER TABLE `fc_study_decks`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fc_study_examples`
--
ALTER TABLE `fc_study_examples`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fc_study_favorites`
--
ALTER TABLE `fc_study_favorites`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fc_study_plays`
--
ALTER TABLE `fc_study_plays`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fc_study_subcards`
--
ALTER TABLE `fc_study_subcards`
  MODIFY `id_child` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fc_vocab_cards`
--
ALTER TABLE `fc_vocab_cards`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fc_vocab_courses`
--
ALTER TABLE `fc_vocab_courses`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fc_vocab_decks`
--
ALTER TABLE `fc_vocab_decks`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fc_vocab_examples`
--
ALTER TABLE `fc_vocab_examples`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fc_vocab_favorites`
--
ALTER TABLE `fc_vocab_favorites`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fc_vocab_plays`
--
ALTER TABLE `fc_vocab_plays`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `fc_vocab_subcards`
--
ALTER TABLE `fc_vocab_subcards`
  MODIFY `id_child` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `friends_notifications`
--
ALTER TABLE `friends_notifications`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `google_calendar_map`
--
ALTER TABLE `google_calendar_map`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `google_sync_log`
--
ALTER TABLE `google_sync_log`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `google_sync_queue`
--
ALTER TABLE `google_sync_queue`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `habits`
--
ALTER TABLE `habits`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `habit_achievements`
--
ALTER TABLE `habit_achievements`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `habit_categories`
--
ALTER TABLE `habit_categories`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `habit_daily_journal`
--
ALTER TABLE `habit_daily_journal`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `habit_logs`
--
ALTER TABLE `habit_logs`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `habit_log_events`
--
ALTER TABLE `habit_log_events`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `habit_reminders`
--
ALTER TABLE `habit_reminders`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `habit_user_achievements`
--
ALTER TABLE `habit_user_achievements`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `login_attempts`
--
ALTER TABLE `login_attempts`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `pill_doses`
--
ALTER TABLE `pill_doses`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `pill_plans`
--
ALTER TABLE `pill_plans`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `place_cache`
--
ALTER TABLE `place_cache`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `planner_calendars`
--
ALTER TABLE `planner_calendars`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `planner_categories`
--
ALTER TABLE `planner_categories`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `planner_category_keywords`
--
ALTER TABLE `planner_category_keywords`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `planner_events`
--
ALTER TABLE `planner_events`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `planner_places`
--
ALTER TABLE `planner_places`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `planner_priorities`
--
ALTER TABLE `planner_priorities`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `planner_routines`
--
ALTER TABLE `planner_routines`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `planner_routine_items`
--
ALTER TABLE `planner_routine_items`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `planner_weeks`
--
ALTER TABLE `planner_weeks`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `planner_week_lists`
--
ALTER TABLE `planner_week_lists`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `planner_week_list_items`
--
ALTER TABLE `planner_week_list_items`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `plans`
--
ALTER TABLE `plans`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `pomodoro_custom_durations`
--
ALTER TABLE `pomodoro_custom_durations`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `pomodoro_sessions`
--
ALTER TABLE `pomodoro_sessions`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `projects`
--
ALTER TABLE `projects`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `push_subscriptions`
--
ALTER TABLE `push_subscriptions`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `rate_limits`
--
ALTER TABLE `rate_limits`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `remember_tokens`
--
ALTER TABLE `remember_tokens`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `roles`
--
ALTER TABLE `roles`
  MODIFY `id` tinyint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `security_audit_log`
--
ALTER TABLE `security_audit_log`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `study_templates`
--
ALTER TABLE `study_templates`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `todos`
--
ALTER TABLE `todos`
  MODIFY `id` bigint UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `plan_templates`
--
ALTER TABLE `plan_templates`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `todo_buy_categories`
--
ALTER TABLE `todo_buy_categories`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `university_bonuses`
--
ALTER TABLE `university_bonuses`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `university_exams`
--
ALTER TABLE `university_exams`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `university_exam_groups`
--
ALTER TABLE `university_exam_groups`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `users`
--
ALTER TABLE `users`
  MODIFY `id` int NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `weather_cache`
--
ALTER TABLE `weather_cache`
  MODIFY `id` int UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- Foreign keys
--

--
-- Foreign keys for table `ai_credit_ledger`
--
ALTER TABLE `ai_credit_ledger`
  ADD CONSTRAINT `fk_ai_ledger_job` FOREIGN KEY (`job_id`) REFERENCES `ai_jobs` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_ai_ledger_step` FOREIGN KEY (`step_id`) REFERENCES `ai_job_steps` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_ai_ledger_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `ai_jobs`
--
ALTER TABLE `ai_jobs`
  ADD CONSTRAINT `fk_ai_jobs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `ai_job_steps`
--
ALTER TABLE `ai_job_steps`
  ADD CONSTRAINT `fk_ai_steps_job` FOREIGN KEY (`job_id`) REFERENCES `ai_jobs` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_games`
--
ALTER TABLE `fc_games`
  ADD CONSTRAINT `fk_games_course` FOREIGN KEY (`course_id`) REFERENCES `fc_vocab_courses` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_settings`
--
ALTER TABLE `fc_settings`
  ADD CONSTRAINT `fk_fc_settings_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_game_durations`
--
ALTER TABLE `fc_game_durations`
  ADD CONSTRAINT `fk_durata_sessione_game` FOREIGN KEY (`game_id`) REFERENCES `fc_games` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_study_deck_projects`
--
ALTER TABLE `fc_study_deck_projects`
  ADD CONSTRAINT `fk_pcf_categoria` FOREIGN KEY (`fc_category_id`) REFERENCES `fc_study_decks` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_pcf_progetto` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_study_examples`
--
ALTER TABLE `fc_study_examples`
  ADD CONSTRAINT `fk_ex_child` FOREIGN KEY (`child_id`) REFERENCES `fc_study_subcards` (`id_child`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_ex_parent` FOREIGN KEY (`parent_id`) REFERENCES `fc_study_cards` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_study_favorites`
--
ALTER TABLE `fc_study_favorites`
  ADD CONSTRAINT `fk_user_favorites_fc_child` FOREIGN KEY (`fc_child_id`) REFERENCES `fc_study_subcards` (`id_child`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_user_favorites_fc_image` FOREIGN KEY (`fc_image_id`) REFERENCES `fc_study_cards` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_study_game_decks`
--
ALTER TABLE `fc_study_game_decks`
  ADD CONSTRAINT `fk_gfc_category` FOREIGN KEY (`fc_category_id`) REFERENCES `fc_study_decks` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_gfc_game` FOREIGN KEY (`game_id`) REFERENCES `fc_games` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_study_plays`
--
ALTER TABLE `fc_study_plays`
  ADD CONSTRAINT `fk_fc_gameplays_fc_child` FOREIGN KEY (`fc_child_id`) REFERENCES `fc_study_subcards` (`id_child`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_fc_gameplays_fc_image` FOREIGN KEY (`fc_image_id`) REFERENCES `fc_study_cards` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_fc_gameplays_game` FOREIGN KEY (`game_id`) REFERENCES `fc_games` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_study_sequence`
--
ALTER TABLE `fc_study_sequence`
  ADD CONSTRAINT `fk_fc_game_sequence_game` FOREIGN KEY (`game_id`) REFERENCES `fc_games` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_fc_game_sequence_image` FOREIGN KEY (`fc_image_id`) REFERENCES `fc_study_cards` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_vocab_courses`
--
ALTER TABLE `fc_vocab_courses`
  ADD CONSTRAINT `fk_course_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_course_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_vocab_decks`
--
ALTER TABLE `fc_vocab_decks`
  ADD CONSTRAINT `fk_vdeck_course` FOREIGN KEY (`course_id`) REFERENCES `fc_vocab_courses` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_vocab_examples`
--
ALTER TABLE `fc_vocab_examples`
  ADD CONSTRAINT `fk_vex_child` FOREIGN KEY (`child_id`) REFERENCES `fc_vocab_subcards` (`id_child`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_vex_parent` FOREIGN KEY (`parent_id`) REFERENCES `fc_vocab_cards` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_vocab_favorites`
--
ALTER TABLE `fc_vocab_favorites`
  ADD CONSTRAINT `fk_vfav_card` FOREIGN KEY (`fc_image_id`) REFERENCES `fc_vocab_cards` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_vfav_child` FOREIGN KEY (`fc_child_id`) REFERENCES `fc_vocab_subcards` (`id_child`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_vocab_game_decks`
--
ALTER TABLE `fc_vocab_game_decks`
  ADD CONSTRAINT `fk_vgd_game` FOREIGN KEY (`game_id`) REFERENCES `fc_games` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_vocab_learnt`
--
ALTER TABLE `fc_vocab_learnt`
  ADD CONSTRAINT `fc_vocab_learnt_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_vocab_plays`
--
ALTER TABLE `fc_vocab_plays`
  ADD CONSTRAINT `fk_gameplays_child` FOREIGN KEY (`fc_child_id`) REFERENCES `fc_vocab_subcards` (`id_child`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_gameplays_game` FOREIGN KEY (`game_id`) REFERENCES `fc_games` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_gameplays_image` FOREIGN KEY (`fc_image_id`) REFERENCES `fc_vocab_cards` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_vocab_sequence`
--
ALTER TABLE `fc_vocab_sequence`
  ADD CONSTRAINT `fk_vseq_card` FOREIGN KEY (`fc_image_id`) REFERENCES `fc_vocab_cards` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_vseq_game` FOREIGN KEY (`game_id`) REFERENCES `fc_games` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_vocab_subcards`
--
ALTER TABLE `fc_vocab_subcards`
  ADD CONSTRAINT `fk_english_child_parent` FOREIGN KEY (`parent_id`) REFERENCES `fc_vocab_cards` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `friends`
--
ALTER TABLE `friends`
  ADD CONSTRAINT `fk_friends_user_a` FOREIGN KEY (`user_id_a`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_friends_user_b` FOREIGN KEY (`user_id_b`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `friends_notifications`
--
ALTER TABLE `friends_notifications`
  ADD CONSTRAINT `fk_fn_from_user` FOREIGN KEY (`from_user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_fn_to_user` FOREIGN KEY (`to_user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `habits`
--
ALTER TABLE `habits`
  ADD CONSTRAINT `fk_habits_category` FOREIGN KEY (`category_id`) REFERENCES `habit_categories` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_habits_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `habit_daily_journal`
--
ALTER TABLE `habit_daily_journal`
  ADD CONSTRAINT `fk_hjournal_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `habit_logs`
--
ALTER TABLE `habit_logs`
  ADD CONSTRAINT `fk_hlog_habit` FOREIGN KEY (`habit_id`) REFERENCES `habits` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_hlog_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `habit_log_events`
--
ALTER TABLE `habit_log_events`
  ADD CONSTRAINT `fk_hev_habit` FOREIGN KEY (`habit_id`) REFERENCES `habits` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_hev_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `habit_reminders`
--
ALTER TABLE `habit_reminders`
  ADD CONSTRAINT `fk_hrem_habit` FOREIGN KEY (`habit_id`) REFERENCES `habits` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_hrem_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `habit_settings`
--
ALTER TABLE `habit_settings`
  ADD CONSTRAINT `fk_hset_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `habit_streak_records`
--
ALTER TABLE `habit_streak_records`
  ADD CONSTRAINT `fk_hsr_habit` FOREIGN KEY (`habit_id`) REFERENCES `habits` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_hsr_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `habit_user_achievements`
--
ALTER TABLE `habit_user_achievements`
  ADD CONSTRAINT `fk_hua_ach` FOREIGN KEY (`achievement_id`) REFERENCES `habit_achievements` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_hua_habit` FOREIGN KEY (`habit_id`) REFERENCES `habits` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_hua_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `pomodoro_current_breaks`
--
ALTER TABLE `pomodoro_current_breaks`
  ADD CONSTRAINT `fk_pausa_progetto` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_pausa_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `pomodoro_custom_durations`
--
ALTER TABLE `pomodoro_custom_durations`
  ADD CONSTRAINT `fk_durate_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `pomodoro_sessions`
--
ALTER TABLE `pomodoro_sessions`
  ADD CONSTRAINT `fk_sessioni_precedente` FOREIGN KEY (`previous_session_id`) REFERENCES `pomodoro_sessions` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_sessioni_progetto` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_sessioni_radice` FOREIGN KEY (`root_session_id`) REFERENCES `pomodoro_sessions` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_sessioni_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `pomodoro_settings`
--
ALTER TABLE `pomodoro_settings`
  ADD CONSTRAINT `fk_impostazioni_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `projects`
--
ALTER TABLE `projects`
  ADD CONSTRAINT `fk_progetti_parent` FOREIGN KEY (`parent_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_progetti_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `push_subscriptions`
--
ALTER TABLE `push_subscriptions`
  ADD CONSTRAINT `fk_push_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `remember_tokens`
--
ALTER TABLE `remember_tokens`
  ADD CONSTRAINT `fk_remember_tokens_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `university_bonuses`
--
ALTER TABLE `university_bonuses`
  ADD CONSTRAINT `fk_unibonus_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `university_exams`
--
ALTER TABLE `university_exams`
  ADD CONSTRAINT `fk_uniexams_group` FOREIGN KEY (`group_id`) REFERENCES `university_exam_groups` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_uniexams_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `university_exam_groups`
--
ALTER TABLE `university_exam_groups`
  ADD CONSTRAINT `fk_unigroups_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `university_settings`
--
ALTER TABLE `university_settings`
  ADD CONSTRAINT `fk_unisettings_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `user_plans`
--
ALTER TABLE `user_plans`
  ADD CONSTRAINT `fk_user_piano_piano` FOREIGN KEY (`piano_id`) REFERENCES `plans` (`id`),
  ADD CONSTRAINT `fk_user_piano_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `plan_goals`
--
ALTER TABLE `plan_goals`
  ADD CONSTRAINT `fk_plan_goals_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_plan_goals_proj` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `plan_paint`
--
ALTER TABLE `plan_paint`
  ADD CONSTRAINT `fk_plan_paint_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_plan_paint_proj` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `plan_days`
--
ALTER TABLE `plan_days`
  ADD CONSTRAINT `fk_plan_days_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_plan_days_proj` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `plan_settings`
--
ALTER TABLE `plan_settings`
  ADD CONSTRAINT `fk_plan_settings_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `plan_templates`
--
ALTER TABLE `plan_templates`
  ADD CONSTRAINT `fk_plan_templates_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_study_records`
--
ALTER TABLE `fc_study_records`
  ADD CONSTRAINT `fk_study_records_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Foreign keys for table `fc_vocab_records`
--
ALTER TABLE `fc_vocab_records`
  ADD CONSTRAINT `fk_vocab_records_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_vocab_records_course` FOREIGN KEY (`course_id`) REFERENCES `fc_vocab_courses` (`id`) ON DELETE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;

-- Home personalizzabile (migrazione 2026-10-27_home.sql)


CREATE TABLE IF NOT EXISTS `home_layout` (
  `user_id` int NOT NULL,
  `layout` text NOT NULL COMMENT 'JSON: [{id, on}] nell''ordine in cui compaiono i riquadri',
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fc_quick_drafts` (
  `id` int UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `front` varchar(500) NOT NULL COMMENT 'il fronte scritto al volo; il retro e il mazzo si scelgono dopo',
  `back` varchar(2000) NOT NULL DEFAULT '',
  `deck_id` int UNSIGNED DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Diario con IA e memoria della spesa (migrazione 2026-10-27_diario_ai_buy_memory.sql)

CREATE TABLE IF NOT EXISTS `diary_ai_books` (
  `id` int UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `titolo` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `periodo_da` date NOT NULL,
  `periodo_a` date NOT NULL,
  `unito_a` int UNSIGNED DEFAULT NULL COMMENT 'il libro precedente che questo continua e riordina',
  `stato` enum('scrittura','fatto') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'scrittura',
  `piano` longtext COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'il piano dei capitoli deciso dall IA',
  `capitoli` longtext COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'i capitoli scritti finora',
  `crediti` int UNSIGNED NOT NULL DEFAULT '0' COMMENT 'crediti IA spesi per questo libro',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_utente` (`user_id`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `diary_ai_reports` (
  `id` int UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `anno` smallint UNSIGNED NOT NULL,
  `trimestre` tinyint UNSIGNED NOT NULL,
  `periodo_da` date NOT NULL,
  `periodo_a` date NOT NULL,
  `contenuto` longtext COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'il resoconto scritto dall IA',
  `numeri` longtext COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'JSON: i numeri del trimestre su cui si basa',
  `crediti` int UNSIGNED NOT NULL DEFAULT '0' COMMENT 'crediti IA spesi per questo resoconto',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_trimestre` (`user_id`,`anno`,`trimestre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `todo_buy_memory` (
  `user_id` int NOT NULL,
  `chiave` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'il titolo normalizzato, per riconoscere la stessa cosa',
  `title` varchar(300) COLLATE utf8mb4_unicode_ci NOT NULL,
  `cat_id` int UNSIGNED DEFAULT NULL COMMENT 'la categoria della spesa usata l ultima volta',
  `cents` int UNSIGNED DEFAULT NULL COMMENT 'l ultimo prezzo, in centesimi',
  `uses` int UNSIGNED NOT NULL DEFAULT '0' COMMENT 'quante volte è stata messa in lista',
  `last_used` datetime DEFAULT NULL,
  PRIMARY KEY (`user_id`,`chiave`),
  KEY `idx_uso` (`user_id`,`uses`,`last_used`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `email_verifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `email` varchar(255) NOT NULL COMMENT 'L''indirizzo a cui e'' stato mandato: se l''utente lo cambia, il link non vale piu''',
  `token_hash` char(64) NOT NULL COMMENT 'sha256 del token: il token vero sta solo nel link dell''email',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `expires_at` datetime NOT NULL,
  `used_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `token_unico` (`token_hash`),
  KEY `utente_data` (`user_id`, `created_at`),
  CONSTRAINT `fk_email_verifications_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `api_sessions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `device_name` varchar(80) NOT NULL DEFAULT '' COMMENT 'Nome dato dall''app (es. iPhone di Nico), ripulito dal server',
  `user_agent` varchar(255) DEFAULT NULL,
  `access_selector` char(24) NOT NULL COMMENT 'Parte NON segreta del token di accesso: serve a trovare la riga',
  `access_hash` char(64) NOT NULL COMMENT 'sha256 della parte segreta del token di accesso',
  `access_expires_at` datetime NOT NULL COMMENT 'Scadenza del token di accesso (orologio del database)',
  `refresh_selector` char(24) NOT NULL COMMENT 'Parte NON segreta del token di rinnovo',
  `refresh_hash` char(64) NOT NULL COMMENT 'sha256 della parte segreta del token di rinnovo',
  `prev_refresh_selector` char(24) DEFAULT NULL COMMENT 'Il token di rinnovo appena sostituito: se qualcuno lo ripresenta e'' stato copiato',
  `prev_refresh_hash` char(64) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_used_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'Ultima chiamata (aggiornata al massimo una volta al minuto); niente indirizzo IP',
  `expires_at` datetime NOT NULL COMMENT 'Fine della sessione del dispositivo: scadenza del token di rinnovo',
  `revoked_at` datetime DEFAULT NULL COMMENT 'Uscita da questo dispositivo, da tutti, o furto sospettato (NULL = attiva)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_api_access_selector` (`access_selector`),
  UNIQUE KEY `uq_api_refresh_selector` (`refresh_selector`),
  KEY `idx_api_prev_refresh_selector` (`prev_refresh_selector`),
  KEY `idx_api_utente` (`user_id`, `revoked_at`, `last_used_at`),
  CONSTRAINT `fk_api_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS).
-- Da eseguire in phpMyAdmin (scheda SQL). Il sito funziona anche PRIMA di eseguirla:
-- senza la tabella la pagina «password dimenticata» non manda nessuna email.
-- =====================================================================

CREATE TABLE IF NOT EXISTS `password_resets` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `email` varchar(255) NOT NULL COMMENT 'L''indirizzo a cui e'' stato mandato: se l''utente lo cambia, il link non vale piu''',
  `token_hash` char(64) NOT NULL COMMENT 'sha256 del token: il token vero sta solo nel link dell''email',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `expires_at` datetime NOT NULL,
  `used_at` datetime DEFAULT NULL COMMENT 'Quando e'' stato usato, o sostituito da un link piu'' nuovo',
  PRIMARY KEY (`id`),
  UNIQUE KEY `token_unico` (`token_hash`),
  KEY `utente_data` (`user_id`, `created_at`),
  CONSTRAINT `fk_password_resets_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- ===== SINCRONIZZAZIONE APP (generato da tools/genera_migrazioni_sync.py; stesse modifiche delle migrazioni 2026-11-01_sync_*) =====
CREATE TABLE IF NOT EXISTS `sync_changes` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `tbl` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'Nome della tabella sincronizzata',
  `row_uuid` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `op` ENUM('upsert','delete') CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `device_id` INT NULL DEFAULT NULL COMMENT 'api_sessions.id di chi ha scritto (NULL = il sito): quel telefono non riscarica il proprio cambio',
  PRIMARY KEY (`seq`),
  KEY `idx_sync_utente_seq` (`user_id`, `seq`),
  KEY `idx_sync_riga` (`user_id`, `tbl`, `row_uuid`, `seq`),
  KEY `idx_sync_data` (`changed_at`),
  CONSTRAINT `fk_sync_changes_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sync_mutations` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `mutation_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `result` VARCHAR(255) NOT NULL COMMENT 'Esito salvato: applied | conflict_resolved | rejected:<codice>',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sync_mutazione` (`user_id`, `mutation_id`),
  KEY `idx_sync_mut_data` (`created_at`),
  CONSTRAINT `fk_sync_mutations_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sync_conflicts` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `tbl` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `row_uuid` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `field` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `other_value` MEDIUMTEXT NOT NULL COMMENT 'La versione che NON e'' rimasta come testo principale',
  `device_id` INT NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `resolved_at` DATETIME NULL DEFAULT NULL COMMENT 'L''utente l''ha guardata (o l''ha tenuta)',
  PRIMARY KEY (`id`),
  KEY `idx_sync_conf_utente` (`user_id`, `resolved_at`),
  CONSTRAINT `fk_sync_conflicts_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sync_meta` (
  `k` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `v` BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`k`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- il pavimento parte da 0: nessun telefono e' ancora fuori sincrono
INSERT IGNORE INTO `sync_meta` (`k`, `v`) VALUES ('purged_up_to_seq', 0);
ALTER TABLE `todos` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `todos` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `todos` ADD UNIQUE KEY `uq_todos_uuid` (`uuid`);
ALTER TABLE `todos` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `todo_buy_categories` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `todo_buy_categories` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `todo_buy_categories` ADD UNIQUE KEY `uq_todo_buy_categories_uuid` (`uuid`);
ALTER TABLE `todo_buy_categories` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `todo_buy_categories` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `habit_categories` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `habit_categories` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `habit_categories` ADD UNIQUE KEY `uq_habit_categories_uuid` (`uuid`);
ALTER TABLE `habit_categories` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `habit_categories` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `habits` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `habits` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `habits` ADD UNIQUE KEY `uq_habits_uuid` (`uuid`);
ALTER TABLE `habits` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `habit_logs` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `habit_logs` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `habit_logs` ADD UNIQUE KEY `uq_habit_logs_uuid` (`uuid`);
ALTER TABLE `habit_log_events` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `habit_log_events` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `habit_log_events` ADD UNIQUE KEY `uq_habit_log_events_uuid` (`uuid`);
ALTER TABLE `habit_daily_journal` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `habit_daily_journal` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `habit_daily_journal` ADD UNIQUE KEY `uq_habit_daily_journal_uuid` (`uuid`);
ALTER TABLE `habit_user_achievements` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `habit_user_achievements` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `habit_user_achievements` ADD UNIQUE KEY `uq_habit_user_achievements_uuid` (`uuid`);
ALTER TABLE `habit_reminders` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `habit_reminders` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `habit_reminders` ADD UNIQUE KEY `uq_habit_reminders_uuid` (`uuid`);
ALTER TABLE `habit_reminders` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `pill_plans` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `pill_plans` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `pill_plans` ADD UNIQUE KEY `uq_pill_plans_uuid` (`uuid`);
ALTER TABLE `pill_plans` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `pill_doses` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `pill_doses` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `pill_doses` ADD UNIQUE KEY `uq_pill_doses_uuid` (`uuid`);
ALTER TABLE `pill_doses` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `diary_list_items` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `diary_list_items` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `diary_list_items` ADD UNIQUE KEY `uq_diary_list_items_uuid` (`uuid`);
ALTER TABLE `diary_list_items` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `diary_ai_books` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `diary_ai_books` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `diary_ai_books` ADD UNIQUE KEY `uq_diary_ai_books_uuid` (`uuid`);
ALTER TABLE `diary_ai_reports` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `diary_ai_reports` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `diary_ai_reports` ADD UNIQUE KEY `uq_diary_ai_reports_uuid` (`uuid`);
ALTER TABLE `diary_ai_reports` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_quick_drafts` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_quick_drafts` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_quick_drafts` ADD UNIQUE KEY `uq_fc_quick_drafts_uuid` (`uuid`);
ALTER TABLE `fc_quick_drafts` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `planner_calendars` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `planner_calendars` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `planner_calendars` ADD UNIQUE KEY `uq_planner_calendars_uuid` (`uuid`);
ALTER TABLE `planner_calendars` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `planner_calendars` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `planner_categories` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `planner_categories` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `planner_categories` ADD UNIQUE KEY `uq_planner_categories_uuid` (`uuid`);
ALTER TABLE `planner_categories` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `planner_categories` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `planner_category_keywords` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `planner_category_keywords` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `planner_category_keywords` ADD UNIQUE KEY `uq_planner_category_keywords_uuid` (`uuid`);
ALTER TABLE `planner_category_keywords` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `planner_places` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `planner_places` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `planner_places` ADD UNIQUE KEY `uq_planner_places_uuid` (`uuid`);
ALTER TABLE `planner_places` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `planner_places` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `planner_priorities` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `planner_priorities` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `planner_priorities` ADD UNIQUE KEY `uq_planner_priorities_uuid` (`uuid`);
ALTER TABLE `planner_priorities` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `planner_routines` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `planner_routines` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `planner_routines` ADD UNIQUE KEY `uq_planner_routines_uuid` (`uuid`);
ALTER TABLE `planner_routines` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `planner_routines` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `planner_routine_items` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `planner_routine_items` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `planner_routine_items` ADD UNIQUE KEY `uq_planner_routine_items_uuid` (`uuid`);
ALTER TABLE `planner_routine_items` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `planner_routine_items` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `planner_events` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `planner_events` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `planner_events` ADD UNIQUE KEY `uq_planner_events_uuid` (`uuid`);
ALTER TABLE `planner_events` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `planner_weeks` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `planner_weeks` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `planner_weeks` ADD UNIQUE KEY `uq_planner_weeks_uuid` (`uuid`);
ALTER TABLE `planner_week_lists` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `planner_week_lists` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `planner_week_lists` ADD UNIQUE KEY `uq_planner_week_lists_uuid` (`uuid`);
ALTER TABLE `planner_week_lists` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `planner_week_lists` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `planner_week_list_items` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `planner_week_list_items` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `planner_week_list_items` ADD UNIQUE KEY `uq_planner_week_list_items_uuid` (`uuid`);
ALTER TABLE `planner_week_list_items` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `planner_week_list_items` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `event_guests` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `event_guests` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `event_guests` ADD UNIQUE KEY `uq_event_guests_uuid` (`uuid`);
ALTER TABLE `event_guests` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `contacts` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `contacts` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `contacts` ADD UNIQUE KEY `uq_contacts_uuid` (`uuid`);
ALTER TABLE `contacts` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `projects` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `projects` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `projects` ADD UNIQUE KEY `uq_projects_uuid` (`uuid`);
ALTER TABLE `projects` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `pomodoro_sessions` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `pomodoro_sessions` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `pomodoro_sessions` ADD UNIQUE KEY `uq_pomodoro_sessions_uuid` (`uuid`);
ALTER TABLE `pomodoro_sessions` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `pomodoro_custom_durations` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `pomodoro_custom_durations` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `pomodoro_custom_durations` ADD UNIQUE KEY `uq_pomodoro_custom_durations_uuid` (`uuid`);
ALTER TABLE `pomodoro_custom_durations` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `pomodoro_settings` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `pomodoro_settings` ADD COLUMN `prefs` TEXT NULL COMMENT 'JSON: obiettivo, promemoria, durate per progetto (lib/pomodoro_prefs.php)';
ALTER TABLE `pomodoro_current_breaks` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `plan_goals` ADD COLUMN `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT 'Solo per scorrere la tabella a pagine (l''identita'' e'' uuid)', ADD UNIQUE KEY `uq_plan_goals_id` (`id`);
ALTER TABLE `plan_goals` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `plan_goals` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `plan_goals` ADD UNIQUE KEY `uq_plan_goals_uuid` (`uuid`);
ALTER TABLE `plan_paint` ADD COLUMN `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT 'Solo per scorrere la tabella a pagine (l''identita'' e'' uuid)', ADD UNIQUE KEY `uq_plan_paint_id` (`id`);
ALTER TABLE `plan_paint` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `plan_paint` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `plan_paint` ADD UNIQUE KEY `uq_plan_paint_uuid` (`uuid`);
ALTER TABLE `plan_days` ADD COLUMN `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT 'Solo per scorrere la tabella a pagine (l''identita'' e'' uuid)', ADD UNIQUE KEY `uq_plan_days_id` (`id`);
ALTER TABLE `plan_days` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `plan_days` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `plan_days` ADD UNIQUE KEY `uq_plan_days_uuid` (`uuid`);
ALTER TABLE `plan_days` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `plan_settings` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `plan_settings` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `plan_settings` ADD UNIQUE KEY `uq_plan_settings_uuid` (`uuid`);
ALTER TABLE `plan_templates` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `plan_templates` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `plan_templates` ADD UNIQUE KEY `uq_plan_templates_uuid` (`uuid`);
ALTER TABLE `plan_templates` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `study_templates` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `study_templates` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `study_templates` ADD UNIQUE KEY `uq_study_templates_uuid` (`uuid`);
ALTER TABLE `study_templates` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `university_exams` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `university_exams` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `university_exams` ADD UNIQUE KEY `uq_university_exams_uuid` (`uuid`);
ALTER TABLE `university_exams` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `university_exam_groups` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `university_exam_groups` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `university_exam_groups` ADD UNIQUE KEY `uq_university_exam_groups_uuid` (`uuid`);
ALTER TABLE `university_exam_groups` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `university_exam_groups` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `university_bonuses` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `university_bonuses` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `university_bonuses` ADD UNIQUE KEY `uq_university_bonuses_uuid` (`uuid`);
ALTER TABLE `university_bonuses` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `university_bonuses` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `fc_study_decks` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_study_decks` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_study_decks` ADD UNIQUE KEY `uq_fc_study_decks_uuid` (`uuid`);
ALTER TABLE `fc_study_decks` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_study_cards` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_study_cards` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_study_cards` ADD UNIQUE KEY `uq_fc_study_cards_uuid` (`uuid`);
ALTER TABLE `fc_study_cards` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_study_cards` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `fc_study_subcards` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_study_subcards` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_study_subcards` ADD UNIQUE KEY `uq_fc_study_subcards_uuid` (`uuid`);
ALTER TABLE `fc_study_subcards` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_study_subcards` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `fc_study_examples` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_study_examples` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_study_examples` ADD UNIQUE KEY `uq_fc_study_examples_uuid` (`uuid`);
ALTER TABLE `fc_study_examples` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_study_favorites` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_study_favorites` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_study_favorites` ADD UNIQUE KEY `uq_fc_study_favorites_uuid` (`uuid`);
ALTER TABLE `fc_study_favorites` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_study_learnt` ADD COLUMN `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT 'Solo per scorrere la tabella a pagine (l''identita'' e'' uuid)', ADD UNIQUE KEY `uq_fc_study_learnt_id` (`id`);
ALTER TABLE `fc_study_learnt` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_study_learnt` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_study_learnt` ADD UNIQUE KEY `uq_fc_study_learnt_uuid` (`uuid`);
ALTER TABLE `fc_study_learnt` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_study_records` ADD COLUMN `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT 'Solo per scorrere la tabella a pagine (l''identita'' e'' uuid)', ADD UNIQUE KEY `uq_fc_study_records_id` (`id`);
ALTER TABLE `fc_study_records` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_study_records` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_study_records` ADD UNIQUE KEY `uq_fc_study_records_uuid` (`uuid`);
ALTER TABLE `fc_study_records` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_study_deck_projects` ADD COLUMN `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT 'Solo per scorrere la tabella a pagine (l''identita'' e'' uuid)', ADD UNIQUE KEY `uq_fc_study_deck_projects_id` (`id`);
ALTER TABLE `fc_study_deck_projects` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_study_deck_projects` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_study_deck_projects` ADD UNIQUE KEY `uq_fc_study_deck_projects_uuid` (`uuid`);
ALTER TABLE `fc_study_ai` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_study_ai` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_study_ai` ADD UNIQUE KEY `uq_fc_study_ai_uuid` (`uuid`);
ALTER TABLE `fc_study_ai` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_study_ai_child` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_study_ai_child` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_study_ai_child` ADD UNIQUE KEY `uq_fc_study_ai_child_uuid` (`uuid`);
ALTER TABLE `fc_study_ai_child` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_games` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_games` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_games` ADD UNIQUE KEY `uq_fc_games_uuid` (`uuid`);
ALTER TABLE `fc_games` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_game_durations` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_game_durations` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_game_durations` ADD UNIQUE KEY `uq_fc_game_durations_uuid` (`uuid`);
ALTER TABLE `fc_study_game_decks` ADD COLUMN `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT 'Solo per scorrere la tabella a pagine (l''identita'' e'' uuid)', ADD UNIQUE KEY `uq_fc_study_game_decks_id` (`id`);
ALTER TABLE `fc_study_game_decks` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_study_game_decks` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_study_game_decks` ADD UNIQUE KEY `uq_fc_study_game_decks_uuid` (`uuid`);
ALTER TABLE `fc_study_sequence` ADD COLUMN `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT 'Solo per scorrere la tabella a pagine (l''identita'' e'' uuid)', ADD UNIQUE KEY `uq_fc_study_sequence_id` (`id`);
ALTER TABLE `fc_study_sequence` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_study_sequence` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_study_sequence` ADD UNIQUE KEY `uq_fc_study_sequence_uuid` (`uuid`);
ALTER TABLE `fc_study_plays` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_study_plays` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_study_plays` ADD UNIQUE KEY `uq_fc_study_plays_uuid` (`uuid`);
ALTER TABLE `fc_vocab_courses` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_vocab_courses` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_vocab_courses` ADD UNIQUE KEY `uq_fc_vocab_courses_uuid` (`uuid`);
ALTER TABLE `fc_vocab_courses` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_vocab_courses` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `fc_vocab_decks` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_vocab_decks` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_vocab_decks` ADD UNIQUE KEY `uq_fc_vocab_decks_uuid` (`uuid`);
ALTER TABLE `fc_vocab_decks` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_vocab_cards` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_vocab_cards` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_vocab_cards` ADD UNIQUE KEY `uq_fc_vocab_cards_uuid` (`uuid`);
ALTER TABLE `fc_vocab_cards` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_vocab_cards` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `fc_vocab_subcards` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_vocab_subcards` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_vocab_subcards` ADD UNIQUE KEY `uq_fc_vocab_subcards_uuid` (`uuid`);
ALTER TABLE `fc_vocab_subcards` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_vocab_subcards` ADD COLUMN `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella lista: stringa di fractional-indexing (si ordina come testo binario)';
ALTER TABLE `fc_vocab_examples` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_vocab_examples` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_vocab_examples` ADD UNIQUE KEY `uq_fc_vocab_examples_uuid` (`uuid`);
ALTER TABLE `fc_vocab_examples` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_vocab_favorites` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_vocab_favorites` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_vocab_favorites` ADD UNIQUE KEY `uq_fc_vocab_favorites_uuid` (`uuid`);
ALTER TABLE `fc_vocab_favorites` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_vocab_learnt` ADD COLUMN `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT 'Solo per scorrere la tabella a pagine (l''identita'' e'' uuid)', ADD UNIQUE KEY `uq_fc_vocab_learnt_id` (`id`);
ALTER TABLE `fc_vocab_learnt` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_vocab_learnt` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_vocab_learnt` ADD UNIQUE KEY `uq_fc_vocab_learnt_uuid` (`uuid`);
ALTER TABLE `fc_vocab_learnt` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_vocab_records` ADD COLUMN `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT 'Solo per scorrere la tabella a pagine (l''identita'' e'' uuid)', ADD UNIQUE KEY `uq_fc_vocab_records_id` (`id`);
ALTER TABLE `fc_vocab_records` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_vocab_records` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_vocab_records` ADD UNIQUE KEY `uq_fc_vocab_records_uuid` (`uuid`);
ALTER TABLE `fc_vocab_records` ADD COLUMN `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;
ALTER TABLE `fc_vocab_game_decks` ADD COLUMN `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT 'Solo per scorrere la tabella a pagine (l''identita'' e'' uuid)', ADD UNIQUE KEY `uq_fc_vocab_game_decks_id` (`id`);
ALTER TABLE `fc_vocab_game_decks` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_vocab_game_decks` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_vocab_game_decks` ADD UNIQUE KEY `uq_fc_vocab_game_decks_uuid` (`uuid`);
ALTER TABLE `fc_vocab_sequence` ADD COLUMN `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT 'Solo per scorrere la tabella a pagine (l''identita'' e'' uuid)', ADD UNIQUE KEY `uq_fc_vocab_sequence_id` (`id`);
ALTER TABLE `fc_vocab_sequence` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_vocab_sequence` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_vocab_sequence` ADD UNIQUE KEY `uq_fc_vocab_sequence_uuid` (`uuid`);
ALTER TABLE `fc_vocab_plays` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_vocab_plays` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_vocab_plays` ADD UNIQUE KEY `uq_fc_vocab_plays_uuid` (`uuid`);
ALTER TABLE `fc_settings` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_settings` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_settings` ADD UNIQUE KEY `uq_fc_settings_uuid` (`uuid`);
ALTER TABLE `fc_goals` ADD COLUMN `uuid` CHAR(36) NULL COMMENT 'Identita'' della riga per l''app (UUID); l''id numerico resta quello del sito';
ALTER TABLE `fc_goals` MODIFY COLUMN `uuid` CHAR(36) NOT NULL DEFAULT (UUID());
ALTER TABLE `fc_goals` ADD UNIQUE KEY `uq_fc_goals_uuid` (`uuid`);

-- Tracker dei progetti (2026-11-23_project_tracker.sql)
CREATE TABLE IF NOT EXISTS). Da eseguire in phpMyAdmin (scheda SQL).
-- Richiede MySQL >= 8.0 (o MariaDB >= 10.2.1) per il tipo JSON.
-- =====================================================================

CREATE TABLE IF NOT EXISTS `tracker_blocks` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT 'Solo per scorrere la tabella a pagine (l''identita'' e'' uuid)',
  `uuid` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT (UUID()) COMMENT 'Identita'' della riga per l''app (UUID)',
  `user_id` INT NOT NULL,
  `project_id` INT NOT NULL,
  `kind` VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'table | counter | progress | chart | checklist | note | review | connection',
  `title` VARCHAR(120) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `config` JSON NOT NULL COMMENT 'Come e'' fatto il blocco: colonne, intervalli, formule, sito collegato (forma secondo kind)',
  `data` JSON NOT NULL COMMENT 'Quello che c''e'' dentro: celle, valore, spunte, problemi fatti (forma secondo kind)',
  `sort_key` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL COMMENT 'Posizione nella scheda: stringa di fractional-indexing (si ordina come testo binario)',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tracker_blocks_uuid` (`uuid`),
  KEY `idx_tracker_blocks_progetto` (`user_id`, `project_id`),
  CONSTRAINT `fk_tracker_blocks_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_tracker_blocks_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------
-- Il Mercato (lib/market/, migrazione 2026-11-29_market.sql)
-- --------------------------------------------------------

CREATE TABLE `market_listings` (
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

CREATE TABLE `market_versions` (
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

CREATE TABLE `market_purchases` (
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

CREATE TABLE `market_reviews` (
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

CREATE TABLE `market_reports` (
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

CREATE TABLE `market_blocked` (
  `user_id` INT NOT NULL,
  `reason` VARCHAR(300) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `blocked_by` INT NULL DEFAULT NULL,
  `blocked_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Autori a cui la moderazione ha tolto la pubblicazione';

CREATE TABLE `market_saved` (
  `user_id` INT NOT NULL,
  `listing_id` INT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `listing_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Gli annunci salvati per dopo (il cuore)';
