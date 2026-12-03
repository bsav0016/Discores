import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { listLayouts, type LayoutRow } from '@/db/local';
import { courseMapLinks, totalPar } from '@/domain/courseLinks';
import { offerResearchedPars, type CourseResearch } from '@/domain/courseResearch';
import { setPendingPick } from '@/lib/pendingPick';
import { Badge, Button, Card, colors, s, SectionTitle } from '@/lib/ui';
import { fetchCourseResearch } from '@/sync/courses';

const link = { color: colors.brand, textDecorationLine: 'underline' as const };

/**
 * One course on its own: what Discores holds for it (holes and pars, and whether players have confirmed them) and what the
 * nightly research found (website, course map, pars listed on a web page). The research is read live, so it is always
 * current. The course is opened from the course list, so its layout is already on this device.
 */
export default function CourseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [layout, setLayout] = useState<LayoutRow | null | undefined>(undefined);
  const [research, setResearch] = useState<CourseResearch | null>(null);

  useEffect(() => {
    void listLayouts().then((all) => setLayout(all.find((l) => l.course_id === id) ?? null));
    let stale = false;
    void fetchCourseResearch(id).then((r) => {
      if (!stale) setResearch(r);
    });
    return () => {
      stale = true;
    };
  }, [id]);

  if (layout === undefined) return <View style={s.screen} />;
  if (layout === null) {
    return (
      <View style={[s.screen, s.pad]}>
        <Text style={s.body}>This course is not on this device yet. Pick it from the course list first.</Text>
        <Button title="Back" variant="soft" onPress={() => router.back()} />
      </View>
    );
  }

  const links = courseMapLinks(layout.course_name, layout.area);
  const listed = offerResearchedPars(research, layout.verified);
  const open = (url: string) => void Linking.openURL(url);

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad}>
      <Text style={s.h1}>{layout.course_name}</Text>
      {layout.area ? <Text style={s.muted}>{layout.area}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Badge label={`${layout.hole_count} holes`} />
        <Badge label={`Par ${totalPar(layout.pars)}`} />
        {layout.verified ? <Badge label="Pars confirmed" tone="good" /> : <Badge label="Pars not confirmed" tone="warn" />}
      </View>

      <SectionTitle>Pars</SectionTitle>
      <Card style={{ gap: 6 }}>
        <Text style={s.body}>{layout.pars.join('  ')}</Text>
        <Text style={s.muted}>
          {layout.verified
            ? 'Confirmed by players in the app.'
            : 'Not confirmed yet: when players agree on the pars, the course becomes confirmed.'}
        </Text>
      </Card>

      <SectionTitle>Find it</SectionTitle>
      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
          {research?.website && (
            <Pressable onPress={() => open(research.website!)} accessibilityRole="link" hitSlop={8}><Text style={link}>Website</Text></Pressable>
          )}
          {research?.map && (
            <Pressable onPress={() => open(research.map!)} accessibilityRole="link" hitSlop={8}><Text style={link}>Course map</Text></Pressable>
          )}
          <Pressable onPress={() => open(links.google)} accessibilityRole="link" hitSlop={8}><Text style={link}>Google Maps</Text></Pressable>
          <Pressable onPress={() => open(links.apple)} accessibilityRole="link" hitSlop={8}><Text style={link}>Apple Maps</Text></Pressable>
        </View>
        {!research && <Text style={s.muted}>No website or course map found yet. Courses are searched for every night.</Text>}
        {listed && (
          <Text style={s.muted}>
            Pars as listed by {research!.parsSources.join(', ') || 'a web page'}: {listed.join(' ')}. Not confirmed by players.
          </Text>
        )}
      </Card>

      <Button title="Start a round here" onPress={() => { setPendingPick(layout.layout_id); router.back(); }} />
      <Pressable onPress={() => router.push({ pathname: '/report-course', params: { id: layout.course_id, name: layout.course_name } })}
        style={{ alignSelf: 'center', padding: 8 }}>
        <Text style={{ color: colors.muted, textDecorationLine: 'underline' }}>Something wrong with this course?</Text>
      </Pressable>
    </ScrollView>
  );
}
