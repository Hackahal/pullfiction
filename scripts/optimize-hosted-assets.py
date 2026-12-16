#!/usr/bin/env python3
"""Repack a local Forever asset pack into a fresh output directory."""
import argparse
import json
from pathlib import Path

from hosted_asset_optimization import repack_hosted_assets


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    manifest = json.loads((args.input / "manifest.json").read_bytes())
    if manifest["build"]["product"] != "wowf":
        parser.error("Expected a Forever asset pack.")
    report = repack_hosted_assets(args.input, args.output)
    print(json.dumps({k:v for k,v in report.items() if k != "removed"},sort_keys=True))


if __name__ == "__main__":
    main()
