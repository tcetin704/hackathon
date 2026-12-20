
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { analyzeJiraMaintenance } from './jira-maintenance-resolver.js';

const SITE_URL = 'https://one-atlas-w8t8a.atlassian.net';
const SPACE_ID = '3145733';
const SPACE_KEY = 'CWRISK';
const PARENT_PAGE_ID = '3145855';

const DEMO_ISSUES = [
  'CWMAINT-1',
  'CWMAINT-2',
  'CWMAINT-3'
];

function fail(code, message) {
  return {
    ok: false,
    error: { code, message }
  };
}

function escapeHtml(value) {
  return String(value ?? 'Unknown')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function jiraLink(issueKey) {
  if (!DEMO_ISSUES.includes(issueKey)) {
    return escapeHtml(issueKey);
  }

  return `<a href="${SITE_URL}/browse/${issueKey}">${issueKey}</a>`;
}

function buildReport(analysis) {
  const result = analysis.result;
  const shift = result.shift;
  const question = result.question;

  const jobs = analysis.jiraJobs.map((job) => `
    <tr>
      <td>${jiraLink(job.issueKey)}</td>
      <td>${escapeHtml(job.id)}</td>
      <td>${escapeHtml(job.startMin)}</td>
      <td>${escapeHtml(job.durationMin)}</td>
      <td>${escapeHtml(job.affectedResourceIds.join(', '))}</td>
    </tr>
  `).join('');

  const scenarios = result.scenarioResults.map((scenario) => {
    const outages = scenario.outages.map((outage) => `
      <li>
        Minutes ${escapeHtml(outage.startMin)}–${escapeHtml(outage.endMin)};
        minimum witness: ${escapeHtml(outage.witnessJobIds.join(', '))};
        failed paths: ${escapeHtml(outage.failedPathIds.join(', '))}
      </li>
    `).join('');

    return `
      <h3>${escapeHtml(scenario.scenarioId)}</h3>
      <p>Modeled outage: ${escapeHtml(scenario.outageMin)} minutes</p>
      <ul>${outages || '<li>No modeled outage.</li>'}</ul>
    `;
  }).join('');

  const recommendation = shift ? `
    <p>Job: ${escapeHtml(shift.jobId)}</p>
    <p>Old start: ${escapeHtml(shift.oldStartMin)} min</p>
    <p>New start: ${escapeHtml(shift.newStartMin)} min</p>
    <p>Delay: ${escapeHtml(shift.delayMin)} minutes</p>
    <p>Modeled cost: ${escapeHtml(shift.delayCost)} TRY</p>
    <p>Model verified: ${shift.modelVerified ? 'Yes' : 'No'}</p>
  ` : '<p>No schedule change proposed.</p>';

  const evidence = question ? `
    <p>Evidence ID: ${escapeHtml(question.evidenceId)}</p>
    <p>${escapeHtml(question.question)}</p>
    <p>Verification cost: ${escapeHtml(question.verificationCost)} TRY</p>
    <p>Alternative delay cost: ${escapeHtml(question.alternativeDelayCost)} TRY</p>
  ` : '<p>No verification question generated.</p>';

  const warnings = result.warnings.map(
    (warning) => `<li>${escapeHtml(warning)}</li>`
  ).join('');

  return `
    <p><strong>Synthetic demonstration only.</strong></p>

    <h2>Risk summary</h2>
    <p><strong>Risk status:</strong> ${escapeHtml(result.status)}</p>
    <p>Source issue: ${jiraLink(analysis.issueKey)}</p>
    <p>Horizon start: ${escapeHtml(analysis.horizonStart)}</p>
    <p>Generated at: ${new Date().toISOString()}</p>

    <h2>Maintenance records</h2>
    <table>
      <tbody>
        <tr>
          <th>Jira issue</th>
          <th>Job</th>
          <th>Start (min)</th>
          <th>Duration (min)</th>
          <th>Resources</th>
        </tr>
        ${jobs}
      </tbody>
    </table>

    <h2>Scenario analysis</h2>
    ${scenarios}

    <h2>Recommended maintenance change</h2>
    ${recommendation}

    <h2>Evidence verification</h2>
    ${evidence}

    <h2>Warnings and limitations</h2>
    <ul>${warnings || '<li>No additional warnings.</li>'}</ul>
    <p>Network topology and evidence are synthetic.</p>
    <p>This report does not approve maintenance or guarantee production network safety.</p>

    <h2>Audit information</h2>
    <p>Analysis fingerprint: ${escapeHtml(analysis.analysisFingerprint)}</p>
  `;
}

async function confluenceRequest(path, options = {}) {
  return api.asUser().requestConfluence(path, {
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    },
    ...options
  });
}

async function findReport(title) {
  const response = await confluenceRequest(
    route`/wiki/api/v2/spaces/${SPACE_ID}/pages?title=${title}&status=current`
  );

  if (!response.ok) {
    throw new Error(`Confluence lookup failed: ${response.status}`);
  }

  const data = await response.json();

  const matches = (data.results ?? []).filter(
    (page) =>
      page.title === title &&
      String(page.spaceId) === SPACE_ID
  );

  if (matches.length > 1) {
    throw new Error('Multiple report pages found.');
  }

  return matches[0]?.id ?? null;
}

async function verifyReport(pageId, title, fingerprint) {
  if (!/^\d+$/.test(String(pageId))) {
    throw new Error('Invalid Confluence page ID.');
  }

  const response = await confluenceRequest(
    route`/wiki/api/v2/pages/${pageId}?body-format=storage`
  );

  if (!response.ok) {
    throw new Error(`Report verification failed: ${response.status}`);
  }

  const page = await response.json();

  if (
    String(page.spaceId) !== SPACE_ID ||
    page.title !== title ||
    page.status !== 'current' ||
    !page.body?.storage?.value?.includes(fingerprint)
  ) {
    throw new Error('Unexpected Confluence report content.');
  }

  return {
    pageId: String(pageId),
    pageUrl: `${SITE_URL}/wiki/spaces/${SPACE_KEY}/pages/${pageId}`
  };
}

export async function publishConfluenceRiskReport(req) {
  try {
    if (req.payload?.confirmed !== true) {
      return fail(
        'INVALID_INPUT',
        'User confirmation is required.'
      );
    }

    const fingerprint = req.payload?.analysisFingerprint;

    if (
      typeof fingerprint !== 'string' ||
      !/^[a-f0-9]{64}$/.test(fingerprint)
    ) {
      return fail(
        'INVALID_INPUT',
        'Invalid analysis fingerprint.'
      );
    }

    const analysis = await analyzeJiraMaintenance(req);

    if (!analysis.ok) {
      return analysis;
    }

    if (
      analysis.source !== 'JIRA_DEMO' ||
      !DEMO_ISSUES.includes(analysis.issueKey)
    ) {
      return fail(
        'UNAUTHORIZED',
        'Reports are limited to demo maintenance issues.'
      );
    }

    if (analysis.analysisFingerprint !== fingerprint) {
      return fail(
        'STALE_INPUT',
        'Maintenance data changed. Run the analysis again.'
      );
    }

    const title =
      `CutWitness Risk Report - ${analysis.issueKey} - ${fingerprint}`;

    const storageKey = `cw:report:${fingerprint}`;
    const record = await kvs.get(storageKey);

    const existingPageId =
      record?.pageId ?? await findReport(title);

    if (existingPageId) {
      const verified = await verifyReport(
        existingPageId,
        title,
        fingerprint
      );

      await kvs.set(storageKey, {
        state: 'CREATED',
        pageId: verified.pageId
      });

      return {
        ok: true,
        alreadyExists: true,
        issueKey: analysis.issueKey,
        ...verified
      };
    }

    if (record) {
      return fail(
        'INTEGRATION_ERROR',
        'A report is pending. Check Confluence before retrying.'
      );
    }

    const content = buildReport(analysis);

    try {
      await kvs.set(
        storageKey,
        {
          state: 'PENDING',
          createdAt: new Date().toISOString()
        },
        { keyPolicy: 'FAIL_IF_EXISTS' }
      );
    } catch {
      return fail(
        'INTEGRATION_ERROR',
        'Could not reserve report creation. Run the analysis again.'
      );
    }

    const response = await confluenceRequest(
      route`/wiki/api/v2/pages`,
      {
        method: 'POST',
        body: JSON.stringify({
          spaceId: SPACE_ID,
          parentId: PARENT_PAGE_ID,
          status: 'current',
          title,
          body: {
            representation: 'storage',
            value: content
          }
        })
      }
    );

    if (!response.ok) {
      if ([400, 401, 403, 404, 413].includes(response.status)) {
        await kvs.delete(storageKey);

        return fail(
          'INTEGRATION_ERROR',
          `Confluence rejected publication (HTTP ${response.status}).`
        );
      }

      return fail(
        'INTEGRATION_ERROR',
        'Publication outcome is uncertain. Check Confluence before retrying.'
      );
    }

    const page = await response.json();

    if (!/^\d+$/.test(String(page.id))) {
      throw new Error('Unexpected Confluence page identifier.');
    }

    await kvs.set(storageKey, {
      state: 'CREATED',
      pageId: String(page.id)
    });

    const verified = await verifyReport(
      page.id,
      title,
      fingerprint
    );

    return {
      ok: true,
      alreadyExists: false,
      issueKey: analysis.issueKey,
      ...verified
    };
  } catch (error) {
    console.error(
      'Confluence risk report failed:',
      error?.message
    );

    return fail(
      'INTEGRATION_ERROR',
      'Could not publish or verify the report. Check Confluence and app installation.'
    );
  }
}
