// F1 TV subscription token. Users copy it from the `login-session` cookie on formula1.com; the
// cookie value is URL-encoded JSON with `data.subscriptionToken`, which is a JWT. Shared so the
// web app can check a token before handing it to the server.

export interface TokenStatus {
  present: boolean;
  valid: boolean;
  expiresAt?: number;
  product?: string;
  subscriptionStatus?: string;
  source?: 'env' | 'admin';
  error?: string;
}

interface JwtPayload {
  exp?: number;
  SubscriptionStatus?: string;
  SubscribedProduct?: string;
  subscribedProduct?: string;
}

/** Accepts a raw JWT, the `login-session` cookie value (encoded or not), or its JSON. */
export function extractToken(input: string): string | undefined {
  let value = input.trim().replace(/^login-session=/, '');
  if (!value) return undefined;
  if (value.includes('%7B') || value.includes('%22')) {
    try {
      value = decodeURIComponent(value);
    } catch {
      return undefined;
    }
  }
  if (value.startsWith('{')) {
    try {
      const json = JSON.parse(value) as { data?: { subscriptionToken?: string }; subscriptionToken?: string };
      value = json.data?.subscriptionToken ?? json.subscriptionToken ?? '';
    } catch {
      return undefined;
    }
  }
  return /^[\w-]+\.[\w-]+\.[\w-]*$/.test(value) ? value : undefined;
}

export function decodeJwt(token: string): JwtPayload | undefined {
  const part = token.split('.')[1];
  if (!part) return undefined;
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(base64 + '='.repeat(-base64.length & 3)), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) as JwtPayload;
  } catch {
    return undefined;
  }
}

export function tokenStatus(
  token: string | undefined,
  source?: TokenStatus['source'],
  now = Date.now(),
): TokenStatus {
  if (!token) return { present: false, valid: false };
  const payload = decodeJwt(token);
  if (!payload) return { present: true, valid: false, source, error: 'not a JWT' };
  const expiresAt = payload.exp ? payload.exp * 1000 : undefined;
  return {
    present: true,
    valid: expiresAt === undefined || expiresAt > now,
    expiresAt,
    product: payload.SubscribedProduct ?? payload.subscribedProduct,
    subscriptionStatus: payload.SubscriptionStatus,
    source,
  };
}
