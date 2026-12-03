import { useEffect, useState } from 'react';
import { TextInput } from 'react-native';
import { MAX_PAR, MIN_PAR, parseTypedPar } from '@/domain/pars';
import { colors, radius } from '@/lib/ui';

/**
 * A small box to type a par that is not one of the usual 2 to 6 buttons: any whole number from 1 to 15. It shows the hole's
 * par when that is outside 2 to 6 (and is empty otherwise), applies a number as soon as it is valid, and marks one that is not.
 */
export function ParInput({ par, onChange, label }: { par: number; onChange: (par: number) => void; label: string }) {
  const usual = par >= 2 && par <= 6;
  const [text, setText] = useState(usual ? '' : String(par));
  // Follow the par when it changes elsewhere (a button, another hole).
  useEffect(() => {
    setText((t) => (usual ? (parseTypedPar(t) === par ? t : '') : String(par)));
  }, [par, usual]);
  const typed = text.trim() !== '';
  const valid = parseTypedPar(text) !== null;
  return (
    <TextInput
      value={text}
      onChangeText={(t) => {
        const clean = t.replace(/[^0-9]/g, '').slice(0, 2);
        setText(clean);
        const p = parseTypedPar(clean);
        if (p !== null) onChange(p);
      }}
      keyboardType="number-pad"
      maxLength={2}
      placeholder={`${MIN_PAR}-${MAX_PAR}`}
      placeholderTextColor={colors.muted}
      accessibilityLabel={label}
      style={{
        width: 52, height: 40, borderRadius: radius.sm, textAlign: 'center', fontSize: 16, fontWeight: '700',
        color: colors.ink, backgroundColor: !usual && valid ? colors.brandSoft : colors.bg,
        borderWidth: typed && !valid ? 1.5 : 0, borderColor: colors.danger,
      }}
    />
  );
}
