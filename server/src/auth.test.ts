import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import app from "./app.js";
import prisma from "./lib/prisma.js";
import { hashToken } from "./services/session.service.js";

test("authentication lifecycle against PostgreSQL", async (t) => {
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = "http://127.0.0.1:" + address.port + "/api/auth";
    const email = "auth-test-" + randomUUID() + "@example.com";
    const password = "Test-password-123";
    let cookie = "";
    let originalCookie = "";
    const request = (path: string, body?: object, session = "") => fetch(base + path, {
        method: body ? "POST" : "GET",
        headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(session ? { Cookie: session } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    try {
        await t.test("anonymous access is rejected", async () => {
            assert.equal((await request("/me")).status, 401);
        });
        await t.test("registration validates input", async () => {
            assert.equal((await request("/register", { email, password: "short" })).status, 400);
        });
        await t.test("registration signs in with an HttpOnly cookie", async () => {
            const response = await request("/register", { email: email.toUpperCase(), password, firstName: "Test", lastName: "User" });
            assert.equal(response.status, 201);
            const setCookie = response.headers.get("set-cookie")!;
            assert.match(setCookie, /HttpOnly/i);
            assert.match(setCookie, /SameSite=Strict/i);
            cookie = setCookie.split(";")[0]!;
            originalCookie = cookie;
            const data = (await response.json()).data;
            assert.equal(data.email, email);
            assert.equal(data.passwordHash, undefined);
            const stored = await prisma.session.findUnique({ where: { tokenHash: hashToken(cookie.split("=")[1]!) } });
            assert.ok(stored);
            assert.notEqual(stored.tokenHash, cookie.split("=")[1]);
        });
        await t.test("duplicate registration is rejected", async () => {
            assert.equal((await request("/register", { email, password, firstName: "Test", lastName: "User" })).status, 409);
        });
        await t.test("session restores across requests", async () => {
            const response = await request("/me", undefined, cookie);
            assert.equal(response.status, 200);
            assert.equal(response.headers.get("cache-control"), "no-store");
            assert.equal((await response.json()).data.email, email);
        });
        await t.test("wrong password and unknown email have the same error", async () => {
            const wrong = await request("/login", { email, password: "wrong" });
            const missing = await request("/login", { email: "missing-" + email, password });
            assert.equal(wrong.status, 401);
            assert.equal(missing.status, 401);
            assert.deepEqual(await wrong.json(), await missing.json());
        });
        await t.test("login normalizes email and rotates the current session", async () => {
            const response = await request("/login", { email: " " + email.toUpperCase() + " ", password }, cookie);
            assert.equal(response.status, 200);
            cookie = response.headers.get("set-cookie")!.split(";")[0]!;
            assert.notEqual(cookie, originalCookie);
            assert.equal((await request("/me", undefined, originalCookie)).status, 401);
        });
        await t.test("expired and malformed sessions are rejected", async () => {
            await prisma.session.update({ where: { tokenHash: hashToken(cookie.split("=")[1]!) }, data: { expiresAt: new Date(0) } });
            assert.equal((await request("/me", undefined, cookie)).status, 401);
            assert.equal((await request("/me", undefined, "fintrack_session=malformed")).status, 401);
        });
        await t.test("logout revokes the session and is idempotent", async () => {
            const login = await request("/login", { email, password });
            cookie = login.headers.get("set-cookie")!.split(";")[0]!;
            const response = await request("/logout", {}, cookie);
            assert.equal(response.status, 204);
            assert.match(response.headers.get("set-cookie")!, /Expires=Thu, 01 Jan 1970/);
            assert.equal((await request("/me", undefined, cookie)).status, 401);
            assert.equal((await request("/logout", {}, cookie)).status, 204);
        });
        await t.test("cross-origin mutations are rejected", async () => {
            const response = await fetch(base + "/login", { method: "POST", headers: { Origin: "https://untrusted.example", "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
            assert.equal(response.status, 403);
        });
        await t.test("multibyte passwords exceeding bcrypt limit are rejected", async () => {
            assert.equal((await request("/login", { email, password: "é".repeat(37) })).status, 400);
        });
        await t.test("authentication attempts are rate limited", async () => {
            let response: Response | undefined;
            for (let i = 0; i < 21; i++) response = await request("/login", {});
            assert.equal(response?.status, 429);
        });
    } finally {
        await prisma.user.deleteMany({ where: { email } });
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        await prisma.$disconnect();
    }
});
