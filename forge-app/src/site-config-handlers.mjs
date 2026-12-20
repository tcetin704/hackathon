import { resolveSiteConfig } from './site-config.mjs';

const failure = (code, message) => ({ ok: false, error: { code, message } });
const SAFE_CODES = new Set(['INVALID_REVISION','SITE_CONFIG_CONFLICT','SITE_CONFIG_LIMIT',
  'SITE_CONFIG_CORRUPT','INVALID_SITE_CONFIG']);

export function createSiteConfigHandlers({ store, checkAdmin, diagnose }) {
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
    load: req => guard(req, async () => ({ ok: true, draft: await store.load() })),
    diagnose: req => guard(req, async () => {
      const valid = resolveSiteConfig(req?.payload?.config);
      if (!valid.ok) return valid;
      return { ok: true, diagnostics: await diagnose(valid.config) };
    }),
    save: req => guard(req, async () => {
      if (req?.payload?.confirmed !== true) {
        return failure('CONFIRMATION_REQUIRED', 'Confirm saving a draft configuration.');
      }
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
