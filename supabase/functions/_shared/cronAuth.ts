const digest = async (value: string) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));

/** Compares hashes in constant time, so timing reveals nothing about the secret. */
export async function isCronRequest(authorization: string | null, secret: string | undefined): Promise<boolean> {
  if (!secret || !authorization) return false;
  const [given, expected] = await Promise.all([digest(authorization), digest('Bearer ' + secret)]);
  return given.reduce((difference, byte, index) => difference | (byte ^ expected[index]!), 0) === 0;
}
