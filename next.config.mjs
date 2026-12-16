/** @type {import('next').NextConfig} */
const isGitHubPages = process.env.GITHUB_PAGES === "true";

export default {
  output: "export",
  trailingSlash: true,
  ...(isGitHubPages ? { basePath: "/1235nfgkv" } : {}),
  images: { unoptimized: true },
};
