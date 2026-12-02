#!/bin/sh
# Remake docs/claude-sidebar.jpg from docs/hero/ and Plynth's page as it is now. scripts/hero/README.md says more.
exec uv run --quiet --with pillow --with websockets python "$(dirname "$0")/make.py" "$@"
