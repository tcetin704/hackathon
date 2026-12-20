import { Queue } from '@forge/events';
import { kvs } from '@forge/kvs';
import { getJiraAnalysisHistory, checkJiraAnalysisHistoryAccess } from './jira-analysis-history-resolver';
import { createRiskAuditService } from './risk-audit-service';

const queue = new Queue({ key: 'cw-risk-audit-queue' });
const service = createRiskAuditService(kvs, queue);

export async function queueJiraRiskAudit(req) {
  const history = await getJiraAnalysisHistory(req);
  if (!history.ok) return history;

  try {
    return await service.start(history.issueKey, history);
  } catch {
    return {
      ok: false,
      error: { code: 'AUDIT_QUEUE_ERROR', message: 'Audit submission could not be confirmed. Check latest audit status before retrying.' }
    };
  }
}

export async function getJiraRiskAudit(req) {
  const access = await checkJiraAnalysisHistoryAccess(req);
  if (!access.ok) return access;
  try {
    return await service.status(access.issueKey, req.payload?.auditId);
  } catch {
    return {
      ok: false,
      error: { code: 'AUDIT_STATUS_ERROR', message: 'Audit status is unavailable. Please retry.' }
    };
  }
}

// Forge Async Events v2 consumer; does not call Jira or act as a user.
export async function consumeRiskAudit(event) {
  await service.consume(event);
}
