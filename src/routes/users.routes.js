import { Router } from "express";
import { createStudent, listStudents } from "../controllers/workflow.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorizeRole } from "../middlewares/authorize-role.js";

const router = Router();

router.use(authenticate, authorizeRole("docente"));
router.get("/students", listStudents);
router.post("/students", createStudent);

export default router;
