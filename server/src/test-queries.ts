import prisma from "./lib/prisma.js";
import { Prisma } from "./generated/prisma/client.js";

async function main() {
    const user = await prisma.user.findUnique({
        where: {
            email: "demo@example.com",
        },
        select: {
            id: true,
            firstName: true,
            lastName: true,
            accounts: true,
        },
    });

    if (!user) {
        throw new Error("User not found");
    }

    const transactions = await prisma.transaction.findMany({
        where: {
            account: {
                userId: user.id,
            },
        },
        include: {
            account: true,
            category: true,
        },
        orderBy: {
            transactionDate: "desc",
        },
    });

    const expenses = await prisma.transaction.aggregate({
        where: {
            account: {
                userId: user.id,
            },
            category: {
                userId: user.id,
                type: "EXPENSE",
            },
            transactionDate: {
                gte: new Date("2026-11-01"),
                lt: new Date("2026-12-01"),
            },
        },
        _sum: {
            amount: true,
        },
    });

    const spending = await prisma.transaction.groupBy({
        by: ["categoryId"],
        where: {
            account: {
                userId: user.id,
            },
            category: {
                userId: user.id,
                type: "EXPENSE",
            },
            transactionDate: {
                gte: new Date("2026-11-01"),
                lt: new Date("2026-12-01"),
            },
        },
        _sum: {
            amount: true,
        },
        orderBy: {
            _sum: {
                amount: "desc",
            },
        },
    });

    const account = await prisma.account.findFirst({
        where: {
            userId: user.id,
            name: "Checking Account",
        },
        include: {
            transactions: {
                include: {
                    category: true,
                },
            },
        },
    });

    if (!account) {
        throw new Error("Account not found");
    }

    const balance = account.transactions.reduce(
        (total, transaction) => {
            return transaction.category.type === "INCOME"
                ? total.plus(transaction.amount)
                : total.minus(transaction.amount);
        },
        new Prisma.Decimal(account.openingBalance)
    );

    console.log(balance.toFixed(2));
}

main()
    .catch(console.error)
    .finally(() => prisma.$disconnect());

