import React from "react";

type CardsProps=  {
    children : React.ReactNode,
    className?: string,
}

const Card: React.FC<CardsProps> = ({
    children,
    className
}) => {
    return (
        <div
            className={`card
                bg-base-100 border border-black p-4
                ${className ?? ""}
            `}
        >
            {children}
        </div>
    );
}

export default Card;
