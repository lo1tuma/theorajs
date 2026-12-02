import test from 'ava';
import { createByteStream, type ByteStream } from '../../../../src/lib/stream/byteStream.ts';

type ReadOperation = {
    readonly name: string;
    readonly width: number;
    readonly read: (stream: ByteStream) => unknown;
};

const reads: readonly ReadOperation[] = [
    {
        name: 'byte',
        width: 1,
        read(stream) {
            return stream.next8();
        }
    },
    {
        name: 'big endian short',
        width: 2,
        read(stream) {
            return stream.next16(false);
        }
    },
    {
        name: 'little endian short',
        width: 2,
        read(stream) {
            return stream.next16(true);
        }
    },
    {
        name: 'big endian 24-bit',
        width: 3,
        read(stream) {
            return stream.next24(false);
        }
    },
    {
        name: 'little endian 24-bit',
        width: 3,
        read(stream) {
            return stream.next24(true);
        }
    },
    {
        name: 'big endian integer',
        width: 4,
        read(stream) {
            return stream.next32(false);
        }
    },
    {
        name: 'little endian integer',
        width: 4,
        read(stream) {
            return stream.next32(true);
        }
    },
    {
        name: 'big endian granule',
        width: 8,
        read(stream) {
            return stream.next64(false);
        }
    },
    {
        name: 'little endian granule',
        width: 8,
        read(stream) {
            return stream.next64(true);
        }
    },
    {
        name: 'array',
        width: 4,
        read(stream) {
            return stream.nextArray(4);
        }
    }
];

for (const operation of reads) {
    for (let length = 0; length < operation.width; length += 1) {
        test(`rejects truncated ${operation.name} with ${length} bytes without consuming input`, function (t) {
            const bytes = new Uint8Array(length);
            bytes.fill(42);
            const stream = createByteStream();
            stream.setData(bytes.buffer);
            t.throws(function () {
                return operation.read(stream);
            }, { instanceOf: RangeError });
            t.deepEqual(stream.nextArray(length), bytes);
        });
    }
}

for (
    const length of [
        -1,
        -0.5,
        0.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        Number.MAX_SAFE_INTEGER,
        Number.MAX_VALUE
    ]
) {
    test(`rejects invalid array length ${length} without consuming input`, function (t) {
        const stream = createByteStream();
        stream.setData(Uint8Array.of(42, 43).buffer);
        t.throws(function () {
            return stream.nextArray(length);
        }, { instanceOf: RangeError, message: 'Byte stream read is outside the input.' });
        t.is(stream.next8(), 42);
    });
}

for (
    const distance of [
        -2,
        2,
        -0.5,
        0.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        Number.MAX_SAFE_INTEGER,
        Number.MIN_SAFE_INTEGER
    ]
) {
    test(`rejects invalid skip ${distance} without moving the cursor`, function (t) {
        const stream = createByteStream();
        stream.setData(Uint8Array.of(41, 42).buffer);
        stream.skip(1);
        t.throws(function () {
            stream.skip(distance);
        }, { instanceOf: RangeError, message: 'Byte stream skip is outside the input.' });
        t.is(stream.next8(), 42);
    });
}

test('supports backward skips and zero-length operations at both endpoints', function (t) {
    const stream = createByteStream();
    stream.setData(Uint8Array.of(42).buffer);
    stream.skip(1);
    t.deepEqual(stream.nextArray(0), new Uint8Array(0));
    stream.skip(0);
    stream.skip(-1);
    t.deepEqual(stream.nextArray(0), new Uint8Array(0));
    t.is(stream.next8(), 42);
});

test('returns an exact borrowed view of the requested range', function (t) {
    const bytes = new Uint8Array([ 41, 42, 43 ]);
    const stream = createByteStream();
    stream.setData(bytes.buffer);
    stream.skip(1);
    const view = stream.nextArray(1);
    bytes.set([ 99 ], 1);
    t.is(view.buffer, bytes.buffer);
    t.is(view.byteOffset, 1);
    t.deepEqual(view, new Uint8Array([ 99 ]));
    t.is(stream.next8(), 43);
});

test('a new stream has an empty input and a valid zero cursor', function (t) {
    const stream = createByteStream();
    t.throws(function () {
        return stream.next8();
    }, { instanceOf: RangeError });
    t.throws(function () {
        return stream.nextArray(1);
    }, { instanceOf: RangeError, message: 'Byte stream read is outside the input.' });
    t.throws(function () {
        stream.skip(1);
    }, { instanceOf: RangeError, message: 'Byte stream skip is outside the input.' });
    stream.skip(0);
    t.deepEqual(stream.nextArray(0), new Uint8Array(0));
});
