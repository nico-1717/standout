<?php
/**
 * admin_ai_check.php — "is Gemini answering right now, and if not, why?"
 *
 * One tiny call (a few tokens) to each model the site uses, showing Google's
 * own answer: the HTTP code and the error status/message. The key is never
 * shown: Google's messages do not contain it, and the address has no ?key=.
 * Nothing is charged to anyone's credits.
 *
 * ACCESS: level 10, like admin_ai.php.
 */

require_once __DIR__ . '/../../lib/bootstrap.php';
require_once __DIR__ . '/../../lib/auth_check.php';
require_once __DIR__ . '/../../lib/security_core.php';
require_once __DIR__ . '/../../lib/fc/fc_ai_lib.php';
require_once __DIR__ . '/../../lib/fc/fc_ai_parola.php';

sec_require_level(10, false);

/** One call: [http, curl error, Google's status, Google's message, seconds, answer]. */
function ai_check_call(string $model, string $key): array {
    $base = preg_replace('#/models/[^:]+:#', '/models/' . $model . ':', sec_gemini_url(GEMINI_API_URL));
    $t0 = microtime(true);
    $ch = curl_init($base);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => sec_gemini_intestazioni($key),
        CURLOPT_POSTFIELDS => json_encode([
            'contents' => [['parts' => [['text' => 'Reply with the single word: ok']]]],
            // the picture model takes no thinking setting; Gemini 3 wants a level, not a budget
            'generationConfig' => strpos($model, 'image') !== false
                ? ['maxOutputTokens' => 20]
                : ['maxOutputTokens' => 20, 'thinkingConfig' => preg_match('/^gemini-[3-9]/', $model)
                    ? ['thinkingLevel' => 'minimal'] : ['thinkingBudget' => 0]],
        ]),
        CURLOPT_TIMEOUT => 30,
        CURLOPT_CONNECTTIMEOUT => 10,
    ]);
    $r = curl_exec($ch);
    $http = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    $j = is_string($r) ? json_decode($r, true) : null;
    return [
        'http' => $http,
        'curl' => $err,
        'status' => (string)($j['error']['status'] ?? ''),
        'message' => (string)($j['error']['message'] ?? ''),
        'seconds' => round(microtime(true) - $t0, 1),
        'answer' => trim((string)($j['candidates'][0]['content']['parts'][0]['text'] ?? '')),
    ];
}

/* Both keys, each on its own (no fallback here): the free one (a project with
   no billing, tried first by the site) and the paid one (the backup). */
$keys = [];
$free = defined('GEMINI_API_KEY_FREE') ? trim((string)GEMINI_API_KEY_FREE) : '';
if ($free !== '' && $free !== 'YOUR_FREE_GEMINI_API_KEY') $keys['Free key'] = $free;
$keys['Paid key'] = GEMINI_API_KEY;
$models = [FC_AI_MODELLO, FC_AI_MODELLO_IMMAGINE];
$rows = [];
foreach ($keys as $k => $key) {
    /* the free key calls the text models with its own model (sec_gemini_per_gratis) */
    $its = $k === 'Free key' ? [sec_gemini_modello_gratis(), FC_AI_MODELLO_IMMAGINE] : $models;
    foreach ($its as $m) $rows[$k . ' · ' . $m] = ai_check_call($m, $key);
}
/* when the site last saw the free key refused, per model (it then uses the paid one until the reset) */
$refused = sec_all("SELECT mode, avg_duration_ms AS day, last_duration_ms AS http, samples, last_measured_at
                      FROM ai_perf_stats WHERE mode LIKE 'gf\\_%' ORDER BY mode");
?><!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AI check</title>
<style>
body{font:15px/1.45 -apple-system,system-ui,sans-serif;background:#111;color:#eee;padding:18px;max-width:760px;margin:auto}
.c{background:#1c1c1e;border-radius:14px;padding:14px 16px;margin:12px 0}
.ok{color:#30d158}.no{color:#ff453a}code{color:#bf5af2;word-break:break-word}
</style></head><body>
<h2>Gemini check</h2>
<p>Checked at <?= sec_h(date('Y-m-d H:i:s')) ?> (server time). Reload the page to check again.</p>
<?php foreach ($rows as $m => $r): $good = $r['http'] === 200 && $r['answer'] !== ''; ?>
<div class="c">
  <b><?= sec_h($m) ?></b> — <span class="<?= $good ? 'ok' : 'no' ?>"><?= $good ? 'answering' : 'NOT answering' ?></span>
  <div>HTTP <?= (int)$r['http'] ?> · <?= sec_h((string)$r['seconds']) ?> s</div>
  <?php if ($r['curl'] !== ''): ?><div>Network: <code><?= sec_h($r['curl']) ?></code></div><?php endif; ?>
  <?php if ($r['status'] !== '' || $r['message'] !== ''): ?>
    <div>Google says: <code><?= sec_h($r['status']) ?></code></div>
    <div><code><?= sec_h(mb_substr($r['message'], 0, 600)) ?></code></div>
  <?php endif; ?>
  <?php if ($good): ?><div>Answer: <code><?= sec_h(mb_substr($r['answer'], 0, 40)) ?></code></div><?php endif; ?>
</div>
<?php endforeach; ?>
<?php if ($free === '' || $free === 'YOUR_FREE_GEMINI_API_KEY'): ?>
<p>No free key set: every call uses the paid key. Add <code>GEMINI_API_KEY_FREE</code> to config.php to try the free one first.</p>
<?php endif; ?>
<?php if ($refused): ?>
<div class="c"><b>Free key refused (the site used the paid key)</b>
<?php foreach ($refused as $f): ?>
  <div><?= sec_h(substr((string)$f['mode'], 3)) ?>: last at <?= sec_h((string)$f['last_measured_at']) ?> · HTTP <?= (int)$f['http'] ?> ·
  <?= (int)$f['day'] === 1 ? 'daily limit (back at 9:00 Italian time)' : 'per-minute limit' ?> · <?= (int)$f['samples'] ?> times in all</div>
<?php endforeach; ?>
</div>
<?php endif; ?>
<p style="color:#888">429 = quota or billing limit reached · 403 / 401 = the key was refused (revoked or restricted) ·
400 = the request or the key is invalid · 5xx = Google overloaded · HTTP 0 = the server could not reach Google.</p>
</body></html>
