/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      // Supabase Storage public buckets (host filled from env at deploy time)
      { protocol: "https", hostname: "*.supabase.co" },
      { protocol: "http", hostname: "127.0.0.1" },
    ],
  },
  webpack: (config, { isServer }) => {
    // date-fns-tz@3 re-exports `getDefaultOptions` from the date-fns@3 barrel
    // (inside node_modules, so import-level fixes can't reach it). Webpack's
    // ModuleConcatenationPlugin fails on that ESM interop ("Cannot get final
    // name for export 'getDefaultOptions'") once enough route bundles pull it in
    // — which our IST date formatting (lib/format) does. Disabling scope
    // hoisting on the server bundle sidesteps it; client bundles keep it, so the
    // perf cost is limited to server-rendered output. Remove once date-fns-tz
    // ships a fix for the barrel re-export.
    if (isServer) config.optimization.concatenateModules = false;
    return config;
  },
};

export default nextConfig;
