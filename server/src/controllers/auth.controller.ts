import type { Request, Response, NextFunction } from "express";
import type { RegisterInput } from "../schemas/auth.schema.js";
import { registerUser } from "../services/auth.service.js";

export const register = async (
    req: Request<{}, {}, RegisterInput>,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const user = await registerUser(req.body);

        res.status(201).json({
            success: true,
            message: "User registered successfully",
            data: user,
        });
    } catch (error) {
        next(error);
    }
};
