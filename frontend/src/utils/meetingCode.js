const SEGMENT_CHARS = "abcdefghijkmnpqrstuvwxyz23456789";

const randomSegment = (length) => {
    let out = "";
    for (let i = 0; i < length; i += 1) {
        out += SEGMENT_CHARS[Math.floor(Math.random() * SEGMENT_CHARS.length)];
    }
    return out;
};

export const generateMeetingCode = () =>
    `${randomSegment(3)}-${randomSegment(4)}-${randomSegment(3)}`;

export const normalizeRoomCode = (input) =>
    typeof input === "string" ? input.trim().replace(/^\/+/, "") : "";
