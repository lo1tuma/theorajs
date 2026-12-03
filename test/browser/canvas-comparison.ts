import path from 'node:path';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { writePngArtifact } from '../lib/image-artifacts.ts';

type CaptureImages = { readonly expected: PNG; readonly actual: PNG; readonly directory: string; };

function createDifference(expected: PNG, actual: PNG): PNG {
    const width = Math.max(expected.width, actual.width);
    const height = Math.max(expected.height, actual.height);
    const expectedSurface = new PNG({ width, height });
    const actualSurface = new PNG({ width, height });
    const difference = new PNG({ width, height });
    PNG.bitblt(expected, expectedSurface, 0, 0, expected.width, expected.height, 0, 0);
    PNG.bitblt(actual, actualSurface, 0, 0, actual.width, actual.height, 0, 0);
    pixelmatch(expectedSurface.data, actualSurface.data, difference.data, width, height, {
        threshold: 0,
        includeAA: true
    });
    return difference;
}

export async function retainCaptureImages(capture: CaptureImages): Promise<void> {
    const { expected, actual, directory } = capture;
    await Promise.all([
        writePngArtifact(path.join(directory, 'expected.png'), expected),
        writePngArtifact(path.join(directory, 'actual.png'), actual),
        writePngArtifact(path.join(directory, 'diff.png'), createDifference(expected, actual))
    ]);
}
