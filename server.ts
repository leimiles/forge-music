import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {GoogleGenAI, Type} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      '尚未检测到有效的 Gemini API Key。请在右上角 Settings > Secrets 中配置已开通计费的 GEMINI_API_KEY 后再发起 AI 生成。'
    ) as Error & {statusCode?: number};
    err.statusCode = 400;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getLyriaClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      '尚未检测到有效的 Gemini API Key。请在右上角 Settings > Secrets 中配置已开通计费的 GEMINI_API_KEY 后再发起 AI 生成。'
    ) as Error & {statusCode?: number};
    err.statusCode = 400;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      apiVersion: 'v1beta',
      timeout: 300_000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(error: unknown): {status: number; message: string} {
  const errObj = error as {status?: number; statusCode?: number; message?: string};
  const status = errObj?.statusCode || errObj?.status || 500;
  const raw = errObj?.message || '未知服务端错误';

  if (status === 400 && raw.includes('尚未检测到有效')) {
    return {status: 400, message: raw};
  }
  if (
    status === 401 ||
    status === 403 ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('API_KEY_INVALID')
  ) {
    return {
      status: 403,
      message:
        'API Key 权限不足或无效，请在 Settings > Secrets 面板检查并确认已绑定有效的付费 Gemini API Key。',
    };
  }
  if (status === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        '当前 API Key 配额不足或未开通付费层。完整曲目生成（Lyria Pro）需要已启用计费的 API Key，请在 Settings > Secrets 中切换。',
    };
  }
  if (status === 404 || raw.includes('NOT_FOUND')) {
    return {
      status: 404,
      message: `请求的模型暂不可用：${raw}`,
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: `生成服务返回异常：${raw}`,
  };
}

interface CompositionPayload {
  title?: string;
  durationSeconds?: number;
  genre: string;
  scene: string;
  mood: string;
  energy: number;
  bpm: number;
  musicalKey: string;
  instruments: string[];
  vocalMode: string;
  structure: string[];
  customPrompt?: string;
  imageBase64?: string;
  imageMimeType?: string;
}

function buildGameOstPrompt(params: CompositionPayload): string {
  const energyLabel =
    params.energy >= 80
      ? 'high-intensity, dramatic, full dynamic impact'
      : params.energy >= 50
        ? 'medium-high driving momentum with clear dynamic contrast'
        : 'restrained, atmospheric, spacious and nuanced';

  const vocalInstruction =
    params.vocalMode === 'instrumental'
      ? 'Strictly instrumental game soundtrack with zero vocals or lyrics.'
      : params.vocalMode === 'choir'
        ? 'Include atmospheric wordless epic choir or ethereal vocalizations as a harmonic layer, no spoken lyrics.'
        : 'Full cinematic game theme song with expressive lead vocals and lyrical emotional arc.';

  const instrumentsList =
    Array.isArray(params.instruments) && params.instruments.length > 0
      ? params.instruments.join(', ')
      : 'orchestral strings, cinematic brass, percussion';

  const structureArc =
    Array.isArray(params.structure) && params.structure.length > 0
      ? params.structure.join(' -> ')
      : 'Atmospheric Intro -> Thematic Development -> Epic Climax -> Resonant Outro';

  const customPart = params.customPrompt?.trim()
    ? `Additional creative direction: ${params.customPrompt.trim()}.`
    : '';

  return [
    `Compose a ${params.durationSeconds ?? 30} second AAA video game original soundtrack (OST) piece.`,
    `Game Genre & World: ${params.genre}. Scene context: ${params.scene}.`,
    `Emotional Tone: ${params.mood}. Energy profile: ${energyLabel} (${params.energy}/100).`,
    `Musical Specifications: Tempo around ${params.bpm} BPM, Key of ${params.musicalKey}.`,
    `Featured Instrumentation: ${instrumentsList}.`,
    `Narrative Progression & Arrangement Arc: ${structureArc}. Ensure clear musical storytelling with evolving motifs, rich orchestration, clean stereo imaging, and studio mastering quality suitable for game cutscenes and main themes.`,
    vocalInstruction,
    customPart,
  ]
    .filter(Boolean)
    .join(' ');
}

async function generateLyriaTrack(
  ai: GoogleGenAI,
  prompt: string,
  imageBase64?: string,
  imageMimeType?: string
): Promise<{audioDataUrl: string; mimeType: string; lyrics: string}> {
  const parts: Array<
    {text: string} | {inlineData: {data: string; mimeType: string}}
  > = [{text: prompt}];

  if (imageBase64 && imageMimeType) {
    parts.push({
      inlineData: {
        data: imageBase64,
        mimeType: imageMimeType,
      },
    });
  }

  const stream = await ai.models.generateContentStream({
    model: 'lyria-3-pro-preview',
    contents: parts.length === 1 ? prompt : {parts},
  });

  const audioChunks: Buffer[] = [];
  let lyrics = '';
  let mimeType = 'audio/mpeg';

  for await (const chunk of stream) {
    const candidateParts = chunk.candidates?.[0]?.content?.parts;
    if (!candidateParts) continue;
    for (const part of candidateParts) {
      if (part.inlineData?.data) {
        if (audioChunks.length === 0 && part.inlineData.mimeType) {
          mimeType = part.inlineData.mimeType;
        }
        audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
      }
      if (part.text) {
        lyrics += part.text;
      }
    }
  }

  if (audioChunks.length === 0) {
    throw new Error('模型未返回有效音频流，请稍后重试或调整提示词。');
  }

  const audioBase64 = Buffer.concat(audioChunks).toString('base64');
  return {
    audioDataUrl: `data:${mimeType};base64,${audioBase64}`,
    mimeType,
    lyrics: lyrics.trim(),
  };
}

async function createServer() {
  const app = express();
  app.use(express.json({limit: '25mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(
        process.env.GEMINI_API_KEY &&
          process.env.GEMINI_API_KEY.trim() !== '' &&
          process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY'
      ),
    });
  });

  app.post('/api/music/analyze-image', async (req, res) => {
    try {
      const {imageBase64, imageMimeType} = req.body as {
        imageBase64?: string;
        imageMimeType?: string;
      };

      if (!imageBase64 || !imageMimeType) {
        res.status(400).json({error: '请提供有效的游戏概念图或截图。'});
        return;
      }

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                data: imageBase64,
                mimeType: imageMimeType,
              },
            },
            {
              text: [
                '你是一位资深 3A 游戏音乐总监。请分析这张游戏场景概念图/截图的视觉氛围、环境张力与世界观，输出一套最匹配该画面的游戏配乐作曲参数。',
                'genre 请从以下值中选最匹配的一项：暗黑奇幻 RPG、赛博科幻、东方仙侠、像素冒险、史诗管弦、末日废土、治愈独立。',
                'mood 请从以下值中选最匹配的一项：史诗壮阔、压迫紧张、神秘空灵、悲壮史诗、热血激昂、静谧治愈、赛博冷冽。',
                'musicalKey 请返回标准英文调性如 D Minor、C Minor、E Phrygian、G Major、A Minor、F# Minor。',
                'instruments 请从以下乐器中文名称中选 3-5 项：交响弦乐、史诗铜管、战鼓打击乐、独奏钢琴、模拟合成器、低音脉冲贝斯、古筝琵琶、竹笛箫声、空灵女声吟唱、史诗大合唱、8-bit 芯片音色、原声吉他。',
                'vocalMode 只能是 instrumental、choir 或 theme_vocal 之一。',
                'title 给这首配乐起一个有电影感的中文游戏原声标题（4-10字）。',
                'scene 用简短中文描述画面对应的游戏场景定位（如“黑曜石王城雨夜迎战前夕”）。',
                'customPrompt 用 1-2 句精炼中文描述配乐的听觉画面感、配器层次和情绪推进。',
              ].join('\n'),
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {type: Type.STRING},
              genre: {type: Type.STRING},
              scene: {type: Type.STRING},
              mood: {type: Type.STRING},
              energy: {type: Type.INTEGER},
              bpm: {type: Type.INTEGER},
              musicalKey: {type: Type.STRING},
              instruments: {
                type: Type.ARRAY,
                items: {type: Type.STRING},
              },
              vocalMode: {type: Type.STRING},
              customPrompt: {type: Type.STRING},
            },
            required: [
              'title',
              'genre',
              'scene',
              'mood',
              'energy',
              'bpm',
              'musicalKey',
              'instruments',
              'vocalMode',
              'customPrompt',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({analysis: parsed});
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  app.post('/api/music/generate', async (req, res) => {
    try {
      const payload = req.body as CompositionPayload;
      if (!payload || (!payload.genre && !payload.customPrompt)) {
        res.status(400).json({error: '请至少选择游戏题材或输入配乐描述。'});
        return;
      }

      const lyriaAi = getLyriaClient();
      const resolvedPrompt = buildGameOstPrompt(payload);
      const result = await generateLyriaTrack(
        lyriaAi,
        resolvedPrompt,
        payload.imageBase64,
        payload.imageMimeType
      );

      res.json({
        audioDataUrl: result.audioDataUrl,
        mimeType: result.mimeType,
        lyrics: result.lyrics,
        resolvedPrompt,
        model: 'lyria-3-pro-preview',
      });
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  app.post('/api/music/variation', async (req, res) => {
    try {
      const {
        originalParams,
        originalPrompt,
        variationType,
        variationDirection,
        targetBpm,
        targetEnergy,
      } = req.body as {
        originalParams: CompositionPayload;
        originalPrompt?: string;
        variationType: string;
        variationDirection: string;
        targetBpm?: number;
        targetEnergy?: number;
      };

      if (!originalParams || !variationDirection) {
        res.status(400).json({error: '缺少原曲参数或变奏方向描述。'});
        return;
      }

      const ai = getGeminiClient();

      // Use Gemini Hydrogen to craft a cohesive thematic variation prompt preserving original DNA
      const promptCraftResponse = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          'You are a lead AAA game composer adapting an existing game theme into a new adaptive state variation.',
          `Create ONE concise, vivid, studio-ready English music generation prompt (80-130 words) for a ${originalParams.durationSeconds ?? 30} second soundtrack variation.`,
          'Preserve the harmonic identity, key signature, and world flavor of the original theme while transforming rhythm, intensity, and arrangement according to the variation goal.',
          `Original Theme Spec: Genre=${originalParams.genre}, Scene=${originalParams.scene}, Mood=${originalParams.mood}, Key=${originalParams.musicalKey}, Original BPM=${originalParams.bpm}, Instruments=${(originalParams.instruments || []).join(', ')}, VocalMode=${originalParams.vocalMode}.`,
          originalPrompt ? `Original Prompt: ${originalPrompt}` : '',
          `Variation Mode: ${variationType}.`,
          `Target BPM: ${targetBpm ?? originalParams.bpm}, Target Energy: ${targetEnergy ?? originalParams.energy}/100.`,
          `User Variation Instruction: ${variationDirection}.`,
          'Output ONLY the final English music generation prompt with no preamble or markdown.',
        ]
          .filter(Boolean)
          .join('\n'),
      });

      const resolvedPrompt =
        promptCraftResponse.text?.trim() ||
        `${buildGameOstPrompt({
          ...originalParams,
          bpm: targetBpm ?? originalParams.bpm,
          energy: targetEnergy ?? originalParams.energy,
        })} Variation directive: ${variationDirection}`;

      const lyriaAi = getLyriaClient();
      const result = await generateLyriaTrack(lyriaAi, resolvedPrompt);

      res.json({
        audioDataUrl: result.audioDataUrl,
        mimeType: result.mimeType,
        lyrics: result.lyrics,
        resolvedPrompt,
        model: 'lyria-3-pro-preview',
      });
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);

    app.use('/{*splat}', async (req, res, next) => {
      try {
        const url = req.originalUrl;
        const indexPath = path.resolve(__dirname, 'index.html');
        let html = fs.readFileSync(indexPath, 'utf-8');
        html = await vite.transformIndexHtml(url, html);
        res.status(200).set({'Content-Type': 'text/html'}).end(html);
      } catch (e) {
        next(e);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OSTForge Studio server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start OSTForge server:', err);
  process.exit(1);
});
