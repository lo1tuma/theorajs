import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import test, { type ExecutionContext } from 'ava';
import { PNG } from 'pngjs';
import { readPng } from '../lib/image-artifacts.ts';
import { openBrowser } from './browser-session.ts';
import { VISUAL_FRAME_INDEX } from './browser-document.ts';
import { retainCaptureImages } from './canvas-comparison.ts';

const EXPECTED_BROWSER_VERSION = '158.0.8127.18';
const reference = `test/reference-pictures/trailer_400p/frame_${VISUAL_FRAME_INDEX}.png`;
const directory = path.resolve('target/browser-visual/trailer-frame-30');

type CanvasCapture = {
    readonly browserVersion: string;
    readonly image: PNG;
    readonly identity: unknown;
    readonly errors: readonly string[];
};

async function captureSelectedFrame(context: ExecutionContext): Promise<CanvasCapture> {
    const { page, url, errors, browserVersion } = await openBrowser(context);
    context.is(browserVersion, EXPECTED_BROWSER_VERSION);
    await page.goto(`${url}/visual.html`);
    await page.waitForFunction(`window.report.captureReady === ${VISUAL_FRAME_INDEX}`, null, { timeout: 60_000 });
    const identity: unknown = await page.evaluate(`({
        frameIndex: report.captureReady, drawn: report.drawn, activeTimers: report.activeTimers,
        terminated: report.terminated, errors: report.errors, workerErrors: report.workerErrors,
        viewport: { width: innerWidth, height: innerHeight }, deviceScaleFactor: devicePixelRatio,
        width: document.querySelector('canvas').width, height: document.querySelector('canvas').height
    })`);
    const screenshot = await page.locator('canvas').screenshot({ animations: 'disabled', caret: 'hide', scale: 'css' });
    context.log(JSON.stringify({ browserVersion, reference, identity }));
    return { browserVersion, image: PNG.sync.read(screenshot), identity, errors };
}

function digestImage(image: PNG): string {
    return createHash('sha256').update(image.data).digest('hex');
}

async function retainCapture(capture: CanvasCapture, expected: PNG): Promise<void> {
    await retainCaptureImages({ expected, actual: capture.image, directory });
    const identity = {
        browserVersion: capture.browserVersion,
        expectedBrowserVersion: EXPECTED_BROWSER_VERSION,
        platform: process.platform,
        architecture: process.arch,
        fixture: 'test/fixtures/trailer_400p.ogg',
        reference,
        observed: capture.identity,
        expectedRGBA: digestImage(expected),
        actualRGBA: digestImage(capture.image)
    };
    await writeFile(path.join(directory, 'capture.json'), JSON.stringify(identity, null, 2));
}

test('canvas frame 30 matches the independent trailer reference exactly', async function (t) {
    const capture = await captureSelectedFrame(t);
    const expected = await readPng(reference);
    await retainCapture(capture, expected);
    t.like(capture.identity, {
        frameIndex: 30,
        drawn: 31,
        activeTimers: 0,
        terminated: 1,
        errors: [],
        workerErrors: [],
        viewport: { width: 1280, height: 720 },
        deviceScaleFactor: 1,
        width: 720,
        height: 400
    });
    t.deepEqual({ width: capture.image.width, height: capture.image.height }, { width: 720, height: 400 });
    t.true(capture.image.data.equals(expected.data), 'Canvas RGBA must match the independent frame without tolerance.');
    t.deepEqual(capture.errors, []);
});
