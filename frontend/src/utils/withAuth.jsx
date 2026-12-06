import { Box, CircularProgress } from "@mui/material";
import { useContext, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../contexts/AuthContext";

const withAuth = (WrappedComponent) => {
    const AuthComponent = (props) => {
        const navigate = useNavigate();
        const { userData, authLoading } = useContext(AuthContext);

        useEffect(() => {
            if (!authLoading && !userData) {
                navigate("/auth", { replace: true });
            }
        }, [authLoading, userData, navigate]);

        if (authLoading || !userData) {
            return (
                <Box
                    sx={{
                        minHeight: "100vh",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        bgcolor: "#0b1120"
                    }}
                >
                    <CircularProgress />
                </Box>
            );
        }

        return <WrappedComponent {...props} />;
    };

    return AuthComponent;
};

export default withAuth;
