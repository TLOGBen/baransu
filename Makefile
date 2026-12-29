export PYTHONIOENCODING := utf-8
export PYTHONUTF8 := 1

.PHONY: test parity-check ship-check codex-lint agy-lint
test:
	python3 scripts/verify-skills.py

parity-check:
	python3 scripts/verify-codex-parity.py

LINT_HASH = $(shell python3 scripts/verify-codex-parity.py --lint-hash)
codex-lint:
	npx -y esbuild@0.25.0 plugins/baransu/hooks/adapters/codex/main.ts --bundle --platform=node --format=esm --target=node18 --legal-comments=none --minify-whitespace --log-level=warning --banner:js='const LINT_SOURCES_SHA256 = "$(LINT_HASH)";' --outfile=codex/plugins/baransu/hooks/lint.mjs

agy-lint:
	npx -y esbuild@0.25.0 plugins/baransu/hooks/adapters/agy/main.ts --bundle --platform=node --format=esm --target=node18 --legal-comments=none --minify-whitespace --log-level=warning --banner:js='const LINT_SOURCES_SHA256 = "$(LINT_HASH)";' --outfile=plugins/baransu/agy/lint.mjs

.PHONY: bot-check
bot-check: parity-check
	python3 scripts/build-bot.py

.PHONY: bot-release-check
bot-release-check: ship-check
	python3 scripts/check-bot-release.py

ship-check: test bot-check
	@echo "== ship-check green (test + parity-check + bot-check)"
