import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Bench } from 'tinybench';
import type { Decoder } from '../../src/lib/theora/decoder.ts';
import { decodeFrames, type readVideoFixture } from '../lib/video-fixtures.ts';

const WIDTH = 720;
const HEIGHT = 400;
const FRAME_COUNT = 60;
const INPUT_DIGEST = 'dcbe6f2ea404a52d4b2f6fc91f274874e69be1671a1097eb3dc19f28f7c6e40f';
const fixture = path.resolve('test/fixtures/trailer_400p.ogg');
export const TRAILER_WORKLOAD = {
    fixture: 'test/fixtures/trailer_400p.ogg',
    sha256: INPUT_DIGEST,
    width: WIDTH,
    height: HEIGHT,
    firstFrame: 0,
    frames: FRAME_COUNT,
    includes: 'Theora frame decoding, lazy Ogg page/packet reads, iterator/count overhead',
    excludes: 'File I/O, initial stream discovery, decoder/header initialization, RGB conversion'
} as const;
type FixtureReader = { readonly readVideoFixture: typeof readVideoFixture; };

function isFixtureReader(value: unknown): value is FixtureReader {
    return typeof value === 'object' && value !== null && Object.hasOwn(value, 'readVideoFixture') &&
        typeof Reflect.get(value, 'readVideoFixture') === 'function';
}

async function loadFixtureReader(directory: string): Promise<FixtureReader> {
    const file = path.join(directory, 'build/test/lib/video-fixtures.js');
    const reader: unknown = await import(pathToFileURL(file).href);
    assert.ok(isFixtureReader(reader), 'Baseline must export readVideoFixture.');
    return reader;
}

async function verifyFixture(directory: string): Promise<void> {
    const data = await readFile(path.join(directory, 'test/fixtures/trailer_400p.ogg'));
    assert.equal(createHash('sha256').update(data).digest('hex'), INPUT_DIGEST, 'Benchmark fixture changed.');
}

function registerDecodeTask(bench: Bench, name: string, reader: FixtureReader): void {
    let decoder: Decoder | null = null;
    let frames = 0;
    bench.add(name, function () {
        assert.ok(decoder !== null);
        if (name === 'candidate') {
            const extraFrames = decodeFrames(decoder).take(FRAME_COUNT).reduce(function (count) {
                return count + 1;
            }, 0);
            assert.equal(extraFrames, FRAME_COUNT);
        }
        frames = decodeFrames(decoder).take(FRAME_COUNT).reduce(function (count) {
            return count + 1;
        }, 0);
    }, {
        async: false,
        async beforeEach(): Promise<void> {
            decoder = await reader.readVideoFixture(fixture);
            assert.equal(decoder.width, WIDTH);
            assert.equal(decoder.height, HEIGHT);
            assert.equal(decoder.pixelFormat, 0);
        },
        afterEach(): void {
            assert.equal(frames, FRAME_COUNT, 'Each iteration must decode all 60 frames.');
        }
    });
}

export async function registerTrailerComparison(bench: Bench, baseline: string): Promise<void> {
    await Promise.all([ verifyFixture(process.cwd()), verifyFixture(baseline) ]);
    const baselineReader = await loadFixtureReader(baseline);
    registerDecodeTask(bench, 'baseline before', baselineReader);
    registerDecodeTask(bench, 'candidate', await loadFixtureReader(process.cwd()));
    registerDecodeTask(bench, 'baseline after', baselineReader);
}
