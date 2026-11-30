import test from 'ava';
import { readPage } from '../../../../src/lib/ogg/page.ts';
import { createByteStream } from '../../../../src/lib/stream/byteStream.ts';

function createPageBytes(): Uint8Array<ArrayBuffer> {
    const bytes = new Uint8Array(33);
    const encoder = new TextEncoder();
    bytes.set(encoder.encode('OggS'));
    bytes.set([ 3, 0, 2, 1, 42, 43, 44 ], 26);
    return bytes;
}

for (let length = 0; length < 33; length += 1) {
    test(`rejects an Ogg page truncated to ${length} bytes`, function (t) {
        const stream = createByteStream();
        stream.setData(createPageBytes().slice(0, length).buffer);
        t.throws(function () {
            return readPage(stream);
        }, { instanceOf: RangeError });
    });
}

test('reads zero-length and populated Ogg segments at the exact input boundary', function (t) {
    const stream = createByteStream();
    stream.setData(createPageBytes().buffer);
    const page = readPage(stream);
    t.is(page.bodyLength, 3);
    t.deepEqual(
        page.segments.map(function (segment) {
            return Array.from(segment);
        }),
        [ [], [ 42, 43 ], [ 44 ] ]
    );
});
