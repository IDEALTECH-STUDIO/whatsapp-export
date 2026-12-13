/* Block app initialization until the server accepts the remembered/shared password. */
(function () {
  'use strict';
  var key = 'wa_access_password';
  var password = '';
  var gate = document.getElementById('accessGate');
  var form = document.getElementById('accessForm');
  var input = document.getElementById('accessPassword');
  var error = document.getElementById('accessError');
  var button = document.getElementById('accessSubmit');
  function read() { try { return localStorage.getItem(key) || ''; } catch (_) { return ''; } }
  function forget() { try { localStorage.removeItem(key); } catch (_) {} }
  window.waFetch = async function (url, options) {
    options = Object.assign({}, options);
    var headers = new Headers(options.headers || {});
    headers.set('X-WA-Password', password);
    options.headers = headers;
    options.cache = 'no-store';
    options.signal = options.signal || AbortSignal.timeout(30000);
    var response = await fetch(url, options);
    if (response.status === 401) {
      forget();
      document.getElementById('appRoot').hidden = true;
      window.location.reload();
      throw new Error('Please enter the page password again.');
    }
    return response;
  };
  function load(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = function () { reject(new Error('Could not load the app. Refresh to try again.')); };
      document.body.appendChild(script);
    });
  }
  async function unlock(candidate) {
    button.disabled = true;
    error.textContent = '';
    try {
      var response = await fetch('api.php?action=auth', {
        method: 'POST', headers: { 'X-WA-Password': candidate }, cache: 'no-store', signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        if (response.status === 401) { forget(); throw new Error('Incorrect password. Please try again.'); }
        throw new Error('Could not verify access. Please try again.');
      }
      var data = await response.json();
      if (data.ok !== true) throw new Error('Could not verify access. Please try again.');
      password = candidate;
      try { localStorage.setItem(key, candidate); } catch (_) { /* Still usable without persistent storage. */ }
      input.value = '';
      await load('assets/vendor/mermaid.min.js');
      await load('assets/vendor/jspdf.umd.min.js');
      await load('assets/app.js');
      gate.hidden = true;
      document.getElementById('appRoot').hidden = false;
      document.getElementById('focusInput').focus();
    } catch (e) {
      form.hidden = false;
      error.textContent = e.message || 'Could not verify access. Please try again.';
      input.focus();
    } finally { button.disabled = false; }
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!button.disabled && input.value) unlock(input.value);
  });
  var saved = read();
  if (saved) { form.hidden = true; unlock(saved); }
  else input.focus();
})();
