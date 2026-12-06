import AttachFileIcon from "@mui/icons-material/AttachFile";
import CallEndIcon from "@mui/icons-material/CallEnd";
import ChatIcon from "@mui/icons-material/Chat";
import CloseIcon from "@mui/icons-material/Close";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DownloadIcon from "@mui/icons-material/Download";
import LockIcon from "@mui/icons-material/Lock";
import LockOpenIcon from "@mui/icons-material/LockOpen";
import MicIcon from "@mui/icons-material/Mic";
import MicOffIcon from "@mui/icons-material/MicOff";
import NetworkCheckIcon from "@mui/icons-material/NetworkCheck";
import PanToolIcon from "@mui/icons-material/PanTool";
import ScreenShareIcon from "@mui/icons-material/ScreenShare";
import SendIcon from "@mui/icons-material/Send";
import StopScreenShareIcon from "@mui/icons-material/StopScreenShare";
import VideocamIcon from "@mui/icons-material/Videocam";
import VideocamOffIcon from "@mui/icons-material/VideocamOff";
import VolumeOffIcon from "@mui/icons-material/VolumeOff";
import {
    Alert,
    Badge,
    Box,
    Button,
    Chip,
    IconButton,
    Snackbar,
    TextField,
    Tooltip,
    Typography
} from "@mui/material";
import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import io from "socket.io-client";
import NetworkStatsModal from "../components/NetworkStatsModal";
import VideoTile from "../components/VideoTile";
import { AuthContext } from "../contexts/AuthContext";
import server, { getIceServers } from "../environment";
import styles from "../styles/videoComponent.module.css";
import {
    attachAudioLevelMonitor,
    createBlackVideoTrack,
    createSilentAudioTrack,
    formatBytes
} from "../utils/mediaHelpers";
import { normalizeRoomCode } from "../utils/meetingCode";

const MAX_P2P_FILE_BYTES = 3 * 1024 * 1024; // 3 MB limit for single-message DataChannel transfer

export default function VideoMeetComponent() {
    const { url } = useParams();
    const roomId = normalizeRoomCode(url) || "general-room";
    const navigate = useNavigate();
    const { userData } = useContext(AuthContext);

    const socketRef = useRef(null);
    const socketIdRef = useRef(null);
    const lobbyVideoRef = useRef(null);
    const fileInputRef = useRef(null);

    // Peer connection & WebRTC state refs (avoid stale closures in socket/RTC callbacks)
    const connectionsRef = useRef({});
    const dataChannelsRef = useRef({});
    const pendingIceRef = useRef({});
    const makingOfferRef = useRef({});
    const localStreamRef = useRef(null);
    const remoteStreamsRef = useRef({});
    const audioCleanupsRef = useRef({});

    const [inLobby, setInLobby] = useState(true);
    const [username, setUsername] = useState("");
    const [localStream, setLocalStream] = useState(null);
    const [videoEnabled, setVideoEnabled] = useState(true);
    const [audioEnabled, setAudioEnabled] = useState(true);
    const [screenSharing, setScreenSharing] = useState(false);
    const [handRaised, setHandRaised] = useState(false);

    const [participants, setParticipants] = useState({});
    const [remoteVideos, setRemoteVideos] = useState([]);
    const [hostId, setHostId] = useState(null);
    const [roomLocked, setRoomLocked] = useState(false);
    const [speakingMap, setSpeakingMap] = useState({});

    const [showChat, setShowChat] = useState(false);
    const [messages, setMessages] = useState([]);
    const [messageText, setMessageText] = useState("");
    const [newMessagesCount, setNewMessagesCount] = useState(0);

    const [showStats, setShowStats] = useState(false);
    const [networkStats, setNetworkStats] = useState([]);
    const [toast, setToast] = useState({ open: false, text: "", severity: "info" });

    const showChatRef = useRef(showChat);
    useEffect(() => {
        showChatRef.current = showChat;
    }, [showChat]);

    const usernameRef = useRef(username);
    useEffect(() => {
        usernameRef.current = username;
    }, [username]);

    // Pre-fill username when authenticated user is present
    useEffect(() => {
        if (userData?.name && !username) {
            setUsername(userData.name);
        }
    }, [userData, username]);

    const showToast = useCallback((text, severity = "info") => {
        setToast({ open: true, text, severity });
    }, []);

    const buildFallbackStream = useCallback(() => {
        const tracks = [];
        const blackTrack = createBlackVideoTrack();
        const silentTrack = createSilentAudioTrack();
        if (blackTrack) tracks.push(blackTrack);
        if (silentTrack) tracks.push(silentTrack);
        return new MediaStream(tracks);
    }, []);

    const attachLocalMonitor = useCallback((stream) => {
        if (audioCleanupsRef.current.local) {
            audioCleanupsRef.current.local();
        }
        audioCleanupsRef.current.local = attachAudioLevelMonitor(stream, (speaking) => {
            setSpeakingMap((prev) =>
                prev.local === speaking ? prev : { ...prev, local: speaking }
            );
        });
    }, []);

    // Initialize local preview stream once on mount; clean up everything on unmount
    useEffect(() => {
        let mounted = true;

        const initMedia = async () => {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: true,
                    audio: true
                });
                if (!mounted) {
                    stream.getTracks().forEach((t) => t.stop());
                    return;
                }
                localStreamRef.current = stream;
                setLocalStream(stream);
                setVideoEnabled(true);
                setAudioEnabled(true);
                attachLocalMonitor(stream);
            } catch {
                // Fall back to black/silent stream if camera/mic permissions are unavailable
                if (!mounted) return;
                const fallback = buildFallbackStream();
                localStreamRef.current = fallback;
                setLocalStream(fallback);
                setVideoEnabled(false);
                setAudioEnabled(false);
                showToast(
                    "Camera or microphone access was denied. Joined with media muted.",
                    "warning"
                );
            }
        };

        initMedia();

        return () => {
            mounted = false;
            Object.values(audioCleanupsRef.current).forEach((cleanup) => {
                if (typeof cleanup === "function") cleanup();
            });
            audioCleanupsRef.current = {};

            if (localStreamRef.current) {
                localStreamRef.current.getTracks().forEach((t) => t.stop());
            }
            Object.values(connectionsRef.current).forEach((pc) => {
                try {
                    pc.close();
                } catch {
                    // ignore
                }
            });
            connectionsRef.current = {};
            dataChannelsRef.current = {};
            if (socketRef.current) {
                socketRef.current.disconnect();
            }
        };
    }, [attachLocalMonitor, buildFallbackStream, showToast]);

    // Attach localStream to lobby preview video element
    useEffect(() => {
        if (inLobby && lobbyVideoRef.current && localStream) {
            lobbyVideoRef.current.srcObject = localStream;
        }
    }, [inLobby, localStream]);

    const replaceTrackOnPeers = useCallback((kind, newTrack) => {
        Object.values(connectionsRef.current).forEach((pc) => {
            const sender = pc.getSenders().find((s) => s.track && s.track.kind === kind);
            if (sender) {
                sender.replaceTrack(newTrack).catch((err) => {
                    console.error(`replaceTrack(${kind}) failed:`, err);
                });
            } else if (localStreamRef.current && newTrack) {
                pc.addTrack(newTrack, localStreamRef.current);
            }
        });
    }, []);

    const setupDataChannel = useCallback((peerId, channel) => {
        dataChannelsRef.current[peerId] = channel;
        channel.onmessage = (event) => {
            try {
                const payload = JSON.parse(event.data);
                if (payload?.type === "file") {
                    setMessages((prev) => [
                        ...prev,
                        {
                            id: payload.id || `${Date.now()}-${Math.random()}`,
                            sender: payload.sender || "Peer",
                            type: "file",
                            fileName: payload.name,
                            fileSize: payload.size,
                            dataUrl: payload.dataUrl,
                            timestamp: payload.timestamp || Date.now()
                        }
                    ]);
                    if (!showChatRef.current) {
                        setNewMessagesCount((n) => n + 1);
                    }
                }
            } catch {
                // Ignore malformed DataChannel frames
            }
        };
        channel.onclose = () => {
            delete dataChannelsRef.current[peerId];
        };
    }, []);

    const createPeerConnection = useCallback(
        (peerId, shouldCreateDataChannel) => {
            if (connectionsRef.current[peerId]) {
                return connectionsRef.current[peerId];
            }

            const pc = new RTCPeerConnection(getIceServers());
            connectionsRef.current[peerId] = pc;
            pendingIceRef.current[peerId] = [];
            makingOfferRef.current[peerId] = false;

            const stream = localStreamRef.current;
            if (stream) {
                stream.getTracks().forEach((track) => {
                    pc.addTrack(track, stream);
                });
            }

            if (shouldCreateDataChannel) {
                const dc = pc.createDataChannel("file-transfer");
                setupDataChannel(peerId, dc);
            }

            pc.ondatachannel = (event) => {
                setupDataChannel(peerId, event.channel);
            };

            pc.onicecandidate = (event) => {
                if (event.candidate && socketRef.current) {
                    socketRef.current.emit(
                        "signal",
                        peerId,
                        JSON.stringify({ ice: event.candidate })
                    );
                }
            };

            pc.ontrack = (event) => {
                const incomingStream =
                    event.streams && event.streams[0]
                        ? event.streams[0]
                        : new MediaStream([event.track]);

                remoteStreamsRef.current[peerId] = incomingStream;

                if (audioCleanupsRef.current[peerId]) {
                    audioCleanupsRef.current[peerId]();
                }
                audioCleanupsRef.current[peerId] = attachAudioLevelMonitor(
                    incomingStream,
                    (speaking) => {
                        setSpeakingMap((prev) =>
                            prev[peerId] === speaking ? prev : { ...prev, [peerId]: speaking }
                        );
                    }
                );

                setRemoteVideos((prev) => {
                    const exists = prev.some((v) => v.socketId === peerId);
                    if (exists) {
                        return prev.map((v) =>
                            v.socketId === peerId ? { ...v, stream: incomingStream } : v
                        );
                    }
                    return [...prev, { socketId: peerId, stream: incomingStream }];
                });
            };

            pc.onnegotiationneeded = async () => {
                try {
                    makingOfferRef.current[peerId] = true;
                    const offer = await pc.createOffer();
                    if (pc.signalingState !== "stable") return;
                    await pc.setLocalDescription(offer);
                    socketRef.current?.emit(
                        "signal",
                        peerId,
                        JSON.stringify({ sdp: pc.localDescription })
                    );
                } catch (err) {
                    console.error("Negotiation error:", err);
                } finally {
                    makingOfferRef.current[peerId] = false;
                }
            };

            return pc;
        },
        [setupDataChannel]
    );

    const handleSignal = useCallback(
        async (fromId, rawMessage) => {
            if (fromId === socketIdRef.current) return;

            let signal;
            try {
                signal = JSON.parse(rawMessage);
            } catch {
                return;
            }

            const pc =
                connectionsRef.current[fromId] || createPeerConnection(fromId, false);
            const isPolite = (socketIdRef.current || "") < fromId;

            try {
                if (signal.sdp) {
                    const description = new RTCSessionDescription(signal.sdp);
                    const offerCollision =
                        description.type === "offer" &&
                        (makingOfferRef.current[fromId] || pc.signalingState !== "stable");

                    if (offerCollision && !isPolite) {
                        return;
                    }

                    await pc.setRemoteDescription(description);

                    // Flush buffered ICE candidates now that remote description is set
                    const buffered = pendingIceRef.current[fromId] || [];
                    pendingIceRef.current[fromId] = [];
                    for (const candidate of buffered) {
                        await pc.addIceCandidate(new RTCIceCandidate(candidate));
                    }

                    if (description.type === "offer") {
                        const answer = await pc.createAnswer();
                        await pc.setLocalDescription(answer);
                        socketRef.current?.emit(
                            "signal",
                            fromId,
                            JSON.stringify({ sdp: pc.localDescription })
                        );
                    }
                } else if (signal.ice) {
                    if (pc.remoteDescription) {
                        await pc.addIceCandidate(new RTCIceCandidate(signal.ice));
                    } else {
                        if (!pendingIceRef.current[fromId]) {
                            pendingIceRef.current[fromId] = [];
                        }
                        pendingIceRef.current[fromId].push(signal.ice);
                    }
                }
            } catch (err) {
                console.error("WebRTC signal handling error:", err);
            }
        },
        [createPeerConnection]
    );

    const cleanupPeer = useCallback((peerId) => {
        if (audioCleanupsRef.current[peerId]) {
            audioCleanupsRef.current[peerId]();
            delete audioCleanupsRef.current[peerId];
        }
        if (connectionsRef.current[peerId]) {
            try {
                connectionsRef.current[peerId].close();
            } catch {
                // ignore
            }
            delete connectionsRef.current[peerId];
        }
        delete dataChannelsRef.current[peerId];
        delete pendingIceRef.current[peerId];
        delete remoteStreamsRef.current[peerId];
        setRemoteVideos((prev) => prev.filter((v) => v.socketId !== peerId));
        setParticipants((prev) => {
            const copy = { ...prev };
            delete copy[peerId];
            return copy;
        });
        setSpeakingMap((prev) => {
            const copy = { ...prev };
            delete copy[peerId];
            return copy;
        });
    }, []);

    const connectToSocketServer = useCallback(
        (displayName) => {
            const socket = io(server, { transports: ["websocket", "polling"] });
            socketRef.current = socket;

            socket.on("connect", () => {
                socketIdRef.current = socket.id;
                socket.emit("join-call", {
                    roomId,
                    username: displayName,
                    audioEnabled,
                    videoEnabled
                });
            });

            socket.on("signal", handleSignal);

            socket.on("room-locked", ({ message }) => {
                showToast(message || "This room is locked by the host.", "error");
                socket.disconnect();
                setInLobby(true);
            });

            socket.on("room-lock-changed", ({ locked }) => {
                setRoomLocked(Boolean(locked));
            });

            socket.on("host-changed", ({ hostId: nextHostId, participants: list }) => {
                setHostId(nextHostId);
                if (Array.isArray(list)) {
                    const nextMap = {};
                    list.forEach((p) => {
                        nextMap[p.socketId] = p;
                    });
                    setParticipants(nextMap);
                }
                if (nextHostId === socketIdRef.current) {
                    showToast("You are now the meeting host.", "info");
                }
            });

            socket.on("participant-updated", (updated) => {
                if (!updated?.socketId) return;
                setParticipants((prev) => ({
                    ...prev,
                    [updated.socketId]: updated
                }));
            });

            socket.on("force-mute", ({ by }) => {
                const stream = localStreamRef.current;
                if (stream) {
                    stream.getAudioTracks().forEach((t) => {
                        t.enabled = false;
                    });
                }
                setAudioEnabled(false);
                socket.emit("media-state-changed", { audioEnabled: false });
                showToast(`You were muted by ${by || "the host"}.`, "warning");
            });

            socket.on("kicked-from-room", ({ message }) => {
                showToast(message || "Removed by host.", "error");
                Object.keys(connectionsRef.current).forEach(cleanupPeer);
                socket.disconnect();
                setInLobby(true);
            });

            socket.on("chat-message", (data, sender, senderId, timestamp) => {
                setMessages((prev) => [
                    ...prev,
                    {
                        id: `${timestamp || Date.now()}-${Math.random()}`,
                        sender,
                        data,
                        socketId: senderId,
                        type: "text",
                        timestamp: timestamp || Date.now()
                    }
                ]);
                if (!showChatRef.current && senderId !== socketIdRef.current) {
                    setNewMessagesCount((n) => n + 1);
                }
            });

            socket.on("user-left", (leftId) => {
                cleanupPeer(leftId);
            });

            socket.on("user-joined", async (joinedId, clientIds, participantList, roomHostId) => {
                if (roomHostId) setHostId(roomHostId);

                if (Array.isArray(participantList)) {
                    const nextMap = {};
                    participantList.forEach((p) => {
                        nextMap[p.socketId] = p;
                    });
                    setParticipants(nextMap);
                }

                const isSelfJoining = joinedId === socketIdRef.current;

                for (const peerId of clientIds) {
                    if (peerId === socketIdRef.current) continue;
                    const alreadyConnected = Boolean(connectionsRef.current[peerId]);
                    const pc = createPeerConnection(peerId, isSelfJoining);

                    if (isSelfJoining && !alreadyConnected) {
                        try {
                            makingOfferRef.current[peerId] = true;
                            const offer = await pc.createOffer();
                            await pc.setLocalDescription(offer);
                            socket.emit(
                                "signal",
                                peerId,
                                JSON.stringify({ sdp: pc.localDescription })
                            );
                        } catch (err) {
                            console.error("Initial offer failed:", err);
                        } finally {
                            makingOfferRef.current[peerId] = false;
                        }
                    }
                }
            });
        },
        [
            audioEnabled,
            cleanupPeer,
            createPeerConnection,
            handleSignal,
            roomId,
            showToast,
            videoEnabled
        ]
    );

    const handleJoinRoom = () => {
        const cleanName = username.trim() || "Guest";
        setUsername(cleanName);
        setInLobby(false);
        connectToSocketServer(cleanName);
    };

    const toggleAudio = async () => {
        const nextAudio = !audioEnabled;
        const stream = localStreamRef.current;

        if (stream && stream.getAudioTracks().length > 0) {
            const currentTrack = stream.getAudioTracks()[0];
            if (nextAudio && currentTrack.label === "" && currentTrack.readyState === "live") {
                // Attempt to acquire real microphone if previously using silent oscillator
                try {
                    const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
                    const realAudioTrack = micStream.getAudioTracks()[0];
                    stream.removeTrack(currentTrack);
                    currentTrack.stop();
                    stream.addTrack(realAudioTrack);
                    replaceTrackOnPeers("audio", realAudioTrack);
                    attachLocalMonitor(stream);
                } catch {
                    showToast("Microphone permission unavailable.", "warning");
                    return;
                }
            } else {
                stream.getAudioTracks().forEach((t) => {
                    t.enabled = nextAudio;
                });
            }
        }

        setAudioEnabled(nextAudio);
        socketRef.current?.emit("media-state-changed", { audioEnabled: nextAudio });
    };

    const toggleVideo = async () => {
        if (screenSharing) {
            showToast("Stop screen sharing before toggling your camera.", "info");
            return;
        }

        const nextVideo = !videoEnabled;
        const stream = localStreamRef.current;
        if (!stream) return;

        const oldTrack = stream.getVideoTracks()[0];

        if (nextVideo) {
            try {
                const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
                const camTrack = camStream.getVideoTracks()[0];
                if (oldTrack) {
                    stream.removeTrack(oldTrack);
                    oldTrack.stop();
                }
                stream.addTrack(camTrack);
                replaceTrackOnPeers("video", camTrack);
                setLocalStream(new MediaStream(stream.getTracks()));
                setVideoEnabled(true);
                socketRef.current?.emit("media-state-changed", { videoEnabled: true });
            } catch {
                showToast("Camera permission unavailable.", "warning");
            }
        } else {
            const blackTrack = createBlackVideoTrack();
            if (oldTrack) {
                stream.removeTrack(oldTrack);
                oldTrack.stop();
            }
            stream.addTrack(blackTrack);
            replaceTrackOnPeers("video", blackTrack);
            setLocalStream(new MediaStream(stream.getTracks()));
            setVideoEnabled(false);
            socketRef.current?.emit("media-state-changed", { videoEnabled: false });
        }
    };

    const stopScreenShare = useCallback(async () => {
        const stream = localStreamRef.current;
        if (!stream) return;

        const currentVideo = stream.getVideoTracks()[0];
        if (currentVideo) {
            currentVideo.onended = null;
            stream.removeTrack(currentVideo);
            currentVideo.stop();
        }

        let replacementTrack;
        if (videoEnabled) {
            try {
                const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
                replacementTrack = camStream.getVideoTracks()[0];
            } catch {
                replacementTrack = createBlackVideoTrack();
                setVideoEnabled(false);
            }
        } else {
            replacementTrack = createBlackVideoTrack();
        }

        stream.addTrack(replacementTrack);
        replaceTrackOnPeers("video", replacementTrack);
        setLocalStream(new MediaStream(stream.getTracks()));
        setScreenSharing(false);
        socketRef.current?.emit("media-state-changed", { screenSharing: false });
    }, [replaceTrackOnPeers, videoEnabled]);

    const toggleScreenShare = async () => {
        if (screenSharing) {
            await stopScreenShare();
            return;
        }

        if (!navigator.mediaDevices?.getDisplayMedia) {
            showToast("Screen sharing is not supported in this browser.", "warning");
            return;
        }

        try {
            const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
            const screenTrack = displayStream.getVideoTracks()[0];
            const stream = localStreamRef.current;
            if (!stream) return;

            const oldTrack = stream.getVideoTracks()[0];
            if (oldTrack) {
                stream.removeTrack(oldTrack);
                oldTrack.stop();
            }

            screenTrack.onended = () => {
                stopScreenShare();
            };

            stream.addTrack(screenTrack);
            replaceTrackOnPeers("video", screenTrack);
            setLocalStream(new MediaStream(stream.getTracks()));
            setScreenSharing(true);
            socketRef.current?.emit("media-state-changed", { screenSharing: true });
        } catch {
            // User canceled screen picker
        }
    };

    const toggleHandRaise = () => {
        const next = !handRaised;
        setHandRaised(next);
        socketRef.current?.emit("raise-hand", next);
    };

    const sendChatMessage = () => {
        const trimmed = messageText.trim();
        if (!trimmed || !socketRef.current) return;
        socketRef.current.emit("chat-message", trimmed, usernameRef.current || "Guest");
        setMessageText("");
    };

    const handleFileSelect = (event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;

        if (file.size > MAX_P2P_FILE_BYTES) {
            showToast("P2P file sharing supports files up to 3 MB.", "warning");
            return;
        }

        const openChannels = Object.values(dataChannelsRef.current).filter(
            (dc) => dc.readyState === "open"
        );
        if (openChannels.length === 0) {
            showToast("Connect with at least one participant to share files over P2P.", "info");
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            const payload = {
                type: "file",
                id: `${Date.now()}-${Math.random()}`,
                name: file.name,
                size: file.size,
                mimeType: file.type,
                dataUrl: reader.result,
                sender: usernameRef.current || "Guest",
                timestamp: Date.now()
            };
            const serialized = JSON.stringify(payload);
            openChannels.forEach((dc) => dc.send(serialized));
            setMessages((prev) => [
                ...prev,
                {
                    id: payload.id,
                    sender: `${payload.sender} (You)`,
                    type: "file",
                    fileName: payload.name,
                    fileSize: payload.size,
                    dataUrl: payload.dataUrl,
                    timestamp: payload.timestamp
                }
            ]);
            showToast(`Sent "${file.name}" over WebRTC DataChannel.`, "success");
        };
        reader.readAsDataURL(file);
    };

    // Poll WebRTC getStats() when Diagnostics modal is open
    useEffect(() => {
        if (!showStats) return undefined;

        const collectStats = async () => {
            const entries = await Promise.all(
                Object.entries(connectionsRef.current).map(async ([peerId, pc]) => {
                    let rttMs = null;
                    let packetsLost = 0;
                    let resolution = null;
                    let fps = null;

                    try {
                        const stats = await pc.getStats();
                        stats.forEach((report) => {
                            if (
                                report.type === "candidate-pair" &&
                                report.state === "succeeded" &&
                                typeof report.currentRoundTripTime === "number"
                            ) {
                                rttMs = Math.round(report.currentRoundTripTime * 1000);
                            }
                            if (report.type === "inbound-rtp" && report.kind === "video") {
                                if (typeof report.packetsLost === "number") {
                                    packetsLost += report.packetsLost;
                                }
                                if (report.frameWidth && report.frameHeight) {
                                    resolution = `${report.frameWidth}x${report.frameHeight}`;
                                }
                                if (typeof report.framesPerSecond === "number") {
                                    fps = Math.round(report.framesPerSecond);
                                }
                            }
                        });
                    } catch {
                        // Ignore stats polling failure on closing connection
                    }

                    return {
                        peerId,
                        username: participants[peerId]?.username || `Peer ${peerId.slice(0, 4)}`,
                        connectionState: pc.connectionState,
                        rttMs,
                        packetsLost,
                        resolution,
                        fps
                    };
                })
            );
            setNetworkStats(entries);
        };

        collectStats();
        const interval = setInterval(collectStats, 2000);
        return () => clearInterval(interval);
    }, [showStats, participants]);

    const handleEndCall = () => {
        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((t) => t.stop());
        }
        Object.keys(connectionsRef.current).forEach(cleanupPeer);
        if (socketRef.current) {
            socketRef.current.disconnect();
        }
        navigate(userData ? "/home" : "/");
    };

    const copyInviteLink = async () => {
        try {
            await navigator.clipboard.writeText(window.location.href);
            showToast("Meeting link copied to clipboard.", "success");
        } catch {
            showToast(`Room code: ${roomId}`, "info");
        }
    };

    const isLocalHost = Boolean(hostId && socketIdRef.current && hostId === socketIdRef.current);

    if (inLobby) {
        return (
            <div className={styles.lobbyContainer}>
                <div className={styles.lobbyCard}>
                    <div className={styles.lobbyPreviewWrap}>
                        {videoEnabled ? (
                            <video
                                ref={lobbyVideoRef}
                                autoPlay
                                playsInline
                                muted
                                className={styles.lobbyVideo}
                            />
                        ) : (
                            <Typography variant="body1" sx={{ color: "#94a3b8" }}>
                                Camera is off
                            </Typography>
                        )}
                        <div className={styles.lobbyControls}>
                            <IconButton
                                onClick={toggleAudio}
                                sx={{
                                    bgcolor: audioEnabled ? "rgba(30,41,59,0.9)" : "#dc2626",
                                    color: "#fff"
                                }}
                            >
                                {audioEnabled ? <MicIcon /> : <MicOffIcon />}
                            </IconButton>
                            <IconButton
                                onClick={toggleVideo}
                                sx={{
                                    bgcolor: videoEnabled ? "rgba(30,41,59,0.9)" : "#dc2626",
                                    color: "#fff"
                                }}
                            >
                                {videoEnabled ? <VideocamIcon /> : <VideocamOffIcon />}
                            </IconButton>
                        </div>
                    </div>

                    <div className={styles.lobbyForm}>
                        <Chip
                            label={`Room: ${roomId}`}
                            sx={{
                                alignSelf: "flex-start",
                                bgcolor: "rgba(56, 189, 248, 0.14)",
                                color: "#38bdf8",
                                fontWeight: 600
                            }}
                        />
                        <Typography variant="h4" fontWeight={700}>
                            Ready to join?
                        </Typography>
                        <Typography variant="body2" sx={{ color: "#94a3b8" }}>
                            Check your camera and microphone before entering the room.
                        </Typography>

                        <TextField
                            label="Display Name"
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") handleJoinRoom();
                            }}
                            fullWidth
                            InputLabelProps={{ sx: { color: "#94a3b8" } }}
                            InputProps={{
                                sx: {
                                    color: "#f8fafc",
                                    bgcolor: "rgba(30, 41, 59, 0.6)"
                                }
                            }}
                        />

                        <Box sx={{ display: "flex", gap: 1.5, mt: 1 }}>
                            <Button
                                variant="contained"
                                size="large"
                                onClick={handleJoinRoom}
                                sx={{ flex: 1, py: 1.3, fontWeight: 700, borderRadius: 2 }}
                            >
                                Join Meeting
                            </Button>
                            <Button
                                variant="outlined"
                                onClick={copyInviteLink}
                                startIcon={<ContentCopyIcon />}
                                sx={{ borderColor: "rgba(148,163,184,0.35)", color: "#e2e8f0" }}
                            >
                                Invite
                            </Button>
                        </Box>
                    </div>
                </div>

                <Snackbar
                    open={toast.open}
                    autoHideDuration={3500}
                    onClose={() => setToast((t) => ({ ...t, open: false }))}
                >
                    <Alert severity={toast.severity} variant="filled">
                        {toast.text}
                    </Alert>
                </Snackbar>
            </div>
        );
    }

    return (
        <div className={styles.meetVideoContainer}>
            <div className={styles.meetTopBar}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                    <Typography variant="subtitle1" fontWeight={700}>
                        PulseMeet
                    </Typography>
                    <Chip
                        size="small"
                        label={roomId}
                        sx={{ bgcolor: "rgba(56,189,248,0.16)", color: "#38bdf8", fontWeight: 600 }}
                    />
                    {roomLocked && (
                        <Chip
                            size="small"
                            icon={<LockIcon fontSize="small" />}
                            label="Locked"
                            color="warning"
                            variant="outlined"
                        />
                    )}
                </Box>

                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Chip
                        size="small"
                        label={`${remoteVideos.length + 1} in call`}
                        sx={{ bgcolor: "rgba(30,41,59,0.9)", color: "#e2e8f0" }}
                    />
                    <Tooltip title="Copy meeting invite link">
                        <IconButton size="small" onClick={copyInviteLink} sx={{ color: "#cbd5e1" }}>
                            <ContentCopyIcon fontSize="small" />
                        </IconButton>
                    </Tooltip>
                </Box>
            </div>

            <div className={styles.meetMainArea}>
                <div className={styles.conferenceGrid}>
                    <VideoTile
                        stream={localStream}
                        username={username || "You"}
                        isLocal
                        isHost={isLocalHost}
                        audioEnabled={audioEnabled}
                        videoEnabled={videoEnabled}
                        screenSharing={screenSharing}
                        handRaised={handRaised}
                        isSpeaking={Boolean(speakingMap.local)}
                    />

                    {remoteVideos.map((peer) => {
                        const info = participants[peer.socketId] || {};
                        return (
                            <VideoTile
                                key={peer.socketId}
                                stream={peer.stream}
                                username={info.username || `Participant ${peer.socketId.slice(0, 4)}`}
                                isHost={Boolean(info.isHost || peer.socketId === hostId)}
                                audioEnabled={info.audioEnabled ?? true}
                                videoEnabled={info.videoEnabled ?? true}
                                screenSharing={Boolean(info.screenSharing)}
                                handRaised={Boolean(info.handRaised)}
                                isSpeaking={Boolean(speakingMap[peer.socketId])}
                                canModerate={isLocalHost}
                                onMutePeer={() =>
                                    socketRef.current?.emit("host-mute-participant", peer.socketId)
                                }
                                onKickPeer={() =>
                                    socketRef.current?.emit("kick-participant", peer.socketId)
                                }
                            />
                        );
                    })}
                </div>

                {showChat && (
                    <aside className={styles.chatRoom}>
                        <div className={styles.chatHeader}>
                            <Typography variant="subtitle1" fontWeight={700}>
                                Chat & P2P Files
                            </Typography>
                            <IconButton
                                size="small"
                                onClick={() => setShowChat(false)}
                                sx={{ color: "#94a3b8" }}
                            >
                                <CloseIcon fontSize="small" />
                            </IconButton>
                        </div>

                        <div className={styles.chattingDisplay}>
                            {messages.length === 0 ? (
                                <Typography variant="body2" sx={{ color: "#64748b", mt: 2 }}>
                                    Messages and WebRTC P2P file transfers appear here.
                                </Typography>
                            ) : (
                                messages.map((item) => (
                                    <div className={styles.chatBubble} key={item.id}>
                                        <div className={styles.chatMeta}>
                                            <span className={styles.chatSender}>{item.sender}</span>
                                            <span>
                                                {new Date(item.timestamp).toLocaleTimeString([], {
                                                    hour: "2-digit",
                                                    minute: "2-digit"
                                                })}
                                            </span>
                                        </div>
                                        {item.type === "file" ? (
                                            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                                                <Box sx={{ flex: 1, minWidth: 0 }}>
                                                    <Typography variant="body2" noWrap fontWeight={600}>
                                                        {item.fileName}
                                                    </Typography>
                                                    <Typography variant="caption" sx={{ color: "#94a3b8" }}>
                                                        {formatBytes(item.fileSize)} (P2P)
                                                    </Typography>
                                                </Box>
                                                <IconButton
                                                    size="small"
                                                    component="a"
                                                    href={item.dataUrl}
                                                    download={item.fileName}
                                                    sx={{ color: "#38bdf8" }}
                                                >
                                                    <DownloadIcon fontSize="small" />
                                                </IconButton>
                                            </Box>
                                        ) : (
                                            <Typography variant="body2" sx={{ wordBreak: "break-word" }}>
                                                {item.data}
                                            </Typography>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>

                        <div className={styles.chattingArea}>
                            <input
                                ref={fileInputRef}
                                type="file"
                                hidden
                                onChange={handleFileSelect}
                            />
                            <Tooltip title="Send file over P2P DataChannel (max 3 MB)">
                                <IconButton
                                    onClick={() => fileInputRef.current?.click()}
                                    sx={{ color: "#94a3b8" }}
                                >
                                    <AttachFileIcon />
                                </IconButton>
                            </Tooltip>
                            <TextField
                                size="small"
                                fullWidth
                                placeholder="Send a message..."
                                value={messageText}
                                onChange={(e) => setMessageText(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") sendChatMessage();
                                }}
                                InputProps={{
                                    sx: { color: "#f8fafc", bgcolor: "rgba(30, 41, 59, 0.7)" }
                                }}
                            />
                            <IconButton onClick={sendChatMessage} color="primary">
                                <SendIcon />
                            </IconButton>
                        </div>
                    </aside>
                )}
            </div>

            <div className={styles.buttonContainers}>
                <Tooltip title={audioEnabled ? "Mute mic" : "Unmute mic"}>
                    <IconButton
                        onClick={toggleAudio}
                        sx={{
                            bgcolor: audioEnabled ? "rgba(30,41,59,0.9)" : "#dc2626",
                            color: "#fff"
                        }}
                    >
                        {audioEnabled ? <MicIcon /> : <MicOffIcon />}
                    </IconButton>
                </Tooltip>

                <Tooltip title={videoEnabled ? "Turn off camera" : "Turn on camera"}>
                    <IconButton
                        onClick={toggleVideo}
                        sx={{
                            bgcolor: videoEnabled ? "rgba(30,41,59,0.9)" : "#dc2626",
                            color: "#fff"
                        }}
                    >
                        {videoEnabled ? <VideocamIcon /> : <VideocamOffIcon />}
                    </IconButton>
                </Tooltip>

                <Tooltip title={screenSharing ? "Stop sharing screen" : "Share screen"}>
                    <IconButton
                        onClick={toggleScreenShare}
                        sx={{
                            bgcolor: screenSharing ? "#10b981" : "rgba(30,41,59,0.9)",
                            color: screenSharing ? "#06281e" : "#fff"
                        }}
                    >
                        {screenSharing ? <StopScreenShareIcon /> : <ScreenShareIcon />}
                    </IconButton>
                </Tooltip>

                <Tooltip title={handRaised ? "Lower hand" : "Raise hand"}>
                    <IconButton
                        onClick={toggleHandRaise}
                        sx={{
                            bgcolor: handRaised ? "#f59e0b" : "rgba(30,41,59,0.9)",
                            color: handRaised ? "#111827" : "#fff"
                        }}
                    >
                        <PanToolIcon />
                    </IconButton>
                </Tooltip>

                <Tooltip title="WebRTC Network Stats">
                    <IconButton
                        onClick={() => setShowStats((s) => !s)}
                        sx={{
                            bgcolor: showStats ? "#2563eb" : "rgba(30,41,59,0.9)",
                            color: "#fff"
                        }}
                    >
                        <NetworkCheckIcon />
                    </IconButton>
                </Tooltip>

                {isLocalHost && (
                    <>
                        <Tooltip title={roomLocked ? "Unlock room" : "Lock room"}>
                            <IconButton
                                onClick={() => socketRef.current?.emit("toggle-room-lock")}
                                sx={{
                                    bgcolor: roomLocked ? "#f59e0b" : "rgba(30,41,59,0.9)",
                                    color: roomLocked ? "#111827" : "#fff"
                                }}
                            >
                                {roomLocked ? <LockIcon /> : <LockOpenIcon />}
                            </IconButton>
                        </Tooltip>
                        <Tooltip title="Mute all participants">
                            <IconButton
                                onClick={() =>
                                    socketRef.current?.emit("host-mute-participant", "all")
                                }
                                sx={{ bgcolor: "rgba(30,41,59,0.9)", color: "#fff" }}
                            >
                                <VolumeOffIcon />
                            </IconButton>
                        </Tooltip>
                    </>
                )}

                <Tooltip title="Toggle Chat & Files">
                    <Badge badgeContent={newMessagesCount} max={99} color="primary">
                        <IconButton
                            onClick={() => {
                                setShowChat((open) => {
                                    if (!open) setNewMessagesCount(0);
                                    return !open;
                                });
                            }}
                            sx={{
                                bgcolor: showChat ? "#2563eb" : "rgba(30,41,59,0.9)",
                                color: "#fff"
                            }}
                        >
                            <ChatIcon />
                        </IconButton>
                    </Badge>
                </Tooltip>

                <Tooltip title="Leave meeting">
                    <IconButton
                        onClick={handleEndCall}
                        sx={{ bgcolor: "#dc2626", color: "#fff", px: 2.5, borderRadius: 6 }}
                    >
                        <CallEndIcon />
                    </IconButton>
                </Tooltip>
            </div>

            <NetworkStatsModal
                open={showStats}
                onClose={() => setShowStats(false)}
                statsList={networkStats}
            />

            <Snackbar
                open={toast.open}
                autoHideDuration={3500}
                onClose={() => setToast((t) => ({ ...t, open: false }))}
            >
                <Alert severity={toast.severity} variant="filled">
                    {toast.text}
                </Alert>
            </Snackbar>
        </div>
    );
}
