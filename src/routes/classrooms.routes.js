import { Router } from "express";
import { listClassrooms } from "../controllers/workflow.controller.js";
import { authenticate } from "../middlewares/authenticate.js";

const router = Router();

router.get("/", authenticate, listClassrooms);

export default router;
