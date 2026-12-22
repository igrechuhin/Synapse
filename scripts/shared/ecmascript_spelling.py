#!/usr/bin/env python3
"""Check JavaScript and TypeScript sources with the project's installed cspell, without npx."""

from __future__ import annotations

import os
import shlex
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "python"))
from _utils import get_project_root  # noqa: E402

VERSION = "8.6.1"


def checker(root: Path) -> list[str]:
    """Prefer an explicit command, then a project dependency, then PATH."""
    if "SPELL_CHECKER_CMD" in os.environ:
        command = shlex.split(os.environ["SPELL_CHECKER_CMD"])
        if not command:
            raise ValueError("Empty SPELL_CHECKER_CMD")
        return command
    local = (
        root / "node_modules" / ".bin" / ("cspell.cmd" if os.name == "nt" else "cspell")
    )
    if local.is_file():
        return [str(local)]
    installed = shutil.which("cspell")
    if not installed:
        raise FileNotFoundError(f"Install cspell@{VERSION} in the project")
    return [installed]


def check(root: Path) -> int:
    """Use cspell's glob expansion and gitignore handling, including new files."""
    command = checker(root)
    version = subprocess.run(
        [*command, "--version"],
        cwd=root,
        timeout=10,
        check=True,
        capture_output=True,
        text=True,
    )
    if version.stdout.strip() != VERSION:
        raise ValueError(f"Expected cspell {VERSION}, got {version.stdout.strip()}")
    args = [
        "lint",
        "--no-progress",
        "--gitignore",
        "--exclude",
        "**/node_modules/**",
        "--exclude",
        ".cortex/**",
        "**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}",
    ]
    timeout = int(os.environ.get("SPELL_CHECKER_TIMEOUT", "120"))
    if timeout <= 0:
        raise ValueError("SPELL_CHECKER_TIMEOUT must be positive")
    return subprocess.run([*command, *args], cwd=root, timeout=timeout).returncode


def main() -> None:
    """Run the spelling gate from either language entry point."""
    try:
        sys.exit(check(get_project_root(Path(__file__))))
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        print(f"Spelling check failed: {error}", file=sys.stderr)
        sys.exit(1)
