# InsightNest

InsightNest is a global academic discovery, research collaboration, science philanthropy, and scholarly publishing web application built with React 18, TypeScript, Vite 6, Tailwind CSS v4, Radix UI, and Motion.

This standalone frontend-only package bundles all academic atlas records, 10 stakeholder personas, client-side classical ML & vector search engines, interactive AI workflows, DOI paper verification, and persistent browser state (`localStorage`) so the complete platform runs purely as a static site on Vercel with zero backend dependencies.

## Features

- **Global Academic Atlas**: 146 universities, 304 degree programmes, 131 scholarships, 60+ faculty researchers, 91 open research projects, 120+ faculty readings & DOIs, 40 publishing venues, and 20 research funding campaigns.
- **10 Passwordless Stakeholder Personas**: 1-click sign-in across **Learners**, **Faculty PIs**, **University Representatives**, **Research Funders**, and **Administrators** on `#/login`.
- **Client-Side Hybrid Search & Classical ML**: 256d concept-manifold + subword cosine embeddings fused with BM25 lexical ranking (RRF `k=60`), Cosine k-NN similar items, Spherical K-Means++ research clusters, Calibrated L2 Logistic Regression admission readiness with Researcher Pro What-If simulator, and Multinomial Naive Bayes text classification.
- **Interactive Workflows & Stateful Portals**: Copyright-safe DOI Paper Review Judge, AI Viva Simulator, Faculty-Private Priority Inbox, 0%-Fee Grantmaking & NDA Vault, Scholarly Publishing Hub, Community Blogs & Q&A Forums, and Admin Governance Studio.

## Development

```bash
npm install
npm run dev        # Start local dev server (http://localhost:5173)
npm run typecheck  # TypeScript check
npm run build      # Production static bundle in dist/
npm run preview    # Preview built bundle locally
```

## Deployment

Configured for static deployment on Vercel via `vercel.json` (`framework: "vite"`, `outputDirectory: "dist"`).
