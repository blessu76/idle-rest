"""sw.js guards (pure text checks — no JS runtime): same-origin only, cache only ok responses, CORE files exist."""
import re
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SW = (REPO / "sw.js").read_text(encoding="utf-8")


class ServiceWorker(unittest.TestCase):
    def test_cache_name_defined(self):
        self.assertRegex(SW, r"const CACHE = 'idle-v\d+';")

    def test_cross_origin_requests_are_left_to_the_browser(self):
        guard = "if (new URL(req.url).origin !== self.location.origin) return;"
        self.assertIn(guard, SW)
        self.assertLess(SW.index(guard), SW.index("respondWith"))

    def test_only_ok_responses_are_cached(self):
        puts = [m.start() for m in re.finditer(r"c\.put\(", SW)]
        self.assertEqual(len(puts), 2)  # html branch + asset branch
        for i in puts:
            self.assertIn("if (res.ok)", SW[max(0, i - 200):i])

    def test_offline_html_fallback_order(self):
        # 요청 자체 → 언어 홈 → 루트 index.html 순서 (루트로 바로 대체하지 않는다)
        self.assertIn("offlineFallback(req)", SW)
        body = SW[SW.index("function offlineFallback"):]
        body = body[:body.index("\n}\n")]
        req_at = body.index("const keys = [req]")
        lang_at = body.index("`/${lang}/index.html`")
        root_at = body.index("keys.push('/index.html')")
        self.assertLess(req_at, lang_at)
        self.assertLess(lang_at, root_at)
        # the old direct root fallback must be gone from the HTML branch
        self.assertNotIn(".catch(() => caches.match(req).then((r) => r || caches.match('/index.html')))", SW)

    def test_lang_list_matches_site_language_folders(self):
        m = re.search(r"const LANGS = \[(.*?)\];", SW)
        self.assertIsNotNone(m)
        langs = re.findall(r"'([a-z]+)'", m.group(1))
        folders = sorted(
            p.name for p in REPO.iterdir()
            if p.is_dir() and re.fullmatch(r"[a-z]{2}", p.name) and (p / "index.html").is_file()
        )
        self.assertEqual(sorted(langs), folders)
        self.assertEqual(len(langs), 12)

    def test_core_files_exist(self):
        core = re.search(r"const CORE = \[(.*?)\];", SW, re.S).group(1)
        paths = re.findall(r"'(/[^']*)'", core)
        self.assertTrue(paths)
        for p in paths:
            f = REPO / (p.lstrip("/") or "index.html")
            self.assertTrue(f.is_file(), p)


if __name__ == "__main__":
    unittest.main()
