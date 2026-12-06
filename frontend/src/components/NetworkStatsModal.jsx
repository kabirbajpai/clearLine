import CloseIcon from "@mui/icons-material/Close";
import { Box, Chip, IconButton, Paper, Typography } from "@mui/material";
import React from "react";

export default function NetworkStatsModal({ open, onClose, statsList }) {
    if (!open) return null;

    return (
        <Paper
            elevation={8}
            sx={{
                position: "fixed",
                top: 72,
                left: 20,
                width: { xs: "calc(100vw - 40px)", sm: 340 },
                maxHeight: "60vh",
                overflowY: "auto",
                bgcolor: "rgba(15, 23, 42, 0.96)",
                color: "#f8fafc",
                border: "1px solid rgba(148, 163, 184, 0.25)",
                borderRadius: 3,
                p: 2,
                zIndex: 40,
                backdropFilter: "blur(12px)"
            }}
        >
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1.5 }}>
                <Typography variant="subtitle1" fontWeight={700}>
                    WebRTC Diagnostics
                </Typography>
                <IconButton size="small" onClick={onClose} sx={{ color: "#94a3b8" }}>
                    <CloseIcon fontSize="small" />
                </IconButton>
            </Box>

            {statsList.length === 0 ? (
                <Typography variant="body2" sx={{ color: "#94a3b8" }}>
                    Waiting for active peer connections to collect RTT, packet loss, and media stats.
                </Typography>
            ) : (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                    {statsList.map((peer) => (
                        <Box
                            key={peer.peerId}
                            sx={{
                                p: 1.5,
                                borderRadius: 2,
                                bgcolor: "rgba(30, 41, 59, 0.75)",
                                border: "1px solid rgba(148, 163, 184, 0.18)"
                            }}
                        >
                            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
                                <Typography variant="body2" fontWeight={600}>
                                    {peer.username}
                                </Typography>
                                <Chip
                                    size="small"
                                    label={peer.connectionState || "connecting"}
                                    color={peer.connectionState === "connected" ? "success" : "warning"}
                                    variant="outlined"
                                />
                            </Box>
                            <Typography variant="caption" display="block" sx={{ color: "#cbd5e1" }}>
                                RTT Latency: {peer.rttMs !== null ? `${peer.rttMs} ms` : "N/A"}
                            </Typography>
                            <Typography variant="caption" display="block" sx={{ color: "#cbd5e1" }}>
                                Packets Lost: {peer.packetsLost ?? 0}
                            </Typography>
                            <Typography variant="caption" display="block" sx={{ color: "#cbd5e1" }}>
                                Video Inbound: {peer.resolution || "N/A"} {peer.fps ? `@ ${peer.fps} fps` : ""}
                            </Typography>
                        </Box>
                    ))}
                </Box>
            )}
        </Paper>
    );
}
