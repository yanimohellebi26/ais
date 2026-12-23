import React from "react";
import TitleH1 from "../../components/BaseComponents/TitleH1";
import {useCurrentUser} from "../../hooks/useCurrentUser";
import DashletUserInfo from "./Dashlets/DashletUserInfo";

const DashboardHome: React.FC = () => {
    const {userData} = useCurrentUser();

    return (
        <div>
            <TitleH1 className="text-2xl font-bold mb-4">{userData?.username ?? "Account"}</TitleH1>
            <div className="w-full">
                <DashletUserInfo/>
            </div>
        </div>
    );
};

export default DashboardHome;
