RESUME_SRC ?= ../resume/resume-typst.pdf
RESUME_DST ?= public/resume.pdf

.PHONY: help dev build preview check lint test verify blogroll resume

help: ## Show available targets
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-14s %s\n", $$1, $$2}'

dev: ## Start local Astro dev server
	pnpm dev

build: ## Build the static site into dist/
	pnpm build

preview: ## Preview the built static site locally
	pnpm preview

check: ## Run Astro and TypeScript type checks
	pnpm check

lint: ## Run Biome lint and format checks
	pnpm lint

test: ## Run unit and built-site verification tests
	pnpm test

verify: ## Run full verification pipeline (check, lint, build, test)
	pnpm verify

blogroll: ## Fetch feeds in feeds.txt and update src/data/blogroll.json
	pnpm blogroll

resume: ## Copy resume PDF from ../resume into public/
	cp $(RESUME_SRC) $(RESUME_DST)
