import {ScenePreset, VariationPreset, VocalMode} from '../types/studio';

export const GAME_GENRES = [
  '暗黑奇幻 RPG',
  '赛博科幻',
  '东方仙侠',
  '史诗管弦',
  '像素冒险',
  '末日废土',
  '治愈独立',
] as const;

export const MOOD_OPTIONS = [
  '史诗壮阔',
  '压迫紧张',
  '神秘空灵',
  '悲壮史诗',
  '热血激昂',
  '静谧治愈',
  '赛博冷冽',
] as const;

export const MUSICAL_KEYS = [
  'D Minor',
  'C Minor',
  'A Minor',
  'E Minor',
  'F# Minor',
  'E Phrygian',
  'G Major',
  'C Major',
  'Eb Major',
  'Bb Major',
] as const;

export const INSTRUMENT_PALETTE = [
  '交响弦乐',
  '史诗铜管',
  '战鼓打击乐',
  '独奏钢琴',
  '模拟合成器',
  '低音脉冲贝斯',
  '古筝琵琶',
  '竹笛箫声',
  '空灵女声吟唱',
  '史诗大合唱',
  '8-bit 芯片音色',
  '原声吉他',
] as const;

export const STRUCTURE_PRESETS: Array<{id: string; label: string; stages: string[]}> = [
  {
    id: 'cinematic_arc',
    label: '经典过场起承转合',
    stages: ['氛围铺垫 Intro', '主题动机展开', '全编史诗高潮', '余韵渐弱尾声'],
  },
  {
    id: 'boss_escalation',
    label: 'Boss 二阶段狂暴递进',
    stages: ['压迫低音前奏', '一阶段高速交锋', '短暂悬停喘息', '二阶段合唱爆发'],
  },
  {
    id: 'open_world',
    label: '大世界主题漫游',
    stages: ['独奏乐器引入', '弦乐铺底升华', '全景恢弘主旋律', '回归宁静循环尾'],
  },
  {
    id: 'stealth_tension',
    label: '潜行侦察脉冲推进',
    stages: ['极简脉冲入场', '层叠节奏加压', '危机警报推高', '抽离隐匿收束'],
  },
];

export const VOCAL_MODE_OPTIONS: Array<{value: VocalMode; label: string; desc: string}> = [
  {value: 'instrumental', label: '纯器乐 OST', desc: '无歌词人声，适合局内与叙事背景'},
  {value: 'choir', label: '史诗合唱 / 吟唱', desc: '无词和声烘托宏大氛围'},
  {value: 'theme_vocal', label: '主题曲人声', desc: '带主唱旋律，适合片头/片尾曲'},
];

export const SCENE_PRESETS: ScenePreset[] = [
  {
    id: 'dark_citadel_boss',
    name: '黑曜石王城 · 终局 Boss',
    summary: '暗黑奇幻 · D Minor · 138 BPM',
    conceptImageUrl: '/src/assets/images/concept_dark_citadel_1796891403227.jpg',
    params: {
      title: '灰烬王座的挽歌',
      genre: '暗黑奇幻 RPG',
      scene: '火山悬崖上的黑曜石古堡，雷暴夜最终 Boss 对决',
      mood: '悲壮史诗',
      energy: 88,
      bpm: 138,
      musicalKey: 'D Minor',
      instruments: ['交响弦乐', '史诗铜管', '战鼓打击乐', '史诗大合唱'],
      vocalMode: 'choir',
      structure: ['压迫低音前奏', '一阶段高速交锋', '短暂悬停喘息', '二阶段合唱爆发'],
      customPrompt:
        '沉重低音提琴与哥特管风琴开场，中段切入急促弦乐顿弓与雷鸣战鼓，高潮爆发拉丁语感史诗混声合唱，末段留出庄严铜管余韵。',
      conceptImageUrl: '/src/assets/images/concept_dark_citadel_1796891403227.jpg',
    },
  },
  {
    id: 'cyber_rain_overpass',
    name: '赛博雨夜 · 高架潜行',
    summary: '赛博科幻 · C Minor · 112 BPM',
    conceptImageUrl: '/src/assets/images/concept_cyber_rain_1796891403492.jpg',
    params: {
      title: '霓虹雨幕下的追踪者',
      genre: '赛博科幻',
      scene: '午夜暴雨中的巨型赛博都市立交桥，潜行与追逐交错',
      mood: '赛博冷冽',
      energy: 68,
      bpm: 112,
      musicalKey: 'C Minor',
      instruments: ['模拟合成器', '低音脉冲贝斯', '交响弦乐', '战鼓打击乐'],
      vocalMode: 'instrumental',
      structure: ['极简脉冲入场', '层叠节奏加压', '危机警报推高', '抽离隐匿收束'],
      customPrompt:
        '类似银翼杀手质感的宽广模拟合成器 Pad 与深沉 Sub-Bass 脉冲，穿插冷冽金属打击乐与逐渐紧张的电子琶音推进。',
      conceptImageUrl: '/src/assets/images/concept_cyber_rain_1796891403492.jpg',
    },
  },
  {
    id: 'xianxia_cloud_peaks',
    name: '云海仙阁 · 问剑序章',
    summary: '东方仙侠 · A Minor · 86 BPM',
    conceptImageUrl: '/src/assets/images/concept_xianxia_peaks_1796891405604.jpg',
    params: {
      title: '青崖云海问剑行',
      genre: '东方仙侠',
      scene: '黄昏云海之上的悬崖仙宫，御剑启程的过场主题曲',
      mood: '神秘空灵',
      energy: 56,
      bpm: 86,
      musicalKey: 'A Minor',
      instruments: ['古筝琵琶', '竹笛箫声', '交响弦乐', '空灵女声吟唱'],
      vocalMode: 'choir',
      structure: ['独奏乐器引入', '弦乐铺底升华', '全景恢弘主旋律', '回归宁静循环尾'],
      customPrompt:
        '以清越竹笛与古筝泛音揭开云雾画卷，中段融入西方大编制弦乐与悠远女声吟唱托起壮阔山河感，尾声回归静谧五声调式。',
      conceptImageUrl: '/src/assets/images/concept_xianxia_peaks_1796891405604.jpg',
    },
  },
  {
    id: 'pixel_sky_odyssey',
    name: '浮空遗迹 · 像素冒险',
    summary: '像素冒险 · G Major · 126 BPM',
    params: {
      title: '星辉飞艇启航',
      genre: '像素冒险',
      scene: '日系复古 JRPG 浮空大陆探索与启程主旋律',
      mood: '热血激昂',
      energy: 74,
      bpm: 126,
      musicalKey: 'G Major',
      instruments: ['8-bit 芯片音色', '独奏钢琴', '交响弦乐', '原声吉他'],
      vocalMode: 'instrumental',
      structure: ['氛围铺垫 Intro', '主题动机展开', '全编史诗高潮', '余韵渐弱尾声'],
      customPrompt:
        '清脆芯片方波主旋律与现代交响弦乐、跃动钢琴融合，旋律朗朗上口充满探索勇气与怀旧感动。',
    },
  },
  {
    id: 'quiet_campfire_camp',
    name: '篝火营地 · 休整间奏',
    summary: '治愈独立 · C Major · 76 BPM',
    params: {
      title: '余烬与星夜',
      genre: '治愈独立',
      scene: '旅途间隙的森林篝火营地，角色对话与休整界面',
      mood: '静谧治愈',
      energy: 32,
      bpm: 76,
      musicalKey: 'C Major',
      instruments: ['独奏钢琴', '原声吉他', '交响弦乐'],
      vocalMode: 'instrumental',
      structure: ['独奏乐器引入', '弦乐铺底升华', '全景恢弘主旋律', '回归宁静循环尾'],
      customPrompt:
        '温暖近场指弹木吉他与柔和毛毡钢琴对话，大提琴长音轻柔托底，呼吸感极强，适合长时间停留不刺耳。',
    },
  },
];

export const VARIATION_PRESETS: VariationPreset[] = [
  {
    id: 'combat_escalation',
    label: '升级战斗高潮版',
    description: '保留主旋律基因，加快节奏并强化战鼓、铜管与弦乐张力',
    bpmDelta: 22,
    energyTarget: 92,
    directive:
      'Transform this theme into an intense high-stakes boss combat version. Keep the core harmonic identity and melodic motif, accelerate the drive with pounding taiko percussion, aggressive brass stabs, and urgent staccato strings.',
  },
  {
    id: 'exploration_calm',
    label: '转为安静探索版',
    description: '抽离重打击乐，以独奏乐器与环境铺底营造安全区/探索氛围',
    bpmDelta: -18,
    energyTarget: 34,
    directive:
      'Reimagine this theme as a serene, sparse ambient exploration version. Strip away heavy drums and aggressive brass, leaving delicate solo piano or acoustic textures, airy harmonic pads, and gentle melodic fragments.',
  },
  {
    id: 'retro_synth_rework',
    label: '像素 / 合成器重编',
    description: '将原曲主题转译为复古合成波与芯片融合的另类关卡版本',
    bpmDelta: 8,
    energyTarget: 76,
    directive:
      'Rearrange this exact musical theme into a modern retro-chiptune and analog synthwave hybrid soundtrack, featuring crisp arpeggiated synths, punchy electronic drums, and warm nostalgic lead lines.',
  },
  {
    id: 'tragic_cutscene',
    label: '悲壮过场变奏版',
    description: '放慢速度并强化弦乐咏叹与空灵合唱，适合剧情转折过场',
    bpmDelta: -14,
    energyTarget: 62,
    directive:
      'Adapt this theme into an emotional, poignant dramatic cutscene arrangement with expressive solo cello, swelling orchestral strings, distant reverberant choir, and deep bittersweet harmonic resolution.',
  },
];
