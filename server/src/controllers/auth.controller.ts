import type { RequestHandler } from "express";
import { registerUser, loginUser } from "../services/auth.service.js";
import { createSession, revokeSession, clearSessionCookie } from "../services/session.service.js";

export const register: RequestHandler = async (req, res, next) => {
    try {
        const user = await registerUser(req.body);
        await createSession(user.id, req, res);
        res.status(201).json({ success: true, message: "User registered successfully", data: user });
    } catch (error) { next(error); }
};
export const login: RequestHandler = async (req, res, next) => {
    try {
        const user = await loginUser(req.body);
        await createSession(user.id, req, res);
        res.json({ success: true, data: user });
    } catch (error) { next(error); }
};
export const logout: RequestHandler = async (req, res, next) => {
    try {
        await revokeSession(req);
        clearSessionCookie(res);
        res.status(204).end();
    } catch (error) { next(error); }
};
