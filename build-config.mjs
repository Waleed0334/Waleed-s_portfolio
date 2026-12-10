// Generates portfolio-config.js at Netlify build time using ONLY public Supabase URL + anon key.
// Never reads or writes service_role / secret keys.
import fs from 'node:fs';
import path from 'node:path';

const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();

const outPath = path.resolve(process.cwd(), 'portfolio-config.js');

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    '[build-config] SUPABASE_URL or SUPABASE_ANON_KEY is not set; writing empty config so static fallback remains active.'
  );
}

const content = `// Auto-generated at build time by build-config.mjs (Public Anon Config Only)
window.__PORTFOLIO_CONFIG__ = Object.freeze({
  supabaseUrl: ${JSON.stringify(supabaseUrl)},
  supabaseAnonKey: ${JSON.stringify(supabaseAnonKey)}
});
`;

fs.writeFileSync(outPath, content, 'utf8');
console.log('[build-config] Generated portfolio-config.js');
