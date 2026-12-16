"""Regression tests for tools/kdm_converter_server.py."""

from __future__ import annotations

import base64
import json
import os
import socket
import subprocess
import sys
import threading
import time
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest import mock
from urllib.error import HTTPError
from urllib.request import Request, urlopen

REPO_ROOT = Path(__file__).resolve().parent.parent
SERVER_SCRIPT = REPO_ROOT / "tools" / "kdm_converter_server.py"
TOOLS_DIR = REPO_ROOT / "tools"

if str(TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLS_DIR))

import kdm_converter_server  # noqa: E402


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _wait_for_server(port: int, timeout: float = 5.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.2):
                return
        except OSError:
            time.sleep(0.05)
    raise TimeoutError(f"kdm_converter_server did not start on port {port} within {timeout}s")


def _http_request(
    url: str,
    *,
    method: str = "GET",
    data: bytes | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, bytes]:
    req = Request(url, data=data, headers=headers or {}, method=method)
    try:
        with urlopen(req, timeout=5) as resp:
            return resp.status, resp.read()
    except HTTPError as err:
        return err.code, err.read()


class RedactQueryStringsUnitTests(unittest.TestCase):
    def test_strips_query_from_http_request_line(self) -> None:
        line = '"POST /api/convert?key=INERT_TEST_PASSPHRASE_MARKER HTTP/1.1" 400 -'
        self.assertEqual(
            kdm_converter_server._redact_query_strings(line),
            '"POST /api/convert HTTP/1.1" 400 -',
        )

    def test_strips_query_with_spaces_in_malformed_request_line(self) -> None:
        line = '"POST /api/convert?key=secret with spaces HTTP/1.1" 400 -'
        self.assertEqual(
            kdm_converter_server._redact_query_strings(line),
            '"POST /api/convert HTTP/1.1" 400 -',
        )

    def test_preserves_normal_prose_question_marks(self) -> None:
        msg = "Are you sure? Everything looks fine."
        self.assertEqual(kdm_converter_server._redact_query_strings(msg), msg)


class HeaderPassingInProcessTests(unittest.TestCase):
    def setUp(self) -> None:
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), kdm_converter_server.ConverterHandler)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)

    def test_passes_x_kdm_key_and_x_kdm_key_b64_to_converter(self) -> None:
        captured_keys: list[str] = []

        def fake_convert(_path: str, key: str) -> dict[str, object]:
            captured_keys.append(key)
            return {"active": None, "completed": []}

        with mock.patch.object(kdm_converter_server, "convert_uploaded_file", side_effect=fake_convert):
            status1, _ = _http_request(
                f"http://127.0.0.1:{self.port}/api/convert",
                method="POST",
                data=b"SQLite format 3\x00",
                headers={
                    "Content-Type": "application/octet-stream",
                    "X-KDM-Key": "INERT_ASCII_KEY",
                },
            )
            self.assertEqual(status1, 200)

            unicode_key = "pässwörd-🏏"
            b64_key = base64.b64encode(unicode_key.encode("utf-8")).decode("ascii")
            status2, _ = _http_request(
                f"http://127.0.0.1:{self.port}/api/convert",
                method="POST",
                data=b"SQLite format 3\x00",
                headers={
                    "Content-Type": "application/octet-stream",
                    "X-KDM-Key-B64": b64_key,
                },
            )
            self.assertEqual(status2, 200)

        self.assertEqual(captured_keys, ["INERT_ASCII_KEY", unicode_key])


class KdmConverterServerSubprocessTests(unittest.TestCase):
    def test_header_transport_query_rejection_and_log_redaction(self) -> None:
        marker = "INERT_TEST_PASSPHRASE_MARKER_94821"
        port = _find_free_port()
        env = os.environ.copy()
        env["KDM_CONVERTER_PORT"] = str(port)

        proc = subprocess.Popen(
            [sys.executable, str(SERVER_SCRIPT)],
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        try:
            _wait_for_server(port)
            base_url = f"http://127.0.0.1:{port}"

            # 1. GET / serves UI without query-string key transport or localStorage persistence
            status, body = _http_request(f"{base_url}/")
            html = body.decode("utf-8")
            self.assertEqual(status, 200)
            self.assertNotIn("/api/convert?key=", html)
            self.assertNotIn("localStorage.setItem(SAVED_KEY", html)
            self.assertNotIn("scoremate_kdm_db_key", html)
            self.assertIn("X-KDM-Key", html)

            # 2. POST /api/convert?key=... is rejected with HTTP 400
            status, body = _http_request(
                f"{base_url}/api/convert?key={marker}",
                method="POST",
                data=b'{"Matches": []}',
                headers={"Content-Type": "application/octet-stream"},
            )
            self.assertEqual(status, 400)
            err_payload = json.loads(body.decode("utf-8"))
            self.assertIn("X-KDM-Key", err_payload.get("error", ""))

            # 3. POST /api/convert?key= (blank value) is also rejected with HTTP 400
            status, _ = _http_request(
                f"{base_url}/api/convert?key=",
                method="POST",
                data=b'{"Matches": []}',
                headers={"Content-Type": "application/octet-stream"},
            )
            self.assertEqual(status, 400)

            # 4. POST /api/convert with X-KDM-Key header succeeds
            status, body = _http_request(
                f"{base_url}/api/convert",
                method="POST",
                data=b'{"Matches": []}',
                headers={
                    "Content-Type": "application/octet-stream",
                    "X-KDM-Key": marker,
                },
            )
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(body.decode("utf-8")), {"active": None, "completed": []})

            # 5. POST /api/convert with no key header succeeds for JSON exports
            status, body = _http_request(
                f"{base_url}/api/convert",
                method="POST",
                data=b'{"Matches": []}',
                headers={"Content-Type": "application/octet-stream"},
            )
            self.assertEqual(status, 200)
            self.assertEqual(json.loads(body.decode("utf-8")), {"active": None, "completed": []})

            # 6. POST /api/convert with invalid X-KDM-Key-B64 returns HTTP 400
            status, body = _http_request(
                f"{base_url}/api/convert",
                method="POST",
                data=b'{"Matches": []}',
                headers={
                    "Content-Type": "application/octet-stream",
                    "X-KDM-Key-B64": "!!!not-base64!!!",
                },
            )
            self.assertEqual(status, 400)
            self.assertIn("X-KDM-Key-B64", json.loads(body.decode("utf-8")).get("error", ""))
        finally:
            proc.terminate()
            try:
                _stdout, stderr = proc.communicate(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                _stdout, stderr = proc.communicate(timeout=5)

        self.assertNotIn(marker, stderr)
        self.assertIn('[kdm-converter] "POST /api/convert HTTP/1.1" 400', stderr)
        self.assertIn('[kdm-converter] "POST /api/convert HTTP/1.1" 200', stderr)


if __name__ == "__main__":
    unittest.main()
