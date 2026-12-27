"""Offline adaptation of two CubiCasa output filters. No automatic deployment."""

import argparse
import json
from collections import Counter
from io import BytesIO
from pathlib import Path

import numpy as np
import torch
from torch.nn import functional as F

from annotation.store import check_groups, geometry
from evals import checked_image, validate
from plantrace import cubi, engine

LABEL = {"solid": 0, "window": 1, "door": 2}


def approved(rows):
    train = [r for r in rows if r["split"] == "train"]
    check_groups(rows)
    if not train:
        raise ValueError("Нет обучающих планов")
    for row in train:
        if not (row.get("approved") and row.get("walls_approved") and row.get("reviewed_at")):
            raise ValueError(f"{row['id']} ещё не проверен")
        geometry(row, True)
        if not row.get("probes"):
            raise ValueError(f"{row['id']} без меток проёмов")
    validate(train)
    counts = Counter(mark[0] for r in train for mark in r["probes"])
    if set(counts) != set(LABEL):
        raise ValueError("Нужны все три класса")
    return train


def update(state, image, xy, targets, optimizer):
    """Treat all icons except door and window as one negative class at marked pixels."""
    optimizer.zero_grad(set_to_none=True)
    output = cubi.forward(image, state)
    out = F.interpolate(output[:, 33:], image.shape[-2:], mode="bilinear", align_corners=True)
    logits = out[0, :, xy[:, 1], xy[:, 0]].T
    other = torch.cat([logits[:, :1], logits[:, 3:]], dim=1).logsumexp(1)
    loss = F.cross_entropy(torch.stack([other, logits[:, 1], logits[:, 2]], dim=1), targets)
    if not torch.isfinite(loss):
        raise ValueError("Non-finite loss")
    loss.backward()
    for key in ("upsample.weight", "upsample.bias"):
        grad = state[key].grad
        if not torch.isfinite(grad).all():
            raise ValueError("Non-finite gradient")
        channels = grad if grad.ndim == 1 else grad.transpose(0, 1)
        channels[:34].zero_()
        channels[36:].zero_()
    optimizer.step()
    return float(loss.detach())


def optimizer_for(state):
    params = [state[k].requires_grad_() for k in ("upsample.weight", "upsample.bias")]
    return torch.optim.Adam(params, lr=1e-4)


def load_candidate(source, state, info, train):
    """Attach an offline experiment only to its matching base and annotation revisions."""
    data = torch.load(source, map_location="cpu", weights_only=True)
    revisions = [(r["id"], r["version"]) for r in train]
    if data["base"] != info["sha256"] or data["revisions"] != revisions:
        raise ValueError("Разметка или исходная модель изменились")
    head = data["head"]
    if set(head) != {"upsample.weight", "upsample.bias"}:
        raise ValueError("Неожиданный набор параметров")
    for key, tensor in head.items():
        old = state[key]
        if tensor.shape != old.shape or tensor.dtype != old.dtype or not torch.isfinite(tensor).all():
            raise ValueError("Ошибка формата параметров")
        axis = int(tensor.ndim == 4)
        new, base = tensor.movedim(axis, 0), old.movedim(axis, 0)
        if not torch.equal(new[:34], base[:34]) or not torch.equal(new[36:], base[36:]):
            raise ValueError("Изменены замороженные каналы")
    return state | head


def smoke(path):
    state, info = cubi.load(path)
    base = {k: v.clone() if k.startswith("upsample.") else v for k, v in state.items()}
    original = base["upsample.weight"]
    opt = optimizer_for(state)
    image = torch.rand(1, 3, 128, 128) * 2 - 1
    loss = update(state, image, torch.tensor([[34, 32], [50, 60], [70, 72]]), torch.arange(3), opt)
    changed = (original != state["upsample.weight"]).any(dim=(0, 2, 3)).nonzero().flatten().tolist()
    assert changed == [34, 35]
    sample = [{"id": "synthetic", "version": 1}]
    head = {k: state[k].detach() for k in ("upsample.weight", "upsample.bias")}
    buf = BytesIO()
    torch.save(dict(base=info["sha256"], revisions=[("synthetic", 1)], head=head), buf)
    buf.seek(0)
    restored = load_candidate(buf, base, info, sample)
    with torch.inference_mode():
        old, new = cubi.forward(image, base), cubi.forward(image, restored)
        assert torch.equal(new[:, :34], old[:, :34]) and torch.equal(new[:, 36:], old[:, 36:])
        assert not torch.equal(new[:, 34:36], old[:, 34:36])
    print("Synthetic step and reload", loss, changed, "no checkpoint written")


def fit(root, weights, dest):
    from annotation.store import Store

    store = Store(root.parent / "dataset", root / "private/review")
    train = approved(store.rows())
    state, info = cubi.load(weights)
    opt = optimizer_for(state)
    log = []
    for row in train:
        store.verify(row, True)
        src = engine.read_image(checked_image(store.dataset / "index.csv", row))
        work = engine.resize(src)
        image = (
            torch.from_numpy(np.array(work.convert("RGB"), dtype=np.float32)).permute(2, 0, 1)[None]
            / 127.5
            - 1
        )
        points = np.array([[x, y] for _, x, y in row["probes"]])
        xy = np.rint((points + 0.5) * np.divide(work.size, src.size) - 0.5).astype(int)
        if len(np.unique(xy, axis=0)) != len(xy):
            raise ValueError("Совпадение точек после масштабирования")
        labels = torch.tensor([LABEL[k] for k, _, _ in row["probes"]])
        log.append(update(state, image, torch.from_numpy(xy), labels, opt))
    candidate = {k: state[k].detach() for k in ("upsample.weight", "upsample.bias")}
    with dest.open("xb") as file:
        torch.save(
            dict(
                base=info["sha256"],
                head=candidate,
                loss=log,
                revisions=[(r["id"], r["version"]) for r in train],
            ),
            file,
        )
    print(json.dumps(log))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("weights", type=Path)
    actions = parser.add_mutually_exclusive_group(required=True)
    actions.add_argument("--smoke", action="store_true")
    actions.add_argument("--candidate", type=Path)
    args = parser.parse_args()
    torch.set_num_threads(4)
    torch.manual_seed(42)
    if args.smoke:
        smoke(args.weights)
    else:
        fit(Path(__file__).resolve().parents[2], args.weights, args.candidate)
