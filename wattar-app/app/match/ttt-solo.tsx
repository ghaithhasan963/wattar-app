/**
 * Wattar — مسار الوضع المجاني للإكس-أو (/match/ttt-solo).
 *
 * مباراة محلية بالكامل: أنت ضد البرنامج، بلا خادم وبلا أي حركة رصيد.
 * كل منطق اللعب محلي بنفس قواعد الخادم (src/lib/tttSolo.ts).
 */
import React from 'react';
import { PartyMatchView } from '@/components/PartyMatchView';

export default function SoloTicTacToeRoute() {
  return <PartyMatchView matchId="ttt-solo" />;
}
