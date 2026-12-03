import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { USUAL_PARS } from '@/domain/pars';
import { ParInput } from '@/lib/ParInput';
import { colors, radius, s } from '@/lib/ui';

const PARS = USUAL_PARS;

/**
 * One quiet line on the hole screen for a course whose pars players have not confirmed: "Is par 3 right for this hole?".
 * It never blocks scoring and is simply ignored if the player does not touch it. Yes confirms the par; Change shows the
 * pars to pick from, right here. Once every hole has been checked the round counts as the player's vote for the course.
 */
export function ParCheck({ hole, par, onYes, onChange }: {
  hole: number;
  par: number;
  onYes: () => void;
  onChange: (par: number) => void;
}) {
  const [changing, setChanging] = useState(false);
  return (
    <View style={{ backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: 10, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={[s.muted, { flex: 1 }]}>Is par {par} right for hole {hole}?</Text>
        <Pressable onPress={onYes} accessibilityRole="button" accessibilityLabel={`Yes, par ${par} is right for hole ${hole}`} hitSlop={8}
          style={{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.brandSoft }}>
          <Text style={{ color: colors.brandDark, fontWeight: '700' }}>Yes</Text>
        </Pressable>
        <Pressable onPress={() => setChanging((c) => !c)} accessibilityRole="button" accessibilityLabel={`Change the par of hole ${hole}`} hitSlop={8}
          style={{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line }}>
          <Text style={{ color: colors.ink, fontWeight: '700' }}>Change</Text>
        </Pressable>
      </View>
      {changing && (
        <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
          {PARS.map((v) => (
            <Pressable key={v} onPress={() => { setChanging(false); onChange(v); }} accessibilityRole="button"
              accessibilityLabel={`Set hole ${hole} to par ${v}`}
              style={{
                width: 38, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center',
                backgroundColor: v === par ? colors.brand : colors.bg,
              }}>
              <Text style={{ color: v === par ? '#fff' : colors.ink, fontWeight: '700', fontSize: 16 }}>{v}</Text>
            </Pressable>
          ))}
          <ParInput par={par} onChange={(v) => { setChanging(false); onChange(v); }} label={`Hole ${hole} par, type 1 to 15`} />
        </View>
      )}
    </View>
  );
}
