import json
import sys
import time

from docling.document_converter import DocumentConverter


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("usage: docling-extract.py <document>")
    started = time.perf_counter()
    result = DocumentConverter().convert(sys.argv[1])
    print(json.dumps({
        "text": result.document.export_to_markdown(),
        "durationMs": round((time.perf_counter() - started) * 1000),
    }))


if __name__ == "__main__":
    main()
