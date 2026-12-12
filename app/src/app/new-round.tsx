import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { listLayouts, upsertLayout, type LayoutRow } from '@/db/local';
import { useAuth } from '@/lib/auth';
import { takePendingPick } from '@/lib/pendingPick';
import { Badge, Button, Card, colors, radius, s, SectionTitle } from '@/lib/ui';
import { searchCourses } from '@/sync/courses';

/** Screen 1 of starting a round: strictly picking which course to play. Choosing one (or adding a new one)
    moves straight on to new-round-players, which is where players, guests and the actual start button live. */
export default function NewRound() {
  const { guest } = useAuth();
  const router = useRouter();
  const [cached, setCached] = useState<LayoutRow[] | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LayoutRow[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Courses already on this device (played, picked or added): usable offline.
  useFocusEffect(
    useCallback(() => {
      void listLayouts().then(setCached);
    }, []),
  );

  // Debounced server search; results are only needed while typing.
  const q = query.trim();
  useEffect(() => {
    if (q.length < 2) {
      setResults(null);
      setSearchError(null);
      return;
    }
    let stale = false;
    const t = setTimeout(async () => {
      const r = await searchCourses(q);
      if (stale) return;
      if ('error' in r) {
        setResults([]);
        setSearchError("Can't reach the course list right now. Courses saved on this device still work.");
      } else {
        setResults(r.layouts);
        setSearchError(null);
      }
    }, 300);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q]);

  async function pick(l: LayoutRow) {
    await upsertLayout(l); // cache it so the round works offline
    router.push({ pathname: '/new-round-players', params: { layoutId: l.layout_id } });
  }

  // Back from "Add a course" with a course to play: one the player added, or an existing one they recognised.
  useFocusEffect(
    useCallback(() => {
      const id = takePendingPick();
      if (!id) return;
      void listLayouts().then((all) => {
        setCached(all);
        if (all.some((l) => l.layout_id === id)) {
          router.push({ pathname: '/new-round-players', params: { layoutId: id } });
        }
      });
    }, [router]),
  );

  const searching = q.length >= 2;
  const list = searching ? results : cached;

  return (
    <ScrollView automaticallyAdjustKeyboardInsets style={s.screen} contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      <SectionTitle>Course</SectionTitle>
      <View style={{
        flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.card, borderRadius: radius.md,
        borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 12,
      }}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput value={query} onChangeText={setQuery} placeholder="Search courses by name or city"
          placeholderTextColor={colors.muted} autoCorrect={false}
          style={{ flex: 1, paddingVertical: 13, fontSize: 16, color: colors.ink }} />
        {query.length > 0 && (
          <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search" hitSlop={10}>
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        )}
      </View>

      {!searching && <Text style={s.muted}>{cached?.length ? 'On this device' : ''}</Text>}
      {searchError && <Text style={s.error}>{searchError}</Text>}
      {list === null ? null : list.length === 0 ? (
        <Card>
          <Text style={s.body}>{searching ? 'No courses match that search.' : 'No courses on this device yet.'}</Text>
          <Text style={s.muted}>
            {searching ? "Can't find it? Add it so you and others can play it." : 'Search above to find your course.'}
          </Text>
        </Card>
      ) : (
        list.map((l) => (
          <Card key={l.layout_id} onPress={() => pick(l)}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <Text style={[s.h2, { flex: 1 }]}>{l.course_name}</Text>
              <Ionicons name="chevron-forward" size={20} color={colors.muted} />
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 2 }}>
              <Badge label={`${l.hole_count} holes`} />
              {!l.verified && <Badge label="Pars not confirmed" tone="warn" />}
              {l.area ? <Text style={[s.muted, { flexShrink: 1 }]}>{l.area}</Text> : null}
            </View>
          </Card>
        ))
      )}

      {!guest && (
        <Button title={searching && q ? `Add "${q}"` : 'Add a course'} variant="soft"
          onPress={() => router.push(searching && q ? { pathname: '/add-course', params: { name: q } } : '/add-course')} />
      )}
    </ScrollView>
  );
}
