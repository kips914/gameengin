# QuickJS source

Core files from QuickJS, version 2026-06-04, upstream commit
`1febd3c32a91a246a452428b33020a4a5ebc2c21`:
https://github.com/bellard/quickjs/tree/1febd3c32a91a246a452428b33020a4a5ebc2c21

Local changes in `quickjs.c`: `ASTRA_QUICKJS_NO_ATOMICS` disables OS-thread Atomics for the single-threaded embedding (including guards on its teardown hook), and `M4` packs opcodes using unsigned shifts to avoid signed-shift undefined behavior. These changes must be re-evaluated when updating upstream.

The upstream MIT license is in `LICENSE`. The optional quickjs-libc module,
which supplies OS and file access, is deliberately not included. The embedded
prototype uses only quickjs.c, dtoa.c, cutils.c, libregexp.c and libunicode.c.
