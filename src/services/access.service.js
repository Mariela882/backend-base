import prisma from "../lib/prisma.js";
import { notFound } from "../lib/errors.js";

export async function getTeacherSubject(userId, subjectId) {
  const subject = await prisma.subject.findFirst({
    where: { id: subjectId, teacherId: userId },
    include: { semester: true, classroom: true, rubrics: true },
  });
  if (!subject) throw notFound("Materia no encontrada o no asignada a este docente");
  return subject;
}

export async function getStudentEnrollment(userId, subjectId) {
  const enrollment = await prisma.enrollment.findFirst({
    where: {
      studentId: userId,
      subjectId,
      subject: { semester: { isCurrent: true } },
    },
    include: {
      subject: {
        include: { semester: true, classroom: true, teacher: { select: { id: true, name: true } }, rubrics: true },
      },
      grades: true,
      attendance: true,
    },
  });
  if (!enrollment) throw notFound("Materia no encontrada entre tus inscripciones del semestre actual");
  return enrollment;
}
