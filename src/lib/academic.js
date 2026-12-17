import { AppError } from "./errors.js";

export const RUBRIC_CATEGORIES = [
  "ACTIVIDADES",
  "EXAMENES",
  "PROYECTOS",
  "PARTICIPACION",
];

export const ATTENDANCE_STATUSES = [
  "Presente",
  "Falta",
  "Retraso",
  "Licencia",
];

export function parseDate(value, field = "fecha") {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new AppError(400, `${field} debe tener formato YYYY-MM-DD`);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new AppError(400, `${field} no es una fecha válida`);
  }
  return date;
}

export function normalizeClassDays(days) {
  if (
    !Array.isArray(days) ||
    days.length < 1 ||
    days.some((day) => !Number.isInteger(day) || day < 1 || day > 5) ||
    new Set(days).size !== days.length
  ) {
    throw new AppError(400, "classDays debe contener días únicos de lunes (1) a viernes (5)");
  }
  return [...days].sort((a, b) => a - b);
}

export function countTeachingDays(start, end, classDays) {
  const startDate = new Date(`${start.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const endDate = new Date(`${end.toISOString().slice(0, 10)}T00:00:00.000Z`);
  if (startDate > endDate) throw new AppError(400, "La fecha de inicio debe ser anterior o igual a la fecha final");

  let count = 0;
  for (const cursor = new Date(startDate); cursor <= endDate; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const weekday = cursor.getUTCDay();
    if (weekday >= 1 && weekday <= 5 && classDays.includes(weekday)) count += 1;
  }
  return count;
}

export function isTeachingDate(date, start, end, classDays) {
  const value = new Date(`${date.toISOString().slice(0, 10)}T00:00:00.000Z`);
  return (
    value >= new Date(`${start.toISOString().slice(0, 10)}T00:00:00.000Z`) &&
    value <= new Date(`${end.toISOString().slice(0, 10)}T00:00:00.000Z`) &&
    classDays.includes(value.getUTCDay())
  );
}

export function calculateGradeSummary(rubrics, grades) {
  let currentGrade = 0;
  let maximumAttainable = 0;
  let totalItems = 0;
  let gradedItems = 0;

  const rubricResults = rubrics.map((rubric) => {
    const rubricGrades = grades.filter((grade) => grade.rubricId === rubric.id);
    const weight = Number(rubric.weight);
    const scoreTotal = rubricGrades.reduce((sum, grade) => sum + Number(grade.score), 0);
    const earned = rubricGrades.length
      ? (scoreTotal / rubric.itemCount / 100) * weight
      : 0;
    currentGrade += earned;
    maximumAttainable +=
      earned + ((rubric.itemCount - rubricGrades.length) / rubric.itemCount) * weight;
    totalItems += rubric.itemCount;
    gradedItems += rubricGrades.length;
    return {
      category: rubric.category,
      itemCount: rubric.itemCount,
      weight,
      gradedItems: rubricGrades.length,
      currentPoints: Number(earned.toFixed(2)),
    };
  });

  return {
    currentGrade: Number(currentGrade.toFixed(2)),
    maximumAttainable: Number(maximumAttainable.toFixed(2)),
    finalGrade: totalItems > 0 && gradedItems === totalItems ? Number(currentGrade.toFixed(2)) : null,
    passed: totalItems > 0 && gradedItems === totalItems ? currentGrade >= 51 : null,
    pointsToPass: Number(Math.max(0, 51 - currentGrade).toFixed(2)),
    canStillPass: maximumAttainable >= 51,
    gradedItems,
    totalItems,
    rubrics: rubricResults,
  };
}

export function calculateAbsenceSummary(totalClassDays, attendance) {
  const absentDays = attendance.filter((item) => item.status === "FALTA").length;
  const absencePercentage = totalClassDays > 0 ? (absentDays / totalClassDays) * 100 : 0;
  return {
    absentDays,
    totalClassDays,
    absencePercentage: Number(absencePercentage.toFixed(2)),
    alert: absencePercentage > 20,
  };
}
