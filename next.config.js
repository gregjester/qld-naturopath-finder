/** @type {import('next').NextConfig} */
const nextConfig = {
  // Allow longer serverless function timeout for scraping
  experimental: {
    serverComponentsExternalPackages: ["cheerio"],
  },
};

module.exports = nextConfig;
