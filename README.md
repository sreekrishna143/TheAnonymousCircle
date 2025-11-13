# Social Media Platform

A full-stack social media app:
- Frontend: React (Vite), Tailwind
- Backend: Spring Boot (Java 17), MySQL

## Run locally

- Frontend (development):
	- Install dependencies: `npm install`
	- Start dev server: `npm run dev` (Vite)

- Backend: located in the `backend/` folder (Spring Boot). Start with your preferred Java tooling (Maven/Gradle).

## CI/CD

- .github/workflows/ci.yml builds backend and frontend on push/PR
- .github/workflows/deploy-pages.yml deploys frontend to GitHub Pages on main
