import api, { route } from '@forge/api';
import {
    analyzeMaintenance,
    validateInput,
    AnalysisError
} from './engine/index';
import { createHash } from 'node:crypto';
import demoInput from './shared/fixtures/demo-input.json';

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

class JiraInputError extends Error { }

export function parseJiraTime(value) {
    if (
        typeof value !== 'string' ||
        !/(Z|[+-]\d{2}:?\d{2})$/.test(value)
    ) {
        throw new JiraInputError(
            'Missing or invalid timestamp.'
        );
    }

    const normalized = value.replace(
        /([+-]\d{2})(\d{2})$/,
        '$1:$2'
    );

    const timestamp = Date.parse(normalized);

    if (!Number.isFinite(timestamp)) {
        throw new JiraInputError('Invalid timestamp.');
    }

    return timestamp;
}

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

    const issue = await res.json();
    const fields = issue.fields;

    if (
        issue.key !== task.key ||
        fields?.project?.key !== 'CWMAINT' ||
        !fields?.labels?.includes('cutwitness-demo') ||
        !fields?.labels?.includes('cutwitness-maintenance')
    ) {
        throw new JiraInputError(
            `Unexpected maintenance record: ${task.key}.`
        );
    }

    const jobId = fields[FIELD_IDS.jobId];

    if (jobId !== task.jobId) {
        throw new JiraInputError(
            `Invalid maintenance job ID: ${task.key}.`
        );
    }

    const start = parseJiraTime(
        fields[FIELD_IDS.plannedStart]
    );

    const end = parseJiraTime(
        fields[FIELD_IDS.plannedEnd]
    );

    const horizonStart = parseJiraTime(
        demoInput.horizonStart
    );

    const startMin = (start - horizonStart) / 60000;
    const durationMin = (end - start) / 60000;

    if (
        !Number.isInteger(startMin) ||
        !Number.isInteger(durationMin) ||
        startMin < 0 ||
        durationMin <= 0 ||
        startMin + durationMin > demoInput.horizonMin
    ) {
        throw new JiraInputError(
            `${task.key}: Invalid maintenance window.`
        );
    }

    const resourceText = fields[FIELD_IDS.resources];

    if (typeof resourceText !== 'string') {
        throw new JiraInputError(
            `${task.key}: Missing affected resources.`
        );
    }

    const affectedResourceIds = resourceText
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);

    const allowedResources = new Set(
        demoInput.scenarios.flatMap((scenario) =>
            scenario.paths.flatMap((path) => path.resourceIds)
        )
    );

    if (
        affectedResourceIds.length === 0 ||
        affectedResourceIds.some(
            (id) => !allowedResources.has(id)
        )
    ) {
        throw new JiraInputError(
            `${task.key}: Unknown affected resources.`
        );
    }

    const maxDelayMin = fields[FIELD_IDS.maxDelay];
    const delayCostPerMin = fields[FIELD_IDS.delayCost];

    if (
        !Number.isInteger(maxDelayMin) ||
        maxDelayMin < 0
    ) {
        throw new JiraInputError(
            `${task.key}: Invalid maximum delay.`
        );
    }

    if (
        delayCostPerMin != null &&
        (
            !Number.isFinite(delayCostPerMin) ||
            delayCostPerMin < 0
        )
    ) {
        throw new JiraInputError(
            `${task.key}: Invalid delay cost.`
        );
    }

    return {
        id: jobId,
        issueKey: issue.key,
        startMin,
        durationMin,
        affectedResourceIds,
        maxDelayMin,
        ...(delayCostPerMin == null
            ? {}
            : { delayCostPerMin }),
        sourceVersion: new Date(
            parseJiraTime(fields.updated)
        ).toISOString()
    };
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