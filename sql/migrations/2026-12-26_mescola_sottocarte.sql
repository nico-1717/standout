-- L'opzione «Mescola sottocarte» della nuova partita di flashcard.
-- Da eseguire una volta sola in phpMyAdmin (scheda SQL).

ALTER TABLE `fc_games`
  ADD COLUMN `shuffle_children` TINYINT NOT NULL DEFAULT 0 COMMENT '1 = anche le sottocarte in ordine casuale (la carta madre resta prima)';
