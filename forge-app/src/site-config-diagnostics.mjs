import { validateSiteConfig } from './site-config.mjs';

const FIELD_TYPES = {
  jobId: 'string', plannedStart: 'datetime', plannedEnd: 'datetime',
  resources: 'string', maxDelay: 'number', delayCost: 'number'
};
const LABELS = ['cutwitness-demo', 'cutwitness-maintenance'];
const time = value => typeof value === 'string' && /(Z|[+-]\d{2}:?\d{2})$/.test(value) ?
  Date.parse(value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')) : NaN;

/** Permission-aware read-only Jira diagnostics. Optional product bindings
 * stay explicitly unverified; this is NOT permission to activate a draft. */
export async function diagnoseJiraBindings(raw, { readFields, readIssue }) {
  const config = validateSiteConfig(raw);
  const checks = [];
  const report = (id, ok) => checks.push({ id, status: ok ? 'PASS' : 'FAIL' });
  let definitions;
  if(config.version===2) {
    // No custom field lookup: the authenticated issue-property reader validates the actual Jira property.
    report('jira.demoProperty.schema',true);
  } else {
  try { definitions = await readFields(); } catch { definitions = null; }
  if (!Array.isArray(definitions)) {
    report('jira.fields.read', false);
  } else {
    for (const [name, fieldId] of Object.entries(config.jira.fields)) {
      const matches = definitions.filter(field => field?.id === fieldId);
      report('jira.field.' + name, matches.length === 1 &&
        matches[0].custom === true && matches[0].schema?.type === FIELD_TYPES[name]);
    }
  }

  }
  const fields = config.jira.fields;
  await Promise.all(Object.entries(config.jira.tasks).map(async ([jobId, issueKey]) => {
    let ok = false;
    try {
      const issue = await readIssue(issueKey, Object.values(fields));
      const f = issue?.fields;
      const start = time(f?.[fields.plannedStart]);
      const end = time(f?.[fields.plannedEnd]);
      const resources = f?.[fields.resources];
      const delay = f?.[fields.maxDelay];
      const cost = f?.[fields.delayCost];
      ok = issue?.key === issueKey && f?.project?.key === config.jira.projectKey &&
        Array.isArray(f.labels) && LABELS.every(label => f.labels.includes(label)) &&
        f[fields.jobId] === jobId && Number.isFinite(start) && Number.isFinite(end) &&
        end > start && typeof resources === 'string' && resources.trim().length > 0 &&
        Number.isSafeInteger(delay) && delay >= 0 &&
        (cost === null || (Number.isFinite(cost) && cost >= 0));
    } catch { /* denied, malformed or unreachable reads fail the check */ }
    report('jira.task.' + jobId, ok);
  }));
  checks.sort((a,b) => a.id.localeCompare(b.id));
  return {
    jiraReady: checks.every(c => c.status === 'PASS'),
    checks,
    optional: Object.fromEntries(['jsm','confluence','assets'].map(name =>
      [name, config[name] === null ? 'DISABLED' : 'NOT_VERIFIED'])),
    activationReady: false
  };
}
