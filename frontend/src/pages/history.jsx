import DeleteIcon from "@mui/icons-material/Delete";
import HomeIcon from "@mui/icons-material/Home";
import VideocamIcon from "@mui/icons-material/Videocam";
import {
    Alert,
    Box,
    Button,
    Card,
    CardActions,
    CardContent,
    CircularProgress,
    IconButton,
    Typography
} from "@mui/material";
import React, { useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../contexts/AuthContext";
import withAuth from "../utils/withAuth";

function History() {
    const { getHistoryOfUser, deleteHistoryItem } = useContext(AuthContext);
    const [meetings, setMeetings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const navigate = useNavigate();

    useEffect(() => {
        const fetchHistory = async () => {
            try {
                const history = await getHistoryOfUser();
                setMeetings(Array.isArray(history) ? history : []);
            } catch {
                setError("Could not load meeting history.");
            } finally {
                setLoading(false);
            }
        };

        fetchHistory();
    }, [getHistoryOfUser]);

    const formatDate = (dateString) => {
        const date = new Date(dateString);
        return date.toLocaleString(undefined, {
            year: "numeric",
            month: "short",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit"
        });
    };

    const handleDelete = async (id) => {
        try {
            await deleteHistoryItem(id);
            setMeetings((prev) => prev.filter((item) => item._id !== id));
        } catch {
            setError("Failed to delete meeting entry.");
        }
    };

    return (
        <Box sx={{ minHeight: "100vh", bgcolor: "#090d16", color: "#f8fafc", p: 3 }}>
            <Box
                sx={{
                    maxWidth: 820,
                    mx: "auto",
                    display: "flex",
                    alignItems: "center",
                    gap: 1.5,
                    mb: 3
                }}
            >
                <IconButton onClick={() => navigate("/home")} sx={{ color: "#f8fafc" }}>
                    <HomeIcon />
                </IconButton>
                <Typography variant="h5" fontWeight={700}>
                    Meeting History
                </Typography>
            </Box>

            <Box sx={{ maxWidth: 820, mx: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
                {error && <Alert severity="error">{error}</Alert>}

                {loading ? (
                    <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
                        <CircularProgress />
                    </Box>
                ) : meetings.length === 0 ? (
                    <Card sx={{ bgcolor: "#0f172a", color: "#94a3b8", border: "1px solid #1e293b" }}>
                        <CardContent>
                            <Typography variant="body1">
                                No meetings recorded yet. Start or join a meeting from your home
                                dashboard.
                            </Typography>
                        </CardContent>
                    </Card>
                ) : (
                    meetings.map((item) => (
                        <Card
                            key={item._id}
                            variant="outlined"
                            sx={{
                                bgcolor: "#0f172a",
                                color: "#f8fafc",
                                borderColor: "rgba(148,163,184,0.2)",
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                px: 1
                            }}
                        >
                            <CardContent>
                                <Typography variant="subtitle1" fontWeight={700}>
                                    Room: {item.meetingCode}
                                </Typography>
                                <Typography variant="body2" sx={{ color: "#94a3b8" }}>
                                    {formatDate(item.date)}
                                </Typography>
                            </CardContent>
                            <CardActions>
                                <Button
                                    size="small"
                                    variant="contained"
                                    startIcon={<VideocamIcon />}
                                    onClick={() => navigate(`/meet/${item.meetingCode}`)}
                                >
                                    Rejoin
                                </Button>
                                <IconButton
                                    onClick={() => handleDelete(item._id)}
                                    sx={{ color: "#f87171" }}
                                    title="Remove from history"
                                >
                                    <DeleteIcon />
                                </IconButton>
                            </CardActions>
                        </Card>
                    ))
                )}
            </Box>
        </Box>
    );
}

export default withAuth(History);
