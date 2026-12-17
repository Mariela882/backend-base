import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, signToken, verifyPassword, verifyToken } from "../src/lib/auth.js";

test("firma y verifica un JWT con el rol del usuario", () => {
  process.env.JWT_SECRET = "unit-test-secret-with-at-least-32-characters";
  process.env.JWT_EXPIRES_IN = "1h";
  const token = signToken({ id: 7, role: "docente", email: "docente@example.test" });
  assert.deepEqual(verifyToken(token), {
    id: 7,
    role: "docente",
    email: "docente@example.test",
  });
  assert.throws(() => verifyToken(`${token[0] === "e" ? "f" : "e"}${token.slice(1)}`));
});

test("almacena y verifica contraseñas usando un hash con sal", async () => {
  const hash = await hashPassword("password-de-prueba");
  assert.notEqual(hash, "password-de-prueba");
  assert.equal(await verifyPassword("password-de-prueba", hash), true);
  assert.equal(await verifyPassword("otra-password", hash), false);
});
