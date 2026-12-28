import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL, pathToFileURL } from 'node:url'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
let hasLightningCss = false
try {
  require('lightningcss')
  hasLightningCss = true
} catch {
  hasLightningCss = false
}

function fallbackCssMinifyPlugin() {
  return {
    name: 'fallback-css-minify',
    generateBundle(_options: unknown, bundle: Record<string, any>) {
      if (hasLightningCss) return
      for (const file of Object.values(bundle)) {
        if (file.type === 'asset' && typeof file.fileName === 'string' && file.fileName.endsWith('.css') && typeof file.source === 'string') {
          file.source = file.source
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/\r?\n/g, '')
            .replace(/\s*([{};,])\s*/g, '$1')
            .replace(/:\s+/g, ':')
            .replace(/\s{2,}/g, ' ')
            .trim()
        }
      }
    }
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  Object.assign(process.env, env)

  const alias: Record<string, string> = {
    '@': fileURLToPath(new URL('./src', import.meta.url))
  }
  if (command === 'build') {
    alias['@vue/devtools-kit'] = fileURLToPath(new URL('./src/shared/lib/devtools-stub.ts', import.meta.url))
  }

  return {
    plugins: [
      vue(),
      {
        name: 'vercel-api-local-middleware',
        configureServer(server) {
          server.middlewares.use(async (req, res, next) => {
            if (!req.url?.startsWith('/api/')) return next()

            const routeMap: Record<string, string> = {
              '/api/webpay-create': './api/webpay-create.js',
              '/api/webpay/create': './api/webpay-create.js',
              '/api/webpay-commit': './api/webpay-commit.js',
              '/api/webpay/commit': './api/webpay-commit.js',
              '/api/send-voucher': './api/send-voucher.js',
              '/api/email/send-voucher': './api/send-voucher.js',
              '/api/exchange-rates': './api/exchange-rates.js',
              '/api/quotes': './api/quotes.js',
              '/api/availability': './api/availability.js',
              '/api/admin-content': './api/admin-content.js',
              '/api/health': './api/health.js'
            }

            const cleanPath = req.url.split('?')[0]
            const modulePath = routeMap[cleanPath]
            if (!modulePath) return next()

            try {
              const parsedUrl = new URL(req.url, 'http://localhost')
              ;(req as any).query = Object.fromEntries(parsedUrl.searchParams.entries())

              const chunks: Buffer[] = []
              for await (const chunk of req) {
                chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
              }
              const rawBody = Buffer.concat(chunks).toString('utf8')
              ;(req as any).body = rawBody ? JSON.parse(rawBody) : {}

              const vercelRes = Object.assign(res, {
                status(code: number) {
                  res.statusCode = code
                  return vercelRes
                },
                json(data: unknown) {
                  if (!res.headersSent) {
                    res.setHeader('Content-Type', 'application/json')
                  }
                  res.end(JSON.stringify(data))
                  return vercelRes
                }
              })

              const absModuleUrl = pathToFileURL(path.resolve(process.cwd(), modulePath)).href
              const mod = await import(/* @vite-ignore */ absModuleUrl)
              await mod.default(req, vercelRes)
            } catch (err: any) {
              console.error('Local API Middleware Error:', err)
              res.statusCode = 500
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ error: err.message || 'Internal Server Error' }))
            }
          })
        }
      },
      fallbackCssMinifyPlugin()
    ],
    css: {
      preprocessorOptions: {
        scss: {
          style: 'compressed',
          silenceDeprecations: ['import', 'color-functions', 'global-builtin', 'if-function']
        }
      }
    },
    build: {
      cssMinify: hasLightningCss,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/@supabase/')) return 'supabase-vendor'
            if (id.includes('node_modules/vue') || id.includes('node_modules/pinia')) return 'vue-vendor'
            if (id.includes('node_modules/zod')) return 'zod-vendor'
          }
        }
      }
    },
    resolve: {
      alias
    }
  }
})

