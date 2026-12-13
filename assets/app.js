/* WhatsApp Export — SPA logic (vanilla JS, no build step) */
(function () {
  'use strict';

  var state = {
    file: null,
    fileName: '',
    focus: '',
    jobId: null,
    report: null,
    pollTimer: null,
    polling: false,
    pollFailures: 0,
    flowCounter: 0,
  };

  var $ = function (id) { return document.getElementById(id); };
  var els = {};

  function cacheEls() {
    ['screen-upload', 'screen-progress', 'screen-results', 'dropzone', 'fileInput',
     'dzTitle', 'focusInput', 'createBtn', 'errorBanner', 'bar', 'pct', 'phaseMsg',
     'progressMeta', 'progressError', 'progressSpinner', 'btnRetry', 'toolbar', 'btnCopy', 'btnPdf', 'btnSvg', 'btnPng',
     'btnRefine', 'btnClear', 'resultError', 'r-title', 'r-meta', 'r-purpose', 'r-trigger',
     'r-completion', 'sop-list', 'btnAddStep', 'flowchart', 'flowStale', 'watchout-list',
     'clarify-list', 'clarify-section', 'sources-details', 'sources-list',
    ].forEach(function (id) { els[id] = $(id); });
  }

  /* ---------------- mermaid ---------------- */
  function initMermaid() {
    if (!window.mermaid) return;
    window.mermaid.initialize({
      startOnLoad: false,
      theme: 'base',
      securityLevel: 'strict',
      flowchart: { useMaxWidth: true, htmlLabels: false, curve: 'basis', padding: 14 },
      themeVariables: {
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif',
        fontSize: '14px',
        primaryColor: '#ffffff',
        primaryBorderColor: '#c9cde0',
        primaryTextColor: '#061b31',
        lineColor: '#a3a9c0',
      },
    });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[#&<>"|{}\[\]\\]/g, function (c) { return '#' + c.charCodeAt(0) + ';'; }).replace(/\n+/g, ' ').trim();
  }

  function resolveGoto(goto, steps) {
    if (!goto) return null;
    var idx = -1;
    for (var i = 0; i < steps.length; i++) { if (String(steps[i].id) === String(goto)) { idx = i; break; } }
    return idx < 0 ? null : 's' + (idx + 1);
  }

  function buildMermaid(steps, trigger, completion) {
    var lines = ['flowchart TD'];
    lines.push('  start(["' + esc(trigger || 'Start') + '"]):::start');
    for (var i = 0; i < steps.length; i++) {
      var n = 's' + (i + 1);
      var label = (i + 1) + ' · ' + esc(steps[i].action);
      if (steps[i].decision && steps[i].branches && steps[i].branches.length) {
        lines.push('  ' + n + '{"' + label + '"}:::decision');
      } else {
        lines.push('  ' + n + '["' + label + '"]:::step');
      }
    }
    lines.push('  fin(["' + esc(completion || 'Complete') + '"]):::fin');

    for (var j = 0; j < steps.length; j++) {
      var sn = 's' + (j + 1);
      var nextN = (j + 1 < steps.length) ? 's' + (j + 2) : 'fin';
      var isDec = steps[j].decision && steps[j].branches && steps[j].branches.length;
      if (isDec) {

        for (var b = 0; b < steps[j].branches.length; b++) {
          var g = resolveGoto(steps[j].branches[b].goto, steps) || nextN;
          lines.push('  ' + sn + ' -->|"' + esc(steps[j].branches[b].label) + '"| ' + g);
        }
      } else {
        lines.push('  ' + sn + ' --> ' + nextN);
      }
    }
    if (steps.length > 0) lines.push('  start --> s1');
    else lines.push('  start --> fin');

    lines.push('classDef start fill:#533afd,stroke:#533afd,color:#ffffff,font-weight:600;');
    lines.push('classDef fin fill:#061b31,stroke:#061b31,color:#ffffff,font-weight:600;');
    lines.push('classDef step fill:#ffffff,stroke:#c9cde0,color:#061b31;');
    lines.push('classDef decision fill:#f3f0ff,stroke:#533afd,color:#533afd;');
    return lines.join('\n');
  }

  async function renderFlowchart() {
    var r = state.report;
    if (!r || !window.mermaid) return;
    var code = buildMermaid(r.steps, r.trigger, r.completion);
    state.flowCounter++;
    var version = state.flowCounter;
    var id = 'wa-flow-' + version;
    try {
      var res = await window.mermaid.render(id, code);
      if (version !== state.flowCounter) return;
      els.flowchart.innerHTML = res.svg || '';
    } catch (e) {
      if (version !== state.flowCounter) return;
      els.flowchart.innerHTML = '<div class="privacy">Could not draw the flowchart. Try editing a step to simplify it.</div>';
    }
  }

  /* ---------------- screens ---------------- */
  function show(id) {
    els['screen-upload'].hidden = (id !== 'screen-upload');
    els['screen-progress'].hidden = (id !== 'screen-progress');
    els['screen-results'].hidden = (id !== 'screen-results');
    window.scrollTo(0, 0);
  }

  function showError(el, msg) {
    if (!msg) { el.classList.remove('show'); el.textContent = ''; return; }
    el.textContent = msg;
    el.classList.add('show');
  }

  /* ---------------- upload ---------------- */
  function bindUpload() {
    var dz = els.dropzone;
    dz.addEventListener('click', function (e) {
      if (e.target.closest('.x')) return;
      els.fileInput.click();
    });
    els.fileInput.addEventListener('change', function () {
      if (els.fileInput.files && els.fileInput.files[0]) setFile(els.fileInput.files[0]);
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('drag'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('drag'); });
    });
    dz.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) setFile(f);
    });
  }

  function setFile(f) {
    var ok = /\.(txt|zip)$/i.test(f.name);
    if (!ok) { showError(els.errorBanner, 'Please choose a .txt or .zip WhatsApp chat export.'); return; }
    if (f.size > 25 * 1024 * 1024) { showError(els.errorBanner, 'The file is too large (max 25 MB).'); return; }
    state.file = f;
    state.fileName = f.name;
    showError(els.errorBanner, '');
    els.dropzone.classList.add('has-file');
    els.dropzone.querySelector('.dz-inner').innerHTML =
      '<div class="dz-title">Ready to analyze</div>' +
      '<div class="file-badge">' + escapeHtml(f.name) + ' <span class="x" title="Remove">✕</span></div>';
    els.dropzone.querySelector('.x').addEventListener('click', function (e) { e.stopPropagation(); clearFile(); });
  }

  function clearFile() {
    state.file = null;
    state.fileName = '';
    els.fileInput.value = '';
    els.dropzone.classList.remove('has-file');
    els.dropzone.querySelector('.dz-inner').innerHTML =
      '<div class="dz-title">Drop your chat export here, or click to browse</div>' +
      '<div class="dz-sub">Accepts .txt and .zip (Without Media export)</div>';
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  /* ---------------- create / analyze ---------------- */
  async function createSop() {
    if (els.createBtn.disabled) return;
    showError(els.progressError, '');
    els.btnRetry.hidden = true;
    els.progressSpinner.hidden = false;
    var focus = els.focusInput.value.trim();
    if (!state.file) { showError(els.errorBanner, 'Please upload a WhatsApp chat export first.'); return; }
    if (!focus) { showError(els.errorBanner, 'Please describe the process you want to document.'); return; }
    showError(els.errorBanner, '');
    state.focus = focus;

    var fd = new FormData();
    fd.append('action', 'analyze');
    fd.append('focus', focus);
    fd.append('file', state.file);

    els.createBtn.disabled = true;
    els.createBtn.textContent = 'Starting…';
    show('screen-progress');
    setProgress(0, 'Uploading and parsing…', '');
    try {
      var resp = await window.waFetch('api.php', { method: 'POST', body: fd });
      var data = await resp.json();
      if (!resp.ok || data.error) throw new Error(data.error || 'Upload failed.');
      state.jobId = data.job_id;
      els.progressMeta.textContent = data.message_count + ' messages · ' + fmtSize(data.total_chars) +
        (data.chunk_count > 1 ? ' · analyzed in ' + data.chunk_count + ' parts' : '');
      try { sessionStorage.setItem('wa_job', JSON.stringify({ jobId: data.job_id, focus: focus, fileName: state.fileName })); } catch (_) {}
      startPolling();
    } catch (e) {
      els.createBtn.disabled = false;
      els.createBtn.textContent = 'Create SOP';
      show('screen-upload');
      showError(els.errorBanner, e.message || 'Something went wrong.');
    }
  }

  function setProgress(pct, msg, meta) {
    els.bar.style.width = pct + '%';
    els.pct.textContent = pct + '%';
    els.phaseMsg.textContent = msg;
    if (meta !== undefined) els.progressMeta.textContent = meta;
  }

  function startPolling() {
    stopPolling();
    state.pollFailures = 0;
    state.pollTimer = setInterval(pollStatus, 1800);
    pollStatus();
  }
  function stopPolling() { if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; } }

  async function pollStatus() {
    if (!state.jobId || state.polling) return;
    state.polling = true;
    try {
      var resp = await window.waFetch('api.php?action=status&job=' + state.jobId);
      if (resp.status === 404) { failJob('The analysis job was lost. Please try again.'); return; }
      if (!resp.ok) throw new Error('Could not check the analysis status.');
      var s = await resp.json();
      state.pollFailures = 0;
      setProgress(s.progress || 0, s.message || s.phase || '', els.progressMeta.textContent);
      if (s.error || s.phase === 'error' || (s.done && s.success === false)) {
        failJob(s.error || 'Analysis failed.');
        cleanupJob();
        return;
      }
      if (s.done && s.success) { stopPolling(); await loadResult(); }
    } catch (e) {
      if (++state.pollFailures >= 5) failJob('Connection lost. Refresh to resume this analysis, or go back to try again.', true);
    } finally { state.polling = false; }
  }

  function forgetJob() { try { sessionStorage.removeItem('wa_job'); } catch (_) {} }
  async function cleanupJob() {
    if (!state.jobId) return;
    var fd = new FormData();
    fd.append('action', 'cleanup');
    fd.append('job', state.jobId);
    try { await window.waFetch('api.php', { method: 'POST', body: fd }); } catch (_) {}
  }

  function failJob(msg, resumable) {
    stopPolling();
    if (!resumable) forgetJob();
    els.btnRetry.hidden = false;
    els.progressSpinner.hidden = true;
    els.createBtn.disabled = false;
    els.createBtn.textContent = 'Create SOP';
    show('screen-progress');
    showError(els.progressError, msg);
  }

  async function loadResult() {
    try {
      var resp = await window.waFetch('api.php?action=result&job=' + state.jobId);
      var r = await resp.json();
      if (!resp.ok || r.error) throw new Error(r.error || 'Could not load the result.');
      state.report = r;
      await cleanupJob();
      forgetJob();
      renderReport();
      show('screen-results');
      els.createBtn.disabled = false;
      els.createBtn.textContent = 'Create SOP';
    } catch (e) {
      failJob(e.message || 'Could not load the result.');
    }
  }

  function fmtSize(chars) {
    var kb = chars / 1024;
    if (kb < 1) return chars + ' characters';
    if (kb < 1024) return Math.round(kb) + ' KB of text';
    return (kb / 1024).toFixed(1) + ' MB of text';
  }

  /* ---------------- render report ---------------- */
  function renderReport() {
    var r = state.report;
    els['r-title'].textContent = r.title || 'Untitled process';
    els['r-purpose'].textContent = r.purpose || '';
    els['r-trigger'].textContent = r.trigger || '';
    els['r-completion'].textContent = r.completion || '';
    els['r-meta'].textContent = r.steps.length + ' steps · from ' + (r.sources.length || 0) + ' supporting messages';
    renderSteps();
    renderWatchout();
    renderClarify();
    renderSources();
    renderFlowchart();
    showError(els.resultError, '');
  }

  function renderSteps() {
    var r = state.report;
    els['r-meta'].textContent = r.steps.length + ' steps · from ' + (r.sources.length || 0) + ' supporting messages';
    var list = els['sop-list'];
    list.innerHTML = '';
    r.steps.forEach(function (st, i) {
      var div = document.createElement('div');
      div.className = 'sop-step';
      div.innerHTML =
        '<div class="step-num">' + (i + 1) + '</div>' +
        '<div class="step-body">' +
          '<div class="step-action" contenteditable="true" data-field="action" data-step="' + i + '">' + escapeHtml(st.action) + '</div>' +
          stepMetaHtml(st) +
        '</div>' +
        '<div class="step-actions">' +
          (st.decision ? '<div class="chip decision" title="Decision point">⤷ branch</div>' : '') +
          '<button class="icon-btn" title="Delete step" data-del="' + i + '">✕</button>' +
        '</div>';
      list.appendChild(div);
    });
    if (!r.steps.length) list.innerHTML = '<div class="privacy">No steps could be extracted. Refine your focus and try again.</div>';
    bindStepEvents();
  }

  function stepMetaHtml(st) {
    var html = '<div class="step-meta">';
    if (st.role) html += '<span class="chip role" contenteditable="true" data-field="role" data-step="' + st.id + '"><b>Role:</b> ' + escapeHtml(st.role) + '</span>';
    if (st.approval) html += '<span class="chip approval" contenteditable="true" data-field="approval" data-step="' + st.id + '"><b>Approval:</b> ' + escapeHtml(st.approval) + '</span>';
    if (st.tool) html += '<span class="chip tool" contenteditable="true" data-field="tool" data-step="' + st.id + '"><b>Tool:</b> ' + escapeHtml(st.tool) + '</span>';
    if (st.handoff) html += '<span class="chip handoff" contenteditable="true" data-field="handoff" data-step="' + st.id + '"><b>Handoff:</b> ' + escapeHtml(st.handoff) + '</span>';
    html += '</div>';
    return html;
  }

  function bindStepEvents() {
    // Action text edits (bound by data-step index).
    els['sop-list'].querySelectorAll('[data-field="action"]').forEach(function (el) {
      el.addEventListener('input', function () {
        var i = parseInt(el.dataset.step, 10);
        state.report.steps[i].action = el.textContent.trim() || '(untitled step)';
        markFlowStale();
        renderFlowchart();
      });
    });
    // Meta chips (bound by data-step = step id).
    els['sop-list'].querySelectorAll('[data-field="role"], [data-field="approval"], [data-field="tool"], [data-field="handoff"]').forEach(function (el) {
      el.addEventListener('input', function () {
        var id = el.dataset.step;
        var field = el.dataset.field;
        var step = state.report.steps.find(function (s) { return String(s.id) === String(id); });
        if (!step) return;
        var labelRe = /^[^:]*:\s*/;
        var val = el.textContent.replace(labelRe, '').trim();
        step[field] = val || null;
      });
    });
    els['sop-list'].querySelectorAll('[data-del]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var i = parseInt(btn.dataset.del, 10);
        deleteStep(i);
      });
    });
  }

  function deleteStep(i) {
    state.report.steps.splice(i, 1);
    state.report.steps = renumberSteps(state.report.steps);
    renderSteps();
    renderFlowchart();
    showError(els.resultError, '');
  }

  function renumberSteps(steps) {
    var map = {};
    for (var i = 0; i < steps.length; i++) { map[String(steps[i].id)] = String(i + 1); }
    for (var j = 0; j < steps.length; j++) {
      steps[j].id = String(j + 1);
      if (steps[j].branches) {
        steps[j].branches = steps[j].branches.filter(function (branch) { return map[String(branch.goto || '')]; });
        for (var b = 0; b < steps[j].branches.length; b++) {
          var g = String(steps[j].branches[b].goto || '');
          steps[j].branches[b].goto = map[g] || '';
        }
      }
    }
    return steps;
  }

  function markFlowStale() {
    els.flowStale.classList.add('show');
    setTimeout(function () { els.flowStale.classList.remove('show'); }, 2600);
  }

  function renderWatchout() {
    var r = state.report;
    els['watchout-list'].innerHTML = (r.watchOut && r.watchOut.length)
      ? r.watchOut.map(function (w) { return '<li>' + escapeHtml(w) + '</li>'; }).join('')
      : '<div class="privacy">Nothing flagged.</div>';
  }

  function renderClarify() {
    var r = state.report;
    if (r.needsClarification && r.needsClarification.length) {
      els['clarify-section'].style.display = '';
      els['clarify-list'].innerHTML = r.needsClarification.map(function (c) { return '<li>' + escapeHtml(c) + '</li>'; }).join('');
    } else {
      els['clarify-section'].style.display = 'none';
    }
  }

  function renderSources() {
    var r = state.report;
    if (!r.sources || !r.sources.length) { els['sources-details'].style.display = 'none'; return; }
    els['sources-details'].style.display = '';
    els['sources-list'].innerHTML = r.sources.map(function (s) {
      return '<div class="source-item">' +
        '<div class="src-meta"><b>#' + s.id + '</b> · ' + escapeHtml(s.sender) + ' · ' + escapeHtml(s.date) + '</div>' +
        '<div class="src-text">' + escapeHtml(s.excerpt) + '</div>' +
        '</div>';
    }).join('');
  }

  /* ---------------- editable report fields ---------------- */
  function bindReportFields() {
    [['r-title', 'title'], ['r-purpose', 'purpose'], ['r-trigger', 'trigger'], ['r-completion', 'completion']].forEach(function (pair) {
      els[pair[0]].addEventListener('input', function () {
        state.report[pair[1]] = els[pair[0]].textContent.trim();
        if (pair[1] === 'trigger' || pair[1] === 'completion') { markFlowStale(); renderFlowchart(); }
      });
    });
    els.btnAddStep.addEventListener('click', function () {
      var nextId = String(state.report.steps.length + 1);
      state.report.steps.push({ id: nextId, action: 'New step', role: null, tool: null, approval: null, handoff: null, decision: false, branches: [], sources: [] });
      renderSteps();
      renderFlowchart();
    });
  }

  /* ---------------- exports ---------------- */
  function sopAsText() {
    var r = state.report;
    var out = [];
    out.push(r.title || 'Process');
    out.push('');
    if (r.purpose) { out.push('Purpose'); out.push(r.purpose); out.push(''); }
    if (r.trigger || r.completion) {
      out.push('Start and finish');
      if (r.trigger) out.push('Starts: ' + r.trigger);
      if (r.completion) out.push('Complete: ' + r.completion);
      out.push('');
    }
    out.push('Step-by-step SOP');
    r.steps.forEach(function (st, i) {
      var line = (i + 1) + '. ' + st.action;
      var meta = [];
      if (st.role) meta.push('Role: ' + st.role);
      if (st.approval) meta.push('Approval: ' + st.approval);
      if (st.tool) meta.push('Tool: ' + st.tool);
      if (st.handoff) meta.push('Handoff: ' + st.handoff);
      out.push(line + (meta.length ? '  (' + meta.join(' · ') + ')' : ''));
    });
    if (r.watchOut && r.watchOut.length) {
      out.push(''); out.push('Watch out for');
      r.watchOut.forEach(function (w) { out.push('- ' + w); });
    }
    if (r.needsClarification && r.needsClarification.length) {
      out.push(''); out.push('Needs clarification');
      r.needsClarification.forEach(function (c) { out.push('- ' + c); });
    }
    return out.join('\n');
  }

  async function copySop() {
    try {
      await navigator.clipboard.writeText(sopAsText());
      flashBtn(els.btnCopy, 'Copied');
    } catch (e) {
      var ta = document.createElement('textarea');
      ta.value = sopAsText();
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      flashBtn(els.btnCopy, 'Copied');
    }
  }

  async function rasterizeFlowchart(scale) {
    var svgEl = els.flowchart.querySelector('svg');
    if (!svgEl) throw new Error('No flowchart to export.');
    var svgData = new XMLSerializer().serializeToString(svgEl);
    var blob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var img = new Image();
    await new Promise(function (res, rej) { img.onload = res; img.onerror = rej; img.src = url; });
    var vb = svgEl.viewBox && svgEl.viewBox.baseVal;
    var w = (vb && vb.width) || svgEl.clientWidth || img.naturalWidth || 800;
    var h = (vb && vb.height) || svgEl.clientHeight || img.naturalHeight || 600;
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(w * scale));
    canvas.height = Math.max(1, Math.ceil(h * scale));
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    return { dataURL: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
  }

  function downloadBlob(blob, filename) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); document.body.removeChild(a); }, 500);
  }

  function slug() {
    var s = (state.report && state.report.title) || 'whatsapp-sop';
    return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'whatsapp-sop';
  }

  async function downloadSvg() {
    var svgEl = els.flowchart.querySelector('svg');
    if (!svgEl) { showError(els.resultError, 'No flowchart to export.'); return; }
    var svgData = new XMLSerializer().serializeToString(svgEl);
    downloadBlob(new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' }), slug() + '-flowchart.svg');
  }

  async function downloadPng() {
    try {
      var img = await rasterizeFlowchart(2);
      var b = atob(img.dataURL.split(',')[1]);
      var arr = new Uint8Array(b.length);
      for (var i = 0; i < b.length; i++) arr[i] = b.charCodeAt(i);
      downloadBlob(new Blob([arr], { type: 'image/png' }), slug() + '-flowchart.png');
    } catch (e) { showError(els.resultError, 'Could not export the flowchart image.'); }
  }

  async function downloadPdf() {
    try {
      var r = state.report;
      var jsPDF = window.jspdf && window.jspdf.jsPDF;
      if (!jsPDF) { showError(els.resultError, 'PDF library failed to load.'); return; }
      var doc = new jsPDF({ unit: 'pt', format: 'a4' });
      var pageW = doc.internal.pageSize.getWidth();
      var pageH = doc.internal.pageSize.getHeight();
      var margin = 50;
      var maxW = pageW - margin * 2;
      var y = margin;
      var bottom = pageH - margin;

      function lineH(size) { return size * 1.35; }
      function ensure(need) { if (y + need > bottom) { doc.addPage(); y = margin; } }
      function text(str, size, color, bold, gap) {
        doc.setFont('helvetica', bold ? 'bold' : 'normal');
        doc.setFontSize(size);
        doc.setTextColor(color[0], color[1], color[2]);
        var lines = doc.splitTextToSize(str || '', maxW);
        lines.forEach(function (line) {
          ensure(lineH(size));
          doc.text(line, margin, y);
          y += lineH(size);
        });
        y += gap || 4;
      }
      var navy = [6, 27, 49], ink = [60, 66, 87], muted = [107, 114, 128], purple = [83, 58, 253];

      text(r.title || 'Process', 22, navy, true, 8);
      if (r.purpose) { text('Purpose', 12, muted, true, 2); text(r.purpose, 11.5, ink, false, 10); }
      if (r.trigger || r.completion) {
        text('Start and finish', 12, muted, true, 2);
        if (r.trigger) text('Starts: ' + r.trigger, 11.5, ink, false, 3);
        if (r.completion) text('Complete: ' + r.completion, 11.5, ink, false, 10);
      }
      text('Step-by-step SOP', 12, muted, true, 4);
      r.steps.forEach(function (st, i) {
        var line = (i + 1) + '. ' + st.action;
        var meta = [];
        if (st.role) meta.push('Role: ' + st.role);
        if (st.approval) meta.push('Approval: ' + st.approval);
        if (st.tool) meta.push('Tool: ' + st.tool);
        if (st.handoff) meta.push('Handoff: ' + st.handoff);
        text(line, 11.5, ink, false, 1);
        if (meta.length) text('     ' + meta.join('  ·  '), 10, purple, false, 4);
      });
      if (r.watchOut && r.watchOut.length) {
        text('Watch out for', 12, muted, true, 3);
        r.watchOut.forEach(function (w) { text('•  ' + w, 11, ink, false, 3); });
      }
      if (r.needsClarification && r.needsClarification.length) {
        text('Needs clarification', 12, muted, true, 3);
        r.needsClarification.forEach(function (c) { text('•  ' + c, 11, ink, false, 3); });
      }

      // Flowchart on a new page.
      var img = await rasterizeFlowchart(1.5);
      doc.addPage();
      var fw = maxW;
      var fh = fw * (img.height / img.width);
      if (fh > pageH - margin * 2) { fh = pageH - margin * 2; fw = fh * (img.width / img.height); }
      var fx = (pageW - fw) / 2;
      doc.addImage(img.dataURL, 'PNG', fx, margin, fw, fh);

      doc.save(slug() + '.pdf');
    } catch (e) {
      showError(els.resultError, 'Could not build the PDF: ' + e.message);
    }
  }

  function flashBtn(btn, label) {
    var orig = btn.textContent;
    btn.textContent = label;
    setTimeout(function () { btn.textContent = orig; }, 1400);
  }

  /* ---------------- clear / refine ---------------- */
  async function clearAll() {
    stopPolling();
    if (state.jobId) {
      try {
        var fd = new FormData();
        fd.append('action', 'cleanup');
        fd.append('job', state.jobId);
        await window.waFetch('api.php', { method: 'POST', body: fd });
      } catch (e) {}
    }
    state.jobId = null;
    state.report = null;
    state.file = null;
    state.fileName = '';
    forgetJob();
    els.focusInput.value = '';
    els.fileInput.value = '';
    clearFile();
    showError(els.resultError, '');
    showError(els.progressError, '');
    show('screen-upload');
  }

  function refineFocus() {
    els.focusInput.value = state.focus;
    if (state.file) {
      els.dropzone.classList.add('has-file');
      els.dropzone.querySelector('.dz-inner').innerHTML =
        '<div class="dz-title">Ready to analyze</div>' +
        '<div class="file-badge">' + escapeHtml(state.fileName) + ' <span class="x" title="Remove">✕</span></div>';
      els.dropzone.querySelector('.x').addEventListener('click', function (e) { e.stopPropagation(); clearFile(); });
    }
    show('screen-upload');
    els.focusInput.focus();
  }

  /* ---------------- boot ---------------- */
  function boot() {
    cacheEls();
    initMermaid();
    bindUpload();
    bindReportFields();

    els.createBtn.addEventListener('click', createSop);
    els.focusInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') createSop(); });

    els.btnCopy.addEventListener('click', copySop);
    els.btnPdf.addEventListener('click', downloadPdf);
    els.btnSvg.addEventListener('click', downloadSvg);
    els.btnPng.addEventListener('click', downloadPng);
    els.btnClear.addEventListener('click', clearAll);
    els.btnRefine.addEventListener('click', refineFocus);
    els.btnRetry.addEventListener('click', function () { forgetJob(); refineFocus(); });

    // Tabs.
    document.querySelectorAll('.tab').forEach(function (t) {
      t.addEventListener('click', function () {
        document.querySelectorAll('.tab').forEach(function (x) { x.classList.remove('active'); });
        document.querySelectorAll('.tabpanel').forEach(function (x) { x.classList.remove('active'); });
        t.classList.add('active');
        document.getElementById('panel-' + t.dataset.tab).classList.add('active');
      });
    });

    // Resume an in-flight job after a refresh (session-scoped only).
    var pending = null;
    try { pending = JSON.parse(sessionStorage.getItem('wa_job') || 'null'); } catch (e) {}
    if (pending && pending.jobId) {
      state.jobId = pending.jobId;
      state.focus = pending.focus || '';
      state.fileName = pending.fileName || '';
      els.progressMeta.textContent = pending.fileName || '';
      show('screen-progress');
      setProgress(2, 'Resuming analysis…', pending.fileName || '');
      startPolling();
    } else {
      show('screen-upload');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
