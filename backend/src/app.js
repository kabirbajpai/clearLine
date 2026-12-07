import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import mongoose from "mongoose";
import { createServer } from "node:http";
import { fileURLToPath, pathToFileURL } from "node:url";
import { connectToSocket } from "./controllers/socketManager.js";
import userRoutes from "./routes/users.routes.js";

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

const DEFAULT_ALLOWED_ORIGINS = [
    "http://localhost:3000",
    "https://clearline-1-f2ky.onrender.com"
];

/**
 * Parses and normalizes allowed CORS origins (strips trailing slashes so Render URLs match browser Origin headers).
 * @param {string | undefined} rawOrigin
 */
export const parseAllowedOrigins = (rawOrigin) => {
    if (!rawOrigin || !rawOrigin.trim()) {
        return DEFAULT_ALLOWED_ORIGINS;
    }
    if (rawOrigin.trim() === "*") {
        return "*";
    }
    const list = rawOrigin
        .split(",")
        .map((item) => item.trim().replace(/\/+$/, ""))
        .filter(Boolean);
    return list.length > 0 ? list : DEFAULT_ALLOWED_ORIGINS;
};

/**
 * Builds the Express application, HTTP server, and Socket.IO signaling server.
 * Separated from DB connection/listening so integration tests can instantiate it cleanly.
 */
export const createApp = () => {
    const app = express();
    const server = createServer(app);
    const allowedOrigin = parseAllowedOrigins(process.env.CLIENT_ORIGIN);

    const io = connectToSocket(server, { corsOrigin: allowedOrigin });

    app.set("port", process.env.PORT || 8000);
    app.use(
        cors({
            origin: allowedOrigin,
            credentials: true
        })
    );
    app.use(express.json({ limit: "40kb" }));
    app.use(express.urlencoded({ limit: "40kb", extended: true }));

    app.get("/", (_req, res) => {
        res.json({
            service: "ClearLine API",
            status: "ok",
            health: "/health"
        });
    });

    app.get("/health", (_req, res) => {
        res.json({
            status: "ok",
            dbState: mongoose.connection.readyState,
            uptimeSeconds: Math.round(process.uptime())
        });
    });

    app.use("/api/v1/users", userRoutes);

    return { app, server, io };
};

const start = async () => {
    const mongoUri = process.env.MONGO_URI;
    if (!mongoUri) {
        console.error(
            "Missing MONGO_URI environment variable. Copy backend/.env.example to backend/.env and configure it."
        );
        process.exit(1);
    }

    const { app, server } = createApp();
    const connectionDb = await mongoose.connect(mongoUri);
    console.log(`MongoDB connected: ${connectionDb.connection.host}`);

    const port = app.get("port");
    server.listen(port, () => {
        console.log(`ClearLine server listening on port ${port}`);
    });
};

const isDirectExecution =
    process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
    start().catch((err) => {
        console.error("Failed to start server:", err);
        process.exit(1);
    });
}
