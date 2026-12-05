import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Bench } from 'tinybench';
import { TRAILER_WORKLOAD } from './trailer-workload.ts';
import {
    MAXIMUM_RELATIVE_ERROR,
    MAXIMUM_CONTROL_RATIO,
    REGRESSION_RATIO,
    type Assessment
} from './decoding-policy.ts';

export type Comparison = {
    readonly baselineRoot: string;
    readonly baselineRevision: string;
    readonly candidateRevision: string;
};
const output = path.resolve('target/benchmarks');
const JSON_INDENT = 2;

function describeEnvironment(): Record<string, unknown> {
    return {
        node: process.version,
        v8: process.versions.v8,
        platform: process.platform,
        architecture: process.arch,
        operatingSystem: os.release(),
        cpuModels: Array.from(
            new Set(
                os.cpus().map(function (cpu) {
                    return cpu.model;
                })
            )
        ),
        availableProcessors: os.availableParallelism()
    };
}

export async function retainMeasurements(bench: Bench, comparison: Comparison): Promise<void> {
    await mkdir(output, { recursive: true });
    const report = {
        baselineRevision: comparison.baselineRevision,
        candidateRevision: comparison.candidateRevision,
        environment: describeEnvironment(),
        workload: TRAILER_WORKLOAD,
        sampling: {
            warmupIterations: bench.warmupIterations,
            measuredIterations: bench.iterations,
            warmupMilliseconds: bench.warmupTime,
            measuredMilliseconds: bench.time,
            concurrency: bench.concurrency,
            unit: 'ms per 60 frames'
        },
        policy: {
            maximumRelativeErrorPercent: MAXIMUM_RELATIVE_ERROR,
            maximumControlRatio: MAXIMUM_CONTROL_RATIO,
            regressionRatio: REGRESSION_RATIO
        },
        tasks: bench.tasks.map(function (task) {
            return { name: task.name, result: task.result };
        })
    };
    await writeFile(path.join(output, 'decoding.json'), JSON.stringify(report, null, JSON_INDENT));
}

export async function retainAssessment(assessment: Assessment): Promise<void> {
    await writeFile(path.join(output, 'assessment.json'), JSON.stringify(assessment, null, JSON_INDENT));
    process.stdout.write(`${JSON.stringify(assessment)}\n`);
}
