"""Read the seven CC0 source files and the local Studio catalogue meshes."""

import hashlib
import io
from pathlib import Path
import subprocess

import numpy as np


INPUTS = {
    "african-female-young.target": "92d61eeb3c164b421fd5a7c3537ee45e7e1a51de4d49bf312e19c3df2be1d8fc",
    "african-male-young.target": "894abc1fbb3d28543a51fef16f89d5d4bdf9aa2e1534413339811a3d47818b7d",
    "base.obj": "8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c",
    "caucasian-female-young.target": "118379f6e8ba9266247fdb8788a20e1df40a239f97ced0b9905bcbcc74f6e820",
    "caucasian-male-young.target": "70e228ba7164737dae664454394536fc5935fa48d333c1a97d77e2dc6eacc5f5",
    "universal-female-young-maxmuscle-averageweight.target": "2e56b09b44a8497b927585447fdaac5ea7293521d1f3a3df1059495873c53f4e",
    "universal-male-young-maxmuscle-averageweight.target": "c171ff9cc95e96273beb3e3b1969a01988c2d4982ebc6fe04bf81cf72ee3b295",
}


def read_source(directory):
    if {entry.name for entry in directory.iterdir()} != set(INPUTS):
        raise ValueError("Source directory must contain exactly " + ", ".join(INPUTS))
    data = {}
    for name, digest in INPUTS.items():
        path = directory / name
        if path.is_symlink() or not path.is_file():
            raise ValueError(f"Expected a local regular file for {name}")
        payload = path.read_bytes()
        if hashlib.sha256(payload).hexdigest() != digest:
            raise ValueError(f"SHA-256 mismatch for {name}")
        data[name] = payload
    return data


def load(model, data):
    """Use only positions, face groups and joint markers from the verified OBJ."""
    vertices, groups = [], {}
    for line in data["base.obj"].decode("utf-8").splitlines():
        if line.startswith("v "):
            vertices.append(list(map(float, line.split()[1:])))
        elif line.startswith("g "):
            group = groups.setdefault(line.split()[1], [])
        elif line.startswith("f "):
            group.append([int(p.split("/")[0]) - 1 for p in line.split()[1:]])

    v = np.array(vertices)
    sex = ("male", "female")[model]
    mix = (.27, .61)[model]
    targets = [
        (f"african-{sex}-young.target", mix),
        (f"caucasian-{sex}-young.target", 1 - mix),
        (f"universal-{sex}-young-maxmuscle-averageweight.target", (.78, .68)[model]),
    ]
    for name, weight in targets:
        delta = np.loadtxt(io.BytesIO(data[name]))
        v[delta[:, 0].astype(int)] += weight * delta[:, 1:]

    # Only body vertices contribute to the height in centimetres.
    body = np.unique(groups["body"])
    v[:, 1] -= v[body, 1].min()
    v *= (180., 170.)[model] / v[body, 1].max()
    joints = {k: v[np.unique(faces)].mean(axis=0)
              for k, faces in groups.items() if k.startswith("joint-")}
    return v, joints, groups


def studio(model):
    """Read head, palette and footwear arrays from the versioned TypeScript."""
    tool = Path(__file__).with_name("studio.mjs")
    data = subprocess.check_output(["node", str(tool), str(model)])
    lengths = np.frombuffer(data, "<u4", 5)
    cursor = lengths.nbytes
    arrays = []
    for n, dtype, columns in zip(lengths, ("<f4", "<u2", "<f4", "<f4", "<u2"), (12, 3, 3, 12, 3)):
        a = np.frombuffer(data, dtype, int(n), cursor)
        arrays.append(a.reshape(-1, columns))
        cursor += a.nbytes
    if cursor != len(data):
        raise ValueError("Unexpected Studio mesh payload")
    return arrays
