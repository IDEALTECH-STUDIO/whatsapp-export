<?php
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$scenario = $argv[1] ?? '';
$_GET['action'] = $scenario === 'missing-key' ? 'analyze' : 'auth';
$_SERVER['REQUEST_METHOD'] = 'POST';
$_SERVER['HTTP_X_WA_PASSWORD'] = $scenario === 'denied' ? 'wrong' : 'arvinAndFriends42';
$root = sys_get_temp_dir() . '/wa-api-test-' . bin2hex(random_bytes(6));
putenv('WA_JOB_ROOT=' . $root);
if ($scenario === 'missing-key') putenv('WA_API_KEY=');
$expected = ['denied' => 401, 'allowed' => 200, 'missing-key' => 500, 'stale' => 200][$scenario] ?? 0;
if ($scenario === 'stale') {
    $_GET = ['action' => 'status', 'job' => str_repeat('a', 24)];
    mkdir($root . '/' . $_GET['job'], 0700, true);
    file_put_contents($root . '/' . $_GET['job'] . '/job.json', json_encode(['phase' => 'queued', 'done' => false, 'heartbeat' => time() - 60]));
}
ob_start();
register_shutdown_function(function () use ($expected, $scenario, $root) {
    $data = json_decode(ob_get_clean(), true);
    $ok = http_response_code() === $expected;
    if ($scenario === 'stale') $ok = $ok && $data['done'] === true && $data['success'] === false;
    if ($scenario === 'allowed') $ok = $ok && $data['ok'] === true;
    if ($scenario === 'missing-key') $ok = $ok && str_contains($data['error'], 'API key');
    if (function_exists('wa_rrmdir')) wa_rrmdir($root);
    echo ($ok ? 'PASS' : 'FAIL') . " API $scenario\n";
    if (!$ok) exit(1);
});
require __DIR__ . '/../api.php';
