import { build, preview } from 'vite';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { makeExport } from '../../../tools/netbox-export.mjs';
import fixture from '../../../src/engine/fixtures/netbox-inventory-demo.json' with {type:'json'};

const outDir = await mkdtemp(join(tmpdir(),'routeguard-ui-'));
let server;
try {
  await build({
    define:{__SAMPLE_EXPORT__:JSON.stringify(makeExport(fixture.records,fixture.metadata.capturedAt))},
    plugins:[{
      name:'isolate-bridge',
      enforce:'pre',
      resolveId(id){ if(id==='@forge/bridge') return '\0bridge-stub'; },
      load(id){ if(id==='\0bridge-stub') return "export function invoke(){throw new Error('Unexpected Forge call')}"; }
    }],
    build:{outDir, emptyOutDir:true, rollupOptions:{input:resolve('tests/planner.html')}}
  });
  server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:4179,open:false}});
  const url=server.resolvedUrls.local[0] + 'tests/planner.html';
  const {stdout}=await promisify(execFile)(process.env.CHROME_BIN||'google-chrome',
    ['--headless','--disable-gpu','--virtual-time-budget=5000','--dump-dom',url],{timeout:30000});
  if(!stdout.includes('data-planner="passed"')) throw new Error('Planner smoke failed. '+stdout.slice(-1500));
  console.log('Planner demo, timeline, file import, evidence warning and reset passed.');
} finally {
  if(server) await server.close();
  await rm(outDir,{recursive:true,force:true});
}
