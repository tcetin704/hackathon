import api, { getAppContext, route } from '@forge/api';
import { createTeamworkGraphService, selectCloudId } from './teamwork-graph-service';

const loadGraphContext = createTeamworkGraphService({
  async readIssue(key) {
    const response = await api.asUser().requestJira(
      route`/rest/api/3/issue/${key}?fields=project,labels,issuelinks`,
      { headers: { Accept: 'application/json' } }
    );
    if (!response.ok) throw new Error('Jira access unavailable.');
    return response.json();
  },
  async queryGraph(query, variables, operationName) {
    const response = await api.asUser().requestTeamworkGraph(query, variables, operationName);
    if (!response.ok) throw new Error('Graph access unavailable.');
    return response.json();
  }
});

function siteFromContext(contextualCloudId) {
  // A single cross-product installation normally has one cloud ID. Never
  // accept an ID from model-generated tool arguments or UI payloads.
  let contexts;
  try {
    contexts = getAppContext()?.installation?.contexts;
  } catch {
    contexts = undefined;
  }
  return selectCloudId(contexts, contextualCloudId);
}

export async function getJiraTeamworkGraphContext(req) {
  const context = req?.context;
  return loadGraphContext(context?.extension?.issue?.key, siteFromContext(context?.cloudId));
}

// Rovo Studio and external MCP tool invocations use the same asUser reads.
export async function getTeamworkGraphForAgent(payload) {
  const key = typeof payload?.issueKey === 'string' ? payload.issueKey.trim().toUpperCase() : '';
  const result = await loadGraphContext(key, siteFromContext(payload?.context?.cloudId));
  console.info('[CUTWITNESS_MCP] graph context:', result.ok ? result.graphStatus : result.error.code);
  return result;
}
