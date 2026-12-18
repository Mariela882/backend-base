import { Router } from "express";
import {
  createLeaveRequest,
  mineLeaveRequests,
  pendingLeaveRequests,
  reviewLeaveRequest,
  resubmitLeaveProof,
} from "../controllers/workflow.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { authorizeRole } from "../middlewares/authorize-role.js";

const router = Router();

router.post("/", authenticate, authorizeRole("estudiante"), createLeaveRequest);
router.get("/mine", authenticate, authorizeRole("estudiante"), mineLeaveRequests);
router.get("/pending", authenticate, authorizeRole("docente"), pendingLeaveRequests);
router.patch("/:id/review", authenticate, authorizeRole("docente"), reviewLeaveRequest);
router.patch("/:id/proof", authenticate, authorizeRole("estudiante"), resubmitLeaveProof);

export default router;
