# Tools
RUBY            := ruby
ZIP             := 7z

CP              := cp -f
RM              := rm -rf
MKDIR           := mkdir -p


# Include personal config and paths
include perssettings/$(USER).mk

.SECONDEXPANSION:

# Paths
MOD_ROOT        := mods
MOD_DIR         := $(MOD_ROOT)/$(MOD_NAME)
MOD_ALL         := $(wildcard $(MOD_ROOT)/*)
MOD_ALL_NAMES   := $(notdir $(MOD_ALL))

ZIP_DIR            := _zip
MOD_ZIPPED         := $(ZIP_DIR)/$(MOD_NAME).zip
MOD_ALL_ZIPPED     := $(addsuffix .zip,$(addprefix $(ZIP_DIR)/,$(notdir $(MOD_ALL))))
MOD_INSTALLED      := $(MOD_INSTALL_DIR)/$(MOD_NAME)/$(MOD_NAME).zip
MOD_ALL_INSTALLED  := $(addprefix $(MOD_INSTALL_DIR)/,$(join $(addsuffix /,$(MOD_ALL_NAMES)),$(addsuffix .zip,$(MOD_ALL_NAMES))))
MOD_MANIFEST       := $(ZIP_DIR)/mods.txt

TEST_ROOT := _log
TEST_DIR  := $(TEST_ROOT)/$(MOD_NAME)
TEST_LOG  := $(TEST_DIR)/log.html

TOOLS_ROOT   := tools
RELEASE_RB   := $(TOOLS_ROOT)/pushToPublicShare.rb
UPDATER_WIN  := $(TOOLS_ROOT)/updater.bat
UPDATER_UNIX := $(TOOLS_ROOT)/updater.sh

RELEASE_SERVER_HTTP := https://ihaveastream.mywire.org
RELEASE_SERVER_DIR  := 0ad/mods

# Flags
0AD_FLAGS   := -autostart=random/$(MAP_NAME) -autostart-size=256 -autostart-disable-replay
0AD_VICTORY := -autostart-player=2 -autostart-team=1:1 -autostart-team=2:1


# Creation of Zip
$(ZIP_DIR):
	$(MKDIR) $@

GIT_HASH_FILE := $(ZIP_DIR)/git-hash.txt

# Check HEAD every time, but only touch the file when the commit changes.
.PHONY: force-git-hash
force-git-hash:

$(GIT_HASH_FILE): force-git-hash | $(ZIP_DIR)
	@hash_tmp=$$(mktemp "$@.XXXXXX") || exit 1; \
	trap 'rm -f "$$hash_tmp"' EXIT; \
	git rev-parse --verify HEAD > "$$hash_tmp" || exit 1; \
	if ! cmp -s "$$hash_tmp" "$@"; then mv -f "$$hash_tmp" "$@"; fi

$(ZIP_DIR)/%.zip: $(GIT_HASH_FILE) $$(shell find $(MOD_ROOT)/$$* -type f) | $(ZIP_DIR)
	$(RM) $@
	$(ZIP) a -r -tzip $@ ./$(MOD_ROOT)/$(notdir $(@:.zip=))/*
	cd "$(ZIP_DIR)" && $(ZIP) a -tzip "$(abspath $@)" git-hash.txt

$(MOD_MANIFEST): $(MOD_ALL_ZIPPED) | $(ZIP_DIR)
	printf '%s\n' $(notdir $(MOD_ALL_ZIPPED)) > $@


zip: $(MOD_ALL_ZIPPED) $(MOD_MANIFEST)

# Installation - TODO: Check if mod.json should be deleted here
$(MOD_INSTALL_DIR)/%: $(ZIP_DIR)/$$(notdir $$@)
	$(RM) $(dir $@)/mod.json && $(MKDIR) $(@D) && $(CP) $< $@

install: $(MOD_ALL_INSTALLED)


# Testing the map generation
$(TEST_ROOT) $(TEST_DIR):
	$(MKDIR) $@

$(TEST_LOG): $(MOD_ALL_INSTALLED) | $(TEST_ROOT) $(TEST_DIR)
	$(0AD) $(0AD_FLAGS) $(0AD_VICTORY) -autostart-nonvisual -quickstart || true
	$(CP) $(0AD_LOG) $@

testlog: $(TEST_LOG)


# Unreveal map (there was no autostart-uncover)
view: $(MOD_ALL_INSTALLED)
	$(0AD) $(0AD_FLAGS) $(0AD_VICTORY)


# Playing (and checking if map actually looks correct)
play: $(MOD_ALL_INSTALLED)
	$(0AD) $(0AD_FLAGS)


.PHONY: release check-release

check-release:
	@status=$$(git status --porcelain --untracked-files=no) || exit 1; \
	if [ -n "$$status" ]; then \
		printf '%s\n' 'Release abgebrochen: Git-Arbeitsbaum ist nicht sauber.' "$$status" >&2; \
		exit 1; \
	fi

# Uploads *all* mods to FTP server
release: $(MOD_ALL_ZIPPED) $(MOD_MANIFEST) check-release
	ruby $(RELEASE_RB) --server $(RELEASE_SERVER_HTTP) \
		--token $(RELEASE_SERVER_TOKEN) --path $(RELEASE_SERVER_DIR) \
		$(MOD_ALL_ZIPPED) $(UPDATER_WIN) $(UPDATER_UNIX) $(MOD_MANIFEST)

# Download from FTP server
update download:
	$(UPDATER_UNIX)

# Cleanup
clean:
	$(RM) $(ZIP_DIR) $(TEST_ROOT)
