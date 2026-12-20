import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { createSiteConfigStore } from './site-config-store.mjs';
import { diagnoseJiraBindings } from './site-config-diagnostics.mjs';
import { createSiteConfigHandlers } from './site-config-handlers.mjs';

async function getJson(url) {
  const res = await api.asUser().requestJira(url, {
    headers: { Accept: 'application/json' }
  });
  if (!res.ok) throw new Error('Jira read failed.');
  return res.json();
}
async function checkAdmin() {
  const result = await getJson(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
  return result?.permissions?.ADMINISTER?.havePermission === true;
}
const handlers = createSiteConfigHandlers({
  store: createSiteConfigStore(kvs),
  checkAdmin,
  diagnose: config => diagnoseJiraBindings(config, {
    readFields: () => getJson(route`/rest/api/3/field`),
    readIssue: (key, fieldIds) => {
      const fields = ['project', 'labels', ...fieldIds].join(',');
      return getJson(route`/rest/api/3/issue/${key}?fields=${fields}`);
    }
  })
});
export const loadSiteConfigDraft = handlers.load;
export const diagnoseSiteConfigDraft = handlers.diagnose;
export const saveSiteConfigDraft = handlers.save;
