import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// './' sayesinde depo adı ne olursa olsun GitHub Pages'te çalışır.
export default defineConfig({ base: './', plugins: [react()] });
