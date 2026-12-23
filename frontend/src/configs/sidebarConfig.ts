import {
    Ship,
    List,
    ShipWheel,
    Users,
    ShieldUser,
    Workflow,
    Wrench,
    Map,
    Terminal,
    Orbit,
    History,
    FileText,
    TrendingUp
} from "lucide-react";
import React from "react";

export type Role = "ROLE_ADMIN" | "ROLE_CAPTAIN" | "ROLE_FINANCIAL_ANALYST" | "ROLE_MARITIME_EXPERT" | "ROLE_OWNER";

export type MenuItem = {
    label: string;
    path?: string;
    roles?: Role[];
    icon?: React.ElementType;
    children?: MenuItem[];
};


export const menuItems: MenuItem[] = [
    { label: "Map", icon: Map, path: "/dashboard/map"},
    { label: "Admin",
        icon: ShieldUser,
        path: "/dashboard/admin",
        roles: ["ROLE_ADMIN"],
        children: [
            {label: "Users", path: "/dashboard/admin/list-users", icon: Users},
            {label: "Ownership requests", path: "/dashboard/admin/request-property", icon: FileText}
        ]
    },
    { label: "Ships",
        icon: Ship,
        path: "/dashboard/ships",
        children: [
            {label: "Vessels", path:"/dashboard/ships/list", icon: List},
            {label: "My ships", path:"/dashboard/ships/my-ships", roles: ["ROLE_CAPTAIN", "ROLE_OWNER", "ROLE_ADMIN"], icon: ShipWheel},
        ]
    },
    { label: "Analytics",
        icon: TrendingUp,
        path: "/dashboard/analytics",
        roles: ["ROLE_ADMIN", "ROLE_FINANCIAL_ANALYST", "ROLE_MARITIME_EXPERT"]
    },
    { label:"ETL",
        icon: Workflow,
        path: "/dashboard/etl",
        roles: ["ROLE_ADMIN"],
        children: [
            {label: "ETL runner", path: "/dashboard/etl/runner", icon: Terminal},
            {label: "ETL pipelines", path: "/dashboard/etl/pipelines", icon: Orbit},
            {label: "ETL history", path: "/dashboard/etl/history", icon: History},
            {label: "ETL settings", path: "/dashboard/etl/settings", icon: Wrench},
        ]
    }
];
