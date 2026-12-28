// Opportunity photos (migration 039).
//
//   PhotosEditor  coordinator forms: add (up to 6), remove, see the labels.
//   PhotoGallery  opportunity page: a strip of numbered thumbnails; tap one
//                 to view full screen and swipe between them.
//
// Each photo is labelled "Photo 1", "Photo 2", ... in both, so a description
// can say "pick up the boxes shown in Photo 2".

import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ImagePlus, X } from 'lucide-react-native';

import { CloseButton } from '@/components/ui';
import { BorderRadius, Colors, Spacing, Typography } from '@/constants/design-tokens';
import { MAX_PHOTOS, photoLabel, pickPhotos, uploadPhoto, useSignedPhotoUrls } from '@/lib/opportunity-photos';

const THUMB = 92;

function Thumb({ url, label, onPress }: { url: string | null; label: string; onPress?: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} disabled={!onPress} activeOpacity={0.8} accessibilityLabel={label}>
      <View
        style={{
          width: THUMB,
          height: THUMB,
          borderRadius: BorderRadius.md,
          backgroundColor: Colors.surfaceMuted,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {url ? (
          <Image source={{ uri: url }} cachePolicy="memory-disk" style={{ width: THUMB, height: THUMB }} contentFit="cover" transition={150} />
        ) : (
          <ActivityIndicator color={Colors.primary} />
        )}
        <View
          style={{
            position: 'absolute',
            left: 4,
            bottom: 4,
            backgroundColor: 'rgba(0,0,0,0.6)',
            borderRadius: BorderRadius.pill,
            paddingHorizontal: 6,
            paddingVertical: 1,
          }}
        >
          <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '600' }}>{label}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

// ---------------------------------------------------------------------------
// Coordinator: add / remove
// ---------------------------------------------------------------------------
export function PhotosEditor({
  charityId,
  photos,
  onChange,
  disabled,
  hint,
}: {
  charityId: string | null;
  photos: string[];
  onChange: (photos: string[]) => void;
  disabled?: boolean;
  /** Replaces the default (opportunity) hint under the heading. */
  hint?: string;
}) {
  const urls = useSignedPhotoUrls(photos);
  const [uploading, setUploading] = useState(0);
  // Uploads finish one by one; keep appending to the latest list.
  const latest = useRef(photos);
  useEffect(() => {
    latest.current = photos;
  }, [photos]);

  const add = async () => {
    if (!charityId) return;
    const picked = await pickPhotos(MAX_PHOTOS - photos.length);
    if (picked.length === 0) return;
    setUploading(picked.length);
    let failed = 0;
    for (const p of picked) {
      try {
        const path = await uploadPhoto(charityId, p);
        latest.current = [...latest.current, path].slice(0, MAX_PHOTOS);
        onChange(latest.current);
      } catch (err) {
        console.error('Photo upload failed:', err);
        failed += 1;
      } finally {
        setUploading((n) => Math.max(0, n - 1));
      }
    }
    if (failed > 0) {
      Alert.alert("Couldn't add every photo", `${failed} photo${failed === 1 ? '' : 's'} didn't upload. Check your connection and try again.`);
    }
  };

  const remove = (index: number) =>
    Alert.alert(`Remove ${photoLabel(index)}?`, 'Photos after it move up one number, so check the description still matches.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => onChange(photos.filter((_, i) => i !== index)) },
    ]);

  const canAdd = !disabled && !!charityId && photos.length + uploading < MAX_PHOTOS;

  return (
    <View>
      <Text style={{ color: Colors.textPrimary, fontSize: 14, fontWeight: '600', marginBottom: Spacing.xs }}>
        Photos (optional)
      </Text>
      <Text style={{ color: Colors.textSecondary, fontSize: 13, marginBottom: Spacing.md }}>
        {hint ??
          `Up to ${MAX_PHOTOS}: past sessions, the place, or what to pick up. Each is numbered, so you can write "see Photo 2" in the description.`}
      </Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
        {photos.map((path, i) => (
          <View key={path}>
            <Thumb url={urls[i]} label={photoLabel(i)} />
            {!disabled && (
              <TouchableOpacity
                onPress={() => remove(i)}
                accessibilityLabel={`Remove ${photoLabel(i)}`}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                style={{
                  position: 'absolute',
                  top: 4,
                  right: 4,
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  backgroundColor: 'rgba(0,0,0,0.6)',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={14} color="#FFFFFF" strokeWidth={2.5} />
              </TouchableOpacity>
            )}
          </View>
        ))}

        {Array.from({ length: uploading }).map((_, i) => (
          <Thumb key={`uploading-${i}`} url={null} label="Adding…" />
        ))}

        {canAdd && (
          <TouchableOpacity
            onPress={add}
            accessibilityRole="button"
            accessibilityLabel="Add photos"
            style={{
              width: THUMB,
              height: THUMB,
              borderRadius: BorderRadius.md,
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: Colors.primary,
              backgroundColor: Colors.primaryTintBg,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
            }}
          >
            <ImagePlus size={22} color={Colors.primary} strokeWidth={1.75} />
            <Text style={{ color: Colors.primary, fontSize: 12, fontWeight: '600' }}>Add</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Volunteer: thumbnails + full-screen viewer
// ---------------------------------------------------------------------------
export function PhotoGallery({ photos }: { photos: string[] | null | undefined }) {
  const list = photos ?? [];
  const urls = useSignedPhotoUrls(list);
  const [openAt, setOpenAt] = useState<number | null>(null);
  if (list.length === 0) return null;

  return (
    <View>
      <Text style={{ color: Colors.textSecondary, fontSize: 12, marginBottom: Spacing.md }}>PHOTOS</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
        {list.map((path, i) => (
          <Thumb key={path} url={urls[i]} label={photoLabel(i)} onPress={() => setOpenAt(i)} />
        ))}
      </ScrollView>
      <PhotoViewer urls={urls} startAt={openAt} onClose={() => setOpenAt(null)} />
    </View>
  );
}

function PhotoViewer({
  urls,
  startAt,
  onClose,
}: {
  urls: (string | null)[];
  startAt: number | null;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);

  return (
    <Modal
      visible={startAt !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      onShow={() => setIndex(startAt ?? 0)}
      statusBarTranslucent
    >
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.95)' }}>
        <View
          style={{
            position: 'absolute',
            top: insets.top + Spacing.md,
            left: Spacing.lg,
            right: Spacing.lg,
            zIndex: 2,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Text style={[Typography.cardTitle, { color: '#FFFFFF' }]}>
            {`${photoLabel(index)} of ${urls.length}`}
          </Text>
          <CloseButton onPress={onClose} />
        </View>

        {startAt !== null && (
          <FlatList
            data={urls}
            keyExtractor={(_, i) => String(i)}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={startAt}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item, index: i }) => (
              <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
                {item ? (
                  <Image
                    source={{ uri: item }}
                    cachePolicy="memory-disk"
                    style={{ width, height: height * 0.75 }}
                    contentFit="contain"
                    transition={150}
                    accessibilityLabel={photoLabel(i)}
                  />
                ) : (
                  <ActivityIndicator color="#FFFFFF" />
                )}
              </View>
            )}
          />
        )}

        {urls.length > 1 && (
          <Text
            style={[
              Typography.meta,
              { color: 'rgba(255,255,255,0.7)', textAlign: 'center', position: 'absolute', bottom: insets.bottom + Spacing.xl, left: 0, right: 0 },
            ]}
          >
            Swipe to see the others
          </Text>
        )}
      </View>
    </Modal>
  );
}
