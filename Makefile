MODULE := src/module
BUILD  := build
STAGE  := $(BUILD)/module
DIST   := dist

VERSION      := $(shell sed -n 's/^version=//p' $(MODULE)/module.prop)
VERSION_CODE := $(shell sed -n 's/^versionCode=//p' $(MODULE)/module.prop)
ZIP          := morphe-hider-$(VERSION).zip
RELEASES     := https://github.com/8-six/morphe-hider/releases/latest/download

MODULE_FILES := $(shell find $(MODULE) -type f)
SCRIPTS      := $(shell find src tests -name '*.sh')
WEB_FILES    := $(shell find $(MODULE)/webroot tests -name '*.js')

.PHONY: all
all: $(DIST)/$(ZIP) ## Build the zip

# Fixed dates, modes and order make the zip reproducible.
$(DIST)/$(ZIP): $(MODULE_FILES)
	rm -rf build/module
	mkdir -p $(STAGE) $(DIST)
	cp -r $(MODULE)/. $(STAGE)
	find $(STAGE) -type f -exec chmod 644 {} +
	find $(STAGE) -exec touch -d '2026-01-01 00:00:00 UTC' {} +
	rm -f $@
	cd $(STAGE) && find . -type f | sed 's|^\./||' | LC_ALL=C sort | TZ=UTC zip -q -X -9 -@ $(abspath $@)
	cd $(DIST) && sha256sum $(ZIP) | tee SHA256SUMS

.PHONY: update-json
update-json: ## Write the file that managers read to find updates
	mkdir -p $(DIST)
	printf '{\n  "version": "%s",\n  "versionCode": %s,\n  "zipUrl": "%s",\n  "changelog": "%s"\n}\n' \
		"$(VERSION)" "$(VERSION_CODE)" "$(RELEASES)/$(ZIP)" "$(RELEASES)/CHANGELOG.md" > $(DIST)/update.json
	cp CHANGELOG.md $(DIST)/

.PHONY: test
test: $(DIST)/$(ZIP) ## Test the module scripts (needs busybox, not root)
	tests/module.sh $(DIST)/$(ZIP)

.PHONY: test-webui
test-webui: $(DIST)/$(ZIP) ## Test the settings screen and save screenshots (needs playwright)
	node tests/webui.js $(DIST)/$(ZIP) $(BUILD)/screenshots

.PHONY: lint
lint: ## Check the scripts and the formatting (needs shellcheck, shfmt and prettier)
	shellcheck --severity=warning --exclude=SC1090,SC1091,SC2034,SC2148,SC2154,SC3043 $(SCRIPTS)
	shfmt -d $(SCRIPTS)
	prettier --print-width 120 --single-quote --check $(WEB_FILES)

.PHONY: format
format: ## Format the scripts and the settings screen
	shfmt -w $(SCRIPTS)
	prettier --print-width 120 --single-quote --write $(WEB_FILES)

.PHONY: install
install: $(DIST)/$(ZIP) ## Install on the phone over adb (the shell needs root)
	adb push $(DIST)/$(ZIP) /data/local/tmp/
	adb shell "su -c '/data/adb/ksud module install /data/local/tmp/$(ZIP)'"

.PHONY: clean
clean: ## Remove build/ and dist/
	rm -rf build dist

.PHONY: help
help: ## Show this list
	@awk -F ':.*## ' '/^[a-z-]+:.*## / { printf "  %-14s %s\n", $$1, $$2 }' Makefile
