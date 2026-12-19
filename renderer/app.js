'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let plan = null, summaryText = '';
const show = id => document.querySelectorAll('section').forEach(s => s.hidden = s.id !== id);

async function examine(text) {
  const err = $('#err'); err.hidden = true;
  if (!text.trim()) { err.textContent = 'Add a runbook first.'; err.hidden = false; return; }
  plan = await window.rb.analyze(text);
  renderReview(); show('review');
}

$('#go').onclick = () => examine($('#paste').value);
$('#file').onchange = async e => { const f = e.target.files[0]; if (f) examine(await f.text()); };
const drop = $('#drop');
['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', async e => { const f = e.dataTransfer.files[0]; if (f) examine(await f.text()); });

function renderReview() {
  const p = plan;
  const head = p.state === 'LIED' ? `<h2 class="lie">404 — This Runbook Lied</h2><p>${p.lies} of ${p.steps.length} steps do not match reality on this machine (${esc(p.platform)}).</p>`
    : p.state === 'OK' ? `<h2 class="truth">This runbook checks out</h2><p>All ${p.steps.length} steps look valid on this machine.</p>`
    : `<h2 class="lie">No runnable steps found</h2>`;
  const steps = p.steps.map(s => `<li class="step"><label>
      <input type="checkbox" data-id="${s.id}" ${s.selected ? 'checked' : ''} ${s.status === 'manual' ? 'disabled' : ''}>
      <span><strong>Step ${s.id}</strong><span class="badge b-${s.status}">${s.status === 'ok' ? 'valid' : s.status === 'fixed' ? 'lied, fix found' : 'lied, manual'}</span>
      ${s.risk !== 'low' ? `<span class="badge b-${s.risk}">${s.risk} risk</span>` : ''}<br>
      ${s.status === 'fixed' ? `<code class="old">${esc(s.command)}</code><br><code>${esc(s.runCmd)}</code>` : `<code>${esc(s.command)}</code>`}</span></label>
      ${s.findings.map(f => `<div class="why">${esc(f.detail)}${f.fix ? ` → ${esc(f.fix)}` : ' → no automatic fix'}</div>`).join('')}</li>`).join('');
  $('#review').innerHTML = `${head}
    <p class="meta">${[p.ticket && `Ticket: ${esc(p.ticket)}`, p.title && esc(p.title)].filter(Boolean).join(' · ')}</p>
    ${p.problem ? `<p><strong>Problem:</strong> ${esc(p.problem)}</p>` : ''}
    <p><strong>Plan:</strong> ${esc(p.method)}</p><ul class="steps">${steps}</ul>
    <div class="row"><button id="approve" class="primary"></button><button id="back">Start over</button></div>`;
  const upd = () => { const n = document.querySelectorAll('#review input:checked').length; const b = $('#approve'); b.textContent = `Approve & fix (${n} step${n === 1 ? '' : 's'})`; b.disabled = !n; };
  $('#review').onchange = upd; upd();
  $('#back').onclick = () => show('upload');
  $('#approve').onclick = approve;
}

async function approve() {
  const ids = [...document.querySelectorAll('#review input:checked')].map(i => +i.dataset.id);
  const b = $('#approve'); b.disabled = true; b.textContent = 'Running...';
  const results = await window.rb.execute(ids);
  renderSummary(results, ids); show('summary');
}

function renderSummary(results, ids) {
  const passed = results.filter(r => r.code === 0 && !r.skipped), failed = results.find(r => !r.skipped && r.code !== 0);
  const skipped = results.filter(r => r.skipped);
  const left = plan.steps.filter(s => !ids.includes(s.id));
  const verdict = failed ? `Stopped at step ${failed.id}` : 'Fixed';
  const lines = [`This Runbook Lied — session summary`, plan.ticket && `Ticket: ${plan.ticket}`, `Finding: ${plan.state === 'LIED' ? `404 This Runbook Lied (${plan.lies}/${plan.steps.length} steps)` : plan.state}`,
    `Result: ${verdict}`, `Ran ${passed.length} step(s) OK${failed ? `, 1 failed, ${skipped.length} not run` : ''}; ${left.length} left for you.`]
    .filter(Boolean);
  summaryText = lines.join('\n');
  $('#summary').innerHTML = `<h2 class="${failed ? 'lie' : 'truth'}">${esc(verdict)}</h2>
    ${lines.slice(1).map(l => `<p class="meta">${esc(l)}</p>`).join('')}
    ${results.map(r => `<details ${r.code && !r.skipped ? 'open' : ''}><summary><strong>Step ${r.id}</strong> <span class="badge ${r.skipped ? 'b-medium' : r.code === 0 ? 'b-ok' : 'b-high'}">${r.skipped ? 'not run' : r.code === 0 ? 'ok' : 'failed'}</span> <code>${esc(r.command)}</code></summary>
      ${r.skipped ? `<p class="meta">Skipped because ${esc(r.reason)}.</p>` : `<pre>${esc((r.stdout + (r.stderr ? '\n' + r.stderr : '')).trim() || '(no output)')}</pre>`}</details>`).join('')}
    ${left.length ? `<h3>Left for you</h3>${left.map(s => `<p><strong>Step ${s.id}</strong> <code>${esc(s.command)}</code> <span class="badge b-${s.status === 'manual' ? 'manual' : 'medium'}">${s.status === 'manual' ? 'needs manual fix' : 'not approved'}</span></p>`).join('')}` : ''}
    <div class="row"><button id="copy">Copy summary</button><button id="again" class="primary">New runbook</button></div>`;
  $('#copy').onclick = () => navigator.clipboard.writeText(summaryText);
  $('#again').onclick = () => { $('#paste').value = ''; show('upload'); };
}
