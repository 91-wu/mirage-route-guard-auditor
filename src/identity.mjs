export const TOOL = 'MIRAGE';
export const VERSION = '0.1.0';
export const TAGLINE = '路由守卫只是一层帷幕。扯开它，看看后台有没有真实的锁。';

export const ACT_ORDER = ['ghost', 'mimic', 'mirage', 'dream', 'phantom'];

export const ACT_META = {
  ghost: {
    label: '幽灵',
    en: 'The Ghost',
    icon: '👻',
    blurb: '没有请柬的观众，直接从正门走进去。',
  },
  mimic: {
    label: '拟态',
    en: 'The Mimic',
    icon: '🎭',
    blurb: '寄居在 localStorage 里的替身，替真正的会话签字。',
  },
  mirage: {
    label: '蜃景',
    en: 'The Mirage',
    icon: '🌫️',
    blurb: '把路牌换一个大小写，看看门卫和路由器谁先眨眼。',
  },
  dream: {
    label: '梦游',
    en: 'The Dreamer',
    icon: '🕯️',
    blurb: '让鉴权服务在门口打个喷嚏；门卫会不会当作没看见？',
  },
  phantom: {
    label: '魅影',
    en: 'The Phantom',
    icon: '🔮',
    blurb: '在后台的回声里，寻找没有门卫的接口。',
  },
};

export const DEFAULT_NOTES = [
  'MIRAGE 只观察路由守卫的结果与配置好的接口标记；不会尝试爆破凭据，也不会保存响应正文。',
  '路由守卫不是授权边界。前台的门卫负责体验，真正的门锁必须在每个服务器接口上。',
  '仅用于你拥有或已获书面授权的系统。',
];
