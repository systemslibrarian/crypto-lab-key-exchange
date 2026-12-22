import hashlib
import json
import secrets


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

    x = secrets.randbelow(p - 3) + 2
    y = secrets.randbelow(p - 3) + 2
    share_for_alice, share_for_bob = pow(g, x, p), pow(g, y, p)

    # As before, finish with Bob's device first.
    bob_share = oracle.send_share_to_bob(share_for_bob)["share"]
    bob_nonce = oracle.send_nonce_to_bob(0)["nonce"]
    target = short_code(share_for_bob, bob_share, 0, bob_nonce)

    # Alice's device wants your commitment before it shows its nonce.
    # So you must choose your nonce now, when you cannot calculate her code yet.
    nonce = secrets.randbelow(2**48)
    oracle.send_share_to_alice(share_for_alice)
    alice_nonce = oracle.send_commitment_to_alice(commitment(alice_share, share_for_alice, nonce))["nonce"]

    # Now you can calculate her code, but it is too late to choose another nonce:
    # her device stops when the nonce does not fit the commitment.
    print("Alice's screen:", short_code(alice_share, share_for_alice, alice_nonce, nonce))
    print("Bob's screen:  ", target)
    oracle.send_nonce_to_alice(nonce)
    return pow(alice_share, x, p), pow(bob_share, y, p)
