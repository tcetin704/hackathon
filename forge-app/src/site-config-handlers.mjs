import { resolveSiteConfig } from './site-config.mjs';

const failure = (code, message) => ({ ok: false, error: { code, message } });
const SAFE_CODES = new Set(['INVALID_REVISION','SITE_CONFIG_CONFLICT','SITE_CONFIG_LIMIT',
  'SITE_CONFIG_CORRUPT','INVALID_SITE_CONFIG']);

export function createSiteConfigHandlers({ store, checkAdmin, diagnose, preview, allowSave = async()=>true }) {
  async function guard(req, action) {
    // req.context comes from the server-side resolver, not bridge payload.
    if (typeof req?.context?.accountId !== 'string' || !req.context.accountId) {
      return failure('FORBIDDEN', 'Jira administrator access is required.');
    }
    try {
      if (await checkAdmin() !== true) return failure('FORBIDDEN', 'Jira administrator access is required.');
    } catch {
      return failure('PERMISSION_UNAVAILABLE', 'Could not verify administrator access.');
    }
    try {
      return await action();
    } catch(error) {
      if (SAFE_CODES.has(error?.code)) return failure(error.code, error.message);
      return failure('SITE_CONFIG_UNAVAILABLE', 'Site configuration service unavailable.');
    }
  }
  return {
    // Read-only issue-context analysis. The preview uses authenticated asUser
    // reads of every mapped issue; deny missing or inaccessible records.
    current: async req => {
      if(typeof req?.context?.accountId!=='string'||!req.context.accountId)
        return failure('FORBIDDEN','Authenticated Jira context required.');
      if(req.payload && Object.keys(req.payload).length)
        return failure('INVALID_INPUT','Open a maintenance issue configured in the saved draft.');
      try {
        const draft=await store.load();
        const issueKey=req.context?.extension?.issue?.key;
        if(draft.state!=='DRAFT'||!draft.config||!Object.values(draft.config.jira.tasks).includes(issueKey))
          return failure('INVALID_INPUT','Open a maintenance issue configured in the saved draft.');
        const result=await preview(draft.config,issueKey);
        if((await store.load()).revision!==draft.revision)
          return failure('SITE_CONFIG_CONFLICT','Draft changed; reload before previewing.');
        return result.ok?{...result,revision:draft.revision}:result;
      }catch{return failure('SITE_CONFIG_UNAVAILABLE','Site configuration service unavailable.');}
    },
    load: req => guard(req, async () => ({ ok: true, draft: await store.load() })),
    diagnose: req => guard(req, async () => {
      const valid = resolveSiteConfig(req?.payload?.config);
      if (!valid.ok) return valid;
      return { ok: true, diagnostics: await diagnose(valid.config) };
    }),
    preview: req => guard(req, async () => {
      const payload = req?.payload;
      if (!payload || Object.keys(payload).some(key => key !== 'expectedRevision') ||
          !Number.isSafeInteger(payload.expectedRevision) || payload.expectedRevision < 1) {
        return failure('INVALID_REVISION', 'Select a saved draft revision.');
      }
      const draft = await store.load();
      if (!draft.config || draft.state !== 'DRAFT' || draft.revision !== payload.expectedRevision) {
        return failure('SITE_CONFIG_CONFLICT', 'Draft changed; reload before previewing.');
      }
      const issueKey = req?.context?.extension?.issue?.key;
      if (!Object.values(draft.config.jira.tasks).includes(issueKey)) {
        return failure('INVALID_INPUT', 'Open a maintenance issue configured in the saved draft.');
      }
      const diagnostics = await diagnose(draft.config);
      if (diagnostics.bindingsReady !== true) {
        return { ...failure('PRODUCT_BINDINGS_INVALID','Configured binding diagnostics did not pass.'), diagnostics };
      }
      const result = await preview(draft.config, issueKey);
      if ((await store.load()).revision !== draft.revision) {
        return failure('SITE_CONFIG_CONFLICT', 'Draft changed; reload before previewing.');
      }
      return result.ok ? {...result,revision:draft.revision} : result;
    }),
    save: req => guard(req, async () => {
      if (req?.payload?.confirmed !== true) {
        return failure('CONFIRMATION_REQUIRED', 'Confirm saving a draft configuration.');
      }
      if(await allowSave()!==true)return failure('SITE_SAVE_DISABLED','Save bindings only in a separate verified Atlassian Cloud site.');
      const valid = resolveSiteConfig(req.payload.config);
      if (!valid.ok) return valid;
      const revision = req.payload.expectedRevision;
      if (!Number.isSafeInteger(revision) || revision < 0) {
        return failure('INVALID_REVISION', 'A valid expected revision is required.');
      }
      // Re-read configured product bindings server side; never trust a diagnostic or role sent by UI.
      const diagnostics = await diagnose(valid.config);
      if (diagnostics.jiraReady !== true) {
        return { ...failure('JIRA_BINDINGS_INVALID','Jira binding diagnostics did not pass.'), diagnostics };
      }
      if (diagnostics.bindingsReady !== true) {
        return { ...failure('PRODUCT_BINDINGS_INVALID','Configured product binding diagnostics did not pass.'), diagnostics };
      }
      const draft = await store.append(valid.config, revision);
      return { ok: true, draft, diagnostics };
    })
  };
}
