import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import {
    Alert,
    Avatar,
    Box,
    Button,
    CssBaseline,
    Grid,
    Paper,
    Snackbar,
    TextField,
    Typography
} from "@mui/material";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import React, { useContext, useState } from "react";
import { AuthContext } from "../contexts/AuthContext";

const defaultTheme = createTheme({
    palette: {
        mode: "dark",
        primary: { main: "#2563eb" },
        background: { default: "#090d16", paper: "#0f172a" }
    }
});

export default function Authentication() {
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [name, setName] = useState("");
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [formState, setFormState] = useState(0); // 0 = Sign In, 1 = Sign Up
    const [open, setOpen] = useState(false);

    const { handleRegister, handleLogin } = useContext(AuthContext);

    const handleAuth = async (event) => {
        event.preventDefault();
        setError("");
        setSubmitting(true);

        try {
            if (formState === 0) {
                await handleLogin(username, password);
            } else {
                const result = await handleRegister(name, username, password);
                setName("");
                setUsername("");
                setPassword("");
                setMessage(result || "Account created! You can now sign in.");
                setOpen(true);
                setFormState(0);
            }
        } catch (err) {
            const msg =
                err?.response?.data?.message ||
                "Unable to connect to the server. Please try again.";
            setError(msg);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <ThemeProvider theme={defaultTheme}>
            <Grid container component="main" sx={{ height: "100vh" }}>
                <CssBaseline />
                <Grid
                    item
                    xs={false}
                    sm={4}
                    md={7}
                    sx={{
                        background:
                            "radial-gradient(circle at top left, #1d4ed8 0%, #0f172a 45%, #020617 100%)",
                        display: { xs: "none", sm: "flex" },
                        flexDirection: "column",
                        justifyContent: "center",
                        px: 8
                    }}
                >
                    <Typography variant="h3" fontWeight={800} gutterBottom>
                        PulseMeet
                    </Typography>
                    <Typography variant="h6" sx={{ color: "#cbd5e1", maxWidth: 480 }}>
                        Encrypted JWT authentication, WebRTC peer-to-peer media, screen sharing,
                        and host room moderation.
                    </Typography>
                </Grid>

                <Grid item xs={12} sm={8} md={5} component={Paper} elevation={6} square>
                    <Box
                        sx={{
                            my: 8,
                            mx: 4,
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center"
                        }}
                    >
                        <Avatar sx={{ m: 1, bgcolor: "primary.main" }}>
                            <LockOutlinedIcon />
                        </Avatar>

                        <Box sx={{ display: "flex", gap: 1, mt: 1, mb: 2 }}>
                            <Button
                                variant={formState === 0 ? "contained" : "outlined"}
                                onClick={() => {
                                    setFormState(0);
                                    setError("");
                                }}
                            >
                                Sign In
                            </Button>
                            <Button
                                variant={formState === 1 ? "contained" : "outlined"}
                                onClick={() => {
                                    setFormState(1);
                                    setError("");
                                }}
                            >
                                Sign Up
                            </Button>
                        </Box>

                        <Box
                            component="form"
                            onSubmit={handleAuth}
                            noValidate
                            sx={{ mt: 1, width: "100%", maxWidth: 400 }}
                        >
                            {formState === 1 && (
                                <TextField
                                    margin="normal"
                                    required
                                    fullWidth
                                    id="fullName"
                                    label="Full Name"
                                    name="fullName"
                                    value={name}
                                    autoFocus
                                    onChange={(e) => setName(e.target.value)}
                                />
                            )}

                            <TextField
                                margin="normal"
                                required
                                fullWidth
                                id="username"
                                label="Username"
                                name="username"
                                value={username}
                                autoFocus={formState === 0}
                                onChange={(e) => setUsername(e.target.value)}
                            />
                            <TextField
                                margin="normal"
                                required
                                fullWidth
                                name="password"
                                label="Password"
                                value={password}
                                type="password"
                                id="password"
                                onChange={(e) => setPassword(e.target.value)}
                            />

                            {error && (
                                <Alert severity="error" sx={{ mt: 1.5 }}>
                                    {error}
                                </Alert>
                            )}

                            <Button
                                type="submit"
                                fullWidth
                                variant="contained"
                                disabled={submitting}
                                sx={{ mt: 3, mb: 2, py: 1.2, fontWeight: 700 }}
                            >
                                {submitting
                                    ? "Please wait..."
                                    : formState === 0
                                    ? "Sign In"
                                    : "Create Account"}
                            </Button>
                        </Box>
                    </Box>
                </Grid>
            </Grid>

            <Snackbar
                open={open}
                autoHideDuration={4000}
                onClose={() => setOpen(false)}
                message={message}
            />
        </ThemeProvider>
    );
}
