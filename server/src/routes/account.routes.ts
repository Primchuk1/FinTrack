import { Router } from "express";
import { z } from "zod";
import { AccountType, Prisma, type Account } from "../generated/prisma/client.js";
import prisma from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { AppError } from "../utils/AppError.js";

const fields = z.strictObject({
    name: z.string().trim().min(1, "Enter an account name").max(100),
    type: z.enum(AccountType),
    openingBalance: z.union([z.string(), z.number().transform(String)])
        .pipe(z.string().regex(/^-?\d{1,13}(\.\d{1,2})?$/, "Use up to 13 digits and two decimal places")),
    openingDate: z.iso.date().refine(date => !date.startsWith("0000")).transform(date => new Date(date)),
});
const changes = fields.partial().extend({ isArchived: z.boolean().optional() })
    .refine(data => Object.keys(data).length > 0, "Provide at least one change");

const include = { transactions: { select: {
    amount: true, transactionDate: true, category: { select: { type: true } },
} } } as const;

function serialize(account: Account & Prisma.AccountGetPayload<{ include: typeof include }>) {
    const { id, name, type, openingDate, openingBalance, isArchived } = account;
    const balance = account.transactions.reduce((total, entry) =>
        entry.category.type === "INCOME" ? total.plus(entry.amount) : total.minus(entry.amount), openingBalance);
    return { id, name, type, openingDate: openingDate.toISOString().slice(0, 10),
        openingBalance: openingBalance.toFixed(2), currentBalance: balance.toFixed(2), isArchived };
}

const router = Router();
router.use(requireAuth);

router.get("/", async (_req, res) => {
    const accounts = await prisma.account.findMany({
        include,
        where: { userId: res.locals.user.id },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    });
    res.json({ success: true, data: accounts.map(serialize) });
});

router.post("/", validate(fields), async (req, res) => {
    const account = await prisma.account.create({
        include,
        data: { ...req.body, userId: res.locals.user.id },
    });
    res.status(201).json({ success: true, data: serialize(account) });
});

router.patch("/:id", validate(changes), async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success) throw new AppError("Invalid account ID", 400);
    try {
        const account = await prisma.$transaction(async tx => {
            const updated = await tx.account.update({
                where: { id: id.data, userId: res.locals.user.id },
                data: req.body, include,
            });
            if (updated.transactions.some(entry => entry.transactionDate < updated.openingDate)) {
                throw new AppError("Opening date must be on or before the first transaction", 400);
            }
            return updated;
        }, { isolationLevel: "Serializable" });
        res.json({ success: true, data: serialize(account) });
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
            throw new AppError("Account not found", 404);
        }
        throw error;
    }
});

export default router;
