import api, { route } from '@forge/api';
import { analyzeJiraMaintenance } from './jira-maintenance-resolver';

function failure(code, message) {
  return {
    ok: false,
    error: { code, message }
  };
}

async function readIssueLinks(issueKey) {
  const response = await api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=issuelinks`,
    {
      headers: {
        Accept: 'application/json'
      }
    }
  );

  if (!response.ok) {
    throw new Error('Unable to read Jira issue links.');
  }

  const issue = await response.json();

  if (
    issue.key !== issueKey ||
    !Array.isArray(issue.fields?.issuelinks)
  ) {
    throw new Error('Invalid Jira issue link data.');
  }

  return issue.fields.issuelinks;
}

function findExistingLink(links, targetKey, typeId) {
  return links.find(link =>
    String(link.type?.id) === String(typeId) &&
    (
      link.inwardIssue?.key === targetKey ||
      link.outwardIssue?.key === targetKey
    )
  );
}

export async function createMaintenanceConflictLink(req) {
  const payload = req.payload ?? {};

  if (
    payload.confirmed !== true ||
    typeof payload.analysisFingerprint !== 'string' ||
    !/^[a-f0-9]{64}$/.test(payload.analysisFingerprint) ||
    typeof payload.targetIssueKey !== 'string'
  ) {
    return failure(
      'INVALID_INPUT',
      'Explicit confirmation and a valid analysis are required.'
    );
  }

  let writeStarted = false;

  try {
    const latest = await analyzeJiraMaintenance(req);

    if (!latest.ok) {
      return latest;
    }

    if (
      latest.analysisFingerprint !== payload.analysisFingerprint
    ) {
      return failure(
        'STALE_INPUT',
        'Maintenance data has changed. Run the analysis again.'
      );
    }

    const proposal = latest.conflictLinkProposals.find(
      item => item.targetIssueKey === payload.targetIssueKey
    );

    if (
      !proposal ||
      proposal.targetIssueKey === latest.issueKey
    ) {
      return failure(
        'INVALID_INPUT',
        'This issue is not an eligible maintenance link target.'
      );
    }

    const typesResponse = await api.asUser().requestJira(
      route`/rest/api/3/issueLinkType`,
      {
        headers: {
          Accept: 'application/json'
        }
      }
    );

    if (!typesResponse.ok) {
      return failure(
        'INTEGRATION_ERROR',
        'Unable to read Jira link types.'
      );
    }

    const typesData = await typesResponse.json();

    const relatesType = typesData.issueLinkTypes?.find(
      type =>
        type.name === 'Relates' &&
        type.inward === type.outward
    );

    if (!relatesType?.id) {
      return failure(
        'INTEGRATION_ERROR',
        'The symmetric Relates link type is unavailable.'
      );
    }

    const currentLinks = await readIssueLinks(
      latest.issueKey
    );

    const existing = findExistingLink(
      currentLinks,
      proposal.targetIssueKey,
      relatesType.id
    );

    if (existing) {
      return {
        ok: true,
        issueKey: latest.issueKey,
        targetIssueKey: proposal.targetIssueKey,
        linkId: existing.id,
        alreadyLinked: true
      };
    }

    const refreshed = await analyzeJiraMaintenance(req);

    if (!refreshed.ok) {
      return refreshed;
    }

    if (
      refreshed.analysisFingerprint !==
      payload.analysisFingerprint
    ) {
      return failure(
        'STALE_INPUT',
        'Maintenance data has changed. Run the analysis again.'
      );
    }

    writeStarted = true;

    const createResponse = await api.asUser().requestJira(
      route`/rest/api/3/issueLink`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          type: {
            id: relatesType.id
          },
          outwardIssue: {
            key: latest.issueKey
          },
          inwardIssue: {
            key: proposal.targetIssueKey
          }
        })
      }
    );

    if (createResponse.status !== 201) {
      return failure(
        'INTEGRATION_ERROR',
        `Jira returned HTTP ${createResponse.status}. Check issue links before retrying.`
      );
    }

    const verifiedLinks = await readIssueLinks(
      latest.issueKey
    );

    const createdLink = findExistingLink(
      verifiedLinks,
      proposal.targetIssueKey,
      relatesType.id
    );

    if (!createdLink) {
      return failure(
        'INTEGRATION_ERROR',
        'Link creation could not be verified. Check Jira before retrying.'
      );
    }

    return {
      ok: true,
      issueKey: latest.issueKey,
      targetIssueKey: proposal.targetIssueKey,
      linkId: createdLink.id,
      alreadyLinked: false
    };
  } catch {
    return failure(
      'INTEGRATION_ERROR',
      writeStarted
        ? 'Link outcome unavailable. Check Jira before retrying.'
        : 'Unable to prepare the Jira maintenance link.'
    );
  }
}