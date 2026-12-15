import type { RequestHandler } from "express";
import prisma from "../lib/prisma.js";
import { clearSessionCookie, hashToken, publicUser, readToken } from "../services/session.service.js";
import { AppError } from "../utils/AppError.js";

export const requireAuth: RequestHandler = async (req, res, next) => {
    try {
        const token = readToken(req);
        const session = token ? await prisma.session.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: { select: publicUser } } }) : null;
        if (!session || session.expiresAt.getTime() <= Date.now()) {
            clearSessionCookie(res);
            throw new AppError("Please sign in to continue", 401);
        }
        res.locals.user = session.user;
        next();
    } catch (error) { next(error); }
};
export const requireTrustedOrigin: RequestHandler = (req, _res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.headers.origin;
    if ((origin && origin !== (process.env.CLIENT_ORIGIN ?? "http://localhost:5173")) || req.headers["sec-fetch-site"] === "cross-site") {
        return next(new AppError("Request origin is not allowed", 403));
    }
    next();
};
const attempts = new Map<string, { count: number; resetAt: number }>();
export const limitAuthAttempts: RequestHandler = (req, _res, next) => {
    const now = Date.now();
    for (const [key, entry] of attempts) if (entry.resetAt <= now) attempts.delete(key);
    const key = req.ip ?? "unknown";
    const entry = attempts.get(key) ?? { count: 0, resetAt: now + 15 * 60 * 1000 };
    attempts.set(key, entry);
    if (++entry.count > 20) return next(new AppError("Too many attempts. Please try again in 15 minutes", 429));
    next();
};
