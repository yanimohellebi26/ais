import Button from "../../components/BaseComponents/Button";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { useAuth } from "../../context/AuthContext";
import { enterVisitorMode } from "../../demo/visitor";

const HeroSection = () => {
    const navigate = useNavigate();
    const { login } = useAuth();

    const exploreAsVisitor = async () => {
        try {
            await enterVisitorMode(login);
            navigate("/dashboard", { replace: true });
        } catch {
            toast.error("Demo data could not be loaded");
        }
    };

    return (
        <section className="py-20 px-4 sm:px-6 lg:px-8">
            <div className="max-w-7xl mx-auto grid lg:grid-cols-2 gap-12 items-center">
                <div>
                    <h1 className="text-4xl lg:text-5xl font-bold text-base-content mb-6">
                        Maritime Traffic Tracking and Analysis
                        <span className="block text-primary">(AIS)</span>
                    </h1>
                    <p className="text-lg text-base-content mb-8 leading-relaxed">
                        Sea Sight loads the daily AIS files published by NOAA for US waters and turns them into a
                        traffic map, vessel records and traffic statistics.
                    </p>
                    <div className="flex flex-wrap gap-4">
                        <Button className="btn btn-xl btn-primary" onClick={() => navigate("dashboard")}>
                            Get Started
                        </Button>
                        <Button className="btn btn-xl btn-outline" onClick={() => navigate("register")}>
                            Register
                        </Button>
                        <Button className="btn btn-xl btn-secondary" onClick={exploreAsVisitor}>
                            Explore as a visitor
                        </Button>
                    </div>
                    <p className="mt-3 text-sm text-base-content/70">
                        No account needed to explore: read-only sample of real NOAA MarineCadastre data,
                        2,000 vessels on January 4, 2023.
                    </p>
                </div>
                <img
                    src="https://images.unsplash.com/photo-1648154255724-3ffe27c131f6?crop=entropy..."
                    alt="Maritime tracking visualization"
                    className="rounded-lg shadow-2xl w-full h-auto"
                />
            </div>
        </section>
    );
};

export default HeroSection;
