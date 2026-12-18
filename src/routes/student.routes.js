import { Router } from "express";
import {
  createStudentCertificate,
  createLicenseRequest,
  studentLicenseRequests,
} from "../controllers/workflow.controller.js";
import {
  studentSubjectDetails,
  studentSubjects,
} from "../controllers/academic.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorizeRole } from "../middlewares/authorize-role.js";

const router = Router();

router.use(authenticate, authorizeRole("estudiante"));
router.get("/subjects", studentSubjects);
router.get("/subjects/:subjectId", studentSubjectDetails);
router.get("/licenses", studentLicenseRequests);
router.post("/licenses", createLicenseRequest);
router.post("/certificates/:subjectId", createStudentCertificate);

export default router;
