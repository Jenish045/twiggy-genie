"use client";

import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";

function RouteMotionContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return <div className="route-motion" key={pathname}>{children}</div>;
}

export function RouteMotion({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div className="route-motion">{children}</div>}><RouteMotionContent>{children}</RouteMotionContent></Suspense>;
}
