#!/usr/bin/env python3
"""Check spelling in javascript projects, including mixed JS/TS sources."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "shared"))
from ecmascript_spelling import main  # noqa: E402

if __name__ == "__main__":
    main()
