<?php
/* =====================================================================
   STANDOUT — IL MERCATO: il pagamento (docs/STANDOUT_PROGETTO.md §14.4.6 e §14.4.10)

   L'UNICO posto che sapra' chi incassa. Oggi i prezzi sono tutti a 0 € e qui non c'e' nessun fornitore: a 0 €
   l'acquisto e' «gratis» e si passa subito alla copia. Il giorno in cui si accendono i prezzi (dopo aver deciso il
   fornitore: Stripe oppure un intermediario come Paddle o Lemon Squeezy, §16 #7) il codice del fornitore entra qui
   dentro, e nient'altro deve cambiare: mk_ottieni() chiama mk_paga() e si fida della risposta.

   Prima di incassare davvero servono anche (§14.4.6): la casella NON pre-spuntata del consenso alla consegna
   immediata (la sua data va in market_purchases.immediate_consent_at), la politica dei rimborsi e un parere legale.
   ===================================================================== */

/**
 * Paga (o no) un annuncio. Ritorna:
 *   ['ok' => true, 'status' => 'free'|'paid', 'paid_cents' => N, 'tx' => id esterno|null, 'consent_at' => data|null]
 *   ['ok' => false, 'code' => 'payment_required' | ...]
 */
function mk_paga(int $uid, array $annuncio, array $in): array {
    $prezzo = (int)($annuncio['price_cents'] ?? 0);
    if ($prezzo <= 0) {
        return ['ok' => true, 'status' => 'free', 'paid_cents' => 0, 'tx' => null, 'consent_at' => null];
    }
    /* Nessun fornitore di pagamento collegato: un prezzo diverso da zero non puo' esistere oggi (il modulo di
       vendita lo tiene a 0 e il server non lo accetta). Se succedesse, meglio fermarsi che regalare. */
    return ['ok' => false, 'code' => 'payment_required'];
}
