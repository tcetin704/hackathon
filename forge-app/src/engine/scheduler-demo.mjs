import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { analyzeMaintenance, AnalysisError } from './index.ts';
import { optimizeMaintenanceSchedule, ScheduleError } from './scheduler.ts';
const file=process.argv[2]?resolve(process.argv[2]):new URL('./fixtures/multi-shift-input.json',import.meta.url);
try {
  const input=JSON.parse(readFileSync(file,'utf8'));
  console.log(JSON.stringify({ok:true,initial:analyzeMaintenance(input),optimized:optimizeMaintenanceSchedule(input,analyzeMaintenance)},null,2));
} catch(e) {
  const known=e instanceof AnalysisError||e instanceof ScheduleError;
  console.error(JSON.stringify({ok:false,error:{code:known?e.code:'INVALID_INPUT',message:known?e.message:'Could not read or optimize input.'}},null,2));
  process.exitCode=1;
}
