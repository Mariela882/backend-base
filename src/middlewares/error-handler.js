import { AppError } from "../lib/errors.js";

export function errorHandler(error, _req, res, _next) {
  if (error instanceof AppError) {
    return res.status(error.status).json({
      error: error.message,
      ...(error.details ? { details: error.details } : {}),
    });
  }

  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({ error: "El cuerpo de la solicitud no contiene JSON válido" });
  }
  if (error?.type === "entity.too.large") {
    return res.status(413).json({ error: "El cuerpo de la solicitud supera el tamaño permitido" });
  }
  if (error?.code === "P2021" && String(error.meta?.table ?? "").includes("LeaveRequest")) {
    return res.status(503).json({
      error: "La tabla de licencias no está sincronizada; ejecuta npm run db:push",
    });
  }
  if (error?.code === "P2002") {
    return res.status(409).json({ error: "El registro ya existe" });
  }
  if (error?.code === "P2003") {
    return res.status(400).json({ error: "La operación referencia un registro inexistente" });
  }

  console.error("Error interno de la API:", error);
  res.status(500).json({ error: "Error interno del servidor" });
}
