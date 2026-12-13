"""Functional CPU inference for CubiCasa5k hourglass weights. Only structural classes leave the model."""

import hashlib
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn.functional as F


def floor(path):
    torch.set_num_threads(4)
    if (
        hashlib.sha256(Path(path).read_bytes()).hexdigest()
        != "dd20b4e1bf1d670f2125107b079df06958b1ccd36e49a464ab739aeb00b8e7a2"
    ):
        raise ValueError("Unexpected checkpoint hash")
    w = torch.load(path, weights_only=True, map_location="cpu")["model_state"]

    def bn(x, name):
        return F.relu(
            F.batch_norm(
                x,
                *[
                    w[name + "." + k]
                    for k in ("running_mean", "running_var", "weight", "bias")
                ],
            )
        )

    def conv(x, name, stride=1, transpose=False):
        k = w[name + ".weight"]
        if transpose:
            return F.conv_transpose2d(x, k, w[name + ".bias"], stride=stride)
        return F.conv2d(
            x, k, w[name + ".bias"], stride=stride, padding=k.shape[-1] // 2
        )

    def res(x, name):
        key = "r" + name + "."
        y = x
        for i in range(3):
            y = conv(
                bn(y, key + "bn" + (str(i) if i else "")), key + "conv" + str(i + 1)
            )
        return y + (conv(x, key + "conv4") if key + "conv4.weight" in w else x)

    def forward(x):
        x = bn(conv(x, "conv1_", 2), "bn1")
        x = F.max_pool2d(res(x, "01"), 2)
        for j in ("02", "03", "04"):
            x = res(x, j)
        pyramid = []
        for level in range(1, 5):
            shortcut = x
            for j in range(1, 4):
                shortcut = res(shortcut, f"{level}{j}_b")
            pyramid.append(shortcut)
            x = F.max_pool2d(x, 2)
            for j in range(1, 6 if level == 4 else 4):
                x = res(x, f"{level}{j}_a")
        for level in range(4, 0, -1):
            t = pyramid.pop()
            x = conv(x, "upsample" + str(level), 2, True)
            if x.shape != t.shape:
                x = F.interpolate(x, t.shape[-2:], mode="bilinear", align_corners=False)
            x = x + t
            if level > 1:
                x = res(x, str(level) + "_")
        for j in (2, 3):
            x = bn(conv(x, "conv" + str(j) + "_"), "bn" + str(j))
        return conv(conv(x, "conv4_"), "upsample", 4, True)

    @torch.inference_mode()
    def infer(im):
        h, wid = im.shape[:2]
        H, W = (h + 3) // 4 * 4, (wid + 3) // 4 * 4
        x = cv2.copyMakeBorder(im, 0, H - h, 0, W - wid, cv2.BORDER_REPLICATE)
        inp = (
            torch.from_numpy(x).permute(2, 0, 1).contiguous().float()[None, :, :, :]
            / 127.5
            - 1
        )
        z = forward(inp)[0, :, 0:h, 0:wid]
        assert z.shape == (44, h, wid)
        wall = z[21:33].argmax(0).numpy() == 2
        icon = z[33:44].argmax(0).numpy()
        mask = np.zeros((h, wid), np.uint8)
        mask[wall] = 1
        mask[icon == 1] = 3
        mask[icon == 2] = 2
        return mask, {}

    return infer
