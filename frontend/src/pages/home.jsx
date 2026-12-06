import RestoreIcon from "@mui/icons-material/Restore";
import VideoCallIcon from "@mui/icons-material/VideoCall";
import { Alert, Box, Button, IconButton, TextField, Typography } from "@mui/material";
import React, { useContext, useState } from "react";
import { useNavigate } from "react-router-dom";
import "../App.css";
import { AuthContext } from "../contexts/AuthContext";
import { generateMeetingCode, normalizeRoomCode } from "../utils/meetingCode";
import withAuth from "../utils/withAuth";

function HomeComponent() {
    const navigate = useNavigate();
    const [meetingCode, setMeetingCode] = useState("");
    const [error, setError] = useState("");
    const { addToUserHistory, logout, userData } = useContext(AuthContext);

    const joinRoom = async (codeToJoin) => {
        const cleanCode = normalizeRoomCode(codeToJoin);
        if (!cleanCode) {
            setError("Please enter a meeting code or start a new meeting.");
            return;
        }
        setError("");
        try {
            await addToUserHistory(cleanCode);
        } catch {
            // Do not block joining call if history logging fails
        }
        navigate(`/meet/${cleanCode}`);
    };

    const handleCreateMeeting = () => {
        const newCode = generateMeetingCode();
        joinRoom(newCode);
    };

    return (
        <>
            <div className="navBar">
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                    <Typography variant="h6" fontWeight={700}>
                        PulseMeet
                    </Typography>
                    {userData?.name && (
                        <Typography variant="body2" sx={{ color: "#94a3b8" }}>
                            Hi, {userData.name}
                        </Typography>
                    )}
                </Box>

                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <IconButton
                        onClick={() => navigate("/history")}
                        sx={{ color: "#e2e8f0" }}
                        title="Meeting History"
                    >
                        <RestoreIcon />
                    </IconButton>
                    <Button onClick={() => navigate("/history")} sx={{ color: "#e2e8f0" }}>
                        History
                    </Button>
                    <Button variant="outlined" color="inherit" onClick={logout}>
                        Logout
                    </Button>
                </Box>
            </div>

            <div className="meetContainer">
                <div className="leftPanel">
                    <Typography variant="h3" fontWeight={800} sx={{ lineHeight: 1.15 }}>
                        Start or join a secure WebRTC call in seconds.
                    </Typography>
                    <Typography variant="body1" sx={{ color: "#94a3b8" }}>
                        Create a fresh meeting link or enter an existing room code to collaborate
                        with video, screen sharing, and peer-to-peer file transfer.
                    </Typography>

                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, mt: 1 }}>
                        <Button
                            variant="contained"
                            size="large"
                            startIcon={<VideoCallIcon />}
                            onClick={handleCreateMeeting}
                            sx={{ fontWeight: 700, px: 3 }}
                        >
                            New Meeting
                        </Button>

                        <TextField
                            value={meetingCode}
                            onChange={(e) => setMeetingCode(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") joinRoom(meetingCode);
                            }}
                            label="Enter meeting code"
                            variant="outlined"
                            size="medium"
                            InputLabelProps={{ sx: { color: "#94a3b8" } }}
                            InputProps={{
                                sx: {
                                    color: "#f8fafc",
                                    bgcolor: "rgba(30, 41, 59, 0.7)"
                                }
                            }}
                        />
                        <Button
                            onClick={() => joinRoom(meetingCode)}
                            variant="outlined"
                            size="large"
                            sx={{ color: "#f8fafc", borderColor: "rgba(148,163,184,0.4)" }}
                        >
                            Join
                        </Button>
                    </Box>

                    {error && <Alert severity="warning">{error}</Alert>}
                </div>

                <div className="rightPanel">
                    <img src="/logo3.png" alt="PulseMeet workspace illustration" />
                </div>
            </div>
        </>
    );
}

export default withAuth(HomeComponent);
