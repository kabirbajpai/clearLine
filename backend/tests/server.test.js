import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import jwt from "jsonwebtoken";
import { io as createClient } from "socket.io-client";
import { createApp, parseAllowedOrigins } from "../src/app.js";
import { getJwtSecret } from "../src/middleware/auth.middleware.js";

const connectSocket = (url) =>
    new Promise((resolve, reject) => {
        const socket = createClient(url, { transports: ["websocket"], forceNew: true });
        socket.once("connect", () => resolve(socket));
        socket.once("connect_error", reject);
    });

const waitForEvent = (socket, event, timeoutMs = 3000) =>
    new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            reject(new Error(`Timed out waiting for event "${event}"`));
        }, timeoutMs);
        socket.once(event, (...args) => {
            clearTimeout(timer);
            resolve(args);
        });
    });

describe("ClearLine Backend API & Signaling", () => {
    let server;
    let io;
    let baseUrl;

    before(async () => {
        const created = createApp();
        server = created.server;
        io = created.io;
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
    });

    after(async () => {
        io.close();
        await new Promise((resolve) => server.close(resolve));
    });

    it("returns service info on / and health status on /health", async () => {
        const rootRes = await fetch(`${baseUrl}/`);
        assert.equal(rootRes.status, 200);
        const rootBody = await rootRes.json();
        assert.equal(rootBody.service, "ClearLine API");
        assert.equal(rootBody.status, "ok");

        const res = await fetch(`${baseUrl}/health`);
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.status, "ok");

        assert.deepEqual(
            parseAllowedOrigins("https://clearline-1-f2ky.onrender.com/"),
            ["https://clearline-1-f2ky.onrender.com"]
        );
    });

    it("validates registration payloads", async () => {
        const missing = await fetch(`${baseUrl}/api/v1/users/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: "Alice" })
        });
        assert.equal(missing.status, 400);

        const shortPw = await fetch(`${baseUrl}/api/v1/users/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: "Alice", username: "alice", password: "123" })
        });
        assert.equal(shortPw.status, 400);
    });

    it("rejects unauthenticated requests to protected routes and accepts valid JWT on /me", async () => {
        const unauth = await fetch(`${baseUrl}/api/v1/users/me`);
        assert.equal(unauth.status, 401);

        const invalid = await fetch(`${baseUrl}/api/v1/users/get_all_activity`, {
            headers: { Authorization: "Bearer invalid.token.value" }
        });
        assert.equal(invalid.status, 401);

        const validToken = jwt.sign(
            { id: "507f1f77bcf86cd799439011", username: "alice", name: "Alice" },
            getJwtSecret(),
            { expiresIn: "1h" }
        );
        const meRes = await fetch(`${baseUrl}/api/v1/users/me`, {
            headers: { Authorization: `Bearer ${validToken}` }
        });
        assert.equal(meRes.status, 200);
        const meBody = await meRes.json();
        assert.equal(meBody.user.username, "alice");
    });

    it("handles room join, signaling relay, chat replay, room lock, kick, and host promotion", async () => {
        const c1 = await connectSocket(baseUrl);
        const c2 = await connectSocket(baseUrl);
        const c3 = await connectSocket(baseUrl);

        try {
            // 1. Host joins room
            const p1Joined = waitForEvent(c1, "user-joined");
            c1.emit("join-call", { roomId: "alpha-101", username: "HostUser" });
            const [joinedId1, ids1, participants1, hostId1] = await p1Joined;
            assert.equal(joinedId1, c1.id);
            assert.deepEqual(ids1, [c1.id]);
            assert.equal(hostId1, c1.id);
            assert.equal(participants1[0].isHost, true);

            // 2. Chat message stored and relayed
            const c1Chat = waitForEvent(c1, "chat-message");
            c1.emit("chat-message", "Welcome everyone", "HostUser");
            const [msgData] = await c1Chat;
            assert.equal(msgData, "Welcome everyone");

            // 3. Second participant joins and receives replay + participant list
            const c2Joined = waitForEvent(c2, "user-joined");
            const c2ReplayedChat = waitForEvent(c2, "chat-message");
            c2.emit("join-call", { roomId: "alpha-101", username: "PeerTwo" });
            const [joinedId2, ids2, , hostId2] = await c2Joined;
            assert.equal(joinedId2, c2.id);
            assert.equal(ids2.length, 2);
            assert.equal(hostId2, c1.id);
            const [replayedText] = await c2ReplayedChat;
            assert.equal(replayedText, "Welcome everyone");

            // 4. WebRTC signaling relayed to target peer
            const c2Signal = waitForEvent(c2, "signal");
            c1.emit("signal", c2.id, JSON.stringify({ sdp: { type: "offer" } }));
            const [fromId, signalPayload] = await c2Signal;
            assert.equal(fromId, c1.id);
            assert.equal(JSON.parse(signalPayload).sdp.type, "offer");

            // 5. Host locks room -> third participant is blocked
            const c2Lock = waitForEvent(c2, "room-lock-changed");
            c1.emit("toggle-room-lock");
            const [lockInfo] = await c2Lock;
            assert.equal(lockInfo.locked, true);

            const c3Locked = waitForEvent(c3, "room-locked");
            c3.emit("join-call", { roomId: "alpha-101", username: "Intruder" });
            await c3Locked;

            // Unlock and let c3 join, then test kick + host promotion
            const c2Unlock = waitForEvent(c2, "room-lock-changed");
            c1.emit("toggle-room-lock");
            assert.equal((await c2Unlock)[0].locked, false);

            const c3Joined = waitForEvent(c3, "user-joined");
            c3.emit("join-call", { roomId: "alpha-101", username: "PeerThree" });
            await c3Joined;

            const c3Kicked = waitForEvent(c3, "kicked-from-room");
            const c2Left = waitForEvent(c2, "user-left");
            c1.emit("kick-participant", c3.id);
            await c3Kicked;
            assert.equal((await c2Left)[0], c3.id);

            // 6. Host disconnects -> c2 is promoted to host
            const c2HostChanged = waitForEvent(c2, "host-changed");
            c1.disconnect();
            const [hostChangePayload] = await c2HostChanged;
            assert.equal(hostChangePayload.hostId, c2.id);
        } finally {
            c1.disconnect();
            c2.disconnect();
            c3.disconnect();
        }
    });
});
