# Trailer decoding measurement

`npm run test:bench -- <built-baseline-checkout> <baseline-sha> <candidate-sha>`
compares the first 60 frames of `test/fixtures/trailer_400p.ogg` with the base
revision in the same Node process. The fixture SHA-256, frame range, geometry,
revisions, Node/V8 versions, CPU models, OS and available processors accompany
the native Tinybench results in `target/benchmarks/decoding.json`.

Each operation creates a fresh decoder before timing. The measured work is
frame decoding, lazy Ogg page/packet reads, and frame iteration/counting.
File I/O, initial stream discovery, header initialization and RGB conversion
are outside timing. Every warmup and measured iteration must yield all 60
frames at 720x400 in 4:2:0 format. The bounded prefix makes repeated sampling practical. Full-clip timing remains
an additional workload to establish.

Tinybench runs baseline, candidate, then the unchanged baseline again, serially.
Each task has four warmup iterations and 21 measured iterations, retaining all
samples. Latencies are milliseconds per 60 frames; native throughput is operations
per second. The three tasks share the fixture, runtime and measurement strategy.
CI builds the base checkout with the candidate's locked compiler and dependencies.

The initial policy requires relative margin of error at most 5% for every task
and baseline means within 5%. An unstable run is **inconclusive** (exit 2), not a
claimed code regression. A regression (exit 1) requires the candidate's lower
95% confidence bound to exceed the larger baseline upper bound by more than 10%.
Otherwise the result passes (exit 0). The additional 10% is a practical allowance,
not a statistical confidence level. Small changes remain visible in raw results
without being classified as regressions. `assessment.json` records the decision.

The first unchanged-code CI trial used two warmups and seven samples. Its
baseline controls differed by 1.3%, but candidate relative error reached 6.14%.
Four warmups and 21 samples improve precision without relaxing the 5% cap.
The local calibration also rejected substantial host drift; it does not establish
a stable reference. The required `Node checks` job retains
both reports for seven days, including inconclusive runs. A noisy result requires
re-establishing stable measurement conditions, not raising the allowance.

For a local self-comparison, use the same built checkout and revision in both
positions. Historical comparisons require a separately built baseline checkout;
CI prepares it automatically. Do not compare reports from different machines or
runtimes as though they shared an absolute timing budget.

The RGB conversion workload remains available through
`npm run test:bench:conversion` with its existing budget. It still needs its own
measured policy. End-to-end, memory/allocation and browser-worker workloads remain
separate follow-up measurements. No decoder optimization is part of this change.
