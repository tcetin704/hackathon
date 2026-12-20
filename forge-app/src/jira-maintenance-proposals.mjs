import { parseJiraTime } from './jira-maintenance-input.mjs';

export function buildConflictLinkProposals(input, result, currentKey) {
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

export function buildScheduleProposal(input, result) {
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

