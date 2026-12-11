import { Request, Response } from "express";
import { authService } from "../services/auth.service";

import { registerSchema, loginSchema } from "../validators/auth.validator";

import { config } from "../config";
import { AppError } from "../utils/app-error";

const cookieOptions = {
  httpOnly: true,
  secure: config.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/api/auth",
};

const setRefreshCookie = (res: Response, token: string) => {
  res.cookie("refreshToken", token, {
    ...cookieOptions,
    maxAge: config.REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
  });
};

export const authController = {
  async register(req: Request, res: Response) {
    const input = registerSchema.parse(req.body);

    const user = await authService.register(input);

    res.status(201).json({
      success: true,
      message: "User registered successfully",
      data: user,
    });
  },

  async login(req: Request, res: Response) {
    const input = loginSchema.parse(req.body);

    const result = await authService.login(input);

    setRefreshCookie(res, result.refreshToken);

    res.json({
      success: true,
      message: "Login successful",
      data: {
        user: result.user,
        accessToken: result.accessToken,
      },
    });
  },

  async refresh(req: Request, res: Response) {
    const token = req.cookies?.refreshToken;

    if (typeof token !== "string" || !token) {
      throw new AppError(401, "Refresh token required");
    }

    const result = await authService.refresh(token);

    setRefreshCookie(res, result.refreshToken);

    res.json({
      success: true,
      data: {
        accessToken: result.accessToken,
      },
    });
  },

  async logout(req: Request, res: Response) {
    const token = req.cookies?.refreshToken;

    if (typeof token === "string" && token) {
      await authService.logout(token);
    }

    res.clearCookie("refreshToken", cookieOptions);

    res.json({
      success: true,
      message: "Logout successful",
    });
  },

  async me(req: Request, res: Response) {
    const user = await authService.getProfile(req.user!.userId);

    res.json({
      success: true,
      data: user,
    });
  },
};
