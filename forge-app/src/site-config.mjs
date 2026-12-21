import {DEMO_PROPERTY_FIELDS} from './site-demo-property.mjs';
// Site-specific binding schema; this module does not grant permissions or access Jira.
// Until resolver migration and independent installation tests pass, the live demo is unchanged.
export const SITE_CONFIG_VERSION = 1;
export const MAINTENANCE_FIELDS = Object.freeze([
  'jobId', 'plannedStart', 'plannedEnd', 'resources', 'maxDelay', 'delayCost'
]);

const fail = (field, reason) => {
  const error = new Error(field + ': ' + reason);
  error.code = 'INVALID_SITE_CONFIG';
  throw error;
};

function record(value, keys, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    fail(path, 'expected object');
  }
  for (const key of Reflect.ownKeys(value)) {
    if (!keys.includes(key)) fail(path, 'unexpected property');
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) fail(path, 'invalid property');
  }
  for (const key of keys) {
    if (!Object.hasOwn(value, key)) fail(path + '.' + key, 'required');
  }
  return value;
}

function pattern(value, regex, path) {
  if (typeof value !== 'string' || !regex.test(value)) fail(path, 'invalid value');
  return value;
}

function distinct(values, path) {
  if (new Set(values).size !== values.length) fail(path, 'duplicate value');
}

function id(value, path) {
  return pattern(value, /^[1-9][0-9]{0,19}$/, path);
}

function optional(value, keys, path, parse) {
  if (value === null) return null;
  return parse(record(value, keys, path));
}

/**
 * Parse a JSON-shaped value into a new, normalized binding object.
 * No credentials, arbitrary URLs, JQL, or unrecognized keys are accepted.
 * Fixed synthetic topology/jobs remain the current scope; no production claim.
 * IDs alone do not establish ownership, permissions, or existence.
 */
export function validateSiteConfig(raw) {
  const input = record(raw, ['version','jira','jsm','confluence','assets'], 'config');
  if (![SITE_CONFIG_VERSION,2].includes(input.version)) fail('config.version', 'unsupported version');
  const jira = record(input.jira, ['projectKey','fields','tasks'], 'jira');
  const projectKey = pattern(jira.projectKey, /^[A-Z][A-Z0-9_]{1,29}$/, 'jira.projectKey');
  const fields = record(jira.fields, MAINTENANCE_FIELDS, 'jira.fields');
  const fieldMap = Object.fromEntries(MAINTENANCE_FIELDS.map(key =>
    [key, input.version===2 ? (fields[key]===DEMO_PROPERTY_FIELDS[key] ? fields[key] : fail('jira.fields.'+key,'invalid demo property binding')) : pattern(fields[key], /^customfield_[1-9][0-9]{0,19}$/, 'jira.fields.' + key)]
  ));
  distinct(Object.values(fieldMap), 'jira.fields');

  // Bind the exact three jobs of the existing fixture, not arbitrary customer jobs.
  const jobs = record(jira.tasks, ['J101','J102','J103'], 'jira.tasks');
  const taskMap = Object.fromEntries(['J101','J102','J103'].map(key => {
    const issue = pattern(jobs[key], /^[A-Z][A-Z0-9_]{1,29}-[1-9][0-9]{0,19}$/, 'jira.tasks.' + key);
    if (!issue.startsWith(projectKey + '-')) fail('jira.tasks.' + key, 'outside configured project');
    return [key, issue];
  }));
  distinct(Object.values(taskMap), 'jira.tasks');

  return {
    version: input.version,
    jira: { projectKey, fields: fieldMap, tasks: taskMap },
    jsm: optional(input.jsm, ['serviceDeskId','requestTypeId'], 'jsm', v => ({
      serviceDeskId: id(v.serviceDeskId, 'jsm.serviceDeskId'),
      requestTypeId: id(v.requestTypeId, 'jsm.requestTypeId')
    })),
    confluence: optional(input.confluence, ['spaceId','parentPageId'], 'confluence', v => ({
      spaceId: id(v.spaceId, 'confluence.spaceId'),
      parentPageId: id(v.parentPageId, 'confluence.parentPageId')
    })),
    assets: optional(input.assets, ['schemaId','objectTypeId'], 'assets', v => ({
      schemaId: id(v.schemaId, 'assets.schemaId'),
      objectTypeId: id(v.objectTypeId, 'assets.objectTypeId')
    }))
  };
}

export function resolveSiteConfig(raw) {
  if (raw == null) return { ok: false, error: { code: 'SITE_CONFIG_REQUIRED',
    message: 'Configure this installation before accessing live integrations.' } };
  try {
    return { ok: true, config: validateSiteConfig(raw) };
  } catch (error) {
    if (error?.code !== 'INVALID_SITE_CONFIG') throw error;
    return { ok: false, error: { code: error.code, message: error.message } };
  }
}
