import prisma from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import {
  ATTENDANCE_STATUSES,
  RUBRIC_CATEGORIES,
  countTeachingDays,
  isTeachingDate,
  normalizeClassDays,
  parseDate,
} from "../lib/academic.js";
import { getPagination, paginationResult } from "../lib/pagination.js";
import { getStudentEnrollment, getTeacherSubject } from "../services/access.service.js";
import { buildEvaluation } from "../services/evaluation.service.js";
import { publishSubjectUpdate, subscribeToSubject } from "../services/realtime.service.js";

function subjectSummary(subject) {
  return {
    id: subject.id,
    code: subject.code,
    name: subject.name,
    semester: subject.semester,
    classroom: subject.classroom,
    calendar: {
      start: subject.calendarStart,
      end: subject.calendarEnd,
      classDays: subject.classDays,
      totalClassDays:
        subject.calendarStart && subject.calendarEnd
          ? countTeachingDays(subject.calendarStart, subject.calendarEnd, subject.classDays)
          : 0,
    },
    rubrics: subject.rubrics.map((rubric) => ({
      category: rubric.category,
      itemCount: rubric.itemCount,
      weight: Number(rubric.weight),
    })),
  };
}

export async function teacherSubjects(req, res) {
  const { page, pageSize, skip, take } = getPagination(req.query);
  const where = { teacherId: req.auth.id, semester: { isCurrent: true } };
  const [subjects, total] = await prisma.$transaction([
    prisma.subject.findMany({
      where,
      include: { semester: true, classroom: true, rubrics: true },
      orderBy: { name: "asc" },
      skip,
      take,
    }),
    prisma.subject.count({ where }),
  ]);
  res.json({
    data: subjects.map(subjectSummary),
    pagination: paginationResult(page, pageSize, total),
  });
}

export async function teacherRoster(req, res) {
  const subjectId = Number(req.params.subjectId);
  if (!Number.isInteger(subjectId)) throw new AppError(400, "ID de materia no válido");
  await getTeacherSubject(req.auth.id, subjectId);
  const { page, pageSize, skip, take } = getPagination(req.query);
  const where = { subjectId };
  const [enrollments, total] = await prisma.$transaction([
    prisma.enrollment.findMany({
      where,
      include: { student: { select: { id: true, name: true, email: true, ci: true } } },
      orderBy: { student: { name: "asc" } },
      skip,
      take,
    }),
    prisma.enrollment.count({ where }),
  ]);
  res.json({
    data: enrollments.map(({ student }) => student),
    pagination: paginationResult(page, pageSize, total),
  });
}

export async function teacherRiskSummary(req, res) {
  const subjectId = Number(req.params.subjectId);
  if (!Number.isInteger(subjectId)) throw new AppError(400, "ID de materia no válido");
  await getTeacherSubject(req.auth.id, subjectId);
  const enrollments = await prisma.enrollment.findMany({
    where: { subjectId },
    include: {
      student: { select: { id: true, name: true, email: true, ci: true } },
      grades: true,
      attendance: true,
      subject: { include: { rubrics: true } },
    },
    orderBy: { student: { name: "asc" } },
  });
  res.json({
    data: enrollments.map((enrollment) => {
      const { gradeSummary, attendanceSummary } = buildEvaluation(enrollment);
      const absencePercentage = attendanceSummary.absencePercentage;
      return {
        student: enrollment.student,
        gradeSummary,
        attendanceSummary,
        risk: absencePercentage > 20 ? "alto" : absencePercentage > 10 ? "medio" : "bajo",
      };
    }),
  });
}

export async function updateCalendar(req, res) {
  const subjectId = Number(req.params.subjectId);
  if (!Number.isInteger(subjectId)) throw new AppError(400, "ID de materia no válido");
  const subject = await getTeacherSubject(req.auth.id, subjectId);
  const start = parseDate(req.body?.start, "start");
  const end = parseDate(req.body?.end, "end");
  const classDays = normalizeClassDays(req.body?.classDays);
  const totalClassDays = countTeachingDays(start, end, classDays);
  if (!totalClassDays) throw new AppError(400, "El calendario debe incluir al menos un día lectivo");

  const attendanceRecords = await prisma.attendance.findMany({
    where: { enrollment: { subjectId } },
    select: { id: true, date: true },
  });
  const invalidRecords = attendanceRecords.filter(
    (record) => !isTeachingDate(record.date, start, end, classDays),
  );
  const changed =
    subject.calendarStart?.toISOString().slice(0, 10) !== start.toISOString().slice(0, 10) ||
    subject.calendarEnd?.toISOString().slice(0, 10) !== end.toISOString().slice(0, 10) ||
    JSON.stringify(subject.classDays) !== JSON.stringify(classDays);
  if (changed && invalidRecords.length && req.body?.confirmDiscardOutOfCalendar !== true) {
    throw new AppError(409, "El cambio dejaría asistencias fuera del nuevo calendario", {
      requiresConfirmation: true,
      attendanceRecordsOutsideCalendar: invalidRecords.length,
    });
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (changed && invalidRecords.length) {
      await tx.attendance.deleteMany({
        where: { id: { in: invalidRecords.map((record) => record.id) } },
      });
    }
    return tx.subject.update({
      where: { id: subjectId },
      data: { calendarStart: start, calendarEnd: end, classDays },
      include: { semester: true, classroom: true, rubrics: true },
    });
  });
  publishSubjectUpdate(subjectId, "calendar.updated");
  res.json({
    data: subjectSummary(updated),
    discardedAttendanceRecords: changed ? invalidRecords.length : 0,
  });
}

function validateRubrics(input) {
  if (!Array.isArray(input) || input.length !== RUBRIC_CATEGORIES.length) {
    throw new AppError(400, "Debes configurar los cuatro rubros académicos");
  }
  const categories = new Set();
  const rubrics = input.map((rubric) => {
    if (!rubric || !RUBRIC_CATEGORIES.includes(rubric.category) || categories.has(rubric.category)) {
      throw new AppError(400, "Cada rubro debe ser único y pertenecer a una categoría válida");
    }
    categories.add(rubric.category);
    if (!Number.isInteger(rubric.itemCount) || rubric.itemCount < 1 || rubric.itemCount > 100) {
      throw new AppError(400, "itemCount debe ser un entero entre 1 y 100");
    }
    const weight = Number(rubric.weight);
    if (!Number.isFinite(weight) || weight < 0 || weight > 100) {
      throw new AppError(400, "El peso de cada rubro debe estar entre 0 y 100");
    }
    return { category: rubric.category, itemCount: rubric.itemCount, weight };
  });
  const totalWeight = rubrics.reduce((total, rubric) => total + rubric.weight, 0);
  if (Math.abs(totalWeight - 100) > 0.001) {
    throw new AppError(400, "La suma de los pesos de los rubros debe ser exactamente 100");
  }
  return rubrics;
}

export async function updateRubrics(req, res) {
  const subjectId = Number(req.params.subjectId);
  if (!Number.isInteger(subjectId)) throw new AppError(400, "ID de materia no válido");
  await getTeacherSubject(req.auth.id, subjectId);
  const rubrics = validateRubrics(req.body?.rubrics);

  const updatedRubrics = await prisma.$transaction(async (tx) => {
    const result = [];
    for (const rubric of rubrics) {
      const saved = await tx.rubric.upsert({
        where: { subjectId_category: { subjectId, category: rubric.category } },
        create: { subjectId, ...rubric },
        update: { itemCount: rubric.itemCount, weight: rubric.weight },
      });
      await tx.grade.deleteMany({
        where: { rubricId: saved.id, itemNumber: { gt: rubric.itemCount } },
      });
      result.push(saved);
    }
    return result;
  });
  publishSubjectUpdate(subjectId, "rubrics.updated");
  res.json({
    data: updatedRubrics.map(({ category, itemCount, weight }) => ({
      category,
      itemCount,
      weight: Number(weight),
    })),
  });
}

function requireNonEmptyArray(value, name) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 500) {
    throw new AppError(400, `${name} debe ser una lista de 1 a 500 registros`);
  }
}

async function validateSubjectEnrollments(subjectId, studentIds) {
  const enrollments = await prisma.enrollment.findMany({
    where: { subjectId, studentId: { in: [...new Set(studentIds)] } },
    select: { id: true, studentId: true },
  });
  const found = new Set(enrollments.map((enrollment) => enrollment.studentId));
  const missing = [...new Set(studentIds)].filter((id) => !found.has(id));
  if (missing.length) {
    throw new AppError(400, "Uno o más estudiantes no están inscritos en esta materia", {
      studentIds: missing,
    });
  }
  return enrollments;
}

export async function updateGrades(req, res) {
  const subjectId = Number(req.params.subjectId);
  if (!Number.isInteger(subjectId)) throw new AppError(400, "ID de materia no válido");
  await getTeacherSubject(req.auth.id, subjectId);
  const entries = req.body?.grades;
  requireNonEmptyArray(entries, "grades");
  const rubrics = await prisma.rubric.findMany({ where: { subjectId } });
  if (rubrics.length !== RUBRIC_CATEGORIES.length) {
    throw new AppError(409, "Configura los rubros de la materia antes de registrar calificaciones");
  }
  const rubricByCategory = new Map(rubrics.map((rubric) => [rubric.category, rubric]));
  const seen = new Set();
  for (const entry of entries) {
    if (
      !entry ||
      typeof entry !== "object" ||
      !Number.isInteger(entry.studentId) ||
      !rubricByCategory.has(entry.category)
    ) {
      throw new AppError(400, "Cada calificación requiere studentId y una categoría válida");
    }
    const rubric = rubricByCategory.get(entry.category);
    if (!Number.isInteger(entry.itemNumber) || entry.itemNumber < 1 || entry.itemNumber > rubric.itemCount) {
      throw new AppError(400, "itemNumber está fuera del rango configurado para el rubro");
    }
    if (typeof entry.score !== "number" || !Number.isFinite(entry.score) || entry.score < 0 || entry.score > 100) {
      throw new AppError(400, "Cada calificación debe estar entre 0 y 100 puntos");
    }
    const uniqueKey = `${entry.studentId}:${entry.category}:${entry.itemNumber}`;
    if (seen.has(uniqueKey)) throw new AppError(400, "No repitas un ítem en la misma solicitud");
    seen.add(uniqueKey);
  }
  const enrollments = await validateSubjectEnrollments(
    subjectId,
    entries.map((entry) => entry.studentId),
  );
  const enrollmentByStudent = new Map(enrollments.map((entry) => [entry.studentId, entry.id]));

  await prisma.$transaction(
    entries.map((entry) =>
      prisma.grade.upsert({
        where: {
          enrollmentId_rubricId_itemNumber: {
            enrollmentId: enrollmentByStudent.get(entry.studentId),
            rubricId: rubricByCategory.get(entry.category).id,
            itemNumber: entry.itemNumber,
          },
        },
        create: {
          enrollmentId: enrollmentByStudent.get(entry.studentId),
          rubricId: rubricByCategory.get(entry.category).id,
          itemNumber: entry.itemNumber,
          score: entry.score,
        },
        update: { score: entry.score },
      }),
    ),
  );
  publishSubjectUpdate(subjectId, "grades.updated");
  res.json({ message: "Calificaciones guardadas", updatedItems: entries.length });
}

function toPrismaAttendanceStatus(status) {
  const statusMap = {
    Presente: "PRESENTE",
    Falta: "FALTA",
    Retraso: "RETRASO",
    Licencia: "LICENCIA",
  };
  return statusMap[status];
}

export async function updateAttendance(req, res) {
  const subjectId = Number(req.params.subjectId);
  if (!Number.isInteger(subjectId)) throw new AppError(400, "ID de materia no válido");
  const subject = await getTeacherSubject(req.auth.id, subjectId);
  if (!subject.calendarStart || !subject.calendarEnd || subject.classDays.length === 0) {
    throw new AppError(409, "Configura el calendario de la materia antes de registrar asistencias");
  }
  const entries = req.body?.attendance;
  requireNonEmptyArray(entries, "attendance");
  const seen = new Set();
  const parsedEntries = entries.map((entry) => {
    if (
      !entry ||
      typeof entry !== "object" ||
      !Number.isInteger(entry.studentId) ||
      !ATTENDANCE_STATUSES.includes(entry.status)
    ) {
      throw new AppError(400, "Cada asistencia requiere studentId y un estado válido");
    }
    const date = parseDate(entry.date, "date");
    if (!isTeachingDate(date, subject.calendarStart, subject.calendarEnd, subject.classDays)) {
      throw new AppError(400, "La fecha no pertenece a los días lectivos configurados");
    }
    const uniqueKey = `${entry.studentId}:${entry.date}`;
    if (seen.has(uniqueKey)) throw new AppError(400, "No repitas una asistencia en la misma solicitud");
    seen.add(uniqueKey);
    return { ...entry, date, statusValue: toPrismaAttendanceStatus(entry.status) };
  });
  const enrollments = await validateSubjectEnrollments(
    subjectId,
    parsedEntries.map((entry) => entry.studentId),
  );
  const enrollmentByStudent = new Map(enrollments.map((entry) => [entry.studentId, entry.id]));

  await prisma.$transaction(
    parsedEntries.map((entry) =>
      prisma.attendance.upsert({
        where: {
          enrollmentId_date: {
            enrollmentId: enrollmentByStudent.get(entry.studentId),
            date: entry.date,
          },
        },
        create: {
          enrollmentId: enrollmentByStudent.get(entry.studentId),
          date: entry.date,
          status: entry.statusValue,
        },
        update: { status: entry.statusValue },
      }),
    ),
  );
  publishSubjectUpdate(subjectId, "attendance.updated");
  res.json({ message: "Asistencias guardadas", updatedItems: parsedEntries.length });
}

export async function studentSubjects(req, res) {
  const { page, pageSize, skip, take } = getPagination(req.query);
  const where = { studentId: req.auth.id, subject: { semester: { isCurrent: true } } };
  const [enrollments, total] = await prisma.$transaction([
    prisma.enrollment.findMany({
      where,
      include: {
        subject: {
          include: {
            semester: true,
            classroom: true,
            teacher: { select: { id: true, name: true } },
            rubrics: true,
          },
        },
        grades: true,
        attendance: true,
      },
      orderBy: { subject: { name: "asc" } },
      skip,
      take,
    }),
    prisma.enrollment.count({ where }),
  ]);
  res.json({
    data: enrollments.map((enrollment) => ({
      ...subjectSummary(enrollment.subject),
      teacher: enrollment.subject.teacher,
      ...buildEvaluation(enrollment),
    })),
    pagination: paginationResult(page, pageSize, total),
  });
}

export async function studentSubjectDetails(req, res) {
  const subjectId = Number(req.params.subjectId);
  if (!Number.isInteger(subjectId)) throw new AppError(400, "ID de materia no válido");
  const enrollment = await getStudentEnrollment(req.auth.id, subjectId);
  const gradeByRubric = new Map();
  for (const grade of enrollment.grades) {
    if (!gradeByRubric.has(grade.rubricId)) gradeByRubric.set(grade.rubricId, []);
    gradeByRubric.get(grade.rubricId).push({
      itemNumber: grade.itemNumber,
      score: Number(grade.score),
      updatedAt: grade.updatedAt,
    });
  }
  const subject = subjectSummary(enrollment.subject);
  const evaluation = buildEvaluation(enrollment);
  res.json({
    data: {
      ...subject,
      teacher: enrollment.subject.teacher,
      grades: enrollment.subject.rubrics.map((rubric) => ({
        category: rubric.category,
        items: gradeByRubric.get(rubric.id) ?? [],
      })),
      attendance: enrollment.attendance.map((item) => ({
        date: item.date,
        status: item.status,
      })),
      ...evaluation,
    },
  });
}

export async function subjectEvents(req, res) {
  const subjectId = Number(req.query.subjectId);
  if (!Number.isInteger(subjectId)) throw new AppError(400, "subjectId es obligatorio");

  if (req.auth.role === "docente") {
    await getTeacherSubject(req.auth.id, subjectId);
  } else {
    await getStudentEnrollment(req.auth.id, subjectId);
  }

  res.status(200);
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });
  res.flushHeaders();
  res.write(`event: connected\ndata: ${JSON.stringify({ subjectId })}\n\n`);
  const unsubscribe = subscribeToSubject(subjectId, res);
  const heartbeat = setInterval(() => res.write(": heartbeat\n\n"), 25000);
  req.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
}
