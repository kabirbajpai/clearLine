const server = process.env.REACT_APP_API_URL || "http://localhost:8000";

export const getIceServers = () => {
    const iceServers = [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" }
    ];

    if (process.env.REACT_APP_TURN_URL) {
        iceServers.push({
            urls: process.env.REACT_APP_TURN_URL,
            username: process.env.REACT_APP_TURN_USERNAME || undefined,
            credential: process.env.REACT_APP_TURN_CREDENTIAL || undefined
        });
    }

    return { iceServers };
};

export default server;
