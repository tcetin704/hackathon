import {isOriginalDemoSite,isSupportedCloudSite} from './site-integration-mode.mjs';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { createSiteConfigStore } from './site-config-store.mjs';
import { diagnoseSiteBindings } from './site-config-product-diagnostics.mjs';
import { previewConfiguredMaintenance } from './site-config-preview.mjs';
import { analyzeMaintenance } from './engine/index';
import demoInput from './shared/fixtures/demo-input.json';
import { createSiteConfigHandlers } from './site-config-handlers.mjs';

async function getJson(url, product = 'jira') {
  const user = api.asUser();
  const res = await (product === 'confluence' ? user.requestConfluence(url, { headers: { Accept: 'application/json' } }) : user.requestJira(url, {
    headers: { Accept: 'application/json' }
  }));
  if (!res.ok) throw new Error('Product read failed.');
  return res.json();
}
async function checkAdmin() {
  const result = await getJson(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
  return result?.permissions?.ADMINISTER?.havePermission === true;
}
const handlers = createSiteConfigHandlers({
  store: createSiteConfigStore(kvs),
  checkAdmin,
  allowSave:async()=>{
    const info=await getJson(route`/rest/api/2/serverInfo`);
    return isSupportedCloudSite(info)&&!isOriginalDemoSite(info);
  },
  preview: (config,issueKey) => previewConfiguredMaintenance(config,issueKey,{
    demoInput, analyze:analyzeMaintenance,
    readIssue:(key,fieldIds) => getJson(route`/rest/api/3/issue/${key}?fields=${fieldIds.join(',')}`)
  }),
  diagnose: config => diagnoseSiteBindings(config, {
    readFields: () => getJson(route`/rest/api/3/field`),
    readIssue: (key, fieldIds) => {
      const fields = ['project', 'labels', ...fieldIds].join(',');
      return getJson(route`/rest/api/3/issue/${key}?fields=${fields}`);
    },
    readRequestType: b => getJson(route`/rest/servicedeskapi/servicedesk/${b.serviceDeskId}/requesttype/${b.requestTypeId}`),
    readRequestFields: b => getJson(route`/rest/servicedeskapi/servicedesk/${b.serviceDeskId}/requesttype/${b.requestTypeId}/field`),
    readParentPage: b => getJson(route`/wiki/api/v2/pages/${b.parentPageId}`, 'confluence'),
    readWorkspaces: () => getJson(route`/rest/servicedeskapi/assets/workspace`),
    readObjectType: (workspace,b) => getJson(route`/jsm/assets/workspace/${workspace}/v1/objecttype/${b.objectTypeId}`)
  })
});
export const analyzeCurrentConfiguredIssue = handlers.current;
export const loadSiteConfigDraft = handlers.load;
export const diagnoseSiteConfigDraft = handlers.diagnose;
export const saveSiteConfigDraft = handlers.save;
export const previewSiteConfigDraft = handlers.preview;

