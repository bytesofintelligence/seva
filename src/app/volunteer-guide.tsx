// "How to use SEVA": a friendly walkthrough for volunteers, opened from the
// volunteer profile and the About page. Plain content, no data loading.

import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton, Card } from '@/components/ui';
import { Colors, Spacing, Typography } from '@/constants/design-tokens';

type Step = { emoji: string; title: string; body: string[] };

const STEPS: Step[] = [
  {
    emoji: '🔍',
    title: 'Find something you’d enjoy',
    body: [
      'Browse shows everything coming up. The 📌 pinned card at the top is the charity’s main weekly session, so it’s a great place to start.',
      'Use search, or tap the filter button to find sessions that suit you: good for families, no car needed, from home, and more.',
    ],
  },
  {
    emoji: '📋',
    title: 'Open a session to see the details',
    body: [
      'You’ll see what you’ll be doing, when and where, how many people are needed, and “What to Know”: things like heavy lifting, bringing a car, or being 18 or over.',
      'Tap the Where box to open directions in Google Maps.',
    ],
  },
  {
    emoji: '🙋',
    title: 'Offer to Help',
    body: [
      'Tap Offer to Help and say how many of you are coming. Bring your friends, family or a whole group from uni or work: just add them to your number, so the charity knows how many to expect.',
      'Children are very welcome on family-friendly sessions, as long as a parent or guardian comes with them and is counted in your group.',
      'Some sessions ask a quick question when you sign up, so the coordinator can plan.',
    ],
  },
  {
    emoji: '✅',
    title: 'Confirmed, or waiting for a reply',
    body: [
      'Many sessions confirm you straight away. Others, such as driving the van, are checked by the coordinator first, and you’ll see “Waiting for reply” until they do.',
    ],
  },
  {
    emoji: '🗓️',
    title: 'Your Schedule',
    body: [
      'Everything you’ve signed up for is in Schedule. Add a session to your phone’s calendar so you don’t forget.',
      'Plans change, and that’s completely fine. If more or fewer of you are coming, change your number. If you can’t make it, withdraw so someone else can take your place.',
    ],
  },
  {
    emoji: '🪪',
    title: 'Your SEVA ID',
    body: [
      'When you arrive, show your SEVA ID (in your profile) so the team knows who you are and can welcome you.',
    ],
  },
  {
    emoji: '💛',
    title: 'Sponsor something, big or small',
    body: [
      'Can’t make it in person? Sponsor shows what the charity needs right now, like this Friday’s pizzas or winter blankets. Give any amount, from £1 upwards.',
      'SEVA never handles money. You pay the charity directly by bank transfer, using the reference the app gives you so they can match your gift.',
      'If you’re a UK taxpayer, tick Gift Aid and the charity can claim an extra 25% from HMRC. Your reference will start YGA (Gift Aid) or NGA (no Gift Aid).',
    ],
  },
];

export default function VolunteerGuideScreen() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.pageBg }}>
      <View style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.md }}>
        <BackButton />
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: Spacing.xxl }}>
        <Text style={[Typography.screenTitle, { color: Colors.textPrimary, marginTop: Spacing.lg }]}>
          How to use SEVA
        </Text>
        <Text style={[Typography.body, { color: Colors.textSecondary, lineHeight: 22, marginTop: Spacing.sm }]}>
          {'Welcome! Whether you come once or every week, we’d love to have you. There’s no commitment: pick what suits you, bring your friends, and change your plans whenever you need to.'}
        </Text>

        {STEPS.map((step, i) => (
          <Card key={step.title} padding="lg" style={{ marginTop: Spacing.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.sm }}>
              <Text style={{ fontSize: 22, lineHeight: 30 }}>{step.emoji}</Text>
              <Text style={[Typography.cardTitle, { color: Colors.textPrimary, flex: 1 }]}>
                {`${i + 1}. ${step.title}`}
              </Text>
            </View>
            {step.body.map((para) => (
              <Text
                key={para}
                style={[Typography.body, { color: Colors.textSecondary, lineHeight: 21, marginTop: Spacing.xs }]}
              >
                {para}
              </Text>
            ))}
          </Card>
        ))}

        <Card padding="lg" style={{ marginTop: Spacing.md, backgroundColor: Colors.primary }}>
          <Text style={[Typography.cardTitle, { color: Colors.cardBg, marginBottom: Spacing.xs }]}>
            {'See you there! 🙏'}
          </Text>
          <Text style={[Typography.body, { color: Colors.cardBg, lineHeight: 21 }]}>
            {'Every pair of hands makes a difference, whether you’re pouring tea, packing samosas or driving the van. Thank you for giving your time.'}
          </Text>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
