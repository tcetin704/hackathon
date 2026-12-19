import {
  buildGraphAnalysisInput,
  GraphBuildError
} from './engine/graph';

import type {
  GraphMaintenanceInput
} from './engine/graph';

import {
  analyzeMaintenance,
  validateInput,
  AnalysisError
} from './engine/index';

import type {
  AnalyzeInput,
  AnalyzeResult
} from './shared/types';

type GraphAnalysisResponse =
  | {
      ok: true;
      input: AnalyzeInput;
      result: AnalyzeResult;
    }
  | {
      ok: false;
      error: {
        code: string;
        message: string;
      };
    };

export function runGraphAnalysis(
  { payload }: { payload?: { graph?: unknown } }
): GraphAnalysisResponse {
  try {
    const graph = payload?.graph;

    if (!graph || typeof graph !== 'object' || Array.isArray(graph)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Graph input is required.'
        }
      };
    }

    const input = buildGraphAnalysisInput(
      graph as GraphMaintenanceInput
    );

    validateInput(input);

    return {
      ok: true,
      input,
      result: analyzeMaintenance(input)
    };
  } catch (error) {
    if (
      error instanceof GraphBuildError ||
      error instanceof AnalysisError
    ) {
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
        message: 'Graph analysis unavailable.'
      }
    };
  }
}