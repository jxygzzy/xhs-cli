#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC_SKILL_DIR="$REPO_ROOT/skills/openclaw/xhs-cli"
TARGET_SKILL_DIR="$HOME/.openclaw/skills/xhs-cli"

mkdir -p "$HOME/.openclaw/skills"
rm -rf "$TARGET_SKILL_DIR"
mkdir -p "$TARGET_SKILL_DIR"
cp "$SRC_SKILL_DIR/SKILL.md" "$TARGET_SKILL_DIR/SKILL.md"

echo "Installed OpenClaw skill to: $TARGET_SKILL_DIR"

