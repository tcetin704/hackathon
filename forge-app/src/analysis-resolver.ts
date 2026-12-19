import {
  analyzeMaintenance,
  validateInput,
  AnalysisError
} from './engine/index';

import type { AnalyzeResponse } from './shared/types';

export function runMaintenanceAnalysis(
  { payload }: { payload?: { input?: unknown } }
): AnalyzeResponse {
  try {
    const input: unknown = payload?.input;

    validateInput(input);

    return {
      ok: true,
      result: analyzeMaintenance(input)
    };
  } catch (error) {
    if (error instanceof AnalysisError) {
      return {
        ok: false,
        error: {
          code: error.code,
          message: error.message
        }
      };
    }

    return {
      ok: false,
      error: {
        code: 'INTEGRATION_ERROR',
        message: 'Analysis unavailable'
      }
    };
  }
}