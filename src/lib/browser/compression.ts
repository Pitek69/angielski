// CompressionStream wrapper (deflate) with a bounded, safe decompression.
import type { Codec } from '../backup';

export function compressionSupported(): boolean {
  return typeof globalThis.CompressionStream === 'function' && typeof globalThis.DecompressionStream === 'function';
}

async function readAll(stream: ReadableStream<Uint8Array>, maxBytes: number): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error('too-large');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function pipe(data: Uint8Array, transform: CompressionStream | DecompressionStream): ReadableStream<Uint8Array> {
  const source = new Blob([data as BlobPart]).stream();
  return source.pipeThrough(transform as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
}

export const deflateCodec: Codec = {
  async compress(data) {
    if (!compressionSupported()) throw new Error('unsupported');
    return readAll(pipe(data, new CompressionStream('deflate')), Number.MAX_SAFE_INTEGER);
  },
  async decompress(data, maxBytes) {
    if (!compressionSupported()) throw new Error('unsupported');
    return readAll(pipe(data, new DecompressionStream('deflate')), maxBytes);
  },
};
