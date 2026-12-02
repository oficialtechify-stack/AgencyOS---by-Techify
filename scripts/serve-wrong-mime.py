#!/usr/bin/env python3
"""Serve a directory with .wasm served as text/plain (WRONG MIME).

Fase 0b / §7(j) do plano PhotoGency: prova que o PhotoCraft mostra a tela
de erro quando o wasm vem com MIME errado (o navegador recusa compilar
WebAssembly servido como text/plain).

Uso:
    python3 scripts/serve-wrong-mime.py [PORT] [DIRECTORY]
    # defaults: porta 8322, diretório atual

Depois abrir http://127.0.0.1:8322/ no navegador e conferir a tela de erro
(com o botão de tentar de novo e os links ?webgl / ?cpu).
"""

import functools
import http.server
import sys


class WrongMimeHandler(http.server.SimpleHTTPRequestHandler):
    def guess_type(self, path):
        if path.endswith(".wasm"):
            return "text/plain"
        return super().guess_type(path)

    def log_message(self, fmt, *args):  # log enxuto, só método + caminho + status
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8322
    directory = sys.argv[2] if len(sys.argv) > 2 else "."
    handler = functools.partial(WrongMimeHandler, directory=directory)
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as httpd:
        print(f"Serving {directory} on http://127.0.0.1:{port}/ (.wasm as text/plain)")
        httpd.serve_forever()
