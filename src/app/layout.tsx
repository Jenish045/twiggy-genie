import type { Metadata } from "next";
import "./globals.css";
import { RouteMotion } from "@/components/route-motion";

export const metadata: Metadata = {
  title: "Twiggy Genie — find your happy plate",
  description: "Discover local food favourites and find exactly what you’re craving with Genie.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col"><RouteMotion>{children}</RouteMotion></body>
    </html>
  );
}
