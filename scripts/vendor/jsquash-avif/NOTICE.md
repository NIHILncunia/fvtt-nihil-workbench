# AVIF encoder (jSquash)

Used by the chat log export (scripts/chat-log) to store pictures as AVIF (2026-11-29).
Copied unmodified from the npm package; Created Gallery (MIT, heart11111) ships the same files and showed the approach.

- Package: [`@jsquash/avif`](https://github.com/jamsinclair/jSquash) 2.1.1 from npm, Apache-2.0 (`LICENSE` in this folder).
  Repackaged from Google's Squoosh app, Copyright 2020 Google Inc.
- Files kept, unmodified, from `codec/enc/` of the package:
  - `avif_enc.js` SHA-256 c6805e62cae5c1b9870fcc0448437da9e4edfc58c3da264af52361281082c63c
  - `avif_enc.wasm` SHA-256 d9f2a95164362af48558d176e619becfd49dd97b50b86c679b47100860522b3d
- The multi-threaded build, the decoder and the package's JS wrapper are not shipped;
  `scripts/chat-log/avif-worker.mjs` calls the single-threaded encoder directly.

The WebAssembly binary is built from these projects, each under its own licence:

- [libavif](https://github.com/AOMediaCodec/libavif) v1.0.1 — BSD 2-Clause, Copyright 2019 Joe Drago.
- [libaom](https://aomedia.googlesource.com/aom/) — BSD 2-Clause, Copyright (c) 2016, Alliance for Open Media,
  with the [Alliance for Open Media Patent License 1.0](https://aomedia.org/license/patent-license/).

BSD 2-Clause terms for libavif and libaom:

    Redistribution and use in source and binary forms, with or without modification, are
    permitted provided that the following conditions are met:

    1. Redistributions of source code must retain the above copyright notice, this list of
       conditions and the following disclaimer.
    2. Redistributions in binary form must reproduce the above copyright notice, this list of
       conditions and the following disclaimer in the documentation and/or other materials
       provided with the distribution.

    THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS
    OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF
    MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE
    COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
    EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE
    GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND
    ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
    NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED
    OF THE POSSIBILITY OF SUCH DAMAGE.
