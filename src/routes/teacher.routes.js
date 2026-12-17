import { Router } from "express";
import {
  teacherRoster,
  teacherSubjects,
  updateAttendance,
  updateCalendar,
  updateGrades,
  updateRubrics,
} from "../controllers/academic.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorizeRole } from "../middlewares/authorize-role.js";

const router = Router();

router.use(authenticate, authorizeRole("docente"));
router.get("/subjects", teacherSubjects);
router.get("/subjects/:subjectId/students", teacherRoster);
router.put("/subjects/:subjectId/calendar", updateCalendar);
router.put("/subjects/:subjectId/rubrics", updateRubrics);
router.put("/subjects/:subjectId/grades", updateGrades);
router.put("/subjects/:subjectId/attendance", updateAttendance);

export default router;
