import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Placeholder hodnoty, ať createClient() v src/lib/supabase.ts nespadne
    // s "supabaseUrl is required" v CI, kde není žádný .env. Testy fetch/
    // supabase mockují, takže reálné URL/klíč nikdy nejsou potřeba.
    env: {
      VITE_SUPABASE_URL: 'https://test.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'test-anon-key',
    },
    css: true,
    include: ['**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/cypress/**',
      '**/.{idea,git,cache,output,temp}/**',
      '**/whatsapp-bridge/**',
      // Úschova nepoužívaných částí appky (15. 12. 2026) — zdrojáky a jejich testy
      // jsou jen uložené, nejsou zapojené do appky, takže se nespouštějí.
      '**/archiv/**',
      '**/.claude/**',
      '**/{karma,rollup,webpack,vite,vitest,jest,ava,babel,nyc,cypress,tsup,build}.config.*'
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'src/test/',
        '**/*.d.ts',
        '**/*.config.*',
        '**/index.ts'
      ]
    }
  },
  resolve: {
    dedupe: ['react', 'react-dom']
  }
})