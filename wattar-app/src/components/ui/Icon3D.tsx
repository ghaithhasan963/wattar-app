/**
 * Icon3D — أيقونات ثلاثية الأبعاد جاهزة (Fluent 3D بترخيص MIT) بألوان معدّلة لتطابق هوية وتر.
 * تُستخدم في الإجراءات السريعة والأقسام المميزة وشريط التبويبات.
 */
import React from 'react';
import { Image, ImageStyle, StyleProp } from 'react-native';

export type Icon3DName =
  | 'gamepad'
  | 'gift'
  | 'heart'
  | 'users'
  | 'tasks'
  | 'headphones'
  | 'chat'
  | 'gem'
  | 'trophy';

const SOURCES: Record<Icon3DName, number> = {
  gamepad: require('../../../assets/icons/ic-gamepad.png'),
  gift: require('../../../assets/icons/ic-gift.png'),
  heart: require('../../../assets/icons/ic-heart.png'),
  users: require('../../../assets/icons/ic-users.png'),
  tasks: require('../../../assets/icons/ic-tasks.png'),
  headphones: require('../../../assets/icons/ic-headphones.png'),
  chat: require('../../../assets/icons/ic-chat.png'),
  gem: require('../../../assets/icons/ic-gem.png'),
  trophy: require('../../../assets/icons/ic-trophy.png'),
};

export function Icon3D({
  name,
  size = 26,
  style,
}: {
  name: Icon3DName;
  size?: number;
  style?: StyleProp<ImageStyle>;
}) {
  return (
    <Image
      source={SOURCES[name]}
      resizeMode="contain"
      style={[{ width: size, height: size }, style]}
    />
  );
}
