"""Regression tests for tools/kdm_converter_server.py security, header auth, and log redaction."""

from __future__ import annotations

import base64
import json
import os
import socket
import subprocess
import sys
import tempfile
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
from kdm_converter_server import ConverterHandler  # noqa: E402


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


class KdmConverterServerSecurityTest(unittest.TestCase):
    server: ThreadingHTTPServer
    thread: threading.Thread
    base_url: str

    @classmethod
    def setUpClass(cls) -> None:
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), ConverterHandler)
        port = cls.server.server_address[1]
        cls.base_url = f"http://127.0.0.1:{port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=5)

    def test_root_sets_defensive_headers_and_nonce_csp(self) -> None:
        with urlopen(f"{self.base_url}/") as resp:
            self.assertEqual(resp.status, 200)
            self.assertEqual(resp.headers.get("X-Content-Type-Options"), "nosniff")
            csp = resp.headers.get("Content-Security-Policy", "")
            self.assertIn("object-src 'none'", csp)
            self.assertIn("base-uri 'none'", csp)
            self.assertIn("frame-ancestors 'none'", csp)
            self.assertIn("script-src 'nonce-", csp)
            self.assertNotIn("script-src 'unsafe-inline'", csp)
            body = resp.read().decode("utf-8")
            self.assertNotIn("__CSP_NONCE__", body)
            self.assertNotIn("matchList.innerHTML", body)

    def test_match_preview_renders_untrusted_html_as_plain_text(self) -> None:
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            self.skipTest("playwright is not installed")

        payload = {
            "Teams": [
                {"documentId": "t1", "name": '<span data-xss-marker="scoremate">TeamA</span>', "isDeleted": 0},
                {"documentId": "t2", "name": '<img src=x onerror="window.__xss=1">TeamB', "isDeleted": 0},
            ],
            "Matches": [
                {
                    "documentId": "m1",
                    "teamOneId": "t1",
                    "teamTwoId": "t2",
                    "isFinished": 1,
                    "isDeleted": 0,
                    "whoWon": "t1",
                    "resultDescription": '<b data-xss-marker="margin">Won by 5 runs</b>',
                    "updatedDate": '<i data-xss-marker="date">2026-04-01</i>',
                },
            ],
            "Innings": [
                {
                    "documentId": "i1",
                    "matchId": "m1",
                    "battingTeamId": "t1",
                    "runs": 50,
                    "overs": 5,
                    "createdDate": "2026-04-01T10:00:00Z",
                    "isDeleted": 0,
                },
            ],
            "Players": [],
            "BattingStats": [],
            "BowlingStats": [],
            "Wickets": [],
            "PlayerIdAndStatIds": [],
        }

        with tempfile.TemporaryDirectory() as tmpdir:
            input_json = Path(tmpdir) / "kdm_xss_export.json"
            input_json.write_text(json.dumps(payload), encoding="utf-8")

            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                context = browser.new_context(accept_downloads=True)
                page = context.new_page()

                page_errors: list[str] = []
                csp_errors: list[str] = []
                page.on("pageerror", lambda err: page_errors.append(str(err)))
                page.on(
                    "console",
                    lambda msg: csp_errors.append(msg.text)
                    if "Content Security Policy" in msg.text
                    else None,
                )

                page.goto(f"{self.base_url}/", wait_until="domcontentloaded")

                # Verify DB key is stored in sessionStorage and not localStorage.
                page.fill("#dbKey", "test-owner-key")
                storage_state = page.evaluate(
                    """() => ({
                        local: localStorage.getItem('scoremate_kdm_db_key'),
                        session: sessionStorage.getItem('scoremate_kdm_db_key'),
                    })"""
                )
                self.assertIsNone(storage_state["local"])
                self.assertEqual(storage_state["session"], "test-owner-key")

                page.set_input_files("#fileInput", str(input_json))
                page.click("#convertBtn")
                page.wait_for_selector("#preview.show", timeout=10000)

                injected_count = page.locator('#matchList span[data-xss-marker="scoremate"]').count()
                injected_img = page.locator("#matchList img").count()
                injected_margin = page.locator('#matchList b[data-xss-marker="margin"]').count()
                injected_date = page.locator('#matchList i[data-xss-marker="date"]').count()

                self.assertEqual(injected_count, 0)
                self.assertEqual(injected_img, 0)
                self.assertEqual(injected_margin, 0)
                self.assertEqual(injected_date, 0)
                self.assertIsNone(page.evaluate("() => window.__xss ?? null"))

                match_text = page.locator("#matchList").inner_text()
                self.assertIn('<span data-xss-marker="scoremate">TeamA</span>', match_text)
                self.assertIn("TeamA", match_text)
                self.assertIn('<img src=x onerror="window.__xss=1">TeamB', match_text)
                self.assertIn('<b data-xss-marker="margin">Won by 5 runs</b>', match_text)
                self.assertNotIn("undefined", match_text)

                self.assertEqual(page_errors, [])
                self.assertEqual(csp_errors, [])

                # Also verify missing/null match fields do not throw or render "undefined".
                page.route(
                    "**/api/convert*",
                    lambda route: route.fulfill(
                        status=200,
                        content_type="application/json",
                        body=json.dumps(
                            {
                                "active": None,
                                "completed": [
                                    {"teamOne": None, "teamTwo": None, "result": None, "savedAt": None},
                                ],
                            }
                        ),
                    ),
                )
                page.click("#convertBtn")
                page.wait_for_selector("#preview.show", timeout=10000)
                null_text = page.locator("#matchList").inner_text()
                self.assertNotIn("undefined", null_text)
                self.assertNotIn("null", null_text)
                self.assertEqual(page_errors, [])

                context.close()
                browser.close()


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
            self.assertIn("localStorage.removeItem(SAVED_KEY)", html)
            self.assertIn("sessionStorage.setItem(SAVED_KEY", html)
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
