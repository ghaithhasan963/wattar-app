/**
 * Wattar — كتالوج مميزات المتجر (إطارات، تأثيرات دخول، فقاعات، صلاحيات، إضافات).
 * الكتالوج العميلي للعرض والمعاينة؛ الخادم هو مصدر الحقيقة عند تفعيل patch_store_features.sql.
 */

export type FeatureCategory = 'frames' | 'entry' | 'bubbles' | 'privileges' | 'cosmetics';

export type FeatureRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export interface StoreFeature {
  key: string;
  category: FeatureCategory;
  name_ar: string;
  desc_ar: string;
  emoji: string;
  price: number;
  rarity: FeatureRarity;
  sort_order: number;
  /** لونا معاينة التدرج */
  colorA: string;
  colorB: string;
}

export interface OwnedFeature {
  feature_key: string;
  equipped: boolean;
}

export const FEATURE_CATEGORY_LABELS: Record<FeatureCategory, string> = {
  frames: 'إطارات الأفاتار',
  entry: 'تأثيرات الدخول',
  bubbles: 'ألوان الفقاعات',
  privileges: 'صلاحيات وحمايات',
  cosmetics: 'إضافات شكلية',
};

/** فئات المقعد الواحد: تفعيل ميزة يلغي تفعيل أخريات من نفس الفئة. */
export const SINGLE_SLOT_CATEGORIES: FeatureCategory[] = ['frames', 'entry', 'bubbles'];

export const FEATURE_RARITY_LABELS: Record<FeatureRarity, string> = {
  common: 'شائعة',
  uncommon: 'غير شائعة',
  rare: 'نادرة',
  epic: 'ملحمية',
  legendary: 'أسطورية',
};

export const FEATURE_CATEGORY_EMOJI: Record<FeatureCategory, string> = {
  frames: '🖼️',
  entry: '🎬',
  bubbles: '💬',
  privileges: '🛡️',
  cosmetics: '✨',
};

export const STORE_FEATURES: StoreFeature[] = [
  // ============ إطارات الأفاتار (12) ============
  { key: 'frame_steel', category: 'frames', name_ar: 'إطار الصلب', desc_ar: 'إطار معدني متين حول صورتك', emoji: '🛡️', price: 600, rarity: 'common', sort_order: 1, colorA: '#9AA7B8', colorB: '#5A6878' },
  { key: 'frame_silver', category: 'frames', name_ar: 'إطار الفضة', desc_ar: 'لمعة فضية هادئة حول صورتك', emoji: '🥈', price: 1200, rarity: 'uncommon', sort_order: 2, colorA: '#D9E2EC', colorB: '#8A97A8' },
  { key: 'frame_rose', category: 'frames', name_ar: 'إطار الورد', desc_ar: 'حلقة وردية دافئة تلتف حول أفاتارك', emoji: '🌹', price: 1800, rarity: 'uncommon', sort_order: 3, colorA: '#FF9EB5', colorB: '#E86A8C' },
  { key: 'frame_emerald', category: 'frames', name_ar: 'إطار الزمرد', desc_ar: 'أخضر زمردي يلمع من بعيد', emoji: '💚', price: 2500, rarity: 'uncommon', sort_order: 4, colorA: '#46D49A', colorB: '#1E8F68' },
  { key: 'frame_neon', category: 'frames', name_ar: 'إطار النيون', desc_ar: 'توهج نيون حاد يلفت الأنظار', emoji: '⚡', price: 3500, rarity: 'rare', sort_order: 5, colorA: '#58D6C1', colorB: '#A947F5' },
  { key: 'frame_flame', category: 'frames', name_ar: 'إطار اللهب', desc_ar: 'شعلة دائمة تحيط بصورتك', emoji: '🔥', price: 5000, rarity: 'rare', sort_order: 6, colorA: '#FF9E5E', colorB: '#E0482E' },
  { key: 'frame_ice', category: 'frames', name_ar: 'إطار الجليد', desc_ar: 'بلورات ثلجية باردة حول أفاتارك', emoji: '❄️', price: 5000, rarity: 'rare', sort_order: 7, colorA: '#BEF0FF', colorB: '#5AB3D9' },
  { key: 'frame_rainbow', category: 'frames', name_ar: 'قوس قزح', desc_ar: 'سبعة ألوان تدور حول صورتك', emoji: '🌈', price: 8000, rarity: 'rare', sort_order: 8, colorA: '#FF9EB5', colorB: '#6FA8FF' },
  { key: 'frame_royal', category: 'frames', name_ar: 'الإطار الملكي', desc_ar: 'ذهب ملكي بزخرفة نبيلة', emoji: '👑', price: 12000, rarity: 'epic', sort_order: 9, colorA: '#F4BD55', colorB: '#B8860B' },
  { key: 'frame_diamond', category: 'frames', name_ar: 'إطار الماس', desc_ar: 'بريق ماسي يقطّر حول صورتك', emoji: '💎', price: 16000, rarity: 'epic', sort_order: 10, colorA: '#BEF0FF', colorB: '#DDB6FF' },
  { key: 'frame_galaxy', category: 'frames', name_ar: 'إطار المجرّة', desc_ar: 'نجوم وسدائم تدور حول أفاتارك', emoji: '🌌', price: 22000, rarity: 'legendary', sort_order: 11, colorA: '#A947F5', colorB: '#2B3A8F' },
  { key: 'frame_angel', category: 'frames', name_ar: 'هالة الملاك', desc_ar: 'هالة ضوئية طاهرة فوق صورتك', emoji: '😇', price: 30000, rarity: 'legendary', sort_order: 12, colorA: '#FFF3C4', colorB: '#F4BD55' },

  // ============ تأثيرات الدخول (10) ============
  { key: 'entry_spark', category: 'entry', name_ar: 'دخول البريق', desc_ar: 'بريق نجمي يرافق دخولك للغرفة', emoji: '✨', price: 1500, rarity: 'uncommon', sort_order: 1, colorA: '#F4BD55', colorB: '#FFDD88' },
  { key: 'entry_petals', category: 'entry', name_ar: 'دخول الورود', desc_ar: 'بتلات ورد تتناثر عند دخولك', emoji: '🌸', price: 2500, rarity: 'uncommon', sort_order: 2, colorA: '#FF9EB5', colorB: '#FFD1DC' },
  { key: 'entry_snow', category: 'entry', name_ar: 'دخول الثلج', desc_ar: 'ندف ثلج تسبق خطوتك', emoji: '☃️', price: 3500, rarity: 'rare', sort_order: 3, colorA: '#BEF0FF', colorB: '#FFFFFF' },
  { key: 'entry_fire', category: 'entry', name_ar: 'دخول النار', desc_ar: 'لهيب يعلن وصولك بصوت عالٍ', emoji: '🔥', price: 5000, rarity: 'rare', sort_order: 4, colorA: '#FF9E5E', colorB: '#E0482E' },
  { key: 'entry_bolt', category: 'entry', name_ar: 'دخول الصاعقة', desc_ar: 'برق يضرب مكان دخولك', emoji: '⚡', price: 6000, rarity: 'rare', sort_order: 5, colorA: '#6FA8FF', colorB: '#F4BD55' },
  { key: 'entry_butterfly', category: 'entry', name_ar: 'فراشات الدخول', desc_ar: 'فراشات ملونة تحوم حولك', emoji: '🦋', price: 7500, rarity: 'rare', sort_order: 6, colorA: '#DDB6FF', colorB: '#58D6C1' },
  { key: 'entry_crown', category: 'entry', name_ar: 'دخول التاج', desc_ar: 'تاج متساقط يهبط فوق رأسك', emoji: '👑', price: 12000, rarity: 'epic', sort_order: 7, colorA: '#F4BD55', colorB: '#B8860B' },
  { key: 'entry_wolf', category: 'entry', name_ar: 'روح الذئب', desc_ar: 'ذئب ضوئي يعوي ويصطف بجانبك', emoji: '🐺', price: 15000, rarity: 'epic', sort_order: 8, colorA: '#9AA7B8', colorB: '#2B3A8F' },
  { key: 'entry_dragon', category: 'entry', name_ar: 'نفَس التنين', desc_ar: 'تنين يطير ويثير الغبار عند دخولك', emoji: '🐉', price: 22000, rarity: 'legendary', sort_order: 9, colorA: '#46D49A', colorB: '#E0482E' },
  { key: 'entry_phoenix', category: 'entry', name_ar: 'دخول العنقاء', desc_ar: 'طائر النار يولد من رمادك كل مرة', emoji: '🦅', price: 28000, rarity: 'legendary', sort_order: 10, colorA: '#FF9E5E', colorB: '#A947F5' },

  // ============ ألوان الفقاعات (8) ============
  { key: 'bubble_teal', category: 'bubbles', name_ar: 'فقاعة الفيروز', desc_ar: 'لون فيروزي مميز لفقاعات رسائلك', emoji: '💬', price: 900, rarity: 'common', sort_order: 1, colorA: '#58D6C1', colorB: '#2E8F80' },
  { key: 'bubble_rose', category: 'bubbles', name_ar: 'فقاعة الورد', desc_ar: 'وردي دافئ لرسائلك الخاصة', emoji: '🌷', price: 1200, rarity: 'uncommon', sort_order: 2, colorA: '#FF9EB5', colorB: '#E86A8C' },
  { key: 'bubble_violet', category: 'bubbles', name_ar: 'فقاعة البنفسج', desc_ar: 'بنفسج ملكي يغلف كلامك', emoji: '💜', price: 1500, rarity: 'uncommon', sort_order: 3, colorA: '#A947F5', colorB: '#6B2FA8' },
  { key: 'bubble_ocean', category: 'bubbles', name_ar: 'فقاعة المحيط', desc_ar: 'أزرق محيطي عميق لرسائلك', emoji: '🌊', price: 2200, rarity: 'uncommon', sort_order: 4, colorA: '#6FA8FF', colorB: '#2B5FB8' },
  { key: 'bubble_sunset', category: 'bubbles', name_ar: 'فقاعة الغروب', desc_ar: 'تدرج غروب برتقالي ساحر', emoji: '🌅', price: 3000, rarity: 'rare', sort_order: 5, colorA: '#FF9E5E', colorB: '#E86A8C' },
  { key: 'bubble_emerald', category: 'bubbles', name_ar: 'فقاعة الزمرد', desc_ar: 'أخضر زمردي فاخر لكلامك', emoji: '🟢', price: 3500, rarity: 'rare', sort_order: 6, colorA: '#46D49A', colorB: '#1E8F68' },
  { key: 'bubble_gold', category: 'bubbles', name_ar: 'فقاعة الذهب', desc_ar: 'ذهب خالص لكل رسالة ترسلها', emoji: '💛', price: 6000, rarity: 'rare', sort_order: 7, colorA: '#F4BD55', colorB: '#B8860B' },
  { key: 'bubble_midnight', category: 'bubbles', name_ar: 'فقاعة منتصف الليل', desc_ar: 'ليل نجمي داكن بحدود مضيئة', emoji: '🌙', price: 9000, rarity: 'epic', sort_order: 8, colorA: '#2B3A8F', colorB: '#A947F5' },

  // ============ صلاحيات وحمايات (12) ============
  { key: 'priv_priority_mic', category: 'privileges', name_ar: 'أولوية المايك', desc_ar: 'تقدَم في طابور طلب المايك دائماً', emoji: '🎙️', price: 4000, rarity: 'uncommon', sort_order: 1, colorA: '#58D6C1', colorB: '#2E8F80' },
  { key: 'priv_unlimited_dms', category: 'privileges', name_ar: 'رسائل بلا حدود', desc_ar: 'راسل من تشاء دون قيود يومية', emoji: '✉️', price: 5000, rarity: 'uncommon', sort_order: 2, colorA: '#6FA8FF', colorB: '#2B5FB8' },
  { key: 'priv_name_glow', category: 'privileges', name_ar: 'توهج الاسم', desc_ar: 'اسمك يلمع بلون مميز في الغرف', emoji: '🌟', price: 6000, rarity: 'uncommon', sort_order: 3, colorA: '#F4BD55', colorB: '#FFDD88' },
  { key: 'priv_seat_lock', category: 'privileges', name_ar: 'قفل المقعد', desc_ar: 'مقعدك محفوظ ولا يُزاحم أثناء غيابك', emoji: '🔒', price: 8000, rarity: 'rare', sort_order: 4, colorA: '#9AA7B8', colorB: '#5A6878' },
  { key: 'priv_vip_queue', category: 'privileges', name_ar: 'طابور VIP', desc_ar: 'أولوية مطلقة في كل قوائم الانتظار', emoji: '⏩', price: 9000, rarity: 'rare', sort_order: 5, colorA: '#DDB6FF', colorB: '#A947F5' },
  { key: 'priv_free_join', category: 'privileges', name_ar: 'الصعود بلا إذن', desc_ar: 'ادخل غرف الطلبات مباشرة دون انتظار موافقة المضيف', emoji: '🚪', price: 12000, rarity: 'epic', sort_order: 6, colorA: '#46D49A', colorB: '#1E8F68' },
  { key: 'priv_room_link', category: 'privileges', name_ar: 'رابط غرفة خاص', desc_ar: 'رابط دائم خاص بك تدعو منه أصدقاءك', emoji: '🔗', price: 14000, rarity: 'epic', sort_order: 7, colorA: '#6FA8FF', colorB: '#58D6C1' },
  { key: 'priv_anti_mute', category: 'privileges', name_ar: 'مانع الكتم', desc_ar: 'لا يمكن كتمك في أي غرفة دردشة', emoji: '🤐', price: 15000, rarity: 'epic', sort_order: 8, colorA: '#FF9E5E', colorB: '#E0482E' },
  { key: 'priv_anti_kick', category: 'privileges', name_ar: 'درع الطرد', desc_ar: 'حماية من تصويت الطرد في الغرف', emoji: '🛡️', price: 18000, rarity: 'epic', sort_order: 9, colorA: '#9AA7B8', colorB: '#2B3A8F' },
  { key: 'priv_invisible_join', category: 'privileges', name_ar: 'الدخول الخفي', desc_ar: 'ادخل أي غرفة دون إظهار تنبيه الدخول', emoji: '👻', price: 24000, rarity: 'legendary', sort_order: 10, colorA: '#D9E2EC', colorB: '#8A97A8' },
  { key: 'priv_full_room', category: 'privileges', name_ar: 'دخول الممتلئة', desc_ar: 'مقعد إضافي لك حتى في الغرف الممتلئة', emoji: '🎟️', price: 26000, rarity: 'legendary', sort_order: 11, colorA: '#FF9EB5', colorB: '#A947F5' },
  { key: 'priv_founder', category: 'privileges', name_ar: 'لقب المؤسس', desc_ar: 'لقب دائم ذهبي بجانب اسمك في كل مكان', emoji: '🏅', price: 50000, rarity: 'legendary', sort_order: 12, colorA: '#F4BD55', colorB: '#B8860B' },

  // ============ إضافات شكلية (10) ============
  { key: 'cos_name_color', category: 'cosmetics', name_ar: 'لون الاسم', desc_ar: 'اختر لوناً خاصاً يظهر لاسمك في الملف', emoji: '🎨', price: 2000, rarity: 'uncommon', sort_order: 1, colorA: '#FF9EB5', colorB: '#58D6C1' },
  { key: 'cos_voice_waves', category: 'cosmetics', name_ar: 'موجات صوتية', desc_ar: 'موجات صوت متحركة عند كلامك', emoji: '💠', price: 2800, rarity: 'uncommon', sort_order: 2, colorA: '#58D6C1', colorB: '#6FA8FF' },
  { key: 'cos_typing_glow', category: 'cosmetics', name_ar: 'كتابة متلألئة', desc_ar: 'مؤشر كتابة متوهج يلفت الأنظار', emoji: '⌨️', price: 3200, rarity: 'rare', sort_order: 3, colorA: '#DDB6FF', colorB: '#A947F5' },
  { key: 'cos_mood_ring', category: 'cosmetics', name_ar: 'خاتم المزاج', desc_ar: 'حلقة مزاج تتغير لونها مع حالتك', emoji: '💍', price: 3600, rarity: 'rare', sort_order: 4, colorA: '#FF9E5E', colorB: '#46D49A' },
  { key: 'cos_avatar_pose', category: 'cosmetics', name_ar: 'وضعية متحركة', desc_ar: 'أفاتارك يتحرك بحركة لطيفة دائمة', emoji: '🕺', price: 5500, rarity: 'rare', sort_order: 5, colorA: '#F4BD55', colorB: '#FF9EB5' },
  { key: 'cos_profile_theme', category: 'cosmetics', name_ar: 'ثيم الملف', desc_ar: 'ثيم لوني خاص يغلف ملفك الشخصي', emoji: '🖼️', price: 7000, rarity: 'rare', sort_order: 6, colorA: '#A947F5', colorB: '#2B3A8F' },
  { key: 'cos_level_shield', category: 'cosmetics', name_ar: 'درع المستوى', desc_ar: 'يحمي مستواك من التراجع عند الغياب', emoji: '⚜️', price: 8500, rarity: 'epic', sort_order: 7, colorA: '#F4BD55', colorB: '#9AA7B8' },
  { key: 'cos_follow_effect', category: 'cosmetics', name_ar: 'تأثير المتابعة', desc_ar: 'احتفال لطيف عندما يتابعك أحدهم', emoji: '💫', price: 10000, rarity: 'epic', sort_order: 8, colorA: '#DDB6FF', colorB: '#F4BD55' },
  { key: 'cos_birthday', category: 'cosmetics', name_ar: 'حزمة عيد الميلاد', desc_ar: 'احتفال سنوي كامل في يوم ميلادك', emoji: '🎂', price: 12000, rarity: 'epic', sort_order: 9, colorA: '#FF9EB5', colorB: '#6FA8FF' },
  { key: 'cos_anniversary', category: 'cosmetics', name_ar: 'وسام الذكرى', desc_ar: 'وسام سنوي يزداد توهجاً مع بقائك', emoji: '🎖️', price: 20000, rarity: 'legendary', sort_order: 10, colorA: '#46D49A', colorB: '#F4BD55' },
];

/** الفئات المتاحة في فلتر المتجر. */
export const FEATURE_FILTERS: { key: FeatureCategory | 'all'; label: string }[] = [
  { key: 'all', label: 'الكل' },
  { key: 'frames', label: 'إطارات' },
  { key: 'entry', label: 'تأثيرات دخول' },
  { key: 'bubbles', label: 'فقاعات' },
  { key: 'privileges', label: 'صلاحيات' },
  { key: 'cosmetics', label: 'شكلية' },
];

export function getFeatureByKey(key: string): StoreFeature | undefined {
  return STORE_FEATURES.find((feature) => feature.key === key);
}
