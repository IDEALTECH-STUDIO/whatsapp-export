<?php
/**
 * WhatsApp Export — HTTP API.
 *   GET  api.php?action=status&job=<id>
 *   GET  api.php?action=result&job=<id>
 *   POST api.php?action=cleanup   {job}
 *   POST api.php?action=analyze   multipart: file, focus
 */

require __DIR__ . '/lib.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

function wa_out($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function wa_job_dir($jobId) {
    $jobId = preg_replace('/[^a-f0-9]/', '', $jobId);
    if ($jobId === '') return null;
    return WA_JOB_ROOT . '/' . $jobId;
}

function wa_prune_stale($maxAgeSec = 3600) {
    if (!is_dir(WA_JOB_ROOT)) return;
    foreach (glob(WA_JOB_ROOT . '/*') ?: [] as $d) {
        if (is_dir($d) && (time() - @filemtime($d) > $maxAgeSec)) {
            wa_rrmdir($d);
        }
    }
}

function wa_active_jobs($max = 4) {
    $active = 0;
    if (is_dir(WA_JOB_ROOT)) {
        foreach (glob(WA_JOB_ROOT . '/*/job.json') ?: [] as $f) {
            $s = @json_decode(@file_get_contents($f), true);
            if (is_array($s) && empty($s['done']) && isset($s['heartbeat']) && (time() - $s['heartbeat'] < 180)) {
                $active++;
            }
        }
    }
    return $active >= $max;
}

$action = $_GET['action'] ?? ($_POST['action'] ?? '');

try {
    if (!is_dir(WA_JOB_ROOT)) @mkdir(WA_JOB_ROOT, 0775, true);

    switch ($action) {
        case 'status':
            $dir = wa_job_dir($_GET['job'] ?? '');
            if (!$dir || !is_file($dir . '/job.json')) wa_out(['error' => 'Job not found.'], 404);
            $s = json_decode(file_get_contents($dir . '/job.json'), true);
            wa_out($s ?: ['error' => 'Job not found.'], $s ? 200 : 404);
            break;

        case 'result':
            $dir = wa_job_dir($_GET['job'] ?? '');
            if (!$dir || !is_file($dir . '/result.json')) wa_out(['error' => 'Result not ready.'], 404);
            $r = json_decode(file_get_contents($dir . '/result.json'), true);
            if (!is_array($r)) wa_out(['error' => 'Result is corrupt.'], 500);
            wa_out($r);
            break;

        case 'cleanup':
            $dir = wa_job_dir($_POST['job'] ?? '');
            if ($dir && is_dir($dir)) wa_rrmdir($dir);
            wa_out(['ok' => true]);
            break;

        case 'analyze':
            if ($_SERVER['REQUEST_METHOD'] !== 'POST') wa_out(['error' => 'Use POST.'], 405);
            if (wa_active_jobs()) wa_out(['error' => 'The server is busy with other analyses. Please wait a moment and try again.'], 429);

            $focus = trim((string)($_POST['focus'] ?? ''));
            if ($focus === '') wa_out(['error' => 'Please describe the process you want to document.'], 422);
            if (mb_strlen_soft($focus) > 600) wa_out(['error' => 'Please keep the focus description to one sentence.'], 422);

            if (empty($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) {
                $msg = 'Upload failed.';
                if (!empty($_FILES['file']['error'])) {
                    if ($_FILES['file']['error'] === UPLOAD_ERR_INI_SIZE || $_FILES['file']['error'] === UPLOAD_ERR_FORM_SIZE) $msg = 'The file is too large (max 25 MB).';
                }
                wa_out(['error' => $msg], 400);
            }
            $up = $_FILES['file'];
            if ($up['size'] > WA_MAX_UPLOAD_BYTES) wa_out(['error' => 'The file is too large (max 25 MB).'], 413);

            $name = strtolower($up['name']);
            $ext = pathinfo($name, PATHINFO_EXTENSION);
            if (!in_array($ext, ['txt', 'zip'], true)) wa_out(['error' => 'Please upload a .txt or .zip WhatsApp chat export.'], 415);

            // Read + parse the chat text.
            if ($ext === 'zip') {
                $text = wa_extract_zip_text($up['tmp_name']);
            } else {
                $text = wa_to_utf8(file_get_contents($up['tmp_name']));
            }
            $messages = wa_parse_whatsapp($text);
            if (count($messages) < 2) {
                wa_out(['error' => 'Could not find chat messages in that file. Make sure it is a WhatsApp "Export Chat" text export (not a screenshot or PDF).'], 422);
            }
            $totalChars = array_reduce($messages, function ($c, $m) { return $c + strlen($m['text']); }, 0);

            // Create job + launch worker.
            wa_prune_stale();
            $jobId = bin2hex(random_bytes(12));
            $dir = WA_JOB_ROOT . '/' . $jobId;
            @mkdir($dir, 0775, true);

            wa_write_json($dir . '/messages.json', $messages);
            wa_write_json($dir . '/meta.json', [
                'focus' => $focus,
                'message_count' => count($messages),
                'total_chars' => $totalChars,
            ]);
            wa_update_status($dir, ['progress' => 3, 'phase' => 'queued', 'message' => 'Starting analysis…']);

            // PHP_BINARY under Apache (mod_php) points at the httpd binary, not the CLI.
            // Use the CLI php so the worker runs standalone and detaches cleanly.
            $phpBin = (defined('PHP_BINARY') && PHP_BINARY && stripos(PHP_BINARY, 'apache') === false)
                ? PHP_BINARY
                : '/usr/bin/php';
            if (!is_executable($phpBin)) $phpBin = '/usr/bin/php8.3';
            $cmd = sprintf(
                'nohup setsid %s %s %s > /dev/null 2>&1 </dev/null &',
                escapeshellcmd($phpBin),
                escapeshellcmd(__DIR__ . '/worker.php'),
                escapeshellarg($jobId)
            );
            exec($cmd);

            wa_out([
                'job_id' => $jobId,
                'message_count' => count($messages),
                'total_chars' => $totalChars,
                'chunk_count' => count(wa_build_chunks($messages)),
            ]);
            break;

        default:
            wa_out(['error' => 'Unknown action.'], 400);
    }
} catch (Throwable $e) {
    wa_out(['error' => $e->getMessage()], 500);
}
