import {kvs} from '@forge/kvs';
import {createConfiguredAsyncAudit} from './site-config-async-audit.mjs';
const worker=createConfiguredAsyncAudit(kvs,null);
export const consumeConfiguredRiskAudit=event=>worker.consume(event);
