import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import app from "./app.js";
import prisma from "./lib/prisma.js";

test("account management and ownership", async t => {
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = "http://127.0.0.1:" + address.port + "/api";
    const emails = [randomUUID() + "@example.com", randomUUID() + "@example.com"];
    async function register(email: string) {
        const response = await fetch(base + "/auth/register", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password: randomUUID(), firstName: "Account", lastName: "Test" }),
        });
        assert.equal(response.status, 201);
        return response.headers.get("set-cookie")!.split(";")[0]!;
    }
    function request(cookie: string, body?: object, id?: string) {
        return fetch(base + "/accounts" + (id ? "/" + id : ""), {
            method: id ? "PATCH" : body ? "POST" : "GET",
            headers: { Cookie: cookie, "Content-Type": "application/json" },
            ...(body && { body: JSON.stringify(body) }),
        });
    }
    try {
        const [owner, other] = await Promise.all([register(emails[0]!), register(emails[1]!)]);
        const input = { name: "  Everyday  ", type: "CHECKING", openingDate: "2024-02-29", openingBalance: "-123.40" };
        await t.test("requires a session and validates account fields", async () => {
            assert.equal((await request("")).status, 401);
            assert.equal((await request("", input)).status, 401);
            for (const invalid of [{ name: " " }, { type: "BAD" }, { openingDate: "2025-02-29" },
                { openingBalance: "0.001" }, { openingBalance: "10000000000000" }, { userId: randomUUID() }]) {
                assert.equal((await request(owner, { ...input, ...invalid })).status, 400);
            }
        });
        const created = await request(owner, input);
        assert.equal(created.status, 201);
        const { id } = (await created.json()).data;
        await t.test("preserves cents and calendar dates and isolates users", async () => {
            assert.deepEqual((await (await request(other)).json()).data, []);
            assert.equal((await request(other, { name: "Changed" }, id)).status, 404);
            assert.equal((await request(other, { isArchived: true }, id)).status, 404);
            assert.deepEqual((await (await request(owner)).json()).data,
                [{ ...input, id, name: "Everyday", currentBalance: "-123.40", isArchived: false }]);
        });
        await t.test("edits, archives and restores without losing data", async () => {
            assert.equal((await request(owner, {}, id)).status, 400);
            assert.equal((await request(owner, { userId: randomUUID() }, id)).status, 400);
            assert.equal((await request(owner, { openingBalance: "1.234" }, id)).status, 400);
            assert.equal((await request(owner, { name: "Savings", type: "SAVINGS", openingBalance: 42 }, id)).status, 200);
            for (const isArchived of [true, false]) {
                assert.equal((await request(owner, { isArchived }, id)).status, 200);
                assert.deepEqual((await (await request(owner)).json()).data,
                    [{ id, name: "Savings", type: "SAVINGS", openingBalance: "42.00", currentBalance: "42.00", openingDate: input.openingDate, isArchived }]);
            }
        });
        async function ledger(path: string, method = "GET", body?: object, status = 200, cookie = owner) {
            const response = await fetch(base + "/" + path, {
                method, headers: { Cookie: cookie, "Content-Type": "application/json" },
                ...(body && { body: JSON.stringify(body) }),
            });
            assert.equal(response.status, status, method + " " + path);
            return status === 204 ? null : (await response.json()).data;
        }
        const income = { name: "Pay", type: "INCOME" };
        const pay = await ledger("categories", "POST", income, 201);
        const food = await ledger("categories", "POST", { name: "Food", type: "EXPENSE" }, 201);
        const purchase = { categoryId: food.id, accountId: id, description: "Lunch", amount: "12.11", transactionDate: input.openingDate };
        await t.test("rejects duplicate categories, invalid entries and dates before opening", async () => {
            await ledger("categories", "POST", income, 409);
            await ledger("categories/" + pay.id, "PATCH", { type: "EXPENSE" }, 400);
            await ledger("categories/" + pay.id, "PATCH", { name: "Wages" });
            for (const amount of ["0", "-1", "1.123"]) {
                await ledger("transactions", "POST", { ...purchase, amount }, 400);
            }
            await ledger("transactions", "POST", { ...purchase, transactionDate: "2024-02-28" }, 400);
        });
        const expense = await ledger("transactions", "POST", purchase, 201);
        const path = "transactions/" + expense.id;
        await t.test("checks both sides of each link and every transaction mutation", async () => {
            const foreign = await ledger("categories", "POST", income, 201, other);
            const foreignAccount = (await (await request(other, input)).json()).data;
            for (const link of [{ accountId: foreignAccount.id }, { categoryId: foreign.id }]) {
                await ledger("transactions", "POST", { ...purchase, ...link }, 404);
                await ledger(path, "PATCH", link, 404);
            }
            await ledger("categories/" + pay.id, "PATCH", { name: "Changed" }, 404, other);
            await ledger(path, "PATCH", { amount: "1" }, 404, other);
            await ledger(path, "DELETE", undefined, 404, other);
            assert.deepEqual(await ledger("transactions", "GET", undefined, 200, other), []);
            await ledger("transactions", "GET", undefined, 401, "");
        });
        await t.test("balances follow edits, archival, account moves and deletion", async () => {
            const balances = async () => Object.fromEntries((await ledger("accounts")).map(
                (a: { id: string; currentBalance: string }) => [a.id, a.currentBalance]));
            await ledger("transactions", "POST", { ...purchase, categoryId: pay.id, amount: "0.10" }, 201);
            assert.equal((await balances())[id], "29.99");
            await ledger("accounts/" + id, "PATCH", { openingDate: "2024-03-01" }, 400);
            await ledger("categories/" + food.id, "PATCH", { isArchived: true });
            await ledger("transactions", "POST", purchase, 400);
            assert.equal((await balances())[id], "29.99");
            await ledger("categories/" + food.id, "PATCH", { isArchived: false });
            const second = await ledger("accounts", "POST", input, 201);
            await ledger(path, "PATCH", { amount: "0.20", accountId: second.id });
            assert.deepEqual(await balances(), { [id]: "42.10", [second.id]: "-123.60" });
            await ledger(path, "PATCH", { categoryId: pay.id });
            assert.equal((await balances())[second.id], "-123.20");
            await ledger(path, "DELETE", undefined, 204);
            assert.equal((await balances())[second.id], "-123.40");
        });
        await t.test("monthly limits isolate users, include archived spending and follow transaction changes", async context => {
            const key = { categoryId: food.id, month: "2024-02" };
            const limit = { ...key, amount: "10.00" };
            const report = "budgets?month=2024-02";
            await ledger(report, "GET", undefined, 401, "");
            await ledger("budgets?month=2024-13", "GET", undefined, 400);
            await ledger("budgets", "PUT", { ...limit, amount: "0" }, 400);
            await ledger("budgets", "PUT", { ...limit, categoryId: pay.id }, 404);
            await ledger("budgets", "PUT", limit, 404, other);
            await ledger("budgets", "PUT", limit, 204);
            await ledger("budgets", "DELETE", key, 204, other);
            assert.deepEqual(await ledger(report, "GET", undefined, 200, other), []);
            const lunch = await ledger("transactions", "POST", purchase, 201);
            await ledger("transactions", "POST", { ...purchase, transactionDate: "2024-03-01" }, 201);
            const rows = await ledger(report);
            assert.equal(rows.length, 1);
            assert.equal(rows[0].spent, "12.11");
            assert.equal(rows[0].remaining, "-2.11");
            await context.test("dashboard separates month-end balances, monthly flows and unbudgeted expenses", async () => {
                const path = "dashboard?month=2024-02";
                await ledger(path, "GET", undefined, 401, "");
                await ledger("dashboard?month=2024-13", "GET", undefined, 400);
                const feb = await ledger(path);
                assert.equal(feb.netWorth, "-93.41");
                assert.equal(feb.income, "0.10");
                assert.equal(feb.expenses, "12.11");
                assert.equal(feb.netIncome, "-12.01");
                assert.deepEqual(feb.categories, rows);
                assert.deepEqual(feb.budget, { planned: "10.00", spent: "12.11", remaining: "-2.11", unbudgeted: "0.00" });
                const march = await ledger("dashboard?month=2024-03");
                assert.equal(march.netWorth, "-105.52");
                assert.equal(march.income, "0.00");
                assert.equal(march.budget.unbudgeted, "12.11");
                assert.equal((await ledger("dashboard?month=2024-01")).netWorth, "0.00");
                const isolated = await ledger(path, "GET", undefined, 200, other);
                assert.equal(isolated.netWorth, "-123.40");
                assert.deepEqual(isolated.categories, []);
            });
            assert.equal((await ledger("budgets?month=2024-03"))[0].amount, null);
            await ledger("budgets", "PUT", { ...limit, amount: "15.01" }, 204);
            await ledger("transactions/" + lunch.id, "PATCH", { amount: "0.02" });
            await ledger("categories/" + food.id, "PATCH", { isArchived: true });
            assert.equal((await ledger(report))[0].remaining, "14.99");
            await ledger("budgets", "PUT", limit, 404);
            await ledger("budgets", "DELETE", key, 204);
            const [unbudgeted] = await ledger(report);
            assert.equal(unbudgeted.amount, null);
            assert.equal(unbudgeted.spent, "0.02");
        });
    } finally {
        server.close();
        await prisma.budget.deleteMany({ where: { user: { email: { in: emails } } } });
        await prisma.transaction.deleteMany({ where: { account: { user: { email: { in: emails } } } } });
        await prisma.category.deleteMany({ where: { user: { email: { in: emails } } } });
        await prisma.account.deleteMany({ where: { user: { email: { in: emails } } } });
        await prisma.user.deleteMany({ where: { email: { in: emails } } });
        await prisma.$disconnect();
    }
});
