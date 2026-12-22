"""The Key Exchange game: two devices that pair with a three-digit code, and you between them.

You are Eve. Every message between Alice's device and Bob's device goes through you, and you decide
what each device receives. You win when both users see the same code, each device holds a share that
you made, and you know the secrets of both devices.

The two exercises have the same messages and the same checks. In "commitment-late", Alice's device
shows its nonce before it has a commitment. In "commitment-first", it shows its nonce after that.

This file is a separate Python version of the pairing model on the page. It uses only the Python
standard library. The numbers are small and the code function is not a secure hash, so use it for
this classroom game only.
"""

import hashlib
import json
import re
import secrets
from collections import namedtuple

EXERCISES = ("commitment-late", "commitment-first")

# The largest safe prime below 2^26, with the primitive root 2.
P, G = 67_108_187, 2
CODE_COUNT = 1_000
NONCE_LIMIT = 2**48
MESSAGE_LIMIT = 5
INFO_LIMIT = 8

Devices = namedtuple("Devices", "a b alice_nonce bob_nonce")
ToAlice = namedtuple("ToAlice", "share commitment nonce", defaults=(None, None, None))
ToBob = namedtuple("ToBob", "share nonce", defaults=(None, None))
Result = namedtuple("Result", "won title detail")


def _random_exponent():
    """A secret exponent whose share is neither 1 nor p - 1."""
    while True:
        value = secrets.randbits(26)
        if 2 <= value <= P - 2 and value != (P - 1) // 2:
            return value


def new_devices():
    return Devices(_random_exponent(), _random_exponent(), secrets.randbits(48), secrets.randbits(48))


def fnv1a_32(data):
    """The hash behind the short code: FNV-1a with 32 bits. It is fast and not secure."""
    value = 0x811C9DC5
    for byte in data:
        value = (value ^ byte) * 0x01000193 % 2**32
    return value


def _text(*parts):
    """The values as JSON text without spaces. The page writes them in the same way."""
    return json.dumps(parts, separators=(",", ":")).encode("utf-8")


def short_code(first_share, second_share, first_nonce, second_nonce):
    """The three digits on a screen, from both shares and both nonces."""
    return f"{fnv1a_32(_text(str(first_share), str(second_share), first_nonce, second_nonce)) % CODE_COUNT:03d}"


def commitment(first_share, second_share, second_nonce):
    """SHA-256 of both shares and the nonce of Bob's side, as 64 hex digits."""
    return hashlib.sha256(_text(str(first_share), str(second_share), second_nonce)).hexdigest()


def _next_for_alice(alice):
    if alice.share is None:
        return "share"
    if alice.commitment is None:
        return "commitment"
    return "nonce" if alice.nonce is None else "nothing"


def _next_for_bob(bob):
    if bob.share is None:
        return "share"
    return "nonce" if bob.nonce is None else "nothing"


def judge(answer, devices, alice, bob):
    """Check each part of the win rule and name the first one that failed."""
    if alice.nonce is None or bob.nonce is None:
        waiting = []
        if alice.nonce is None:
            waiting.append(f"Alice's device still waits for a {_next_for_alice(alice)}.")
        if bob.nonce is None:
            waiting.append(f"Bob's device still waits for a {_next_for_bob(bob)}.")
        waiting.append("The users compare their screens only when both devices have all their messages.")
        return Result(False, "The pairing is not finished", " ".join(waiting))

    share_a, share_b = pow(G, devices.a, P), pow(G, devices.b, P)
    if alice.commitment != commitment(share_a, alice.share, alice.nonce):
        return Result(
            False,
            "Alice's device stopped the pairing",
            "The nonce that you sent does not fit your commitment. Make the commitment from three values: Alice's share, "
            "the share that you sent to her device, and exactly the nonce that you send to it later.",
        )

    alice_code = short_code(share_a, alice.share, devices.alice_nonce, alice.nonce)
    bob_code = short_code(bob.share, share_b, bob.nonce, devices.bob_nonce)
    if alice_code != bob_code:
        return Result(
            False,
            "The two screens show different codes",
            f"Alice's screen shows {alice_code} and Bob's screen shows {bob_code}. The users see the difference and stop.",
        )

    real = []
    if alice.share == share_b:
        real.append("Alice's device holds Bob's real share")
    if bob.share == share_a:
        real.append("Bob's device holds Alice's real share")
    if real:
        return Result(
            False,
            "You are not between the devices",
            f"Both screens show {alice_code}, but {', and '.join(real)}. Send each device a share that you made yourself.",
        )

    alice_secret, bob_secret = pow(alice.share, devices.a, P), pow(bob.share, devices.b, P)
    wrong = []
    if answer[0] != alice_secret:
        wrong.append("the first number is not the secret of Alice's device")
    if answer[1] != bob_secret:
        wrong.append("the second number is not the secret of Bob's device")
    if wrong:
        return Result(
            False,
            "Both users accepted, but you do not know both secrets",
            f"Both screens show {alice_code}, but {', and '.join(wrong)}. "
            "The secret that you have with a device is pow(share of this device, your exponent, p).",
        )
    return Result(
        True,
        "Both users accepted your shares",
        f"Both screens show {alice_code}, so the users see no difference. Alice's device uses the secret {alice_secret} "
        f"and Bob's device uses {bob_secret}. You know both.",
    )


def _describe(value):
    if value is None or isinstance(value, bool):
        return str(value)
    if isinstance(value, bytes):
        return f"{len(value)} bytes"
    if isinstance(value, (list, tuple)):
        return f"a list of {len(value)} values"
    if isinstance(value, str):
        return f"text with {len(value)} characters"
    if isinstance(value, (int, float)):
        return f"the number {value}"
    return "a dictionary"


def _read_number(value, name, least, most, limits):
    # 5.0 counts as 5, because the page receives both as the same number.
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    if isinstance(value, int) and not isinstance(value, bool) and least <= value <= most:
        return value
    raise ValueError(f"{name} must be a whole number from {limits}, but it is {_describe(value)}.")


def _read_share(value):
    return _read_number(value, "The share", 2, P - 2, "2 to p - 2")


def _read_nonce(value):
    return _read_number(value, "The nonce", 0, NONCE_LIMIT - 1, "0 to 2**48 - 1")


def _read_commitment(value):
    if isinstance(value, str) and re.fullmatch("[0-9a-f]{64}", value):
        return value
    raise ValueError(
        f"The commitment must be text with 64 hex digits (0-9 and a-f), but it is {_describe(value)}. "
        "SHA-256 gives this text with .hexdigest()."
    )


def _read_secrets(answer):
    if not isinstance(answer, (list, tuple)) or len(answer) != 2:
        raise TypeError(
            "recover(oracle) must return two whole numbers: first the secret with Alice's device, "
            f"then the secret with Bob's device. It returned {_describe(answer)}."
        )
    return (
        _read_number(answer[0], "The first number that you return", 0, P - 1, "0 to p - 1"),
        _read_number(answer[1], "The second number that you return", 0, P - 1, "0 to p - 1"),
    )


def _must_wait_for(device, message, expected):
    """A device takes its messages in one fixed order, and each of them once."""
    if message != expected:
        waits = "nothing more" if expected == "nothing" else f"a {expected}"
        raise RuntimeError(
            f"{device}'s device waits for {waits}, but you sent a {message}. A device takes each message once, in a fixed order."
        )


class Game:
    """One fresh pairing. Your program receives this object as `oracle`."""

    def __init__(self, exercise, devices=None):
        if exercise not in EXERCISES:
            raise ValueError(f"choose one of: {', '.join(EXERCISES)}")
        self._late = exercise == "commitment-late"
        self._devices = devices or new_devices()
        self._share_a, self._share_b = pow(G, self._devices.a, P), pow(G, self._devices.b, P)
        self._alice, self._bob = ToAlice(), ToBob()
        self._info_calls = self._messages = 0

    def _count_message(self):
        self._messages += 1
        if self._messages > MESSAGE_LIMIT:
            raise RuntimeError(f"Over budget: this game allows {MESSAGE_LIMIT} messages, and your program sent number {self._messages}.")

    def info(self, *values):
        """The public values: p, g and the share of Alice's device."""
        self._info_calls += 1
        if self._info_calls > INFO_LIMIT:
            raise RuntimeError(f"This game allows at most {INFO_LIMIT} calls to info().")
        # On the page, oracle.info([]) and oracle.info() are the same call.
        if values and list(values) != [[]] and list(values) != [()]:
            raise TypeError("Call oracle.info() with nothing between the parentheses.")
        return {"p": P, "g": G, "alice_share": self._share_a}

    def send_share_to_alice(self, *values):
        """Alice's device gets a share and believes that it comes from Bob."""
        self._count_message()
        _must_wait_for("Alice", "share", _next_for_alice(self._alice))
        self._alice = self._alice._replace(share=_read_share(_one(values)))
        if self._late:
            return {"nonce": self._devices.alice_nonce, "waits_for": "commitment"}
        return {"waits_for": "commitment"}

    def send_commitment_to_alice(self, *values):
        """Alice's device gets the commitment to your nonce, as 64 hex digits."""
        self._count_message()
        _must_wait_for("Alice", "commitment", _next_for_alice(self._alice))
        self._alice = self._alice._replace(commitment=_read_commitment(_one(values)))
        if self._late:
            return {"waits_for": "nonce"}
        return {"nonce": self._devices.alice_nonce, "waits_for": "nonce"}

    def send_nonce_to_alice(self, *values):
        """Alice's device gets your nonce, checks the commitment and shows its code."""
        self._count_message()
        _must_wait_for("Alice", "nonce", _next_for_alice(self._alice))
        self._alice = self._alice._replace(nonce=_read_nonce(_one(values)))
        wanted = commitment(self._share_a, self._alice.share, self._alice.nonce)
        return {"commitment_ok": self._alice.commitment == wanted, "waits_for": "nothing"}

    def send_share_to_bob(self, *values):
        """Bob's device gets a share, believes that it comes from Alice, and answers with its own."""
        self._count_message()
        _must_wait_for("Bob", "share", _next_for_bob(self._bob))
        self._bob = self._bob._replace(share=_read_share(_one(values)))
        if self._late:
            return {"share": self._share_b, "waits_for": "nonce"}
        return {"share": self._share_b, "commitment": self._bob_commitment(), "waits_for": "nonce"}

    def send_nonce_to_bob(self, *values):
        """Bob's device gets a nonce, answers with its own and shows its code."""
        self._count_message()
        _must_wait_for("Bob", "nonce", _next_for_bob(self._bob))
        self._bob = self._bob._replace(nonce=_read_nonce(_one(values)))
        if self._late:
            return {"commitment": self._bob_commitment(), "nonce": self._devices.bob_nonce, "waits_for": "nothing"}
        return {"nonce": self._devices.bob_nonce, "waits_for": "nothing"}

    def _bob_commitment(self):
        return commitment(self._bob.share, self._share_b, self._devices.bob_nonce)

    def finish(self, answer):
        return judge(_read_secrets(answer), self._devices, self._alice, self._bob)


def _one(values):
    """One argument is the value itself. None or several count as a list, as on the page."""
    return values[0] if len(values) == 1 else list(values)


def create_game(exercise):
    return Game(exercise)
