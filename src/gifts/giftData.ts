import { NICKNAME } from '../core/nickname';

export interface GiftContent {
  id: string;
  title: string;
  message: string;
  note: string;
  color: string;
  icon: 'star' | 'gift' | 'heart' | 'spark' | 'moon';
}

/** 假装是礼物内容：后续接真实接口时替换这里即可，UI / 场景层不用改。 */
export const GIFT_CONTENTS: readonly GiftContent[] = [
  {
    id: 'wish-1',
    title: '第一份 · 星光心愿',
    message: '愿每一个夜晚，都有星光陪你入梦。',
    note: `来自${NICKNAME}的极光粒子圣诞树`,
    color: '#ff7a8a',
    icon: 'star',
  },
  {
    id: 'wish-2',
    title: '第二份 · 温柔时刻',
    message: '把今天的好心情，偷偷藏进这颗礼物里。',
    note: '希望你拆开时，嘴角是上扬的',
    color: '#5fd0b7',
    icon: 'heart',
  },
  {
    id: 'wish-3',
    title: '第三份 · 手作回忆',
    message: `这棵粒子树，是送给${NICKNAME}的专属星空。`,
    note: '每一颗粒子，都是一点点心意',
    color: '#7fa8ff',
    icon: 'spark',
  },
  {
    id: 'wish-4',
    title: '第四份 · 平安喜乐',
    message: '新的一年，愿你被世界温柔以待。',
    note: '不用急着长大，慢慢来就好',
    color: '#d79bff',
    icon: 'moon',
  },
  {
    id: 'wish-5',
    title: '终极礼物 · 树顶星',
    message: '树顶星为你点亮，所有心愿都会慢慢实现。',
    note: '这是最亮的一份，留给最珍贵的你',
    color: '#ffd36b',
    icon: 'star',
  },
];
