import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSiteConfig, resolveSiteConfig } from '../src/site-config.mjs';

const fixture = () => ({
  version: 1,
  jira: { projectKey: 'LAB', fields: {
    jobId:'customfield_20001', plannedStart:'customfield_20002',
    plannedEnd:'customfield_20003', resources:'customfield_20004',
    maxDelay:'customfield_20005', delayCost:'customfield_20006'
  }, tasks: {J101:'LAB-4', J102:'LAB-8', J103:'LAB-9'} },
  jsm:{serviceDeskId:'21',requestTypeId:'111'},
  confluence:{spaceId:'222',parentPageId:'333'},
  assets:{schemaId:'44',objectTypeId:'55'}
});
function invalid(mutator) {
  const input = fixture();
  mutator(input);
  assert.equal(resolveSiteConfig(input).error.code, 'INVALID_SITE_CONFIG');
}

test('distinct sandbox IDs validate without demo defaults', () => {
  const input=fixture();
  assert.deepEqual(validateSiteConfig(input), input);
  const config=validateSiteConfig(input);
  config.jira.tasks.J101='LAB-10';
  assert.equal(input.jira.tasks.J101, 'LAB-4');
});
test('missing storage configuration fails closed', () => {
  for (const value of [null, undefined]) assert.equal(resolveSiteConfig(value).error.code,'SITE_CONFIG_REQUIRED');
});
test('explicit null disables each optional integration', () => {
  const input=fixture();
  input.jsm=input.confluence=input.assets=null;
  assert.deepEqual(validateSiteConfig(input), input);
});
test('unsupported versions rejected', () => invalid(x=>x.version=2));
test('unknown properties and credentials rejected without echoing them', () => {
  const input=fixture();
  input.token='secret-test-value';
  const result=resolveSiteConfig(input);
  assert.equal(result.error.code,'INVALID_SITE_CONFIG');
  assert.ok(!JSON.stringify(result).includes(input.token));
});
test('duplicate fields rejected', () => invalid(x=>x.jira.fields.plannedEnd=x.jira.fields.plannedStart));
test('missing field rejected', () => invalid(x=>delete x.jira.fields.resources));
test('duplicate issue keys rejected', () => invalid(x=>x.jira.tasks.J103=x.jira.tasks.J102));
test('cross-project target rejected', () => invalid(x=>x.jira.tasks.J101='OTHER-1'));
test('unsafe project or issue syntax rejected', () => {
  invalid(x=>x.jira.projectKey='LAB OR project=OTHER');
  invalid(x=>x.jira.tasks.J101='LAB-1/../OTHER-1');
});
test('arbitrary service origins rejected', () => invalid(x=>x.confluence.baseUrl='https://example.org'));
test('IDs must be nonzero decimal strings', () => {
  invalid(x=>x.assets.schemaId=44);
  invalid(x=>x.jsm.requestTypeId='0');
  invalid(x=>x.confluence.parentPageId='123?other=1');
});
test('partially configured integration fails closed', () => invalid(x=>delete x.assets.objectTypeId));
test('inherited and accessor properties rejected', () => {
  invalid(x=>x.jira=Object.create(x.jira));
  invalid(x=>Object.defineProperty(x.jira.fields,'resources',{get(){throw Error('must not invoke')}, enumerable:true}));
});
