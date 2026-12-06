import test from 'ava';
import { assessDecoding, type Latency } from '../benchmarks/decoding-policy.ts';

const baseline: Latency = { mean: 100, moe: 1, rme: 1, samplesCount: 21 };

test('accepts unchanged and faster decoding within stable controls', function (t) {
    t.is(assessDecoding(baseline, baseline, baseline).status, 'pass');
    t.is(assessDecoding(baseline, { ...baseline, mean: 80 }, baseline).status, 'pass');
});

test('rejects a slowdown beyond both confidence bounds and the practical allowance', function (t) {
    t.is(assessDecoding(baseline, { ...baseline, mean: 125 }, baseline).status, 'regression');
});

test('allows confidence overlap around the regression boundary', function (t) {
    t.is(assessDecoding(baseline, { ...baseline, mean: 112, moe: 2 }, baseline).status, 'pass');
    t.is(assessDecoding(baseline, { ...baseline, mean: 114, moe: 2 }, baseline).status, 'regression');
});

test('uses the slower baseline control when constructing the confidence envelope', function (t) {
    const after = { ...baseline, mean: 105 };
    t.is(assessDecoding(baseline, { ...baseline, mean: 116 }, after).status, 'pass');
    t.is(assessDecoding(after, { ...baseline, mean: 116 }, baseline).status, 'pass');
});

test('reports drifting controls as inconclusive even when the candidate is slow', function (t) {
    t.is(assessDecoding(baseline, { ...baseline, mean: 200 }, { ...baseline, mean: 106 }).status, 'inconclusive');
});

const unreliable = [
    { ...baseline, mean: 0 },
    { ...baseline, mean: Number.NaN },
    { ...baseline, moe: -1 },
    { ...baseline, moe: Number.POSITIVE_INFINITY },
    { ...baseline, rme: -1 },
    { ...baseline, rme: 6 },
    { ...baseline, samplesCount: 20 },
    { ...baseline, samplesCount: 21.5 }
];
for (const [ index, measurement ] of unreliable.entries()) {
    test(`rejects unreliable measurement ${index} in every task position`, function (t) {
        t.is(assessDecoding(measurement, baseline, baseline).status, 'inconclusive');
        t.is(assessDecoding(baseline, measurement, baseline).status, 'inconclusive');
        t.is(assessDecoding(baseline, baseline, measurement).status, 'inconclusive');
    });
}
