import React from "react";

export function SectionHeading({ 
  title, 
  tone = "light" 
}: { 
  title: string;
  tone?: "light" | "blue";
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="h-6 w-1 bg-vnx-primary" />
      <h2 className={`text-xl font-bold uppercase tracking-[-0.02em] sm:text-2xl ${tone === "blue" ? "text-white" : "text-vnx-text"}`}>
        {title}
      </h2>
    </div>
  );
}
