"""Packager tests and an optional Lua 5.1 mock of the live client API."""
import json
from pathlib import Path
import tempfile
import unittest

from forever_display_addon import NAME, SOURCE, npc_entries, stage

try:
    from lupa.lua51 import LuaRuntime
except ImportError:
    LuaRuntime = None


class PackagerTest(unittest.TestCase):
    def test_numeric_entries_only(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            path = base / "private.json"
            path.write_text(json.dumps({
                "gameVersion": "forever", "report": {"code": "private"},
                "actors": [
                    {"type": "Player", "name": "private", "id": 8, "gameID": 187},
                    {"type": "NPC", "id": 9, "gameID": 250079, "name": "private"},
                    {"type": "NPC", "id": 10, "gameID": 250079},
                    {"type": "NPC", "gameID": 10184},
                    {"type": "NPC", "gameID": True},
                    {"type": "NPC", "gameID": 1.5},
                    {"type": "NPC", "gameID": "1}; injected()"},
                    {"type": "NPC", "gameID": -1},
                    {"type": "NPC", "gameID": 0},
                    {"type": "NPC", "gameID": 1000000},
                ],
            }), encoding="utf-8")
            folder, count = stage([path, path], base)
            self.assertEqual(count, 2)
            self.assertEqual((folder / "Extra.lua").read_text(),
                             "local _, addon = ...\naddon.extra = {\n    10184, 250079,\n}\n")
            self.assertEqual({p.name for p in folder.iterdir()},
                             {NAME + ".toc", "Targets.lua", "Extra.lua", "Collect.lua"})
            _, count = stage([], base)
            self.assertEqual(count, 0)
            self.assertNotIn("250079", (folder / "Extra.lua").read_text())

    def test_queue_is_numeric_and_rejects_bad_input_before_writing(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            path = base / "queue.json"
            path.write_text("[256481, 123, 123]")
            folder, count = stage([], base, [path, path])
            self.assertEqual(count, 2)
            original = (folder / "Extra.lua").read_text()
            self.assertIn("123, 256481,", original)
            for value in (True, 1.5, 0, -5, 1000000, "private", {}):
                path.write_text(json.dumps([value]))
                with self.assertRaises(ValueError):
                    stage([], base, [path])
            self.assertEqual((folder / "Extra.lua").read_text(), original)

    def test_wrong_version_and_invalid_actor_list(self):
        for raw in [{"gameVersion": "vanilla", "actors": []},
                    {"gameVersion": "sod", "actors": []},
                    {"gameVersion": "forever", "actors": "invalid"}, {}, []]:
            with self.assertRaises(ValueError):
                npc_entries(raw)


@unittest.skipIf(LuaRuntime is None, "Install lupa to exercise the Lua 5.1 addon")
class AddonTest(unittest.TestCase):
    def setUp(self):
        self.lua = LuaRuntime()
        self.lua.execute("""
            addon = {}
            interface = 16001
            function issecretvalue(value) return value == 106 end
            function GetBuildInfo() return "1.60.1", "71346", nil, interface end
            function InCombatLockdown() return combat end
            function noop() end
            C_Timer = { After = function(delay, cb) assert(delay > 0) timer = cb end }
            function tick() local run = timer timer = nil run() end
            calls = {}
            model = {
                SetSize = noop, Hide = noop, SetUnit = noop,
                SetDisplayInfo = function(self, id) if not stuck then self.id = id end end,
                GetDisplayInfo = function(self) return self.id end,
                SetCreature = function(self, entry)
                    calls[entry] = (calls[entry] or 0) + 1
                    if entry == 2 and calls[entry] > 1 then self.id = 102 end
                    if entry == 3 then self.id = 103 end
                    if entry == 4 then error("not available") end
                    if entry == 5 then self.id = 105 end
                    if entry == 6 then self.id = 106 end
                end,
                ClearModel = function(self) self.id = nil end,
            }
            frame = {
                RegisterEvent = noop, UnregisterEvent = noop,
                SetScript = function(self, kind, handler) self[kind] = handler end,
            }
            function CreateFrame(kind) return kind == "Frame" and frame or model end
        """)

    def load(self, filename):
        self.lua.execute((SOURCE / filename).read_text(encoding="utf-8"), NAME, self.lua.globals().addon)

    def test_default_targets_and_version_gate(self):
        self.load("Targets.lua")
        self.load("Extra.lua")
        entries = list(self.lua.globals().addon.entries.values())
        self.assertEqual(len(set(entries)), len(entries))
        self.assertTrue({250079, 250083, 259906, 266598, 10184,
                         256409, 256411, 256412, 256466}.issubset(entries))
        self.lua.execute("interface = 11509")
        self.load("Collect.lua")
        self.assertIsNone(self.lua.globals().frame.OnEvent)

    def test_cache_combat_delayed_unavailable_and_stale_display(self):
        self.lua.execute("""
            PullFictionDisplaysBuild = 71346
            PullFictionDisplaysDB = {[1] = 101, [2] = 0, [9] = "invalid"}
            addon.entries = {1, 2, 3, 4}
            addon.extra = {3, 5, 6}
            combat = true
        """)
        self.load("Collect.lua")
        self.lua.execute("""
            frame:OnEvent("PLAYER_LOGIN")
            tick()
            assert(next(calls) == nil)
            combat = false
            tick() -- priority entry 3
            assert(calls[3] == 1 and not calls[2])
            stuck = true
            tick() -- entry 5 cannot clear the stale display of 3
            stuck = false
            for i = 1, 20 do if timer then tick() end end
            assert(timer == nil)
        """)
        self.assertEqual(dict(self.lua.globals().PullFictionDisplaysDB), {1: 101, 2: 102, 3: 103, 5: 105})
        self.assertEqual(dict(self.lua.globals().calls), {2: 2, 3: 1, 4: 3, 5: 1, 6: 3})

    def test_patch_resets_previous_displays(self):
        self.lua.execute("""
            PullFictionDisplaysBuild = 70000
            PullFictionDisplaysDB = {[3] = 900}
            addon.entries = {3}
        """)
        self.load("Collect.lua")
        self.lua.execute('frame:OnEvent("PLAYER_LOGIN") tick()')
        self.assertEqual(self.lua.globals().PullFictionDisplaysBuild, 71346)
        self.assertEqual(dict(self.lua.globals().PullFictionDisplaysDB), {3: 103})


if __name__ == "__main__":
    unittest.main()
