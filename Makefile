# ───────────────────────────────────────────────────────────────
#  xcode — Makefile
#  Common developer commands. Run `make help` to list them.
# ───────────────────────────────────────────────────────────────

SHELL := /bin/bash
NPM   ?= npm

.DEFAULT_GOAL := help
.PHONY: help install dev dev-server dev-client build start test test-server test-client \
        test-watch coverage lint clean db-reset

help: ## Show this help
	@echo ""
	@echo "  xcode — available commands"
	@echo ""
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) \
		| awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[35m%-14s\033[0m %s\n", $$1, $$2}'
	@echo ""

install: ## Install all dependencies (root, client and server workspaces)
	$(NPM) install

dev: ## Run API server (:4000) and Vite dev server (:5173) together with hot reload
	$(NPM) run dev

dev-server: ## Run only the Node/Express API server in watch mode
	$(NPM) run dev --workspace=server

dev-client: ## Run only the React/Vite client
	$(NPM) run dev --workspace=client

build: ## Build the production client bundle into client/dist
	$(NPM) run build

start: build ## Build the client and serve everything from the Node server (production mode)
	NODE_ENV=production $(NPM) run start

test: ## Run the full test suite (server + client) with coverage thresholds (>= 80%)
	$(NPM) run test:coverage

test-server: ## Run only the server tests
	$(NPM) run test --workspace=server

test-client: ## Run only the client tests
	$(NPM) run test --workspace=client

test-watch: ## Run tests in watch mode
	$(NPM) run test:watch

coverage: test ## Alias for `make test` (coverage reports in */coverage)

lint: ## Lint client and server sources
	$(NPM) run lint

db-reset: ## Delete the SQLite database and re-seed it with the default quizzes
	rm -f server/data/xcode.db server/data/xcode.db-*
	$(NPM) run seed

clean: ## Remove node_modules, build output, coverage reports and databases
	rm -rf node_modules client/node_modules server/node_modules
	rm -rf client/dist client/coverage server/coverage
	rm -f server/data/*.db server/data/*.db-*
	rm -rf server/tmp
