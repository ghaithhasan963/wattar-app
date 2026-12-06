/**
 * Icon3D — يعرض أيقونات SVG الأصلية (نصاً متجهياً بلا خلفية) عبر SvgXml.
 * الأيقونات المفقودة مؤقتاً (هدية/قلب/ماسة) تستخدم صور Fluent حتى تصل من المُنتج.
 */
import React from 'react';
import { Image, ImageStyle, StyleProp, ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { wattarSvg } from './WattarSvg';

export type Icon3DName =
  | 'gamepad'
  | 'users'
  | 'mic'
  | 'micOff'
  | 'crown'
  | 'trophy'
  | 'bell'
  | 'bellDot'
  | 'star'
  | 'chat'
  | 'music'
  | 'files'
  | 'folders'
  | 'home'
  | 'housePlus'
  | 'wallet'
  | 'user'
  | 'userRound'
  | 'userPlus'
  | 'userCog'
  | 'userSearch'
  | 'userCancel'
  | 'personGear'
  | 'planeJet'
  | 'planePropeller'
  | 'planeGlider'
  | 'headset'
  | 'shield'
  | 'verified'
  | 'sliders'
  | 'logout'
  | 'send'
  | 'bookmark'
  | 'hand'
  | 'scan'
  | 'dollar'
  | 'coins'
  | 'cashCoin'
  | 'personAdd'
  | 'swap'
  | 'withdraw'
  | 'topup'
  | 'history'
  | 'tasks'
  | 'headphones'
  | 'gift'
  | 'heart'
  | 'gem'
  | 'slotsBar'
  | 'slotsCherries'
  | 'slotsCrown'
  | 'slotsDiamond'
  | 'slotsGrapes'
  | 'slotsHeart'
  | 'slotsScatter'
  | 'slotsStar'
  | 'slots777'
  | 'slotsWild'
  | 'slotsClover'
  | 'slotsBellGold'
  | 'slotsCrownBig'
  | 'slotsLuckyCoin'
  | 'slotsCoin'
  | 'slotsOrange'
  | 'slotsChestOpen'
  | 'slotsWatermelon'
  | 'slotsWatermelonSlice';

const FALLBACK_PNG: Partial<Record<Icon3DName, number>> = {
  gift: require('../../../assets/icons/ic-gift.png'),
  heart: require('../../../assets/icons/ic-heart.png'),
  gem: require('../../../assets/icons/ic-gem.png'),
};

export function Icon3D({
  name,
  size = 26,
  style,
}: {
  name: Icon3DName;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const resolved = name === 'tasks' ? 'files' : name === 'headphones' ? 'music' : name;
  const xml = wattarSvg[resolved];
  if (xml) {
    return <SvgXml xml={xml} width={size} height={size} style={style} />;
  }
  const source = FALLBACK_PNG[resolved as Icon3DName];
  if (!source) return null;
  return <Image source={source} resizeMode="contain" style={[{ width: size, height: size }, style as StyleProp<ImageStyle>]} />;
}
