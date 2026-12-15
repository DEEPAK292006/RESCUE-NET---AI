/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: [
    "@rescuenet/shared-types",
    "@rescuenet/validation",
    "@rescuenet/api-client",
    "@rescuenet/design-tokens",
  ],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "images.pexels.com" },
      { protocol: "https", hostname: "upload.wikimedia.org" },
    ],
  },
};

export default nextConfig;
