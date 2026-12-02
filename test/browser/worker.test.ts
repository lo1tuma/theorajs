import test from 'ava';
import type { Page, Worker as PlaywrightWorker } from 'playwright';
import type { DecoderCommand } from '../../src/browser/messages/messages.ts';
import { openBrowser } from './browser-session.ts';

async function sendCommands(page: Page, commands: readonly DecoderCommand[]): Promise<void> {
    await page.evaluate(
        `for (const command of ${JSON.stringify(commands)}) window.decoderWorker.postMessage(command);`
    );
}

type WorkerSession = { readonly closed: Promise<PlaywrightWorker>; };

async function initializeWorker(page: Page, url: string, fixture: string | null): Promise<WorkerSession> {
    await page.goto(`${url}/worker.html`);
    const created = page.waitForEvent('worker', { timeout: 30_000 });
    await page.evaluate("new Worker('/observed-worker.js')");
    const worker = await created;
    if (fixture !== null) {
        await sendCommands(page, [ { type: 'command', command: 'init', url: fixture } ]);
        await page.waitForFunction('window.report.width > 0');
    }
    return { closed: worker.waitForEvent('close', { timeout: 30_000 }) };
}

test('worker transfers each frame buffer and closes after end of stream', async function (t) {
    const { page, url, errors } = await openBrowser(t);
    const { closed } = await initializeWorker(page, url, '/prediction.ogv');
    await sendCommands(page, [ { type: 'command', command: 'decode' } ]);
    await closed;
    await page.waitForFunction('window.report.closedActive === 0');
    t.like(await page.evaluate('window.report'), {
        received: 4,
        unique: 4,
        width: 32,
        height: 32,
        eos: true,
        lengths: [ 4096, 4096, 4096, 4096 ],
        transfers: [ 0, 0, 0, 0 ],
        errors: [],
        workerErrors: [],
        closedActive: 0
    });
    t.deepEqual(errors, []);
});

test('worker keeps one decode timer and pauses it before acknowledging pause', async function (t) {
    const { page, url, errors } = await openBrowser(t);
    const { closed } = await initializeWorker(page, url, '/fixture.ogg');
    await sendCommands(page, [
        { type: 'command', command: 'decode' },
        { type: 'command', command: 'decode' },
        { type: 'command', command: 'pause' }
    ]);
    await page.waitForFunction("window.report.commands.some(item => item.command === 'pause')");
    t.deepEqual(await page.evaluate('window.report.commands.slice(-3)'), [
        { type: 'observed-command', command: 'decode', active: 1 },
        { type: 'observed-command', command: 'decode', active: 1 },
        { type: 'observed-command', command: 'pause', active: 0 }
    ]);
    await sendCommands(page, [ { type: 'command', command: 'decode' } ]);
    await closed;
    await page.waitForFunction('window.report.closedActive === 0');
    t.like(await page.evaluate('window.report'), {
        received: 120,
        unique: 120,
        eos: true,
        closedActive: 0,
        errors: [],
        workerErrors: []
    });
    t.deepEqual(errors, []);
});

const failures: readonly [string, readonly DecoderCommand[], string][] = [
    [ 'unavailable video', [ { type: 'command', command: 'init', url: '/missing.ogv' } ], 'Unable to load video: 404' ],
    [ 'decode before initialization', [ { type: 'command', command: 'decode' } ], 'Decoder is not initialized.' ],
    [ 'unknown command', [ { type: 'command', command: 'unknown' } ], 'Unknown command' ]
];
for (const [ name, commands, message ] of failures) {
    test(`worker reports ${name} and closes`, async function (t) {
        const { page, url, errors } = await openBrowser(t);
        const { closed } = await initializeWorker(page, url, null);
        await sendCommands(page, commands);
        await closed;
        await page.waitForFunction('window.report.closedActive === 0');
        t.like(await page.evaluate('window.report'), {
            received: 0,
            eos: false,
            errors: [ message ],
            workerErrors: [],
            closedActive: 0
        });
        t.deepEqual(errors, []);
    });
}

test('worker reports a frame decoding failure and clears its timer before closing', async function (t) {
    const { page, url, errors } = await openBrowser(t);
    const { closed } = await initializeWorker(page, url, '/corrupt.ogv');
    await sendCommands(page, [ { type: 'command', command: 'decode' } ]);
    await closed;
    await page.waitForFunction('window.report.errors.length === 1');
    t.like(await page.evaluate('window.report'), {
        width: 32,
        height: 32,
        received: 1,
        eos: false,
        errors: [ 'Unable to decode stream: invalid frame packet.' ],
        workerErrors: [],
        closedActive: 0
    });
    t.deepEqual(errors, []);
});
