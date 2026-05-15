import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["chromadb", "@chroma-core/openai"]
};

export default nextConfig;
