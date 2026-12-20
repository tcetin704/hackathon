import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createTeamworkGraphService, selectCloudId, GRAPH_QUERY, GRAPH_OPERATION
} from '../src/teamwork-graph-service.js';

const cloudId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const otherCloud = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const ari = id => 'ari:cloud:jira:' + cloudId + ':issue/' + id;
const link = (id, key, direction = 'outward') => ({
  type: { name: 'Relates', outward: 'relates to', inward: 'relates to' },
  [direction + 'Issue']: { id, key, fields: { summary: key + ' summary' } }
});
const issue = (links = [link('66400', 'CWMAINT-1'), link('66700', 'CWVERIFY-1', 'inward')]) => ({
  id: '66401', key: 'CWMAINT-2',
  fields: { project: { key: 'CWMAINT' }, labels: ['cutwitness-demo', 'cutwitness-maintenance'], issuelinks: links }
});
const node = (id, key) => ({ node: { id: ari(id), key } });
const graph = (edges = [node('66400', 'CWMAINT-1'), node('66700', 'CWVERIFY-1')], hasNextPage = false) => ({
  data: {
    source: [{ id: ari('66401'), data: { id: ari('66401'), key: 'CWMAINT-2' } }],
    related: { edges, pageInfo: { hasNextPage, endCursor: hasNextPage ? 'next' : null } }
  }
});
const clock = () => new Date('2026-12-20T14:00:00Z');
function setup(jira = issue(), response = graph()) {
  const calls = [];
  const service = createTeamworkGraphService({
    readIssue: async key => { calls.push(['jira', key]); if (jira instanceof Error) throw jira; return jira; },
    queryGraph: async (query, variables, op) => { calls.push(['graph', query, variables, op]); if (response instanceof Error) throw response; return response; },
    now: clock
  });
  return { run: (key = 'CWMAINT-2', site = cloudId) => service(key, site), calls };
}

test('matches visible graph and direct Jira maintenance and JSM links by ARI and key', async () => {
  const { run, calls } = setup();
  const r = await run();
  assert.equal(r.ok, true);
  assert.equal(r.graphStatus, 'MATCHED');
  assert.equal(r.matchedCount, 2);
  assert.equal(r.jiraLinks.find(x => x.issueKey === 'CWVERIFY-1').category, 'EVIDENCE_REQUEST');
  assert.equal(r.checkedAt, clock().toISOString());
  assert.match(GRAPH_QUERY, /first: 25/);
  assert.match(GRAPH_QUERY, /objects\(ids: \[\$issueAri\]\)/);
  assert.doesNotMatch(GRAPH_QUERY, /kinds:|jiraWorkItem\(/);
  assert.deepEqual(calls, [['jira', 'CWMAINT-2'], ['graph', GRAPH_QUERY, { issueAri: ari('66401') }, GRAPH_OPERATION]]);
  assert.match(r.disclaimer, /not physical network dependency evidence/);
});

test('filters unrelated work items and deduplicates repeated links', async () => {
  const { run } = setup(issue([link('66400','CWMAINT-1'), link('66400','CWMAINT-1'), link('1','PLAT-1')]),
    graph([node('66400','CWMAINT-1'), node('66400','CWMAINT-1'), node('1','PLAT-1')]));
  const r = await run();
  assert.equal(r.graphStatus, 'MATCHED');
  assert.equal(r.jiraLinks.length, 1);
  assert.equal(r.graphLinks.length, 1);
  assert.equal(r.jiraLinks[0].relations.length, 1);
});

test('empty index with live Jira links is partial, not safe', async () => {
  const r = await setup(issue(), graph([])).run();
  assert.equal(r.graphStatus, 'PARTIAL');
  assert.equal(r.missingGraphLinks.length, 2);
  assert.equal(r.matchedCount, 0);
});

test('live Preview response with only the evidence request confirms one of two Jira links', async () => {
  const r = await setup(issue(), graph([node('66700', 'CWVERIFY-1')])).run();
  assert.equal(r.graphStatus, 'PARTIAL');
  assert.equal(r.matchedCount, 1);
  assert.deepEqual(r.missingGraphLinks.map(x => x.issueKey), ['CWMAINT-1']);
  assert.deepEqual(r.graphLinks.map(x => x.issueKey), ['CWVERIFY-1']);
});

test('graph-only and incorrect identity are reported as mismatches', async () => {
  const r = await setup(issue(), graph([node('66400','CWMAINT-3'), node('66402','CWMAINT-3')])).run();
  assert.equal(r.graphStatus, 'PARTIAL');
  assert.equal(r.graphOnlyLinks.length, 2);
  assert.equal(r.missingGraphLinks.length, 2);
});

test('missing graph source or response connection is unavailable', async () => {
  for (const body of [{ data: { source: null } }, { data: { source: graph().data.source } },
    { ...graph(), data: { ...graph().data, source: [{ id: ari('66401'), data: null }] } },
    { ...graph(), data: { ...graph().data, source: [{ id: ari('66401'), data: { id: ari('66400'), key: 'CWMAINT-2' } }] } }]) {
    const r = await setup(issue(), body).run();
    assert.equal(r.graphStatus, 'UNAVAILABLE');
    assert.equal(r.jiraLinks.length, 2);
    assert.equal(r.matchedCount, undefined);
  }
});

test('GraphQL errors with HTTP-success-shaped data are not successful matches', async () => {
  const response = { ...graph(), errors: [{ message: 'Forbidden' }] };
  const r = await setup(issue(), response).run();
  assert.equal(r.graphStatus, 'UNAVAILABLE');
  assert.equal(r.graphLinks.length, 0);
});

test('pagination or malformed graph rows prevent definitive match', async () => {
  for (const body of [graph(undefined, true), graph([node('66400','CWMAINT-1'), node('66700','CWVERIFY-1'), { node: null }])]) {
    const r = await setup(issue(), body).run();
    assert.equal(r.graphStatus, 'PARTIAL');
    assert.equal(r.matchedCount, 2);
  }
});

test('no eligible relationships does not establish safety', async () => {
  const r = await setup(issue([]), graph([])).run();
  assert.equal(r.graphStatus, 'NO_RELATIONSHIPS');
  assert.match(r.graphMessage, /does not establish safety/);
});

test('outside demo and missing site fail closed without API calls', async () => {
  const { run, calls } = setup();
  assert.equal((await run('PLAT-1')).error.code, 'INVALID_INPUT');
  assert.equal((await run('CWMAINT-2', 'bad')).error.code, 'NO_SITE_CONTEXT');
  assert.deepEqual(calls, []);
});

test('Jira denial and non-demo labels never trigger Graph reads', async () => {
  const invalid = issue();
  invalid.fields.labels = [];
  for (const input of [invalid, new Error('403')]) {
    const { run, calls } = setup(input);
    assert.equal((await run()).ok, false);
    assert.deepEqual(calls, [['jira','CWMAINT-2']]);
  }
});

test('Graph request failure retains only direct Jira coordination data', async () => {
  const r = await setup(issue(), new Error('503')).run();
  assert.equal(r.graphStatus, 'UNAVAILABLE');
  assert.equal(r.jiraLinks.length, 2);
  assert.deepEqual(r.graphLinks, []);
});

test('site is taken from trusted invocation or unique installation context', () => {
  assert.equal(selectCloudId([{ cloudId }, { cloudId }]), cloudId);
  assert.equal(selectCloudId([{ cloudId }, { cloudId: otherCloud }], otherCloud), otherCloud);
  assert.equal(selectCloudId([{ cloudId }], otherCloud), null);
  assert.equal(selectCloudId([{ cloudId }, { cloudId: otherCloud }]), null);
  assert.equal(selectCloudId(undefined, cloudId), cloudId);
  assert.equal(selectCloudId([], 'bad'), null);
});
