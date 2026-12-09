import bcrypt from "bcrypt";
import prisma from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/client.js";
import { AppError } from "../utils/AppError.js";
import type { RegisterInput } from "../schemas/auth.schema.js";

export const registerUser = async (data: RegisterInput) => {
    const { firstName, lastName, email, password } = data;

    const normalizedEmail = email.trim().toLowerCase();

    // Check whether the user already exists
    const existingUser = await prisma.user.findUnique({
        where: {
            email: normalizedEmail,
        },
    });

    if (existingUser) {
        throw new AppError("Email already registered", 409);
    }

    // Hash the password
    const passwordHash = await bcrypt.hash(password, 12);

    // Create the user
    try {
        const user = await prisma.user.create({
            data: {
                firstName,
                lastName,
                email: normalizedEmail,
                passwordHash,
            },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                createdAt: true,
            },
        });

        return user;
    } catch (error) {
        // Handle concurrent registration requests
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
        ) {
            throw new AppError("Email already registered", 409);
        }

        throw error;
    }
};
