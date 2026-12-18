import { Router } from "express";
import { verifyStudentCertificate } from "../controllers/workflow.controller.js";

const router = Router();

router.get("/verify/:token", verifyStudentCertificate);

export default router;
