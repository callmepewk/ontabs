#!/usr/bin/env python3
"""Local Neural Stem Separation Worker for OnTabs using torchaudio HDEMUCS_HIGH_MUSDB_PLUS."""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
from typing import Any


def compute_si_sdr(ref: Any, est: Any) -> float:
    import numpy as np

    r = ref.astype(np.float64).ravel()
    e = est.astype(np.float64).ravel()
    n = min(len(r), len(e))
    r = r[:n] - np.mean(r[:n])
    e = e[:n] - np.mean(e[:n])
    denom = float(np.dot(r, r))
    if denom < 1e-12:
        return 0.0
    alpha = float(np.dot(e, r)) / denom
    proj = alpha * r
    noise = e - proj
    p_sig = float(np.dot(proj, proj))
    p_noi = float(np.dot(noise, noise))
    if p_noi < 1e-12:
        return 60.0
    return float(10.0 * math.log10(max(p_sig, 1e-12) / p_noi))


def compute_sdr(ref: Any, est: Any) -> float:
    import numpy as np

    r = ref.astype(np.float64).ravel()
    e = est.astype(np.float64).ravel()
    n = min(len(r), len(e))
    r = r[:n]
    e = e[:n]
    p_sig = float(np.dot(r, r))
    err = r - e
    p_err = float(np.dot(err, err))
    if p_err < 1e-12:
        return 60.0
    return float(10.0 * math.log10(max(p_sig, 1e-12) / p_err))


def separate_chunked_overlap_add(
    model: Any,
    waveform: Any,
    sample_rate: int,
    segment_seconds: float = 8.0,
    overlap_seconds: float = 1.0,
) -> Any:
    import torch

    total_samples = waveform.shape[1]
    seg_len = int(segment_seconds * sample_rate)
    ov_len = int(overlap_seconds * sample_rate)
    if total_samples <= seg_len:
        with torch.no_grad():
            ref = waveform.mean(0)
            mu = ref.mean()
            sd = ref.std() + 1e-8
            scaled = (waveform - mu) / sd
            out = model(scaled.unsqueeze(0))[0]
            return out * sd + mu

    hop = max(1, seg_len - ov_len)
    n_sources = len(model.sources)
    accum = torch.zeros((n_sources, waveform.shape[0], total_samples), dtype=torch.float32)
    weight_sum = torch.zeros((1, 1, total_samples), dtype=torch.float32)

    win = torch.hann_window(seg_len, periodic=False, dtype=torch.float32).clamp(min=1e-3)
    start = 0
    while start < total_samples:
        end = min(total_samples, start + seg_len)
        chunk = waveform[:, start:end]
        pad_right = seg_len - chunk.shape[1]
        if pad_right > 0:
            chunk = torch.nn.functional.pad(chunk, (0, pad_right))
        with torch.no_grad():
            ref = chunk.mean(0)
            mu = ref.mean()
            sd = ref.std() + 1e-8
            scaled = (chunk - mu) / sd
            out = model(scaled.unsqueeze(0))[0]
            out = out * sd + mu

        valid_len = end - start
        w = win[:valid_len].view(1, 1, valid_len)
        accum[:, :, start:end] += out[:, :, :valid_len] * w
        weight_sum[:, :, start:end] += w
        if end >= total_samples:
            break
        start += hop

    return accum / weight_sum.clamp(min=1e-6)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--input", type=str)
    parser.add_argument("--output-dir", type=str)
    parser.add_argument("--max-seconds", type=float, default=0.0)
    args = parser.parse_args()

    try:
        import numpy as np
        import soundfile as sf
        import torch
        import torchaudio
        from torchaudio.pipelines import HDEMUCS_HIGH_MUSDB_PLUS
    except Exception as exc:
        print(json.dumps({"available": False, "error": f"{type(exc).__name__}: {exc}"}))
        return 1

    if args.check:
        print(
            json.dumps(
                {
                    "available": True,
                    "provider": "TorchaudioHDemucsCPU",
                    "model": "HDEMUCS_HIGH_MUSDB_PLUS",
                    "sample_rate": HDEMUCS_HIGH_MUSDB_PLUS.sample_rate,
                    "sources": ["drums", "bass", "other", "vocals"],
                }
            )
        )
        return 0

    if not args.input or not args.output_dir:
        print(json.dumps({"status": "FAIL", "error": "--input and --output-dir are required"}))
        return 2

    t0 = time.perf_counter()
    input_path = os.path.realpath(args.input)
    output_dir = os.path.realpath(args.output_dir)
    if not os.path.isfile(input_path):
        print(json.dumps({"status": "FAIL", "error": "Input file does not exist"}))
        return 2
    if os.path.getsize(input_path) > 100 * 1024 * 1024:
        print(json.dumps({"status": "FAIL", "error": "Input file exceeds 100 MB safety limit"}))
        return 2

    info = sf.info(input_path)
    if info.samplerate < 8000 or info.samplerate > 192000:
        print(json.dumps({"status": "FAIL", "error": f"Unsupported sample rate: {info.samplerate}"}))
        return 2
    if info.channels < 1 or info.channels > 8:
        print(json.dumps({"status": "FAIL", "error": f"Unsupported channel count: {info.channels}"}))
        return 2

    data, sr = sf.read(input_path, dtype="float32", always_2d=True)
    max_sec = args.max_seconds if args.max_seconds and args.max_seconds > 0 else 600.0
    max_sec = min(max_sec, 600.0)
    data = data[: int(max_sec * sr), :]

    waveform = torch.from_numpy(data.T)
    if waveform.shape[0] == 1:
        waveform = waveform.repeat(2, 1)
    elif waveform.shape[0] > 2:
        waveform = waveform[:2, :]

    target_sr = HDEMUCS_HIGH_MUSDB_PLUS.sample_rate
    if sr != target_sr:
        waveform = torchaudio.functional.resample(waveform, sr, target_sr)
        sr = target_sr

    model = HDEMUCS_HIGH_MUSDB_PLUS.get_model()
    model.eval()
    sources = separate_chunked_overlap_add(model, waveform, sr)

    os.makedirs(output_dir, exist_ok=True)
    stems_meta: dict[str, Any] = {}
    reconstructed = np.zeros_like(waveform.numpy(), dtype=np.float32)

    for idx, name in enumerate(model.sources):
        arr = sources[idx].numpy()
        reconstructed += arr
        peak = float(np.max(np.abs(arr)))
        if peak >= 0.999:
            arr = arr * (0.98 / peak)
            peak = float(np.max(np.abs(arr)))
        rms = float(np.sqrt(np.mean(arr ** 2)))
        out_path = os.path.join(args.output_dir, f"{name}.wav")
        sf.write(out_path, arr.T, sr, subtype="PCM_16")
        stems_meta[name] = {
            "stemType": name,
            "path": out_path,
            "sampleRate": sr,
            "channels": int(arr.shape[0]),
            "durationSeconds": round(float(arr.shape[1]) / sr, 4),
            "rmsLevel": round(rms, 6),
            "peakLevel": round(peak, 6),
            "isAccompanimentLayer": name == "other",
        }

    orig_np = waveform.numpy()
    si_sdr = compute_si_sdr(orig_np, reconstructed)
    sdr = compute_sdr(orig_np, reconstructed)
    corr = float(np.corrcoef(orig_np.ravel(), reconstructed.ravel())[0, 1])
    elapsed = time.perf_counter() - t0
    dur = float(orig_np.shape[1]) / sr

    print(
        json.dumps(
            {
                "status": "PASS",
                "providerName": "TorchaudioHDemucsCPU",
                "sourceFile": args.input,
                "durationSeconds": round(dur, 4),
                "elapsedSeconds": round(elapsed, 3),
                "realTimeFactor": round(elapsed / max(dur, 1e-6), 3),
                "stems": stems_meta,
                "reconstructionFidelity": {
                    "siSdrDb": round(si_sdr, 3),
                    "sdrDb": round(sdr, 3),
                    "pearsonCorrelation": round(corr, 6),
                },
            }
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
