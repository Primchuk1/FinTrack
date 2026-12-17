import { Router, type ErrorRequestHandler } from "express";
import { z } from "zod";
import { CategoryType, Prisma, type Transaction } from "../generated/prisma/client.js";
import prisma from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { AppError } from "../utils/AppError.js";

const router = Router();
router.use(["/categories", "/transactions"], requireAuth);
router.param("id", (_req, _res, next, id) => {
    next(z.uuid().safeParse(id).success ? undefined : new AppError("Invalid ID", 400));
});

const category = z.strictObject({
    name: z.string().trim().min(1, "Enter a category name").max(100),
    type: z.enum(CategoryType),
    color: z.string().regex(/^#[0-9a-f]{6}$/i).nullable().optional(),
});
// Changing a category's direction would reverse its entire history.
const categoryEdit = category.omit({ type: true }).partial().extend({ isArchived: z.boolean().optional() })
    .refine(value => Object.keys(value).length > 0, "Provide a change");
const select = { id: true, name: true, type: true, color: true, isArchived: true };

router.get("/categories", async (_req, res) => {
    const data = await prisma.category.findMany({
        where: { userId: res.locals.user.id }, select, orderBy: { name: "asc" },
    });
    res.json({ success: true, data });
});

router.post("/categories", validate(category), async (req, res) => {
    const data = await prisma.category.create({ data: { ...req.body, userId: res.locals.user.id }, select });
    res.status(201).json({ success: true, data });
});

router.patch("/categories/:id", validate(categoryEdit), async (req, res) => {
    const data = await prisma.category.update({
        where: { id: req.params.id as string, userId: res.locals.user.id }, data: req.body, select,
    });
    res.json({ success: true, data });
});

const entry = z.strictObject({
    accountId: z.uuid(),
    categoryId: z.uuid(),
    amount: z.union([z.string(), z.number().transform(String)])
        .pipe(z.string().regex(/^\d{1,13}(\.\d{1,2})?$/, "Enter up to 13 digits and two decimal places")
            .refine(value => Number(value) > 0, "Enter a positive amount")),
    description: z.string().trim().min(1, "Enter a description").max(255),
    transactionDate: z.iso.date().refine(value => !value.startsWith("0000")).transform(value => new Date(value)),
    notes: z.string().trim().max(2000).nullable().optional(),
});
const entryEdit = entry.partial().refine(value => Object.keys(value).length > 0, "Provide a change");
const owned = (userId: string) => ({ account: { userId }, category: { userId } });

function serialize(row: Transaction) {
    return { ...row, amount: row.amount.toFixed(2), transactionDate: row.transactionDate.toISOString().slice(0, 10) };
}

router.get("/transactions", async (_req, res) => {
    const rows = await prisma.transaction.findMany({
        where: owned(res.locals.user.id),
        orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
    });
    res.json({ success: true, data: rows.map(serialize) });
});

async function save(userId: string, input: Partial<z.output<typeof entry>>, id?: string) {
    return prisma.$transaction(async tx => {
        const previous = id ? await tx.transaction.findUniqueOrThrow({ where: { id, ...owned(userId) } }) : null;
        const data = previous ? { ...previous, ...input } : input as z.output<typeof entry>;
        const account = await tx.account.findUniqueOrThrow({ where: { id: data.accountId, userId } });
        const category = await tx.category.findUniqueOrThrow({ where: { id: data.categoryId, userId } });
        if ((account.isArchived && previous?.accountId !== account.id) ||
            (category.isArchived && previous?.categoryId !== category.id)) {
            throw new AppError("Choose an active account and category", 400);
        }
        if (data.transactionDate < account.openingDate) {
            throw new AppError("Transaction date cannot precede the account opening date", 400);
        }
        const { accountId, categoryId, amount, description, transactionDate, notes } = data;
        const values = { accountId, categoryId, amount, description, transactionDate, notes: notes ?? null };
        return id
            ? tx.transaction.update({ where: { id, ...owned(userId) }, data: values })
            : tx.transaction.create({ data: values });
    }, { isolationLevel: "Serializable" });
}

router.post("/transactions", validate(entry), async (req, res) => {
    const row = await save(res.locals.user.id, req.body);
    res.status(201).json({ success: true, data: serialize(row) });
});

router.patch("/transactions/:id", validate(entryEdit), async (req, res) => {
    const row = await save(res.locals.user.id, req.body, req.params.id as string);
    res.json({ success: true, data: serialize(row) });
});

router.delete("/transactions/:id", async (req, res) => {
    await prisma.transaction.delete({ where: { id: req.params.id, ...owned(res.locals.user.id) } });
    res.status(204).end();
});

const ledgerErrors: ErrorRequestHandler = (error, _req, _res, next) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2025") return next(new AppError("Record not found", 404));
        if (error.code === "P2002") return next(new AppError("This category already exists. Check archived categories too.", 409));
        if (error.code === "P2034") return next(new AppError("Records changed. Please retry.", 409));
    }
    next(error);
};
router.use(ledgerErrors);
export default router;
