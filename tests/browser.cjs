/* Run with: PLAYWRIGHT_MODULE=/path/to/playwright node tests/browser.cjs */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const password = 'arvinAndFriends42';
let analysis = 0, cleanups = 0, authorizedRequests = 0;
const report = {
  title: 'Client launch', purpose: 'Ship the approved work', trigger: 'Brief received', completion: 'Published',
  steps: [
    { id: '1', action: 'Review "scope" <details> & budget | limits', role: 'Manager', decision: true, branches: [{label: 'yes | approved', goto: '3'}, {label: 'no', goto: '2'}], sources: [1] },
    { id: '2', action: 'Revise the brief', branches: [], sources: [] },
    { id: '3', action: 'Publish the app', branches: [], sources: [] },
  ], watchOut: ['Do not skip approval'], needsClarification: [], sources: [{ id: 1, sender: 'Sam', date: '12/14/26', excerpt: 'Review before publishing' }],
};
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api.php') {
    res.setHeader('Content-Type', 'application/json');
    if (req.headers['x-wa-password'] !== password) { res.writeHead(401); res.end('{"error":"Password required"}'); return; }
    authorizedRequests++;
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString();
    const action = url.searchParams.get('action') || (/name="action"\r\n\r\n([^\r]+)/.exec(body) || [])[1];
    if (action === 'auth') res.end('{"ok":true}');
    else if (action === 'analyze') { analysis++; res.end(JSON.stringify({ job_id: 'a'.repeat(24), message_count: 206, total_chars: 25000, chunk_count: 3 })); }
    else if (action === 'status') res.end(JSON.stringify(analysis === 1 ? { done: true, success: false, error: 'The AI returned an empty answer after retrying.', progress: 28 } : { done: true, success: true, progress: 100 }));
    else if (action === 'result') res.end(JSON.stringify(report));
    else if (action === 'cleanup') { cleanups++; res.end('{"ok":true}'); }
    else { res.writeHead(400); res.end('{}'); }
    return;
  }
  if (url.pathname !== '/' && !url.pathname.startsWith('/assets/')) { res.writeHead(404); res.end(); return; }
  const file = path.join(root, url.pathname === '/' ? 'index.php' : url.pathname);
  if (!file.startsWith(root + '/') || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  const ext = path.extname(file);
  res.setHeader('Content-Type', ({ '.php': 'text/html', '.js': 'application/javascript', '.css': 'text/css' })[ext] || 'text/plain');
  let content = fs.readFileSync(file);
  if (ext === '.php') content = content.toString().replace(/^<\?php[\s\S]*?\?>/, '');
  res.end(content);
});
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  try {
    const context = await browser.newContext({viewport: {width: 1280, height: 900}});
    const page = await context.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(base);
    assert.equal(await page.locator('#appRoot').isVisible(), false);
    assert.equal(await page.locator('script[src="assets/app.js"]').count(), 0);
    assert.equal((await context.request.get(base + '/api.php?action=status')).status(), 401);
    await page.locator('#accessPassword').fill('wrong'); await page.locator('#accessSubmit').click();
    await page.locator('#accessError').filter({hasText: 'Incorrect password'}).waitFor();
    assert.equal(await page.locator('#appRoot').isVisible(), false);
    await page.locator('#accessPassword').fill(password); await page.locator('#accessSubmit').click();
    await page.locator('#appRoot').waitFor({state: 'visible'});
    assert.equal(await page.evaluate(() => localStorage.getItem('wa_access_password')), password);
    await page.reload(); await page.locator('#appRoot').waitFor({state: 'visible'});
    assert.equal(await page.locator('#accessGate').isVisible(), false);
    await page.locator('#fileInput').setInputFiles({name: 'chat.txt', mimeType: 'text/plain', buffer: Buffer.from('synthetic chat')});
    await page.locator('#focusInput').fill('Document launch approvals'); await page.locator('#createBtn').click();
    await page.locator('#btnRetry').waitFor({state: 'visible'});
    assert.equal(await page.locator('#progressSpinner').isVisible(), false);
    await page.locator('#btnRetry').click(); await page.locator('#createBtn').click();
    await page.locator('#screen-results').waitFor({state: 'visible'});
    await page.locator('#flowchart svg').waitFor();
    assert.equal(await page.locator('#sop-list .sop-step').count(), 3);
    await page.locator('[data-field="action"]').first().fill('Review amended scope');
    await page.locator('[data-del="1"]').click();
    assert.equal(await page.locator('#sop-list .sop-step').count(), 2);
    await page.locator('#flowchart svg').waitFor();
    await page.waitForFunction(() => document.getElementById('r-meta').textContent.startsWith('2 steps'));
    for (const button of ['#btnSvg', '#btnPng', '#btnPdf']) {
      const download = page.waitForEvent('download');
      await page.locator(button).click();
      assert.equal(await (await download).failure(), null);
    }
    await page.screenshot({path: '/tmp/wa-report-tested.png', fullPage: true});
    assert.ok(cleanups >= 2); assert.ok(authorizedRequests >= 8);
    assert.deepEqual(errors, []);
    await page.evaluate(() => localStorage.setItem('wa_access_password', 'old-password'));
    await page.reload(); await page.locator('#accessForm').waitFor({state: 'visible'});
    assert.equal(await page.locator('#appRoot').isVisible(), false);
    const blocked = await browser.newContext({viewport: {width: 390, height: 844}});
    await blocked.addInitScript(() => { Storage.prototype.getItem = Storage.prototype.setItem = Storage.prototype.removeItem = function () { throw new Error('Storage disabled'); }; });
    const mobile = await blocked.newPage(); await mobile.goto(base);
    await mobile.locator('#accessPassword').fill(password); await mobile.locator('#accessSubmit').click();
    await mobile.locator('#appRoot').waitFor({state: 'visible'});
    assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const noJS = await browser.newContext({javaScriptEnabled: false});
    const staticPage = await noJS.newPage(); await staticPage.goto(base);
    assert.equal(await staticPage.locator('#appRoot').isVisible(), false);
    console.log('Passed browser checks: locked boot, API guard, wrong/saved/stale passwords, retry, report/flowchart, edits, cleanup, blocked storage, mobile, no JavaScript.');
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
