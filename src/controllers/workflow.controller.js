import prisma from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { hashPassword } from "../lib/auth.js";
import { parseLicenseReason } from "../lib/license.js";
import { createCertificateToken, verifyCertificateToken } from "../lib/certificate-token.js";
import { parseDate } from "../lib/academic.js";
import { getPagination, paginationResult } from "../lib/pagination.js";
import { validateProof } from "../lib/media-proof.js";
import { getStudentEnrollment, getTeacherSubject } from "../services/access.service.js";

const DEFAULT_RUBRICS = [
  { category: "ACTIVIDADES", itemCount: 4, weight: 40 },
  { category: "EXAMENES", itemCount: 2, weight: 30 },
  { category: "PROYECTOS", itemCount: 2, weight: 20 },
  { category: "PARTICIPACION", itemCount: 2, weight: 10 },
];

function requiredText(value, label) {
  if (typeof value !== "string" || !value.trim()) {
    throw new AppError(400, `${label} es obligatorio`);
  }
  return value.trim();
}

function licenseView(request, englishStatus = false) {
  const status = englishStatus
    ? {
        PENDIENTE: "PENDING",
        APROBADA: "APPROVED",
        RECHAZADA: "REJECTED",
        NEEDS_PROOF: "NEEDS_PROOF",
      }[request.status] ?? request.status
    : request.status;
  return {
    id: request.id,
    reason: request.reason,
    status,
    date: request.date,
    proofUrl: request.proofUrl,
    proofType: request.proofType,
    createdAt: request.createdAt,
    decidedAt: request.decidedAt,
    student: request.student
      ? { id: request.student.id, name: request.student.name, email: request.student.email, ci: request.student.ci }
      : undefined,
    subject: { id: request.subject.id, code: request.subject.code, name: request.subject.name },
  };
}

export async function listClassrooms(_req, res) {
  const classrooms = await prisma.classroom.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  res.json({ data: classrooms });
}

export async function createSubject(req, res) {
  const code = requiredText(req.body?.code, "El código");
  const name = requiredText(req.body?.name, "El nombre");
  const classroomId = Number(req.body?.classroomId);
  if (!Number.isInteger(classroomId) || classroomId < 1) {
    throw new AppError(400, "Selecciona un aula válida");
  }
  const requestedSemesterId = req.body?.semesterId;
  let semester;
  if (requestedSemesterId !== undefined && requestedSemesterId !== null && requestedSemesterId !== "") {
    const semesterId = Number(requestedSemesterId);
    if (!Number.isInteger(semesterId) || semesterId < 1) {
      throw new AppError(400, "Selecciona un semestre válido");
    }
    semester = await prisma.semester.findUnique({ where: { id: semesterId } });
    if (!semester) throw new AppError(400, "El semestre seleccionado no existe");
  } else {
    semester = await prisma.semester.findFirst({
      where: { isCurrent: true },
      orderBy: { startsAt: "desc" },
    });
    if (!semester) {
      semester = await prisma.semester.findFirst({ orderBy: { startsAt: "desc" } });
    }
  }
  if (!semester) throw new AppError(409, "No hay semestres disponibles para crear la materia");
  const classroom = await prisma.classroom.findUnique({ where: { id: classroomId } });
  if (!classroom) throw new AppError(400, "El aula seleccionada no existe");

  const subject = await prisma.subject.create({
    data: {
      code,
      name,
      teacherId: req.auth.id,
      semesterId: semester.id,
      classroomId,
      rubrics: { create: DEFAULT_RUBRICS },
    },
    include: { semester: true, classroom: true, rubrics: true },
  });
  res.status(201).json({
    data: {
      id: subject.id,
      code: subject.code,
      name: subject.name,
      semester: subject.semester,
      classroom: subject.classroom,
      calendar: { start: subject.calendarStart, end: subject.calendarEnd, classDays: subject.classDays, totalClassDays: 0 },
      rubrics: subject.rubrics.map(({ category, itemCount, weight }) => ({
        category,
        itemCount,
        weight: Number(weight),
      })),
    },
  });
}

export async function createStudent(req, res) {
  const name = requiredText(req.body?.name, "El nombre");
  const email = requiredText(req.body?.email, "El correo").toLowerCase();
  const ci = requiredText(req.body?.ci, "El C.I.");
  const password = req.body?.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AppError(400, "Ingresa un correo electrónico válido");
  }
  if (typeof password !== "string" || password.length < 8) {
    throw new AppError(400, "La contraseña debe tener al menos 8 caracteres");
  }
  const existingUser = await prisma.user.findFirst({
    where: {
      OR: [{ email: { equals: email, mode: "insensitive" } }, { ci }],
    },
    select: { email: true, ci: true },
  });
  if (existingUser) {
    throw new AppError(
      409,
      existingUser.email.toLowerCase() === email
        ? "Ya existe un usuario con este correo"
        : "Ya existe un usuario con este C.I.",
    );
  }

  const subjectId = req.body?.subjectId;
  let subject = null;
  if (subjectId !== undefined && subjectId !== null && subjectId !== "") {
    const parsedSubjectId = Number(subjectId);
    if (!Number.isInteger(parsedSubjectId) || parsedSubjectId < 1) {
      throw new AppError(400, "ID de materia no válido");
    }
    subject = await getTeacherSubject(req.auth.id, parsedSubjectId);
  }

  const passwordHash = await hashPassword(password);
  const student = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name,
        email,
        ci,
        passwordHash,
        role: "estudiante",
      },
      select: { id: true, name: true, email: true, ci: true },
    });
    if (subject) {
      await tx.enrollment.create({
        data: { studentId: created.id, subjectId: subject.id },
      });
    }
    return created;
  });
  res.status(201).json({ data: student, subject: subject ? { id: subject.id, name: subject.name } : null });
}

export async function listStudents(req, res) {
  const { page, pageSize, skip, take } = getPagination(req.query);
  const where = { role: "estudiante" };
  const [students, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      select: { id: true, name: true, email: true, ci: true },
      orderBy: { name: "asc" },
      skip,
      take,
    }),
    prisma.user.count({ where }),
  ]);
  res.json({ data: students, pagination: paginationResult(page, pageSize, total) });
}

export async function createLicenseRequest(req, res) {
  const subjectId = Number(req.body?.subjectId);
  if (!Number.isInteger(subjectId) || subjectId < 1) {
    throw new AppError(400, "Selecciona una materia válida");
  }
  const reason = parseLicenseReason(req.body?.reason);
  await getStudentEnrollment(req.auth.id, subjectId);
  const request = await prisma.leaveRequest.create({
    data: { studentId: req.auth.id, subjectId, reason },
    include: { subject: true },
  });
  res.status(201).json({ data: licenseView(request) });
}

export async function createLeaveRequest(req, res) {
  const subjectId = Number(req.body?.subjectId);
  if (!Number.isInteger(subjectId) || subjectId < 1) {
    throw new AppError(400, "Selecciona una materia válida");
  }
  const reason = parseLicenseReason(req.body?.reason);
  const date = parseDate(req.body?.date, "date");
  const proof = validateProof({
    proofDataUrl: req.body?.proofDataUrl,
    proofUrl: req.body?.proofUrl,
    proofType: req.body?.proofType,
  });
  await getStudentEnrollment(req.auth.id, subjectId);
  const request = await prisma.leaveRequest.create({
    data: {
      studentId: req.auth.id,
      subjectId,
      date,
      reason,
      ...proof,
    },
    include: { subject: true },
  });
  res.status(201).json({ data: licenseView(request, true) });
}

export async function studentLicenseRequests(req, res) {
  const requests = await prisma.leaveRequest.findMany({
    where: { studentId: req.auth.id },
    include: { subject: true },
    orderBy: { createdAt: "desc" },
  });
  res.json({ data: requests.map(licenseView) });
}

export async function mineLeaveRequests(req, res) {
  const requests = await prisma.leaveRequest.findMany({
    where: { studentId: req.auth.id },
    include: { subject: true },
    orderBy: { createdAt: "desc" },
  });
  res.json({ data: requests.map((request) => licenseView(request, true)) });
}

export async function pendingLeaveRequests(req, res) {
  const where = { subject: { teacherId: req.auth.id }, status: "PENDIENTE" };
  const [requests, pendingCount] = await prisma.$transaction([
    prisma.leaveRequest.findMany({
      where,
      include: {
        student: { select: { id: true, name: true, email: true, ci: true } },
        subject: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.leaveRequest.count({ where }),
  ]);
  res.json({ data: requests.map((request) => licenseView(request, true)), pendingCount });
}

export async function teacherLicenseRequests(req, res) {
  const requests = await prisma.leaveRequest.findMany({
    where: { subject: { teacherId: req.auth.id } },
    include: { student: { select: { id: true, name: true, email: true, ci: true } }, subject: true },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });
  res.json({ data: requests.map(licenseView) });
}

export async function decideLicenseRequest(req, res) {
  const requestId = Number(req.params.licenseId);
  if (!Number.isInteger(requestId) || requestId < 1) {
    throw new AppError(400, "ID de solicitud no válido");
  }

  const status = req.body?.status;
  const statusValue = { aprobada: "APROBADA", rechazada: "RECHAZADA" }[status];
  if (!statusValue) throw new AppError(400, "La decisión debe ser aprobada o rechazada");

  const license = await prisma.leaveRequest.findFirst({
    where: { id: requestId, subject: { teacherId: req.auth.id } },
  });
  if (!license) throw new AppError(404, "Solicitud no encontrada");
  const updated = await prisma.leaveRequest.updateMany({
    where: { id: requestId, status: "PENDIENTE" },
    data: { status: statusValue, decidedAt: new Date() },
  });
  if (!updated.count) throw new AppError(409, "Esta solicitud ya fue atendida");
  const result = await prisma.leaveRequest.findUnique({
    where: { id: requestId },
    include: { student: { select: { id: true, name: true, email: true, ci: true } }, subject: true },
  });
  res.json({ data: licenseView(result) });
}

export async function reviewLeaveRequest(req, res) {
  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId) || requestId < 1) {
    throw new AppError(400, "ID de solicitud no válido");
  }
  const statusValue = {
    APPROVED: "APROBADA",
    REJECTED: "RECHAZADA",
    NEEDS_PROOF: "NEEDS_PROOF",
  }[req.body?.status];
  if (!statusValue) {
    throw new AppError(400, "El estado debe ser APPROVED, REJECTED o NEEDS_PROOF");
  }

  const result = await prisma.$transaction(async (tx) => {
    const license = await tx.leaveRequest.findFirst({
      where: { id: requestId, subject: { teacherId: req.auth.id } },
    });
    if (!license) throw new AppError(404, "Solicitud no encontrada");
    const updated = await tx.leaveRequest.updateMany({
      where: { id: requestId, status: "PENDIENTE" },
      data: { status: statusValue, decidedAt: new Date() },
    });
    if (!updated.count) throw new AppError(409, "Esta solicitud ya fue atendida");

    if (statusValue === "APROBADA") {
      if (!license.date) {
        throw new AppError(409, "La solicitud no tiene una fecha de inasistencia para registrar");
      }
      const enrollment = await tx.enrollment.findUnique({
        where: {
          studentId_subjectId: {
            studentId: license.studentId,
            subjectId: license.subjectId,
          },
        },
        select: { id: true },
      });
      if (!enrollment) throw new AppError(409, "El estudiante ya no está inscrito en esta materia");
      await tx.attendance.upsert({
        where: { enrollmentId_date: { enrollmentId: enrollment.id, date: license.date } },
        create: { enrollmentId: enrollment.id, date: license.date, status: "LICENCIA" },
        update: { status: "LICENCIA" },
      });
    }

    return tx.leaveRequest.findUnique({
      where: { id: requestId },
      include: {
        student: { select: { id: true, name: true, email: true, ci: true } },
        subject: true,
      },
    });
  });

  res.json({ data: licenseView(result, true) });
}

export async function resubmitLeaveProof(req, res) {
  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId) || requestId < 1) {
    throw new AppError(400, "ID de solicitud no válido");
  }
  const proof = validateProof({ proofDataUrl: req.body?.proofDataUrl });
  if (!proof.proofUrl) throw new AppError(400, "Adjunta una foto o video como justificativo");
  const updated = await prisma.leaveRequest.updateMany({
    where: { id: requestId, studentId: req.auth.id, status: "NEEDS_PROOF" },
    data: { ...proof, status: "PENDIENTE", decidedAt: null },
  });
  if (!updated.count) throw new AppError(404, "La solicitud no existe o no está esperando justificativo");
  const result = await prisma.leaveRequest.findUnique({
    where: { id: requestId },
    include: { subject: true },
  });
  res.json({ data: licenseView(result, true) });
}

export async function createStudentCertificate(req, res) {
  const subjectId = Number(req.params.subjectId);
  if (!Number.isInteger(subjectId) || subjectId < 1) {
    throw new AppError(400, "ID de materia no válido");
  }
  await getStudentEnrollment(req.auth.id, subjectId);
  const token = createCertificateToken({ studentId: req.auth.id, subjectId });
  res.status(201).json({ data: { token } });
}

export async function verifyStudentCertificate(req, res) {
  let claims;
  try {
    claims = verifyCertificateToken(req.params.token);
  } catch (error) {
    throw new AppError(400, error.message);
  }
  const enrollment = await prisma.enrollment.findFirst({
    where: {
      studentId: claims.studentId,
      subjectId: claims.subjectId,
    },
    include: {
      student: { select: { name: true } },
      subject: { include: { semester: true, classroom: true } },
    },
  });
  if (!enrollment) throw new AppError(404, "La inscripción de esta constancia ya no está vigente");
  res.json({
    data: {
      student: enrollment.student,
      subject: {
        code: enrollment.subject.code,
        name: enrollment.subject.name,
        semester: enrollment.subject.semester.name,
        classroom: enrollment.subject.classroom.name,
      },
      issuedAt: new Date(claims.issuedAt * 1000).toISOString(),
      expiresAt: new Date(claims.expiresAt * 1000).toISOString(),
    },
  });
}
