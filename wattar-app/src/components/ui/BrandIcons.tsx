/**
 * BrandIcons — أيقونات SVG ثلاثية الأبعاد بأسلوب «Glossy 3D» (حجم منفوخ + لمعان + ظل عمق)
 * مطابقة لأسلوب المرجع البصري: تدرجات شعاعية، لمعان أبيض علوي، ظل سفلي داكن.
 */
import React from 'react';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

interface IconProps {
  size?: number;
}

function uid(prefix: string) {
  return `${prefix}${React.useId().replace(/[^a-zA-Z0-9]/g, '')}`;
}

/* لمعان أبيض علوي — يُرسم فوق شكل الجسم لإحساس الحجم */
function glossGrad(id: string, strength = 0.85) {
  return (
    <RadialGradient id={id} cx="0.32" cy="0.16" r="0.62">
      <Stop offset="0" stopColor="#FFFFFF" stopOpacity={strength} />
      <Stop offset="0.55" stopColor="#FFFFFF" stopOpacity={strength * 0.25} />
      <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
    </RadialGradient>
  );
}

/* ========== ذراع الألعاب — بنفسجية منفوخة بأزرار سماوية ========== */
export function IconGamepad({ size = 26 }: IconProps) {
  const base = uid('gpB');
  const gloss = uid('gpG');
  const btn = uid('gpC');
  const body =
    'M6.6 5.8h10.8c3.4 0 6 2.8 6 6.3 0 4.6-2.5 8-5.3 8-1.5 0-2.4-1.1-3.2-2.3-.7-1-1.5-1.5-2.9-1.5s-2.2.5-2.9 1.5c-.8 1.2-1.7 2.3-3.2 2.3-2.8 0-5.3-3.4-5.3-8 0-3.5 2.6-6.3 6-6.3z';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Defs>
        <LinearGradient id={base} x1="4" y1="5" x2="20" y2="20">
          <Stop offset="0" stopColor="#D8B4FE" />
          <Stop offset="0.45" stopColor="#A855F7" />
          <Stop offset="1" stopColor="#6D28D9" />
        </LinearGradient>
        {glossGrad(gloss)}
        <RadialGradient id={btn} cx="0.35" cy="0.3" r="0.85">
          <Stop offset="0" stopColor="#CFFAFE" />
          <Stop offset="1" stopColor="#22D3EE" />
        </RadialGradient>
      </Defs>
      {/* ظل العمق السفلي */}
      <Path d={body} fill="#3B0764" opacity={0.55} transform="translate(0 1)" />
      <Path d={body} fill={`url(#${base})`} />
      <Path d={body} fill={`url(#${gloss})`} />
      {/* صليب الاتجاهات */}
      <G fill="#F5F3FF">
        <Rect x="4.3" y="10" width="2.1" height="5.8" rx="1" />
        <Rect x="2.5" y="11.9" width="5.8" height="2.1" rx="1" />
      </G>
      {/* أزرار سماوية بلمعة */}
      <Circle cx="17" cy="11.3" r="1.5" fill={`url(#${btn})`} />
      <Circle cx="19.5" cy="14" r="1.5" fill={`url(#${btn})`} />
      <Circle cx="16.5" cy="10.8" r="0.5" fill="#FFFFFF" />
      <Circle cx="19" cy="13.5" r="0.5" fill="#FFFFFF" />
    </Svg>
  );
}

/* ========== صندوق الهدايا — وردي بشريط ذهبي ========== */
export function IconGift({ size = 26 }: IconProps) {
  const box = uid('gfB');
  const lid = uid('gfL');
  const rib = uid('gfR');
  const gloss = uid('gfG');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Defs>
        <LinearGradient id={box} x1="6" y1="11" x2="18" y2="20">
          <Stop offset="0" stopColor="#F9A8D4" />
          <Stop offset="1" stopColor="#DB2777" />
        </LinearGradient>
        <LinearGradient id={lid} x1="4" y1="7" x2="20" y2="12">
          <Stop offset="0" stopColor="#FBCFE8" />
          <Stop offset="1" stopColor="#EC4899" />
        </LinearGradient>
        <LinearGradient id={rib} x1="11" y1="2" x2="13.5" y2="20">
          <Stop offset="0" stopColor="#FDE68A" />
          <Stop offset="0.5" stopColor="#FBBF24" />
          <Stop offset="1" stopColor="#D97706" />
        </LinearGradient>
        {glossGrad(gloss, 0.7)}
      </Defs>
      {/* الفيونكة */}
      <Circle cx="9" cy="5.6" r="2.3" stroke={`url(#${rib})`} strokeWidth="1.9" />
      <Circle cx="15" cy="5.6" r="2.3" stroke={`url(#${rib})`} strokeWidth="1.9" />
      {/* ظل الصندوق */}
      <Rect x="5.2" y="11.6" width="13.6" height="8.4" rx="2.2" fill="#9D174D" opacity={0.5} transform="translate(0 0.9)" />
      <Rect x="5.2" y="11.6" width="13.6" height="8.4" rx="2.2" fill={`url(#${box})`} />
      <Rect x="5.2" y="11.6" width="13.6" height="8.4" rx="2.2" fill={`url(#${gloss})`} />
      {/* الغطاء */}
      <Rect x="3.8" y="7.4" width="16.4" height="4.4" rx="1.9" fill={`url(#${lid})`} />
      <Rect x="3.8" y="7.4" width="16.4" height="4.4" rx="1.9" fill={`url(#${gloss})`} />
      {/* الشريط الذهبي */}
      <Rect x="10.9" y="7.4" width="2.2" height="12.6" fill={`url(#${rib})`} />
      <Rect x="3.8" y="8.9" width="16.4" height="1.4" fill={`url(#${rib})`} opacity={0.95} />
      {/* لمعات */}
      <Ellipse cx="7.6" cy="8.7" rx="3" ry="0.7" fill="#FFFFFF" opacity={0.55} />
      <Ellipse cx="8.2" cy="13.6" rx="2" ry="1" fill="#FFFFFF" opacity={0.3} />
    </Svg>
  );
}

/* ========== قلب لامع بجناحين (توأم الروح) ========== */
export function IconHeartWings({ size = 26 }: IconProps) {
  const heart = uid('hwH');
  const shine = uid('hwS');
  const wing = uid('hwW');
  const heartPath =
    'M12 20.6c-.35 0-.7-.12-.97-.35C7.2 16.9 4.4 13.9 4.4 10.7c0-2.5 1.9-4.4 4.3-4.4 1.3 0 2.5.6 3.3 1.7.8-1.1 2-1.7 3.3-1.7 2.4 0 4.3 1.9 4.3 4.4 0 3.2-2.8 6.2-6.63 9.55-.27.23-.62.35-.97.35z';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Defs>
        <RadialGradient id={heart} cx="0.35" cy="0.22" r="0.95">
          <Stop offset="0" stopColor="#FBCFE8" />
          <Stop offset="0.42" stopColor="#F472B6" />
          <Stop offset="1" stopColor="#BE185D" />
        </RadialGradient>
        <RadialGradient id={shine} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.9} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </RadialGradient>
        <LinearGradient id={wing} x1="1" y1="7" x2="23" y2="12">
          <Stop offset="0" stopColor="#F9A8D4" />
          <Stop offset="1" stopColor="#EC4899" />
        </LinearGradient>
      </Defs>
      {/* الجناحان */}
      <Path
        d="M4.4 9.9C2.8 9.4 1.8 8.2 1.8 6.8c0-.5.5-.8 1-.6 1.3.6 2.5.5 3.7-.1"
        stroke={`url(#${wing})`}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <Path
        d="M19.6 9.9c1.6-.5 2.6-1.7 2.6-3.1 0-.5-.5-.8-1-.6-1.3.6-2.5.5-3.7-.1"
        stroke={`url(#${wing})`}
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* ظل العمق */}
      <Path d={heartPath} fill="#9D174D" opacity={0.5} transform="translate(0 1)" />
      <Path d={heartPath} fill={`url(#${heart})`} />
      {/* لمعان علوي */}
      <Ellipse cx="8.9" cy="9.3" rx="2.7" ry="1.8" fill={`url(#${shine})`} transform="rotate(-26 8.9 9.3)" />
      <Circle cx="16.9" cy="11.6" r="0.8" fill="#FFFFFF" opacity={0.5} />
    </Svg>
  );
}

/* ========== بث مباشر — أيقونة البث اللامعة (إنشاء غرفة) ========== */
export function IconLiveGlow({ size = 26 }: IconProps) {
  const dot = uid('lvD');
  const arc = uid('lvA');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Defs>
        <RadialGradient id={dot} cx="0.35" cy="0.28" r="0.85">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.55" stopColor="#F3E8FF" />
          <Stop offset="1" stopColor="#C4B5FD" />
        </RadialGradient>
        <LinearGradient id={arc} x1="5" y1="4" x2="19" y2="20">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.5" stopColor="#F5E9FF" />
          <Stop offset="1" stopColor="#D8B4FE" />
        </LinearGradient>
      </Defs>
      {/* توهج خلفي للقوسين */}
      <Path d="M8.6 15.4a4.8 4.8 0 0 1 0-6.8" stroke="#FFFFFF" strokeOpacity={0.18} strokeWidth="4.4" strokeLinecap="round" />
      <Path d="M15.4 8.6a4.8 4.8 0 0 1 0 6.8" stroke="#FFFFFF" strokeOpacity={0.18} strokeWidth="4.4" strokeLinecap="round" />
      {/* الأقواس الداخلية */}
      <Path d="M9.3 14.7a3.8 3.8 0 0 1 0-5.4" stroke={`url(#${arc})`} strokeWidth="2.1" strokeLinecap="round" />
      <Path d="M14.7 9.3a3.8 3.8 0 0 1 0 5.4" stroke={`url(#${arc})`} strokeWidth="2.1" strokeLinecap="round" />
      {/* الأقواس الخارجية */}
      <Path d="M6.4 17.6a7.9 7.9 0 0 1 0-11.2" stroke={`url(#${arc})`} strokeOpacity={0.72} strokeWidth="1.9" strokeLinecap="round" />
      <Path d="M17.6 6.4a7.9 7.9 0 0 1 0 11.2" stroke={`url(#${arc})`} strokeOpacity={0.72} strokeWidth="1.9" strokeLinecap="round" />
      {/* النقطة المركزية */}
      <Circle cx="12" cy="12" r="2.9" fill={`url(#${dot})`} />
      <Circle cx="11.1" cy="11.1" r="0.95" fill="#FFFFFF" />
      {/* لمعة صغيرة */}
      <Circle cx="18.8" cy="5.2" r="0.7" fill="#FFFFFF" opacity={0.85} />
    </Svg>
  );
}

/* ========== مجتمع — ثلاثة أشخاص كريستاليين ========== */
export function IconUsersGlow({ size = 26 }: IconProps) {
  const backL = uid('uBL');
  const backR = uid('uBR');
  const head = uid('uH');
  const bodyF = uid('uBF');
  const shine = uid('uS');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Defs>
        <LinearGradient id={backL} x1="3" y1="7" x2="8" y2="20">
          <Stop offset="0" stopColor="#C4B5FD" />
          <Stop offset="1" stopColor="#6D28D9" />
        </LinearGradient>
        <LinearGradient id={backR} x1="15" y1="7" x2="21" y2="20">
          <Stop offset="0" stopColor="#C4B5FD" />
          <Stop offset="1" stopColor="#6D28D9" />
        </LinearGradient>
        <RadialGradient id={head} cx="0.32" cy="0.24" r="0.95">
          <Stop offset="0" stopColor="#DBEAFE" />
          <Stop offset="0.45" stopColor="#93C5FD" />
          <Stop offset="1" stopColor="#3B82F6" />
        </RadialGradient>
        <LinearGradient id={bodyF} x1="6" y1="13" x2="18" y2="21">
          <Stop offset="0" stopColor="#93C5FD" />
          <Stop offset="1" stopColor="#2563EB" />
        </LinearGradient>
        {glossGrad(shine, 0.9)}
      </Defs>
      {/* الخلفيان البنفسجيتان */}
      <Circle cx="5.2" cy="10" r="2.4" fill={`url(#${backL})`} />
      <Path d="M1 20.3c0-2.7 1.9-4.8 4.4-4.8 1 0 1.9.3 2.7.9-.9 1-1.5 2.3-1.7 3.9H1z" fill={`url(#${backL})`} />
      <Circle cx="18.8" cy="10" r="2.4" fill={`url(#${backR})`} />
      <Path d="M23 20.3c0-2.7-1.9-4.8-4.4-4.8-1 0-1.9.3-2.7.9.9 1 1.5 2.3 1.7 3.9H23z" fill={`url(#${backR})`} />
      {/* الأمامية الزرقاء اللامعة */}
      <Circle cx="12" cy="8.7" r="3.3" fill={`url(#${head})`} />
      <Circle cx="12" cy="8.7" r="3.3" fill={`url(#${shine})`} />
      <Path d="M5.6 20.4v-1c0-3.4 2.9-6.1 6.4-6.1s6.4 2.7 6.4 6.1v1z" fill={`url(#${bodyF})`} />
      <Path d="M5.6 19.4c0-3.4 2.9-6.1 6.4-6.1 1.7 0 3.3.7 4.5 1.8-.7-.3-1.5-.5-2.3-.5-3.5 0-6.4 2.7-6.4 6.1v-.3H5.6z" fill="#FFFFFF" opacity={0.22} />
      <Ellipse cx="10.4" cy="7.6" rx="1.3" ry="0.9" fill="#FFFFFF" opacity={0.75} />
    </Svg>
  );
}

/* ========== مهام — حافظة كريمية بنجمة ذهبية ومشبك وردي ========== */
export function IconTasks({ size = 26 }: IconProps) {
  const body = uid('tkB');
  const star = uid('tkS');
  const clip = uid('tkC');
  const starPath =
    'M12 9.2l1.5 3.1 3.4.5-2.5 2.3.6 3.4-3-1.6-3 1.6.6-3.4-2.5-2.3 3.4-.5z';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Defs>
        <LinearGradient id={body} x1="5" y1="4" x2="19" y2="21">
          <Stop offset="0" stopColor="#FFFBEB" />
          <Stop offset="0.6" stopColor="#FDE8C8" />
          <Stop offset="1" stopColor="#F5C078" />
        </LinearGradient>
        <RadialGradient id={star} cx="0.35" cy="0.28" r="0.95">
          <Stop offset="0" stopColor="#FEF3C7" />
          <Stop offset="0.5" stopColor="#FBBF24" />
          <Stop offset="1" stopColor="#D97706" />
        </RadialGradient>
        <LinearGradient id={clip} x1="9" y1="2" x2="15" y2="6">
          <Stop offset="0" stopColor="#F9A8D4" />
          <Stop offset="1" stopColor="#DB2777" />
        </LinearGradient>
      </Defs>
      {/* ظل العمق */}
      <Rect x="4.6" y="4" width="14.8" height="16.4" rx="2.8" fill="#B45309" opacity={0.4} transform="translate(0.8 1)" />
      <Rect x="4.6" y="4" width="14.8" height="16.4" rx="2.8" fill={`url(#${body})`} />
      {/* حافة يمنى أغمق */}
      <Path d="M17.6 4h.9a2.8 2.8 0 0 1 2.8 2.8V17.6a2.8 2.8 0 0 1-2.8 2.8h-.9z" fill="#E8A954" opacity={0.85} />
      {/* لمعان علوي */}
      <Rect x="4.6" y="4" width="14.8" height="3.4" rx="1.7" fill="#FFFFFF" opacity={0.4} />
      {/* المشبك الوردي */}
      <Rect x="8.7" y="2.3" width="6.6" height="3.6" rx="1.8" fill={`url(#${clip})`} />
      <Rect x="8.7" y="2.3" width="6.6" height="1.5" rx="0.75" fill="#FFFFFF" opacity={0.5} />
      {/* النجمة الذهبية */}
      <Path d={starPath} fill={`url(#${star})`} stroke="#B45309" strokeWidth={0.6} strokeLinejoin="round" />
      <Circle cx="10.5" cy="11.6" r="0.65" fill="#FFFFFF" opacity={0.85} />
      {/* سطر سفلي */}
      <Rect x="8.4" y="17.6" width="7.2" height="1.1" rx="0.55" fill="#D97706" opacity={0.4} />
    </Svg>
  );
}

/* ========== جوهرة VIP — ماسة مركبة بالوجوه ========== */
export function IconGemGlow({ size = 26 }: IconProps) {
  const f1 = uid('gm1');
  const f2 = uid('gm2');
  const f3 = uid('gm3');
  const f4 = uid('gm4');
  const f5 = uid('gm5');
  const spark = uid('gmS');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Defs>
        <LinearGradient id={f1} x1="7" y1="4" x2="12" y2="9.5">
          <Stop offset="0" stopColor="#E0F2FE" />
          <Stop offset="1" stopColor="#BAE6FD" />
        </LinearGradient>
        <LinearGradient id={f2} x1="7" y1="4" x2="3" y2="9.5">
          <Stop offset="0" stopColor="#7DD3FC" />
          <Stop offset="1" stopColor="#38BDF8" />
        </LinearGradient>
        <LinearGradient id={f3} x1="17" y1="4" x2="21.6" y2="9.5">
          <Stop offset="0" stopColor="#67E8F9" />
          <Stop offset="1" stopColor="#0EA5E9" />
        </LinearGradient>
        <LinearGradient id={f4} x1="7" y1="9.5" x2="12" y2="21">
          <Stop offset="0" stopColor="#3B82F6" />
          <Stop offset="1" stopColor="#1D4ED8" />
        </LinearGradient>
        <LinearGradient id={f5} x1="21.6" y1="9.5" x2="12" y2="21">
          <Stop offset="0" stopColor="#60A5FA" />
          <Stop offset="1" stopColor="#1E40AF" />
        </LinearGradient>
        <RadialGradient id={spark} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.95} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      {/* الوجوه */}
      <Path d="M7 3.8h10L12 9.5z" fill={`url(#${f1})`} />
      <Path d="M7 3.8 12 9.5H2.4z" fill={`url(#${f2})`} />
      <Path d="M17 3.8l4.6 5.7H12z" fill={`url(#${f3})`} />
      <Path d="M2.4 9.5h9.6L12 21.4z" fill={`url(#${f4})`} />
      <Path d="M21.6 9.5L12 21.4V9.5z" fill={`url(#${f5})`} />
      {/* حواف لامعة */}
      <Path d="M7 3.8h10M2.4 9.5h19.2M12 9.5V21.4M7 3.8l5 5.7 5-5.7" stroke="#FFFFFF" strokeOpacity={0.55} strokeWidth={0.5} strokeLinejoin="round" />
      <Path d="M7 3.8h10l4.6 5.7L12 21.4 2.4 9.5z" stroke="#1E40AF" strokeOpacity={0.35} strokeWidth={0.5} strokeLinejoin="round" />
      {/* بريق */}
      <Circle cx="8.4" cy="6.6" r="1.5" fill={`url(#${spark})`} />
      <Circle cx="8" cy="6.2" r="0.5" fill="#FFFFFF" />
    </Svg>
  );
}

/* ========== سماعات — بنفسجية بلمعان ذهبي ========== */
export function IconHeadphonesGlow({ size = 26 }: IconProps) {
  const band = uid('hpB');
  const cup = uid('hpC');
  const gold = uid('hpG');
  const shine = uid('hpS');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Defs>
        <LinearGradient id={band} x1="4" y1="3" x2="20" y2="14">
          <Stop offset="0" stopColor="#C4B5FD" />
          <Stop offset="0.5" stopColor="#A855F7" />
          <Stop offset="1" stopColor="#6D28D9" />
        </LinearGradient>
        <RadialGradient id={cup} cx="0.32" cy="0.24" r="0.95">
          <Stop offset="0" stopColor="#A5B4FC" />
          <Stop offset="0.55" stopColor="#6D28D9" />
          <Stop offset="1" stopColor="#4C1D95" />
        </RadialGradient>
        <LinearGradient id={gold} x1="3" y1="10" x2="7" y2="14">
          <Stop offset="0" stopColor="#FDE68A" />
          <Stop offset="1" stopColor="#D97706" />
        </LinearGradient>
        {glossGrad(shine, 0.7)}
      </Defs>
      {/* القوس */}
      <Path d="M4.1 14v-1.7a7.9 7.9 0 0 1 15.8 0V14" stroke={`url(#${band})`} strokeWidth="2.7" strokeLinecap="round" />
      {/* الوصلات الذهبية */}
      <Rect x="3.4" y="11" width="2.6" height="2.4" rx="1.2" fill={`url(#${gold})`} />
      <Rect x="18" y="11" width="2.6" height="2.4" rx="1.2" fill={`url(#${gold})`} />
      {/* السماعات */}
      <Rect x="2.3" y="12.4" width="4.9" height="7.3" rx="2.45" fill="#312E81" opacity={0.5} transform="translate(0 0.8)" />
      <Rect x="2.3" y="12.4" width="4.9" height="7.3" rx="2.45" fill={`url(#${cup})`} />
      <Rect x="2.3" y="12.4" width="4.9" height="7.3" rx="2.45" fill={`url(#${shine})`} />
      <Rect x="16.8" y="12.4" width="4.9" height="7.3" rx="2.45" fill="#312E81" opacity={0.5} transform="translate(0 0.8)" />
      <Rect x="16.8" y="12.4" width="4.9" height="7.3" rx="2.45" fill={`url(#${cup})`} />
      <Rect x="16.8" y="12.4" width="4.9" height="7.3" rx="2.45" fill={`url(#${shine})`} />
      {/* لمعات */}
      <Ellipse cx="4.2" cy="14.4" rx="1" ry="1.6" fill="#FFFFFF" opacity={0.55} />
      <Ellipse cx="18.7" cy="14.4" rx="1" ry="1.6" fill="#FFFFFF" opacity={0.55} />
    </Svg>
  );
}

/* ========== محادثات — فقاعتان لامعتان ========== */
export function IconChatGlow({ size = 26 }: IconProps) {
  const back = uid('chB');
  const front = uid('chF');
  const shine = uid('chS');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Defs>
        <LinearGradient id={back} x1="3" y1="8" x2="10" y2="20">
          <Stop offset="0" stopColor="#93C5FD" />
          <Stop offset="1" stopColor="#2563EB" />
        </LinearGradient>
        <LinearGradient id={front} x1="9" y1="3" x2="21" y2="15">
          <Stop offset="0" stopColor="#D8B4FE" />
          <Stop offset="0.5" stopColor="#A855F7" />
          <Stop offset="1" stopColor="#7C3AED" />
        </LinearGradient>
        {glossGrad(shine, 0.8)}
      </Defs>
      {/* الفقاعة الخلفية الزرقاء */}
      <Path
        d="M8.8 6.4h.4v8.8h-.4a3.6 3.6 0 0 1-3.6-3.6V10a3.6 3.6 0 0 1 3.6-3.6z"
        fill={`url(#${back})`}
      />
      <Path d="M9.2 15.2v2.7l-3-2.7z" fill={`url(#${back})`} />
      {/* الفقاعة الأمامية البنفسجية */}
      <Path
        d="M10.4 3.6h6.4a3.8 3.8 0 0 1 3.8 3.8v3.4a3.8 3.8 0 0 1-3.8 3.8h-.5v3l-3.4-3h-2.5a3.8 3.8 0 0 1-3.8-3.8V7.4a3.8 3.8 0 0 1 3.8-3.8z"
        fill="#4C1D95"
        opacity={0.5}
        transform="translate(0 0.9)"
      />
      <Path
        d="M10.4 3.6h6.4a3.8 3.8 0 0 1 3.8 3.8v3.4a3.8 3.8 0 0 1-3.8 3.8h-.5v3l-3.4-3h-2.5a3.8 3.8 0 0 1-3.8-3.8V7.4a3.8 3.8 0 0 1 3.8-3.8z"
        fill={`url(#${front})`}
      />
      <Path
        d="M10.4 3.6h6.4a3.8 3.8 0 0 1 3.8 3.8v3.4a3.8 3.8 0 0 1-3.8 3.8h-.5v3l-3.4-3h-2.5a3.8 3.8 0 0 1-3.8-3.8V7.4a3.8 3.8 0 0 1 3.8-3.8z"
        fill={`url(#${shine})`}
      />
      {/* نقاط */}
      <Circle cx="11.6" cy="9.2" r="1.05" fill="#FFFFFF" />
      <Circle cx="14.9" cy="9.2" r="1.05" fill="#FFFFFF" />
      <Circle cx="11.3" cy="8.8" r="0.4" fill="#C4B5FD" />
    </Svg>
  );
}

/* ========== نجمة بنفسجية لامعة (إحصائيات) ========== */
export function IconStarGlow({ size = 26 }: IconProps) {
  const fill = uid('stF');
  const shine = uid('stS');
  const starPath =
    'M12 2.6l2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.3 9l6-.9z';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Defs>
        <RadialGradient id={fill} cx="0.35" cy="0.22" r="0.95">
          <Stop offset="0" stopColor="#E9D5FF" />
          <Stop offset="0.45" stopColor="#A855F7" />
          <Stop offset="1" stopColor="#7C3AED" />
        </RadialGradient>
        {glossGrad(shine, 0.85)}
      </Defs>
      <Path d={starPath} fill="#4C1D95" opacity={0.5} transform="translate(0 1)" />
      <Path d={starPath} fill={`url(#${fill})`} stroke="#6D28D9" strokeWidth={0.5} strokeLinejoin="round" />
      <Path d={starPath} fill={`url(#${shine})`} />
      <Circle cx="10" cy="6.4" r="0.9" fill="#FFFFFF" opacity={0.85} />
    </Svg>
  );
}

/* ========== شعلة برتقالية (نشاط/نقاط) ========== */
export function IconFlameGlow({ size = 26 }: IconProps) {
  const fill = uid('flF');
  const core = uid('flC');
  const flamePath =
    'M12.1 2.4c.4 3.1-1.4 4.8-2.9 6.4C7.7 10.4 6.5 12 6.5 14.1a5.5 5.5 0 0 0 11 .2c0-1.6-.6-3-1.5-4.4-.3 1.1-.8 2-1.7 2.6.4-3.5-.6-7.2-2.2-10.1z';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Defs>
        <RadialGradient id={fill} cx="0.38" cy="0.3" r="0.95">
          <Stop offset="0" stopColor="#FED7AA" />
          <Stop offset="0.5" stopColor="#FB923C" />
          <Stop offset="1" stopColor="#EA580C" />
        </RadialGradient>
        <RadialGradient id={core} cx="0.5" cy="0.6" r="0.6">
          <Stop offset="0" stopColor="#FFF3D6" stopOpacity={0.95} />
          <Stop offset="1" stopColor="#FDBA74" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Path d={flamePath} fill="#9A3412" opacity={0.5} transform="translate(0 1)" />
      <Path d={flamePath} fill={`url(#${fill})`} />
      <Path d={flamePath} fill={`url(#${core})`} />
      <Circle cx="10.2" cy="6.2" r="0.8" fill="#FFFFFF" opacity={0.7} />
    </Svg>
  );
}

/* ========== ميكروفون لامع (احتياطي) ========== */
export function IconMicGlow({ size = 26 }: IconProps) {
  const g1 = uid('mg1');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Defs>
        <LinearGradient id={g1} x1="8" y1="2" x2="16" y2="14">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="1" stopColor="#C9A2FF" />
        </LinearGradient>
      </Defs>
      <Rect x="8.7" y="2.6" width="6.6" height="11" rx="3.3" fill={`url(#${g1})`} />
      <Path d="M5.4 10.8a6.6 6.6 0 0 0 13.2 0" stroke="#C9A2FF" strokeWidth="1.9" strokeLinecap="round" />
      <Path d="M12 17.6v2.6M8.6 21.4h6.8" stroke="#C9A2FF" strokeWidth="1.9" strokeLinecap="round" />
    </Svg>
  );
}
