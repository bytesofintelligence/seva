import { View, Text, ScrollView, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui';
import { SevaIntro } from '@/components/SevaIntro';
import { Colors } from '@/constants/design-tokens';

export default function LandingScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.pageBg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingBottom: 16 }}>
        <SevaIntro />

        {/* Bottom section: Buttons */}
        <View style={{ gap: 8, marginTop: 24 }}>
          <Button
            label="Get started"
            onPress={() => router.push('/signup')}
            variant="primary"
            size="xl"
          />

          {/* Text link: "Already have an account? Sign in" */}
          <TouchableOpacity onPress={() => router.push('/login')}>
            <Text
              style={{
                textAlign: 'center',
                fontSize: 16,
                fontWeight: '400',
                color: Colors.textSecondary,
              }}
            >
              Already have an account?{' '}
              <Text style={{ color: Colors.primary, fontWeight: '600' }}>Sign in</Text>
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
