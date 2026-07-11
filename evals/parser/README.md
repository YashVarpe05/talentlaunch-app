# Resume parser benchmark

This benchmark compares the production Talent Launch parser with Docling on local, consented test resumes. Fixture files are git-ignored so real resume data is never committed.

1. Create a Python 3.10+ virtual environment.
2. Install `pip install -r evals/parser/requirements-docling.txt`.
3. Copy `manifest.example.json` to `manifest.local.json` and add files under `evals/parser/fixtures/`.
4. Run `npm run benchmark:parsers`.

Each case declares text and sections that must be recovered. Adopt Docling only when it improves the average benchmark score by at least eight percentage points without unacceptable latency or deployment cost.
