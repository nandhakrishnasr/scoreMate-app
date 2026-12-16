#!/usr/bin/env python3
"""Local drag-and-drop web tool to convert KDM cricket-scorer-db directly to ScoreMate JSON.

Run:
    python tools/kdm_converter_server.py

Then open http://localhost:5174/ in your browser, drop `cricket-scorer-db`
(or `full_database_export.json`), enter your DB key, and immediately download
`scoremate-import-backup.json`.
"""

from __future__ import annotations

import base64
import json
import os
import re
import secrets
import sys
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

# Import ScoreMate's existing KDM converter from the same tools/ directory
TOOLS_DIR = Path(__file__).resolve().parent
if str(TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLS_DIR))

from convert_kdm_backup import convert as convert_kdm_to_scoremate  # noqa: E402

EXCLUDED_TABLES = {"Migrations", "room_master_table", "sqlite_sequence", "android_metadata"}
HOST = "127.0.0.1"
PORT = int(os.environ.get("KDM_CONVERTER_PORT", "5179"))


def _row_to_json_safe(row: Any) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key in row.keys():
        val = row[key]
        if isinstance(val, (bytes, bytearray)):
            val = base64.b64encode(bytes(val)).decode("ascii")
        out[key] = val
    return out


def extract_sqlcipher_db_file(db_path: str, key: str) -> dict[str, list[dict[str, Any]]]:
    try:
        from sqlcipher3 import dbapi2 as sqlcipher
    except ImportError as exc:
        raise RuntimeError(
            "Python package 'sqlcipher3' is not installed. Run: pip install sqlcipher3"
        ) from exc

    if not key.strip():
        raise ValueError("Database passphrase / owner key is required to unlock cricket-scorer-db.")

    safe_key = key.strip().replace("'", "''")

    con = sqlcipher.connect(db_path)
    con.row_factory = sqlcipher.Row
    cur = con.cursor()
    cur.execute(f"PRAGMA key = '{safe_key}'")

    unlocked = False
    for compat in (4, 3, 2, 1):
        try:
            cur.execute(f"PRAGMA cipher_compatibility = {compat}")
            cur.execute("SELECT count(*) FROM sqlite_master")
            unlocked = True
            break
        except Exception:
            continue

    if not unlocked:
        con.close()
        raise ValueError(
            "Could not unlock database with that key. Double-check your owner key / passphrase."
        )

    cur.execute("SELECT name FROM sqlite_master WHERE type='table'")
    tables = [
        r[0]
        for r in cur.fetchall()
        if r[0] not in EXCLUDED_TABLES and not r[0].startswith("sqlite_")
    ]

    data: dict[str, list[dict[str, Any]]] = {}
    for table in tables:
        cur.execute(f'SELECT * FROM "{table}"')
        data[table] = [_row_to_json_safe(r) for r in cur.fetchall()]

    con.close()
    return data


def convert_uploaded_file(file_path: str, key: str) -> dict[str, Any]:
    with open(file_path, "rb") as f:
        head = f.read(64)
    if head.lstrip().startswith(b"{"):
        with open(file_path, "r", encoding="utf-8") as f:
            database = json.load(f)
    else:
        database = extract_sqlcipher_db_file(file_path, key)
    return convert_kdm_to_scoremate(database)


HTML_PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ScoreMate · KDM DB Converter</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=DM+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      --cream: #F6F1E7;
      --paper: #FFFDF8;
      --navy: #0F1B2D;
      --muted: #5B6478;
      --line: #E7DFCD;
      --seam: #D1273B;
      --ochre: #D9B26A;
      --ochre-ink: #3A2E12;
      --win: #2E7D4F;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: var(--cream);
      color: var(--navy);
      font-family: 'DM Sans', system-ui, sans-serif;
      display: flex;
      justify-content: center;
      padding: 28px 16px;
    }
    .wrap {
      width: 100%;
      max-width: 520px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .hero {
      background: var(--navy);
      color: var(--cream);
      border-radius: 26px;
      padding: 22px;
    }
    .kicker {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 1.2px;
      text-transform: uppercase;
      color: var(--ochre);
    }
    h1 {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 38px;
      line-height: 1;
      margin: 6px 0 8px;
      letter-spacing: 0.3px;
    }
    .hero p {
      margin: 0;
      font-size: 13px;
      color: #8FA0BA;
      line-height: 1.45;
    }
    .card {
      background: var(--paper);
      border: 1px solid var(--line);
      border-radius: 24px;
      padding: 18px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    label {
      display: block;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 1px;
      text-transform: uppercase;
      color: var(--muted);
      margin-bottom: 6px;
    }
    input[type="password"], input[type="text"] {
      width: 100%;
      height: 46px;
      border-radius: 14px;
      border: 1px solid var(--line);
      background: var(--cream);
      color: var(--navy);
      padding: 0 14px;
      font-family: inherit;
      font-size: 14px;
      font-weight: 600;
    }
    .dropzone {
      border: 2px dashed var(--seam);
      border-radius: 20px;
      background: var(--cream);
      padding: 28px 18px;
      text-align: center;
      cursor: pointer;
      transition: background 150ms ease;
    }
    .dropzone.drag {
      background: #EFE6D2;
    }
    .dropzone strong {
      display: block;
      font-size: 16px;
      margin-bottom: 4px;
    }
    .dropzone span {
      font-size: 12px;
      color: var(--muted);
    }
    .btn {
      height: 50px;
      border: 0;
      border-radius: 999px;
      background: var(--seam);
      color: #FFFFFF;
      font-family: inherit;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
    }
    .btn:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .status {
      border-radius: 16px;
      padding: 12px 14px;
      font-size: 13px;
      font-weight: 600;
      display: none;
    }
    .status.ok {
      display: block;
      background: var(--ochre);
      color: var(--ochre-ink);
    }
    .status.err {
      display: block;
      border: 1.5px solid var(--seam);
      color: var(--seam);
      background: var(--paper);
    }
    .preview {
      display: none;
      flex-direction: column;
      gap: 8px;
    }
    .preview.show { display: flex; }
    .match-row {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 0;
      border-bottom: 1px solid var(--line);
      font-size: 13px;
    }
    .match-row:last-child { border-bottom: 0; }
    .match-date {
      color: var(--muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hero">
      <div class="kicker">ScoreMate Utility</div>
      <h1>KDM DB → ScoreMate JSON</h1>
      <p>Drop your <code>cricket-scorer-db</code> file (or <code>full_database_export.json</code>) to decrypt and download a ready-to-import ScoreMate backup instantly.</p>
    </div>

    <div class="card">
      <div>
        <label for="dbKey">Database Owner Key (saved for this browser session only)</label>
        <input id="dbKey" type="password" placeholder="Enter your SQLCipher owner key" autocomplete="off" />
      </div>

      <div id="dropzone" class="dropzone" tabindex="0" role="button">
        <strong id="fileLabel">Drop cricket-scorer-db here or click to browse</strong>
        <span>Accepts SQLCipher cricket-scorer-db or full_database_export.json</span>
        <input id="fileInput" type="file" hidden />
      </div>

      <button id="convertBtn" class="btn" type="button" disabled>Convert &amp; Download JSON</button>

      <div id="status" class="status" role="status"></div>

      <div id="preview" class="preview">
        <label style="margin:0">Latest Converted Matches</label>
        <div id="matchList"></div>
      </div>
    </div>
  </div>

  <script nonce="__CSP_NONCE__">
    const keyInput = document.getElementById('dbKey');
    const dropzone = document.getElementById('dropzone');
    const fileInput = document.getElementById('fileInput');
    const fileLabel = document.getElementById('fileLabel');
    const convertBtn = document.getElementById('convertBtn');
    const statusBox = document.getElementById('status');
    const previewBox = document.getElementById('preview');
    const matchList = document.getElementById('matchList');

    const SAVED_KEY = 'scoremate_kdm_db_key';
    try {
      localStorage.removeItem(SAVED_KEY);
    } catch {}
    try {
      const saved = sessionStorage.getItem(SAVED_KEY);
      if (saved) keyInput.value = saved;
    } catch {}

    keyInput.addEventListener('input', () => {
      try {
        const trimmed = keyInput.value.trim();
        if (trimmed) {
          sessionStorage.setItem(SAVED_KEY, trimmed);
        } else {
          sessionStorage.removeItem(SAVED_KEY);
        }
      } catch {}
    });

    let selectedFile = null;

    function setFile(file) {
      if (!file) return;
      selectedFile = file;
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      fileLabel.textContent = `${file.name} (${mb} MB)`;
      convertBtn.disabled = false;
      statusBox.className = 'status';
      previewBox.classList.remove('show');
    }

    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
    });
    fileInput.addEventListener('change', () => setFile(fileInput.files[0]));

    dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('drag'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('drag');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        setFile(e.dataTransfer.files[0]);
      }
    });

    convertBtn.addEventListener('click', async () => {
      if (!selectedFile) return;
      const key = keyInput.value.trim();
      convertBtn.disabled = true;
      convertBtn.textContent = 'Converting…';
      statusBox.className = 'status';
      previewBox.classList.remove('show');

      try {
        const headers = { 'Content-Type': 'application/octet-stream' };
        if (key) {
          if (/^[\\x00-\\x7F]*$/.test(key)) {
            headers['X-KDM-Key'] = key;
          } else {
            const bytes = new TextEncoder().encode(key);
            let binary = '';
            for (const b of bytes) binary += String.fromCharCode(b);
            headers['X-KDM-Key-B64'] = btoa(binary);
          }
        }
        const res = await fetch('/api/convert', {
          method: 'POST',
          headers,
          body: selectedFile,
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({ error: res.statusText }));
          throw new Error(errData.error || 'Conversion failed.');
        }

        const payload = await res.json();
        const completed = Array.isArray(payload?.completed) ? payload.completed : [];

        // Trigger immediate download
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'scoremate-import-backup.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);

        statusBox.textContent = `Downloaded scoremate-import-backup.json (${completed.length} completed matches).`;
        statusBox.className = 'status ok';

        matchList.replaceChildren();
        for (const m of completed.slice(0, 5)) {
          const row = document.createElement('div');
          row.className = 'match-row';

          const summary = document.createElement('span');
          const title = document.createElement('strong');
          const teamOne = m?.teamOne == null ? '' : String(m.teamOne);
          const teamTwo = m?.teamTwo == null ? '' : String(m.teamTwo);
          title.textContent = `${teamOne} vs ${teamTwo}`;
          summary.appendChild(title);

          const resultText = m?.result?.margin || m?.result?.winner || '';
          const resultSpan = document.createElement('span');
          resultSpan.textContent = ` · ${String(resultText)}`;
          summary.appendChild(resultSpan);

          const dateSpan = document.createElement('span');
          dateSpan.className = 'match-date';
          dateSpan.textContent = m?.savedAt == null ? '' : String(m.savedAt).slice(0, 10);

          row.appendChild(summary);
          row.appendChild(dateSpan);
          matchList.appendChild(row);
        }
        previewBox.classList.add('show');
      } catch (err) {
        statusBox.textContent = err instanceof Error ? err.message : String(err);
        statusBox.className = 'status err';
      } finally {
        convertBtn.disabled = false;
        convertBtn.textContent = 'Convert & Download JSON';
      }
    });
  </script>
</body>
</html>
"""


def _redact_query_strings(message: str) -> str:
    redacted = re.sub(
        r'("?[A-Z]+\s+/[^\s"?]*)\?[^"]*?(?=\s+HTTP/\d(?:\.\d)?"|")',
        r"\1",
        message,
    )
    return re.sub(r"(/[^\s\"'?]*)\?[^\s\"']*", r"\1", redacted)


class ConverterHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        message = _redact_query_strings(format % args)
        sys.stderr.write(f"[kdm-converter] {message}\n")

    def _send_json(self, status_code: int, payload: dict[str, Any]) -> None:
        encoded = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path in ("/", "/index.html"):
            nonce = secrets.token_urlsafe(16)
            body = HTML_PAGE.replace("__CSP_NONCE__", nonce).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header(
                "Content-Security-Policy",
                (
                    "default-src 'self'; "
                    f"script-src 'nonce-{nonce}'; "
                    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
                    "font-src 'self' https://fonts.gstatic.com; "
                    "img-src 'self' data:; "
                    "connect-src 'self'; "
                    "object-src 'none'; "
                    "base-uri 'none'; "
                    "frame-ancestors 'none'"
                ),
            )
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(body)
            return
        self._send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path != "/api/convert":
            self._send_json(404, {"error": "Not found"})
            return

        params = parse_qs(parsed.query, keep_blank_values=True)
        if "key" in params:
            self._send_json(
                400,
                {
                    "error": (
                        "Passing the database key in the query string is not allowed. "
                        "Send it in the X-KDM-Key request header instead."
                    )
                },
            )
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0:
                self._send_json(400, {"error": "Uploaded file is empty."})
                return

            key_b64 = self.headers.get("X-KDM-Key-B64", "").strip()
            if key_b64:
                try:
                    key = base64.b64decode(key_b64, validate=True).decode("utf-8")
                except Exception:
                    self._send_json(400, {"error": "Invalid X-KDM-Key-B64 header."})
                    return
            else:
                key = self.headers.get("X-KDM-Key", "")

            with tempfile.TemporaryDirectory() as tmp:
                upload_path = os.path.join(tmp, "upload.bin")
                remaining = length
                with open(upload_path, "wb") as out_f:
                    while remaining > 0:
                        chunk = self.rfile.read(min(1024 * 1024, remaining))
                        if not chunk:
                            break
                        out_f.write(chunk)
                        remaining -= len(chunk)

                result = convert_uploaded_file(upload_path, key)
            self._send_json(200, result)
        except Exception as exc:
            self._send_json(400, {"error": str(exc)})


def main() -> None:
    server = ThreadingHTTPServer((HOST, PORT), ConverterHandler)
    print(f"ScoreMate KDM DB Converter running at http://localhost:{PORT}/", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
