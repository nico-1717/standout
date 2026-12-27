-- Pomodoro e piano: quello che si ripete (minuti per ogni giorno della settimana, fino a quando, «oggi no»).
-- Da eseguire una volta sola in phpMyAdmin (scheda SQL).

ALTER TABLE `plan_goals`
  ADD COLUMN `week_minutes` VARCHAR(40) NULL COMMENT 'si ripete: minuti lun,mar,mer,gio,ven,sab,dom (lib/piano_ripete.php)',
  ADD COLUMN `repeat_until` DATE NULL COMMENT 'si ripete fino a questo giorno',
  ADD COLUMN `repeat_skip` DATE NULL COMMENT 'il giorno saltato («oggi no»)';
