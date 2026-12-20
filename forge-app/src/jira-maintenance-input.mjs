export class JiraInputError extends Error { }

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

export function parseMaintenanceJob(issue, task, {fieldIds, projectKey, demoInput}) {
    const fields = issue.fields;

    if (
        issue.key !== task.key ||
        fields?.project?.key !== projectKey ||
        !Array.isArray(fields?.labels) ||
        !fields.labels.includes('cutwitness-demo') ||
        !fields?.labels?.includes('cutwitness-maintenance')
    ) {
        throw new JiraInputError(
            `Unexpected maintenance record: ${task.key}.`
        );
    }

    const jobId = fields[fieldIds.jobId];

    if (jobId !== task.jobId) {
        throw new JiraInputError(
            `Invalid maintenance job ID: ${task.key}.`
        );
    }

    const start = parseJiraTime(
        fields[fieldIds.plannedStart]
    );

    const end = parseJiraTime(
        fields[fieldIds.plannedEnd]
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

    const resourceText = fields[fieldIds.resources];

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

    const maxDelayMin = fields[fieldIds.maxDelay];
    const delayCostPerMin = fields[fieldIds.delayCost];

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
