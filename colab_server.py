"""OSTForge Colab Backend Server — powered by Facebook MusicGen (Hugging Face Transformers).

Serves both the `/api/music/*` endpoints and the built React SPA (`dist/`).
Designed for Google Colab (T4 / L4 / A100) and local GPU environments.
"""

from __future__ import annotations

import base64
import gc
import inspect
import io
import json
import os
import re
import threading
import time
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, List, Optional

import numpy as np
import scipy.io.wavfile as wavfile
import torch
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from PIL import Image, ImageFilter, ImageStat
from pydantic import BaseModel, Field

ROOT_DIR = Path(__file__).resolve().parent
DIST_DIR = ROOT_DIR / "dist"

PORT = int(os.environ.get("OSTFORGE_PORT", "8190"))
if Path("/content/hf_cache").is_dir():
    os.environ["HF_HOME"] = "/content/hf_cache"
    os.environ["HF_HUB_CACHE"] = "/content/hf_cache/hub"
MODEL_ID = os.environ.get("OSTFORGE_MODEL", "facebook/musicgen-stereo-medium")
ENGINE = "stable-audio" if "stable-audio" in MODEL_ID.lower() else "musicgen"
NATIVE_MAX_SECONDS = 47 if ENGINE == "stable-audio" else 30
STABLE_AUDIO_STEPS = int(os.environ.get("OSTFORGE_SA_STEPS", "100"))
DATA_DIR_ENV = os.environ.get("OSTFORGE_DATA", "").strip()
DATA_DIR = Path(DATA_DIR_ENV) if DATA_DIR_ENV else None
VISION_MODEL = os.environ.get("OSTFORGE_VISION_MODEL", "").strip()
ENABLE_BLIP = (
    os.environ.get("OSTFORGE_ENABLE_BLIP", "0").strip().lower() in {"1", "true", "yes"}
    or "blip" in VISION_MODEL.lower()
)
USE_QWEN_VL = "qwen" in VISION_MODEL.lower()
BLIP_MODEL_ID = (
    VISION_MODEL
    if "blip" in VISION_MODEL.lower()
    else os.environ.get("OSTFORGE_BLIP_MODEL", "Salesforce/blip-image-captioning-base")
)
QWEN_VL_MODEL_ID = (
    VISION_MODEL if USE_QWEN_VL else "Qwen/Qwen2.5-VL-3B-Instruct"
)

# ---------------------------------------------------------------------------
# Chinese -> English MusicGen Prompt Translation Maps
# ---------------------------------------------------------------------------
GENRE_MAP = {
    "暗黑奇幻 RPG": "dark fantasy action RPG video game soundtrack",
    "赛博科幻": "cyberpunk sci-fi futuristic video game soundtrack",
    "东方仙侠": "eastern xianxia fantasy martial arts video game soundtrack",
    "像素冒险": "retro 16-bit pixel adventure JRPG video game soundtrack",
    "史诗管弦": "epic cinematic orchestral AAA video game soundtrack",
    "末日废土": "post-apocalyptic wasteland survival video game soundtrack",
    "治愈独立": "cozy heartwarming indie adventure video game soundtrack",
}

MOOD_MAP = {
    "史诗壮阔": "epic, grand, heroic, soaring, triumphant",
    "压迫紧张": "tense, oppressive, ominous, suspenseful, urgent",
    "神秘空灵": "mysterious, ethereal, atmospheric, enigmatic",
    "悲壮史诗": "tragic, solemn, dramatic, emotional, poignant",
    "热血激昂": "intense, energetic, adrenaline-pumping, heroic, driving",
    "静谧治愈": "peaceful, gentle, warm, serene, nostalgic",
    "赛博冷冽": "cold, nocturnal, neon-lit, sleek, moody electronic",
}

INSTRUMENT_MAP = {
    "交响弦乐": "sweeping orchestral strings",
    "史诗铜管": "epic brass horns and trombones",
    "战鼓打击乐": "thunderous war drums and cinematic taiko percussion",
    "独奏钢琴": "expressive solo piano",
    "模拟合成器": "warm analog synthesizers and arpeggiated pads",
    "低音脉冲贝斯": "pulsing sub-bass and driving synth bass",
    "古筝琵琶": "traditional Chinese guzheng and pipa plucking",
    "竹笛箫声": "expressive Chinese bamboo flute (dizi and xiao)",
    "空灵女声吟唱": "ethereal wordless female vocalize",
    "史诗大合唱": "grand epic wordless choir",
    "8-bit 芯片音色": "8-bit chiptune square wave and retro synth leads",
    "原声吉他": "warm acoustic fingerstyle guitar",
}

VOCAL_MAP = {
    "instrumental": "strictly instrumental, no vocals, no lyrics",
    "choir": "with atmospheric wordless epic choir harmonic layer, no spoken lyrics",
    "theme_vocal": "with expressive melodic vocalize lead and rich cinematic arrangement",
}

# ---------------------------------------------------------------------------
# Model Singletons (Lazy-loaded & GPU-locked)
# ---------------------------------------------------------------------------
_gen_lock = threading.Lock()
_musicgen_processor: Any = None
_musicgen_model: Any = None
_stable_audio_pipe: Any = None
_musicgen_device: str = "cuda" if torch.cuda.is_available() else "cpu"
_musicgen_dtype = torch.float16 if torch.cuda.is_available() else torch.float32

_blip_processor: Any = None
_blip_model: Any = None


def _get_gpu_info() -> dict[str, Any]:
    if not torch.cuda.is_available():
        return {"device": "cpu", "gpu": "CPU (No CUDA)", "vramGb": 0.0}
    props = torch.cuda.get_device_properties(0)
    return {
        "device": "cuda",
        "gpu": torch.cuda.get_device_name(0),
        "vramGb": round(props.total_memory / (1024**3), 1),
    }


def _load_musicgen():
    global _musicgen_processor, _musicgen_model
    if _musicgen_model is not None and _musicgen_processor is not None:
        return _musicgen_processor, _musicgen_model

    from transformers import AutoProcessor, MusicgenForConditionalGeneration

    print(f"[OSTForge] Loading MusicGen model: {MODEL_ID} on {_musicgen_device} ({_musicgen_dtype})...")
    t0 = time.time()
    processor = AutoProcessor.from_pretrained(MODEL_ID)
    model = MusicgenForConditionalGeneration.from_pretrained(
        MODEL_ID,
        torch_dtype=_musicgen_dtype,
        low_cpu_mem_usage=True,
    )
    model.to(_musicgen_device)
    model.eval()
    _musicgen_processor = processor
    _musicgen_model = model
    print(f"[OSTForge] MusicGen loaded in {time.time() - t0:.1f}s")
    return _musicgen_processor, _musicgen_model


def _load_stable_audio():
    global _stable_audio_pipe
    if _stable_audio_pipe is not None:
        return _stable_audio_pipe

    from diffusers import StableAudioPipeline

    print(f"[OSTForge] Loading Stable Audio Open model: {MODEL_ID} on {_musicgen_device} ({_musicgen_dtype})...")
    t0 = time.time()
    pipe = StableAudioPipeline.from_pretrained(
        MODEL_ID,
        torch_dtype=_musicgen_dtype,
        low_cpu_mem_usage=True,
    )
    pipe = pipe.to(_musicgen_device)
    _stable_audio_pipe = pipe
    print(f"[OSTForge] Stable Audio Open loaded in {time.time() - t0:.1f}s")
    return _stable_audio_pipe


def _load_active_engine():
    if ENGINE == "stable-audio":
        return _load_stable_audio()
    return _load_musicgen()


def _load_blip():
    global _blip_processor, _blip_model
    if _blip_model is not None and _blip_processor is not None:
        return _blip_processor, _blip_model

    from transformers import BlipForConditionalGeneration, BlipProcessor

    print(f"[OSTForge] Loading BLIP captioner: {BLIP_MODEL_ID}...")
    processor = BlipProcessor.from_pretrained(BLIP_MODEL_ID)
    model = BlipForConditionalGeneration.from_pretrained(
        BLIP_MODEL_ID,
        torch_dtype=_musicgen_dtype,
    ).to(_musicgen_device)
    model.eval()
    _blip_processor = processor
    _blip_model = model
    return _blip_processor, _blip_model


# ---------------------------------------------------------------------------
# Prompt Builders
# ---------------------------------------------------------------------------
class CompositionPayload(BaseModel):
    title: Optional[str] = ""
    genre: str = "暗黑奇幻 RPG"
    scene: str = ""
    mood: str = "史诗壮阔"
    energy: int = Field(default=75, ge=0, le=100)
    bpm: int = Field(default=110, ge=50, le=200)
    musicalKey: str = "D Minor"
    instruments: List[str] = Field(default_factory=list)
    vocalMode: str = "instrumental"
    structure: List[str] = Field(default_factory=list)
    customPrompt: Optional[str] = ""
    durationSeconds: int = Field(default=30, ge=8, le=120)
    guidanceScale: float = Field(default=3.0, ge=1.0, le=8.0)
    imageBase64: Optional[str] = None
    imageMimeType: Optional[str] = None
    referenceAudioBase64: Optional[str] = None
    audioStrength: float = Field(default=0.55, ge=0.15, le=0.95)


class AnalyzeImagePayload(BaseModel):
    templateGenre: Optional[str] = None
    imageBase64: str
    imageMimeType: str = "image/jpeg"


class VariationPayload(BaseModel):
    originalParams: CompositionPayload
    originalPrompt: Optional[str] = ""
    variationType: str = "变奏"
    variationDirection: str
    targetBpm: Optional[int] = None
    targetEnergy: Optional[int] = None
    durationSeconds: Optional[int] = None
    referenceAudioBase64: Optional[str] = None
    audioStrength: float = Field(default=0.55, ge=0.15, le=0.95)


def _translate_instruments(instruments: List[str]) -> str:
    if not instruments:
        return "orchestral strings, cinematic brass, percussion"
    mapped = [INSTRUMENT_MAP.get(item, item) for item in instruments]
    return ", ".join(mapped)


def _energy_descriptor(energy: int) -> str:
    if energy >= 80:
        return "high-intensity, powerful, full dynamic impact, dramatic crescendo"
    if energy >= 55:
        return "medium-high driving momentum, clear rhythmic pulse, rich layers"
    if energy >= 35:
        return "moderate pacing, atmospheric, evolving motifs"
    return "calm, restrained, spacious, delicate, ambient"


STAGE_HINTS = {
    "氛围铺垫 Intro": "atmospheric intro",
    "主题动机展开": "theme development",
    "全编史诗高潮": "full epic climax",
    "余韵渐弱尾声": "fading outro",
    "压迫低音前奏": "ominous bass intro",
    "一阶段高速交锋": "fast combat",
    "短暂悬停喘息": "brief pause",
    "二阶段合唱爆发": "explosive choir finale",
    "独奏乐器引入": "solo intro",
    "弦乐铺底升华": "rising strings",
    "全景恢弘主旋律": "grand main theme",
    "回归宁静循环尾": "quiet looping outro",
    "极简脉冲入场": "minimal pulse",
    "层叠节奏加压": "layered rhythms",
    "危机警报推高": "alarm crescendo",
    "抽离隐匿收束": "subtle withdrawal",
}


def _scene_hints(params: CompositionPayload) -> list[str]:
    stages = [STAGE_HINTS.get(stage, stage) for stage in params.structure]
    return [
        f"scene: {params.scene.strip()}" if params.scene.strip() else "",
        (params.customPrompt or "").strip(),
        "arrangement: " + " then ".join(stages) if stages else "",
    ]


def build_musicgen_prompt(params: CompositionPayload, stage_hint: Optional[str] = None) -> str:
    genre_en = GENRE_MAP.get(params.genre, params.genre or "cinematic video game soundtrack")
    mood_en = MOOD_MAP.get(params.mood, params.mood or "epic, atmospheric")
    instruments_en = _translate_instruments(params.instruments)
    energy_en = _energy_descriptor(params.energy)
    vocal_en = VOCAL_MAP.get(params.vocalMode, VOCAL_MAP["instrumental"])

    parts = [
        f"{genre_en}, {mood_en}",
        f"{params.bpm} BPM, key of {params.musicalKey}",
        f"featuring {instruments_en}",
        energy_en,
        vocal_en,
        "high quality studio mastering, wide stereo mix",
    ]
    if stage_hint:
        parts.insert(1, f"musical section: {stage_hint}")

    parts.extend(_scene_hints(params))
    return ", ".join(p for p in parts if p)


def build_variation_prompt(payload: VariationPayload) -> str:
    orig = payload.originalParams
    bpm = payload.targetBpm if payload.targetBpm is not None else orig.bpm
    energy = payload.targetEnergy if payload.targetEnergy is not None else orig.energy
    genre_en = GENRE_MAP.get(orig.genre, orig.genre or "video game soundtrack")
    instruments_en = _translate_instruments(orig.instruments)
    energy_en = _energy_descriptor(energy)
    vocal_en = VOCAL_MAP.get(orig.vocalMode, VOCAL_MAP["instrumental"])

    parts = [
        f"{genre_en} adaptive theme variation",
        f"{bpm} BPM, key of {orig.musicalKey}",
        f"featuring {instruments_en}",
        energy_en,
        payload.variationDirection.strip(),
        *_scene_hints(orig),
        vocal_en,
        "high quality studio mastering, wide stereo mix",
    ]
    return ", ".join(p for p in parts if p)


# ---------------------------------------------------------------------------
# Audio Synthesis & Post-Processing
# ---------------------------------------------------------------------------
def _generate_segment(
    processor: Any,
    model: Any,
    prompt: str,
    seconds: float,
    guidance_scale: float = 3.0,
) -> tuple[np.ndarray, int]:
    """Generate a single MusicGen audio segment up to ~30 seconds.

    Returns `(audio_float32, sample_rate)` where `audio_float32` has shape `(samples, channels)`.
    """
    sample_rate = int(model.config.audio_encoder.sampling_rate)
    frame_rate = float(getattr(model.config.audio_encoder, "frame_rate", 50))
    # MusicGen single-pass limit is ~1503 tokens (~30s)
    max_new_tokens = max(128, min(1500, int(round(seconds * frame_rate))))

    inputs = processor(
        text=[prompt],
        padding=True,
        return_tensors="pt",
    ).to(_musicgen_device)

    with torch.inference_mode():
        audio_values = model.generate(
            **inputs,
            do_sample=True,
            guidance_scale=guidance_scale,
            max_new_tokens=max_new_tokens,
        )

    # Shape from transformers:
    # - mono: (batch=1, channels=1, samples)
    # - stereo: (batch=1, channels=2, samples)
    arr = audio_values[0].detach().float().cpu().numpy()
    if arr.ndim == 1:
        arr = arr[:, None]
    else:
        # (channels, samples) -> (samples, channels)
        arr = arr.T
    return arr, sample_rate


def _decode_reference_wav(
    audio_b64: str, target_sr: int, target_seconds: float
) -> torch.Tensor:
    """Decode base64 WAV to float32 stereo tensor of shape (1, 2, target_samples)."""
    raw = base64.b64decode(audio_b64)
    sr, data = wavfile.read(io.BytesIO(raw))

    if np.issubdtype(data.dtype, np.integer):
        max_val = float(np.iinfo(data.dtype).max)
        audio = data.astype(np.float32) / max_val
    else:
        audio = data.astype(np.float32)

    if audio.ndim == 1:
        audio = np.stack([audio, audio], axis=1)
    elif audio.shape[1] == 1:
        audio = np.repeat(audio, 2, axis=1)
    elif audio.shape[1] > 2:
        audio = audio[:, :2]

    # Resample if needed
    if sr != target_sr and len(audio) > 1:
        old_len = len(audio)
        new_len = max(1, int(round(old_len * (target_sr / float(sr)))))
        old_x = np.linspace(0.0, 1.0, old_len, dtype=np.float64)
        new_x = np.linspace(0.0, 1.0, new_len, dtype=np.float64)
        resampled = np.zeros((new_len, 2), dtype=np.float32)
        for ch in range(2):
            resampled[:, ch] = np.interp(new_x, old_x, audio[:, ch]).astype(np.float32)
        audio = resampled

    target_samples = max(1, int(round(target_seconds * target_sr)))
    if len(audio) > target_samples:
        audio = audio[:target_samples]
    elif len(audio) < target_samples:
        pad = np.zeros((target_samples - len(audio), 2), dtype=np.float32)
        audio = np.concatenate([audio, pad], axis=0)

    audio = np.clip(audio, -1.0, 1.0)
    # (samples, 2) -> (1, 2, samples)
    return torch.from_numpy(audio.T.copy()).unsqueeze(0)


def _generate_stable_audio_segment(
    pipe: Any,
    prompt: str,
    seconds: float,
    vocal_mode: str = "instrumental",
    guidance_scale: float = 7.0,
    reference_audio_b64: Optional[str] = None,
    audio_strength: float = 0.55,
) -> tuple[np.ndarray, int]:
    """Generate a single Stable Audio Open segment up to 47 seconds at 44.1 kHz stereo.

    When `reference_audio_b64` is provided, performs Audio-to-Audio latent remixing
    controlled by `audio_strength` (0.15 = very close to original, 0.90 = heavy remix).
    """
    sample_rate = int(getattr(pipe.vae, "sampling_rate", 44100))
    clamped_seconds = max(5.0, min(47.0, float(seconds)))
    negative_prompt = "low quality, distorted, muddy mix, harsh noise, clipping, spoken words"
    if vocal_mode == "instrumental":
        negative_prompt += ", vocals, singing, lyrics"

    call_kwargs: dict[str, Any] = {
        "prompt": prompt,
        "negative_prompt": negative_prompt,
        "num_inference_steps": STABLE_AUDIO_STEPS,
        "audio_end_in_s": clamped_seconds,
        "num_waveforms_per_prompt": 1,
        "guidance_scale": guidance_scale,
    }

    if reference_audio_b64:
        sig_params = inspect.signature(pipe.__call__).parameters
        if "initial_audio_waveforms" not in sig_params:
            raise ValueError("当前推理版本不支持参考音频，请更新 diffusers 或移除参考曲。")
        ref_tensor = _decode_reference_wav(
            reference_audio_b64, sample_rate, clamped_seconds
        ).to(device=_musicgen_device, dtype=pipe.vae.dtype)
        call_kwargs["initial_audio_waveforms"] = ref_tensor
        if "initial_audio_sampling_rate" in sig_params:
            call_kwargs["initial_audio_sampling_rate"] = sample_rate

        # Control remix strength by slicing the descending sigma schedule
        strength = max(0.15, min(0.95, float(audio_strength)))
        if "sigmas" in sig_params and hasattr(pipe.scheduler, "set_timesteps"):
            try:
                pipe.scheduler.set_timesteps(STABLE_AUDIO_STEPS, device=_musicgen_device)
                full_sigmas = pipe.scheduler.sigmas.detach().float().cpu().tolist()
                n_steps = len(full_sigmas) - 1
                if n_steps >= 10:
                    keep_steps = max(8, min(n_steps, int(round(n_steps * strength))))
                    start_idx = n_steps - keep_steps
                    sliced = full_sigmas[start_idx:-1]
                    if len(sliced) >= 4:
                        call_kwargs["sigmas"] = sliced
                        call_kwargs["num_inference_steps"] = len(sliced)
            except Exception as exc:
                print(f"[OSTForge] Warning: could not slice sigmas for strength={strength}: {exc}")
        print(
            f"[OSTForge] Running Stable Audio Audio-to-Audio (strength={strength:.2f}, steps={call_kwargs['num_inference_steps']})"
        )

    with torch.inference_mode():
        out = pipe(**call_kwargs)

    audio_tensor = out.audios[0].detach().float().cpu()
    arr = audio_tensor.numpy()
    if arr.ndim == 1:
        arr = arr[:, None]
    else:
        arr = arr.T
    return arr, sample_rate


def _crossfade_segments(segments: List[np.ndarray], sample_rate: int, fade_sec: float = 2.0) -> np.ndarray:
    if len(segments) == 1:
        return segments[0]

    fade_samples = int(fade_sec * sample_rate)
    result = segments[0]
    for nxt in segments[1:]:
        overlap = min(fade_samples, len(result) // 3, len(nxt) // 3)
        if overlap <= 0:
            result = np.concatenate([result, nxt], axis=0)
            continue
        t = np.linspace(0.0, np.pi / 2.0, overlap, dtype=np.float32)[:, None]
        fade_out = np.cos(t)
        fade_in = np.sin(t)
        blended = result[-overlap:] * fade_out + nxt[:overlap] * fade_in
        result = np.concatenate([result[:-overlap], blended, nxt[overlap:]], axis=0)
    return result


def _encode_wav_bytes(audio: np.ndarray, sample_rate: int) -> bytes:
    # Peak normalize to -0.5 dBFS to keep loudness consistent without clipping
    peak = float(np.max(np.abs(audio))) if audio.size else 0.0
    if peak > 1e-6:
        audio = audio * (0.94 / peak)
    audio = np.clip(audio, -1.0, 1.0)
    pcm16 = (audio * 32767.0).astype(np.int16)
    if pcm16.ndim == 2 and pcm16.shape[1] == 1:
        pcm16 = pcm16[:, 0]

    buf = io.BytesIO()
    wavfile.write(buf, sample_rate, pcm16)
    return buf.getvalue()


def _save_to_data_dir(wav_bytes: bytes, title: str, meta: dict[str, Any]) -> None:
    if DATA_DIR is None:
        return
    try:
        tracks_dir = DATA_DIR / "tracks"
        tracks_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        safe_title = re.sub(r"[^\w\u4e00-\u9fff-]+", "_", title or "ostforge")[:40].strip("_")
        stem = f"{stamp}_{safe_title or 'track'}"
        (tracks_dir / f"{stem}.wav").write_bytes(wav_bytes)
        (tracks_dir / f"{stem}.json").write_text(
            json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
        )
    except Exception as exc:
        print(f"[OSTForge] Warning: failed to persist track to {DATA_DIR}: {exc}")


def synthesize_track(
    base_prompt: str,
    duration_seconds: int,
    guidance_scale: float = 3.0,
    structure: Optional[List[str]] = None,
    vocal_mode: str = "instrumental",
    reference_audio_b64: Optional[str] = None,
    audio_strength: float = 0.55,
) -> tuple[bytes, int, float]:
    with _gen_lock:
        if ENGINE == "stable-audio":
            pipe = _load_stable_audio()
            # Stable Audio Open typically performs best with guidance_scale around 6-7
            sa_guidance = max(5.0, guidance_scale if guidance_scale > 4.0 else 7.0)
            max_native = 47.0
            chunk_len = 44.0

            def run_segment(
                seg_prompt: str, seg_sec: float, use_ref: bool = True
            ) -> tuple[np.ndarray, int]:
                return _generate_stable_audio_segment(
                    pipe,
                    seg_prompt,
                    seg_sec,
                    vocal_mode=vocal_mode,
                    guidance_scale=sa_guidance,
                    reference_audio_b64=reference_audio_b64 if use_ref else None,
                    audio_strength=audio_strength,
                )
        else:
            processor, model = _load_musicgen()
            max_native = 30.0
            chunk_len = 28.0

            def run_segment(
                seg_prompt: str, seg_sec: float, use_ref: bool = True
            ) -> tuple[np.ndarray, int]:
                return _generate_segment(
                    processor, model, seg_prompt, seg_sec, guidance_scale
                )

        # Single pass for <= native limit; multi-section crossfade for longer tracks
        if duration_seconds <= max_native:
            audio, sr = run_segment(base_prompt, float(duration_seconds), use_ref=True)
        else:
            fade_sec = 2.0
            num_chunks = max(2, int(np.ceil((duration_seconds + fade_sec) / (chunk_len - fade_sec))))
            num_chunks = min(num_chunks, 5)
            per_chunk = min(max_native, (duration_seconds + fade_sec * (num_chunks - 1)) / num_chunks)

            default_stages = [
                "atmospheric opening intro",
                "thematic development with fuller arrangement",
                "dramatic emotional climax peak",
                "resonant outro and resolution",
            ]
            segments: List[np.ndarray] = []
            sr = 44100 if ENGINE == "stable-audio" else 32000
            for idx in range(num_chunks):
                stages = structure or default_stages
                stage = stages[round(idx * (len(stages) - 1) / (num_chunks - 1))]
                stage_text = STAGE_HINTS.get(stage, stage)
                seg_prompt = f"{base_prompt}, {stage_text}"
                seg_audio, sr = run_segment(seg_prompt, per_chunk, use_ref=(idx == 0))
                segments.append(seg_audio)
            audio = _crossfade_segments(segments, sr, fade_sec=fade_sec)
            target_samples = int(duration_seconds * sr)
            if len(audio) > target_samples:
                audio = audio[:target_samples]

        wav_bytes = _encode_wav_bytes(audio, sr)
        actual_duration = round(len(audio) / float(sr), 2)

        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        gc.collect()
        return wav_bytes, sr, actual_duration


# ---------------------------------------------------------------------------
# Concept Image Local Atmosphere Analyzer (PIL + Optional BLIP)
# ---------------------------------------------------------------------------
def _analyze_image_locally(image: Image.Image, template_genre: Optional[str] = None) -> dict[str, Any]:
    rgb = image.convert("RGB").resize((256, 256))
    hsv = rgb.convert("HSV")
    arr = np.asarray(rgb, dtype=np.float32) / 255.0
    hsv_arr = np.asarray(hsv, dtype=np.float32) / 255.0

    brightness = float(np.mean(hsv_arr[:, :, 2]))
    saturation = float(np.mean(hsv_arr[:, :, 1]))
    contrast = float(np.std(hsv_arr[:, :, 2]))

    r_mean, g_mean, b_mean = float(arr[:, :, 0].mean()), float(arr[:, :, 1].mean()), float(arr[:, :, 2].mean())
    warmth = r_mean - b_mean

    edges = rgb.convert("L").filter(ImageFilter.FIND_EDGES)
    edge_energy = float(ImageStat.Stat(edges).mean[0]) / 255.0

    caption = ""
    if ENABLE_BLIP:
        try:
            with _gen_lock:
                blip_proc, blip_model = _load_blip()
                inputs = blip_proc(images=rgb, return_tensors="pt").to(
                    _musicgen_device, _musicgen_dtype
                )
                with torch.inference_mode():
                    out_ids = blip_model.generate(**inputs, max_new_tokens=30)
                caption = blip_proc.decode(out_ids[0], skip_special_tokens=True).strip()
        except Exception as exc:
            print(f"[OSTForge] BLIP caption skipped: {exc}")

    cap_lower = caption.lower()

    # Built-in scenes have known genres. Use the image statistics for dynamics
    # without letting a dark palette override the selected scene.
    def matches(genre: str, inferred: bool) -> bool:
        if template_genre in {"赛博科幻", "东方仙侠", "暗黑奇幻 RPG", "治愈独立", "史诗管弦"}:
            return template_genre == genre
        return inferred

    # Semantic + color heuristic mapping to OSTForge presets
    if matches("赛博科幻", any(k in cap_lower for k in ("cyber", "neon", "city", "robot", "futuristic", "sci-fi")) or (
        brightness < 0.45 and b_mean > r_mean + 0.06 and saturation > 0.35
    )):
        genre = "赛博科幻"
        mood = "赛博冷冽"
        musical_key = "F# Minor"
        bpm = int(112 + min(26, edge_energy * 80))
        energy = int(68 + min(24, contrast * 60))
        instruments = ["模拟合成器", "低音脉冲贝斯", "交响弦乐", "战鼓打击乐"]
        vocal_mode = "instrumental"
        title = "霓虹深渊序曲"
        scene = "赛博都市霓虹雨夜潜行与探索"
        custom_prompt = "Cold nocturnal synth pads, pulsing sub-bass, sleek cyberpunk atmosphere with cinematic tension."
    elif matches("东方仙侠", any(k in cap_lower for k in ("mountain", "temple", "mist", "cloud", "chinese", "bamboo", "pagoda")) or (
        0.42 <= brightness <= 0.72 and saturation < 0.32 and g_mean >= r_mean - 0.03
    )):
        genre = "东方仙侠"
        mood = "神秘空灵"
        musical_key = "A Minor"
        bpm = int(78 + min(18, edge_energy * 50))
        energy = int(46 + min(24, contrast * 55))
        instruments = ["古筝琵琶", "竹笛箫声", "交响弦乐", "空灵女声吟唱"]
        vocal_mode = "choir"
        title = "云海问剑录"
        scene = "云雾缭绕的仙山古道与秘境探索"
        custom_prompt = "Ethereal guzheng and bamboo flute melodies over lush strings, misty eastern fantasy atmosphere."
    elif matches("治愈独立", any(k in cap_lower for k in ("forest", "meadow", "village", "sunny", "flower", "garden", "cute")) or (
        brightness > 0.58 and warmth >= -0.02
    )):
        genre = "治愈独立"
        mood = "静谧治愈"
        musical_key = "G Major"
        bpm = int(84 + min(18, edge_energy * 45))
        energy = int(38 + min(20, saturation * 45))
        instruments = ["独奏钢琴", "原声吉他", "交响弦乐", "竹笛箫声"]
        vocal_mode = "instrumental"
        title = "微风与晨光小镇"
        scene = "温暖明亮的自然村落与悠闲探索"
        custom_prompt = "Warm acoustic guitar and gentle solo piano with airy strings, peaceful and nostalgic indie atmosphere."
    elif matches("暗黑奇幻 RPG", brightness < 0.36):
        genre = "暗黑奇幻 RPG"
        mood = "压迫紧张" if contrast > 0.22 else "悲壮史诗"
        musical_key = "D Minor"
        bpm = int(96 + min(34, edge_energy * 90))
        energy = int(72 + min(22, contrast * 65))
        instruments = ["交响弦乐", "史诗铜管", "战鼓打击乐", "史诗大合唱"]
        vocal_mode = "choir"
        title = "黑曜王城挽歌"
        scene = "阴郁宏大的暗黑古堡与 Boss 战前夕"
        custom_prompt = "Ominous orchestral strings, heavy war drums, dark brass swells and solemn epic choir."
    else:
        genre = "史诗管弦"
        mood = "史诗壮阔"
        musical_key = "C Minor"
        bpm = int(104 + min(28, edge_energy * 75))
        energy = int(66 + min(24, contrast * 60))
        instruments = ["交响弦乐", "史诗铜管", "战鼓打击乐", "独奏钢琴"]
        vocal_mode = "instrumental"
        title = "星海远征主题曲"
        scene = "宏大世界观主界面与史诗冒险启程"
        custom_prompt = "Sweeping cinematic orchestra with heroic brass fanfares, soaring strings and driving percussion."

    if caption:
        custom_prompt = f"Inspired by scene ({caption}): {custom_prompt}"

    return {
        "title": title,
        "genre": genre,
        "scene": scene,
        "mood": mood,
        "energy": max(15, min(98, energy)),
        "bpm": max(64, min(176, bpm)),
        "musicalKey": musical_key,
        "instruments": instruments,
        "vocalMode": vocal_mode,
        "customPrompt": custom_prompt,
    }


# ---------------------------------------------------------------------------
# FastAPI Application
# ---------------------------------------------------------------------------
app = FastAPI(title="OSTForge MusicGen Colab Server")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def _unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    return JSONResponse({"error": f"服务端异常：{exc}"}, status_code=500)


def _get_system_ram_gb() -> float:
    try:
        meminfo = Path("/proc/meminfo")
        if meminfo.is_file():
            for line in meminfo.read_text().splitlines():
                if line.startswith("MemTotal:"):
                    kb = int(line.split()[1])
                    return kb / (1024**2)
    except Exception:
        pass
    return 32.0


def _offload_audio_model_to_cpu() -> bool:
    """Free GPU VRAM (and CPU RAM on 12.7 GB Colab VMs) before loading Qwen2.5-VL."""
    global _musicgen_processor, _musicgen_model, _stable_audio_pipe
    if not torch.cuda.is_available():
        return False
    vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024**3)
    if vram_gb >= 22.0:
        return False
    ram_gb = _get_system_ram_gb()
    if ram_gb < 22.0:
        # Colab free T4 only has ~12.7 GiB CPU RAM: keeping Stable Audio in CPU RAM
        # while loading Qwen2.5-VL triggers Linux OOM killer. Unload completely and
        # lazy-reload from local SSD cache (/content/hf_cache) on next audio generation.
        had_model = (_musicgen_model is not None) or (_stable_audio_pipe is not None)
        _musicgen_processor = None
        _musicgen_model = None
        _stable_audio_pipe = None
        if had_model:
            gc.collect()
            torch.cuda.empty_cache()
        return False

    moved = False
    if _musicgen_model is not None:
        _musicgen_model.to("cpu")
        moved = True
    if _stable_audio_pipe is not None:
        _stable_audio_pipe.to("cpu")
        moved = True
    if moved:
        torch.cuda.empty_cache()
        gc.collect()
    return moved


def _restore_audio_model_to_gpu(was_moved: bool) -> None:
    if not was_moved or not torch.cuda.is_available():
        return
    if _musicgen_model is not None:
        _musicgen_model.to(_musicgen_device)
    if _stable_audio_pipe is not None:
        _stable_audio_pipe.to(_musicgen_device)


def _extract_json_object(text: str) -> Optional[dict[str, Any]]:
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        obj = json.loads(cleaned)
        if isinstance(obj, dict):
            return obj
    except Exception:
        pass
    match = re.search(r"\{[\s\S]*\}", cleaned)
    if match:
        try:
            obj = json.loads(match.group(0))
            if isinstance(obj, dict):
                return obj
        except Exception:
            pass
    return None


def _analyze_image_with_qwen_vl(image: Image.Image) -> dict[str, Any]:
    """Run Qwen2.5-VL-3B-Instruct on demand, then immediately free VRAM."""
    from transformers import AutoProcessor, Qwen2_5_VLForConditionalGeneration

    rgb = image.convert("RGB")
    # Limit resolution so visual token count stays compact & fast on T4
    rgb.thumbnail((512, 512), Image.Resampling.LANCZOS)

    prompt_text = "\n".join(
        [
            "你是一位资深 3A 游戏音乐总监。请仔细观察这张游戏概念图/场景截图，输出最匹配该画面的游戏配乐作曲参数。",
            "请严格只输出一个 JSON 对象，不要输出任何额外说明或 Markdown 标记。",
            "字段要求：",
            '- "title": 有电影感的中文原声标题（4-10字）',
            '- "genre": 必须从以下 7 项中选 1 项：暗黑奇幻 RPG、赛博科幻、东方仙侠、像素冒险、史诗管弦、末日废土、治愈独立',
            '- "scene": 简短中文场景定位（10-20字）',
            '- "mood": 必须从以下 7 项中选 1 项：史诗壮阔、压迫紧张、神秘空灵、悲壮史诗、热血激昂、静谧治愈、赛博冷冽',
            '- "energy": 整数（15-98）',
            '- "bpm": 整数（64-176）',
            '- "musicalKey": 英文调性，如 D Minor、C Minor、F# Minor、A Minor、G Major、E Phrygian',
            '- "instruments": 字符串数组，从以下乐器中选 3-5 项：交响弦乐、史诗铜管、战鼓打击乐、独奏钢琴、模拟合成器、低音脉冲贝斯、古筝琵琶、竹笛箫声、空灵女声吟唱、史诗大合唱、8-bit 芯片音色、原声吉他',
            '- "vocalMode": 只能是 instrumental、choir 或 theme_vocal 之一',
            '- "customPrompt": 1-2 句精炼英文（English）音乐生成提示词，描述该画面的配器层次、环境声景与情绪推进，适合直接喂给 Stable Audio / MusicGen',
        ]
    )

    with _gen_lock:
        moved_audio = _offload_audio_model_to_cpu()
        processor = None
        model = None
        try:
            t0 = time.time()
            print(f"[OSTForge] Loading {QWEN_VL_MODEL_ID} for concept image analysis...")
            processor = AutoProcessor.from_pretrained(
                QWEN_VL_MODEL_ID,
                min_pixels=256 * 28 * 28,
                max_pixels=512 * 28 * 28,
            )
            model = Qwen2_5_VLForConditionalGeneration.from_pretrained(
                QWEN_VL_MODEL_ID,
                torch_dtype=_musicgen_dtype,
                low_cpu_mem_usage=True,
            ).to(_musicgen_device)
            model.eval()

            messages = [
                {
                    "role": "user",
                    "content": [
                        {"type": "image", "image": rgb},
                        {"type": "text", "text": prompt_text},
                    ],
                }
            ]
            chat_text = processor.apply_chat_template(
                messages, tokenize=False, add_generation_prompt=True
            )
            inputs = processor(
                text=[chat_text],
                images=[rgb],
                padding=True,
                return_tensors="pt",
            ).to(_musicgen_device)

            with torch.inference_mode():
                generated_ids = model.generate(
                    **inputs,
                    max_new_tokens=320,
                    do_sample=False,
                )

            trimmed = generated_ids[0][inputs.input_ids.shape[1] :]
            raw_text = processor.decode(trimmed, skip_special_tokens=True).strip()
            print(f"[OSTForge] Qwen2.5-VL analysis done in {time.time() - t0:.1f}s")
        finally:
            del model
            del processor
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
            gc.collect()
            _restore_audio_model_to_gpu(moved_audio)

    parsed = _extract_json_object(raw_text)
    if not parsed:
        raise ValueError(f"Qwen2.5-VL 未返回有效 JSON：{raw_text[:200]}")

    fallback = _analyze_image_locally(image)

    def _pick_valid(val: Any, allowed: set[str], default: str) -> str:
        return val if isinstance(val, str) and val in allowed else default

    valid_instruments = set(INSTRUMENT_MAP.keys())
    raw_insts = parsed.get("instruments")
    clean_insts = (
        [i for i in raw_insts if isinstance(i, str) and i in valid_instruments]
        if isinstance(raw_insts, list)
        else []
    )
    if not clean_insts:
        clean_insts = fallback["instruments"]

    try:
        energy = max(15, min(98, int(parsed.get("energy", fallback["energy"]))))
    except Exception:
        energy = fallback["energy"]

    try:
        bpm = max(64, min(176, int(parsed.get("bpm", fallback["bpm"]))))
    except Exception:
        bpm = fallback["bpm"]

    return {
        "title": str(parsed.get("title") or fallback["title"]).strip()[:20],
        "genre": _pick_valid(parsed.get("genre"), set(GENRE_MAP.keys()), fallback["genre"]),
        "scene": str(parsed.get("scene") or fallback["scene"]).strip()[:60],
        "mood": _pick_valid(parsed.get("mood"), set(MOOD_MAP.keys()), fallback["mood"]),
        "energy": energy,
        "bpm": bpm,
        "musicalKey": str(parsed.get("musicalKey") or fallback["musicalKey"]).strip(),
        "instruments": clean_insts,
        "vocalMode": _pick_valid(
            parsed.get("vocalMode"),
            {"instrumental", "choir", "theme_vocal"},
            fallback["vocalMode"],
        ),
        "customPrompt": str(parsed.get("customPrompt") or fallback["customPrompt"]).strip(),
    }


@app.get("/api/health")
def health() -> dict[str, Any]:
    gpu_info = _get_gpu_info()
    loaded = (
        _stable_audio_pipe is not None
        if ENGINE == "stable-audio"
        else _musicgen_model is not None
    )
    return {
        "ok": True,
        "engine": ENGINE,
        "model": MODEL_ID,
        "nativeMaxSeconds": NATIVE_MAX_SECONDS,
        "supportsAudioToAudio": ENGINE == "stable-audio",
        "asyncJobs": True,
        "modelLoaded": loaded,
        "visionModel": VISION_MODEL or ("Salesforce/blip-image-captioning-base" if ENABLE_BLIP else "local-heuristic"),
        "blipEnabled": ENABLE_BLIP,
        "dataDir": str(DATA_DIR) if DATA_DIR else None,
        **gpu_info,
    }


@app.post("/api/music/analyze-image")
def analyze_image(payload: AnalyzeImagePayload) -> dict[str, Any]:
    try:
        raw = base64.b64decode(payload.imageBase64)
        img = Image.open(io.BytesIO(raw))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"无法解析上传的概念图：{exc}") from exc

    if USE_QWEN_VL:
        try:
            analysis = _analyze_image_with_qwen_vl(img)
            return {"analysis": analysis, "analyzer": QWEN_VL_MODEL_ID}
        except Exception as exc:
            print(f"[OSTForge] Qwen2.5-VL analysis failed, falling back to local heuristic: {exc}")

    analysis = _analyze_image_locally(img, payload.templateGenre)
    analyzer_name = BLIP_MODEL_ID if ENABLE_BLIP else "local-heuristic"
    return {"analysis": analysis, "analyzer": analyzer_name}


@app.post("/api/music/generate")
def generate_music(payload: CompositionPayload) -> dict[str, Any]:
    if not payload.genre and not (payload.customPrompt or "").strip():
        raise HTTPException(status_code=400, detail="请至少选择游戏题材或输入配乐描述。")

    resolved_prompt = build_musicgen_prompt(payload)
    try:
        wav_bytes, sample_rate, actual_duration = synthesize_track(
            base_prompt=resolved_prompt,
            duration_seconds=payload.durationSeconds,
            guidance_scale=payload.guidanceScale,
            structure=payload.structure,
            vocal_mode=payload.vocalMode,
            reference_audio_b64=payload.referenceAudioBase64,
            audio_strength=payload.audioStrength,
        )
    except torch.cuda.OutOfMemoryError as exc:
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        raise HTTPException(
            status_code=500,
            detail="GPU 显存不足（OOM），请尝试缩短生成时长或在 Colab ② 中切换更小的模型（如 musicgen-stereo-small / medium）。",
        ) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"{ENGINE} 生成失败：{exc}") from exc

    title = (payload.title or "").strip() or f"{payload.genre}_{payload.mood}"
    _save_to_data_dir(
        wav_bytes,
        title,
        {
            "title": title,
            "model": MODEL_ID,
            "sampleRate": sample_rate,
            "durationSeconds": actual_duration,
            "resolvedPrompt": resolved_prompt,
            "params": payload.model_dump(exclude={"imageBase64", "imageMimeType"}),
        },
    )

    audio_b64 = base64.b64encode(wav_bytes).decode("ascii")
    return {
        "audioDataUrl": f"data:audio/wav;base64,{audio_b64}",
        "mimeType": "audio/wav",
        "lyrics": "",
        "resolvedPrompt": resolved_prompt,
        "model": MODEL_ID,
        "sampleRate": sample_rate,
        "durationSeconds": actual_duration,
    }


@app.post("/api/music/variation")
def generate_variation(payload: VariationPayload) -> dict[str, Any]:
    if not payload.variationDirection.strip():
        raise HTTPException(status_code=400, detail="缺少变奏方向描述。")

    resolved_prompt = build_variation_prompt(payload)
    duration_seconds = payload.durationSeconds or payload.originalParams.durationSeconds or 30
    try:
        wav_bytes, sample_rate, actual_duration = synthesize_track(
            base_prompt=resolved_prompt,
            duration_seconds=duration_seconds,
            guidance_scale=payload.originalParams.guidanceScale,
            structure=payload.originalParams.structure,
            vocal_mode=payload.originalParams.vocalMode,
            reference_audio_b64=payload.referenceAudioBase64,
            audio_strength=payload.audioStrength,
        )
    except torch.cuda.OutOfMemoryError as exc:
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        raise HTTPException(
            status_code=500,
            detail="GPU 显存不足（OOM），请缩短时长或换用更小的模型。",
        ) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"{ENGINE} 变奏生成失败：{exc}") from exc

    title = f"{payload.originalParams.title or 'Track'}_{payload.variationType}"
    _save_to_data_dir(
        wav_bytes,
        title,
        {
            "title": title,
            "model": MODEL_ID,
            "variationType": payload.variationType,
            "sampleRate": sample_rate,
            "durationSeconds": actual_duration,
            "resolvedPrompt": resolved_prompt,
        },
    )

    audio_b64 = base64.b64encode(wav_bytes).decode("ascii")
    return {
        "audioDataUrl": f"data:audio/wav;base64,{audio_b64}",
        "mimeType": "audio/wav",
        "lyrics": "",
        "resolvedPrompt": resolved_prompt,
        "model": MODEL_ID,
        "sampleRate": sample_rate,
        "durationSeconds": actual_duration,
    }


# ---------------------------------------------------------------------------
# Async Background Jobs (Prevents Colab / Cloudflare 60s Reverse-Proxy Timeouts)
# ---------------------------------------------------------------------------
_jobs_lock = threading.Lock()
_jobs: dict[str, dict[str, Any]] = {}


def _prune_old_jobs() -> None:
    now = time.time()
    stale = [
        jid
        for jid, info in _jobs.items()
        if info["status"] != "running" and now - info["createdAt"] > 900
    ]
    for jid in stale:
        _jobs.pop(jid, None)


def _start_job(fn, arg) -> dict[str, str]:
    job_id = uuid.uuid4().hex
    with _jobs_lock:
        _prune_old_jobs()
        _jobs[job_id] = {
            "status": "running",
            "createdAt": time.time(),
            "result": None,
            "error": None,
        }

    def _runner() -> None:
        try:
            res = fn(arg)
            with _jobs_lock:
                if job_id in _jobs:
                    _jobs[job_id]["status"] = "done"
                    _jobs[job_id]["result"] = res
        except HTTPException as exc:
            with _jobs_lock:
                if job_id in _jobs:
                    _jobs[job_id]["status"] = "error"
                    _jobs[job_id]["error"] = str(exc.detail)
        except Exception as exc:
            with _jobs_lock:
                if job_id in _jobs:
                    _jobs[job_id]["status"] = "error"
                    _jobs[job_id]["error"] = f"生成任务异常：{exc}"

    threading.Thread(target=_runner, daemon=True).start()
    return {"jobId": job_id}


@app.post("/api/music/jobs/analyze-image")
def start_analyze_image_job(payload: AnalyzeImagePayload) -> dict[str, str]:
    return _start_job(analyze_image, payload)


@app.post("/api/music/jobs/generate")
def start_generate_music_job(payload: CompositionPayload) -> dict[str, str]:
    return _start_job(generate_music, payload)


@app.post("/api/music/jobs/variation")
def start_variation_job(payload: VariationPayload) -> dict[str, str]:
    return _start_job(generate_variation, payload)


@app.get("/api/music/jobs/{job_id}")
def get_music_job(job_id: str) -> dict[str, Any]:
    with _jobs_lock:
        job = _jobs.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="未找到对应任务或任务已过期，请重试。")
        status = job["status"]
        if status == "running":
            return {
                "status": "running",
                "elapsedSeconds": round(time.time() - job["createdAt"], 1),
            }
        # Pop finished job so large base64 audio payloads don't linger in RAM!
        finished = _jobs.pop(job_id)
    if finished["status"] == "error":
        return {"status": "error", "error": finished["error"] or "任务执行失败"}
    return {"status": "done", "result": finished["result"]}


# ---------------------------------------------------------------------------
# Static SPA Serving (dist/)
# ---------------------------------------------------------------------------
@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    if full_path.startswith("api/"):
        return JSONResponse({"error": "Not Found"}, status_code=404)

    if not DIST_DIR.is_dir():
        return JSONResponse(
            {
                "error": "前端尚未构建（缺少 dist/ 目录）。请先运行 npm install && npm run build。"
            },
            status_code=503,
        )

    requested = (DIST_DIR / full_path).resolve()
    if (
        full_path
        and requested.is_file()
        and str(requested).startswith(str(DIST_DIR.resolve()))
    ):
        return FileResponse(requested)

    index_html = DIST_DIR / "index.html"
    if index_html.is_file():
        return FileResponse(index_html)
    return JSONResponse({"error": "index.html not found in dist/"}, status_code=404)


if __name__ == "__main__":
    import uvicorn

    print(f"[OSTForge] Starting server on http://0.0.0.0:{PORT}")
    print(f"[OSTForge] Engine: {ENGINE} | Model: {MODEL_ID} | Device: {_musicgen_device} | DataDir: {DATA_DIR}")
    if os.environ.get("OSTFORGE_PRELOAD", "1") == "1":
        try:
            _load_active_engine()
        except Exception as exc:
            print(f"[OSTForge] Deferred model loading (will load on first request): {exc}")
    uvicorn.run(app, host="0.0.0.0", port=PORT, log_level="info")
