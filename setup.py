import os

os.environ.setdefault("CXX", "c++")
os.environ.setdefault("CC", "cc")
from setuptools import setup, Extension

setup(
    ext_modules=[
        Extension(
            "tradcore._dsp._" + name,
            ["src/tradcore/_dsp/" + name + ".cpp"],
            extra_compile_args=["-O3", "-std=c++17"]
            + (["-ffast-math"] if name == "retrieve" else []),
        )
        for name in ("retrieve", "repeat")
    ]
)
