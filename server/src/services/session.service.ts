import { createHash, randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import prisma from "../lib/prisma.js";

export const publicUser = { id: true, email: true, firstName: true, lastName: true, createdAt: true } as const;
export const sessionLifetime = 7 * 24 * 60 * 60 * 1000;
const cookieName = process.env.NODE_ENV === "production" ? "__Host-fintrack_session" : "fintrack_session";
const options = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict" as const, path: "/" };
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export function readToken(req: Request) {
    const value = req.headers.cookie?.split(";").map(p => p.trim()).find(p => p.startsWith(cookieName + "="))?.slice(cookieName.length + 1);
    return value && /^[a-f0-9]{64}$/.test(value) ? value : undefined;
}
export async function revokeSession(req: Request) {
    const token = readToken(req);
    if (token) await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}
export async function createSession(userId: string, req: Request, res: Response) {
    await revokeSession(req);
    const token = randomBytes(32).toString("hex");
    await prisma.session.create({ data: { tokenHash: hashToken(token), userId, expiresAt: new Date(Date.now() + sessionLifetime) } });
    res.cookie(cookieName, token, { ...options, maxAge: sessionLifetime });
}
export const clearSessionCookie = (res: Response) => res.clearCookie(cookieName, options);
