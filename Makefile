RESUME_SRC ?= ../resume/resume-typst.pdf
RESUME_DST ?= static/resume.pdf

.PHONY: help serve build check lint test blogroll resume diagrams diagrams-check

help: ## Show available targets
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-14s %s\n", $$1, $$2}'

serve: ## Run local Zola dev server
	zola serve

build: ## Build the static site into public/
	zola build

check: ## Check internal links and content with Zola
	zola check --skip-external-links

lint: ## Run Ruff linter
	uv run --with ruff==0.17.6 ruff check .

test: ## Run blogroll and diagram unit tests
	uv run --with pytest --with feedparser --with requests pytest tests -q
	@test -d node_modules/pele || npm ci --no-audit --no-fund
	node --test tests/test_render_diagrams.mjs

blogroll: ## Fetch feeds and update data/blogroll.json
	uv run --locked update_blogroll.py

diagrams: ## Pre-render .mmd Mermaid diagrams to .svg using Pele
	@test -d node_modules/pele || npm ci --no-audit --no-fund
	node render_diagrams.mjs

diagrams-check: ## Verify pre-rendered .svg diagrams match .mmd sources
	@test -d node_modules/pele || npm ci --no-audit --no-fund
	node render_diagrams.mjs --check

resume: ## Copy resume PDF from ../resume into static/
	cp $(RESUME_SRC) $(RESUME_DST)
