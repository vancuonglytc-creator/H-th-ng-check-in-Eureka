import type { PortalRoute } from '../types/eureka';

/**
 * Exact case-sensitive hash routes.
 * Changing even 1 character causes strict rejection (InvalidRouteView).
 */
export const ROUTE_PATHS: Record<PortalRoute, string> = {
  'diem-danh': 'btc-quet-ma-8k4v9x',
  'thi-sinh': 'ts-tra-cuu-e28-2026',
  'lanh-dao': 'ld-theo-doi-6h8n3w',
  'quan-tri': 'qt-he-thong-9m2p7q',
};

/** SHA-256 hex digest of the Admin password */
export const ADMIN_PASSWORD_SHA256 =
  '52c026b38d7e9242c46f813bddd40bc3e2d4f71c322a4d865db4ae8409cfbc59';

export const ADMIN_SESSION_KEY = 'eureka28_admin_authed_v1';

export type ParsedStrictLocation =
  | { kind: 'root' }
  | { kind: 'invalid'; rawHash: string }
  | { kind: 'valid'; route: PortalRoute; initialCode: string };

/**
 * Strictly parses window.location.hash with exact case-sensitive matching.
 * Even a 1-character typo, case change, or trailing slash is rejected.
 */
export function parseStrictHashLocation(): ParsedStrictLocation {
  const hash = window.location.hash || '';

  if (hash === '' || hash === '#' || hash === '#/') {
    return { kind: 'root' };
  }

  // Must start strictly with "#/"
  if (!hash.startsWith('#/')) {
    return { kind: 'invalid', rawHash: hash };
  }

  const withoutPrefix = hash.slice(2);
  const queryIdx = withoutPrefix.indexOf('?');
  const exactPath = queryIdx === -1 ? withoutPrefix : withoutPrefix.slice(0, queryIdx);
  const queryStr = queryIdx === -1 ? '' : withoutPrefix.slice(queryIdx + 1);
  const queryParams = new URLSearchParams(queryStr);

  if (exactPath === ROUTE_PATHS['diem-danh']) {
    if (queryStr !== '') {
      return { kind: 'invalid', rawHash: hash };
    }
    return { kind: 'valid', route: 'diem-danh', initialCode: '' };
  }

  if (exactPath === ROUTE_PATHS['thi-sinh']) {
    // Only allow empty query or optional ?code=... for direct QR lookup
    for (const key of queryParams.keys()) {
      if (key !== 'code') {
        return { kind: 'invalid', rawHash: hash };
      }
    }
    return {
      kind: 'valid',
      route: 'thi-sinh',
      initialCode: (queryParams.get('code') || '').trim().toUpperCase(),
    };
  }

  if (exactPath === ROUTE_PATHS['lanh-dao']) {
    if (queryStr !== '') {
      return { kind: 'invalid', rawHash: hash };
    }
    return { kind: 'valid', route: 'lanh-dao', initialCode: '' };
  }

  if (exactPath === ROUTE_PATHS['quan-tri']) {
    if (queryStr !== '') {
      return { kind: 'invalid', rawHash: hash };
    }
    return { kind: 'valid', route: 'quan-tri', initialCode: '' };
  }

  return { kind: 'invalid', rawHash: hash };
}

/**
 * Computes SHA-256 hex digest using Web Crypto API (with pure-JS fallback for non-HTTPS contexts).
 */
export async function sha256Hex(message: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(message);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return sha256Fallback(message);
}

function sha256Fallback(ascii: string): string {
  const rightRotate = (value: number, amount: number) =>
    (value >>> amount) | (value << (32 - amount));

  const maxWord = Math.pow(2, 32);
  let result = '';
  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;
  const isComposite: Record<number, number> = {};

  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  let str = ascii + '\x80';
  while ((str.length % 64) - 56) str += '\x00';
  for (let i = 0; i < str.length; i++) {
    const j = str.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}
