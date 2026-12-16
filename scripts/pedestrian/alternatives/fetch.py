"""Fetch the source layers used in the comparison, including the optional traffic data."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fetch_transport import main

if __name__ == "__main__":
    main(include_review=True)
