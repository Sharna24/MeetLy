import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const nm = (pkg: string) => path.resolve(__dirname, 'node_modules', pkg);

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      react: nm('react'),
      'react-dom': nm('react-dom'),
      'react-router-dom': nm('react-router-dom'),
      'lucide-react': nm('lucide-react'),
      axios: nm('axios'),
      'socket.io-client': nm('socket.io-client'),
      '@react-oauth/google': nm('@react-oauth/google'),
      '@fontsource-variable/inter': nm('@fontsource-variable/inter'),
    },
    dedupe: ['react', 'react-dom'],
  },
  server: {
    port: 5173,
    fs: {
      allow: ['..'],
    },
  },
});
