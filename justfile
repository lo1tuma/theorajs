export PATH := './node_modules/.bin:' + env_var('PATH')

default:
    @just --list

compile *OPTIONS:
    tsc --build {{OPTIONS}}

build: compile
    rspack build

copy-fixtures:
    node --input-type=module -e "import { cp } from 'node:fs/promises'; await cp('test/fixtures', 'build/test/fixtures', { recursive: true });"

_test-setup: compile copy-fixtures

_forced-test-setup: (compile '--force') copy-fixtures

install-browser *OPTIONS:
    playwright install chromium {{OPTIONS}}

eslint:
    eslint src 'test/**/*.ts' eslint.config.js dependency-cruiser.config.js rspack.config.js overkill.config.js package.json tsconfig.json tsconfig.base.json README.md coverage.json stryker.byte-stream.json knip.json --max-warnings 0

lint-dependencies:
    depcruise --config dependency-cruiser.config.js src test eslint.config.js rspack.config.js overkill.config.js dependency-cruiser.config.js

lint-unused-dependencies:
    knip --dependencies --treat-config-hints-as-errors
    knip --dependencies --production --treat-config-hints-as-errors

lint: eslint lint-dependencies lint-unused-dependencies

test-unit: _test-setup
    ava 'build/test/unit/**/*.test.js'

test-reference: _test-setup
    overkill run --profile reference

test-integration: _test-setup
    ava 'build/test/integration/**/*.test.js' '!build/test/integration/theora/reference.test.js' --timeout=10m

test: test-unit test-reference test-integration

test-artifacts: build copy-fixtures
    ava 'build/test/artifacts/**/*.test.js' --timeout=2m

test-browser: build
    ava 'build/test/browser/**/*.test.js' --timeout=2m

_test-coverage-corpus: test-unit test-reference

test-coverage: _forced-test-setup
    c8 --config coverage.json just _test-coverage-corpus
    c8 check-coverage --config coverage.json --include src/lib/stream/byteStream.ts --include build/src/lib/stream/byteStream.js --100 --per-file

test-mutation: (compile '--force')
    stryker run stryker.byte-stream.json

test-bench: _test-setup
    ava 'build/test/benchmarks/**/*.bench.js' --verbose --timeout=10m

test-bench-conversion: _test-setup
    ava build/test/benchmarks/yCbCrToRgb.bench.js --verbose --timeout=10m

test-bench-decode *OPTIONS: _test-setup
    node build/test/benchmarks/decode-trailer.js {{OPTIONS}}

verify-lfs:
    git lfs fsck --objects --pointers
    git lfs ls-files --json | node test/scripts/verify-lfs.ts
