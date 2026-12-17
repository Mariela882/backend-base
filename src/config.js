import "dotenv/config";

const isProduction = process.env.NODE_ENV === "production";
const developmentOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
  "http://localhost:8888",
];
const configuredOrigins = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean)
  .map((origin) => {
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error("Cada valor de CORS_ORIGINS debe ser un origen válido, sin ruta.");
    }
    if (parsed.origin !== origin || parsed.pathname !== "/" || parsed.search || parsed.hash) {
      throw new Error("Cada valor de CORS_ORIGINS debe ser un origen válido, sin ruta.");
    }
    if (isProduction && parsed.protocol !== "https:") {
      throw new Error("CORS_ORIGINS debe contener orígenes HTTPS en producción.");
    }
    return parsed.origin;
  });

if (isProduction) {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL es obligatoria en producción.");
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET debe tener al menos 32 caracteres en producción.");
  }
  if (configuredOrigins.length === 0) {
    throw new Error("CORS_ORIGINS debe incluir el origen HTTPS del frontend en producción.");
  }
}

export const port = process.env.PORT || 3000;
export const allowedOrigins = new Set(configuredOrigins);

if (!isProduction) {
  developmentOrigins.forEach((origin) => allowedOrigins.add(origin));
}
