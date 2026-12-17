import prisma from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { signToken, verifyPassword } from "../lib/auth.js";

export async function login(req, res) {
  const { email, password } = req.body ?? {};
  if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
    throw new AppError(400, "Correo y contraseña son obligatorios");
  }

  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new AppError(401, "Correo o contraseña incorrectos");
  }

  res.json({
    token: signToken(user),
    tokenType: "Bearer",
    expiresIn: process.env.JWT_EXPIRES_IN || "8h",
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
}
