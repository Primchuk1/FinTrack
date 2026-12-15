import { Router } from "express";
import { validate } from "../middleware/validate.middleware.js";
import { registerSchema, loginSchema } from "../schemas/auth.schema.js";
import { register, login, logout } from "../controllers/auth.controller.js";
import { requireAuth, limitAuthAttempts } from "../middleware/auth.middleware.js";

const router = Router();
router.post("/register", limitAuthAttempts, validate(registerSchema), register);
router.post("/login", limitAuthAttempts, validate(loginSchema), login);
router.post("/logout", logout);
router.get("/me", requireAuth, (_req, res) => { res.json({ success: true, data: res.locals.user }); });
export default router;
