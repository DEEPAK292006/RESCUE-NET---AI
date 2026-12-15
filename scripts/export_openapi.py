"""Export FastAPI OpenAPI 3.1 contract to packages/shared-types/openapi.json."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "services" / "api"))

from app.main import app  # noqa: E402


def main() -> None:
    out_path = ROOT / "packages" / "shared-types" / "openapi.json"
    schema = app.openapi()
    out_path.write_text(json.dumps(schema, indent=2), encoding="utf-8")
    print(f"Exported OpenAPI schema ({len(schema.get('paths', {}))} paths) to {out_path}")


if __name__ == "__main__":
    main()
