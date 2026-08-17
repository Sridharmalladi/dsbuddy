/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "dsbuddy.vercel.app" }],
        destination: "https://www.dsbuddy.com/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
