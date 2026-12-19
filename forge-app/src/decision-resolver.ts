import {
  analyzeMaintenance,
  validateInput,
  AnalysisError
} from './engine/index';

import {
  evaluateVerificationDecision
} from './engine/decision';

type DecisionResponse =
  | {
      ok: true;
      report: ReturnType<typeof evaluateVerificationDecision>;
    }
  | {
      ok: false;
      error: {
        code: string;
        message: string;
      };
    };

export function runVerificationDecision(
  { payload }: { payload?: { input?: unknown } }
): DecisionResponse {
  try {
    const input: unknown = payload?.input;

    validateInput(input);

    return {
      ok: true,
      report: evaluateVerificationDecision(
        input,
        analyzeMaintenance
      )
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
        message: 'Verification decision unavailable.'
      }
    };
  }
}