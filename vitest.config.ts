import {defineConfig} from 'vitest/config';

// Rollback archives live under .local; only the active application's tests count.
export default defineConfig({test:{include:['tests/**/*.test.ts']}});
