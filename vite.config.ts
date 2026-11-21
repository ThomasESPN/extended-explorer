import { Agent } from 'node:https';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { handleOwners } from './owners.mjs';

const agent = new Agent({ keepAlive: true, maxSockets: 32 });
const proxy = {
  '/api': { target: 'https://explorer.arc.extended.exchange', changeOrigin: true, agent },
  '/ext': {
    target: 'https://api.starknet.extended.exchange',
    changeOrigin: true,
    agent,
    rewrite: (p: string) => p.replace(/^\/ext/, ''),
  },
};

const owners = (): Plugin => {
  const use = (s: { middlewares: { use: (path: string, fn: (req: any, res: any) => void) => void } }) => {
    s.middlewares.use('/owners', (req, res) => { handleOwners(req.originalUrl || req.url, res); });
  };
  return { name: 'owners', configureServer: use, configurePreviewServer: use };
};

export default defineConfig({
  plugins: [react(), owners()],
  server: { port: 5173, proxy },
  preview: { port: 4173, proxy },
});
