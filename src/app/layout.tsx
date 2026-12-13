import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FlashSale Engine | Distributed Java 21, Redis Lua & Kafka Control Plane",
  description: "High-concurrency distributed flash-sale engine powered by Java 21, Spring Cloud Gateway, Redis Lua scripts, Apache Kafka, MySQL, Prometheus, Grafana & Zipkin.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
