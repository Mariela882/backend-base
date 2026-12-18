import { AppError } from "./errors.js";

export function parseLicenseReason(value) {
  if (typeof value !== "string") {
    throw new AppError(400, "El motivo debe tener más de 10 caracteres");
  }
  const reason = value.trim();
  if (reason.length <= 10) {
    throw new AppError(400, "El motivo debe tener más de 10 caracteres");
  }
  return reason;
}
