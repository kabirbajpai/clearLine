import MicOffIcon from "@mui/icons-material/MicOff";
import PanToolIcon from "@mui/icons-material/PanTool";
import PersonRemoveIcon from "@mui/icons-material/PersonRemove";
import ScreenShareIcon from "@mui/icons-material/ScreenShare";
import VolumeOffIcon from "@mui/icons-material/VolumeOff";
import { Avatar, Chip, IconButton, Tooltip } from "@mui/material";
import React, { useEffect, useRef } from "react";
import styles from "../styles/videoComponent.module.css";

const getInitials = (name) => {
    if (!name) return "?";
    return name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || "")
        .join("");
};

export default function VideoTile({
    stream,
    username,
    isLocal = false,
    isHost = false,
    audioEnabled = true,
    videoEnabled = true,
    screenSharing = false,
    handRaised = false,
    isSpeaking = false,
    canModerate = false,
    onMutePeer,
    onKickPeer
}) {
    const videoRef = useRef(null);

    useEffect(() => {
        const el = videoRef.current;
        if (!el) return;
        if (el.srcObject !== stream) {
            el.srcObject = stream || null;
        }
    }, [stream]);

    const showVideo = Boolean(stream && (videoEnabled || screenSharing));

    return (
        <div className={`${styles.videoTile} ${isSpeaking ? styles.speakingTile : ""}`}>
            <video
                ref={videoRef}
                autoPlay
                playsInline
                muted={isLocal}
                className={`${styles.videoElement} ${isLocal && !screenSharing ? styles.mirroredVideo : ""} ${
                    showVideo ? "" : styles.hiddenVideo
                }`}
            />

            {!showVideo && (
                <div className={styles.avatarFallback}>
                    <Avatar
                        sx={{
                            width: 72,
                            height: 72,
                            fontSize: "1.5rem",
                            bgcolor: "#2563eb",
                            fontWeight: 600
                        }}
                    >
                        {getInitials(username)}
                    </Avatar>
                </div>
            )}

            <div className={styles.tileTopBar}>
                <div className={styles.tileBadges}>
                    {handRaised && (
                        <Chip
                            size="small"
                            icon={<PanToolIcon fontSize="small" />}
                            label="Hand raised"
                            sx={{ bgcolor: "#f59e0b", color: "#111827", fontWeight: 600 }}
                        />
                    )}
                    {screenSharing && (
                        <Chip
                            size="small"
                            icon={<ScreenShareIcon fontSize="small" />}
                            label="Presenting"
                            sx={{ bgcolor: "#10b981", color: "#06281e", fontWeight: 600 }}
                        />
                    )}
                </div>

                {canModerate && (
                    <div className={styles.hostActions}>
                        <Tooltip title="Mute participant">
                            <IconButton
                                size="small"
                                onClick={onMutePeer}
                                sx={{ bgcolor: "rgba(15, 23, 42, 0.75)", color: "#f8fafc" }}
                            >
                                <VolumeOffIcon fontSize="small" />
                            </IconButton>
                        </Tooltip>
                        <Tooltip title="Remove from call">
                            <IconButton
                                size="small"
                                onClick={onKickPeer}
                                sx={{ bgcolor: "rgba(127, 29, 29, 0.85)", color: "#fee2e2" }}
                            >
                                <PersonRemoveIcon fontSize="small" />
                            </IconButton>
                        </Tooltip>
                    </div>
                )}
            </div>

            <div className={styles.tileBottomBar}>
                <span className={styles.participantName}>
                    {username} {isLocal ? "(You)" : ""}
                </span>
                <div className={styles.tileStatusIcons}>
                    {isHost && (
                        <span className={styles.hostTag}>Host</span>
                    )}
                    {!audioEnabled && (
                        <span className={styles.mutedPill} title="Microphone muted">
                            <MicOffIcon sx={{ fontSize: 16 }} />
                        </span>
                    )}
                </div>
            </div>
        </div>
    );
}
