export class AppError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function notFound(message = "Recurso no encontrado") {
  return new AppError(404, message);
}
