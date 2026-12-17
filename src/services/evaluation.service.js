import {
  calculateAbsenceSummary,
  calculateGradeSummary,
  countTeachingDays,
} from "../lib/academic.js";

export function buildEvaluation(enrollment) {
  const { subject, grades, attendance } = enrollment;
  const gradeSummary = calculateGradeSummary(subject.rubrics, grades);
  const totalClassDays =
    subject.calendarStart && subject.calendarEnd
      ? countTeachingDays(subject.calendarStart, subject.calendarEnd, subject.classDays)
      : 0;
  const attendanceSummary = calculateAbsenceSummary(totalClassDays, attendance);
  const alert = attendanceSummary.alert
    ? {
        absentDays: attendanceSummary.absentDays,
        currentGrade: gradeSummary.currentGrade,
        pointsToPass: gradeSummary.pointsToPass,
        canStillPass: gradeSummary.canStillPass,
        ...(!gradeSummary.canStillPass
          ? { message: "Ya no alcanzas los 51 puntos aunque saques 100 en lo que falta" }
          : {}),
      }
    : null;

  return { gradeSummary, attendanceSummary, alert };
}
