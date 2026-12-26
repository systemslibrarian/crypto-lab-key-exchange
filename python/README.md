# Key Exchange Python kit

This kit plays the same games as the
[Challenge on the page](https://systemslibrarian.github.io/crypto-lab-key-exchange/#challenge),
on your own computer. You need Python 3.10 or newer. There is nothing to install.

The supplied games run offline. The native runner executes the selected file with your local
account’s permissions, including access to files and the network available to that account.
Run only your own or trusted Python files.

## Start here

1. Open `starters/commitment_late.py` and read it. It passes every message on without changing it.
2. Run it. Both screens show the same code, but you are not between the devices, so it wins no games yet.

   ```sh
   python3 run_game.py starters/commitment_late.py
   ```

3. Change the program until it wins.
4. Then open `starters/commitment_first.py`. Change your program so that it fits the new order, and measure it again.

On Windows, type `py` instead of `python3`.

## The pairing

Alice's device and Bob's device want a common secret. Everybody knows the prime `p` and the number `g`.
Each device chooses a secret exponent `x` and sends its share, `pow(g, x, p)`. Each device also
chooses a nonce, which is a random number that is used once. At the end each screen shows a short
code with three digits. The code is calculated from both shares and both nonces. The users compare
the two codes and accept when they are equal.

Bob's side also sends a commitment. This is a SHA-256 hash of both shares and the nonce of Bob's side. It fixes
this nonce before anybody sees it. When the nonce arrives later, Alice's device calculates the hash again. It
stops the pairing when the two hashes are different.

You are Eve, and all messages go through you. To Alice's device you play Bob, and to Bob's device you play Alice.

The starters already have two functions, `short_code(...)` and `commitment(...)`. They calculate exactly
what the devices calculate. "First" means Alice's side, and "second" means Bob's side. For Alice's device
you are Bob's side, and for Bob's device you are Alice's side.

## The two exercises

Both exercises have the same five messages and the same win rule. Only the order of the answers is different:

- `commitment-late`: Alice's device shows its nonce as soon as it has a share. The commitment comes after that. This is the wrong order.
- `commitment-first`: Alice's device shows its nonce only when it already has the commitment, and Bob's device sends
  its commitment together with its share. This is the right order.

| Method | Answer in `commitment-late` | Answer in `commitment-first` |
| --- | --- | --- |
| `oracle.info()` | `p`, `g`, `alice_share` | `p`, `g`, `alice_share` |
| `oracle.send_share_to_alice(share)` | `nonce` | nothing new |
| `oracle.send_commitment_to_alice(commitment)` | nothing new | `nonce` |
| `oracle.send_nonce_to_alice(nonce)` | `commitment_ok` | `commitment_ok` |
| `oracle.send_share_to_bob(share)` | `share` | `share`, `commitment` |
| `oracle.send_nonce_to_bob(nonce)` | `commitment`, `nonce` | `nonce` |

Every answer is a dictionary. The answer to a message also has `waits_for`: it names the message that the device expects next.

Each device takes each message once, in the order of the table. You can change between the two devices
whenever you want. A share is a whole number from 2 to p - 2. A nonce is a whole number from 0 to
2**48 - 1. A commitment is text with 64 hex digits. You can call `oracle.info()` up to 8 times.

Your program returns two numbers: the secret with Alice's device, then the secret with Bob's device.

## How to win

You win when all of these are true:

- both devices have all their messages,
- your nonce fits the commitment that you sent to Alice's device,
- both screens show the same three digits,
- neither device has the real share of the other device,
- you return the secret of Alice's device and the secret of Bob's device.

The worked program for `commitment-late` wins every game. The worked program for `commitment-first` wins
about 1 game in 1,000. This is the result that you should see: with the right order, your program can only guess.

## Playing many games

Every game makes new secret exponents and new nonces. `run_game.py` prints what happened in each game, then your
success rate with a 95% interval. Add `--trials 5000` to play more games. With more than 20 games it prints only the result.

Your program runs in a separate Python process. The runner keeps the game state and exposes the
oracle methods through the classroom interface. The file you select still runs with your local
account’s permissions, including its access to files and the network. Run only your own or
trusted Python files.

Your program may use 4 seconds for each game. An error, a broken rule or more time than that ends
the whole run. Stopped games are excluded from the win and loss counts.

## What is in the kit

- `starters/`: the two programs for you to finish.
- `solutions/`: one worked answer for each exercise. Try it yourself first.
- `oracle.py`: the two devices and the rules of the games.
- `run_game.py`: plays the games and counts the wins.
- `labkit/separate_process.py`: runs your program in its own process.
- `labkit/`: small helper functions. You do not need to read it.
- `tests/` and `fixtures/`: checks for the kit itself. Run them with
  `python3 -m unittest discover -s tests`.

The numbers here are far too small, and the function behind the short code is not a secure hash. They
are made for these games only. Real programs should use a maintained and reviewed library.
