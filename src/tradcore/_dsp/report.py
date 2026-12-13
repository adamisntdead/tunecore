import re


def played(mode, shift):
    m = re.match("([A-G])([b#]?)(.*)", mode)
    if not m:
        return "?"
    note, alt, quality = m.groups()
    root = ("C D EF G A B".index(note) + {"b": -1, "#": 1, "": 0}[alt] + shift) % 12
    return "C Db D Eb E F F# G Ab A Bb B".split()[root] + " " + quality
