"""Generate figures from the delivered benchmark rows."""

import csv, re
from pathlib import Path
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

plt.rcParams.update(
    {
        "font.size": 9,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "pdf.fonttype": 42,
    }
)


def rows(name):
    with (
        Path(__file__).parent.parent / "research/results" / (name + ".csv")
    ).open() as f:
        return list(csv.DictReader(f))


navy = "#163553"
teal = "#087568"
red = "#b14929"
fig, ax = plt.subplots(figsize=(6.55, 1.9))
for i, r in enumerate(rows("case")):
    a = float(r["estimated_s"])
    b = float(r["end_s"])
    y = float(r["bpm"])
    ax.plot([a, b], [y, y], lw=3, color=navy if i < 6 else teal, solid_capstyle="butt")
    ax.text((a + b) / 2, y + 2, r["part"], ha="center", color=navy)
ax.axvline(69.105, ls="--", lw=0.8, color=red)
ax.set(
    xlim=(0, 124),
    ylim=(75, 121),
    ylabel="Dotted quarters / min",
    xlabel="Recording time (s)",
)
ax.grid(axis="y", alpha=0.15)
fig.tight_layout(pad=0.4)
fig.savefig("case.pdf")
fig, ax = plt.subplots(figsize=(6.55, 3.15))


def f(r):
    return 2 * int(r["matches"]) / (int(r["reference"]) + int(r["predicted"]))


for i, r in enumerate(sorted(rows("external"), key=f)):
    y = 100 * f(r)
    ax.barh(i, y, height=0.65, color=teal if i else red)
    ax.text(y + 1, i, "%.1f" % y, va="center", fontsize=8)
ax.set_yticks(
    range(15),
    [
        re.sub("([a-z])([A-Z])", r"\1 \2", r["name"])
        for r in sorted(rows("external"), key=f)
    ],
    fontsize=8,
)
ax.axvline(74.45, color=navy, lw=0.9, ls="--")
ax.set(xlim=(0, 100), xlabel="Note F1 (%)", ylim=(-0.65, 14.65))
fig.tight_layout(pad=0.35)
fig.savefig("notes.pdf")
