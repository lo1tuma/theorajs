import assert from 'node:assert/strict';
import test from 'ava';
import * as fastCheck from 'fast-check';
import { createByteStream, type ByteStream } from '../../../../src/lib/stream/byteStream.ts';

type ByteOperation = { readonly kind: 'read' | 'skip'; readonly distance: number; };
type BufferModel = { readonly bytes: Uint8Array; readonly position: number; };

function isByteOperationValid(model: BufferModel, operation: ByteOperation): boolean {
    const { distance, kind } = operation;
    const nextPosition = model.position + distance;
    return Number.isSafeInteger(distance) && nextPosition >= 0 && nextPosition <= model.bytes.length &&
        (kind === 'skip' || distance >= 0);
}

function assertByteOperation(stream: ByteStream, model: BufferModel, operation: ByteOperation): number {
    const { distance, kind } = operation;
    const nextPosition = model.position + distance;
    if (!isByteOperationValid(model, operation)) {
        assert.throws(function () {
            if (kind === 'read') {
                stream.nextArray(distance);
                return;
            }
            stream.skip(distance);
        }, RangeError);
        return model.position;
    }
    if (kind === 'read') {
        assert.deepEqual(stream.nextArray(distance), model.bytes.slice(model.position, nextPosition));
    } else {
        stream.skip(distance);
    }
    return nextPosition;
}

const operations = fastCheck.array(
    fastCheck.record({
        kind: fastCheck.constantFrom('read', 'skip'),
        distance: fastCheck.oneof(
            fastCheck.integer({ min: -512, max: 512 }),
            fastCheck.constantFrom(
                Number.NaN,
                Number.POSITIVE_INFINITY,
                Number.NEGATIVE_INFINITY,
                0.5,
                Number.MAX_SAFE_INTEGER
            )
        )
    }),
    { maxLength: 64 }
);

test('seeded byte operations preserve exact ranges and reject invalid movement atomically', function (t) {
    t.notThrows(function () {
        fastCheck.assert(
            fastCheck.property(
                fastCheck.uint8Array({ maxLength: 256 }),
                operations,
                function (bytes, steps) {
                    const stream = createByteStream();
                    stream.setData(Uint8Array.from(bytes).buffer);
                    let position = 0;
                    for (const operation of steps) {
                        position = assertByteOperation(stream, { bytes, position }, operation);
                        assert.deepEqual(stream.nextArray(bytes.length - position), bytes.slice(position));
                        stream.skip(position - bytes.length);
                    }
                }
            ),
            { seed: 20_261_201, numRuns: 512 }
        );
    });
});

test('seeded 24-bit values match independent base-256 arithmetic', function (t) {
    t.notThrows(function () {
        fastCheck.assert(
            fastCheck.property(
                fastCheck.uint8Array({ minLength: 3, maxLength: 3 }),
                fastCheck.boolean(),
                function (bytes, littleEndian) {
                    const stream = createByteStream();
                    stream.setData(Uint8Array.from(bytes).buffer);
                    const ordered = littleEndian ? bytes.toReversed() : bytes;
                    const expected = ordered.reduce(function (value, byte) {
                        return value * 256 + byte;
                    }, 0);
                    assert.equal(stream.next24(littleEndian), expected);
                }
            ),
            { seed: 20_261_202, numRuns: 512 }
        );
    });
});
