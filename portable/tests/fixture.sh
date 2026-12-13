#!/bin/bash
set -eu
mkdir -p target
python -m pip install numpy scipy
python ../examples/fixture.py target/fixture
python tools/compile.py target/fixture/index.json target/fixture/index.tcd --scores target/fixture/index.tcs
python -c 'from scipy.io.wavfile import read; read("target/fixture/set.wav")[1].astype("<f4").tofile("target/fixture/set.raw")'
