const fs = require('fs'); const assert = require('assert'); const { analyze } = require('./engine');
(async () => {
  const r = await analyze(fs.readFileSync('samples/sample-runbook.md', 'utf8'));
  assert.strictEqual(r.ticket, 'INC-48213'); assert.strictEqual(r.steps.length, 4);
  assert.strictEqual(r.steps[3].status, 'ok');
  console.log(r.state, r.lies + '/' + r.steps.length, r.steps.map(s => s.status).join(','));
})();
