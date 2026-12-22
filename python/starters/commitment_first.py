import hashlib
import json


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

    # This program only passes every message on, without a change.
    # Look at the order: here the commitment travels before the nonces.
    bob = oracle.send_share_to_bob(alice_share)
    bob_share = bob["share"]
    oracle.send_share_to_alice(bob_share)
    alice_nonce = oracle.send_commitment_to_alice(bob["commitment"])["nonce"]
    bob_nonce = oracle.send_nonce_to_bob(alice_nonce)["nonce"]
    oracle.send_nonce_to_alice(bob_nonce)

    print("code on both screens:", short_code(alice_share, bob_share, alice_nonce, bob_nonce))

    # TODO: change your program from the first exercise so that it fits this order.
    # Return two numbers: the secret with Alice's device and the secret with Bob's device.
    return 0, 0
