import {route} from '@forge/api';
import {DEMO_PROPERTY_KEY,DEMO_PROPERTY_FIELDS,propertyFieldIds,attachDemoProperty} from './site-demo-property.mjs';
export function createBoundIssueReader(get) {
  return async (key,fields) => {
    if(!propertyFieldIds(fields)) return get(route`/rest/api/3/issue/${key}?fields=${fields.join(',')}`);
    const actual=[...new Set(fields.filter(f=>!Object.values(DEMO_PROPERTY_FIELDS).includes(f)))];
    const [issue,property]=await Promise.all([
      get(route`/rest/api/3/issue/${key}?fields=${actual.join(',')}`),
      get(route`/rest/api/3/issue/${key}/properties/${DEMO_PROPERTY_KEY}`)
    ]);
    return attachDemoProperty(issue,property);
  };
}
