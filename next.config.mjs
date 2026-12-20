/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: {
      // Onboarding documents, HR request attachments, and knowledge documents are capped at 10 MB.
      bodySizeLimit: "12mb",
    },
  },
};

export default nextConfig;
