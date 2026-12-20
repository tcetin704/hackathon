import { validateSiteConfig } from './site-config.mjs';

// Draft revisions only. Configured preview and gated trial resolvers consume these records; no production activation.
// Forge KVS is installation-scoped. Use strictly consistent get and atomic
// FAIL_IF_EXISTS writes; never query or overwrite a mutable "latest" pointer.
export const MAX_DRAFT_REVISIONS = 64;
const key = n => 'cw:site-config:draft:v1:' + n;
export function configError(code, message) {
  return Object.assign(new Error(message), { code });
}

function parseRecord(row, revision) {
  if (!row || row.revision !== revision || row.state !== 'DRAFT') {
    throw configError('SITE_CONFIG_CORRUPT', 'Stored draft is invalid.');
  }
  try {
    return { revision, state: 'DRAFT', config: validateSiteConfig(row.config) };
  } catch {
    throw configError('SITE_CONFIG_CORRUPT', 'Stored draft is invalid.');
  }
}

export function createSiteConfigStore(kvs) {
  async function load() {
    // Revisions are contiguous because append requires the current revision
    // and can only insert its successor. No delete or overwrite API exists.
    let low = 1, high = MAX_DRAFT_REVISIONS, latest = null;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const row = await kvs.get(key(mid));
      if (row === undefined) high = mid - 1;
      else {
        latest = parseRecord(row, mid);
        low = mid + 1;
      }
    }
    return latest ?? { revision: 0, state: 'UNCONFIGURED', config: null };
  }

  async function append(config, expectedRevision) {
    const normalized = validateSiteConfig(config);
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 ||
        expectedRevision > MAX_DRAFT_REVISIONS) {
      throw configError('INVALID_REVISION', 'A valid expected revision is required.');
    }
    const current = await load();
    if (current.revision !== expectedRevision) {
      throw configError('SITE_CONFIG_CONFLICT', 'Draft changed; reload before saving.');
    }
    if (current.config && JSON.stringify(current.config) === JSON.stringify(normalized)) return current;
    if (expectedRevision === MAX_DRAFT_REVISIONS) {
      throw configError('SITE_CONFIG_LIMIT', 'Draft revision limit reached; maintenance migration required.');
    }
    const next = { revision: expectedRevision + 1, state: 'DRAFT', config: normalized };
    try {
      await kvs.set(key(next.revision), next, { keyPolicy: 'FAIL_IF_EXISTS' });
    } catch (error) {
      const existing = await kvs.get(key(next.revision));
      if (existing !== undefined) {
        throw configError('SITE_CONFIG_CONFLICT', 'Draft changed; reload before saving.');
      }
      throw error;
    }
    return next;
  }
  return { load, append };
}
