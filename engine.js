'use strict';
const { exec } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const WIN = process.platform === 'win32';

const BUILTINS = new Set(['cd','echo','export','set','unset','source','.','alias','exit','true','false','test','[','pwd','type','if','for','while','cls','dir','copy','del','mkdir','rmdir','ver','where','start']);
const PATH_CMDS = new Set(['cat','ls','cd','tail','head','less','more','source','bash','sh','zsh','python','python3','node','grep','tar','unzip','type']);
const SWAPS = { ifconfig: 'ip addr', netstat: 'ss', python: 'python3', pip: 'pip3', yum: 'dnf', 'apt-get': 'apt', 'docker-compose': 'docker compose' };
const HIGH = /\brm\s+-[a-z]*(rf|fr)\b|\bmkfs|\bdd\s+if=|\bshutdown\b|\breboot\b|\bformat\s+[a-z]:|drop\s+(table|database)\b|:\(\)\s*\{|(curl|wget)[^|]*\|\s*(sudo\s+)?(ba|z)?sh\b|\bdel\s+\/[sq]|Remove-Item[^\n]*-Recurse|chmod\s+-R\s+777\s+\//i;
const MED = /\bsudo\b|\b(systemctl|service)\s+(restart|stop|disable)|\bkill(all)?\b|\bchmod\b|\bchown\b|\bmv\b|\brm\b|\btruncate\b/i;

const risk = c => HIGH.test(c) ? 'high' : MED.test(c) ? 'medium' : 'low';
const expand = p => p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p;

function headOf(cmd) {
  const seg = cmd.split(/&&|\|\||\||;/)[0].trim();
  const t = seg.split(/\s+/);
  let i = 0;
  while (i < t.length && (/^\w+=/.test(t[i]) || t[i] === 'sudo')) i++;
  return { head: t[i] || '', rest: t.slice(i + 1) };
}

function has(head) {
  return new Promise(res => {
    if (/[\/\\]/.test(head) || head.startsWith('.')) return res(fs.existsSync(expand(head)));
    if (!/^[\w.+-]+$/.test(head)) return res(true);
    exec(WIN ? `where ${head}` : `command -v ${head}`, { timeout: 5000 }, e => res(!e));
  });
}

function closest(p) {
  const e = expand(p), dir = path.dirname(e), base = path.basename(e);
  let list; try { list = fs.readdirSync(dir); } catch { return null; }
  const stem = s => s.replace(/\.[^.]+$/, '').toLowerCase().replace(/[-_ ]/g, '');
  const m = list.find(x => x.toLowerCase() === base.toLowerCase())
    || list.find(x => stem(x) === stem(base))
    || list.find(x => stem(x).length >= 3 && (stem(x).startsWith(stem(base)) || stem(base).startsWith(stem(x))));
  return m ? path.join(dir, m) : null;
}

function parse(text) {
  const lines = text.split(/\r?\n/);
  const title = (lines.find(l => /^#\s+/.test(l)) || lines.find(l => l.trim()) || '').replace(/^#+\s*/, '').trim();
  const ticket = (text.match(/\b(?:INC|CHG|REQ|TKT|TICKET|OPS|SEC|[A-Z]{2,6})[-\s]?\d{3,}\b/) || [''])[0];
  let problem = '';
  for (let i = 0; i < lines.length && !problem; i++) {
    const m = lines[i].replace(/^[#*\s-]+/, '').match(/^(problem|issue|symptoms?|summary|description)\b[*:\s-]*(.*)$/i);
    if (m) problem = m[2].trim() || (lines.slice(i + 1).find(l => l.trim() && !/^#/.test(l)) || '').trim();
  }
  const steps = []; let fence = false;
  for (const raw of lines) {
    const l = raw.trim();
    if (/^```/.test(l)) { fence = !fence; continue; }
    let cmd = null;
    if (fence) cmd = l;
    else {
      const m = l.match(/^\$\s+(.+)/) || l.match(/^\d+[.)]\s*`([^`]+)`/) || l.match(/^[-*]\s*`([^`]+)`/);
      if (m) cmd = m[1];
    }
    if (cmd) { cmd = cmd.replace(/^\$\s+/, '').trim(); if (cmd && !cmd.startsWith('#')) steps.push({ id: steps.length + 1, command: cmd }); }
  }
  return { title, ticket, problem, steps };
}

async function checkStep(s) {
  const { head, rest } = headOf(s.command);
  const findings = []; let fixed = s.command, fixable = true;
  if (head && !BUILTINS.has(head) && !(await has(head))) {
    let ok = false, hint = null;
    if (/\//.test(head)) {
      const c = closest(head);
      if (c) { fixed = fixed.replace(head, c); ok = true; hint = `use ${c}`; }
    } else if (head === 'service' && rest.length >= 2 && !WIN && await has('systemctl')) {
      fixed = fixed.replace(/\bservice\s+(\S+)\s+(\S+)/, 'systemctl $2 $1'); ok = true; hint = 'use systemctl instead';
    } else if (SWAPS[head] && !WIN && await has(SWAPS[head].split(' ')[0])) {
      fixed = fixed.replace(new RegExp('(^|\\s)' + head.replace(/[-.]/g, '\\$&') + '(?=\\s|$)'), '$1' + SWAPS[head]); ok = true; hint = `use ${SWAPS[head]} instead`;
    }
    findings.push({ kind: 'missing-command', detail: `"${head}" does not exist on this machine`, fix: hint });
    if (!ok) fixable = false;
  }
  if (PATH_CMDS.has(head)) {
    for (const t of rest) {
      if (t.startsWith('-') || /[$*?{}`"']/.test(t) || !(/^(~|\.\.?)?\//.test(t) || /^[A-Za-z]:\\/.test(t))) continue;
      if (fs.existsSync(expand(t))) continue;
      const c = closest(t);
      findings.push({ kind: 'missing-path', detail: `${t} does not exist`, fix: c ? `use ${c}` : null });
      if (c) fixed = fixed.split(t).join(c); else fixable = false;
    }
  }
  const status = !findings.length ? 'ok' : fixable ? 'fixed' : 'manual';
  const r = risk(fixed);
  return { ...s, risk: r, findings, status, runCmd: status === 'manual' ? null : fixed, selected: status !== 'manual' && r !== 'high' };
}

async function analyze(text) {
  const p = parse(text);
  const steps = [];
  for (const s of p.steps) steps.push(await checkStep(s));
  const lies = steps.filter(s => s.status !== 'ok');
  const state = !steps.length ? 'EMPTY' : lies.length ? 'LIED' : 'OK';
  const fixed = steps.filter(s => s.status === 'fixed').length, manual = steps.filter(s => s.status === 'manual').length;
  const method = state === 'EMPTY' ? 'No commands were found. Put commands in code blocks, after "$ ", or in `backticks` on numbered steps.'
    : `Run the steps in order. ${fixed ? `${fixed} step(s) get a corrected command. ` : ''}${manual ? `${manual} step(s) cannot be fixed automatically and are left for you. ` : ''}High-risk steps start unchecked. The run stops at the first failure.`;
  return { ...p, steps, state, lies: lies.length, method, platform: `${process.platform}/${process.arch}` };
}

function run(cmd) {
  return new Promise(res => exec(cmd, { cwd: os.homedir(), timeout: 60000, maxBuffer: 4 * 1024 * 1024 }, (e, so, se) =>
    res({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, stdout: String(so).slice(-4000), stderr: String(se || (e && e.killed ? 'timed out after 60s' : '')).slice(-4000) })));
}

async function execute(steps) {
  const results = []; let halted = false;
  for (const s of steps) {
    if (halted) { results.push({ id: s.id, command: s.runCmd, skipped: true, reason: 'an earlier step failed' }); continue; }
    const t0 = Date.now(); const r = await run(s.runCmd);
    results.push({ id: s.id, command: s.runCmd, original: s.command, ...r, ms: Date.now() - t0 });
    if (r.code !== 0) halted = true;
  }
  return results;
}

module.exports = { analyze, execute, parse };
