import React from "react";
import { Link, useNavigate } from "react-router-dom";
import "../App.css";
import { generateMeetingCode } from "../utils/meetingCode";

export default function LandingPage() {
    const navigate = useNavigate();

    const handleGuestStart = () => {
        navigate(`/meet/${generateMeetingCode()}`);
    };

    return (
        <div
            className="landingPageContainer"
            style={{
                backgroundImage:
                    "linear-gradient(135deg, rgba(9, 13, 22, 0.9), rgba(15, 23, 42, 0.85)), url(/background.png)"
            }}
        >
            <nav>
                <div className="navHeader">
                    <h2>PulseMeet</h2>
                </div>
                <div className="navlist">
                    <button type="button" className="navAction" onClick={handleGuestStart}>
                        Instant Meeting
                    </button>
                    <button type="button" className="navAction" onClick={() => navigate("/auth")}>
                        Register
                    </button>
                    <button
                        type="button"
                        className="navPrimaryBtn"
                        onClick={() => navigate("/auth")}
                    >
                        Sign In
                    </button>
                </div>
            </nav>

            <main className="landingMainContainer">
                <div className="landingHeroText">
                    <h1>
                        <span style={{ color: "#f97316" }}>Real-time</span> video meetings, built
                        with WebRTC.
                    </h1>
                    <p>
                        Low-latency peer-to-peer video, screen sharing, direct DataChannel file
                        transfers, and live network diagnostics—all in your browser.
                    </p>
                    <div className="landingCtaGroup">
                        <Link to="/auth" className="landingCtaPrimary">
                            Get Started
                        </Link>
                        <button
                            type="button"
                            className="landingCtaSecondary"
                            onClick={handleGuestStart}
                        >
                            Join as Guest
                        </button>
                    </div>
                </div>

                <div className="landingHeroMedia">
                    <img src="/mobile.png" alt="PulseMeet video call preview" />
                </div>
            </main>
        </div>
    );
}
