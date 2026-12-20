// Read-only comparison between live Jira links and the Teamwork Graph index.
export const GRAPH_OPERATION = 'cutwitness_maintenanceLinks';
export const GRAPH_QUERY = `
  query cutwitness_maintenanceLinks($issueAri: ID!) {
    source: objects(ids: [$issueAri]) {
      id
      data {
        ... on JiraWorkItem {
          id
          key
        }
      }
    }
    related: jiraWorkItemHierarchy(
      id: $issueAri,
      first: 25
    ) {
      edges {
        node {
          ... on JiraWorkItem {
            id
            key
          }
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

const DEMO_KEYS = new Set(['CWMAINT-1', 'CWMAINT-2', 'CWMAINT-3']);
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const ISSUE_ID = /^\d+$/;
const DISCLAIMER = 'Coordination links only; not physical network dependency evidence or maintenance approval.';

export function isGraphDemoIssue(key) {
  return DEMO_KEYS.has(key);
}

function eligibleLink(key) {
  return isGraphDemoIssue(key) || (typeof key === 'string' && /^CWVERIFY-\d+$/.test(key));
}

function issueAri(cloudId, id) {
  if (!UUID.test(cloudId ?? '') || !ISSUE_ID.test(String(id ?? ''))) {
    throw new Error('Invalid Jira resource identity.');
  }
  return 'ari:cloud:jira:' + cloudId + ':issue/' + id;
}

// The Forge installation is authoritative; do not accept site IDs from tool inputs.
export function selectCloudId(installationContexts, contextualCloudId) {
  const ids = [...new Set((Array.isArray(installationContexts) ? installationContexts : [])
    .map(item => item?.cloudId)
    .filter(id => typeof id === 'string' && UUID.test(id)))];
  const contextId = typeof contextualCloudId === 'string' && UUID.test(contextualCloudId)
    ? contextualCloudId : null;
  if (contextId && (!ids.length || ids.includes(contextId))) return contextId;
  if (ids.length === 1 && !contextId) return ids[0];
  return null;
}

function validIssue(issue, key) {
  const fields = issue?.fields;
  return issue?.key === key && ISSUE_ID.test(String(issue.id ?? '')) &&
    fields?.project?.key === 'CWMAINT' &&
    Array.isArray(fields.labels) &&
    fields.labels.includes('cutwitness-demo') &&
    fields.labels.includes('cutwitness-maintenance') &&
    Array.isArray(fields.issuelinks);
}

export function getCoordinationLinks(issue, cloudId) {
  const links = new Map();
  for (const link of issue.fields.issuelinks) {
    for (const [direction, target] of [
      ['outward', link?.outwardIssue], ['inward', link?.inwardIssue]
    ]) {
      if (!eligibleLink(target?.key) || target.key === issue.key ||
          !ISSUE_ID.test(String(target.id ?? ''))) continue;
      const ari = issueAri(cloudId, target.id);
      const current = links.get(ari) ?? {
        ari, issueKey: target.key,
        category: target.key.startsWith('CWVERIFY-') ? 'EVIDENCE_REQUEST' : 'MAINTENANCE',
        summary: target.fields?.summary ?? null,
        relations: []
      };
      const relation = link.type?.[direction] ?? link.type?.name ?? 'Linked work item';
      if (!current.relations.includes(relation)) current.relations.push(relation);
      links.set(ari, current);
    }
  }
  return [...links.values()].sort((a, b) => a.issueKey.localeCompare(b.issueKey));
}

function graphUnavailable(base, message) {
  return {
    ...base, graphStatus: 'UNAVAILABLE', graphMessage: message,
    graphLinks: [], missingGraphLinks: [], graphOnlyLinks: [], hasNextPage: null
  };
}

export function compareGraphLinks(base, body, eligible = eligibleLink) {
  // GraphQL can return HTTP 200 with errors or missing data. Never call such a
  // response a successful or empty graph result.
  if (!body || (body.errors != null && (!Array.isArray(body.errors) || body.errors.length))) {
    return graphUnavailable(base, 'Teamwork Graph returned a query error. Check its scope and availability.');
  }
  // The live Preview schema exposes objects(ids: ...), not the older
  // jiraWorkItem root. The optional kinds filter currently raises
  // OperationNotSupported in the underlying service for some sites.
  const sources = body.data?.source;
  const source = Array.isArray(sources) && sources.length === 1 ? sources[0] : null;
  const connection = body.data?.related;
  if (source?.id !== base.issueAri ||
      source?.data?.id !== base.issueAri ||
      source?.data?.key !== base.issueKey) {
    return graphUnavailable(base, 'The work item was not visible in Teamwork Graph. Check Graph scope, permissions and indexing.');
  }
  if (!Array.isArray(connection?.edges) || typeof connection.pageInfo?.hasNextPage !== 'boolean') {
    return graphUnavailable(base, 'Teamwork Graph returned an incomplete response.');
  }

  const graphMap = new Map();
  const prefix = 'ari:cloud:jira:' + base.cloudId + ':issue/';
  let invalidRows = 0;
  for (const edge of connection.edges) {
    const node = edge?.node;
    if (!node || typeof node.key !== 'string' || typeof node.id !== 'string' ||
        !node.id.startsWith(prefix) || !ISSUE_ID.test(node.id.slice(prefix.length))) {
      invalidRows++;
      continue;
    }
    if (!eligible(node.key,node.id) || node.key === base.issueKey) continue;
    graphMap.set(node.id, { ari: node.id, issueKey: node.key });
  }

  const expected = new Map(base.jiraLinks.map(link => [link.ari, link]));
  const graphLinks = [...graphMap.values()].sort((a, b) => a.issueKey.localeCompare(b.issueKey));
  const missingGraphLinks = base.jiraLinks.filter(link => graphMap.get(link.ari)?.issueKey !== link.issueKey);
  const graphOnlyLinks = graphLinks.filter(link => expected.get(link.ari)?.issueKey !== link.issueKey);
  const hasNextPage = connection.pageInfo.hasNextPage;
  const incomplete = hasNextPage || invalidRows > 0;
  const gap = missingGraphLinks.length > 0 || graphOnlyLinks.length > 0;
  const graphStatus = incomplete || gap ? 'PARTIAL' : graphLinks.length ? 'MATCHED' : 'NO_RELATIONSHIPS';
  const graphMessage = incomplete
    ? 'Only the first 25 graph relationships were requested, or some rows were incomplete. This is not an exhaustive check.'
    : gap
      ? 'The graph and live Jira links differ. Indexing, permissions or other hierarchy relationship types can cause gaps.'
      : graphLinks.length
        ? 'Visible demo work item identities match the current Jira links. Relationship types are not independently verified.'
        : 'No eligible coordination links were found in either source. This does not establish safety.';

  return {
    ...base, graphStatus, graphMessage, graphLinks, missingGraphLinks, graphOnlyLinks, hasNextPage,
    matchedCount: base.jiraLinks.length - missingGraphLinks.length
  };
}

export function createTeamworkGraphService({ readIssue, queryGraph, now = () => new Date() }) {
  return async function loadGraphContext(issueKey, cloudId) {
    if (!isGraphDemoIssue(issueKey)) {
      return { ok: false, error: { code: 'INVALID_INPUT', message: 'Open CWMAINT-1, CWMAINT-2 or CWMAINT-3.' } };
    }
    if (typeof cloudId !== 'string' || !UUID.test(cloudId)) {
      return { ok: false, error: { code: 'NO_SITE_CONTEXT', message: 'The Jira site could not be determined from Forge context.' } };
    }
    let issue;
    try {
      issue = await readIssue(issueKey);
    } catch {
      return { ok: false, error: { code: 'JIRA_READ_FAILED', message: 'The Jira issue is unavailable or you do not have access.' } };
    }
    if (!validIssue(issue, issueKey)) {
      return { ok: false, error: { code: 'INVALID_DEMO_ISSUE', message: 'The Jira issue is not a readable CutWitness demo task.' } };
    }

    const base = {
      ok: true, source: 'TEAMWORK_GRAPH', issueKey, cloudId, issueAri: issueAri(cloudId, issue.id),
      checkedAt: now().toISOString(), jiraLinks: getCoordinationLinks(issue, cloudId),
      disclaimer: DISCLAIMER
    };
    try {
      const body = await queryGraph(GRAPH_QUERY, { issueAri: base.issueAri }, GRAPH_OPERATION);
      return compareGraphLinks(base, body);
    } catch {
      return graphUnavailable(base, 'Teamwork Graph request failed. Check installation consent, permissions or service availability.');
    }
  };
}

