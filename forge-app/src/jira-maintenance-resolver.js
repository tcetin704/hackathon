import api, { route } from '@forge/api';
import {
    analyzeMaintenance,
    validateInput,
    AnalysisError
} from './engine/index';
import { createHash } from 'node:crypto';
import demoInput from './shared/fixtures/demo-input.json';
import { JiraInputError, parseJiraTime, parseMaintenanceJob } from './jira-maintenance-input.mjs';
export { parseJiraTime };

export const FIELD_IDS = {
    jobId: 'customfield_10813',
    plannedStart: 'customfield_10814',
    plannedEnd: 'customfield_10815',
    resources: 'customfield_10816',
    maxDelay: 'customfield_10817',
    delayCost: 'customfield_10818'
};

const DEMO_TASKS = [
    { key: 'CWMAINT-1', jobId: 'J101' },
    { key: 'CWMAINT-2', jobId: 'J102' },
    { key: 'CWMAINT-3', jobId: 'J103' }
];

const REQUESTED_FIELDS = [
    ...Object.values(FIELD_IDS),
    'project',
    'labels',
    'updated'
].join(',');

async function readMaintenanceJob(task) {
    const res = await api.asUser().requestJira(
        route`/rest/api/3/issue/${task.key}?fields=${REQUESTED_FIELDS}`,
        {
            headers: {
                Accept: 'application/json'
            }
        }
    );

    if (!res.ok) {
        throw new JiraInputError(
            `Cannot read ${task.key} (${res.status}).`
        );
    }

    return parseMaintenanceJob(await res.json(), task, {
        fieldIds: FIELD_IDS, projectKey: 'CWMAINT', demoInput
    });
}

function buildConflictLinkProposals(input, result, currentKey) {
  const currentJob = input.jobs.find(
    job => job.issueKey === currentKey
  );

  if (!currentJob) {
    return [];
  }

  const proposals = new Map();

  for (const scenario of result.scenarioResults) {
    for (const outage of scenario.outages) {
      const witnessIds = [...new Set(outage.witnessJobIds)];

      if (!witnessIds.includes(currentJob.id)) {
        continue;
      }

      for (const jobId of witnessIds) {
        if (jobId === currentJob.id) {
          continue;
        }

        const otherJob = input.jobs.find(
          job => job.id === jobId
        );

        if (!otherJob) {
          continue;
        }

        if (!proposals.has(otherJob.issueKey)) {
          proposals.set(otherJob.issueKey, {
            targetIssueKey: otherJob.issueKey,
            targetJobId: otherJob.id,
            witnesses: []
          });
        }

        proposals.get(otherJob.issueKey).witnesses.push({
          scenarioId: scenario.scenarioId,
          startMin: outage.startMin,
          endMin: outage.endMin,
          witnessJobIds: witnessIds
        });
      }
    }
  }

  return [...proposals.values()].sort(
    (a, b) => a.targetIssueKey.localeCompare(b.targetIssueKey)
  );
}

function buildScheduleProposal(input, result) {
  const shift = result.shift;

  if (
    !shift ||
    !shift.modelVerified ||
    !input.coverageComplete ||
    !['CONFIRMED_OUTAGE', 'POTENTIAL_OUTAGE'].includes(result.status)
  ) {
    return null;
  }

  const job = input.jobs.find(
    (item) => item.id === shift.jobId
  );

  if (
    !job ||
    shift.oldStartMin !== job.startMin ||
    shift.newStartMin <= job.startMin ||
    shift.delayMin !== shift.newStartMin - job.startMin ||
    shift.delayMin > job.maxDelayMin ||
    shift.newStartMin + job.durationMin > input.horizonMin
  ) {
    return null;
  }

  const fullyVerified =
    result.scenarioResults.length > 0 &&
    result.scenarioResults.every((scenario) =>
      shift.verifiedScenarioIds.includes(scenario.scenarioId)
    );

  if (!fullyVerified) {
    return null;
  }

  const horizon = parseJiraTime(input.horizonStart);

  const toTimestamp = (minutes) =>
    new Date(horizon + minutes * 60000).toISOString();

  return {
    issueKey: job.issueKey,
    jobId: job.id,
    oldStart: toTimestamp(job.startMin),
    oldEnd: toTimestamp(job.startMin + job.durationMin),
    newStart: toTimestamp(shift.newStartMin),
    newEnd: toTimestamp(shift.newStartMin + job.durationMin),
    delayMin: shift.delayMin,
    delayCost: shift.delayCost,
    sourceVersion: job.sourceVersion
  };
}

export async function analyzeJiraMaintenance(req) {
    const currentKey = req?.context?.extension?.issue?.key;
    return analyzeJiraMaintenanceForIssue(currentKey);
}

export async function analyzeJiraMaintenanceForIssue(currentKey) {

    if (!DEMO_TASKS.some((task) => task.key === currentKey)) {
        return {
            ok: false,
            error: {
                code: 'INVALID_INPUT',
                message: 'Open a CWMAINT demo maintenance task.'
            }
        };
    }

    try {
        const jobs = await Promise.all(
            DEMO_TASKS.map(readMaintenanceJob)
        );

        const input = {
            ...demoInput,
            jobs
        };

        validateInput(input);

        const result = analyzeMaintenance(input);

        const analysisFingerprint = createHash('sha256')
            .update(JSON.stringify({
                issueKey: currentKey,
                input,
                result
            }))
            .digest('hex');

        return {
            ok: true,
            source: 'JIRA_DEMO',
            issueKey: currentKey,
            analysisFingerprint,
            horizonStart: input.horizonStart,
            jiraJobs: jobs,
            scheduleProposal: buildScheduleProposal(input, result),
            conflictLinkProposals: buildConflictLinkProposals(
                input,
                result,
                currentKey
            ),
            result
        };
    } catch (error) {
        if (error instanceof JiraInputError) {
            return {
                ok: false,
                error: {
                    code: 'INVALID_INPUT',
                    message: error.message
                }
            };
        }

        if (error instanceof AnalysisError) {
            return {
                ok: false,
                error: {
                    code: error.code,
                    message: error.message
                }
            };
        }

        return {
            ok: false,
            error: {
                code: 'INTEGRATION_ERROR',
                message: 'Jira maintenance analysis failed.'
            }
        };
    }
}
