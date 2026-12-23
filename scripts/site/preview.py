"""Serve the working map locally without mixing cached and edited modules."""

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
from urllib.parse import urlsplit


SITE = Path(__file__).resolve().parents[2] / "site"


class PreviewHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(SITE), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_head(self):
        if urlsplit(self.path).path not in ("/", "/index.html"):
            return super().send_head()

        # A browser can still have fresh, unversioned imports from http.server.
        # Give the preview its own module URLs without editing the site files.
        imports = {f"./{p.name}": f"./{p.name}?preview" for p in SITE.glob("*.mjs")}
        mapping = json.dumps({"imports": imports})
        html = (SITE / "index.html").read_text(encoding="utf-8")
        page = html.replace('<script type="module" src="app.mjs"></script>',
                            f'<script type="importmap">{mapping}</script>\n'
                            '  <script type="module">import "./app.mjs";</script>')
        body = page.replace('href="style.css"', 'href="style.css?preview"').encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        return BytesIO(body)


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 8765), PreviewHandler) as server:
        print("Preview at http://127.0.0.1:8765/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
