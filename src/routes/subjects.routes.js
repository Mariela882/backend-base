import { Router } from "express";
import { createSubject } from "../controllers/workflow.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorizeRole } from "../middlewares/authorize-role.js";

const router = Router();

router.post("/", authenticate, authorizeRole("docente"), createSubject);

export default router;
