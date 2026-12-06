import assert from 'node:assert/strict';
import path from 'node:path';
import { Bench, type Statistics, type Task } from 'tinybench';
import { registerTrailerComparison } from './trailer-workload.ts';
import { assessDecoding, MINIMUM_SAMPLES, type Assessment } from './decoding-policy.ts';
import { retainMeasurements, retainAssessment, type Comparison } from './decoding-report.ts';

const WARMUP_ITERATIONS = 4;
const MAXIMUM_RUN_MILLISECONDS = 600_000;
const INCONCLUSIVE_EXIT_CODE = 2;
const EXIT_CODES = { pass: 0, regression: 1, inconclusive: INCONCLUSIVE_EXIT_CODE };

function requireLatency(task: Task): Statistics {
    const { result } = task;
    if (result.state === 'errored') {
        throw result.error;
    }
    assert.equal(result.state, 'completed', `Benchmark task ${task.name} did not complete.`);
    return result.latency;
}

function assessResults(tasks: readonly Task[]): Assessment {
    const [ before, candidate, after ] = tasks.map(requireLatency);
    assert.ok(before !== undefined);
    assert.ok(candidate !== undefined);
    assert.ok(after !== undefined);
    return assessDecoding(before, candidate, after);
}

async function runComparison(comparison: Comparison): Promise<void> {
    const bench = new Bench({
        name: 'trailer frame decoding',
        concurrency: null,
        time: 0,
        iterations: MINIMUM_SAMPLES,
        warmup: true,
        warmupTime: 0,
        warmupIterations: WARMUP_ITERATIONS,
        retainSamples: true,
        signal: AbortSignal.timeout(MAXIMUM_RUN_MILLISECONDS)
    });
    await registerTrailerComparison(bench, comparison.baselineRoot);
    await bench.run();
    await retainMeasurements(bench, comparison);
    const assessment = assessResults(bench.tasks);
    await retainAssessment(assessment);
    process.exitCode = EXIT_CODES[assessment.status];
}

function readComparison(args: readonly string[]): Comparison {
    const [ baselineRoot, baselineRevision, candidateRevision ] = args;
    assert.ok(baselineRoot !== undefined && baselineRoot !== '', 'Provide a built baseline checkout.');
    assert.ok(baselineRevision !== undefined && /^[a-f0-9]{40}$/u.test(baselineRevision), 'Provide its commit SHA.');
    assert.ok(
        candidateRevision !== undefined && /^[a-f0-9]{40}$/u.test(candidateRevision),
        'Provide the candidate SHA.'
    );
    return { baselineRoot: path.resolve(baselineRoot), baselineRevision, candidateRevision };
}

const EXECUTABLE_ARGUMENTS = 2;
await runComparison(readComparison(process.argv.slice(EXECUTABLE_ARGUMENTS)));
