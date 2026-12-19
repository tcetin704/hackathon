import api, { route } from '@forge/api';

import {
  analyzeJiraMaintenance,
  FIELD_IDS,
  parseJiraTime
} from './jira-maintenance-resolver';

function failure(code, message) {
  return {
    ok: false,
    error: { code, message }
  };
}

export async function applyJiraMaintenanceShift(req) {
  const payload = req?.payload;

  if (
    payload?.confirmed !== true ||
    typeof payload.analysisFingerprint !== 'string' ||
    !/^[a-f0-9]{64}$/.test(payload.analysisFingerprint)
  ) {
    return failure(
      'INVALID_INPUT',
      'Schedule change confirmation is required.'
    );
  }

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

  const proposal = latest.scheduleProposal;

  if (!proposal) {
    return failure(
      'INVALID_INPUT',
      'No verified schedule proposal is available.'
    );
  }

  if (
    latest.issueKey !== proposal.issueKey ||
    payload.targetIssueKey !== proposal.issueKey
  ) {
    return failure(
      'INVALID_INPUT',
      `Open ${proposal.issueKey} to apply its schedule change.`
    );
  }

  const requestedFields = [
    FIELD_IDS.plannedStart,
    FIELD_IDS.plannedEnd,
    'updated'
  ].join(',');

  try {
    const before = await api.asUser().requestJira(
      route`/rest/api/3/issue/${proposal.issueKey}?fields=${requestedFields}`
    );

    if (!before.ok) {
      return failure(
        'INTEGRATION_ERROR',
        'Cannot verify current maintenance dates.'
      );
    }

    const current = await before.json();

    const currentVersion = new Date(
      parseJiraTime(current.fields.updated)
    ).toISOString();

    if (
      current.key !== proposal.issueKey ||
      currentVersion !== proposal.sourceVersion ||
      parseJiraTime(current.fields[FIELD_IDS.plannedStart]) !==
        parseJiraTime(proposal.oldStart) ||
      parseJiraTime(current.fields[FIELD_IDS.plannedEnd]) !==
        parseJiraTime(proposal.oldEnd)
    ) {
      return failure(
        'STALE_INPUT',
        'Maintenance record changed. Run the analysis again.'
      );
    }

    const res = await api.asUser().requestJira(
      route`/rest/api/3/issue/${proposal.issueKey}`,
      {
        method: 'PUT',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          fields: {
            [FIELD_IDS.plannedStart]:
              proposal.newStart.replace(/Z$/, '+0000'),

            [FIELD_IDS.plannedEnd]:
              proposal.newEnd.replace(/Z$/, '+0000')
          }
        })
      }
    );

    if (res.status !== 204 && res.status !== 200) {
      return failure(
        'JIRA_UPDATE_FAILED',
        `Could not update maintenance dates (${res.status}).`
      );
    }

    const after = await api.asUser().requestJira(
      route`/rest/api/3/issue/${proposal.issueKey}?fields=${requestedFields}`
    );

    if (!after.ok) {
      return failure(
        'UPDATE_UNVERIFIED',
        'Update accepted. Check Jira dates before retrying.'
      );
    }

    const updated = await after.json();

    if (
      updated.key !== proposal.issueKey ||
      parseJiraTime(updated.fields[FIELD_IDS.plannedStart]) !==
        parseJiraTime(proposal.newStart) ||
      parseJiraTime(updated.fields[FIELD_IDS.plannedEnd]) !==
        parseJiraTime(proposal.newEnd)
    ) {
      return failure(
        'UPDATE_UNVERIFIED',
        'Updated dates could not be verified. Check Jira.'
      );
    }

    return {
      ok: true,
      issueKey: proposal.issueKey,
      proposal
    };
  } catch {
    return failure(
      'INTEGRATION_ERROR',
      'Update outcome unavailable. Check Jira before retrying.'
    );
  }
}