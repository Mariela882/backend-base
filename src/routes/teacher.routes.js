import { Router } from "express";
import {
  createStudent,
  createSubject,
  decideLicenseRequest,
  listClassrooms,
  teacherLicenseRequests,
} from "../controllers/workflow.controller.js";
import {
  teacherRoster,
  teacherRiskSummary,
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
router.get("/classrooms", listClassrooms);
router.post("/subjects", createSubject);
router.get("/subjects", teacherSubjects);
router.get("/subjects/:subjectId/students", teacherRoster);
router.get("/subjects/:subjectId/risk", teacherRiskSummary);
router.post("/students", createStudent);
router.get("/licenses", teacherLicenseRequests);
router.patch("/licenses/:licenseId", decideLicenseRequest);
router.put("/subjects/:subjectId/calendar", updateCalendar);
router.put("/subjects/:subjectId/rubrics", updateRubrics);
router.put("/subjects/:subjectId/grades", updateGrades);
router.put("/subjects/:subjectId/attendance", updateAttendance);

export default router;
