// Small, fast, repeatable random numbers. Same seed, same numbers, on every device.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// FNV-1a hash over a list of bytes.
export function hashBytes(bytes, start = 0x811c9dc5) {
  let h = start >>> 0;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i] & 255;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function hashInts(...nums) {
  const bytes = [];
  for (const n of nums) {
    const v = n >>> 0;
    bytes.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255);
  }
  return hashBytes(bytes);
}

export function randomSeed() {
  if (globalThis.crypto && crypto.getRandomValues) {
    return crypto.getRandomValues(new Uint32Array(1))[0] >>> 0;
  }
  return (Math.random() * 4294967296) >>> 0;
}
