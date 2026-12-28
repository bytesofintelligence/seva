import { ThemedText } from "@/components/themed-text";
import { Colors, Spacing, Typography } from "@/constants/design-tokens";
import { CloseButton } from "@/components/ui/NavButtons";
import { cachedSignedUrl, signedUrl } from "@/lib/signed-urls";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Modal, Pressable, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface AvatarDisplayProps {
  avatarUrl?: string | null;
  fullName?: string | null;
  size?: "sm" | "md" | "lg";
  /** Tap the photo to see it large (coordinators looking at volunteers). */
  zoomable?: boolean;
}

export function AvatarDisplay({
  avatarUrl,
  fullName,
  size = "md",
  zoomable = false,
}: AvatarDisplayProps) {
  const [zoomed, setZoomed] = useState(false);
  // Private photos need a signed link. Reuse a remembered one (lib/signed-urls)
  // so a photo that hasn't changed shows instantly instead of flashing the
  // initials and fading back in on every page or tab change.
  const isWebLink = !!avatarUrl && /^https?:\/\//i.test(avatarUrl);
  const cachedNow = !avatarUrl ? null : isWebLink ? avatarUrl : cachedSignedUrl("avatars", avatarUrl);
  const [fetched, setFetched] = useState<{ path: string; url: string | null } | null>(null);
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const resolvedAvatarUrl =
    cachedNow ?? (fetched && fetched.path === avatarUrl ? fetched.url : null);
  const imageFailed = !!avatarUrl && failedPath === avatarUrl;

  const sizeMap = {
    sm: { width: 40, height: 40, fontSize: 12 },
    md: { width: 56, height: 56, fontSize: 14 },
    lg: { width: 80, height: 80, fontSize: 18 },
  };

  const dimensions = sizeMap[size];

  const getInitials = () => {
    if (!fullName) return "?";
    return fullName
      .split(" ")
      .map((part) => part[0]?.toUpperCase())
      .join("")
      .slice(0, 2);
  };

  const showImage = Boolean(resolvedAvatarUrl) && !imageFailed;

  // Only fetch a link when there isn't a fresh one already.
  useEffect(() => {
    if (!avatarUrl || cachedNow) return;
    let alive = true;
    signedUrl("avatars", avatarUrl).then((url) => {
      if (alive) setFetched({ path: avatarUrl, url });
    });
    return () => {
      alive = false;
    };
  }, [avatarUrl, cachedNow]);

  const avatar = (
    <View
      style={{
        width: dimensions.width,
        height: dimensions.height,
        borderRadius: dimensions.width / 2,
        backgroundColor: Colors.primaryTintBg,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {showImage ? (
        <Image
          // cacheKey = the file path, so a new signed link for the same photo
          // still uses the copy already on the phone.
          source={{
            uri: resolvedAvatarUrl || avatarUrl || undefined,
            cacheKey: avatarUrl && !isWebLink ? `avatars/${avatarUrl}` : undefined,
          }}
          cachePolicy="memory-disk"
          style={{ width: dimensions.width, height: dimensions.height }}
          contentFit="cover"
          transition={cachedNow ? 0 : 150}
          onError={() => setFailedPath(avatarUrl ?? null)}
        />
      ) : (
        <ThemedText
          style={{
            fontSize: dimensions.fontSize,
            fontWeight: "600",
            color: Colors.primary,
          }}
        >
          {getInitials()}
        </ThemedText>
      )}
    </View>
  );

  // Only a real photo can be enlarged; initials stay as they are.
  if (!zoomable || !showImage) return avatar;

  return (
    <>
      <Pressable
        onPress={() => setZoomed(true)}
        accessibilityRole="imagebutton"
        accessibilityLabel={`See ${fullName || "this"} photo larger`}
        hitSlop={6}
      >
        {avatar}
      </Pressable>
      <PhotoViewer
        visible={zoomed}
        uri={resolvedAvatarUrl}
        name={fullName}
        onClose={() => setZoomed(false)}
      />
    </>
  );
}

/** Full-screen, dimmed view of a profile photo. Tap anywhere to close. */
function PhotoViewer({
  visible,
  uri,
  name,
  onClose,
}: {
  visible: boolean;
  uri: string | null;
  name?: string | null;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const side = Math.min(width - Spacing.lg * 2, height * 0.6, 520);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable
        onPress={onClose}
        accessibilityLabel="Close photo"
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.88)",
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: Spacing.lg,
        }}
      >
        <View style={{ position: "absolute", top: insets.top + Spacing.md, right: Spacing.lg }}>
          <CloseButton onPress={onClose} />
        </View>
        {uri && (
          <Image
            source={{ uri }}
            style={{ width: side, height: side, borderRadius: 20 }}
            contentFit="cover"
            transition={150}
            accessibilityLabel={name ? `${name}'s photo` : "Profile photo"}
          />
        )}
        {!!name && (
          <Text style={[Typography.heroTitle, { color: "#FFFFFF", marginTop: Spacing.lg, textAlign: "center" }]}>
            {name}
          </Text>
        )}
      </Pressable>
    </Modal>
  );
}
