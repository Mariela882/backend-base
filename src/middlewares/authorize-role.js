import { AppError } from "../lib/errors.js";

export function authorizeRole(...roles) {
  return (req, _res, next) => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      return next(new AppError(403, "No tienes permisos para realizar esta acción"));
    }
    next();
  };
}
