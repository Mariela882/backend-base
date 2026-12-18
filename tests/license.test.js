import test from "node:test";
import assert from "node:assert/strict";
import { parseLicenseReason } from "../src/lib/license.js";
import { validateProof } from "../src/lib/media-proof.js";

test("requiere más de 10 caracteres después de quitar espacios", () => {
  assert.throws(() => parseLicenseReason("    1234567890   "), {
    message: "El motivo debe tener más de 10 caracteres",
  });
  assert.equal(parseLicenseReason("  Motivo válido  "), "Motivo válido");
});

test("valida comprobantes Data URL por MIME y tamaño", () => {
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+juxsAAAAASUVORK5CYII=";
  assert.deepEqual(validateProof({ proofDataUrl: png }), {
    proofUrl: png,
    proofType: "image/png",
  });
  assert.throws(
    () => validateProof({ proofDataUrl: "data:text/html;base64,aGVsbG8=" }),
    { status: 400 },
  );
  const oversized = `data:image/png;base64,${"A".repeat(7 * 1024 * 1024)}`;
  assert.throws(() => validateProof({ proofDataUrl: oversized }), { status: 400 });
  assert.throws(
    () => validateProof({ proofDataUrl: "data:image/png;base64,aGVsbG8=" }),
    { status: 400 },
  );
});

test("solo acepta URLs HTTPS de medios con tipo válido", () => {
  assert.deepEqual(
    validateProof({ proofUrl: "https://cdn.example.test/proof.mp4" }),
    { proofUrl: "https://cdn.example.test/proof.mp4", proofType: "video/mp4" },
  );
  assert.throws(
    () => validateProof({ proofUrl: "http://cdn.example.test/proof.png" }),
    { status: 400 },
  );
  assert.throws(
    () => validateProof({ proofUrl: "https://cdn.example.test/proof.png", proofType: "video/mp4" }),
    { status: 400 },
  );
});
