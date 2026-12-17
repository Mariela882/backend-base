import { Router } from "express";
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

export default router;
