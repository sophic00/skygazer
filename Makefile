RESUME_SRC ?= ../resume/resume-typst.pdf
RESUME_DST ?= static/resume.pdf

.PHONY: help serve build check lint test blogroll resume

help: ## Show available targets
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-10s %s\n", $$1, $$2}'

serve: ## Run local Zola dev server
	zola serve

build: ## Build the static site into public/
	zola build

check: ## Check internal links and content with Zola
	zola check --skip-external-links

lint: ## Run Ruff linter
	uv run --with ruff==0.17.6 ruff check .

test: ## Run blogroll unit tests
	uv run --with pytest --with feedparser --with requests pytest tests -q

blogroll: ## Fetch feeds and update data/blogroll.json
	uv run --locked update_blogroll.py

resume: ## Copy resume PDF from ../resume into static/
	cp $(RESUME_SRC) $(RESUME_DST)
