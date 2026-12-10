import jwt, { SignOptions } from "jsonwebtoken";
import { randomBytes, createHash } from "node:crypto";
import { Role } from "@prisma/client";
import { config } from "../config";

export interface AccessTokenPayload {
  userId: string;
  email: string;
  role: Role;
}

export const generateAccessToken = (payload: AccessTokenPayload): string => {
  return jwt.sign(payload, config.JWT_ACCESS_SECRET, {
    algorithm: "HS256",
    expiresIn: config.JWT_ACCESS_EXPIRES_IN as SignOptions["expiresIn"],
    issuer: "orderflow-auth",
    audience: "orderflow-api",
  });
};

export const verifyAccessToken = (token: string): AccessTokenPayload => {
  return jwt.verify(token, config.JWT_ACCESS_SECRET, {
    algorithms: ["HS256"],
    issuer: "orderflow-auth",
    audience: "orderflow-api",
  }) as AccessTokenPayload;
};

export const generateRefreshToken = (): string => {
  return randomBytes(64).toString("hex");
};

export const hashRefreshToken = (token: string): string => {
  return createHash("sha256").update(token).digest("hex");
};

export const getRefreshTokenExpiry = (): Date => {
  return new Date(
    Date.now() + config.REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
  );
};
