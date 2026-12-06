import axios from "axios";
import httpStatus from "http-status";
import { createContext, useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import server from "../environment";

export const AuthContext = createContext({});

const client = axios.create({
    baseURL: `${server}/api/v1/users`
});

client.interceptors.request.use((config) => {
    const token = localStorage.getItem("token");
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

export const AuthProvider = ({ children }) => {
    const [userData, setUserData] = useState(null);
    const [authLoading, setAuthLoading] = useState(() => Boolean(localStorage.getItem("token")));
    const navigate = useNavigate();

    const verifySession = useCallback(async () => {
        const token = localStorage.getItem("token");
        if (!token) {
            setUserData(null);
            setAuthLoading(false);
            return null;
        }

        try {
            const response = await client.get("/me");
            setUserData(response.data.user);
            return response.data.user;
        } catch {
            localStorage.removeItem("token");
            setUserData(null);
            return null;
        } finally {
            setAuthLoading(false);
        }
    }, []);

    useEffect(() => {
        verifySession();
    }, [verifySession]);

    const handleRegister = useCallback(async (name, username, password) => {
        const response = await client.post("/register", {
            name,
            username,
            password
        });

        if (response.status === httpStatus.CREATED) {
            return response.data.message;
        }
        return response.data?.message || "Registered";
    }, []);

    const handleLogin = useCallback(
        async (username, password) => {
            const response = await client.post("/login", {
                username,
                password
            });

            if (response.status === httpStatus.OK) {
                localStorage.setItem("token", response.data.token);
                setUserData(response.data.user);
                navigate("/home");
            }
        },
        [navigate]
    );

    const logout = useCallback(() => {
        localStorage.removeItem("token");
        setUserData(null);
        navigate("/auth");
    }, [navigate]);

    const getHistoryOfUser = useCallback(async () => {
        const response = await client.get("/get_all_activity");
        return response.data;
    }, []);

    const addToUserHistory = useCallback(async (meetingCode) => {
        const response = await client.post("/add_to_activity", {
            meeting_code: meetingCode
        });
        return response.data;
    }, []);

    const deleteHistoryItem = useCallback(async (id) => {
        const response = await client.delete(`/activity/${id}`);
        return response.data;
    }, []);

    const value = useMemo(
        () => ({
            userData,
            setUserData,
            authLoading,
            verifySession,
            handleRegister,
            handleLogin,
            logout,
            getHistoryOfUser,
            addToUserHistory,
            deleteHistoryItem
        }),
        [
            userData,
            authLoading,
            verifySession,
            handleRegister,
            handleLogin,
            logout,
            getHistoryOfUser,
            addToUserHistory,
            deleteHistoryItem
        ]
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
