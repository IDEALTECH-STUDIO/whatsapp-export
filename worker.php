<?php
/**
 * WhatsApp Export — background analysis worker (run via CLI, spawned by api.php).
 * Usage: php worker.php <job_id>
 */

require __DIR__ . '/lib.php';

if (php_sapi_name() !== 'cli') { http_response_code(404); exit; }
if ($argc < 2) { exit(1); }

if (!preg_match('/^[a-f0-9]{24}$/D', $argv[1])) exit(1);
umask(0077);
set_time_limit(0);
$jobId = $argv[1];
$jobDir = WA_JOB_ROOT . '/' . $jobId;
if (!is_dir($jobDir)) exit(1);
$workerLock = fopen($jobDir . '/worker.lock', 'c');
if (!$workerLock || !flock($workerLock, LOCK_EX | LOCK_NB)) exit(1);
$log = fopen($jobDir . '/worker.log', 'a');

function wlog($msg) {
    global $log;
    if ($log) fwrite($log, '[' . date('Y-m-d H:i:s') . '] ' . $msg . "\n");
}

function wfail($jobDir, $msg) {
    wlog('FAIL: ' . $msg);
    @unlink($jobDir . '/messages.json');
    @unlink($jobDir . '/meta.json');
    wa_update_status($jobDir, ['done' => true, 'success' => false, 'error' => $msg, 'phase' => 'error']);
    exit(1);
}

try {
    $meta = json_decode(file_get_contents($jobDir . '/meta.json'), true);
    $messages = json_decode(file_get_contents($jobDir . '/messages.json'), true);
    if (!is_array($meta) || !is_array($messages) || !$messages) throw new RuntimeException('The uploaded conversation could not be read.');
    $focus = $meta['focus'];
    $cfg = wa_config();

    wlog('start job ' . $jobId . ' messages=' . count($messages));

    $chunks = wa_build_chunks($messages);
    $nChunks = count($chunks);

    if ($nChunks === 1) {
        // Single pass straight to the final report.
        wa_update_status($jobDir, ['progress' => 8, 'phase' => 'analyzing', 'message' => 'Reading the conversation…', 'chunk' => 1, 'total_chunks' => 1]);
        wlog('single-chunk analysis');
        $msgs = wa_final_prompt($focus, wa_format_messages($chunks[0]));
        $report = wa_ai_json($cfg, $msgs, 8192);
    } else {
        // Chunked extraction.
        $notes = [];
        $warnings = [];
        $missing = [];
        for ($i = 0; $i < $nChunks; $i++) {
            $pct = 5 + intval(($i / $nChunks) * 70);
            wa_update_status($jobDir, [
                'progress' => $pct,
                'phase' => 'analyzing',
                'message' => 'Extracting process from part ' . ($i + 1) . ' of ' . $nChunks . '…',
                'chunk' => $i + 1,
                'total_chunks' => $nChunks,
            ]);
            wlog('chunk ' . ($i + 1) . '/' . $nChunks);
            $res = wa_ai_json($cfg, wa_extract_prompt($focus, wa_format_messages($chunks[$i])), 8192, 3, 'extraction');
            if (!empty($res['notes']) && is_array($res['notes'])) {
                foreach ($res['notes'] as $n) {
                    if (is_array($n) && isset($n['text']) && trim((string)$n['text']) !== '') {
                        $notes[] = ['msg_ids' => isset($n['msg_ids']) && is_array($n['msg_ids']) ? $n['msg_ids'] : [], 'text' => trim((string)$n['text'])];
                    }
                }
            }
            if (!empty($res['warnings']) && is_array($res['warnings'])) $warnings = array_merge($warnings, $res['warnings']);
            if (!empty($res['missing']) && is_array($res['missing'])) $missing = array_merge($missing, $res['missing']);
        }

        wa_update_status($jobDir, ['progress' => 82, 'phase' => 'consolidating', 'message' => 'Consolidating the full process…']);
        wlog('consolidating ' . count($notes) . ' notes');

        $notesText = [];
        foreach ($notes as $n) {
            $ids = is_array($n['msg_ids']) ? implode(',', array_map('intval', $n['msg_ids'])) : '';
            $notesText[] = ($ids !== '' ? '[msgs ' . $ids . '] ' : '') . $n['text'];
        }
        $msgs = wa_consolidate_prompt($focus, implode("\n", $notesText));
        $report = wa_ai_json($cfg, $msgs, 8192);
        // Fold chunk-level warnings/missing into the report if the model dropped them.
        $report['watchOut'] = array_values(array_unique(array_merge($report['watchOut'], $warnings)));
        $report['needsClarification'] = array_values(array_unique(array_merge($report['needsClarification'], $missing)));
    }

    wa_update_status($jobDir, ['progress' => 95, 'phase' => 'finalizing', 'message' => 'Building sources and flowchart…']);

    $report = wa_finalize_report($report, $messages);
    wa_write_json($jobDir . '/result.json', $report);
    @unlink($jobDir . '/messages.json');
    @unlink($jobDir . '/meta.json');

    wa_update_status($jobDir, ['progress' => 100, 'phase' => 'complete', 'done' => true, 'success' => true, 'message' => 'Done']);
    wlog('complete steps=' . count($report['steps']));
    exit(0);
} catch (Throwable $e) {
    wfail($jobDir, $e->getMessage());
}
