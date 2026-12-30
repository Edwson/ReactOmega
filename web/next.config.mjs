/** @type {import('next').NextConfig} */

// A static export for GitHub Pages: https://edwson.github.io/ReactOmega/
// basePath is set for production builds only, so `next dev` serves at localhost:3000/.
const isProd = process.env.NODE_ENV === "production";

const nextConfig = {
  output: "export",
  basePath: isProd ? "/ReactOmega" : "",
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
};

export default nextConfig;
