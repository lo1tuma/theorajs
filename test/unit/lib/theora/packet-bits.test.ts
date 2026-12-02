import assert from 'node:assert/strict';
import test from 'ava';
import * as fastCheck from 'fast-check';
import { createPacket } from '../../../../src/lib/ogg/packet.ts';
import { createBitstream, type Bitstream } from '../../../../src/lib/theora/packet-bits.ts';
import { TheoraError } from '../../../../src/lib/theora/errors.ts';

function createReader(bytes: Uint8Array, offset: number): Bitstream {
    const packet = createPacket();
    packet.addSegment(bytes);
    return createBitstream(packet, offset);
}

function readExpected(bits: string, signed: boolean): number {
    const value = bits.length === 0 ? 0 : Number.parseInt(bits, 2);
    return signed && bits.length === 32 && value >= 2 ** 31 ? value - 2 ** 32 : value;
}

for (const signed of [ true, false ]) {
    for (let prefix = 0; prefix < 8; prefix += 1) {
        test(`reads every integer width after ${prefix} bits with signed=${signed}`, function (t) {
            for (const bytes of [ Uint8Array.of(1, 2, 3, 4, 165), Uint8Array.of(255, 255, 255, 255, 255) ]) {
                const bits = Array
                    .from(bytes, function (byte) {
                        return byte.toString(2).padStart(8, '0');
                    })
                    .join('');
                for (let width = 0; width <= 32; width += 1) {
                    const reader = createReader(bytes, 0);
                    reader.nextBits(prefix);
                    const actual = signed ? reader.nextBits(width) : reader.nextUBits(width);
                    t.is(actual, readExpected(bits.slice(prefix, prefix + width), signed));
                }
            }
        });
    }
}

for (const width of [ -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 33 ]) {
    test(`rejects invalid width ${width} without consuming bits`, function (t) {
        const reader = createReader(Uint8Array.of(42), 0);
        t.throws(function () {
            return reader.nextBits(width);
        }, { instanceOf: TheoraError });
        t.is(reader.nextBits(8), 42);
    });
}

for (const offset of [ -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ]) {
    test(`rejects invalid packet offset ${offset}`, function (t) {
        t.throws(function () {
            return createReader(Uint8Array.of(42), offset);
        }, { instanceOf: TheoraError });
    });
}

test('failed reads preserve remaining bits, including lookahead at packet exhaustion', function (t) {
    const reader = createReader(Uint8Array.of(1, 2, 3), 0);
    reader.nextBits(7);
    t.throws(function () {
        return reader.nextBits(18);
    }, { instanceOf: TheoraError });
    t.is(reader.nextBits(17), 66_051);
    t.is(reader.nextBits(0), 0);
    t.throws(function () {
        return reader.nextUBits(1);
    }, { instanceOf: TheoraError });
});

test('accepts a byte offset at the packet end', function (t) {
    const reader = createReader(Uint8Array.of(42), 1);
    t.is(reader.nextUBits(0), 0);
    t.throws(function () {
        return reader.nextBits(1);
    }, { instanceOf: TheoraError });
});

test('seeded mixed-width reads match a textual bit reference', function (t) {
    t.notThrows(function () {
        fastCheck.assert(
            fastCheck.property(
                fastCheck.uint8Array({ maxLength: 64 }),
                fastCheck.array(fastCheck.integer({ min: 0, max: 32 }), { maxLength: 32 }),
                function (bytes, widths) {
                    const reader = createReader(bytes, 0);
                    const bits = Array
                        .from(bytes, function (byte) {
                            return byte.toString(2).padStart(8, '0');
                        })
                        .join('');
                    let position = 0;
                    for (const width of widths) {
                        if (position + width > bits.length) {
                            assert.throws(function () {
                                return reader.nextBits(width);
                            }, TheoraError);
                        } else {
                            assert.equal(
                                reader.nextBits(width),
                                readExpected(bits.slice(position, position + width), true)
                            );
                            position += width;
                        }
                    }
                }
            ),
            { seed: 20_261_203, numRuns: 512 }
        );
    });
});

test('starts at a nonzero byte offset', function (t) {
    const reader = createReader(Uint8Array.of(99, 42), 1);
    t.is(reader.nextBits(8), 42);
});
