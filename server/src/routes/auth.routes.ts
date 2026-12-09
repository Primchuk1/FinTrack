import { Router } from "express";
import { validate } from "../middleware/validate.middleware.js";
import { registerSchema } from "../schemas/auth.schema.js";
import { register } from "../controllers/auth.controller.js";

const router = Router();

router.post(
    "/register",
    validate(registerSchema),
    register
);

export default router;