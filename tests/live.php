<?php
// Explicit opt-in; sends only synthetic messages and incurs normal provider usage.
if (PHP_SAPI !== 'cli' || ($argv[1] ?? '') !== '--run') exit(1);
require __DIR__ . '/../lib.php';
$cfg = wa_config();
$notes = [];
foreach ([
    '[1] 12/14/26 10:00 Manager: Collect the client brief and send it to the designer.',
    '[2] 12/14/26 10:02 Designer: Make a draft. The manager approves the draft before the developer publishes it.',
] as $slice) {
    $data = wa_ai_json($cfg, wa_extract_prompt('Document our client launch process', $slice), 8192, 3, 'extraction');
    foreach ($data['notes'] as $note) $notes[] = '[msgs ' . implode(',', $note['msg_ids']) . '] ' . $note['text'];
}
$report = wa_ai_json($cfg, wa_consolidate_prompt('Document our client launch process', implode("\n", $notes)));
if (!$report['steps']) throw new RuntimeException('Live test returned no steps.');
echo 'Live extraction + consolidation passed using ' . $cfg['model'] . ': ' . count($report['steps']) . " steps.\n";
