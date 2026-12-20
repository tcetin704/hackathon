import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import input from '../src/shared/fixtures/demo-input.json' with { type: 'json' };

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('panel bridge calls resolve uniquely and both workflows are mounted', () => {
  const names = Array.from(read('../src/index.js').matchAll(/resolver\.define\(\s*['"]([^'"]+)/g), m => m[1]);
  assert.equal(new Set(names).size, names.length);
  const ui = '../static/hello-world/src/';
  for (const file of readdirSync(new URL(ui, import.meta.url)).filter(f => f.endsWith('.jsx'))) {
    for (const [, name] of read(ui + file).matchAll(/\binvoke\(\s*['"]([^'"]+)/g)) {
      assert.ok(names.includes(name), file + ' missing resolver ' + name);
    }
  }
  for (const name of ['queueJiraRiskAudit','getJiraRiskAudit','analyzeJiraMaintenance','analyzeAdvancedDemo']) {
    assert.ok(names.includes(name), name);
  }
  const app = read(ui + 'App.jsx');
  for (const tag of ['AdvancedAnalysis','TeamworkGraphContext','ApplyScheduleProposal','AnalysisHistory']) {
    assert.ok(app.includes('<' + tag), tag);
  }
});

// Node test process only. Resolve Forge bundled imports and substitute a read-only Jira transport.
const hooks = registerHooks({
  resolve(id, ctx, next) {
    if (id === '@forge/api') return {shortCircuit:true, url:'mock:jira'};
    if (id === './engine/index') return next(id + '.ts', ctx);
    return next(id, ctx);
  },
  load(url, ctx, next) {
    if (url === 'mock:jira') return {shortCircuit:true, format:'module',
      source:'export const route = String.raw; export default {asUser: () => ({requestJira: globalThis.mockRead})};'};
    if (url.endsWith('.json')) return {shortCircuit:true, format:'module',
      source:'export default ' + readFileSync(new URL(url),'utf8')};
    return next(url, ctx);
  }
});
const { analyzeJiraMaintenanceForIssue } = await import('../src/jira-maintenance-resolver.js');
const { analyzeAdvancedDemo } = await import('../src/advanced-resolver.js');
hooks.deregister();

test('CWMAINT fields run through the engine and reject unmapped resources', async t => {
  let invalid = false;
  const at = min => new Date(Date.parse(input.horizonStart) + min*60000).toISOString();
  t.after(() => { delete globalThis.mockRead; });
  globalThis.mockRead = async (path, options) => {
    assert.equal(options.method ?? 'GET', 'GET');
    const [, key, num] = path.match(/\/issue\/(CWMAINT-([123]))\?/);
    const j = input.jobs[Number(num)-1];
    return {ok:true, json:async () => ({key, fields:{
      project:{key:'CWMAINT'}, labels:['cutwitness-demo','cutwitness-maintenance'], updated:at(0),
      customfield_10813:j.id, customfield_10814:at(j.startMin),
      customfield_10815:at(j.startMin+j.durationMin),
      customfield_10816:invalid ? 'UNMAPPED' : j.affectedResourceIds.join(','),
      customfield_10817:j.maxDelayMin, customfield_10818:j.delayCostPerMin
    }})};
  };
  const r = await analyzeJiraMaintenanceForIssue('CWMAINT-1');
  assert.equal(r.ok,true,JSON.stringify(r.error));
  assert.equal(r.source,'JIRA_DEMO');
  assert.deepEqual(r.result.scenarioResults.map(s => s.outageMin),[15,60]);
  assert.equal(r.scheduleProposal.issueKey,'CWMAINT-2');
  assert.equal(r.scheduleProposal.delayMin,75);
  invalid = true;
  assert.equal((await analyzeJiraMaintenanceForIssue('CWMAINT-1')).error.code,'INVALID_INPUT');
});

test('advanced synthetic results stay separate from Jira write proposals', () => {
  const r = JSON.parse(JSON.stringify(analyzeAdvancedDemo({payload:{mode:'unified'}})));
  assert.equal(r.ok,true,JSON.stringify(r.error));
  assert.equal(r.synthetic,true);
  assert.ok(r.inventory && r.capacity && r.costs && r.scope);
  assert.equal(r.analysisFingerprint,undefined);
  assert.equal(r.scheduleProposal,undefined);
});
