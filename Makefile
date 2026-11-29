NODE ?= node

all: test

test:
	$(NODE) tests/unit.mjs
	$(NODE) tests/parity.mjs
	$(NODE) tests/web.mjs

full:
	$(NODE) tests/full.mjs

browser-test:
	$(NODE) tests/browser.mjs

serve:
	python3 -m http.server 8000 --directory docs

.PHONY: all test full browser-test serve
