#!/usr/bin/env python3
"""Generate OSTForge_Colab.ipynb for Google Colab deployment.

Usage:
    python3 tools/build_notebooks.py
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPO_URL = "https://github.com/leimiles/forge-music.git"
REPO_WEB = "https://github.com/leimiles/forge-music"


def md_cell(source: str) -> dict:
    return {
        "cell_type": "markdown",
        "metadata": {},
        "source": source,
    }


def code_cell(source: str) -> dict:
    return {
        "cell_type": "code",
        "metadata": {"cellView": "form"},
        "execution_count": None,
        "outputs": [],
        "source": source,
    }


def build_ostforge_colab() -> dict:
    intro_md = f"""# OSTForge 游戏配乐工作台｜Colab × MusicGen / Stable Audio Open 版

在 Google Colab 上用免费 **T4** 或 **L4 / A100 GPU** 跑开源 **Facebook MusicGen** 或 **Stability AI Stable Audio Open 1.0**，不用自己的显卡、无需付费 API Key，直接在浏览器里创作与后期精修游戏原声（OST）。

由上往下依序执行 ① → ② → ③ 即可。**执行阶段推荐选 T4（免费可用）或 L4 GPU**（`musicgen-stereo-large` 推荐 L4 / A100）。

| 步骤 | 做什么 |
|---|---|
| ① 检查环境＋安装 | 检查 GPU 与磁盘，拉取 OSTForge 代码并安装 Python 音频推理依赖（前端已预构建） |
| ② 下载模型 | 在下拉框任选 **Facebook MusicGen**（免认证）或 **Stability AI Stable Audio Open 1.0**（44.1kHz 立体声、单段最长 47s） |
| ③ 启动＋打开网页 | 启动 FastAPI 后端并加载模型，通过 Colab 内置代理直接打开工作台；生成作品可自动备份到 Google Drive |
| ③-b（备援） | 浏览器登录的 Google 账号与 Colab 不同时，改用 Cloudflare 临时公网网址 |
| 🔍 排查日志 | 出问题时查看 GPU 显存、内存和服务端日志 |

**⚠️ 使用 Stable Audio Open 1.0 的前置条件（仅选该模型时需要）**：
1. 先在 Hugging Face 登录并点击同意协议：<https://huggingface.co/stabilityai/stable-audio-open-1.0>
2. 在 Colab 左侧栏「🔑 密钥」新增 `HF_TOKEN`（唯读令牌）并开启「笔记本访问权限」。
（如果只用 Facebook MusicGen，无需以上步骤。）

最新版：<{REPO_WEB}>"""

    cell_1 = f"""#@title ① 检查环境＋安装依赖与构建前端（无 GPU 会直接停下）
import torch, shutil, subprocess, sys, os
from pathlib import Path

if not torch.cuda.is_available():
    raise RuntimeError('未检测到 GPU：请到「代码执行程序 → 更改运行时类型」选择 T4 / L4 / A100 GPU，再重跑这格')

vram_gb = round(torch.cuda.get_device_properties(0).total_memory / 2**30, 1)
free_gb = round(shutil.disk_usage('/content').free / 2**30, 1)
print('GPU:', torch.cuda.get_device_name(0), '| VRAM:', vram_gb, 'GiB | 可用磁盘:', free_gb, 'GiB')
if free_gb < 15:
    raise RuntimeError('磁盘可用空间不足 15 GiB，请更换运行时环境。')

try:
    from google.colab import userdata
    token = userdata.get('HF_TOKEN')
    if token:
        os.environ['HF_TOKEN'] = token
        print('✅ 已读取 HF_TOKEN')
except Exception:
    print('ℹ️ 未配置 HF_TOKEN，将使用匿名下载（一般足够，高峰期可能限速）')

APP = Path('/content/forge-music')
if not APP.exists():
    subprocess.run(['git', 'clone', '--depth', '1', '{REPO_URL}', str(APP)], check=True)
else:
    subprocess.run(['git', '-C', str(APP), 'pull', '--ff-only'], check=True)
print('OSTForge 版本', subprocess.check_output(['git', '-C', str(APP), 'rev-parse', '--short', 'HEAD'], text=True).strip())

print('📦 安装 Python / MusicGen 依赖...')
subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', '-r', str(APP / 'requirements-colab.txt')], check=True)

if (APP / 'dist' / 'index.html').is_file():
    print('✅ 检测到已预构建的前端 dist/，跳过 Node.js 构建')
else:
    node_bin = shutil.which('node')
    if not node_bin:
        print('📦 未检测到 Node.js，正在安装 Node 22...')
        subprocess.run('curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y -qq nodejs', shell=True, check=True)
    print('🔨 构建 OSTForge 前端 (Vite)...')
    for cmd in (['npm', 'install', '--no-audit', '--no-fund', '--legacy-peer-deps'], ['npm', 'run', 'build']):
        r = subprocess.run(cmd, cwd=str(APP), capture_output=True, text=True)
        if r.returncode != 0:
            print(r.stdout[-2000:], r.stderr[-2000:])
            raise RuntimeError(f'命令失败: {{cmd}}')

print('✅ 环境安装完成！PyTorch:', torch.__version__, '| CUDA:', torch.version.cuda)
"""

    cell_2 = """#@title ② 下载开源音乐模型（支持 Facebook MusicGen & Stability AI Stable Audio Open）
#@markdown 选择音频生成模型：
#@markdown - **Facebook MusicGen**（免认证）：T4 推荐 `musicgen-stereo-medium`；L4/A100 可选 `musicgen-stereo-large`。
#@markdown - **Stable Audio Open 1.0**（44.1kHz 立体声，单段最长 47s）：需先在 HF 同意协议并在左侧「🔑 密钥」配置 `HF_TOKEN`。
MODEL_ID = "facebook/musicgen-stereo-medium"  #@param ["facebook/musicgen-stereo-medium", "stabilityai/stable-audio-open-1.0", "facebook/musicgen-stereo-small", "facebook/musicgen-stereo-large", "facebook/musicgen-small", "facebook/musicgen-medium", "facebook/musicgen-large"]
#@markdown 仅 Stable Audio Open 生效：扩散推理步数（100 步质量/速度均衡，50 步更快，150 步更精细）。
STABLE_AUDIO_STEPS = 100  #@param {type:"slider", min:30, max:200, step:10}
#@markdown 选择视觉看图模型（用于「AI 解析画面并自动填参」，解析完自动释放显存，不占你本机磁盘）：
#@markdown - `Qwen/Qwen2.5-VL-3B-Instruct`（推荐，约 6 GB）：真正的多模态大模型，精准理解场景、氛围与乐器编配。
#@markdown - `Salesforce/blip-image-captioning-base`（轻量，约 1 GB）：基础英文看图描述。
#@markdown - `none`：不下载视觉模型，仅用本地色彩算法极速分析。
VISION_MODEL = "Qwen/Qwen2.5-VL-3B-Instruct"  #@param ["Qwen/Qwen2.5-VL-3B-Instruct", "Salesforce/blip-image-captioning-base", "none"]
#@markdown 可选：将模型备份到 Google Drive（⚠️ 免费 Google Drive 只有 15 GB，而 Stable Audio + Qwen2.5-VL 共需约 16 GB，**免费云盘请勿勾选**；Colab 默认直连 HF 下载速度可达 150MB/s，不勾选更快更稳）。
USE_DRIVE_CACHE = False  #@param {type:"boolean"}

import os, shutil, time
from pathlib import Path

LOCAL_HF_CACHE = Path('/content/hf_cache')
LOCAL_HF_CACHE.mkdir(parents=True, exist_ok=True)
os.environ['HF_HOME'] = str(LOCAL_HF_CACHE)
os.environ['HF_HUB_CACHE'] = str(LOCAL_HF_CACHE / 'hub')
# 强制覆盖当前 Python 会话中已导入的 huggingface_hub 缓存常量（无需重启会话也生效）
try:
    import huggingface_hub.constants as hf_const
    hf_const.HF_HOME = str(LOCAL_HF_CACHE)
    hf_const.HF_HUB_CACHE = str(LOCAL_HF_CACHE / 'hub')
    hf_const.HUGGINGFACE_HUB_CACHE = str(LOCAL_HF_CACHE / 'hub')
except Exception:
    pass

DRIVE_CACHE = None
if USE_DRIVE_CACHE:
    from google.colab import drive
    drive.mount('/content/drive')
    drive_free_gb = shutil.disk_usage('/content/drive').free / (1024**3)
    if drive_free_gb < 18.0:
        print(f'⚠️ Google Drive 剩余空间仅 {drive_free_gb:.1f} GiB（不足 18 GiB），为防止云盘写满导致模型文件损坏，已自动改用 Colab 本地高速磁盘缓存。')
    else:
        DRIVE_CACHE = Path('/content/drive/MyDrive/OSTForge_models/hf_cache_v2')
        DRIVE_CACHE.mkdir(parents=True, exist_ok=True)
        if any(DRIVE_CACHE.iterdir()):
            print('💾 正在从 Google Drive 同步模型缓存到本地高速磁盘...')
            shutil.copytree(DRIVE_CACHE, LOCAL_HF_CACHE, dirs_exist_ok=True)

CACHE_KW = {'cache_dir': str(LOCAL_HF_CACHE / 'hub')}
t0 = time.time()
print(f'⬇️ 正在拉取/验证音乐模型：{MODEL_ID} (缓存目录: {LOCAL_HF_CACHE}) ...')

if 'stable-audio' in MODEL_ID.lower():
    if not os.environ.get('HF_TOKEN'):
        raise RuntimeError(
            'Stable Audio Open 1.0 是 Hugging Face 受限模型：\\n'
            '1) 请先访问 https://huggingface.co/stabilityai/stable-audio-open-1.0 点击同意协议\\n'
            '2) 在 Colab 左侧「🔑 密钥」添加 HF_TOKEN 并开启笔记本访问权限，然后重跑 ① 和 ②。'
        )
    import torch
    from diffusers import StableAudioPipeline
    StableAudioPipeline.from_pretrained(MODEL_ID, torch_dtype=torch.float16, **CACHE_KW)
else:
    from transformers import AutoProcessor, MusicgenForConditionalGeneration
    AutoProcessor.from_pretrained(MODEL_ID, **CACHE_KW)
    MusicgenForConditionalGeneration.from_pretrained(MODEL_ID, **CACHE_KW)

if VISION_MODEL == 'Qwen/Qwen2.5-VL-3B-Instruct':
    import torch
    from transformers import AutoProcessor, Qwen2_5_VLForConditionalGeneration
    print(f'⬇️ 正在拉取/验证多模态看图模型：{VISION_MODEL} ...')
    AutoProcessor.from_pretrained(VISION_MODEL, **CACHE_KW)
    Qwen2_5_VLForConditionalGeneration.from_pretrained(VISION_MODEL, torch_dtype=torch.float16, **CACHE_KW)
elif VISION_MODEL == 'Salesforce/blip-image-captioning-base':
    from transformers import BlipProcessor, BlipForConditionalGeneration
    print(f'⬇️ 正在拉取/验证 BLIP 看图模型：{VISION_MODEL} ...')
    BlipProcessor.from_pretrained(VISION_MODEL, **CACHE_KW)
    BlipForConditionalGeneration.from_pretrained(VISION_MODEL, **CACHE_KW)
else:
    print('ℹ️ 未选择视觉模型，概念图解析将使用本地色彩算法。')

if DRIVE_CACHE is not None:
    print('💾 正在将校验通过的模型备份回 Google Drive...')
    shutil.copytree(LOCAL_HF_CACHE, DRIVE_CACHE, dirs_exist_ok=True)

print(f'✅ 模型准备完成，耗时 {time.time() - t0:.1f} 秒')
"""

    cell_3 = """#@title ③ 启动 OSTForge（MusicGen 后端）并打开网页工作台
#@markdown 运行后点击下方出现的链接即可打开工作台（显示 localhost 也直接点）。
#@markdown ⚠️ 浏览器需登录**与当前 Colab 相同的 Google 账号**；账号不同请改用下一格 ③-b。
#@markdown **自动备份生成音频到 Google Drive**：WAV 与元数据会保存到「我的云端硬盘/OSTForge/tracks」。
SAVE_TO_DRIVE = True  #@param {type:"boolean"}

import os, sys, time, subprocess, urllib.request, json
from pathlib import Path

APP = Path('/content/forge-music')
PORT = 8190

def wait_http(url, name, log_path, tries=180):
    for _ in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=3) as resp:
                data = json.loads(resp.read().decode('utf-8'))
                print(f'✅ {name} 已启动 | 模型: {data.get("model")} | GPU: {data.get("gpu")}')
                return
        except Exception:
            time.sleep(2)
    print(Path(log_path).read_text(encoding='utf-8', errors='ignore')[-3000:])
    raise RuntimeError(name + ' 启动失败，请查看上方日志')

if 'ostforge_proc' in globals() and ostforge_proc.poll() is None:
    ostforge_proc.terminate()
    ostforge_proc.wait()

DATA = Path('/content/ostforge_data')
if SAVE_TO_DRIVE:
    try:
        from google.colab import drive
        drive.mount('/content/drive')
        DATA = Path('/content/drive/MyDrive/OSTForge')
    except Exception as e:
        print('⚠️ 未挂载 Google Drive（', e, '），将改存临时目录：', DATA)
DATA.mkdir(parents=True, exist_ok=True)

env = dict(os.environ)
env['HF_HOME'] = '/content/hf_cache'
env['HF_HUB_CACHE'] = '/content/hf_cache/hub'
env['OSTFORGE_PORT'] = str(PORT)
env['OSTFORGE_MODEL'] = globals().get('MODEL_ID', 'facebook/musicgen-stereo-medium')
env['OSTFORGE_SA_STEPS'] = str(globals().get('STABLE_AUDIO_STEPS', 100))
env['OSTFORGE_DATA'] = str(DATA)
vision_choice = globals().get('VISION_MODEL', 'none')
env['OSTFORGE_VISION_MODEL'] = '' if vision_choice == 'none' else str(vision_choice)
env['OSTFORGE_PRELOAD'] = '1'

log_file = open('/content/ostforge.log', 'w')
ostforge_proc = subprocess.Popen(
    [sys.executable, 'colab_server.py'],
    cwd=str(APP),
    env=env,
    stdout=log_file,
    stderr=subprocess.STDOUT,
)

print('⏳ 正在加载 MusicGen 到 GPU（首次加载约需 15–40 秒）...')
wait_http(f'http://127.0.0.1:{PORT}/api/health', 'OSTForge MusicGen', '/content/ostforge.log', tries=180)
print('📁 作品备份目录：', DATA / 'tracks')

from google.colab import output
output.serve_kernel_port_as_window(PORT, anchor_text='🎵 打开 OSTForge 游戏配乐工作台')
"""

    cell_3b = """#@title ③-b（备援）使用 Cloudflare 临时公网网址打开 OSTForge
# ⚠️ 该网址无密码保护，任何拿到链接的人都可使用你的 Colab GPU，请勿公开分享。
import subprocess, re, time
from pathlib import Path

if not Path('/content/cloudflared').exists():
    subprocess.run([
        'wget', '-q', '-O', '/content/cloudflared',
        'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64'
    ], check=True)
    subprocess.run(['chmod', '+x', '/content/cloudflared'], check=True)

if 'cf_tun' in globals() and cf_tun.poll() is None:
    cf_tun.terminate()
    cf_tun.wait()

# 通道输出写入文件而非 PIPE，避免缓冲区塞满导致隧道卡死
open('/content/cloudflared.log', 'w').close()
cf_tun = subprocess.Popen(
    ['/content/cloudflared', 'tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:8190'],
    stdout=open('/content/cloudflared.log', 'a'),
    stderr=subprocess.STDOUT,
)

url = None
for _ in range(60):
    time.sleep(1)
    m = re.search(r'https://[a-z0-9-]+\\.trycloudflare\\.com', open('/content/cloudflared.log').read())
    if m:
        url = m.group(0)
        break
print('👉 OSTForge 访问地址：', url or '（未获取到网址，请检查 /content/cloudflared.log）')
"""

    cell_diag = """#@title 🔍 出问题时跑这格：查看 GPU、内存与 OSTForge 日志
import subprocess
from pathlib import Path

print(subprocess.run(['nvidia-smi'], capture_output=True, text=True).stdout)
print(subprocess.run(['free', '-g'], capture_output=True, text=True).stdout)
log_path = Path('/content/ostforge.log')
if log_path.exists():
    print('---- OSTForge Server Log (last 3000 chars) ----')
    print(log_path.read_text(encoding='utf-8', errors='ignore')[-3000:])
else:
    print('尚未找到 /content/ostforge.log')
"""

    return {
        "cells": [
            md_cell(intro_md),
            code_cell(cell_1),
            code_cell(cell_2),
            code_cell(cell_3),
            code_cell(cell_3b),
            code_cell(cell_diag),
        ],
        "metadata": {
            "accelerator": "GPU",
            "colab": {
                "provenance": [],
                "gpuType": "T4",
            },
            "kernelspec": {
                "name": "python3",
                "display_name": "Python 3",
            },
        },
        "nbformat": 4,
        "nbformat_minor": 0,
    }


def main() -> None:
    nb = build_ostforge_colab()
    out_path = ROOT / "OSTForge_Colab.ipynb"
    out_path.write_text(json.dumps(nb, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Wrote {out_path}")


if __name__ == "__main__":
    main()
