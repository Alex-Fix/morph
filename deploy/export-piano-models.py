#!/usr/bin/env python3
"""Makes the files of the GitHub release "piano-models-1": the official weights of Transkun V2 and Beat This! as ONNX.

Nothing is trained again. Each graph is compared with PyTorch, and the largest difference is printed. Not part of the build or of a deploy:
it is here so that the files in the release can be checked or made again. The result may differ in single bytes with other versions of torch, so
a new export needs a new release (piano-models-2), a new folder name in fetch-models.sh, new sums in models.sha256 and in
web/src/app/tools/audio/piano-model.ts.

  pip install torch torchaudio onnx onnxruntime transkun==2.0.1 moduleconf
  pip install git+https://github.com/CPJKU/beat_this
  deploy/export-piano-models.py <output folder> <small0.ckpt of Beat This!>
"""
import os
import sys

import moduleconf
import numpy as np
import onnxruntime as ort
import torch
import torchaudio
import transkun
from beat_this.inference import load_model

out, beat_checkpoint = sys.argv[1:]
os.makedirs(out, exist_ok=True)


def export(model, args, name, inputs, outputs, dynamic=None):
    """Writes one graph and compares it with PyTorch."""
    path = f"{out}/{name}"
    with torch.no_grad():
        torch.onnx.export(model, args, path, input_names=inputs, output_names=outputs, opset_version=17, dynamic_axes=dynamic, dynamo=False)
        reference = model(*args)
    got = ort.InferenceSession(path, providers=["CPUExecutionProvider"]).run(None, {n: a.numpy() for n, a in zip(inputs, args)})
    for n, a, b in zip(outputs, got, reference):
        print(f"{name} {n}: largest difference {np.abs(a - b.numpy()).max():.2e}, largest value {np.abs(b.numpy()).max():.2e}")


def table(tensor, name):
    tensor.detach().numpy().astype("<f4").tofile(f"{out}/{name}")


# Transkun V2: features -> score matrix and context; heads -> velocity and times between frames.
folder = os.path.join(os.path.dirname(transkun.__file__), "pretrained")
conf = moduleconf.parseFromFile(os.path.join(folder, "2.0.conf"))["Model"]
model = conf.module.TransKun(conf=conf.config)
checkpoint = torch.load(os.path.join(folder, "2.0.pt"), map_location="cpu")
model.load_state_dict(checkpoint.get("best_state_dict", checkpoint.get("state_dict")), strict=False)
model.eval()
# Gradient checkpointing cannot be traced; the result is the same without it.
for m in model.modules():
    if hasattr(m, "useGradientCheckpoint"):
        m.useGradientCheckpoint = False
# Opset 17 has no diag_embed; the model only uses the main diagonal of the last dimension.
torch.diag_embed = lambda x, offset=0, dim1=-2, dim2=-1: x.unsqueeze(-1) * torch.eye(x.shape[-1], dtype=x.dtype)


class Main(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.backbone, self.scorer = model.backbone, model.scorer
        self.register_buffer("pitches", torch.tensor(model.targetMIDIPitch))

    def forward(self, features):
        ctx = self.backbone(features, outputIndices=self.pitches)
        score, _ = self.scorer(ctx)
        return score.flatten(-2, -1), ctx[0]


class Heads(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.velocity, self.times = model.velocityPredictor, model.refinedOFPredictor

    def forward(self, attr):
        return self.velocity(attr), self.times(attr)


export(Main(), (torch.rand(1, 691, 229, 6),), "transkun.onnx", ["features"], ["S", "ctx"])
export(Heads(), (torch.randn(64, 768),), "transkun-heads.onnx", ["attr"], ["vel", "of"], {n: {0: "n"} for n in ("attr", "vel", "of")})
features = model.framewiseFeatureExtractor
spectrogram = features.spectrogramExtractor
table(torch.cat([spectrogram.win.unsqueeze(0), spectrogram.winGen.get().t()], 0), "transkun-windows.f32")
table(features.freq2mels, "transkun-mel.f32")

# Beat This!, the small model.
beats = load_model(beat_checkpoint).eval()


class Beats(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.model = beats

    def forward(self, spect):
        r = self.model(spect)
        return r["beat"], r["downbeat"]


export(Beats(), (torch.rand(1, 1500, 128) * 3,), "beats-small0.onnx", ["spect"], ["beat", "downbeat"])
table(torchaudio.functional.melscale_fbanks(513, 30.0, 11000.0, 128, 22050, mel_scale="slaney"), "beats-mel.f32")
