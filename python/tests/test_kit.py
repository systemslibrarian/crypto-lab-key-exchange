"""Checks for the take-home kit. Run from this folder's parent: python3 -m unittest discover -s tests"""

import contextlib
import io
import json
import subprocess
import sys
import tempfile
import unittest
from itertools import count
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.dont_write_bytecode = True

import oracle  # noqa: E402
import run_game  # noqa: E402

F = json.loads((ROOT / "fixtures" / "pairing-relay.json").read_text(encoding="utf-8"))
LATE, FIRST = oracle.EXERCISES
P = F["p"]
DEVICES = oracle.Devices(F["exponent_of_alice"], F["exponent_of_bob"], F["alice_nonce"], F["bob_nonce"])
ANSWER = (F["secret_with_alice"], F["secret_with_bob"])
ALICE = oracle.ToAlice(F["share_for_alice"], F["commitment_for_alice"], F["nonce_for_alice"])
BOB = oracle.ToBob(F["share_for_bob"], F["nonce_for_bob"])

WIN = "Both users accepted your shares"
STOPPED = "Alice's device stopped the pairing"
DIFFERENT = "The two screens show different codes"
OUTSIDE = "You are not between the devices"
UNKNOWN = "Both users accepted, but you do not know both secrets"
UNFINISHED = "The pairing is not finished"


def fixed_game(exercise=LATE):
    return oracle.Game(exercise, DEVICES)


def search(share, own, nonce, target):
    return next(n for n in count(1) if oracle.short_code(share, own, nonce, n) == target)


class FixtureTests(unittest.TestCase):
    def test_the_code_function_reproduces_published_values(self):
        for text, value in F["rfc9923_fnv1a_32"].items():
            self.assertEqual(f"{oracle.fnv1a_32(text.encode()):08x}", value)
        page = F["page_example"]
        self.assertEqual(oracle.short_code(*page["shares"], *page["nonces"]), page["code"])
        self.assertEqual(oracle.commitment(*page["shares"], page["nonces"][1]), page["commitment"])

    def test_the_kit_reproduces_the_pairing(self):
        self.assertEqual((oracle.P, oracle.G), (P, F["g"]))
        a, b, x, y = (F[f"exponent_{name}"] for name in ("of_alice", "of_bob", "for_alice", "for_bob"))
        shares = [F[name] for name in ("alice_share", "bob_share", "share_for_alice", "share_for_bob")]
        self.assertEqual([pow(oracle.G, e, P) for e in (a, b, x, y)], shares)
        share_a, share_b, for_alice, for_bob = shares
        self.assertEqual((pow(share_a, x, P), pow(share_b, y, P)), ANSWER)
        self.assertEqual(oracle.short_code(for_bob, share_b, F["nonce_for_bob"], F["bob_nonce"]), F["code"])
        self.assertEqual(search(share_a, for_alice, F["alice_nonce"], F["code"]), F["nonce_for_alice"])
        self.assertEqual(oracle.commitment(share_a, for_alice, F["nonce_for_alice"]), F["commitment_for_alice"])
        self.assertEqual(oracle.commitment(for_bob, share_b, F["bob_nonce"]), F["bob_commitment"])
        self.assertEqual(oracle.judge(ANSWER, DEVICES, ALICE, BOB).title, WIN)


class GameTests(unittest.TestCase):
    def test_the_two_orders_show_the_nonce_at_different_times(self):
        def replies(game):
            return [
                game.info(),
                game.send_share_to_alice(ALICE.share),
                game.send_commitment_to_alice(ALICE.commitment),
                game.send_nonce_to_alice(ALICE.nonce),
                game.send_share_to_bob(BOB.share),
                game.send_nonce_to_bob(BOB.nonce),
            ]

        info = {"p": P, "g": F["g"], "alice_share": F["alice_share"]}
        nonce, code = {"nonce": F["alice_nonce"]}, {"commitment": F["bob_commitment"]}
        checked = {"commitment_ok": True, "waits_for": "nothing"}
        self.assertEqual(replies(fixed_game(LATE)), [
            info, {**nonce, "waits_for": "commitment"}, {"waits_for": "nonce"}, checked,
            {"share": F["bob_share"], "waits_for": "nonce"}, {**code, "nonce": F["bob_nonce"], "waits_for": "nothing"},
        ])
        self.assertEqual(replies(fixed_game(FIRST)), [
            info, {"waits_for": "commitment"}, {**nonce, "waits_for": "nonce"}, checked,
            {"share": F["bob_share"], **code, "waits_for": "nonce"}, {"nonce": F["bob_nonce"], "waits_for": "nothing"},
        ])

    def test_every_game_makes_new_values(self):
        games = [oracle.new_devices() for _ in range(40)]
        for name in oracle.Devices._fields:
            self.assertGreater(len({getattr(devices, name) for devices in games}), 38, name)
        for a, b, alice_nonce, bob_nonce in games:
            self.assertTrue(all(1 < pow(oracle.G, e, P) < P - 1 for e in (a, b)))
            self.assertTrue(all(0 <= nonce < 2**48 for nonce in (alice_nonce, bob_nonce)))
            # With one nonce for both devices, Alice's nonce would tell Eve Bob's nonce in the correct order too.
            self.assertNotEqual(alice_nonce, bob_nonce)
        # 80 nonces stay below half of the range with a chance of 1 in 2^80.
        self.assertGreater(max(max(devices[2:]) for devices in games), 2**47)
        self.assertNotEqual(oracle.create_game(LATE).info(), oracle.create_game(LATE).info())
        with self.assertRaisesRegex(ValueError, "choose one of"):
            oracle.create_game("something-else")

    def test_every_part_of_the_win_rule_counts_on_its_own(self):
        def title(answer=ANSWER, alice=ALICE, bob=BOB):
            return oracle.judge(answer, DEVICES, alice, bob).title

        share_a, share_b, early = F["alice_share"], F["bob_share"], F["early_commitment"]
        self.assertEqual(title(), WIN)
        for alice, bob in (
            (oracle.ToAlice(), BOB), (ALICE._replace(nonce=None), BOB),
            (ALICE._replace(commitment=None, nonce=None), BOB), (ALICE, oracle.ToBob()), (ALICE, BOB._replace(nonce=None)),
        ):
            self.assertEqual(title(alice=alice, bob=bob), UNFINISHED)
        self.assertEqual(title(alice=ALICE._replace(commitment=early)), STOPPED)
        self.assertEqual(title(alice=ALICE._replace(commitment=early, nonce=0)), DIFFERENT)
        for answer in ((1, ANSWER[1]), (ANSWER[0], 1), ANSWER[::-1], (0, 0)):
            self.assertEqual(title(answer=answer), UNKNOWN)

        # An honest relay with the right secret does not win, and one real share is enough to lose.
        shared = pow(share_b, DEVICES.a, P)
        honest = oracle.ToAlice(share_b, F["honest_commitment"], DEVICES.bob_nonce), oracle.ToBob(share_a, DEVICES.alice_nonce)
        self.assertEqual(title((shared, shared), *honest), OUTSIDE)
        for for_alice, for_bob in ((share_b, BOB.share), (ALICE.share, share_a)):
            nonce = search(share_a, for_alice, DEVICES.alice_nonce, oracle.short_code(for_bob, share_b, 0, DEVICES.bob_nonce))
            alice = oracle.ToAlice(for_alice, oracle.commitment(share_a, for_alice, nonce), nonce)
            answer = pow(for_alice, DEVICES.a, P), pow(for_bob, DEVICES.b, P)
            self.assertEqual(title(answer, alice, oracle.ToBob(for_bob, 0)), OUTSIDE)

    def test_the_result_names_what_went_wrong(self):
        def detail(answer=ANSWER, alice=ALICE, bob=BOB):
            return oracle.judge(answer, DEVICES, alice, bob).detail

        early = ALICE._replace(commitment=F["early_commitment"])
        self.assertIn(f"Both screens show 751, so the users see no difference. Alice's device uses the secret {ANSWER[0]}", detail())
        self.assertIn("Alice's device still waits for a share. Bob's device still waits for a share.", detail(alice=oracle.ToAlice(), bob=oracle.ToBob()))
        self.assertTrue(detail(alice=ALICE._replace(nonce=None)).startswith("Alice's device still waits for a nonce. The users"))
        self.assertTrue(detail(bob=BOB._replace(nonce=None)).startswith("Bob's device still waits for a nonce. The users"))
        self.assertIn("does not fit your commitment", detail(alice=early))
        self.assertIn("Alice's screen shows 004 and Bob's screen shows 751.", detail(alice=early._replace(nonce=0)))
        self.assertIn("but the first number is not the secret of Alice's device. The", detail((1, ANSWER[1])))
        self.assertIn("but the second number is not the secret of Bob's device. The", detail((ANSWER[0], 1)))

    def test_a_device_takes_each_message_once_and_in_order(self):
        for name, value, waits in (
            ("send_commitment_to_alice", ALICE.commitment, "Alice's device waits for a share, but you sent a commitment"),
            ("send_nonce_to_alice", 1, "Alice's device waits for a share, but you sent a nonce"),
            ("send_nonce_to_bob", 1, "Bob's device waits for a share, but you sent a nonce"),
        ):
            with self.assertRaisesRegex(RuntimeError, waits):
                getattr(fixed_game(), name)(value)
        game = fixed_game()
        game.send_share_to_bob(5)
        with self.assertRaisesRegex(RuntimeError, "Bob's device waits for a nonce, but you sent a share"):
            game.send_share_to_bob(5)
        game.send_nonce_to_bob(5)
        with self.assertRaisesRegex(RuntimeError, "Bob's device waits for nothing more"):
            game.send_nonce_to_bob(5)
        game.send_share_to_alice(5)
        with self.assertRaisesRegex(RuntimeError, "Over budget: this game allows 5 messages"):
            game.send_commitment_to_alice(ALICE.commitment)
        game = fixed_game()
        game.send_share_to_alice(5)
        with self.assertRaisesRegex(RuntimeError, "Alice's device waits for a commitment, but you sent a nonce"):
            game.send_nonce_to_alice(5)

    def test_wrong_values_are_refused(self):
        for value in (1, P - 1, 2.5, "5", True, None, b"abcd", [5, 6], {"share": 5}):
            for name in ("send_share_to_alice", "send_share_to_bob"):
                with self.assertRaisesRegex(ValueError, "The share must be a whole number from 2 to p - 2"):
                    getattr(fixed_game(), name)(value)
        for values in ((), (5, 6)):
            with self.assertRaisesRegex(ValueError, "The share must be a whole number"):
                fixed_game().send_share_to_alice(*values)
        for value in (2, P - 2, 5.0):  # 5.0 counts as 5, as on the page
            self.assertIn("nonce", fixed_game().send_share_to_alice(value))
        good = F["early_commitment"]
        for value in ("", good.upper(), good + "\n", good[1:], bytes.fromhex(good), 5):
            game = fixed_game()
            game.send_share_to_alice(5)
            with self.assertRaisesRegex(ValueError, "The commitment must be text with 64 hex digits"):
                game.send_commitment_to_alice(value)
        for value in (-1, 2**48, 0.5, "7", False):
            game = fixed_game()
            game.send_share_to_bob(5)
            with self.assertRaisesRegex(ValueError, r"The nonce must be a whole number from 0 to 2\*\*48 - 1"):
                game.send_nonce_to_bob(value)
            game.send_share_to_alice(5)
            game.send_commitment_to_alice(good)
            with self.assertRaisesRegex(ValueError, "The nonce must be"):
                game.send_nonce_to_alice(value)

    def test_wrong_answers_are_refused(self):
        self.assertEqual(fixed_game().finish((0, P - 1.0)).title, UNFINISHED)
        for answer in (7, "ab", None, [], (1,), (1, 2, 3), {"a": 1, "b": 2}, b"ab"):
            with self.assertRaisesRegex(TypeError, "must return two whole numbers: first the secret with Alice's device"):
                fixed_game().finish(answer)
        for wrong in (-1, P, 1.5, "1", True, None, b"abcd"):
            with self.assertRaisesRegex(ValueError, "The first number that you return must be a whole number from 0 to p - 1"):
                fixed_game().finish((wrong, 1))
            with self.assertRaisesRegex(ValueError, "The second number that you return must be"):
                fixed_game().finish((1, wrong))

    def test_info_has_a_limit_and_takes_nothing(self):
        game = fixed_game()
        with self.assertRaisesRegex(TypeError, "nothing between the parentheses"):
            game.info("p")
        for _ in range(7):
            game.info()
        with self.assertRaisesRegex(RuntimeError, "at most 8 calls"):
            game.info()


class ProgramTests(unittest.TestCase):
    def test_a_program_gets_the_messages_and_info_and_nothing_else(self):
        for exercise in oracle.EXERCISES:
            view, _ = run_game.open_oracle(fixed_game(exercise))
            self.assertEqual([name for name in dir(view) if not name.startswith("_")], [
                "info", "send_commitment_to_alice", "send_nonce_to_alice", "send_nonce_to_bob", "send_share_to_alice", "send_share_to_bob",
            ])

    def test_the_solution_wins_and_the_early_commitment_loses(self):
        source = (ROOT / "solutions" / "commitment_late.py").read_text(encoding="utf-8")
        # The control sends a commitment that was made for the nonce 0. The search starts at 1.
        control = source.replace("commitment(alice_share, share_for_alice, nonce))", "commitment(alice_share, share_for_alice, 0))")
        self.assertNotEqual(control, source)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "commitment_late.py"
            path.write_text(control, encoding="utf-8")
            with contextlib.redirect_stdout(io.StringIO()):
                for _ in range(10):
                    self.assertEqual(run_game.play(run_game.load_program(ROOT / "solutions" / "commitment_late.py")(), LATE).title, WIN)
                    self.assertEqual(run_game.play(run_game.load_program(path)(), LATE).title, STOPPED)

    def test_the_right_order_leaves_one_chance_in_a_thousand(self):
        # Binomial with n = 3,000 and p = 1/1000: mean 3. More than 17 wins has a chance below 0.00000001.
        start = run_game.load_program(ROOT / "solutions" / "commitment_first.py")
        with contextlib.redirect_stdout(io.StringIO()):
            titles = [run_game.play(start(), FIRST).title for _ in range(3_000)]
        self.assertEqual(set(titles) - {WIN}, {DIFFERENT})
        self.assertLessEqual(titles.count(WIN), 17)

    def test_the_command_line_counts_the_wins(self):
        for folder, name, wins in (("solutions", "commitment_late", 2), ("starters", "commitment_late", 0), ("starters", "commitment_first", 0)):
            command = [sys.executable, "-B", str(ROOT / "run_game.py"), str(ROOT / folder / f"{name}.py"), "--trials", "2"]
            done = subprocess.run(command, capture_output=True, text=True, check=True)
            self.assertIn(f"{name.replace('_', '-')}: {wins}/2 wins", done.stdout)


if __name__ == "__main__":
    unittest.main()
