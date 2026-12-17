import {
  createHmac,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

function jwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET debe tener al menos 32 caracteres");
  }
  return secret;
}

function expirySeconds(value = process.env.JWT_EXPIRES_IN || "8h") {
  const match = /^(\d+)(s|m|h|d)$/.exec(value);
  if (!match) throw new Error("JWT_EXPIRES_IN debe usar segundos, minutos, horas o días");
  const multiplier = { s: 1, m: 60, h: 3600, d: 86400 }[match[2]];
  const seconds = Number(match[1]) * multiplier;
  if (!Number.isSafeInteger(seconds) || seconds < 1) {
    throw new Error("JWT_EXPIRES_IN no es válido");
  }
  return seconds;
}

function base64url(value) {
  return Buffer.from(value).toString("base64url");
}

function signature(value) {
  return createHmac("sha256", jwtSecret()).update(value).digest("base64url");
}

export function signToken(user) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({
      sub: String(user.id),
      role: user.role,
      email: user.email,
      iat: now,
      exp: now + expirySeconds(),
    }),
  );
  const input = `${header}.${payload}`;
  return `${input}.${signature(input)}`;
}

export function verifyToken(token) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Token no válido");
  const input = `${parts[0]}.${parts[1]}`;
  const expected = Buffer.from(signature(input));
  const actual = Buffer.from(parts[2]);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new Error("Firma de token no válida");
  }

  const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  if (header.alg !== "HS256" || !Number.isInteger(Number(payload.sub))) {
    throw new Error("Token no válido");
  }
  if (!Number.isInteger(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000)) {
    throw new Error("Token expirado");
  }
  if (!["docente", "estudiante"].includes(payload.role)) {
    throw new Error("Rol de token no válido");
  }
  return { id: Number(payload.sub), role: payload.role, email: payload.email };
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, 64);
  return `${salt.toString("base64url")}:${derived.toString("base64url")}`;
}

export async function verifyPassword(password, storedHash) {
  const [saltPart, hashPart] = storedHash.split(":");
  if (!saltPart || !hashPart) return false;
  const salt = Buffer.from(saltPart, "base64url");
  const expected = Buffer.from(hashPart, "base64url");
  if (salt.length !== 16 || expected.length !== 64) return false;
  const actual = await scrypt(password, salt, expected.length);
  return timingSafeEqual(expected, actual);
}
