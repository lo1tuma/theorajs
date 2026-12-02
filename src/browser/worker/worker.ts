import { createFireAndForgetInvoker } from '@enormora/fire-and-forget';
import { match } from 'ts-pattern';
import { createDecoder } from '../../lib/theora/decoder.ts';
import { createTransportStream } from '../../lib/ogg/transportStream.ts';
import type { LogicalStream } from '../../lib/ogg/logicalStream.ts';
import { createByteStream, type ByteStream } from '../../lib/stream/byteStream.ts';
import { isTheora } from '../../lib/theora/headers/protocol.ts';
import { createRGBRenderer, type RGBRenderer } from '../../lib/player/rgbRenderer.ts';
import { readDecoderCommand, type DecoderCommand, type WorkerReply } from '../messages/messages.ts';

function reportFailure(error: unknown): void {
    const message = error instanceof Error ? error.message : 'Unable to decode video.';
    const reply: WorkerReply = { type: 'error', message };
    postMessage(reply);
    close();
}

async function loadVideo(url: string): Promise<ByteStream> {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Unable to load video: ${response.status}`);
    }
    const stream = createByteStream();
    stream.setData(await response.arrayBuffer());
    return stream;
}

function hasTheoraPacket(stream: LogicalStream): boolean {
    const packet = stream.getFirstPacket();
    return packet !== false && isTheora(packet);
}

async function initialize(url: string): Promise<RGBRenderer> {
    const input = await loadVideo(url);
    const stream = createTransportStream(input).findLogicalStreams().find(hasTheoraPacket);
    if (stream === undefined) {
        throw new Error('Invalid input file.');
    }
    const decoder = createDecoder(stream);
    const renderer = createRGBRenderer(decoder, { withAlphaChannel: true });
    const data = { width: decoder.width, height: decoder.height, framerate: decoder.framerate };
    const reply: WorkerReply = { type: 'success', data };
    postMessage(reply);
    return renderer;
}

function sendFrame(frame: Uint8Array<ArrayBuffer>): void {
    const reply: WorkerReply = { type: 'data', frame: frame.buffer };
    postMessage(reply, [ frame.buffer ]);
}

function complete(): void {
    const reply: WorkerReply = { type: 'eos' };
    postMessage(reply);
    close();
}

function createWorkerSession(): (command: DecoderCommand) => void {
    let timer: number | null = null;
    let renderer: RGBRenderer | null = null;
    function pause(): void {
        if (timer !== null) {
            clearInterval(timer);
            timer = null;
        }
    }
    const invoker = createFireAndForgetInvoker({
        reportError(error): void {
            pause();
            reportFailure(error);
        }
    });
    function deliverFrame(active: RGBRenderer): void {
        const frame = active.nextRGBFrame();
        if (frame === false) {
            pause();
            complete();
        } else {
            sendFrame(frame);
        }
    }

    function decode(): void {
        const active = renderer;
        if (active === null) {
            throw new Error('Decoder is not initialized.');
        }
        if (timer === null) {
            timer = setInterval(function () {
                invoker.fireAndForget(async function () {
                    deliverFrame(active);
                });
            }, 1);
        }
    }

    return function (command: DecoderCommand): void {
        invoker.fireAndForget(async function () {
            return match(command)
                .with({ command: 'init' }, async function ({ url }) {
                    renderer = await initialize(url);
                })
                .with({ command: 'decode' }, decode)
                .with({ command: 'pause' }, pause)
                .with({ command: 'unknown' }, function () {
                    throw new Error('Unknown command');
                })
                .exhaustive();
        });
    };
}

const receive = createWorkerSession();
addEventListener('message', function (messageEvent: MessageEvent<unknown>): void {
    const command = readDecoderCommand(messageEvent.data);
    if (command !== null) {
        receive(command);
    }
});
