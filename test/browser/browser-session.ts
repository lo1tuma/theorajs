import { createServer, type ServerResponse } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createFireAndForgetInvoker } from '@enormora/fire-and-forget';
import { chromium, type BrowserContext, type Page } from 'playwright';
import type { ExecutionContext } from 'ava';
import { playerDocument, workerDocument, workerObserver, visualDocument } from './browser-document.ts';

const OGG_SEGMENT_COUNT_OFFSET = 26;
const OGG_PAGE_HEADER_LENGTH = 27;
const HTTP_NOT_FOUND = 404;
const root = path.resolve(import.meta.dirname, '../../..');
const files = new Map([
    [ '/player.js', 'build/assets/player.js' ],
    [ '/worker.js', 'build/assets/worker.js' ],
    [ '/fixture.ogg', 'test/fixtures/320x240.ogg' ],
    [ '/trailer.ogg', 'test/fixtures/trailer_400p.ogg' ],
    [ '/prediction.ogv', 'test/fixtures/prediction.ogv' ]
]);

async function corruptFrame(): Promise<Buffer> {
    const bytes = await readFile(path.join(root, 'test/fixtures/prediction.ogv'));
    const pageStart = bytes.lastIndexOf(Buffer.from('OggS'));
    const segmentCount = bytes.readUInt8(pageStart + OGG_SEGMENT_COUNT_OFFSET);
    bytes[pageStart + OGG_PAGE_HEADER_LENGTH + segmentCount] = 128;
    return bytes;
}

const documents = new Map([
    [ '/', playerDocument ],
    [ '/visual.html', visualDocument ],
    [ '/worker.html', workerDocument ],
    [ '/observed-worker.js', workerObserver ]
]);

async function serveFile(url: string, response: ServerResponse): Promise<void> {
    const file = files.get(url);
    if (file === undefined) {
        response.writeHead(HTTP_NOT_FOUND).end();
        return;
    }
    response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'video/ogg');
    response.end(await readFile(path.join(root, file)));
}

async function serveResource(url: string, response: ServerResponse): Promise<void> {
    const document = documents.get(url);
    if (document !== undefined) {
        response.setHeader('Content-Type', url.endsWith('.js') ? 'text/javascript' : 'text/html');
        response.end(document);
        return;
    }
    if (url === '/corrupt.ogv') {
        response.end(await corruptFrame());
        return;
    }
    await serveFile(url, response);
}

async function serveDemo(context: ExecutionContext): Promise<string> {
    const invoker = createFireAndForgetInvoker({
        reportError(error) {
            context.log(String(error));
        }
    });
    const server = createServer(function (request, response) {
        invoker.fireAndForget(async function () {
            return serveResource(request.url ?? '', response);
        });
    });
    await new Promise<void>(function (resolve) {
        server.listen(0, '127.0.0.1', resolve);
    });
    context.teardown(function () {
        server.closeAllConnections();
        server.close();
    });
    const address = server.address();
    if (address === null || typeof address === 'string') {
        throw new Error('Unable to listen for browser requests.');
    }
    return `http://127.0.0.1:${address.port}`;
}

async function retainFailure(testContext: ExecutionContext, context: BrowserContext): Promise<void> {
    if (testContext.passed) {
        await context.tracing.stop();
        return;
    }
    const directory = path.join(root, 'target/browser-failures', encodeURIComponent(testContext.title));
    await mkdir(directory, { recursive: true });
    await context.tracing.stop({ path: path.join(directory, 'trace.zip') });
}

type BrowserSession = {
    readonly page: Page;
    readonly url: string;
    readonly errors: readonly string[];
    readonly browserVersion: string;
};

function observePage(page: Page, url: string, browserVersion: string): BrowserSession {
    const errors: string[] = [];
    page.on('pageerror', function (error) {
        errors.push(error.message);
    });
    return { page, url, errors, browserVersion };
}

export async function openBrowser(testContext: ExecutionContext): Promise<BrowserSession> {
    const url = await serveDemo(testContext);
    const browser = await chromium.launch({ args: [ '--force-color-profile=srgb' ] });
    const context = await browser.newContext({
        viewport: { width: 1280, height: 720 },
        deviceScaleFactor: 1,
        colorScheme: 'light',
        reducedMotion: 'reduce'
    });
    await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
    testContext.teardown(async function () {
        try {
            await retainFailure(testContext, context);
        } finally {
            await browser.close();
        }
    });
    testContext.log(browser.version());
    const page = await context.newPage();
    return observePage(page, url, browser.version());
}
