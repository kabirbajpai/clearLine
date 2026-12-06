/**
 * Creates a muted synthetic audio track so peers still receive an audio m-line
 * before the user grants or enables a physical microphone.
 */
export const createSilentAudioTrack = () => {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const ctx = new AudioCtx();
        const oscillator = ctx.createOscillator();
        const dst = oscillator.connect(ctx.createMediaStreamDestination());
        oscillator.start();
        const track = dst.stream.getAudioTracks()[0];
        track.enabled = false;
        const originalStop = track.stop.bind(track);
        track.stop = () => {
            try {
                oscillator.stop();
                ctx.close();
            } catch {
                // ignore cleanup errors
            }
            originalStop();
        };
        return track;
    } catch {
        return null;
    }
};

/**
 * Creates a black canvas video track placeholder when camera is unavailable or off.
 */
export const createBlackVideoTrack = ({ width = 640, height = 480 } = {}) => {
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    const ctx = canvas.getContext("2d");
    if (ctx) {
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(0, 0, width, height);
    }
    const stream = canvas.captureStream(1);
    const track = stream.getVideoTracks()[0];
    track.enabled = false;
    return track;
};

/**
 * Monitors an audio MediaStreamTrack with Web Audio API AnalyserNode and reports active speech.
 * Returns a cleanup function.
 */
export const attachAudioLevelMonitor = (stream, onSpeakingChange) => {
    if (!stream || stream.getAudioTracks().length === 0) {
        onSpeakingChange(false);
        return () => {};
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
        return () => {};
    }

    let rafId = null;
    let closed = false;
    let ctx;
    let isSpeaking = false;

    try {
        ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        let lastCheck = 0;

        const tick = (now) => {
            if (closed) return;
            if (now - lastCheck >= 150) {
                lastCheck = now;
                const audioTrack = stream.getAudioTracks()[0];
                if (!audioTrack || !audioTrack.enabled || audioTrack.readyState !== "live") {
                    if (isSpeaking) {
                        isSpeaking = false;
                        onSpeakingChange(false);
                    }
                } else {
                    analyser.getByteFrequencyData(dataArray);
                    let sum = 0;
                    for (let i = 0; i < dataArray.length; i += 1) {
                        sum += dataArray[i];
                    }
                    const avg = sum / dataArray.length;
                    const speakingNow = avg > 14;
                    if (speakingNow !== isSpeaking) {
                        isSpeaking = speakingNow;
                        onSpeakingChange(speakingNow);
                    }
                }
            }
            rafId = requestAnimationFrame(tick);
        };

        rafId = requestAnimationFrame(tick);
    } catch {
        return () => {};
    }

    return () => {
        closed = true;
        if (rafId !== null) cancelAnimationFrame(rafId);
        if (ctx && ctx.state !== "closed") {
            ctx.close().catch(() => {});
        }
    };
};

export const formatBytes = (bytes) => {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
    const units = ["B", "KB", "MB"];
    const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
};
