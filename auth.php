<?php
// The browser remembers the requested shared password; the API verifies it on every request.
function wa_authorized($password) {
    $configured = getenv('WA_ACCESS_PASSWORD');
    $expected = $configured !== false ? hash('sha256', $configured) : 'b780d8a4f8d9ddbd3d4b52a1d4f4b7fb71c7c27ac20294495bbbcee09a349347';
    return is_string($password) && hash_equals($expected, hash('sha256', $password));
}
