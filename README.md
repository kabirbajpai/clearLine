# ClearLine — Real-Time WebRTC Video Conferencing

**Live App:** https://clearline-1-f2ky.onrender.com  
**Signaling & Auth API:** https://clearline-jc9e.onrender.com

ClearLine is a full-stack real-time video conferencing web application built with **React**, **WebRTC**, **Socket.IO**, **Express**, and **MongoDB**. It enables multi-peer video/audio calls, screen sharing, peer-to-peer file transfers over `RTCDataChannel`, active speaker detection, live WebRTC telemetry, and host room moderation.

---

## Key Features

- **Low-Latency WebRTC Video & Audio**: Peer-to-peer mesh media streaming using modern `addTrack` / `ontrack` APIs, polite-peer SDP glare handling, and pre-answer ICE candidate buffering.
- **Seamless Track Switching (`RTCRtpSender.replaceTrack`)**: Toggle camera or start/stop screen sharing (`getDisplayMedia`) without tearing down existing peer connections.
- **P2P File Sharing via `RTCDataChannel`**: Send files directly between peers without routing payloads through the backend server.
- **Live WebRTC Network Diagnostics**: Inspect per-peer connection state, round-trip latency (RTT ms), packet loss, and inbound video resolution/FPS via `RTCPeerConnection.getStats()`.
- **Active Speaker Detection**: Uses the Web Audio API (`AnalyserNode`) to monitor local and remote audio levels and highlight the active speaker in real time.
- **Host Room Controls**: First participant becomes host (with automatic host promotion on disconnect); supports room locking, muting individual/all participants, and removing participants.
- **JWT Authentication & Meeting History**: `bcrypt` password hashing, stateless Bearer JWT middleware (`Authorization: Bearer <token>`), session verification (`/me`), and persistent per-user meeting history.

---

## System Architecture

```mermaid
flowchart LR
    A["Client A (React + WebRTC)"] <-->|"Signaling, Chat, Host Controls (Socket.IO)"| S["Backend Server (Express + Socket.IO)"]
    B["Client B (React + WebRTC)"] <-->|"Signaling, Chat, Host Controls (Socket.IO)"| S
    S <-->|"Users & Meeting History (Mongoose)"| DB[("MongoDB")]
    A <-->|"Audio/Video Tracks + RTCDataChannel (P2P)"| B
    A -.->|"NAT Traversal"| ICE["STUN / TURN Servers"]
    B -.->|"NAT Traversal"| ICE
```

### Engineering Trade-offs & Design Notes

- **Mesh vs. SFU**: Uses a peer-to-peer mesh topology (`O(N²)` connections), which minimizes server bandwidth and latency for small group calls (2–6 participants). For larger meetings, the signaling layer can be swapped to an SFU such as `mediasoup` or `LiveKit`.
- **O(1) Signaling State Cleanup**: Rooms and participant presence are indexed with `Map` structures (`rooms` and `socketRoom`), ensuring immediate cleanup of room state and bounded chat history (`100` messages) when participants disconnect.
- **Security**: Zero hardcoded secrets; database URI, JWT secret, CORS origin, and optional TURN server credentials are loaded strictly via environment variables.

---

## Tech Stack

- **Frontend**: React 18, React Router 6, Material UI, Socket.IO Client, WebRTC (`RTCPeerConnection`, `RTCDataChannel`, `getStats`), Web Audio API
- **Backend**: Node.js, Express, Socket.IO, Mongoose, JSON Web Tokens (`jsonwebtoken`), `bcrypt`, `dotenv`
- **Testing**: `node:test` + `socket.io-client` (backend API & signaling integration), React Testing Library (frontend)

---

## Local Setup

### 1. Backend

```bash
cd backend
cp .env.example .env
# Edit .env with your MongoDB URI and a strong JWT_SECRET
npm install
npm run dev
```

### 2. Frontend

```bash
cd frontend
cp .env.example .env
# Set REACT_APP_API_URL=http://localhost:8000 (and optional TURN credentials)
npm install
npm start
```

---

## Running Tests

### Backend API & Socket.IO Signaling Tests

```bash
cd backend
npm test
```

### Frontend Tests & Production Build

```bash
cd frontend
npm test -- --watchAll=false
npm run build
```
