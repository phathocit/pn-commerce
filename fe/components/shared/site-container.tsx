import React from "react";

const SiteContainer = ({ children }: { children: React.ReactNode }) => {
  return <div className="site-container min-h-screen bg-vnx-bg text-vnx-text">{children}</div>;
};

export default SiteContainer;
