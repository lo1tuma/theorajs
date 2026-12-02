import test from 'ava';
import { openBrowser } from './browser-session.ts';

test('player draws every delivered frame before stopping and releases its timer', async function (t) {
    const { page, url, errors } = await openBrowser(t);
    await page.goto(url);
    await page.waitForFunction('window.report.stopped > 0', null, { timeout: 30_000 });
    const result: unknown = await page.evaluate('window.report');
    t.like(result, {
        received: 120,
        drawn: 120,
        width: 320,
        height: 240,
        eos: true,
        stopped: 1,
        stopDrawn: 120,
        stopTimers: 0,
        terminated: 1,
        errors: [],
        workerErrors: []
    });
    t.deepEqual(errors, []);
});

test('missing worker reports playback failure and terminates the worker', async function (t) {
    const { page, url, errors } = await openBrowser(t);
    await page.route('**/observed-worker.js', async function (route) {
        return route.abort();
    });
    await page.goto(url);
    await page.waitForFunction('window.report.terminated === 1');
    t.like(await page.evaluate('window.report'), { received: 0, drawn: 0, stopped: 0, terminated: 1 });
    t.is(await page.locator('#info').textContent(), 'Unable to load decoder worker.');
    t.deepEqual(errors, []);
});

test('player clears its drawing timer after a frame decoding failure', async function (t) {
    const { page, url, errors } = await openBrowser(t);
    await page.route('**/fixture.ogg', async function (route) {
        return route.fulfill({ status: 302, headers: { location: '/corrupt.ogv' } });
    });
    await page.goto(url);
    await page.waitForFunction('window.report.terminated === 1');
    t.like(await page.evaluate('window.report'), {
        width: 32,
        height: 32,
        received: 1,
        stopped: 0,
        terminated: 1,
        activeTimers: 0,
        errors: [ 'Unable to decode stream: invalid frame packet.' ],
        workerErrors: []
    });
    t.is(await page.locator('#info').textContent(), 'Unable to decode stream: invalid frame packet.');
    t.deepEqual(errors, []);
});

test('player releases the worker after a structured initialization failure', async function (t) {
    const { page, url, errors } = await openBrowser(t);
    await page.route('**/fixture.ogg', async function (route) {
        return route.fulfill({ status: 404 });
    });
    await page.goto(url);
    await page.waitForFunction('window.report.terminated === 1');
    t.like(await page.evaluate('window.report'), {
        received: 0,
        drawn: 0,
        stopped: 0,
        terminated: 1,
        errors: [ 'Unable to load video: 404' ],
        workerErrors: []
    });
    t.is(await page.locator('#info').textContent(), 'Unable to load video: 404');
    t.deepEqual(errors, []);
});
