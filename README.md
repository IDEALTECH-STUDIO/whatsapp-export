# WhatsApp Export

Turn an exported WhatsApp group chat into a clear Standard Operating Procedure (SOP) and process flowchart.

**Live demo:** [stage.idealtechstudio.com/whatsApp-export](https://stage.idealtechstudio.com/whatsApp-export/)

## What it does

- Upload a `.txt` or `.zip` WhatsApp chat export (iPhone or Android format).
- Describe the process you want to document in one sentence.
- Get back a structured SOP with roles, approvals, decision points, warnings, and a flowchart — everything irrelevant stripped out.
- Edit the SOP inline, copy it, or download as PDF, SVG, or PNG.

## How it works

The chat is parsed (multi-format timestamps, multiline messages, system messages), filtered for noise, then sent through chunked AI analysis. Large chats are split into bounded slices and consolidated into one coherent SOP. The flowchart is rendered from the same structured data as the step list.

## Stack

- **Backend:** PHP 8.3 (single-file API + background worker), no framework.
- **AI:** OpenAI-compatible chat completions (DeepSeek V4 Pro by default, configurable).
- **Frontend:** Vanilla JS SPA with Mermaid (flowcharts) and jsPDF (PDF export). All libraries vendored locally — zero CDN calls at runtime.

## Setup

1. Copy `config.example.php` to `config.php` and add your CheaperInference API key. Keep this file private and out of Git. The model ID is `deepseek-v4-pro`; the original Flash configuration is automatically upgraded.
2. Serve the directory over HTTPS from an Apache/PHP host. PHP 8.3 with Phar, iconv, and HTTPS streams is required; curl, mbstring, and the ZIP extension are optional. Keep `.git` and `tests` out of the web deployment.
3. Ensure `upload_tmp_dir` is set if your host uses `open_basedir` (see Apache vhost example below).

```apache
<Directory /var/www/stage/whatsApp-export>
    php_admin_value open_basedir "/var/www/stage/"
    php_admin_value upload_tmp_dir "/var/www/stage/.tmp/"
    php_admin_value upload_max_filesize "25M"
    php_admin_value post_max_size "28M"
</Directory>
```

4. Create `/var/www/stage/.tmp/wa-export` with owner-only access for the PHP service user, outside the site's document root. Override the location with `WA_JOB_ROOT` if needed.
5. The worker uses `nohup` to detach from the HTTP request. Enable `exec()` and put `nohup` on `PATH`. Set `php_binary` in config.php or `WA_PHP_BINARY` to the PHP **CLI** executable (for example `/usr/bin/php8.3`) if it is not at `PHP_BINDIR/php`. Do not use php-fpm or httpd.
6. Ensure the web process and CLI worker receive the same environment variables and can read the same config/storage.

`WA_API_KEY`, `WA_BASE_URL`, and `WA_MODEL` override config.php. To use DeepSeek directly, set the base URL to `https://api.deepseek.com` and supply a DeepSeek key. A CheaperInference key only works with CheaperInference.

## Access and retention

The initial password dialog blocks app initialization. A successfully verified password is saved under `wa_access_password` in localStorage and checked with the server on future visits. Every API action requires the password header. The API key remains on the server. `WA_ACCESS_PASSWORD` can override the default shared password; saved old passwords will be rejected. Local storage contains the shared password as requested, so use HTTPS and trusted devices.

Raw chat and job metadata are deleted on worker success/failure. Results are deleted after the browser retrieves them and requests cleanup. Abandoned jobs older than one hour are pruned on the next analysis; this is not a timed deletion guarantee. The AI provider also receives the chat and applies its own retention policy.

## Checks

```sh
php tests/backend.php
for scenario in denied allowed missing-key stale; do php tests/api.php "$scenario"; done
node --check assets/app.js
node --check assets/auth.js
```

Browser regression checks require Playwright and its Chromium browser:

```sh
PLAYWRIGHT_MODULE=/absolute/path/to/playwright node tests/browser.cjs
```

The browser tests use mocked API responses; no conversations are sent to the provider. To explicitly run a small **live, billable** extraction/consolidation test using only synthetic chat:

```sh
php tests/live.php --run
```

## Deploying these changes

Upload `api.php`, `auth.php`, `lib.php`, `worker.php`, `index.php`, and the `assets` directory. Preserve the server's private `config.php`. Its original Flash model setting is migrated automatically; alternatively set `model` to `deepseek-v4-pro`. The new `auth.php` and `assets/auth.js` are required. No deployment is performed by these local tests.

## License

MIT
