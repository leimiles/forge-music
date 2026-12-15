# OSTForge × MusicGen / Stable Audio Open on Google Colab

面向游戏开发者与音频设计师的深色录音棚级 AI 游戏配乐工作台，支持开源 **Facebook MusicGen** 与 **Stability AI Stable Audio Open 1.0** 双引擎部署在 **Google Colab**（无需自己的显卡，无需付费 API Key）。

| 笔记本 | 用途 | 一键开启 |
|---|---|---|
| **OSTForge_Colab** 🎵 | 完整网页版游戏配乐工作台：场景模板、15–120s 立体声配乐生成、概念图氛围解析、同主题变奏、Web Audio 实时混音/循环裁切与 A/B 同步对比 | [![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/leimiles/forge-music/blob/main/OSTForge_Colab.ipynb) |

> 建议始终从上方按钮打开：更新本仓库后按钮会自动指向最新版笔记本。

---

## 需要准备

- **Google Colab 运行时**：选择 **T4 GPU**（免费可用）或 **L4 / A100 GPU**。
- （可选）**Hugging Face 唯读令牌**：在 Colab 左侧栏「🔑 密钥」新增 `HF_TOKEN` 并开启「笔记本访问权限」，避免下载模型时被匿名限速。

## 支持的开源音乐模型

| 模型 ID | 引擎 | 采样率 / 单段最长 | 约占空间 | 推荐 GPU | 备注 |
|---|---|---|---|---|---|
| `facebook/musicgen-stereo-medium`（默认） | MusicGen (1.5B) | 32kHz 立体声 / 30s | ~3.3 GB | T4 / L4 | 免认证、均衡推荐 |
| `stabilityai/stable-audio-open-1.0` | Stable Audio Open | **44.1kHz 立体声 / 47s** | ~4.5 GB | T4 / L4 / A100 | 需 HF 同意协议 + `HF_TOKEN` |
| `facebook/musicgen-stereo-small` | MusicGen (300M) | 32kHz 立体声 / 30s | ~1.2 GB | T4 / 任意 GPU | 免认证、速度最快 |
| `facebook/musicgen-stereo-large` | MusicGen (3.3B) | 32kHz 立体声 / 30s | ~6.6 GB | L4 / A100 | 免认证、MusicGen 最高音质 |
| `facebook/musicgen-small` / `medium` / `large` | MusicGen 单声道 | 32kHz 单声道 / 30s | 1.2–6.6 GB | T4 / L4 / A100 | 轻量备选 |

---

## Colab 操作步骤

1. 点击上方 **Open in Colab** 按钮打开 `OSTForge_Colab.ipynb`。
2. 菜单栏进入「代码执行程序 → 更改运行时类型」，硬件加速器选择 **T4 GPU**（或 L4/A100）。
3. 由上往下依序运行：
   - **① 检查环境＋安装**：检查 GPU 与磁盘，拉取仓库代码，安装 Python/MusicGen 依赖并构建前端。
   - **② 下载模型**：在表单下拉框选择音乐模型（默认 `facebook/musicgen-stereo-medium`，或切到 `stabilityai/stable-audio-open-1.0`）以及看图模型（默认 `Qwen/Qwen2.5-VL-3B-Instruct`，解析完自动释放显存；也可切到轻量 `BLIP` 或 `none`）。可选勾选 `USE_DRIVE_CACHE` 将模型缓存到 Google Drive。
   - **③ 启动＋打开网页**：启动 `colab_server.py`（FastAPI + MusicGen）并通过 Colab 内置代理打开工作台；点击下方链接即可进入（即使显示为 `localhost` 也直接点）。生成音频默认自动备份至 `我的云端硬盘/OSTForge/tracks`。
   - **③-b（备援）**：若浏览器登录的 Google 账号与 Colab 不同，可运行此格通过 Cloudflare 临时公网地址访问（注意勿公开分享链接）。

---

## 本地运行 / 开发

如果你本机有 NVIDIA GPU（或 Apple Silicon / CPU 测试）：

```bash
# 1. 构建前端
npm install
npm run build

# 2. 安装 Python 依赖并启动 MusicGen 后端（同时托管前端 dist/）
pip install -r requirements-colab.txt
OSTFORGE_MODEL=facebook/musicgen-stereo-small python3 colab_server.py
```

访问 `http://localhost:8190` 即可使用。前端开发热更新模式下可同时运行 `python3 colab_server.py` 与 `npx vite`（`vite.config.ts` 已自动将 `/api` 代理至 `127.0.0.1:8190`）。

## 维护笔记本

`OSTForge_Colab.ipynb` 由 `tools/build_notebooks.py` 生成，修改 Colab 流程后请运行：

```bash
python3 tools/build_notebooks.py
```

## 工作台体验与验证

只体验编辑功能时，运行 `npx vite`，打开终端显示的本机地址，点击「载入示例音轨」。浏览器会合成一段 12 秒的示例音乐并存入本地作品库。也可以直接导入文件。作品库按浏览器和站点地址隔离，换地址、清理站点数据或关闭无痕窗口前，请下载需要保留的音频。

- 选中波形后，用左右方向键移动 1 秒，按住 Shift 移动 5 秒。空格播放或暂停。
- 开启循环后，拖动青色边界或输入起止秒数并按回车。此时 WAV 只导出选区，淡入淡出停用。「试听原声」会同时绕过试听和导出效果。「下载原文件」始终保留原始音频。
- A/B 使用两首原始音轨，按 A 或 B 切换。要比较两种混音，请先分别导出并重新导入。
- 连接 Python 后端后，点击概念图下的解析按钮更新参数，再生成配乐。模型对中文、指定时长与编曲结构的遵循程度会有差异。「停止等待」会断开浏览器请求，服务端可能继续计算。

### 自动交互回归

先启动工作台。在项目根目录运行下列命令，按实际地址设置 `STUDIO_URL`。如已安装 Edge 或 Chrome，可通过 `BROWSER_PATH` 指定可执行文件，跳过浏览器安装。

```bash
npm install --no-save --package-lock=false playwright
npx playwright install chromium
STUDIO_URL=http://127.0.0.1:5173 node tools/studio-smoke.cjs
```

脚本使用独立浏览器上下文，实际执行 Web Audio、IndexedDB、文件导入、下载与 WAV 检查，模拟生成服务的成功、断线、错误与重试。它不验证模型质量。可设置 `SHOTS` 为截图输出目录。
