import jwt from "jsonwebtoken";
import "dotenv/config";
import { User } from "@prisma/client";
import { Response } from "express";

export function generateToken(user: User, res: Response) {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error("JWT_SECRET environment variable is missing!");
  }

  const token = jwt.sign({ id: user.id, role: user.role }, secret, {
    expiresIn: "7d",
  });

  const isProduction = process.env.NODE_ENV === "production";

  res.cookie("jwtToken", token, {
    maxAge: 7 * 24 * 60 * 60 * 1000,
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
  });

  return token;
}
