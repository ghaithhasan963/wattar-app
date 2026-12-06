/**
 * Wattar — مسار الوضع المجاني للودو (/match/solo).
 *
 * مباراة محلية بالكامل: أنت ضد البرنامج، بلا خادم وبلا أي حركة رصيد.
 * كل منطق اللعب محلي بنفس قواعد الخادم (src/lib/ludoSolo.ts).
 */
import React from 'react';
import { PartyMatchView } from '@/components/PartyMatchView';

export default function SoloLudoRoute() {
  return <PartyMatchView matchId="solo" />;
}
