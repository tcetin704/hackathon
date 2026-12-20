
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { createHash } from 'node:crypto';
import { analyzeJiraMaintenance } from './jira-maintenance-resolver.js';

const SERVICE_DESK_ID = '13';
const REQUEST_TYPE_ID = '317';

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

async function hasVerificationLink(issueKey, requestKey) {
  const response = await api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=issuelinks`,
    {
      headers: { Accept: 'application/json' }
    }
  );

  if (!response.ok) {
    return false;
  }

  const issue = await response.json();

  return (issue.fields?.issuelinks ?? []).some(
    (link) =>
      link.type?.name === 'Relates' &&
      (
        link.inwardIssue?.key === requestKey ||
        link.outwardIssue?.key === requestKey
      )
  );
}

async function linkVerification(issueKey, requestKey) {
  try {
    if (await hasVerificationLink(issueKey, requestKey)) {
      return true;
    }

    const response = await api.asUser().requestJira(
      route`/rest/api/3/issueLink`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          type: { name: 'Relates' },
          inwardIssue: { key: issueKey },
          outwardIssue: { key: requestKey }
        })
      }
    );

    if (!response.ok) {
      return false;
    }

    return await hasVerificationLink(issueKey, requestKey);
  } catch {
    return false;
  }
}

export async function createEvidenceVerificationRequest(req) {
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
        'A valid analysis fingerprint is required.'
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
        'Verification requests are limited to demo issues.'
      );
    }

    if (analysis.analysisFingerprint !== fingerprint) {
      return fail(
        'STALE_INPUT',
        'Maintenance data changed. Run the analysis again.'
      );
    }

    const question = analysis.result.question;

    if (
      analysis.result.status === 'SAFE_IN_MODEL' ||
      !question ||
      question.evidenceId !== 'E-001'
    ) {
      return fail(
        'INVALID_INPUT',
        'No eligible evidence verification request.'
      );
    }

    const issueKey = analysis.issueKey;

    const storageKey = 'cw:verification:' +
      createHash('sha256')
        .update(JSON.stringify({
          service: 'SVC-001',
          horizon: analysis.horizonStart,
          evidence: question.evidenceId
        }))
        .digest('hex');

    let record = await kvs.get(storageKey);
    let alreadyExists = Boolean(record);

    if (!record) {
      const pending = {
        state: 'PENDING',
        createdAt: new Date().toISOString()
      };

      try {
        await kvs.set(storageKey, pending, {
          keyPolicy: 'FAIL_IF_EXISTS'
        });
      } catch {
        record = await kvs.get(storageKey);
        alreadyExists = Boolean(record);

        if (!record) {
          return fail(
            'INTEGRATION_ERROR',
            'Could not reserve the verification request.'
          );
        }
      }

      if (!alreadyExists) {
        const summary =
          `CutWitness - Verify network evidence ${question.evidenceId}`;

        const description = [
          'CutWitness + RouteGuard',
          'Synthetic network topology - demonstration only.',
          '',
          `Source maintenance issue: ${issueKey}`,
          `Evidence ID: ${question.evidenceId}`,
          `Risk status: ${analysis.result.status}`,
          `Horizon: ${analysis.horizonStart}`,
          '',
          `Verification question: ${question.question}`,
          `Verification cost: ${question.verificationCost ?? 'Unknown'} TRY`,
          `Alternative delay cost: ${question.alternativeDelayCost ?? 'Unknown'} TRY`,
          '',
          ...analysis.result.scenarioResults.map(
            (scenario) =>
              `${scenario.scenarioId}: ${scenario.outageMin} min modeled outage`
          ),
          '',
          `Analysis fingerprint: ${fingerprint}`,
          '',
          'This request does not approve maintenance or guarantee network safety.'
        ].join('\n');

        const response = await api.asUser().requestJira(
          route`/rest/servicedeskapi/request`,
          {
            method: 'POST',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              serviceDeskId: SERVICE_DESK_ID,
              requestTypeId: REQUEST_TYPE_ID,
              requestFieldValues: {
                summary,
                description
              }
            })
          }
        );

        if (response.status !== 201) {
          if ([400, 401, 403, 422].includes(response.status)) {
            await kvs.delete(storageKey);

            return fail(
              'INTEGRATION_ERROR',
              `JSM rejected the request (HTTP ${response.status}).`
            );
          }

          return fail(
            'INTEGRATION_ERROR',
            'Request outcome is uncertain. Check JSM before retrying.'
          );
        }

        const created = await response.json();

        if (!/^CWVERIFY-\d+$/.test(created.issueKey ?? '')) {
          return fail(
            'INTEGRATION_ERROR',
            'JSM returned an unexpected request identifier.'
          );
        }

        record = {
          state: 'CREATED',
          requestKey: created.issueKey,
          createdAt: new Date().toISOString()
        };

        await kvs.set(storageKey, record);
      }
    }

    if (
      record?.state !== 'CREATED' ||
      !/^CWVERIFY-\d+$/.test(record.requestKey ?? '')
    ) {
      return fail(
        'INTEGRATION_ERROR',
        'A verification request is pending. Check JSM before retrying.'
      );
    }

    const requestKey = record.requestKey;

    const check = await api.asUser().requestJira(
      route`/rest/servicedeskapi/request/${requestKey}`,
      {
        headers: { Accept: 'application/json' }
      }
    );

    if (!check.ok) {
      return fail(
        'INTEGRATION_ERROR',
        'The stored verification request could not be verified.'
      );
    }

    const request = await check.json();

    if (
      String(request.serviceDeskId) !== SERVICE_DESK_ID ||
      String(request.requestTypeId) !== REQUEST_TYPE_ID
    ) {
      return fail(
        'INTEGRATION_ERROR',
        'The stored request does not match the configured service.'
      );
    }

    const linked = await linkVerification(issueKey, requestKey);

    return {
      ok: true,
      issueKey,
      requestKey,
      evidenceId: question.evidenceId,
      alreadyExists,
      linked
    };
  } catch (error) {
    console.error(
      'JSM verification integration failed:',
      error?.name
    );

    return fail(
      'INTEGRATION_ERROR',
      'Verification request failed. Check JSM before retrying.'
    );
  }
}
