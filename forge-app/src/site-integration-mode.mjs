// Legacy constants are intentionally isolated to the original demo host.
// Never use a URL or cloud ID supplied in a Custom UI/model payload.
const ORIGINAL_DEMO_SITE='https://one-atlas-w8t8a.atlassian.net';
const fail=(code,message)=>({ok:false,error:{code,message}});
const unavailable=()=>fail('SITE_MODE_UNAVAILABLE','Site configuration could not be verified. Demo integrations are disabled.');
const denied=()=>fail('LEGACY_DISABLED','Use the configured site setup and analysis controls. Original demo integrations are unavailable on this site.');
const isUnconfigured=d=>d?.state==='UNCONFIGURED'&&d.revision===0&&d.config===null;

export function isSupportedCloudSite(serverInfo){
  return typeof serverInfo?.baseUrl==='string'&&/^https:\/\/[a-z0-9][a-z0-9-]*\.atlassian\.net\/?$/.test(serverInfo.baseUrl);
}
export function isOriginalDemoSite(serverInfo){
  // Exact canonical URL only; no substring, custom domain, query or port.
  return serverInfo?.baseUrl===ORIGINAL_DEMO_SITE||serverInfo?.baseUrl===ORIGINAL_DEMO_SITE+'/';
}

export function createSiteIntegrationMode({store,readServerInfo}){
  async function mode(){
    try{
      const draft=await store.load();
      if(draft?.state==='DRAFT'&&Number.isSafeInteger(draft.revision)&&draft.revision>0&&draft.config)
        return {ok:true,mode:'CONFIGURED'};
      if(!isUnconfigured(draft))return unavailable();
      const info=await readServerInfo();
      if(!isSupportedCloudSite(info))return unavailable();
      const original=isOriginalDemoSite(info);
      // Never select legacy using a stale preflight while a draft is saved.
      if(!isUnconfigured(await store.load()))return unavailable();
      return {ok:true,mode:original?'LEGACY_DEMO':'SETUP_REQUIRED'};
    }catch{return unavailable();}
  }
  async function guard(){
    const result=await mode();
    if(!result.ok)return result;
    return result.mode==='LEGACY_DEMO'?null:denied();
  }
  function wrap(handler){
    return async req=>{
      if(typeof req?.context?.accountId!=='string'||!req.context.accountId)
        return fail('FORBIDDEN','Authenticated Jira context required.');
      const error=await guard();
      if(error)return error;
      return handler(req);
    };
  }
  async function getMode(req){
    if(typeof req?.context?.accountId!=='string'||!req.context.accountId)
      return fail('FORBIDDEN','Authenticated Jira context required.');
    return mode();
  }
  return {mode,guard,wrap,getMode};
}
