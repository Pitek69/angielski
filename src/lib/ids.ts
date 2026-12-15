// Id helpers: random uuid and deterministic content-based uuid for seed words.

export function uuid(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  return formatUuid(bytes);
}

function formatUuid(bytes: Uint8Array): string {
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Deterministic uuid-shaped id from text (FNV-1a based), stable across launches and devices. */
export function stableId(text: string): string {
  const bytes = new Uint8Array(16);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const data = new TextEncoder().encode(text);
  for (let round = 0; round < 4; round++) {
    for (const b of data) {
      h1 = Math.imul(h1 ^ b, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ ((b + round * 31) & 0xff), 0x5bd1e995) >>> 0;
    }
    h1 = Math.imul(h1 ^ round, 0x85ebca6b) >>> 0;
    const v = (h1 ^ h2) >>> 0;
    bytes[round * 4] = v >>> 24;
    bytes[round * 4 + 1] = (v >>> 16) & 0xff;
    bytes[round * 4 + 2] = (v >>> 8) & 0xff;
    bytes[round * 4 + 3] = v & 0xff;
  }
  return formatUuid(bytes);
}
