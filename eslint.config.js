import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**', 'src-tauri/**', 'release-assets/**', 'build-*.log'],
  },
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-empty-object-type': 'off',
      // The 3D layer mutates three.js objects (camera, controls) by design;
      // React Compiler's immutability heuristic flags those as false positives.
      'react-hooks/immutability': 'off',
      // Pre-existing patterns in App/LabScene (setState in effect, refs read in render)
      // are tracked by the "Tách App.tsx thành hooks" card; keep the baseline green.
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/refs': 'off',
      'prefer-const': 'warn',
    },
  },
  {
    files: ['src/**/*.test.ts'],
    rules: {
      'react-hooks/rules-of-hooks': 'off',
    },
  }
);
