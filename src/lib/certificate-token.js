import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

function secret() {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) {
    throw new Error("JWT_SECRET debe tener al menos 32 caracteres");
  }
  return value;
}

function sign(payload) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createCertificateToken({ studentId, subjectId }) {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({
    studentId,
    subjectId,
    issuedAt: now,
    expiresAt: now + 365 * 24 * 60 * 60,
    nonce: randomBytes(12).toString("base64url"),
  })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifyCertificateToken(token) {
  const [payload, signature, extra] = String(token || "").split(".");
  if (!payload || !signature || extra !== undefined) throw new Error("Token de constancia no válido");
  const expected = Buffer.from(sign(payload));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    throw new Error("Firma de constancia no válida");
  }
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  if (
    !Number.isInteger(claims.studentId) ||
    !Number.isInteger(claims.subjectId) ||
    !Number.isInteger(claims.expiresAt) ||
    claims.expiresAt <= Math.floor(Date.now() / 1000)
  ) {
    throw new Error("La constancia no es válida o expiró");
  }
  return claims;
}
