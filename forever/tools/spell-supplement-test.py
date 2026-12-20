import json
from pathlib import Path
import runpy
import tempfile
import unittest

supplement = runpy.run_path(str(Path(__file__).with_name("spell-supplement.py")))
missing_models = supplement["missing_models"]


class SupplementAudits(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.base = {"build": {"version": "1.2.3"}, "files": {"model:id:7": {}}}

    def report(self, name, files, version="1.2.3"):
        path = self.root / name
        path.write_text(json.dumps({
            "summary": {"build": version},
            "files": {key: {"status": status} for key, status in files.items()},
        }))
        return path

    def test_cli_retains_each_audit(self):
        required = ["--install", "game", "--library", "lib", "--wow-definitions", "definitions",
                    "--pack", "base", "--output", "fresh"]
        for names in (["first"], ["first", "second"]):
            flags = [arg for name in names for arg in ("--audit", name)]
            args = supplement["parse_args"](required + flags)
            self.assertEqual(args.audit, [Path(name) for name in names])

    def test_single_report_only_requests_missing_models(self):
        first = self.report("first", {7: "mesh", 11: "missing", 8: "missing texture", 9: "unsupported mesh"})
        self.assertEqual(missing_models([first], self.base), [11])

    def test_additional_reports_extend_the_queue_once_in_numeric_order(self):
        first = self.report("first", {11: "missing", 5: "missing"})
        second = self.report("second", {5: "missing", 2: "missing", 19: "missing"})
        for reports in ([first, second], [second, first, second]):
            self.assertEqual(missing_models(reports, self.base), [2, 5, 11, 19])

    def test_even_an_empty_report_must_match_the_build(self):
        first = self.report("first", {11: "missing"})
        wrong = self.report("wrong", {}, "1.2.4")
        for reports in ([first, wrong], [wrong, first]):
            with self.assertRaisesRegex(ValueError, "wrong"):
                missing_models(reports, self.base)

    def test_reject_invalid_or_already_present_models_in_later_report(self):
        first = self.report("first", {11: "missing"})
        for key in (0, -1, 0xffffffff, 7, "invalid"):
            with self.subTest(key=key), self.assertRaises(ValueError):
                missing_models([first, self.report("second", {key: "missing"})], self.base)


if __name__ == "__main__":
    unittest.main()
