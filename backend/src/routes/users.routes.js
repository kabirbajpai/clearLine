import { Router } from "express";
import {
    addToHistory,
    deleteHistoryItem,
    getCurrentUser,
    getUserHistory,
    login,
    register
} from "../controllers/user.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";

const router = Router();

router.post("/login", login);
router.post("/register", register);
router.get("/me", requireAuth, getCurrentUser);
router.get("/get_all_activity", requireAuth, getUserHistory);
router.post("/add_to_activity", requireAuth, addToHistory);
router.delete("/activity/:id", requireAuth, deleteHistoryItem);

export default router;
