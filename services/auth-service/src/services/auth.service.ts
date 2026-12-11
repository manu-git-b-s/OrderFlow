import { prisma } from "../config/database";
import { userRepository } from "../repositories/user.repository";
import { refreshTokenRepository } from "../repositories/refresh-token.repository";

import { hashPassword, comparePassword } from "../utils/password";

import {
  generateAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  getRefreshTokenExpiry,
} from "../utils/jwt";

import { RegisterInput, LoginInput } from "../validators/auth.validator";

import { AppError } from "../utils/app-error";

export const authService = {
  async register(input: RegisterInput) {
    const existingUser = await userRepository.findByEmail(input.email);

    if (existingUser) {
      throw new AppError(409, "Email already registered");
    }

    const passwordHash = await hashPassword(input.password);

    return userRepository.create({
      name: input.name,
      email: input.email,
      passwordHash,
    });
  },

  async login(input: LoginInput) {
    const user = await userRepository.findByEmail(input.email);

    if (!user || !user.isActive) {
      throw new AppError(401, "Invalid credentials");
    }

    const isPasswordValid = await comparePassword(
      input.password,
      user.passwordHash,
    );

    if (!isPasswordValid) {
      throw new AppError(401, "Invalid credentials");
    }

    const accessToken = generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    const refreshToken = generateRefreshToken();

    await refreshTokenRepository.create({
      userId: user.id,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt: getRefreshTokenExpiry(),
    });

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
      accessToken,
      refreshToken,
    };
  },

  async refresh(token: string) {
    const tokenHash = hashRefreshToken(token);

    const newRefreshToken = generateRefreshToken();

    return prisma.$transaction(async (tx) => {
      const storedToken = await tx.refreshToken.findUnique({
        where: { tokenHash },
        include: { user: true },
      });

      if (
        !storedToken ||
        storedToken.revokedAt ||
        storedToken.expiresAt <= new Date() ||
        !storedToken.user.isActive
      ) {
        throw new AppError(401, "Invalid refresh token");
      }

      const revoked = await tx.refreshToken.updateMany({
        where: {
          id: storedToken.id,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: {
          revokedAt: new Date(),
        },
      });

      if (revoked.count !== 1) {
        throw new AppError(401, "Refresh token already used");
      }

      await tx.refreshToken.create({
        data: {
          userId: storedToken.userId,
          tokenHash: hashRefreshToken(newRefreshToken),
          expiresAt: getRefreshTokenExpiry(),
        },
      });

      const accessToken = generateAccessToken({
        userId: storedToken.user.id,
        email: storedToken.user.email,
        role: storedToken.user.role,
      });

      return {
        accessToken,
        refreshToken: newRefreshToken,
      };
    });
  },

  async logout(token: string) {
    await prisma.refreshToken.updateMany({
      where: {
        tokenHash: hashRefreshToken(token),
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  },

  async getProfile(userId: string) {
    const user = await userRepository.findById(userId);

    if (!user || !user.isActive) {
      throw new AppError(401, "User account unavailable");
    }

    return user;
  },
};
