import { AppError } from "../lib/errors.js";
import { verifyToken } from "../lib/auth.js";

export function authenticate(req, _res, next) {
  const authorization = req.headers.authorization;
  if (!authorization || !authorization.startsWith("Bearer ")) {
    return next(new AppError(401, "Se requiere un token de acceso"));
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    return next(new Error("JWT_SECRET debe tener al menos 32 caracteres"));
  }

  try {
    req.auth = verifyToken(authorization.slice(7));
  } catch {
    return next(new AppError(401, "Token inválido o expirado"));
  }
  next();
}
