import httpStatus from "http-status";
import jwt from "jsonwebtoken";

const DEV_FALLBACK_SECRET = "pulsemeet-dev-only-secret-change-in-prod";

export const getJwtSecret = () => {
    if (process.env.JWT_SECRET) {
        return process.env.JWT_SECRET;
    }
    if (process.env.NODE_ENV === "production") {
        throw new Error("JWT_SECRET environment variable must be configured in production.");
    }
    return DEV_FALLBACK_SECRET;
};

/**
 * Verifies the Bearer JWT in the Authorization header and attaches `req.user`.
 */
export const requireAuth = (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(httpStatus.UNAUTHORIZED).json({ message: "Authentication token required" });
    }

    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
        return res.status(httpStatus.UNAUTHORIZED).json({ message: "Authentication token required" });
    }

    try {
        const decoded = jwt.verify(token, getJwtSecret());
        req.user = {
            id: decoded.id,
            username: decoded.username,
            name: decoded.name
        };
        return next();
    } catch {
        return res.status(httpStatus.UNAUTHORIZED).json({ message: "Invalid or expired token" });
    }
};
