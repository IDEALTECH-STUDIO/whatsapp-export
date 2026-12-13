<?php
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
putenv('WA_JOB_ROOT=' . sys_get_temp_dir() . '/wa-tests-' . bin2hex(random_bytes(6)));
require __DIR__ . '/../lib.php';
require __DIR__ . '/../auth.php';
set_error_handler(function ($severity, $message, $file, $line) { if (error_reporting() & $severity) throw new ErrorException($message, 0, $severity, $file, $line); });
$count = 0;
function check($ok, $label) { global $count; if (!$ok) throw new RuntimeException('FAIL: ' . $label); $count++; }
function aiFailure($body, $status, $retryable, $budget = false) {
    try { wa_ai_content($body, $status); throw new RuntimeException('Expected AI error'); }
    catch (WaAiException $e) { check($e->retryable === $retryable && $e->increaseBudget === $budget, 'AI failure classification'); }
}
check(wa_authorized('arvinAndFriends42'), 'correct password');
check(!wa_authorized('wrong') && !wa_authorized(null), 'reject unauthorized');
check(wa_http_status(['HTTP/1.1 100 Continue', 'HTTP/2 401 Unauthorized']) === 401, 'local HTTP headers');
aiFailure('{"error":{"message":"never expose provider bodies"}}', 401, false);
aiFailure('', 429, true);
aiFailure('bad gateway', 502, true);
aiFailure('{"choices":[{"finish_reason":"length","message":{"content":"{\\"steps\\":[]}"}}]}', 200, true, true);
aiFailure('{"choices":[{"message":{"content":"","reasoning_content":"not an answer"}}]}', 200, true, true);
aiFailure('{"choices":[{"finish_reason":"content_filter"}]}', 200, false);
check(wa_ai_content('{"choices":[{"message":{"content":[{"type":"text","text":"{\\"ok\\":true}"}]}}]}', 200) === '{"ok":true}', 'text content parts');
check(wa_extract_json('```json' . "\n" . '{"text":"a } brace"}' . "\n```") === ['text' => 'a } brace'], 'fenced JSON with braces');
check(!wa_valid_ai_data(['steps' => []], 'report'), 'reject incomplete report');
$report = ['title' => 'Test', 'purpose' => 'Test', 'trigger' => 'Begin', 'completion' => 'Done', 'steps' => [], 'watchOut' => [], 'needsClarification' => []];
check(wa_valid_ai_data($report, 'report'), 'valid empty report');
check(!wa_valid_ai_data(['notes' => [], 'warnings' => [['bad']], 'missing' => []], 'extraction'), 'reject malformed extraction');
$messages = wa_parse_whatsapp("\u{200e}[12/14/26, 10:00:00\u{202f}AM] Sam: Collect the brief\nSecond line\n12/14/26, 10:01 AM - Pat: Approve it\n12/14/26, 10:02 AM - Sam: <Media omitted>");
check(count($messages) === 2, 'iPhone / Android / bidi / media parsing');
check(str_contains($messages[0]['text'], "\nSecond line"), 'multiline parsing');
check(wa_to_utf8("\xff\xfe" . iconv('UTF-8', 'UTF-16LE', 'Hello')) === 'Hello', 'UTF-16 BOM');
check(wa_excerpt(str_repeat('🙂', 250)) === str_repeat('🙂', 240) . '…', 'UTF-8 safe excerpt');
$report['steps'] = [
 ['id' => 'review', 'action' => 'Review', 'decision' => true, 'branches' => [['label' => 'yes', 'goto' => 'ship']], 'sources' => [1,999]],
 ['id' => 'skip', 'action' => ''], ['id' => 'ship', 'action' => 'Ship'],
];
$final = wa_finalize_report($report, $messages);
check($final['steps'][0]['branches'][0]['goto'] === '2', 'remap branch target after normalization');
check(count($final['sources']) === 1 && count($final['steps']) === 2, 'filter invalid source / empty step');
mkdir(WA_JOB_ROOT, 0700, true);
try {
    wa_write_json(WA_JOB_ROOT . '/test.json', ['text' => '🙂']);
    check(json_decode(file_get_contents(WA_JOB_ROOT . '/test.json'), true)['text'] === '🙂', 'atomic Unicode JSON');
    $zip = new PharData(WA_JOB_ROOT . '/test.zip');
    $zip['nested/_chat.txt'] = 'Chat contents';
    $zip['other.txt'] = str_repeat('other', 20);
    check(wa_extract_zip_text(WA_JOB_ROOT . '/test.zip') === 'Chat contents', 'bounded ZIP chat selection');
    check(!is_dir(WA_JOB_ROOT . '/nested'), 'ZIP is never extracted');
    $zip['large.txt'] = str_repeat('x', WA_MAX_UPLOAD_BYTES + 1);
    try { wa_extract_zip_text(WA_JOB_ROOT . '/test.zip'); throw new LogicException('Expected size rejection'); }
    catch (RuntimeException $e) { check(str_contains($e->getMessage(), 'too large'), 'ZIP size bound'); }
} finally { wa_rrmdir(WA_JOB_ROOT); }
putenv('WA_API_KEY=');
try { wa_config(); throw new LogicException('Expected missing key'); }
catch (RuntimeException $e) { check(str_contains($e->getMessage(), 'API key'), 'missing API key fails early'); }
putenv('WA_API_KEY=synthetic-test-key');
putenv('WA_MODEL=deepseek/deepseek-v4-flash');
check(wa_config()['model'] === 'deepseek-v4-pro', 'old Flash config upgraded');
$budgets = [];
$mock = function ($cfg, $messages, $budget) use (&$budgets) {
    $budgets[] = $budget;
    if (count($budgets) < 3) throw new WaAiException('Empty', true, true);
    return '{"notes":[],"warnings":[],"missing":[]}';
};
check(wa_ai_json([], [], 8192, 3, 'extraction', $mock)['notes'] === [], 'retry recovers an empty answer');
check($budgets === [8192, 16384, 32768], 'retry increases output budget within cap');
$attempts = 0;
try {
    wa_ai_json([], [], 8192, 3, 'extraction', function () use (&$attempts) { $attempts++; throw new WaAiException('Bad key', false); });
} catch (WaAiException $e) { check($attempts === 1, 'authentication failures do not retry'); }
$large = $messages[0]; $large['text'] = str_repeat('🙂', 8000);
$chunks = wa_build_chunks([$large]);
$joined = '';
foreach ($chunks as $chunk) {
    check(array_sum(array_map('wa_msg_len', $chunk)) <= WA_MAX_CHUNK_CHARS, 'long message chunk bound');
    foreach ($chunk as $piece) { check(mb_check_encoding_soft($piece['text']), 'Unicode chunk validity'); $joined .= $piece['text']; }
}
check($joined === $large['text'], 'split message preserves content');
echo "Passed $count backend checks.\n";
