import bcrypt from "bcrypt";
import httpStatus from "http-status";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { getJwtSecret } from "../middleware/auth.middleware.js";
import { Meeting } from "../models/meeting.model.js";
import { User } from "../models/user.model.js";

const normalizeUsername = (username) =>
    typeof username === "string" ? username.trim().toLowerCase() : "";

const login = async (req, res) => {
    const username = normalizeUsername(req.body?.username);
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!username || !password) {
        return res.status(httpStatus.BAD_REQUEST).json({ message: "Username and password are required" });
    }

    try {
        const user = await User.findOne({ username });
        if (!user) {
            return res.status(httpStatus.UNAUTHORIZED).json({ message: "Invalid username or password" });
        }

        const isPasswordCorrect = await bcrypt.compare(password, user.password);
        if (!isPasswordCorrect) {
            return res.status(httpStatus.UNAUTHORIZED).json({ message: "Invalid username or password" });
        }

        const token = jwt.sign(
            { id: user._id.toString(), username: user.username, name: user.name },
            getJwtSecret(),
            { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
        );

        return res.status(httpStatus.OK).json({
            token,
            user: {
                id: user._id,
                name: user.name,
                username: user.username
            }
        });
    } catch (error) {
        return res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ message: "Failed to log in" });
    }
};

const register = async (req, res) => {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const username = normalizeUsername(req.body?.username);
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!name || !username || !password) {
        return res.status(httpStatus.BAD_REQUEST).json({ message: "Name, username, and password are required" });
    }
    if (username.length < 3) {
        return res.status(httpStatus.BAD_REQUEST).json({ message: "Username must be at least 3 characters" });
    }
    if (password.length < 6) {
        return res.status(httpStatus.BAD_REQUEST).json({ message: "Password must be at least 6 characters" });
    }

    try {
        const existingUser = await User.findOne({ username });
        if (existingUser) {
            return res.status(httpStatus.CONFLICT).json({ message: "Username already exists" });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const newUser = new User({
            name,
            username,
            password: hashedPassword
        });

        await newUser.save();

        return res.status(httpStatus.CREATED).json({
            message: "User registered successfully",
            user: {
                id: newUser._id,
                name: newUser.name,
                username: newUser.username
            }
        });
    } catch (error) {
        return res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ message: "Failed to register user" });
    }
};

const getCurrentUser = async (req, res) => {
    return res.status(httpStatus.OK).json({ user: req.user });
};

const getUserHistory = async (req, res) => {
    try {
        const meetings = await Meeting.find({ userId: req.user.id })
            .sort({ date: -1 })
            .limit(50);
        return res.status(httpStatus.OK).json(meetings);
    } catch (error) {
        return res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ message: "Failed to fetch meeting history" });
    }
};

const addToHistory = async (req, res) => {
    const meetingCode = typeof req.body?.meeting_code === "string" ? req.body.meeting_code.trim() : "";

    if (!meetingCode) {
        return res.status(httpStatus.BAD_REQUEST).json({ message: "Meeting code is required" });
    }

    try {
        const newMeeting = new Meeting({
            userId: req.user.id,
            meetingCode
        });

        await newMeeting.save();
        return res.status(httpStatus.CREATED).json({
            message: "Added meeting to history",
            meeting: newMeeting
        });
    } catch (error) {
        return res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ message: "Failed to save meeting history" });
    }
};

const deleteHistoryItem = async (req, res) => {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(httpStatus.BAD_REQUEST).json({ message: "Invalid meeting history ID" });
    }

    try {
        const deleted = await Meeting.findOneAndDelete({ _id: id, userId: req.user.id });
        if (!deleted) {
            return res.status(httpStatus.NOT_FOUND).json({ message: "Meeting history entry not found" });
        }
        return res.status(httpStatus.OK).json({ message: "Meeting removed from history" });
    } catch (error) {
        return res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ message: "Failed to delete meeting history" });
    }
};

export { login, register, getCurrentUser, getUserHistory, addToHistory, deleteHistoryItem };
