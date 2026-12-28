-- Progetti: l'ordine dei preferiti (si trascinano nella finestra della stella).
-- Da eseguire una volta sola in phpMyAdmin (scheda SQL).

ALTER TABLE `projects`
  ADD COLUMN `fav_order` INT NULL COMMENT 'posto fra i preferiti (NULL = in fondo, per nome)' AFTER `is_favorite`;
