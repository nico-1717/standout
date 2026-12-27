-- Pomodoro: obiettivo del giorno, promemoria, durata di ogni progetto.
-- Da eseguire una volta sola in phpMyAdmin (scheda SQL).

ALTER TABLE `pomodoro_settings`
  ADD COLUMN `prefs` TEXT NULL COMMENT 'JSON: obiettivo, promemoria, durate per progetto (lib/pomodoro_prefs.php)';
