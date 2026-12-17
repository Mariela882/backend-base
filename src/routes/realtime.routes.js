import { Router } from "express";
import { subjectEvents } from "../controllers/academic.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorizeRole } from "../middlewares/authorize-role.js";

const router = Router();

router.get("/events", authenticate, authorizeRole("docente", "estudiante"), subjectEvents);

export default router;
