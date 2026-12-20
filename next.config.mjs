/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: {
      // Onboarding documents and HR request attachments are capped at 10 MB.
      bodySizeLimit: "12mb",
    },
  },
};

export default nextConfig;
