/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },

  /**
   * Same-origin proxy to the Laravel API.
   *
   * Set NEXT_PUBLIC_API_URL=/laravel-api and the browser only ever talks to this
   * Next.js server, which forwards to Laravel. That is what lets other devices on
   * the network use the app: they cannot reach "localhost:8000" on the server PC,
   * but they can reach this server on port 3000.
   *
   * BACKEND_URL is where Laravel runs, from the point of view of this server.
   */
  async rewrites() {
    const backend = (process.env.BACKEND_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '')
    return [
      {
        source: '/laravel-api/:path*',
        destination: `${backend}/api/:path*`,
      },
    ]
  },
}

export default nextConfig
