import type { Statistics } from 'tinybench';

export const MINIMUM_SAMPLES = 21;
export const MAXIMUM_RELATIVE_ERROR = 5;
export const MAXIMUM_CONTROL_RATIO = 1.05;
export const REGRESSION_RATIO = 1.1;

export type Latency = Readonly<Pick<Statistics, 'mean' | 'moe' | 'rme' | 'samplesCount'>>;
export type Assessment = { readonly status: 'inconclusive' | 'pass' | 'regression'; readonly reason: string; };

function isLatencyValid(latency: Latency): boolean {
    return [ latency.mean, latency.moe, latency.rme ].every(Number.isFinite) &&
        latency.mean > 0 && latency.moe >= 0 && latency.rme >= 0;
}

function isMeasurementReliable(latency: Latency): boolean {
    return isLatencyValid(latency) && Number.isSafeInteger(latency.samplesCount) &&
        latency.samplesCount >= MINIMUM_SAMPLES && latency.rme <= MAXIMUM_RELATIVE_ERROR;
}

export function assessDecoding(before: Latency, candidate: Latency, after: Latency): Assessment {
    if (![ before, candidate, after ].every(isMeasurementReliable)) {
        return {
            status: 'inconclusive',
            reason: `Require at least ${MINIMUM_SAMPLES} valid samples per task and relative error at most 5%.`
        };
    }
    if (Math.max(before.mean, after.mean) > Math.min(before.mean, after.mean) * MAXIMUM_CONTROL_RATIO) {
        return { status: 'inconclusive', reason: 'Unchanged baseline controls drifted by more than 5%.' };
    }
    const baselineUpper = Math.max(before.mean + before.moe, after.mean + after.moe);
    if (candidate.mean - candidate.moe > baselineUpper * REGRESSION_RATIO) {
        return {
            status: 'regression',
            reason: 'Candidate lower confidence bound exceeds baseline upper bound by 10%.'
        };
    }
    return { status: 'pass', reason: 'No regression beyond the confidence envelope and 10% practical allowance.' };
}
