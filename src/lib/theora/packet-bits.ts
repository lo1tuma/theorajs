import type { Packet } from '../ogg/packet.ts';
import { combineBits, maskBits, shiftSignedLeft, shiftUnsignedRight } from '../stream/integer-arithmetic.ts';
import { TheoraError } from './errors.ts';

const BYTE_BITS = 8;
const LOOKAHEAD_BITS = 16;
const LOOKAHEAD_BYTES = 2;
const LOOKAHEAD_MASK = 0xFF_FF;
const INTEGER_BITS = 32;

type Lookahead = { readonly value: number; readonly consumed: number; readonly exhausted: boolean; };

export type Bitstream = {
    readonly nextBits: (count: number) => number;
    readonly nextUBits: (count: number) => number;
};

function readLookahead(packet: Packet, offset: number): Lookahead {
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > packet.getLength()) {
        throw new TheoraError('Bitstream offset is outside the packet.', {});
    }
    packet.seek(offset);
    const remaining = packet.getLength() - offset;
    if (remaining >= LOOKAHEAD_BYTES) {
        return { value: packet.next16(), consumed: 0, exhausted: false };
    }
    return remaining === 1
        ? { value: shiftSignedLeft(packet.next8(), BYTE_BITS), consumed: BYTE_BITS, exhausted: true }
        : { value: 0, consumed: LOOKAHEAD_BITS, exhausted: true };
}

export function createBitstream(packet: Packet, offset: number): Bitstream {
    const initial = readLookahead(packet, offset);
    let lookup = initial.value;
    let { consumed, exhausted } = initial;
    let remainingBits = (packet.getLength() - offset) * BYTE_BITS;

    function refill(count: number): void {
        const boundary = BYTE_BITS - consumed;
        lookup = shiftSignedLeft(lookup, boundary);
        try {
            lookup = combineBits(lookup, packet.next8());
        } catch {
            exhausted = true;
        }
        lookup = shiftSignedLeft(lookup, count - boundary);
        consumed = count - boundary;
    }

    function readBits(count: number): number {
        const value = shiftUnsignedRight(lookup, LOOKAHEAD_BITS - count);
        if (!exhausted && consumed + count >= BYTE_BITS) {
            refill(count);
        } else {
            if (exhausted && count > LOOKAHEAD_BITS - consumed) {
                throw new TheoraError('Bitstream: End of Stream', {});
            }
            lookup = shiftSignedLeft(lookup, count);
            consumed += count;
        }
        lookup = maskBits(lookup, LOOKAHEAD_MASK);
        return value;
    }

    function readInteger(count: number): number {
        let value = 0;
        let remaining = count;
        while (remaining > 0) {
            const size = Math.min(BYTE_BITS, remaining);
            value = combineBits(shiftSignedLeft(value, size), readBits(size));
            remaining -= size;
        }
        return value;
    }

    function nextBits(count: number): number {
        if (!Number.isSafeInteger(count) || count < 0 || count > INTEGER_BITS) {
            throw new TheoraError('Bitstream can only read 0-32 bits at one time.', {});
        }
        if (count > remainingBits) {
            throw new TheoraError('Bitstream: End of Stream', {});
        }
        const value = readInteger(count);
        remainingBits -= count;
        return value;
    }

    return {
        nextBits,
        nextUBits(count) {
            return shiftUnsignedRight(nextBits(count), 0);
        }
    };
}
