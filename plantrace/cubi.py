"""Local CPU inference for the authors' CubiCasa5k checkpoint. See README.md."""

import hashlib
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

# For an input turned clockwise, read these channels after spatial inversion.
CLOCKWISE = [1, 2, 3, 0, 5, 6, 7, 4, 9, 10, 11, 8, 12, 15, 16, 14, 13, 18, 20, 17, 19] + list(
    range(21, 44)
)


def load(path):
    src = Path(path)
    with src.open("rb") as file:
        digest = hashlib.file_digest(file, "sha256").hexdigest()
    if (
        src.stat().st_size != 208651193
        or digest != "dd20b4e1bf1d670f2125107b079df06958b1ccd36e49a464ab739aeb00b8e7a2"
    ):
        raise ValueError("Checkpoint differs from the local reference")
    data = torch.load(src, map_location="cpu", weights_only=True)
    state = data["model_state"]
    count = sum(v.numel() for k, v in state.items() if k.endswith((".weight", ".bias")))
    return state, dict(
        sha256=digest, tensors=len(state), parameters=count, torch=str(torch.__version__)
    )


def forward(image, state):
    used = set()

    def tensor(key):
        used.add(key)
        return state[key]

    def project(x, key, step=1, up=False):
        w, b = tensor(key + ".weight"), tensor(key + ".bias")
        if up:
            return F.conv_transpose2d(x, w, b, stride=step)
        return F.conv2d(x, w, b, stride=step, padding=w.shape[-1] // 2)

    def activate(x, key):
        args = [
            tensor(key + "." + part) for part in ("running_mean", "running_var", "weight", "bias")
        ]
        return F.relu(F.batch_norm(x, *args, training=False))

    def block(x, key):
        prefix = key + "."
        skip = project(x, prefix + "conv4") if prefix + "conv4.weight" in state else x
        for i, bn in enumerate(("bn", "bn1", "bn2"), 1):
            x = project(activate(x, prefix + bn), prefix + f"conv{i}")
        return skip + x

    def tower(x, level, path, n):
        for j in range(1, n + 1):
            x = block(x, f"r{level}{j}_{path}")
        return x

    x = F.max_pool2d(activate(project(image, "conv1_", 2), "bn1"), 2)
    for j in range(1, 5):
        x = block(x, f"r0{j}")
    lateral = {}
    for i in range(1, 5):
        lateral[i] = tower(x, i, "b", 3)
        x = tower(F.max_pool2d(x, 2), i, "a", 5 if i == 4 else 3)
    for i in range(4, 0, -1):
        x = project(x, f"upsample{i}", 2, True)
        y = lateral[i]
        if x.shape[-2:] != y.shape[-2:]:
            x = F.interpolate(x, y.shape[-2:], mode="bilinear", align_corners=False)
        x = x + y
        if i > 1:
            x = block(x, f"r{i}_")
    for i in (2, 3):
        x = activate(project(x, f"conv{i}_"), f"bn{i}")
    x = project(project(x, "conv4_"), "upsample", 4, True)
    rest = [k for k in state if k not in used and not k.endswith(".num_batches_tracked")]
    if rest:
        raise ValueError(rest[:3])
    return torch.cat((x[:, :21].sigmoid(), x[:, 21:]), 1)


@torch.inference_mode()
def predict(image, state):
    x = (
        torch.from_numpy(np.array(image.convert("RGB"), dtype=np.float32)).permute(2, 0, 1)[None]
        / 127.5
        - 1
    )
    order = np.arange(44)
    total = 0
    for turns in range(4):
        rotated = torch.rot90(x, -turns, (-2, -1))
        out = forward(rotated.contiguous(memory_format=torch.channels_last), state)
        out = torch.rot90(out, turns, (-2, -1))[:, order]
        out = F.interpolate(out, x.shape[-2:], mode="bilinear", align_corners=True)[0]
        if out.shape != (44, *x.shape[-2:]) or not torch.isfinite(out).all():
            raise ValueError("Unexpected output")
        if turns == 0:
            upright = out
        total = total + out
        order = np.asarray(CLOCKWISE)[order]
    assert np.array_equal(order, np.arange(44))
    return upright, total / 4
