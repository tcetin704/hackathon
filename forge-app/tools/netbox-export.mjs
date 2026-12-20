// Run on the operator's machine only. Never import this transport into Forge.
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { importNetBoxRecords } from '../src/engine/inventory.ts';

class ExportError extends Error {}
function requireValue(ok, message) {
  if (!ok) throw new ExportError(message);
}

const limits = { devices: 500, interfaces: 4000, cables: 1000 };
async function readPage(res) {
  requireValue(res.status === 200 && res.body, 'NetBox request failed (HTTP ' + res.status + ').');
  const chunks = [];
  let size = 0;
  for await (const part of res.body) {
    size += part.byteLength;
    requireValue(size <= 4_000_000, 'Response page too large.');
    chunks.push(part);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function pullNetBox({ baseUrl, token, tag, request = fetch }) {
  const origin = new URL(baseUrl);
  requireValue(origin.protocol === 'https:' && origin.pathname === '/' &&
    !origin.search && !origin.hash && !origin.username && !origin.password,
    'NETBOX_URL must be an HTTPS origin without credentials or a path.');
  requireValue(typeof token === 'string' && /^[A-Za-z0-9._-]{1,512}$/.test(token), 'Supply NETBOX_TOKEN.');
  requireValue(typeof tag === 'string' && /^[a-z0-9_-]{1,64}$/.test(tag), 'Supply a NETBOX_TAG slug.');
  const headers = { Accept: 'application/json', Authorization: (token.startsWith('nbt_') ? 'Bearer ' : 'Token ') + token };
  const output = {};
  for (const [kind, max] of Object.entries(limits)) {
    const rows = [];
    let count;
    for (let page = 0; ; page++) {
      requireValue(page < 100, 'Too many pages. Use a narrower service tag.');
      // Construct each URL locally. Neither redirects nor server-provided URLs receive the token.
      const url = new URL('/api/dcim/' + kind + '/', origin);
      url.search = new URLSearchParams({ tag, limit: '50', offset: String(rows.length), ordering: 'id' });
      const response = await request(url, { method: 'GET', redirect: 'error', headers, signal: AbortSignal.timeout(12000) });
      const data = await readPage(response);
      count ??= data.count;
      requireValue(Number.isSafeInteger(count) && count >= 0 && count <= max && count === data.count &&
        Array.isArray(data.results) && data.results.length <= 50, 'Inventory changed or exceeded the service limits.');
      for (const row of data.results) {
        requireValue(row.tags?.some(t => t.slug === tag), 'Tag filter could not be verified.');
        requireValue(Number.isSafeInteger(row.id) && row.id > (rows.at(-1)?.id ?? 0), 'Duplicate or unordered records.');
        rows.push(row);
      }
      requireValue(rows.length <= count, 'Invalid record count.');
      if (data.next === null) {
        requireValue(rows.length === count, 'Incomplete NetBox page sequence.');
        break;
      }
      requireValue(typeof data.next === 'string' && data.next.length && rows.length < count && data.results.length,
        'Invalid pagination.');
    }
    output[kind] = rows;
  }
  return output;
}

export function makeExport(records, capturedAt = new Date().toISOString()) {
  const { snapshot, warnings } = importNetBoxRecords(records, {
    snapshotId: randomUUID(), scopeId: 'operator-selection', capturedAt,
    sourceComplete: true, coverageAttested: false
  });
  requireValue(snapshot.nodes.length >= 2 && snapshot.links.length, 'No usable direct links. Check tag and terminations.');
  // Drop original device names and replace common duct labels with consistent local aliases.
  const aliases = new Map();
  for (const node of snapshot.nodes) node.name = node.id.replace('nb-device-', 'Device ');
  for (const link of snapshot.links) {
    link.resourceIds = link.resourceIds.map(id => {
      if (!aliases.has(id)) aliases.set(id, 'group-' + (aliases.size + 1));
      return aliases.get(id);
    });
  }
  const bundle = { format: 'routeguard-netbox-v1', snapshot, warnings };
  requireValue(Buffer.byteLength(JSON.stringify(bundle)) <= 512000, 'Narrow the tag to a smaller service.');
  return bundle;
}

async function main() {
  const { NETBOX_URL: baseUrl, NETBOX_TOKEN: token, NETBOX_TAG: tag } = process.env;
  const bundle = makeExport(await pullNetBox({ baseUrl, token, tag }));
  const file = bundle.snapshot.snapshotId + '.routeguard.json';
  await writeFile(file, JSON.stringify(bundle), { flag: 'wx', mode: 0o600 });
  console.log('Saved', file, '| devices', bundle.snapshot.nodes.length, '| links', bundle.snapshot.links.length,
    '| warnings', bundle.warnings.length, '| treat as sensitive');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(err => {
    console.error(err instanceof ExportError ? err.message : 'Export failed. Check server access, TLS and response format.');
    process.exitCode = 1;
  });
}
