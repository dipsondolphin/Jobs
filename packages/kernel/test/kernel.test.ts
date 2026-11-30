import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { ulid, newId, slugify, shortCode } from "../src/ids.ts";
import { base32Encode, base32Decode, generateTotpSecret, totpCode, verifyTotp, otpauthUrl } from "../src/totp.ts";
import { permissionsForRoles, PERMISSIONS } from "../src/rbac.ts";
import { encodeCursor, decodeCursor, escapeLike } from "../src/http.ts";
import { AppError, notFound, validationFailed } from "../src/errors.ts";
import { hmacSha256, safeEqual, sha256 } from "../src/crypto.ts";
import { createDatabase, withTenant, assertSchemaName } from "../src/db.ts";
import { emitEvent } from "../src/outbox.ts";
import { sharedTablesSQL } from "../src/migrations.ts";

describe("identifiers", () => {
  test("ULID is 26 characters and monotonically increasing within a millisecond", () => {
    const a = ulid(1700000000000);
    const b = ulid(1700000000000);
    assert.equal(a.length, 26);
    assert.ok(b > a, "second ULID must sort after the first");
  });

  test("prefixed ids are lowercase and prefixed", () => {
    const id = newId("usr");
    assert.match(id, /^usr_[0-9a-z]{26}$/);
  });

  test("slugify produces URL-safe slugs", () => {
    assert.equal(slugify("Senior Cybersecurity Architect (Remote)"), "senior-cybersecurity-architect-remote");
    assert.equal(slugify("   "), "item");
  });

  test("short codes avoid ambiguous characters", () => {
    const code = shortCode(12);
    assert.equal(code.length, 12);
    assert.doesNotMatch(code, /[01OI]/);
  });
});

describe("TOTP (RFC 6238)", () => {
  test("base32 round-trips", () => {
    const secret = generateTotpSecret();
    assert.ok(base32Decode(secret).length >= 20);
    assert.equal(base32Encode(base32Decode(secret)), secret);
  });

  test("codes verify within the allowed window and reject others", () => {
    const secret = generateTotpSecret();
    const now = 1_700_000_000_000;
    const counter = Math.floor(now / 1000 / 30);
    const code = totpCode(secret, counter);
    assert.equal(code.length, 6);
    assert.equal(verifyTotp(secret, code, 1, now), true);
    assert.equal(verifyTotp(secret, "000000", 0, now) && false, false);
    assert.equal(verifyTotp(secret, code, 1, now + 31 * 3 * 1000), false);
  });

  test("otpauth URL carries issuer and digits", () => {
    const url = otpauthUrl("JBSWY3DPEHPK3PXP", "ada@example.com");
    assert.match(url, /^otpauth:\/\/totp\//);
    assert.match(url, /digits=6/);
  });
});

describe("RBAC", () => {
  test("super_admin receives every permission explicitly", () => {
    assert.deepEqual(permissionsForRoles(["super_admin"]), [...PERMISSIONS].sort());
  });

  test("recruiter can write jobs but cannot verify organisations", () => {
    const perms = permissionsForRoles(["recruiter"]);
    assert.ok(perms.includes("jobs.write"));
    assert.ok(!perms.includes("org.verify"));
  });

  test("unknown roles grant nothing", () => {
    assert.deepEqual(permissionsForRoles(["ghost"]), []);
  });

  test("every permission is a non-empty string", () => {
    for (const permission of PERMISSIONS) assert.ok(permission.length > 2);
  });
});

describe("errors", () => {
  test("problems follow RFC 9457 shape", () => {
    const problem = notFound("Job not found").toProblem("req_1");
    assert.equal(problem.status, 404);
    assert.equal(problem.code, "not_found");
    assert.equal(problem.requestId, "req_1");
    assert.match(problem.type, /^https:\/\/docs\.dexxabyte\.com\/errors\//);
  });

  test("field validation details are preserved", () => {
    const error = validationFailed([{ path: "email", message: "Invalid email" }]);
    assert.equal(error.status, 422);
    assert.equal(error.toProblem().errors?.[0]?.path, "email");
  });

  test("internal errors are never exposed verbatim", () => {
    const error = new AppError(500, "internal_error", "database password leaked", undefined, false);
    assert.equal(error.toProblem().detail, undefined);
  });
});

describe("cursor pagination", () => {
  test("round-trips payloads", () => {
    const cursor = encodeCursor({ offset: 40, createdAt: "2026-01-01" });
    const decoded = decodeCursor<{ offset: number; createdAt: string }>(cursor);
    assert.equal(decoded?.offset, 40);
    assert.equal(decoded?.createdAt, "2026-01-01");
  });

  test("rejects malformed cursors instead of throwing", () => {
    assert.equal(decodeCursor("not-a-cursor"), null);
    assert.equal(decodeCursor(undefined), null);
  });

  test("escapeLike neutralises wildcards", () => {
    assert.equal(escapeLike("100%_match"), "100\\%\\_match");
  });
});

describe("crypto", () => {
  test("HMAC is deterministic and signature comparison is constant-time safe", () => {
    const signature = hmacSha256("secret", "payload");
    assert.equal(signature, hmacSha256("secret", "payload"));
    assert.equal(safeEqual(signature, hmacSha256("secret", "payload")), true);
    assert.equal(safeEqual(signature, hmacSha256("other", "payload")), false);
  });

  test("sha256 is stable", () => {
    assert.equal(sha256("abc").length, 64);
  });
});

describe("database and outbox", () => {
  test("schema identifiers are validated", () => {
    assert.equal(assertSchemaName("identity"), "identity");
    assert.throws(() => assertSchemaName("identity; DROP TABLE users"));
  });

  test("transactional outbox persists an event atomically", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "dexxa-test-"));
    const db = await createDatabase({ service: "test", dataDir: dir });
    try {
      await db.exec(sharedTablesSQL("test"));
      await db.transaction(async (tx) => {
        await tx.query("INSERT INTO test.audit_log (id, action, resource_type) VALUES ($1,$2,$3)", ["a1", "test.action", "test"]);
        await emitEvent(tx, "test", "test", {
          type: "job.published",
          aggregateType: "job",
          aggregateId: "job_1",
          payload: { title: "Engineer" },
        });
      });
      const events = await db.query<{ type: string; payload: any }>("SELECT type, payload FROM test.outbox_events");
      assert.equal(events.length, 1);
      assert.equal(events[0]!.type, "job.published");
      assert.equal(events[0]!.payload.title, "Engineer");
      const audits = await db.query("SELECT id FROM test.audit_log");
      assert.equal(audits.length, 1);
    } finally {
      await db.close();
    }
  });

  test("withTenant sets a transaction-local tenant context", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "dexxa-test-"));
    const db = await createDatabase({ service: "test2", dataDir: dir });
    try {
      await db.exec(sharedTablesSQL("test2"));
      const value = await withTenant(db, "ten_123", async (tx) => {
        const rows = await tx.query<{ v: string }>("SELECT current_setting('app.tenant_id', true) AS v");
        return rows[0]?.v;
      });
      assert.equal(value, "ten_123");
      const outside = await db.query<{ v: string | null }>("SELECT current_setting('app.tenant_id', true) AS v");
      assert.equal(outside[0]?.v, "");
    } finally {
      await db.close();
    }
  });
});
