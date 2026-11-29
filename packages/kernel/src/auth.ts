import {
  SignJWT,
  jwtVerify,
  createRemoteJWKSet,
  importPKCS8,
  importSPKI,
  type JWTPayload,
} from "jose";
import { AppError, unauthorized } from "./errors.ts";

export interface Principal {
  userId: string;
  sessionId: string;
  email: string;
  kind: string;
  tenantId: string | null;
  organisationId: string | null;
  roles: string[];
  permissions: string[];
  mfa: boolean;
  emailVerified: boolean;
}

export interface AccessClaims extends JWTPayload {
  email: string;
  kind: string;
  tenant_id: string | null;
  org_id: string | null;
  roles: string[];
  perms: string[];
  mfa: boolean;
  email_verified: boolean;
  sid: string;
  typ: "access";
}

export interface VerifierOptions {
  issuer: string;
  audience?: string;
  jwksUrl?: string;
  publicKeyPem?: string;
}

export interface TokenVerifier {
  verify(token: string): Promise<Principal>;
}

export function createTokenVerifier(opts: VerifierOptions): TokenVerifier {
  let remote: ReturnType<typeof createRemoteJWKSet> | null = null;
  let local: CryptoKey | null = null;
  let localLoaded: Promise<CryptoKey | null> | null = null;

  if (opts.jwksUrl) {
    try {
      remote = createRemoteJWKSet(new URL(opts.jwksUrl), {
        cooldownDuration: 15_000,
        cacheMaxAge: 10 * 60_000,
      });
    } catch {
      remote = null;
    }
  }

  function loadLocal(): Promise<CryptoKey | null> {
    if (!opts.publicKeyPem) return Promise.resolve(null);
    localLoaded ??= importSPKI(opts.publicKeyPem, "RS256").then((k) => {
      local = k;
      return k;
    }).catch(() => null);
    return localLoaded;
  }

  async function attempt(token: string): Promise<JWTPayload> {
    if (local) {
      return (await jwtVerify(token, local, { issuer: opts.issuer, audience: opts.audience })).payload;
    }
    const key = await loadLocal();
    if (key) {
      return (await jwtVerify(token, key, { issuer: opts.issuer, audience: opts.audience })).payload;
    }
    if (remote) {
      return (await jwtVerify(token, remote, { issuer: opts.issuer, audience: opts.audience })).payload;
    }
    throw unauthorized("No token verification key configured");
  }

  return {
    async verify(token: string): Promise<Principal> {
      if (!token) throw unauthorized();
      let payload: JWTPayload;
      try {
        payload = await attempt(token);
      } catch (err) {
        // A rotated key or a cold JWKS cache: retry once against the remote set.
        if (remote && !(err instanceof AppError)) {
          try {
            payload = (await jwtVerify(token, remote, { issuer: opts.issuer, audience: opts.audience })).payload;
          } catch {
            throw unauthorized("Invalid or expired access token");
          }
        } else {
          throw unauthorized("Invalid or expired access token");
        }
      }
      const c = payload as AccessClaims;
      if (c.typ !== "access") throw unauthorized("Wrong token type");
      return {
        userId: String(c.sub ?? ""),
        sessionId: String(c.sid ?? ""),
        email: String(c.email ?? ""),
        kind: String(c.kind ?? "candidate"),
        tenantId: (c.tenant_id as string | null) ?? null,
        organisationId: (c.org_id as string | null) ?? null,
        roles: Array.isArray(c.roles) ? c.roles : [],
        permissions: Array.isArray(c.perms) ? c.perms : [],
        mfa: Boolean(c.mfa),
        emailVerified: Boolean(c.email_verified),
      };
    },
  };
}

export interface SignOptions {
  kid?: string;
  issuer: string;
  audience?: string;
  privateKeyPem: string;
  ttlSeconds?: number;
}

export async function signAccessToken(
  opts: SignOptions,
  claims: Omit<AccessClaims, "typ" | "iat" | "exp" | "iss" | "aud">,
): Promise<string> {
  const key = await importPKCS8(opts.privateKeyPem, "RS256");
  const now = Math.floor(Date.now() / 1000);
  const ttl = opts.ttlSeconds ?? 900;
  const jwt = new SignJWT({ ...claims, typ: "access" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT", ...(opts.kid ? { kid: opts.kid } : {}) })
    .setSubject(claims.sub as string)
    .setIssuedAt(now)
    .setIssuer(opts.issuer)
    .setExpirationTime(now + ttl)
    .setJti(crypto.randomUUID());
  if (opts.audience) jwt.setAudience(opts.audience);
  return jwt.sign(key);
}

export function bearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  if (!scheme || scheme.toLowerCase() !== "bearer" || !token) return null;
  return token;
}

export function hasPermission(principal: Principal | null, permission: string): boolean {
  if (!principal) return false;
  if (principal.permissions.includes("*") || principal.roles.includes("super_admin")) return true;
  return principal.permissions.includes(permission);
}

export function requirePermission(principal: Principal | null, permission: string): void {
  if (!principal) throw unauthorized();
  if (!hasPermission(principal, permission)) {
    throw new AppError(403, "forbidden", `Missing permission: ${permission}`);
  }
}
