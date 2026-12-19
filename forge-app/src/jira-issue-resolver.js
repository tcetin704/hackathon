import api, { route } from '@forge/api';

export async function getCurrentJiraIssue(req) {
  const key = req?.context?.extension?.issue?.key;

  if (typeof key !== 'string' || !key) {
    return {
      ok: false,
      error: {
        code: 'NO_ISSUE_CONTEXT',
        message: 'No Jira issue context found.'
      }
    };
  }

  const res = await api.asUser().requestJira(
    route`/rest/api/3/issue/${key}?fields=summary,project,status,issuetype,labels,duedate,updated`,
    {
      headers: {
        Accept: 'application/json'
      }
    }
  );

  if (!res.ok) {
    return {
      ok: false,
      error: {
        code: 'JIRA_READ_FAILED',
        message: `Unable to read Jira issue (${res.status}).`
      }
    };
  }

  const data = await res.json();
  const fields = data.fields;

  if (!data.key || !fields) {
    return {
      ok: false,
      error: {
        code: 'INVALID_JIRA_RESPONSE',
        message: 'Unexpected Jira response.'
      }
    };
  }

  return {
    ok: true,
    issue: {
      id: data.id,
      key: data.key,
      summary: fields.summary ?? null,
      projectKey: fields.project?.key ?? null,
      projectName: fields.project?.name ?? null,
      status: fields.status?.name ?? null,
      issueType: fields.issuetype?.name ?? null,
      labels: fields.labels ?? [],
      dueDate: fields.duedate ?? null,
      updatedAt: fields.updated ?? null
    }
  };
}