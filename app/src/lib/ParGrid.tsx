import { Pressable, Text, View } from 'react-native';
import { USUAL_PARS } from '@/domain/pars';
import { ParInput } from '@/lib/ParInput';
import { Card, colors, radius, s } from '@/lib/ui';

const PARS = USUAL_PARS;

/** One row per hole with par chips. Used when adding a course and when a reviewer fixes one. */
export function ParGrid({ pars, onChange }: { pars: number[]; onChange: (pars: number[]) => void }) {
  return (
    <Card style={{ gap: 10 }}>
      {pars.map((p, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={[s.body, { fontWeight: '600', width: 70 }]}>Hole {i + 1}</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {PARS.map((v) => (
              <Pressable key={v} onPress={() => onChange(pars.map((x, j) => (j === i ? v : x)))}
                accessibilityLabel={`Hole ${i + 1} par ${v}`}
                style={{
                  width: 36, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: p === v ? colors.brand : colors.bg,
                }}>
                <Text style={{ color: p === v ? '#fff' : colors.ink, fontWeight: '700', fontSize: 16 }}>{v}</Text>
              </Pressable>
            ))}
            <ParInput par={p} onChange={(v) => onChange(pars.map((x, j) => (j === i ? v : x)))} label={`Hole ${i + 1} par, type 1 to 15`} />
          </View>
        </View>
      ))}
    </Card>
  );
}
