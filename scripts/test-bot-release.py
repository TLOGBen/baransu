import runpy
import tempfile
import unittest
import zipfile
from pathlib import Path

gate = runpy.run_path(str(Path(__file__).with_name("check-bot-release.py")))


class ReleaseTest(unittest.TestCase):
    def test_isolated_upgrade(self):
        decide = gate["decision"]
        self.assertEqual(decide("1.10.0", "1.9.9"), "behind")
        self.assertEqual(decide("1.10.0", "1.10.0"), "same")
        self.assertEqual(decide("1.9.9", "1.10.0"), "ahead")
        self.assertEqual(decide("1.10.0-rc.1", "1.9.9"), "non-release")
        self.assertEqual(decide("1.10.0", ""), "not-checked")
        with self.assertRaises(ValueError):
            decide("1.10.0", "invalid")

    def test_package(self):
        source = gate["ROOT"] / "dist/baransu-bot.zip"
        with zipfile.ZipFile(source) as archive:
            version = gate["json"].loads(archive.read("plugin.json"))["version"]
            inspect = gate["inspect_package"]
            self.assertTrue(inspect(source, version)["guides"])
            with self.assertRaises(ValueError):
                inspect(source, version + "-other")
            with tempfile.TemporaryDirectory() as tmp:
                bad = Path(tmp) / "broken.zip"
                with zipfile.ZipFile(bad, "w") as out:
                    for name in archive.namelist():
                        out.writestr(name, b"" if name.endswith("/guide.md") else archive.read(name))
                with self.assertRaises(ValueError):
                    inspect(bad, version)


if __name__ == "__main__":
    unittest.main()
