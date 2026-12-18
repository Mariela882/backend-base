import test from "node:test";
import assert from "node:assert/strict";
import { createCertificateToken, verifyCertificateToken } from "../src/lib/certificate-token.js";

test("firma y valida constancias y rechaza cambios al token", () => {
  process.env.JWT_SECRET = "unit-test-secret-with-at-least-32-characters";
  const token = createCertificateToken({ studentId: 7, subjectId: 12 });
  const claims = verifyCertificateToken(token);
  assert.equal(claims.studentId, 7);
  assert.equal(claims.subjectId, 12);
  assert.throws(() => verifyCertificateToken(`${token.slice(0, -1)}x`));
});
