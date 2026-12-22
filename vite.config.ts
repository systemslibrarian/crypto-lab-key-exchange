import { defineConfig } from 'vite';
import pyodideAssets from 'crypto-lab-hidden-bit/vite-pyodide';
import pythonKit from 'crypto-lab-hidden-bit/vite-python-kit';

export default defineConfig({
  worker: { format: 'es' as const },
  plugins: [
    pyodideAssets(),
    pythonKit({ directory: 'python', fileName: 'key-exchange-python-kit.zip', prefix: 'key-exchange-python-kit' }),
  ],
  base: '/crypto-lab-key-exchange/',
  build: { target: 'es2022' },
});
