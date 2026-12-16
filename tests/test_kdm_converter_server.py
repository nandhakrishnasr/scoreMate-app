"""Regression tests for tools/kdm_converter_server.py DOM XSS prevention and security headers."""

from __future__ import annotations

import json
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.request import urlopen

REPO_ROOT = Path(__file__).resolve().parent.parent
TOOLS_DIR = REPO_ROOT / "tools"
if str(TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLS_DIR))

from kdm_converter_server import ConverterHandler  # noqa: E402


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


if __name__ == "__main__":
    unittest.main()
