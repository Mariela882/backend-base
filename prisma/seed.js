import prisma from "../src/lib/prisma.js";
import { hashPassword } from "../src/lib/auth.js";

const demoPassword = {
  teacher: "Docente2026!",
  student: "Estudiante2026!",
};

async function seed() {
  const teacherPassword = await hashPassword(demoPassword.teacher);
  const studentPassword = await hashPassword(demoPassword.student);
  const teacher = await prisma.user.upsert({
    where: { email: "docente@academico.test" },
    update: { name: "Docente de Prueba", role: "docente", passwordHash: teacherPassword },
    create: {
      name: "Docente de Prueba",
      email: "docente@academico.test",
      role: "docente",
      passwordHash: teacherPassword,
    },
  });

  const students = [];
  for (const student of [
    { email: "estudiante1@academico.test", name: "Ana Estudiante", ci: "9000001" },
    { email: "estudiante2@academico.test", name: "Luis Estudiante", ci: "9000002" },
    { email: "estudiante3@academico.test", name: "María Estudiante", ci: "9000003" },
  ]) {
    students.push(
      await prisma.user.upsert({
        where: { email: student.email },
        update: {
          name: student.name,
          ci: student.ci,
          role: "estudiante",
          passwordHash: studentPassword,
        },
        create: {
          ...student,
          role: "estudiante",
          passwordHash: studentPassword,
        },
      }),
    );
  }

  const semester = await prisma.semester.upsert({
    where: { code: "2026-2" },
    update: {
      name: "Segundo semestre 2026",
      startsAt: new Date("2026-08-03T00:00:00.000Z"),
      endsAt: new Date("2026-12-18T00:00:00.000Z"),
      isCurrent: true,
    },
    create: {
      code: "2026-2",
      name: "Segundo semestre 2026",
      startsAt: new Date("2026-08-03T00:00:00.000Z"),
      endsAt: new Date("2026-12-18T00:00:00.000Z"),
      isCurrent: true,
    },
  });
  await prisma.semester.updateMany({
    where: { id: { not: semester.id }, isCurrent: true },
    data: { isCurrent: false },
  });

  const classroomA = await prisma.classroom.upsert({
    where: { name: "Aula 101" },
    update: { capacity: 35 },
    create: { name: "Aula 101", capacity: 35 },
  });
  const classroomB = await prisma.classroom.upsert({
    where: { name: "Laboratorio 202" },
    update: { capacity: 25 },
    create: { name: "Laboratorio 202", capacity: 25 },
  });

  const defaultRubrics = [
    { category: "ACTIVIDADES", itemCount: 4, weight: 40 },
    { category: "EXAMENES", itemCount: 2, weight: 30 },
    { category: "PROYECTOS", itemCount: 2, weight: 20 },
    { category: "PARTICIPACION", itemCount: 2, weight: 10 },
  ];
  const subjectConfigs = [
    { code: "INF-101", name: "Fundamentos de Backend", classroomId: classroomA.id },
    { code: "INF-202", name: "Bases de Datos I", classroomId: classroomB.id },
  ];

  for (const config of subjectConfigs) {
    const subject = await prisma.subject.upsert({
      where: { code: config.code },
      update: {
        name: config.name,
        teacherId: teacher.id,
        semesterId: semester.id,
        classroomId: config.classroomId,
        calendarStart: semester.startsAt,
        calendarEnd: semester.endsAt,
        classDays: [1, 3, 5],
      },
      create: {
        ...config,
        teacherId: teacher.id,
        semesterId: semester.id,
        calendarStart: semester.startsAt,
        calendarEnd: semester.endsAt,
        classDays: [1, 3, 5],
      },
    });

    const rubrics = [];
    for (const rubric of defaultRubrics) {
      rubrics.push(
        await prisma.rubric.upsert({
          where: { subjectId_category: { subjectId: subject.id, category: rubric.category } },
          update: { itemCount: rubric.itemCount, weight: rubric.weight },
          create: { subjectId: subject.id, ...rubric },
        }),
      );
    }

    for (const [studentIndex, student] of students.entries()) {
      const enrollment = await prisma.enrollment.upsert({
        where: { studentId_subjectId: { studentId: student.id, subjectId: subject.id } },
        update: {},
        create: { studentId: student.id, subjectId: subject.id },
      });

      for (const rubric of rubrics) {
        const score = studentIndex === 0 ? 45 : studentIndex === 1 ? 75 : 0;
        const itemCount = studentIndex === 2 && rubric.category !== "ACTIVIDADES" ? 0 : rubric.itemCount;
        for (let itemNumber = 1; itemNumber <= itemCount; itemNumber += 1) {
          const itemScore = studentIndex === 2 ? 90 : score;
          await prisma.grade.upsert({
            where: {
              enrollmentId_rubricId_itemNumber: {
                enrollmentId: enrollment.id,
                rubricId: rubric.id,
                itemNumber,
              },
            },
            update: { score: itemScore },
            create: {
              enrollmentId: enrollment.id,
              rubricId: rubric.id,
              itemNumber,
              score: itemScore,
            },
          });
        }
      }

      const classDates = [];
      for (
        const date = new Date(`${semester.startsAt.toISOString().slice(0, 10)}T00:00:00.000Z`);
        date <= semester.endsAt;
        date.setUTCDate(date.getUTCDate() + 1)
      ) {
        if ([1, 3, 5].includes(date.getUTCDay())) classDates.push(new Date(date));
      }
      const attendanceDates = studentIndex === 0 ? classDates.slice(0, 14) : classDates.slice(0, 3);
      for (const [dateIndex, date] of attendanceDates.entries()) {
        const status =
          studentIndex === 0
            ? "FALTA"
            : dateIndex === 0
              ? "PRESENTE"
              : dateIndex === 1
                ? "RETRASO"
                : "LICENCIA";
        await prisma.attendance.upsert({
          where: { enrollmentId_date: { enrollmentId: enrollment.id, date } },
          update: { status },
          create: { enrollmentId: enrollment.id, date, status },
        });
      }
    }
  }

  console.log("Semillas listas: 1 docente, 3 estudiantes, 2 materias y datos de prueba.");
}

seed()
  .catch((error) => {
    console.error("No se pudieron cargar las semillas:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
