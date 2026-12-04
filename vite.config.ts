import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'


function customAssetResolver() {
  return {
    name: 'custom-asset-resolver',
    resolveId(id: string) {
      if (id.startsWith('custom:asset/')) {
        const filename = id.replace('custom:asset/', '')
        return path.resolve(__dirname, 'src/assets', filename)
      }
    },
  }
}

export default defineConfig({
  plugins: [
    customAssetResolver(),
    // The React and Tailwind plugins are both required, even if
    // Tailwind is not being actively used – do not remove them
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      // Alias @ to the src directory
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          const normalized = id.replace(/\\/g, '/')

          if (normalized.includes('/node_modules/')) {
            if (
              normalized.includes('/node_modules/react/') ||
              normalized.includes('/node_modules/react-dom/') ||
              normalized.includes('/node_modules/scheduler/') ||
              normalized.includes('/node_modules/react-router')
            ) {
              return 'react-vendor'
            }
            if (
              normalized.includes('/node_modules/motion/') ||
              normalized.includes('/node_modules/framer-motion/') ||
              normalized.includes('/node_modules/motion-dom/') ||
              normalized.includes('/node_modules/motion-utils/')
            ) {
              return 'motion-vendor'
            }
            if (
              normalized.includes('/node_modules/lucide-react/') ||
              normalized.includes('/node_modules/@mui/icons-material/')
            ) {
              return 'icons-vendor'
            }
            return 'ui-vendor'
          }

          if (normalized.includes('/src/app/static/atlas/')) {
            return 'atlas-data'
          }

          if (
            normalized.includes('/src/app/static/') ||
            normalized.includes('/src/app/api/') ||
            normalized.includes('/src/app/components/') ||
            normalized.includes('/src/app/hooks/') ||
            normalized.includes('/src/app/providers/') ||
            normalized.includes('/src/app/scenes/') ||
            normalized.endsWith('/src/app/router.tsx')
          ) {
            return 'app-shared'
          }

          const pageMatch = normalized.match(/\/src\/app\/pages\/([^/]+)\.tsx$/)
          if (pageMatch) {
            const page = pageMatch[1]
            if (page === 'PublishingHub' || page === 'Admin') {
              return 'studio-admin-pages'
            }
            if (
              page === 'FacultyHub' ||
              page === 'FacultyDirectory' ||
              page === 'Researcher' ||
              page === 'Research' ||
              page === 'ResearchDetail' ||
              page === 'Matchmaker'
            ) {
              return 'faculty-research-pages'
            }
            if (
              page === 'Universities' ||
              page === 'UniversityDetail' ||
              page === 'Programs' ||
              page === 'ProgramDetail' ||
              page === 'Scholarships' ||
              page === 'ScholarshipDetail' ||
              page === 'UniversityRep'
            ) {
              return 'admissions-atlas-pages'
            }
            if (page === 'Funding' || page === 'FundingDetail' || page === 'FunderPortal') {
              return 'funding-pages'
            }
            if (
              page === 'Blogs' ||
              page === 'BlogDetail' ||
              page === 'Forums' ||
              page === 'ThreadDetail' ||
              page === 'Resources' ||
              page === 'ResourceDetail' ||
              page === 'Librarian' ||
              page === 'Webinars' ||
              page === 'WebinarDetail'
            ) {
              return 'community-library-pages'
            }
            if (
              page === 'Dashboard' ||
              page === 'Profile' ||
              page === 'Settings' ||
              page === 'Messages' ||
              page === 'Auth' ||
              page === 'Pricing' ||
              page === 'Digest' ||
              page === 'Counsellor' ||
              page === 'AIWorkspace'
            ) {
              return 'scholar-workspace-pages'
            }
          }
        },
      },
    },
  },

  // File types to support raw imports. Never add .css, .tsx, or .ts files to this.
  assetsInclude: ['**/*.svg', '**/*.csv'],
})
