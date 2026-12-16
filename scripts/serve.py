#!/usr/bin/env python3

import argparse
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8099
WEB_ROOT = Path(__file__).resolve().parent.parent / "web"


def valid_port(value: str) -> int:
    port = int(value)
    if not 1 <= port <= 65535:
        raise argparse.ArgumentTypeError("port must be between 1 and 65535")
    return port


def main() -> None:
    parser = argparse.ArgumentParser(description="Serve the static web client on loopback.")
    parser.add_argument("port", nargs="?", type=valid_port, default=DEFAULT_PORT)
    parser.add_argument(
        "--host",
        default=DEFAULT_HOST,
        help="bind address (default: 127.0.0.1; use 0.0.0.0 for LAN access)",
    )
    args = parser.parse_args()

    os.chdir(WEB_ROOT)
    handler = partial(SimpleHTTPRequestHandler, directory=str(WEB_ROOT))
    server = ThreadingHTTPServer((args.host, args.port), handler)

    print(f"Serving {WEB_ROOT}")
    display_host = "127.0.0.1" if args.host == "0.0.0.0" else args.host
    print(f"Open http://{display_host}:{args.port}/")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
