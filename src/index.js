import { allowedOrigins, port } from "./config.js";
import express from "express";
import cors from "cors";
import prisma from "./lib/prisma.js";
import authRoutes from "./routes/auth.routes.js";
import teacherRoutes from "./routes/teacher.routes.js";
import studentRoutes from "./routes/student.routes.js";
import realtimeRoutes from "./routes/realtime.routes.js";
import classroomsRoutes from "./routes/classrooms.routes.js";
import usersRoutes from "./routes/users.routes.js";
import subjectsRoutes from "./routes/subjects.routes.js";
import leavesRoutes from "./routes/leaves.routes.js";
import certificatesRoutes from "./routes/certificates.routes.js";
import { errorHandler } from "./middlewares/error-handler.js";

const app = express();

app.use(
  cors({
    origin(origin, callback) {
      callback(null, !origin || allowedOrigins.has(origin));
    },
  }),
);
app.use(express.json({ limit: "14mb" }));

app.get("/api/health", async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({
    status: "ok",
    database: "connected",
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/teacher", teacherRoutes);
app.use("/api/student", studentRoutes);
app.use("/api/realtime", realtimeRoutes);
app.use("/api/classrooms", classroomsRoutes);
app.use("/api/users", usersRoutes);
app.use("/api/subjects", subjectsRoutes);
app.use("/api/leaves", leavesRoutes);
app.use("/api/certificates", certificatesRoutes);

app.use((_req, res) => res.status(404).json({ error: "Ruta no encontrada" }));
app.use(errorHandler);

app.listen(port, () => {
  console.log(`Servidor escuchando en el puerto ${port}`);
});
