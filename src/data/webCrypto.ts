import * as ExpoCrypto from 'expo-crypto';

/**
 * Hermes has no WebCrypto. Without it, supabase-js silently builds its PKCE
 * verifier from Math.random and sends it as a `plain` challenge, which puts the
 * verifier itself in the sign-in URL. Must be imported before creating a client.
 */
type CryptoLike = {
  getRandomValues?: unknown;
  subtle?: { digest?: unknown };
};

const scope = globalThis as unknown as { crypto?: CryptoLike };

if (typeof scope.crypto?.getRandomValues !== 'function' || typeof scope.crypto.subtle?.digest !== 'function') {
  const digest = (algorithm: string | { name: string }, data: BufferSource) => {
    const name = typeof algorithm === 'string' ? algorithm : algorithm.name;
    if (name.toUpperCase() !== 'SHA-256') return Promise.reject(new Error('Unsupported digest: ' + name));
    return ExpoCrypto.digest(ExpoCrypto.CryptoDigestAlgorithm.SHA256, data);
  };
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    writable: true,
    value: {
      getRandomValues: ExpoCrypto.getRandomValues,
      randomUUID: ExpoCrypto.randomUUID,
      subtle: { digest },
    },
  });
}
