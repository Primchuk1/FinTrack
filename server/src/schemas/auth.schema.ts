import { z } from "zod";

export const registerSchema = z.object({
    firstName: z.string().trim().min(1).max(100),

    lastName: z.string().trim().min(1).max(100),

    email: z.string().trim().pipe(z.email().max(255)),

    password: z.string()
        .min(8)
        .refine(
            (password) => Buffer.byteLength(password, "utf8") <= 72,
            "Password must not exceed 72 bytes"
        ),
});

export const loginSchema = z.object({
    email: z.string().trim().pipe(z.email().max(255)),
    password: z.string().min(1).refine(password => Buffer.byteLength(password, "utf8") <= 72, "Password must not exceed 72 bytes")
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

