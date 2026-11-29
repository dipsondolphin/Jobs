import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { generateKeyPairSync, createPublicKey } from "node:crypto";
import path from "node:path";
import { exportJWK } from "jose";
import { optionalEnv } from "@dexxa/kernel";

export interface SigningKeys {
  privatePem: string;
  publicPem: string;
  kid: string;
  jwk: Record<string, unknown>;
}

let cached: SigningKeys | null = null;

/**
 * Production: provide JWT_PRIVATE_KEY / JWT_PUBLIC_KEY (PKCS8 + SPKI PEM).
 * Development: an RSA-2048 keypair is generated once into var/keys and reused.
 */
export async function loadSigningKeys(): Promise<SigningKeys> {
  if (cached) return cached;
  const envPrivate = optionalEnv("JWT_PRIVATE_KEY");
  const envPublic = optionalEnv("JWT_PUBLIC_KEY");

  let privatePem: string;
  let publicPem: string;

  if (envPrivate && envPublic) {
    privatePem = Buffer.from(envPrivate, "base64").toString("utf8");
    publicPem = Buffer.from(envPublic, "base64").toString("utf8");
  } else {
    const dir = path.resolve("var", "keys");
    mkdirSync(dir, { recursive: true });
    const privPath = path.join(dir, "jwt-private.pem");
    const pubPath = path.join(dir, "jwt-public.pem");
    if (existsSync(privPath) && existsSync(pubPath)) {
      privatePem = readFileSync(privPath, "utf8");
      publicPem = readFileSync(pubPath, "utf8");
    } else {
      const pair = generateKeyPairSync("rsa", {
        modulusLength: 2048,
        publicKeyEncoding: { type: "spki", format: "pem" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      });
      privatePem = pair.privateKey;
      publicPem = pair.publicKey;
      writeFileSync(privPath, privatePem, { mode: 0o600 });
      writeFileSync(pubPath, publicPem, { mode: 0o644 });
    }
  }

  const keyObject = createPublicKey(publicPem);
  const jwk = (await exportJWK(keyObject)) as Record<string, unknown>;
  jwk.use = "sig";
  jwk.alg = "RS256";
  jwk.kid = "dexxa-identity-1";

  cached = { privatePem, publicPem, kid: jwk.kid as string, jwk };
  return cached;
}

export async function generateSigningKeys(kid: string): Promise<SigningKeys> {
  const pair = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  const keyObject = createPublicKey(pair.publicKey);
  const jwk = (await exportJWK(keyObject)) as Record<string, unknown>;
  jwk.use = "sig";
  jwk.alg = "RS256";
  jwk.kid = kid;
  return { privatePem: pair.privateKey, publicPem: pair.publicKey, kid, jwk };
}
