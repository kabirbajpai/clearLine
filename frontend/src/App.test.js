import { render, screen } from "@testing-library/react";
import App from "./App";
import { generateMeetingCode, normalizeRoomCode } from "./utils/meetingCode";

test("renders PulseMeet landing page", () => {
    render(<App />);
    expect(screen.getByText(/PulseMeet/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Get Started/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Join as Guest/i })).toBeInTheDocument();
});

test("generates and normalizes meeting codes", () => {
    const code = generateMeetingCode();
    expect(code).toMatch(/^[a-z0-9]{3}-[a-z0-9]{4}-[a-z0-9]{3}$/);
    expect(normalizeRoomCode(" /abc-defg-hij ")).toBe("abc-defg-hij");
});
