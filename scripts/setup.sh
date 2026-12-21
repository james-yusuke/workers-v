#!/bin/sh
# Install Emscripten locally. Do not edit the user's shell profile.
set -eu
sdk=.tools/emsdk
version=7.0.5
if [ ! -x "$sdk/emsdk" ]; then
  git init -q "$sdk"
  git -C "$sdk" fetch --depth 1 https://github.com/emscripten-core/emsdk.git 8a318c8b9a41a21936328f0fdff3498d46b7b518
  git -C "$sdk" checkout -q --detach FETCH_HEAD
fi
"$sdk/emsdk" install "$version"
"$sdk/emsdk" activate "$version"
