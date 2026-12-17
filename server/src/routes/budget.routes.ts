import { Router } from "express";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client.js";
import prisma from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { AppError } from "../utils/AppError.js";

const router = Router();
router.use(requireAuth);
const month = z.string().regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/, "Choose a month in YYYY-MM format")
    .transform(value => new Date(value + "-01T00:00:00Z"));
const key = z.strictObject({ categoryId: z.uuid(), month });
const limit = key.extend({
    amount: z.union([z.number().transform(String), z.string()])
        .pipe(z.string().regex(/^\d{1,13}(\.\d{1,2})?$/, "Use up to 13 digits and two decimal places")
            .refine(value => Number(value) > 0, "Enter a positive budget")),
});

function period(value: unknown) {
    const parsed = month.safeParse(value);
    if (!parsed.success) throw new AppError("Choose a month in YYYY-MM format", 400);
    const start = parsed.data;
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1);
    return { start, end };
}

async function spendingByCategory(tx: Prisma.TransactionClient, userId: string, start: Date, end: Date) {
    const [categories, totals] = await Promise.all([
        tx.category.findMany({
            where: { userId, type: "EXPENSE" },
            select: { id: true, name: true, color: true, isArchived: true,
                budgets: { where: { userId, month: start }, select: { amount: true } } },
            orderBy: { name: "asc" },
        }),
        tx.transaction.groupBy({
            by: ["categoryId"],
            where: { account: { userId }, category: { userId, type: "EXPENSE" },
                transactionDate: { gte: start, lt: end } },
            _sum: { amount: true },
        }),
    ]);
    const spending = new Map(totals.map(row => [row.categoryId, row._sum.amount]));
    return categories.map(({ budgets, ...category }) => {
        const spent = spending.get(category.id) ?? new Prisma.Decimal(0);
        const amount = budgets[0]?.amount;
        return { ...category, amount: amount?.toFixed(2) ?? null, spent: spent.toFixed(2),
            remaining: amount?.minus(spent).toFixed(2) ?? null };
    }).filter(row => !row.isArchived || row.amount || row.spent !== "0.00");
}

router.get("/", async (req, res) => {
    const { start, end } = period(req.query.month);
    const data = await prisma.$transaction(tx => spendingByCategory(tx, res.locals.user.id, start, end),
        { isolationLevel: "RepeatableRead" });
    res.json({ success: true, data });
});

export const dashboard = Router();
dashboard.get("/", requireAuth, async (req, res) => {
    const { start, end } = period(req.query.month);
    const userId: string = res.locals.user.id;
    const data = await prisma.$transaction(async tx => {
        const categories = await spendingByCategory(tx, userId, start, end);
        const opening = await tx.account.aggregate({
            where: { userId, openingDate: { lt: end } }, _sum: { openingBalance: true },
        });
        const total = async (type: "INCOME" | "EXPENSE", from?: Date) => {
            const result = await tx.transaction.aggregate({
                where: { account: { userId }, category: { userId, type },
                    transactionDate: { lt: end, ...(from && { gte: from }) } },
                _sum: { amount: true },
            });
            return result._sum.amount ?? new Prisma.Decimal(0);
        };
        const income = await total("INCOME", start);
        const netWorth = new Prisma.Decimal(opening._sum.openingBalance ?? 0)
            .plus(await total("INCOME")).minus(await total("EXPENSE"));
        const sum = (values: string[]) => values.reduce((acc, value) => acc.plus(value), new Prisma.Decimal(0));
        const expenses = sum(categories.map(row => row.spent));
        const budgets = categories.filter(row => row.amount !== null);
        const planned = sum(budgets.map(row => row.amount!));
        const spent = sum(budgets.map(row => row.spent));
        return {
            netWorth: netWorth.toFixed(2), income: income.toFixed(2), expenses: expenses.toFixed(2),
            netIncome: income.minus(expenses).toFixed(2), categories,
            budget: { planned: planned.toFixed(2), spent: spent.toFixed(2),
                remaining: planned.minus(spent).toFixed(2), unbudgeted: expenses.minus(spent).toFixed(2) },
        };
    }, { isolationLevel: "RepeatableRead" });
    res.json({ success: true, data });
});

router.put("/", validate(limit), async (req, res) => {
    const userId = res.locals.user.id;
    const { categoryId, month, amount } = req.body as z.output<typeof limit>;
    const category = await prisma.category.findFirst({
        where: { id: categoryId, userId, type: "EXPENSE", isArchived: false },
    });
    if (!category) throw new AppError("Choose an active expense category", 404);
    const identity = { userId, categoryId, month };
    await prisma.budget.upsert({
        where: { userId_categoryId_month: identity },
        create: { ...identity, amount }, update: { amount },
    });
    res.status(204).end();
});

router.delete("/", validate(key), async (req, res) => {
    const { categoryId, month } = req.body as z.output<typeof key>;
    const userId = res.locals.user.id;
    await prisma.budget.deleteMany({ where: { userId, categoryId, month, category: { userId } } });
    res.status(204).end();
});

export default router;
