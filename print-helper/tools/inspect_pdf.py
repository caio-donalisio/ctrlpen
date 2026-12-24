"""Show what a PDF contains: page size, object counts and the start of its text."""

import sys

import pdfplumber

MM_PER_PT = 25.4 / 72

with pdfplumber.open(sys.argv[1]) as pdf:
    print("metadata:", pdf.metadata)
    for number, page in enumerate(pdf.pages, 1):
        print(f"page {number}: {page.width * MM_PER_PT:.1f} x {page.height * MM_PER_PT:.1f} mm")
        for kind in ("chars", "images", "lines", "rects", "curves"):
            print(f"  {kind}: {len(getattr(page, kind))}")
        print("  text:", repr((page.extract_text() or "")[:300]))
