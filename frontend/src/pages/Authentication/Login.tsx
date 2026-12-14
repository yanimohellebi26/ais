import React, { ChangeEvent, FormEvent, useEffect, useState } from "react";
import Input from "../../components/BaseComponents/Input";
import Button from "../../components/BaseComponents/Button";
import FormWrapper from "../../components/BaseComponents/FormWrapper";
import TitleH1 from "../../components/BaseComponents/TitleH1";
import TitleH2 from "../../components/BaseComponents/TitleH2";
import P from "../../components/BaseComponents/P";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useApi } from "../../hooks/useApi";
import { toast } from 'react-toastify';
import { ArrowLeft, Ship } from "lucide-react";
import { useLastVisitedRoute } from "../../hooks/useLastVisitedRoute";
import { IS_DEMO } from "../../demo/demoApi";
import { clearVisitorMode, enterVisitorMode } from "../../demo/visitor";

type LoginForm = {
    email: string;
    password: string;
};

type LoginResponse = {
    token?: string;
    message?: string;
};

const Login = () => {
    const [formData, setFormData] = useState<LoginForm>({ email: "", password: "" });
    const navigate = useNavigate();
    const [error, setError] = useState<string | null>(null);
    const { login, isAuthenticated } = useAuth();
    const api = useApi();
    const { restoreLastRoute } = useLastVisitedRoute();

    useEffect(() => {
        if (isAuthenticated) {
            const restored = restoreLastRoute();
            if (!restored) {
                navigate('/dashboard', { replace: true });
            }
        }
    }, []);

    const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
        const { name, value } = event.target;
        setFormData((prev) => ({ ...prev, [name]: value }));
        setError(null);
    };

    const exploreAsVisitor = async () => {
        try {
            await enterVisitorMode(login);
            navigate('/dashboard', { replace: true });
        } catch {
            toast.error("Demo data could not be loaded");
        }
    };

    if (IS_DEMO) {
        return (
            <div className="min-h-screen bg-base-100 py-10 flex flex-col items-center">
                <div className="flex justify-center w-full max-w-md mb-4 text-center ">
                    <Button onClick={() => navigate("/")} className="flex gap-2 items-center btn btn-ghost ">
                        <ArrowLeft />
                        Back to Home
                    </Button>
                </div>
                <div className="w-full max-w-md flex justify-center gap-4 items-start pb-5">
                    <Ship className="text-primary w-8 h-8"/>
                    <TitleH1 className="text-base-content">SeaSight</TitleH1>
                </div>
                <FormWrapper>
                    <TitleH2 className="mb-2 text-center font-bold">Offline demo</TitleH2>
                    <P className="mb-4 text-center">
                        No account needed. You will browse the app as a maritime expert, on real NOAA AIS data
                        (2,000 vessels, January 4, 2023), read-only.
                    </P>
                    <Button onClick={exploreAsVisitor} className="w-full px-4 py-2 rounded-md btn btn-primary">
                        Explore as a visitor
                    </Button>
                </FormWrapper>
            </div>
        );
    }

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError(null);
        // Une vraie connexion quitte le mode visiteur : la requête doit partir vers l'API.
        clearVisitorMode();

        try {
            const data = await api<LoginResponse>(`/api/v1/auth/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(formData),
            });

            if (!data.token) {
                toast.error("Wrong mail or password");
                throw new Error(data.message || "Wrong mail or password.");
            }

            login(data.token);
            toast.success("Login successfully");

            const restored = restoreLastRoute();

            if (!restored) {
                navigate('/dashboard', { replace: true });
            }

        } catch (err) {
            toast.error("Error while login");
            const message = err instanceof Error ? err.message : "Error, try again";
            setError(message);
        }
    };

    return (
        <div className="min-h-screen bg-base-100 py-10 flex flex-col items-center">
            <div className="flex justify-center w-full max-w-md mb-4 text-center ">
                <Button
                    onClick={() => navigate("/")}
                    className="flex gap-2 items-center btn btn-ghost "
                >
                    <ArrowLeft />
                    Back to Home
                </Button>
            </div>
            <div className="w-full max-w-md flex justify-center gap-4 items-start pb-5">
                <Ship className="text-primary w-8 h-8"/>
                <TitleH1 className="text-base-content">SeaSight</TitleH1>
            </div>

            <FormWrapper>
                <TitleH2 className="mb-2 text-center font-bold">Welcome Back</TitleH2>
                <P className="mb-4 text-center">
                    Sign in to your maritime tracking account
                </P>

                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                    <Input
                        label="Email"
                        type="email"
                        name="email"
                        value={formData.email}
                        placeholder="Enter your mail"
                        onChange={handleChange}
                    />
                    <Input
                        label="Password"
                        type="password"
                        name="password"
                        value={formData.password}
                        placeholder="Enter your password"
                        onChange={handleChange}
                    />
                    <Button
                        type="submit"
                        className="w-full px-4 py-2 rounded-md btn btn-primary"
                    >
                        Sign In
                    </Button>
                </form>

                {error && (
                    <p className="mt-4 text-center text-sm text-error">{error}</p>
                )}

                <div className="divider text-sm text-base-content/60">or</div>
                <Button
                    onClick={exploreAsVisitor}
                    className="w-full px-4 py-2 rounded-md btn btn-outline btn-primary"
                >
                    Explore as a visitor
                </Button>
                <P className="mt-2 text-center text-xs text-base-content/60">
                    No account needed: sample NOAA data, read-only.
                </P>

                <div className="flex font-bold mt-4 items-center text-sm">
                    <Button
                        onClick={() => alert("Forgot password clicked")}
                        className="bg-transparent text-primary hover:underline px-0 py-0"
                    >
                        Forgot your password?
                    </Button>
                    <div className="hidden sm:block h-4 w-px bg-base-300 mx-4"></div>
                    <div className="flex items-center gap-0 ">
                        <P className="m-0 p-0 gap-0">No account?</P>
                        <Button
                            onClick={() => navigate("/register")}
                            className="bg-transparent text-primary hover:underline px-0 py-0"
                        >
                            Create an account
                        </Button>
                    </div>
                </div>
            </FormWrapper>
        </div>
    );
};

export default Login;