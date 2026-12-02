
import bcrypt from "bcrypt";
import prisma from "../src/lib/prisma.js";
import {
    AccountType,
    CategoryType,
} from "../src/generated/prisma/enums.js";

async function main() {
    // Prevent accidental production seeding
    if (process.env.NODE_ENV === "production") {
        throw new Error("Demo seeding is disabled in production");
    }

    console.log("Starting database seed...");

    const passwordHash = await bcrypt.hash("DemoPassword123!", 12);

    const date = (value: string) =>
        new Date(`${value}T00:00:00.000Z`);

    await prisma.$transaction(async (tx) => {
        // ==========================================
        // 1. CREATE DEMO USER
        // ==========================================

        const user = await tx.user.upsert({
            where: {
                email: "demo@example.com",
            },
            update: {},
            create: {
                email: "demo@example.com",
                passwordHash,
                firstName: "Alex",
                lastName: "Morgan",
            },
        });

        // Stop if the demo user already has financial data
        const existingAccounts = await tx.account.count({
            where: { userId: user.id },
        });

        if (existingAccounts > 0) {
            console.log("Demo data already exists. Skipping seed.");
            return;
        }

        // ==========================================
        // 2. CREATE ACCOUNTS
        // ==========================================

        const accountData = [
            {
                key: "checking",
                name: "Checking Account",
                type: AccountType.CHECKING,
                openingBalance: "5000.00",
            },
            {
                key: "savings",
                name: "High-Yield Savings",
                type: AccountType.SAVINGS,
                openingBalance: "15000.00",
            },
            {
                key: "creditCard",
                name: "Credit Card",
                type: AccountType.CREDIT_CARD,
                openingBalance: "-350.00",
            },
            {
                key: "investment",
                name: "Brokerage Account",
                type: AccountType.INVESTMENT,
                openingBalance: "10000.00",
            },
            {
                key: "cash",
                name: "Cash Wallet",
                type: AccountType.CASH,
                openingBalance: "200.00",
            },
        ];

        const accounts: Record<string, string> = {};

        for (const { key, ...data } of accountData) {
            const account = await tx.account.create({
                data: {
                    ...data,
                    userId: user.id,
                    openingDate: date("2026-11-01"),
                },
            });

            accounts[key] = account.id;
        }

        // ==========================================
        // 3. CREATE CATEGORIES
        // ==========================================

        const categoryData = [
            {
                name: "Salary",
                type: CategoryType.INCOME,
                color: "#22C55E",
            },
            {
                name: "Interest",
                type: CategoryType.INCOME,
                color: "#14B8A6",
            },
            {
                name: "Freelance",
                type: CategoryType.INCOME,
                color: "#10B981",
            },
            {
                name: "Housing",
                type: CategoryType.EXPENSE,
                color: "#3B82F6",
            },
            {
                name: "Groceries",
                type: CategoryType.EXPENSE,
                color: "#F59E0B",
            },
            {
                name: "Transportation",
                type: CategoryType.EXPENSE,
                color: "#6366F1",
            },
            {
                name: "Dining",
                type: CategoryType.EXPENSE,
                color: "#EC4899",
            },
            {
                name: "Shopping",
                type: CategoryType.EXPENSE,
                color: "#A855F7",
            },
            {
                name: "Utilities",
                type: CategoryType.EXPENSE,
                color: "#06B6D4",
            },
            {
                name: "Entertainment",
                type: CategoryType.EXPENSE,
                color: "#EF4444",
            },
        ];

        const categories: Record<string, string> = {};

        for (const data of categoryData) {
            const category = await tx.category.create({
                data: {
                    ...data,
                    userId: user.id,
                },
            });

            categories[category.name] = category.id;
        }

        // ==========================================
        // 4. CREATE TRANSACTIONS
        // ==========================================

        const transactionData = [
            // November
            {
                account: "checking",
                category: "Salary",
                amount: "3250.00",
                description: "Payroll deposit",
                date: "2026-11-06",
            },
            {
                account: "checking",
                category: "Salary",
                amount: "3250.00",
                description: "Payroll deposit",
                date: "2026-11-20",
            },
            {
                account: "checking",
                category: "Housing",
                amount: "1800.00",
                description: "Monthly rent",
                date: "2026-11-01",
            },
            {
                account: "creditCard",
                category: "Groceries",
                amount: "185.42",
                description: "Costco",
                date: "2026-11-07",
            },
            {
                account: "creditCard",
                category: "Groceries",
                amount: "94.18",
                description: "Trader Joe's",
                date: "2026-11-14",
            },
            {
                account: "creditCard",
                category: "Transportation",
                amount: "52.30",
                description: "Gas station",
                date: "2026-11-08",
            },
            {
                account: "checking",
                category: "Utilities",
                amount: "145.00",
                description: "Electricity bill",
                date: "2026-11-10",
            },
            {
                account: "creditCard",
                category: "Shopping",
                amount: "129.99",
                description: "Amazon",
                date: "2026-11-12",
            },
            {
                account: "creditCard",
                category: "Dining",
                amount: "65.80",
                description: "Restaurant",
                date: "2026-11-15",
            },
            {
                account: "cash",
                category: "Dining",
                amount: "18.50",
                description: "Coffee shop",
                date: "2026-11-18",
            },
            {
                account: "savings",
                category: "Interest",
                amount: "52.50",
                description: "Monthly interest",
                date: "2026-11-30",
            },
            {
                account: "checking",
                category: "Freelance",
                amount: "450.00",
                description: "Freelance project",
                date: "2026-11-25",
            },

            // December (including simulated future activity)
            {
                account: "checking",
                category: "Salary",
                amount: "3250.00",
                description: "Payroll deposit",
                date: "2026-12-04",
            },
            {
                account: "checking",
                category: "Salary",
                amount: "3250.00",
                description: "Payroll deposit",
                date: "2026-12-18",
            },
            {
                account: "checking",
                category: "Housing",
                amount: "1800.00",
                description: "Monthly rent",
                date: "2026-12-01",
            },
            {
                account: "creditCard",
                category: "Groceries",
                amount: "210.45",
                description: "Costco",
                date: "2026-12-05",
            },
            {
                account: "creditCard",
                category: "Groceries",
                amount: "87.30",
                description: "Target",
                date: "2026-12-12",
            },
            {
                account: "creditCard",
                category: "Transportation",
                amount: "48.75",
                description: "Gas station",
                date: "2026-12-06",
            },
            {
                account: "checking",
                category: "Utilities",
                amount: "165.00",
                description: "Electricity bill",
                date: "2026-12-10",
            },
            {
                account: "creditCard",
                category: "Shopping",
                amount: "249.99",
                description: "Holiday gifts",
                date: "2026-12-14",
            },
            {
                account: "creditCard",
                category: "Dining",
                amount: "85.50",
                description: "Restaurant",
                date: "2026-12-16",
            },
            {
                account: "checking",
                category: "Entertainment",
                amount: "15.99",
                description: "Streaming subscription",
                date: "2026-12-17",
            },
            {
                account: "savings",
                category: "Interest",
                amount: "53.75",
                description: "Monthly interest",
                date: "2026-12-31",
            },
            {
                account: "checking",
                category: "Freelance",
                amount: "600.00",
                description: "Website project",
                date: "2026-12-22",
            },
        ];

        await tx.transaction.createMany({
            data: transactionData.map((transaction) => ({
                accountId: accounts[transaction.account]!,
                categoryId: categories[transaction.category]!,
                amount: transaction.amount,
                description: transaction.description,
                transactionDate: date(transaction.date),
            })),
        });

        // ==========================================
        // 5. CREATE MONTHLY BUDGETS
        // ==========================================

        const budgetData = [
            { category: "Groceries", amount: "500.00" },
            { category: "Dining", amount: "150.00" },
            { category: "Shopping", amount: "200.00" },
            { category: "Transportation", amount: "200.00" },
            { category: "Utilities", amount: "250.00" },
        ];

        await tx.budget.createMany({
            data: ["2026-11-01", "2026-12-01"].flatMap((month) =>
                budgetData.map((budget) => ({
                    userId: user.id,
                    categoryId: categories[budget.category]!,
                    amount: budget.amount,
                    month: date(month),
                }))
            ),
        });

        console.log("Demo user created.");
        console.log("5 accounts created.");
        console.log("10 categories created.");
        console.log("24 transactions created.");
        console.log("10 budgets created.");
    });

    console.log("Database seed completed!");
}

main()
    .catch((error) => {
        console.error("Seeding failed:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
