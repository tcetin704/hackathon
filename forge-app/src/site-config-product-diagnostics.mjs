import { validateSiteConfig } from './site-config.mjs';
import { diagnoseJiraBindings } from './site-config-diagnostics.mjs';

const sameId = (value, expected) => value === expected ||
  (Number.isSafeInteger(value) && value > 0 && String(value) === expected);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requestFieldsCompatible(data) {
  const fields = data?.requestTypeFields;
  if (!Array.isArray(fields) || fields.some(f => typeof f?.fieldId !== 'string' ||
      typeof f.required !== 'boolean')) return false;
  const ids = fields.map(f => f.fieldId);
  return new Set(ids).size === ids.length && ids.includes('summary') &&
    ids.includes('description') && fields.every(f => !f.required ||
      ['summary', 'description'].includes(f.fieldId));
}

/** Read-only metadata checks, not proof that a subsequent write is permitted. */
export async function diagnoseSiteBindings(raw, adapters) {
  const config = validateSiteConfig(raw);
  const jiraPromise = diagnoseJiraBindings(config, adapters);
  const optional = {};
  const productChecks = [];
  async function check(id, read, predicate) {
    let status = 'FAIL';
    try { if (predicate(await read())) status = 'PASS'; } catch { /* fail closed */ }
    productChecks.push({ id, status });
    return status === 'PASS';
  }
  async function product(name, run) {
    if (config[name] === null) { optional[name] = 'DISABLED'; return; }
    optional[name] = await run(config[name]) ? 'PASS' : 'FAIL';
  }
  await Promise.all([
    product('jsm', async b => {
      const [type, fields] = await Promise.all([
        check('jsm.requestType', () => adapters.readRequestType(b), r =>
          sameId(r?.id, b.requestTypeId) && sameId(r?.serviceDeskId, b.serviceDeskId)),
        check('jsm.requestFields', () => adapters.readRequestFields(b), requestFieldsCompatible)
      ]);
      return type && fields;
    }),
    product('confluence', b => check('confluence.parentPage',
      () => adapters.readParentPage(b), r => sameId(r?.id, b.parentPageId) &&
        sameId(r?.spaceId, b.spaceId) && r?.status === 'current')),
    product('assets', async b => {
      let workspace;
      const workspaceOk = await check('assets.workspace', () => adapters.readWorkspaces(), r => {
        const value = r?.values?.[0]?.workspaceId;
        if (!Array.isArray(r?.values) || r.values.length !== 1 ||
          r.isLastPage !== true || typeof value !== 'string' || !uuid.test(value)) return false;
        workspace = value;
        return true;
      });
      if (!workspaceOk) {
        productChecks.push({id:'assets.objectType',status:'FAIL'});
        return false;
      }
      return check('assets.objectType', () => adapters.readObjectType(workspace,b), r =>
        r?.workspaceId === workspace && sameId(r?.id,b.objectTypeId) &&
        sameId(r?.objectSchemaId,b.schemaId) && r?.abstractObjectType === false);
    })
  ]);
  const jira = await jiraPromise;
  const orderedOptional = Object.fromEntries(['jsm','confluence','assets'].map(name => [name,optional[name]]));
  return {
    jiraReady: jira.jiraReady,
    checks: [...jira.checks,...productChecks].sort((a,b) => a.id.localeCompare(b.id)),
    optional: orderedOptional,
    bindingsReady: jira.jiraReady && Object.values(orderedOptional).every(s => s === 'PASS' || s === 'DISABLED'),
    activationReady: false
  };
}
