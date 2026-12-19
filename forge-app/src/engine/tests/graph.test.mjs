import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGraphAnalysisInput, GraphBuildError } from '../graph.ts';
import { analyzeMaintenance, validateInput } from '../index.ts';

const graph = JSON.parse(readFileSync(new URL('../fixtures/graph-demo-input.json', import.meta.url), 'utf8'));
const fresh = () => structuredClone(graph);
const buildAndAnalyze = graph => {
  const input = buildGraphAnalysisInput(graph);
  validateInput(input);
  return {input,result:analyzeMaintenance(input)};
};
const baseEvidence = id => ({id,title:'Evidence '+id,sourceRef:'synthetic:'+id,
  observedAt:null,lastTopologyChangeAt:null,status:'MISSING',question:'Is '+id+' shared?',verificationCost:25});

test('graph-derived scenarios reproduce the v1 analytical demo without hardcoded paths', () => {
  const g = fresh(), before = JSON.stringify(g);
  const {input,result} = buildAndAnalyze(g);
  assert.equal(input.coverageComplete,true);
  assert.deepEqual(input.scenarios.map(s => s.paths.length),[3,3]);
  assert.deepEqual(result.scenarioResults.map(s => s.outageMin),[60,15]);
  assert.equal(result.status,'CONFIRMED_OUTAGE');
  assert.equal(result.shift.jobId,'J102');
  assert.equal(result.shift.delayMin,75);
  assert.equal(result.question.evidenceId,'E-001');
  assert.equal(JSON.stringify(g),before);
});

test('shared-resource hypothesis creates a two-change witness automatically', () => {
  const g = fresh();
  g.jobs.pop();
  const {result} = buildAndAnalyze(g);
  assert.equal(result.status,'POTENTIAL_OUTAGE');
  assert.deepEqual(result.scenarioResults.map(s=>s.outageMin),[30,0]);
  assert.deepEqual(result.scenarioResults[0].outages[0].witnessJobIds,['J101','J102']);
});

test('fresh verified answer collapses the uncertain topology to the independent route model', () => {
  const g=fresh();
  g.evidence[0].status='VERIFIED';
  g.evidence[0].observedAt='2026-12-19T09:00:00Z';
  g.hypotheses[0].resolvedAnswer='no';
  const {input,result}=buildAndAnalyze(g);
  assert.equal(input.scenarios.length,1);
  assert.equal(result.scenarioResults[0].outageMin,15);
  assert.equal(result.shift.delayMin,15);
  assert.equal(result.question,null);
});

test('stale historical resolved answer is not treated as current evidence', () => {
  const g=fresh();
  g.hypotheses[0].resolvedAnswer='no';
  g.evidence[0].status='VERIFIED'; // observed timestamp is older than topology change
  const {input,result}=buildAndAnalyze(g);
  assert.equal(input.scenarios.length,2);
  assert.ok(result.question);
});

test('a verified current hypothesis must include its explicit answer',()=>{
  const g=fresh(); g.evidence[0].status='VERIFIED';g.evidence[0].observedAt='2026-12-19T09:00:00Z';
  assert.throws(()=>buildGraphAnalysisInput(g), e=>e instanceof GraphBuildError && e.code==='INVALID_INPUT');
});

test('unmodeled missing evidence forces incomplete coverage',()=>{
  const g=fresh();
  g.evidence.push(baseEvidence('E-OTHER'));
  g.jobs=[];
  const {input,result}=buildAndAnalyze(g);
  assert.equal(input.coverageComplete,false);
  assert.equal(result.status,'INSUFFICIENT_EVIDENCE');
});

test('two unresolved independent hypotheses create four labeled worlds and valid answer groups',()=>{
  const g=fresh();
  g.evidence.push(baseEvidence('E-002'));
  g.hypotheses.push({evidenceId:'E-002',yes:{nodeResourceOverrides:{B:['R-A']}},no:{}});
  const {input}=buildAndAnalyze(g);
  assert.equal(input.scenarios.length,4);
  for(const e of input.evidence) {
    assert.equal(e.answerScenarioIds.yes.length,2);
    assert.equal(e.answerScenarioIds.no.length,2);
    assert.deepEqual(new Set([...e.answerScenarioIds.yes,...e.answerScenarioIds.no]),new Set(input.scenarios.map(s=>s.id)));
  }
});

test('four independent unresolved binary hypotheses exceed the supported bound',()=>{
  const g=fresh();
  for(let i=2;i<=4;i++) {
    g.evidence.push(baseEvidence('E-0'+i));
    g.hypotheses.push({evidenceId:'E-0'+i,yes:{},no:{}});
  }
  assert.throws(()=>buildGraphAnalysisInput(g), e=>e instanceof GraphBuildError && e.code==='LIMIT_EXCEEDED');
});

test('conflicting physical overrides are rejected rather than applied by input order',()=>{
  const g=fresh();
  g.evidence.push(baseEvidence('E-002'));
  g.hypotheses.push({evidenceId:'E-002',yes:{linkResourceOverrides:{'L-S-A':['different']}},no:{}});
  assert.throws(()=>buildGraphAnalysisInput(g), e=>e instanceof GraphBuildError && /Conflicting/.test(e.message));
});

test('intrinsic endpoint and logical link resources are included in every dependent route',()=>{
  const g=fresh();
  g.jobs=[{...g.jobs[0],affectedResourceIds:['node:S']}];
  const {input,result}=buildAndAnalyze(g);
  assert.ok(input.scenarios.every(s=>s.paths.every(p=>p.resourceIds.includes('node:S'))));
  assert.deepEqual(result.scenarioResults.map(s=>s.outageMin),[60,60]);
  assert.equal(result.shift,null);
});

test('parallel directed links are distinct; reverse-only edges are not traversed',()=>{
  const g=fresh();
  g.nodes=[{id:'S',name:'Source'},{id:'T',name:'Target'}];
  g.links=[
    {id:'L1',from:'S',to:'T',direction:'DIRECTED',resourceIds:['R-A']},
    {id:'L2',from:'S',to:'T',direction:'DIRECTED',resourceIds:['R-B']},
    {id:'L3',from:'T',to:'S',direction:'DIRECTED',resourceIds:['R-C']},
  ];
  g.evidence=[]; g.hypotheses=[];
  const {input}=buildAndAnalyze(g);
  assert.deepEqual(input.scenarios[0].paths.map(p=>p.id),['route:L1','route:L2']);
  assert.ok(input.scenarios[0].paths[0].resourceIds.includes('link:L1'));
});

test('baseline-disconnected world is a clear error, not falsely safe',()=>{
  const g=fresh();g.hypotheses[0].yes={disabledLinkIds:['L-S-A','L-S-B','L-S-C']};
  assert.throws(()=>buildGraphAnalysisInput(g), e=>e instanceof GraphBuildError && /No baseline route/.test(e.message));
});

test('path enumeration limit is enforced without silently dropping routes',()=>{
  const g=fresh();g.nodes=[{id:'S',name:'Source'},{id:'T',name:'Target'}];
  g.links=Array.from({length:65},(_,i)=>({id:'L'+i,from:'S',to:'T',direction:'DIRECTED'}));
  g.hypotheses=[];g.evidence=[];
  assert.throws(()=>buildGraphAnalysisInput(g), e=>e instanceof GraphBuildError && e.code==='LIMIT_EXCEEDED');
});

test('unknown physical override or duplicate link ID is rejected',()=>{
  const g=fresh();g.hypotheses[0].yes={linkResourceOverrides:{unknown:['R-A']}};
  assert.throws(()=>buildGraphAnalysisInput(g),e=>e instanceof GraphBuildError && e.code==='INVALID_INPUT');
  const second=fresh();second.links.push({...second.links[0]});
  assert.throws(()=>buildGraphAnalysisInput(second),e=>e instanceof GraphBuildError && e.code==='INVALID_INPUT');
});

test('node and edge ordering do not alter generated route identities or analysis',()=>{
  const a=fresh(),b=fresh();
  b.nodes.reverse();b.links.reverse();
  assert.deepEqual(buildAndAnalyze(a),buildAndAnalyze(b));
});
