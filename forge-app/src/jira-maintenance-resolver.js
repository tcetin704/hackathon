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
import { buildConflictLinkProposals, buildScheduleProposal } from './jira-maintenance-proposals.mjs';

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
            currency: input.currency,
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
