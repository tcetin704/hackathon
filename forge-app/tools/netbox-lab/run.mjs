// One disposable Compose project per invocation. No credentials or external NetBox inputs.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setDefaultCACertificates } from 'node:tls';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { pullNetBox, makeExport } from '../netbox-export.mjs';
import { compareInventorySnapshots, importNetBoxRecords } from '../../src/engine/inventory.ts';
import { readExport, importedModel, comparePlans } from '../../src/engine/planning.mjs';

const cwd = fileURLToPath(new URL('.', import.meta.url));
const project = 'rgdemo-' + randomBytes(6).toString('hex');
const secret = () => randomBytes(36).toString('hex');
const env = { ...process.env, RG_LAB_DB:secret(), RG_LAB_SECRET:secret(), RG_LAB_PEPPER:secret() };
function docker(args, input, visible=false) {
  const child = spawnSync('docker', args, { cwd, env, input, encoding:'utf8', windowsHide:true,
    stdio:visible ? 'inherit' : ['pipe','pipe','pipe'], maxBuffer:2_000_000 });
  if (child.error?.code === 'ENOENT') throw new Error('Docker not found. Start Docker Desktop with Linux containers.');
  if (child.status !== 0) {
    // Never print the Django shell stdout, which carries the short-lived read-only token.
    const detail = (child.stderr || '').slice(-1800).replace(/nbt_\S+/g,'[redacted]');
    throw new Error('Docker command failed. ' + detail);
  }
  return child.stdout?.trim();
}
const compose = (args, input, visible) => docker(['compose','-p',project,'-f','compose.yaml',...args], input, visible);
function python(file) {
  const code = readFileSync(join(cwd,file),'utf8');
  return compose(['exec','-T','netbox','/opt/netbox/venv/bin/python','/opt/netbox/netbox/manage.py',
    'shell','-c','import sys; exec(sys.stdin.read())'], code);
}
async function start() {
  docker(['compose','version']);
  assert.equal(docker(['info','--format','{{.OSType}}']),'linux','Use Linux containers in Docker Desktop.');
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw new Error('TLS verification is required.');
  const endpoint = docker(['context','inspect','--format','{{.Endpoints.docker.Host}}']);
  if (!/^(unix|npipe):/.test(endpoint) || (env.DOCKER_HOST && !/^(unix|npipe):/.test(env.DOCKER_HOST)))
    throw new Error('Run this lab using a local Docker engine.');
  console.log('Starting a disposable NetBox instance for synthetic data:', project);
  try {
    compose(['up','-d','--wait','--wait-timeout','540'],undefined,true);
    const address = compose(['port','proxy','443']);
    assert.match(address,/^127\.0\.0\.1:\d+$/);
    const baseUrl='https://' + address;
    let ready=false;
    for (let i=0;i<25;i++) {
      try {
        const root=compose(['exec','-T','proxy','cat','/data/caddy/pki/authorities/local/root.crt']);
        setDefaultCACertificates([root]); // this process only
        const res=await fetch(baseUrl + '/login/',{redirect:'error',signal:AbortSignal.timeout(4000)});
        await res.body?.cancel();
        if(res.ok){ready=true;break;}
      } catch(err) {
        if(i===24) throw new Error('Lab HTTPS failed: ' + (err.cause?.message || err.message));
      }
      await delay(1000);
    }
    assert.ok(ready,'The loopback NetBox login endpoint did not become ready.');
    const token=python('seed.py').match(/^RG_TOKEN=(nbt_\w+\.\w+)/m)?.[1];
    assert.ok(token,'NetBox did not issue a read-only token.');
    async function capture(label, expected) {
      const records = await pullNetBox({baseUrl,token,tag:'rg-lab'});
      assert.deepEqual([records.devices.length,records.interfaces.length,records.cables.length],[5,12,6]);
      const bundle=makeExport(records);
      assert.deepEqual(bundle.warnings,[]);
      const snapshot=readExport(JSON.stringify(bundle));
      const node=name=>'nb-device-'+records.devices.find(d=>d.name===name).id;
      const resource=name=>{
        const id=records.cables.find(c=>c.label===name).id;
        return snapshot.links.find(l=>l.id==='nb-cable-'+id).resourceIds[0];
      };
      // A2/B2/C2 always have exactly one group. Avoid relying on alias order.
      const selection={from:node('Ankara'),to:node('Istanbul'),resources:['A2','B2','C2'].map(resource),attested:true};
      const r=comparePlans(importedModel(snapshot,selection));
      assert.equal(r.assessment.coverageComplete,true,JSON.stringify(r.assessment.findings));
      const minutes=r.plans.map(p=>p.maxOutage);
      assert.deepEqual(minutes,expected);
      console.log(label, '5 devices, 12 interfaces, 6 cables. Outage minutes:',minutes.join(' / '));
      console.log('Choose',selection.from,'to',selection.to,'and set J101 / J102 / J103 to',selection.resources.join(' / '));
      // Compare original group identities before per-export pseudonymization.
      return {bundle,snapshot:importNetBoxRecords(records,snapshot).snapshot};
    }
    const before=await capture('Independent',[15,0,0]);
    python('change.py');
    const after=await capture('Shared duct',[60,45,0]);
    const drift=compareInventorySnapshots(before.snapshot,after.snapshot);
    assert.equal(drift.requiresReanalysis,true);
    assert.equal(drift.topologyChanged,true);
    assert.equal(drift.links.changed.length,2);
    console.log('Drift detected. Reanalysis required.');
    const dir=mkdtempSync(resolve('routeguard-lab-'));
    for(const [name,run] of [['independent',before],['shared',after]]) {
      writeFileSync(join(dir,'lab-'+name+'.routeguard.json'),JSON.stringify(run.bundle),{flag:'wx',mode:0o600});
    }
    console.log('NetBox HTTPS test passed. Synthetic snapshots saved in',dir);
  } finally {
    compose(['down','--volumes','--timeout','10'],undefined,true);
  }
}
start().catch(err=>{console.error(err.message);process.exitCode=1;});
