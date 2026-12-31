"""Local Studio bridge. Only the Studio loaded here can submit a round."""
import argparse
import json
import os
import secrets
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock

from learning import HERE, ROOT, start, finish, require, check_policy

LIMIT = 12 * 1024 * 1024


class Trainer:
    def __init__(self, store):
        self.store = store
        store.mkdir(exist_ok=True, parents=True)
        self.lock = Lock()
        self.pending = {}

    def submit(self, path, payload):
        with self.lock:
            if path == "/motor/history":
                versions = []
                for f in sorted(self.store.glob("round-*.json"), reverse=True)[:100]:
                    try:
                        item = json.loads(f.read_text(encoding="utf-8"))
                        p = item["result"]["policy"]
                        check_policy(p)
                        versions.append(dict(id=f.stem, parent=item["result"]["parent"], policy=p))
                    except (OSError, ValueError, KeyError, TypeError):
                        continue
                return dict(versions=versions)
            if path == "/motor/start":
                t = time.perf_counter()
                plan = start(payload)
                receipt = secrets.token_hex(16)
                if len(self.pending) >= 8:
                    self.pending.pop(next(iter(self.pending)))
                self.pending[receipt] = (payload, plan, time.perf_counter()-t)
                return dict(ticket=receipt, options=plan["options"], probes=plan["probes"],
                            preference=plan["preference"], fit=plan["fit"])
            require(path == "/motor/finish")
            ticket = payload["ticket"]
            require(ticket in self.pending, "Rodada expirada. Clique em Retomar.")
            data, plan, elapsed = self.pending[ticket]
            t = time.perf_counter()
            result = finish(data, plan, payload["results"])
            key = "round-" + str(time.time_ns()) + "-" + ticket[:10]
            result.update(run=key, pythonMs=1000*(elapsed+time.perf_counter()-t))
            # Preserve the actual inputs, alternatives, votes and physical receipts.
            receipt = dict(request=data, plan=plan, result=result)
            temp = self.store / (key + ".tmp")
            temp.write_text(json.dumps(receipt, ensure_ascii=False, allow_nan=False, separators=(",", ":")), encoding="utf-8")
            os.replace(temp, self.store / (key + ".json"))
            del self.pending[ticket]
            # Only the stored round, never the transport ticket or HTTP token.
            return dict(result, receipt=receipt)


class Studio(BaseHTTPRequestHandler):
    def respond(self, status, data=None, html=False):
        content = data if html else json.dumps(data, allow_nan=False, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", ("text/html" if html else "application/json") + "; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        if self.headers.get("Host") != self.server.host or self.path != "/":
            return self.respond(404)
        tag = '<head><meta name="travessia-trainer" content="' + self.server.token + '">'
        self.respond(200, self.server.html.read_bytes().replace(b"<head>", tag.encode(), 1), True)

    def do_POST(self):
        if (self.headers.get("Host") != self.server.host or self.headers.get("Origin") != self.server.url or
                self.headers.get_content_type() != "application/json" or
                self.headers.get("X-Travessia") != self.server.token):
            return self.respond(403)
        try:
            length = int(self.headers["Content-Length"])
            require(0 < length <= LIMIT, "Rodada maior que 12 MiB")
            data = json.loads(self.rfile.read(length))
            result = self.server.trainer.submit(self.path, data)
        except (ValueError, TypeError, KeyError, IndexError, ArithmeticError, RecursionError) as e:
            return self.respond(400, dict(error=str(e)[:160]))
        except OSError:
            return self.respond(500, dict(error="Não foi possível gravar a rodada na pasta local."))
        self.respond(200, result)


def server(html, store, port=0):
    if not html.is_file():
        raise SystemExit("Studio ausente. Extraia o pacote completo ou compile dist/studio.html.")
    http = ThreadingHTTPServer(("127.0.0.1", port), Studio)
    http.host = "127.0.0.1:" + str(http.server_port)
    http.url = "http://" + http.host
    http.token = secrets.token_urlsafe(32)
    http.html = html
    http.trainer = Trainer(store)
    return http


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    packaged = (HERE / "Travessia-Studio.html").is_file()
    parser.add_argument("--studio", type=Path, default=HERE / "Travessia-Studio.html" if packaged else ROOT / "dist/studio.html")
    parser.add_argument("--store", type=Path, default=HERE / "Rodadas" if packaged else ROOT / "dist/rodadas")
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    with server(args.studio, args.store, args.port) as http:
        print(http.url, flush=True)
        if not args.no_browser:
            webbrowser.open(http.url)
        try:
            http.serve_forever()
        except KeyboardInterrupt:
            pass
