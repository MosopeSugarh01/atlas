/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: {
      // Onboarding document uploads are capped at 10 MB.
      bodySizeLimit: "12mb",
    },
  },
};

export default nextConfig;
