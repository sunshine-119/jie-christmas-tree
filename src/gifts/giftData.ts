import { NICKNAME } from '../core/nickname';

export interface GiftContent {
  id: string;
  title: string;
  message: string;
  note: string;
  color: string;
  icon: 'star' | 'gift' | 'heart' | 'spark' | 'moon';
  /** 商品图片，来自云端 shopping 目录 */
  image?: string;
}

/** 商品图统一走云端地址，文件名即展示名称。 */
const SHOPPING_IMAGE_BASE = 'https://file.v2.restarea.hzxsykj.cn/wxmp/xcx_images/xiaoting_img/shopping/';
const shoppingImage = (name: string): string => `${SHOPPING_IMAGE_BASE}${encodeURIComponent(name)}`;

/** 5 份树下礼物 + 1 份树顶星终极礼物。 */
export const GIFT_CONTENTS: readonly GiftContent[] = [
  {
    id: 'gift-chocolate',
    title: '比利时进口夹心巧克力',
    message: '把甜意留到拆开的这一刻，愿每一天都有一点小小的幸福。',
    note: `送给${NICKNAME} · 圣诞快乐`,
    color: '#ff7a8a',
    icon: 'gift',
    image: shoppingImage('比利时进口夹心巧克力.jpg'),
  },
  {
    id: 'gift-hat',
    title: '搞怪加长圣诞老人帽子',
    message: '戴上它，把今天过得像一场认真的庆祝。',
    note: `送给${NICKNAME} · 圣诞快乐`,
    color: '#5fd0b7',
    icon: 'spark',
    image: shoppingImage('搞怪加长圣诞老人帽子.jpg'),
  },
  {
    id: 'gift-apple',
    title: '圣诞老人苹果公仔',
    message: '平安夜的苹果，和一份不会缺席的惦记。',
    note: `送给${NICKNAME} · 平安喜乐`,
    color: '#7fa8ff',
    icon: 'heart',
    image: shoppingImage('圣诞老人苹果公仔.jpg'),
  },
  {
    id: 'gift-cookie',
    title: '糖霜曲奇饼干小礼盒',
    message: '把炉火、糖霜和圣诞的香气，都装进这个小盒子里。',
    note: `送给${NICKNAME} · 甜一点`,
    color: '#d79bff',
    icon: 'moon',
    image: shoppingImage('糖霜曲奇饼干小礼盒.jpg'),
  },
  {
    id: 'gift-plush',
    title: '一二布布圣诞限定毛绒公仔',
    message: '让它替我陪你，度过每一个柔软的夜晚。',
    note: `送给${NICKNAME} · 一直陪伴`,
    color: '#ffd36b',
    icon: 'gift',
    image: shoppingImage('一二布布圣诞限定毛绒公仔.jpg'),
  },
  {
    id: 'gift-bag',
    title: '终极礼物 · 树顶星',
    message: 'Disney挎手提剑桥百搭小挎包，交给最珍贵的你；树顶星也会一直为你亮着。',
    note: `送给${NICKNAME} · 所有心愿都会慢慢实现`,
    color: '#ffd36b',
    icon: 'star',
    image: shoppingImage('Disney挎手提剑桥百搭小挎包.jpg'),
  },
];
