import hashlib
import json
import secrets
from itertools import count


def short_code(first_share: int, second_share: int, first_nonce: int, second_nonce: int) -> str:
    """The three digits on a screen. "First" is Alice's side, and "second" is Bob's side."""
    text = json.dumps([str(first_share), str(second_share), first_nonce, second_nonce], separators=(",", ":"))
    value = 0x811C9DC5
    for byte in text.encode("ascii"):
        value = (value ^ byte) * 0x01000193 % 2**32
    return f"{value % 1000:03d}"


def commitment(first_share: int, second_share: int, second_nonce: int) -> str:
    """What Bob's side sends to fix its nonce: SHA-256 of both shares and the nonce, as hex text."""
    text = json.dumps([str(first_share), str(second_share), second_nonce], separators=(",", ":"))
    return hashlib.sha256(text.encode("ascii")).hexdigest()


def recover(oracle) -> tuple[int, int]:
    info = oracle.info()
    p, g, alice_share = info["p"], info["g"], info["alice_share"]

    # One secret exponent for each device. You know both, so you can calculate both secrets.
    x = secrets.randbelow(p - 3) + 2
    y = secrets.randbelow(p - 3) + 2
    share_for_alice, share_for_bob = pow(g, x, p), pow(g, y, p)

    # Finish with Bob's device first. You play Alice, and any nonce will do.
    # Now you know everything that goes into the code on Bob's screen.
    bob_share = oracle.send_share_to_bob(share_for_bob)["share"]
    bob_nonce = oracle.send_nonce_to_bob(0)["nonce"]
    target = short_code(share_for_bob, bob_share, 0, bob_nonce)

    # Alice's device shows its nonce before it has a commitment from you.
    alice_nonce = oracle.send_share_to_alice(share_for_alice)["nonce"]

    # So you can still choose your own nonce. Try 1, 2, 3 and so on until the codes are equal.
    # Each nonce fits with a chance of 1 in 1,000.
    nonce = next(n for n in count(1) if short_code(alice_share, share_for_alice, alice_nonce, n) == target)
    print("nonces tried:", nonce)

    # The commitment is made after the search, so it always fits.
    oracle.send_commitment_to_alice(commitment(alice_share, share_for_alice, nonce))
    oracle.send_nonce_to_alice(nonce)
    return pow(alice_share, x, p), pow(bob_share, y, p)
