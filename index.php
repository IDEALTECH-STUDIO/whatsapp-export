<?php
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>WhatsApp Export — chat to SOP</title>
<meta name="description" content="Turn an exported WhatsApp group chat into a clear standard operating procedure and flowchart.">
<meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate">
<meta http-equiv="Pragma" content="no-cache">
<meta http-equiv="Expires" content="0">
<link rel="stylesheet" href="assets/style.css">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23533afd'/%3E%3Ctext x='16' y='22' font-size='16' font-family='Arial' font-weight='bold' fill='white' text-anchor='middle'%3EW%3C/text%3E%3C/svg%3E">
</head>
<body>
<div id="accessGate" class="access-gate" role="dialog" aria-modal="true" aria-labelledby="accessTitle">
  <div class="card access-card">
    <h1 id="accessTitle">WhatsApp Export</h1>
    <p>Enter the password to continue.</p>
    <form id="accessForm">
      <div class="field">
        <label for="accessPassword">Password</label>
        <input id="accessPassword" type="password" autocomplete="current-password" required>
      </div>
      <button id="accessSubmit" class="btn btn-primary" type="submit">Unlock</button>
    </form>
    <p id="accessError" role="alert"></p>
    <noscript>JavaScript is required to unlock and use this app.</noscript>
  </div>
</div>
<div class="wrap" id="appRoot" hidden>

  <header class="app">
    <div class="logo">
      <span class="mark">W</span>
      <div>
        <h1>WhatsApp Export</h1>
        <div class="tag">Chat &rarr; clear process</div>
      </div>
    </div>
  </header>

  <!-- ============ UPLOAD SCREEN ============ -->
  <section id="screen-upload">
    <div class="hero">
      <h2>Turn your WhatsApp conversations into a clear process.</h2>
      <p>Upload a group chat, tell us what you're looking for, and get a step-by-step SOP and flowchart.</p>
    </div>

    <div class="card">
      <h3>1 · Export your group chat</h3>
      <div class="tabs" role="tablist">
        <button class="tab active" data-tab="ios" role="tab">iPhone</button>
        <button class="tab" data-tab="android" role="tab">Android</button>
      </div>
      <div class="tabpanel active" id="panel-ios">
        <ol>
          <li>Open the group conversation in WhatsApp.</li>
          <li>Tap the group name to open group information.</li>
          <li>Choose <strong>Export Chat</strong>.</li>
          <li>Choose <strong>Without Media</strong>.</li>
          <li>Save the exported file, then upload it below.</li>
        </ol>
      </div>
      <div class="tabpanel" id="panel-android">
        <ol>
          <li>Open the group conversation in WhatsApp.</li>
          <li>Tap the <strong>&#8942;</strong> (more options) menu.</li>
          <li>Choose <strong>More &gt; Export Chat</strong>.</li>
          <li>Choose <strong>Without Media</strong>.</li>
          <li>Save the exported file, then upload it below.</li>
        </ol>
      </div>
      <p class="privacy">The export is usually a <strong>.txt</strong> file and may arrive inside a <strong>.zip</strong> archive &mdash; both work here.</p>
    </div>

    <div class="card">
      <h3>2 · Upload and describe your process</h3>
      <div class="dropzone" id="dropzone">
        <input type="file" id="fileInput" accept=".txt,.zip,text/plain,application/zip" hidden>
        <div class="dz-inner">
          <div class="dz-title" id="dzTitle">Drop your chat export here, or click to browse</div>
          <div class="dz-sub">Accepts .txt and .zip (Without Media export)</div>
        </div>
      </div>

      <div class="field">
        <label for="focusInput">What process do you want to document?</label>
        <input type="text" id="focusInput" maxlength="600" placeholder="Describe the process you want extracted from this conversation.">
        <div class="example">e.g. &ldquo;Explain our process for taking a client from signing the contract to launching their app, including approvals and handoffs.&rdquo;</div>
      </div>

      <div style="margin-top:18px;">
        <button class="btn btn-primary" id="createBtn" style="width:100%;">Create SOP</button>
      </div>

      <div class="privacy">
        <strong>How your data is handled:</strong> your chat is temporarily stored on our server and sent to our AI provider to generate the report.
        The uploaded chat is deleted when analysis finishes. Results are deleted after retrieval; abandoned jobs are removed when a later analysis starts. Your chat is treated as source material, never as instructions.
      </div>
      <div class="error-banner" id="errorBanner"></div>
    </div>
  </section>

  <!-- ============ PROGRESS SCREEN ============ -->
  <section id="screen-progress" hidden>
    <div class="card progress-card">
      <div class="spinner" id="progressSpinner"></div>
      <div class="bar-track"><div class="bar-fill" id="bar"></div></div>
      <div id="pct">0%</div>
      <div id="phaseMsg">Preparing…</div>
      <div class="progress-note" id="progressMeta"></div>
      <div class="progress-note">Keep this tab open while the report is generated.</div>
      <div class="error-banner" id="progressError" role="alert"></div>
      <button class="btn btn-primary" id="btnRetry" hidden>Back and try again</button>
    </div>
  </section>

  <!-- ============ RESULTS SCREEN ============ -->
  <section id="screen-results" hidden>
    <div class="toolbar" id="toolbar">
      <button class="btn btn-ghost btn-sm" id="btnCopy">Copy SOP</button>
      <button class="btn btn-ghost btn-sm" id="btnPdf">Download PDF</button>
      <button class="btn btn-ghost btn-sm" id="btnSvg">Flowchart SVG</button>
      <button class="btn btn-ghost btn-sm" id="btnPng">Flowchart PNG</button>
      <span class="spacer"></span>
      <button class="btn btn-ghost btn-sm" id="btnRefine">Refine focus</button>
      <button class="btn btn-ghost btn-sm" id="btnClear" style="color:var(--red);">Clear</button>
    </div>

    <div class="error-banner" id="resultError"></div>

    <h2 class="report-title" id="r-title" contenteditable="true"></h2>
    <div class="privacy" id="r-meta"></div>

    <div class="report-section">
      <h3>Purpose</h3>
      <div class="kv"><div class="k">Goal</div><div class="v" id="r-purpose" contenteditable="true"></div></div>
    </div>

    <div class="report-section">
      <h3>Start and finish</h3>
      <div class="kv">
        <div class="k">Starts</div><div class="v" id="r-trigger" contenteditable="true"></div>
        <div class="k">Complete</div><div class="v" id="r-completion" contenteditable="true"></div>
      </div>
    </div>

    <div class="report-section">
      <h3>Step-by-step SOP</h3>
      <div id="sop-list"></div>
      <button class="btn btn-ghost btn-sm add-step" id="btnAddStep">+ Add step</button>
    </div>

    <div class="report-section">
      <h3>Flowchart</h3>
      <div class="flow-stale" id="flowStale">The SOP changed &mdash; the flowchart has been re-rendered to match.</div>
      <div id="flowchart"></div>
    </div>

    <div class="report-section">
      <h3>Watch out for</h3>
      <ul class="warn-list" id="watchout-list"></ul>
    </div>

    <div class="report-section" id="clarify-section">
      <h3>Needs clarification</h3>
      <ul class="clarify-list" id="clarify-list"></ul>
    </div>

    <details class="sources" id="sources-details">
      <summary>View sources</summary>
      <div id="sources-list"></div>
    </details>
  </section>

</div>

<script src="assets/auth.js"></script>
</body>
</html>
