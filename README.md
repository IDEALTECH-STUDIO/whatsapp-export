# WhatsApp Export

Turn an exported WhatsApp group chat into a clear Standard Operating Procedure (SOP) and process flowchart.

**Live demo:** [stage.idealtechstudio.com/whatsApp-export](https://stage.idealtechstudio.com/whatsApp-export/)

## What it does

- Upload a `.txt` or `.zip` WhatsApp chat export (iPhone or Android format).
- Describe the process you want to document in one sentence.
- Get back a structured SOP with roles, approvals, decision points, warnings, and a flowchart — everything irrelevant stripped out.
- Edit the SOP inline, copy it, or download as PDF, SVG, or PNG.

## How it works

The chat is parsed (multi-format timestamps, multiline messages, system messages), filtered for noise, then sent through chunked AI analysis. If the chat is large it's split into overlapping slices and consolidated into one coherent SOP. The flowchart is rendered from the same structured data as the step list, so they always stay consistent.

## Stack

- **Backend:** PHP 8.3 (single-file API + background worker), no framework.
- **AI:** OpenAI-compatible chat completions (DeepSeek V4 Flash by default, configurable).
- **Frontend:** Vanilla JS SPA with Mermaid (flowcharts) and jsPDF (PDF export). All libraries vendored locally — zero CDN calls at runtime.

## Setup

1. Copy `config.example.php` to `config.php` and add your OpenAI-compatible API key.
2. Serve the directory from any Apache/PHP host with `AllowOverride All` (for `.htaccess` if using SPA routing) or just point a vhost at the folder.
3. Ensure `upload_tmp_dir` is set if your host uses `open_basedir` (see Apache vhost example below).

```apache
<Directory /var/www/stage/whatsApp-export>
    php_admin_value open_basedir "/var/www/stage/"
    php_admin_value upload_tmp_dir "/var/www/stage/.tmp/"
    php_admin_value upload_max_filesize "25M"
    php_admin_value post_max_size "28M"
</Directory>
```

4. The worker uses `nohup setsid` to detach from the HTTP request — make sure `exec()` is not disabled and `nohup`/`setsid` are on `PATH`.

## License

MIT