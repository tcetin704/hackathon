import api,{route} from '@forge/api';
import {kvs} from '@forge/kvs';
import {createSiteConfigStore} from './site-config-store.mjs';
import {createSiteIntegrationMode} from './site-integration-mode.mjs';

const mode=createSiteIntegrationMode({
  store:createSiteConfigStore(kvs),
  async readServerInfo(){
    const response=await api.asUser().requestJira(route`/rest/api/2/serverInfo`,{headers:{Accept:'application/json'}});
    if(!response.ok)throw Error('Site identity unavailable');
    return response.json();
  }
});
export const getSiteIntegrationMode=mode.getMode;
export const requireLegacyDemo=mode.guard;
export const legacyDemoOnly=mode.wrap;
