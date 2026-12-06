import crypto from "node:crypto";
import { Server } from "socket.io";

const MAX_CHAT_HISTORY = 100;

/**
 * Attaches Socket.IO signaling, room presence, chat, and host moderation handlers.
 * @param {import("node:http").Server} server
 * @param {{ corsOrigin?: string | string[] }} [options]
 */
export const connectToSocket = (server, options = {}) => {
    const corsOrigin = options.corsOrigin || process.env.CLIENT_ORIGIN || "*";

    const io = new Server(server, {
        cors: {
            origin: corsOrigin,
            methods: ["GET", "POST"],
            credentials: true
        }
    });

    /** @type {Map<string, { locked: boolean, hostId: string, participants: Map<string, object>, messages: Array<object> }>} */
    const rooms = new Map();
    /** @type {Map<string, string>} */
    const socketRoom = new Map();

    const serializeParticipants = (room) => Array.from(room.participants.values());

    const removeParticipant = (socket) => {
        const roomId = socketRoom.get(socket.id);
        if (!roomId) return;

        socketRoom.delete(socket.id);
        socket.leave(roomId);

        const room = rooms.get(roomId);
        if (!room) return;

        room.participants.delete(socket.id);
        io.to(roomId).emit("user-left", socket.id);

        if (room.participants.size === 0) {
            rooms.delete(roomId);
            return;
        }

        if (room.hostId === socket.id) {
            const nextHost = room.participants.values().next().value;
            if (nextHost) {
                nextHost.isHost = true;
                room.hostId = nextHost.socketId;
                io.to(roomId).emit("host-changed", {
                    hostId: room.hostId,
                    participants: serializeParticipants(room)
                });
            }
        }
    };

    io.on("connection", (socket) => {
        socket.on("join-call", (payload) => {
            const rawRoomId = typeof payload === "string" ? payload : payload?.roomId;
            const roomId = typeof rawRoomId === "string" ? rawRoomId.trim() : "";
            if (!roomId) {
                socket.emit("join-error", { message: "Invalid room code" });
                return;
            }

            // Leave any prior room cleanly before joining a new one.
            if (socketRoom.has(socket.id)) {
                removeParticipant(socket);
            }

            let room = rooms.get(roomId);
            if (!room) {
                room = {
                    locked: false,
                    hostId: socket.id,
                    participants: new Map(),
                    messages: []
                };
                rooms.set(roomId, room);
            }

            if (room.locked) {
                socket.emit("room-locked", { roomId, message: "This meeting is locked by the host." });
                return;
            }

            const rawUsername = typeof payload === "object" ? payload?.username : "";
            const username =
                typeof rawUsername === "string" && rawUsername.trim()
                    ? rawUsername.trim().slice(0, 40)
                    : `Guest-${socket.id.slice(0, 4)}`;

            const isHost = room.participants.size === 0 || room.hostId === socket.id;
            if (isHost) {
                room.hostId = socket.id;
            }

            const participant = {
                socketId: socket.id,
                username,
                isHost,
                audioEnabled: typeof payload === "object" ? Boolean(payload?.audioEnabled ?? true) : true,
                videoEnabled: typeof payload === "object" ? Boolean(payload?.videoEnabled ?? true) : true,
                screenSharing: false,
                handRaised: false,
                joinedAt: Date.now()
            };

            room.participants.set(socket.id, participant);
            socketRoom.set(socket.id, roomId);
            socket.join(roomId);

            const participantList = serializeParticipants(room);
            const clientIds = participantList.map((p) => p.socketId);

            io.to(roomId).emit("user-joined", socket.id, clientIds, participantList, room.hostId);
            socket.emit("room-lock-changed", { locked: room.locked });

            for (const msg of room.messages) {
                socket.emit("chat-message", msg.data, msg.sender, msg.socketId, msg.timestamp);
            }
        });

        socket.on("signal", (toId, message) => {
            const roomId = socketRoom.get(socket.id);
            if (!roomId || typeof toId !== "string") return;

            const room = rooms.get(roomId);
            if (!room || !room.participants.has(toId)) return;

            io.to(toId).emit("signal", socket.id, message);
        });

        socket.on("chat-message", (data, sender) => {
            const roomId = socketRoom.get(socket.id);
            if (!roomId) return;

            const room = rooms.get(roomId);
            if (!room) return;

            const cleanData = typeof data === "string" ? data.trim() : "";
            if (!cleanData) return;

            const participant = room.participants.get(socket.id);
            const cleanSender =
                typeof sender === "string" && sender.trim()
                    ? sender.trim().slice(0, 40)
                    : participant?.username || "Guest";

            const entry = {
                id: crypto.randomUUID(),
                sender: cleanSender,
                data: cleanData.slice(0, 2000),
                socketId: socket.id,
                timestamp: Date.now()
            };

            room.messages.push(entry);
            if (room.messages.length > MAX_CHAT_HISTORY) {
                room.messages.shift();
            }

            io.to(roomId).emit("chat-message", entry.data, entry.sender, entry.socketId, entry.timestamp);
        });

        socket.on("media-state-changed", (state = {}) => {
            const roomId = socketRoom.get(socket.id);
            if (!roomId) return;

            const room = rooms.get(roomId);
            const participant = room?.participants.get(socket.id);
            if (!participant) return;

            if (typeof state.audioEnabled === "boolean") participant.audioEnabled = state.audioEnabled;
            if (typeof state.videoEnabled === "boolean") participant.videoEnabled = state.videoEnabled;
            if (typeof state.screenSharing === "boolean") participant.screenSharing = state.screenSharing;

            io.to(roomId).emit("participant-updated", participant);
        });

        socket.on("raise-hand", (raised) => {
            const roomId = socketRoom.get(socket.id);
            if (!roomId) return;

            const room = rooms.get(roomId);
            const participant = room?.participants.get(socket.id);
            if (!participant) return;

            participant.handRaised = Boolean(raised);
            io.to(roomId).emit("participant-updated", participant);
        });

        socket.on("toggle-room-lock", () => {
            const roomId = socketRoom.get(socket.id);
            if (!roomId) return;

            const room = rooms.get(roomId);
            if (!room || room.hostId !== socket.id) return;

            room.locked = !room.locked;
            io.to(roomId).emit("room-lock-changed", { locked: room.locked });
        });

        socket.on("host-mute-participant", (targetSocketId) => {
            const roomId = socketRoom.get(socket.id);
            if (!roomId) return;

            const room = rooms.get(roomId);
            if (!room || room.hostId !== socket.id) return;

            if (targetSocketId === "all") {
                for (const [peerId] of room.participants) {
                    if (peerId !== socket.id) {
                        io.to(peerId).emit("force-mute", { by: room.participants.get(socket.id)?.username || "Host" });
                    }
                }
                return;
            }

            if (typeof targetSocketId === "string" && room.participants.has(targetSocketId)) {
                io.to(targetSocketId).emit("force-mute", {
                    by: room.participants.get(socket.id)?.username || "Host"
                });
            }
        });

        socket.on("kick-participant", (targetSocketId) => {
            const roomId = socketRoom.get(socket.id);
            if (!roomId || typeof targetSocketId !== "string") return;

            const room = rooms.get(roomId);
            if (!room || room.hostId !== socket.id || targetSocketId === socket.id) return;

            if (!room.participants.has(targetSocketId)) return;

            const targetSocket = io.sockets.sockets.get(targetSocketId);
            io.to(targetSocketId).emit("kicked-from-room", {
                message: "You were removed from the meeting by the host."
            });
            if (targetSocket) {
                removeParticipant(targetSocket);
            }
        });

        socket.on("disconnect", () => {
            removeParticipant(socket);
        });
    });

    return io;
};
