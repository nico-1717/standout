-- Calendario dei progetti: quanto posso studiare (sempre, in un mese, in una settimana).
-- Da eseguire una volta sola in phpMyAdmin (scheda SQL).

ALTER TABLE `plan_settings`
  ADD COLUMN `week_time` TEXT NULL COMMENT 'JSON: minuti per giorno della settimana, sempre / mese / settimana (lib/piano_tempo.php)';
