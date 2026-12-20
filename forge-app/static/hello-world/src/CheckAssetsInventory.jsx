import React, { useRef, useState } from 'react';
import { invoke } from '@forge/bridge';

export default function CheckAssetsInventory({ analysis }) {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const inFlight = useRef(false);

  async function checkInventory() {
    if (inFlight.current) {
      return;
    }

    inFlight.current = true;
    setChecking(true);
    setError('');
    setResult(null);

    try {
      const response = await invoke(
        'verifyJiraMaintenanceAssets',
        {
          analysisFingerprint: analysis.analysisFingerprint
        }
      );

      if (response?.ok) {
        setResult(response);
      } else {
        setError(
          response?.error?.message ||
          'Assets verification failed.'
        );
      }
    } catch {
      setError('Unable to contact Jira Assets.');
    } finally {
      inFlight.current = false;
      setChecking(false);
    }
  }

  return (
    <section className="panel">
      <h2>Jira Assets inventory verification</h2>

      <p>
        Verify maintenance resources against
        the live Jira Assets inventory.
      </p>

      <div className="analysis-actions">
        <button
          onClick={checkInventory}
          disabled={checking}
        >
          {checking
            ? 'Checking Jira Assets...'
            : 'Verify Assets inventory'}
        </button>
      </div>

      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}

      {result && (
        <>
          <p
            className={
              result.status === 'MATCHED'
                ? 'schedule-success'
                : 'warning'
            }
            role="status"
          >
            {result.matchedCount} / {result.totalCount}
            {' '}resource references matched.
          </p>

          {result.checks.map((check) => (
            <div
              className="panel"
              key={`${check.issueKey}-${check.resourceId}`}
            >
              <strong>{check.issueKey}</strong>

              <p>Job: {check.jobId}</p>
              <p>Resource: {check.resourceId}</p>

              <p
                className={
                  check.status === 'MATCHED'
                    ? 'schedule-success'
                    : 'warning'
                }
              >
                Status: {check.status}
              </p>

              {check.assets.map((asset) => (
                <p key={asset.objectId}>
                  Assets object: {asset.objectKey}
                </p>
              ))}
            </div>
          ))}

          <p>
            Checked at:{' '}
            {new Date(result.checkedAt).toLocaleString(
              'en-GB',
              { timeZone: 'Europe/Istanbul' }
            )}
            {' '}(Europe/Istanbul)
          </p>

          <p className="notice">
            Inventory verification confirms resource
            records only. It does not verify physical
            network diversity or approve maintenance.
          </p>
        </>
      )}
    </section>
  );
}