import api, { route } from '@forge/api';
import { analyzeJiraMaintenance } from './jira-maintenance-resolver';

const SCHEMA_ID = 16;
const OBJECT_TYPE_ID = 147;

export async function loadCutWitnessInventory() {
  const workspaceResponse = await api
    .asUser()
    .requestJira(
      route`/rest/servicedeskapi/assets/workspace`,
      {
        headers: {
          Accept: 'application/json'
        }
      }
    );

  if (!workspaceResponse.ok) {
    throw new Error(
      `Assets workspace unavailable (${workspaceResponse.status}).`
    );
  }

  const workspaceData = await workspaceResponse.json();

  if (
    !Array.isArray(workspaceData.values) ||
    workspaceData.values.length !== 1 ||
    workspaceData.isLastPage !== true
  ) {
    throw new Error(
      'Expected exactly one Assets workspace.'
    );
  }

  const workspaceId = workspaceData.values[0].workspaceId;

  if (!workspaceId) {
    throw new Error('Assets workspace ID is missing.');
  }

  const aql =
    `objectSchemaId = ${SCHEMA_ID} AND objectTypeId = ${OBJECT_TYPE_ID}`;

  const assetsResponse = await api
    .asUser()
    .requestJira(
      route`/jsm/assets/workspace/${workspaceId}/v1/object/aql?startAt=0&maxResults=50&includeAttributes=false`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          qlQuery: aql
        })
      }
    );

  if (!assetsResponse.ok) {
    throw new Error(
      `Assets query failed (${assetsResponse.status}).`
    );
  }

  const assetsData = await assetsResponse.json();

  if (!Array.isArray(assetsData.values)) {
    throw new Error('Invalid Assets response.');
  }

  const complete =
    assetsData.isLast === true ||
    assetsData.isLast === 'true' ||
    (
      Number.isInteger(assetsData.total) &&
      assetsData.total === assetsData.values.length
    );

  if (!complete) {
    throw new Error(
      'Assets inventory response is incomplete.'
    );
  }

  const resources = assetsData.values.map((asset) => {
    if (
      typeof asset.label !== 'string' ||
      typeof asset.objectKey !== 'string' ||
      !asset.objectKey.startsWith('CWNET-') ||
      String(asset.objectType?.id) !== String(OBJECT_TYPE_ID)
    ) {
      throw new Error('Unexpected Assets object.');
    }

    return {
      objectId: String(asset.id),
      objectKey: asset.objectKey,
      resourceId: asset.label,
      updated: asset.updated ?? null
    };
  });

  return {
    source: 'JIRA_ASSETS',
    schemaId: SCHEMA_ID,
    objectTypeId: OBJECT_TYPE_ID,
    checkedAt: new Date().toISOString(),
    resources
  };
}

export async function verifyJiraMaintenanceAssets(req) {
  try {
    const analysis = await analyzeJiraMaintenance(req);

    if (!analysis.ok) {
      return analysis;
    }

    if (
      req.payload?.analysisFingerprint !==
      analysis.analysisFingerprint
    ) {
      return {
        ok: false,
        error: {
          code: 'STALE_ANALYSIS',
          message: 'Maintenance data changed. Run the analysis again.'
        }
      };
    }

    const inventory = await loadCutWitnessInventory();

    const checks = analysis.jiraJobs.flatMap((job) =>
      [...new Set(job.affectedResourceIds)].map((resourceId) => {
        const matches = inventory.resources.filter(
          (asset) => asset.resourceId === resourceId
        );

        return {
          issueKey: job.issueKey,
          jobId: job.id,
          resourceId,
          status:
            matches.length === 1
              ? 'MATCHED'
              : matches.length === 0
                ? 'MISSING'
                : 'AMBIGUOUS',
          assets: matches
        };
      })
    );

    const matchedCount = checks.filter(
      (check) => check.status === 'MATCHED'
    ).length;

    return {
      ok: true,
      source: 'JIRA_ASSETS',
      analysisFingerprint: analysis.analysisFingerprint,
      status:
        checks.length > 0 && matchedCount === checks.length
          ? 'MATCHED'
          : 'ISSUES_FOUND',
      checkedAt: inventory.checkedAt,
      schemaId: inventory.schemaId,
      matchedCount,
      totalCount: checks.length,
      checks
    };
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'ASSETS_INTEGRATION_ERROR',
        message: error.message || 'Unable to verify Assets inventory.'
      }
    };
  }
}