import {
  analyzeMaintenance,
  validateInput,
  AnalysisError
} from './engine/index';

import {
  optimizeMaintenanceSchedule,
  ScheduleError
} from './engine/scheduler';

import type { AnalyzeInput } from './shared/types';

import multiShiftInput from './engine/fixtures/multi-shift-input.json';

type SchedulerResponse =
  | {
      ok: true;
      input: AnalyzeInput;
      initial: ReturnType<typeof analyzeMaintenance>;
      optimized: ReturnType<typeof optimizeMaintenanceSchedule>;
    }
  | {
      ok: false;
      error: {
        code: string;
        message: string;
      };
    };

export function runScheduleOptimization(): SchedulerResponse {
  try {
    const input: unknown = multiShiftInput;

    validateInput(input);

    return {
      ok: true,
      input,
      initial: analyzeMaintenance(input),
      optimized: optimizeMaintenanceSchedule(
        input,
        analyzeMaintenance,
        {
          maxMovedJobs: 2,
          maxCandidates: 3000,
          objective: 'MIN_TOTAL_DELAY'
        }
      )
    };
  } catch (error) {
    if (
      error instanceof AnalysisError ||
      error instanceof ScheduleError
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
        message: 'Schedule optimization unavailable.'
      }
    };
  }
}