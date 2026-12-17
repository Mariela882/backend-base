import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateAbsenceSummary,
  calculateGradeSummary,
  countTeachingDays,
} from "../src/lib/academic.js";

test("calcula días lectivos según los días elegidos y excluye fines de semana", () => {
  const start = new Date("2026-08-03T00:00:00.000Z");
  const end = new Date("2026-08-09T00:00:00.000Z");
  assert.equal(countTeachingDays(start, end, [1, 3, 5]), 3);
});

test("calcula nota ponderada y máxima alcanzable con ítems pendientes", () => {
  const rubrics = [
    { id: 1, category: "ACTIVIDADES", itemCount: 2, weight: 40 },
    { id: 2, category: "EXAMENES", itemCount: 1, weight: 60 },
  ];
  const summary = calculateGradeSummary(rubrics, [
    { rubricId: 1, itemNumber: 1, score: 50 },
  ]);
  assert.equal(summary.currentGrade, 10);
  assert.equal(summary.maximumAttainable, 90);
  assert.equal(summary.pointsToPass, 41);
  assert.equal(summary.finalGrade, null);
});

test("la falta supera el umbral solo cuando excede el 20 por ciento", () => {
  assert.equal(calculateAbsenceSummary(10, [{ status: "FALTA" }, { status: "RETRASO" }]).alert, false);
  assert.equal(
    calculateAbsenceSummary(10, [
      { status: "FALTA" },
      { status: "FALTA" },
      { status: "FALTA" },
    ]).alert,
    true,
  );
});

test("detecta cuando ya no es posible alcanzar 51 puntos", () => {
  const summary = calculateGradeSummary(
    [{ id: 1, category: "ACTIVIDADES", itemCount: 1, weight: 100 }],
    [{ rubricId: 1, itemNumber: 1, score: 50 }],
  );
  assert.equal(summary.currentGrade, 50);
  assert.equal(summary.maximumAttainable, 50);
  assert.equal(summary.canStillPass, false);
  assert.equal(summary.pointsToPass, 1);
});
