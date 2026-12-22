-- Una partita su alcuni livelli gioca solo le carte (madri o figlie) di quei livelli.
-- part_levels ricorda i livelli scelti; card_status si allarga per 'boss' (partite del giro del boss, dall'app).
-- Da eseguire una volta sola in phpMyAdmin (scheda SQL).

ALTER TABLE `fc_games`
  MODIFY `card_status` VARCHAR(10) DEFAULT NULL,
  ADD COLUMN `part_levels` VARCHAR(160) DEFAULT NULL COMMENT 'Livelli scelti, separati da virgole: si giocano solo le parti a quei livelli (NULL = tutti)' AFTER `card_status`;
