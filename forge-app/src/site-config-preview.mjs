import { createRiskWorkspace } from './workspace-model.mjs';
import { validateSiteConfig } from './site-config.mjs';
import { parseMaintenanceJob } from './jira-maintenance-input.mjs';

const fail = (code, message) => ({ok:false,error:{code,message}});

/**
 * Saved-draft preview only. No writes, no history, no live-action fingerprint,
 * no legacy demo fallback. The model remains the fixed synthetic fixture.
 */
export async function previewConfiguredMaintenance(config, issueKey, {readIssue, demoInput, analyze}) {
  const binding = validateSiteConfig(config).jira;
  const tasks = Object.entries(binding.tasks).map(([jobId,key]) => ({jobId,key}));
  if (!tasks.some(task => task.key === issueKey)) {
    return fail('INVALID_INPUT','Open a maintenance issue configured in the saved draft.');
  }
  try {
    const fields = [...Object.values(binding.fields),'project','labels','updated'];
    const jobs = await Promise.all(tasks.map(async task => parseMaintenanceJob(
      await readIssue(task.key, fields), task,
      {fieldIds:binding.fields,projectKey:binding.projectKey,demoInput}
    )));
    const input = {...demoInput,jobs};
    const result = analyze(input);
    // Deliberately not the JIRA_DEMO response format. Never usable as a write authorization.
    return {ok:true,source:'SITE_CONFIG_PREVIEW',readOnly:true,
      preview:{status:result.status,scenarioResults:result.scenarioResults.map(s=>({
        scenarioId:s.scenarioId,outageMin:s.outageMin
      })),warnings:result.warnings,workspace:createRiskWorkspace(input,result,analyze)}};
  } catch {
    return fail('PREVIEW_UNAVAILABLE','Could not analyze the configured synthetic maintenance records. Check access, resource IDs and demo time windows.');
  }
}

