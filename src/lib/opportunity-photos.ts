// Photos on opportunities (migration 039): picked from the library, shrunk
// to at most 1600px wide as a JPEG (so they load quickly on mobile data),
// uploaded to the private `opportunity-photos` bucket under the charity's
// folder, and shown through short-lived signed URLs.

import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { supabase } from '@/lib/supabase';

export const PHOTO_BUCKET = 'opportunity-photos';
export const MAX_PHOTOS = 6;
const MAX_WIDTH = 1600;
const SIGNED_URL_SECONDS = 60 * 60;

/** "Photo 1", "Photo 2", ... as shown to volunteers and coordinators. */
export const photoLabel = (index: number) => `Photo ${index + 1}`;

/** Let the coordinator choose up to `limit` photos. Returns local URIs. */
export async function pickPhotos(limit: number): Promise<{ uri: string; width: number }[]> {
  if (limit <= 0) return [];
  const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (status !== 'granted') {
    Alert.alert('Permission needed', 'SEVA needs access to your photos to add pictures to this opportunity.');
    return [];
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    orderedSelection: true,
    quality: 1,
  });
  if (result.canceled) return [];
  return result.assets.slice(0, limit).map((a) => ({ uri: a.uri, width: a.width }));
}

/** Shrink, then upload to <charityId>/<unique>.jpg. Returns the storage path. */
export async function uploadPhoto(charityId: string, photo: { uri: string; width: number }): Promise<string> {
  const context = ImageManipulator.manipulate(photo.uri);
  if (photo.width > MAX_WIDTH) context.resize({ width: MAX_WIDTH });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: 0.75, format: SaveFormat.JPEG });

  const path = `${charityId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, new File(saved.uri), { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return path;
}

// A photo is normally a storage path; a full https link (demo content) is
// shown as it is, like AvatarDisplay does for profile photos.
const isWebLink = (p: string) => /^https:\/\//i.test(p);

/** Signed URLs for a list of storage paths, in the same order (null while loading). */
export function useSignedPhotoUrls(paths: string[] | null | undefined): (string | null)[] {
  const key = (paths ?? []).join('|');
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    const wanted = (key ? key.split('|') : []).filter((p) => !isWebLink(p));
    if (wanted.length === 0) return;
    let cancelled = false;
    supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUrls(wanted, SIGNED_URL_SECONDS)
      .then(({ data }) => {
        if (cancelled || !data) return;
        const next: Record<string, string> = {};
        data.forEach((d) => {
          if (d.path && d.signedUrl) next[d.path] = d.signedUrl;
        });
        setUrls((prev) => ({ ...prev, ...next }));
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return (paths ?? []).map((p) => (isWebLink(p) ? p : urls[p] ?? null));
}
