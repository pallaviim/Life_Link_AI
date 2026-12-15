import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// Used only by `npm run test:e2e`: same proxy setup as vite.config.js, pointed at the isolated test API on port 4100.
export default defineConfig({plugins:[react()], server:{port:5301, strictPort:true, proxy:{'/api':'http://localhost:4100','/socket.io':{target:'http://localhost:4100',ws:true}}}});
