import { formatByteSize } from "@chef/client-runtime/format-bytes";
import type { MessageAttachment, MessageImage } from "@chef/domain";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { themed } from "../lib/theme";
import { playableUri } from "../model/playable";
import { messageOf, useRemote } from "../model/remote";
import { IconButton, Spinner } from "./controls";
import { Icon } from "./icon";
import { Txt } from "./text";
import { toastError } from "./toast";

type Where = {
  readonly environmentKey: string;
  readonly missionId: string | null;
  readonly threadId: string;
};

export function ImageViewer({
  uri,
  title,
  onClose,
}: {
  readonly uri: string | null;
  readonly title: string;
  readonly onClose: () => void;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={uri !== null} animationType="fade" onRequestClose={onClose}>
      <View style={[styles.viewer, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={styles.viewerBar}>
          <Txt variant="label" numberOfLines={1} style={styles.fill}>
            {title}
          </Txt>
          <IconButton icon="close" label="Close" tone="filled" onPress={onClose} />
        </View>
        {uri ? (
          <Image
            source={{ uri }}
            style={styles.fill}
            contentFit="contain"
            accessibilityLabel={title}
          />
        ) : null}
      </View>
    </Modal>
  );
}

function Picture({
  attachment,
  large = false,
  ...where
}: Where & { readonly attachment: MessageAttachment; readonly large?: boolean }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const content = useRemote(
    where.environmentKey,
    {
      type: "attachment-content",
      missionId: where.missionId,
      threadId: where.threadId,
      attachmentId: attachment.id,
    },
    "attachment-content",
    { timeoutMs: 60_000 },
  );

  const uri = content.value ? `data:${attachment.mediaType};base64,${content.value.data}` : null;

  return (
    <>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={`Open ${attachment.name}`}
        disabled={!uri}
        onPress={() => setOpen(true)}
        style={large ? styles.picture : styles.thumb}
      >
        {uri ? (
          <Image source={{ uri }} style={styles.fill} contentFit={large ? "contain" : "cover"} />
        ) : content.error ? (
          <Icon icon="missing-source" tone="mutedForeground" />
        ) : (
          <Spinner />
        )}
      </Pressable>
      <ImageViewer uri={open ? uri : null} title={attachment.name} onClose={() => setOpen(false)} />
    </>
  );
}

function FileChip({
  attachment,
  icon = "file",
}: {
  readonly attachment: MessageAttachment;
  readonly icon?: "file" | "play";
}) {
  const styles = useStyles();

  return (
    <View style={styles.chip}>
      <Icon icon={icon} size={18} tone="mutedForeground" />
      <View style={styles.shrink}>
        <Txt variant="caption" numberOfLines={1}>
          {attachment.name}
        </Txt>
        <Txt variant="caption" tone="mutedForeground">
          {formatByteSize(attachment.size)}
        </Txt>
      </View>
    </View>
  );
}

function Player({ uri, title }: { readonly uri: string; readonly title: string }) {
  const styles = useStyles();
  const player = useVideoPlayer(uri, (created) => created.play());

  return (
    <VideoView
      player={player}
      style={styles.player}
      contentFit="contain"
      nativeControls
      accessibilityLabel={title}
    />
  );
}

function Recording({
  attachment,
  environmentKey,
  missionId,
  threadId,
}: Where & { readonly attachment: MessageAttachment }) {
  const styles = useStyles();
  const [uri, setUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (uri) return <Player uri={uri} title={attachment.name} />;

  const open = async () => {
    setLoading(true);

    try {
      setUri(await playableUri(environmentKey, missionId, threadId, attachment));
    } catch (cause) {
      toastError(messageOf(cause));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Play ${attachment.name}`}
      accessibilityState={{ busy: loading }}
      disabled={loading}
      onPress={() => void open()}
      style={styles.recording}
    >
      <FileChip attachment={attachment} icon="play" />
      {loading ? <Spinner /> : null}
    </Pressable>
  );
}

function ResponseEmbed({
  attachment,
  ...where
}: Where & { readonly attachment: MessageAttachment }) {
  const styles = useStyles();

  if (attachment.mediaType.startsWith("image/"))
    return <Picture attachment={attachment} large {...where} />;

  if (/^(?:video|audio)\//.test(attachment.mediaType))
    return <Recording attachment={attachment} {...where} />;

  return (
    <View style={styles.recording}>
      <FileChip attachment={attachment} />
    </View>
  );
}

export function AttachmentChips({
  attachments,
  ...where
}: Where & { readonly attachments: ReadonlyArray<MessageAttachment> }) {
  const styles = useStyles();

  return (
    <View style={styles.chips}>
      {attachments.map((attachment) =>
        attachment.mediaType.startsWith("image/") ? (
          <Picture key={attachment.id} attachment={attachment} {...where} />
        ) : (
          <FileChip key={attachment.id} attachment={attachment} />
        ),
      )}
    </View>
  );
}

export function ResponseEmbeds({
  images,
  ...where
}: Where & { readonly images: ReadonlyArray<MessageImage> }) {
  const styles = useStyles();

  return (
    <View style={styles.images}>
      {images.map(({ attachment }) => (
        <ResponseEmbed key={attachment.id} attachment={attachment} {...where} />
      ))}
    </View>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    fill: { flex: 1 },
    shrink: { flexShrink: 1 },
    chips: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 8 },
    chip: {
      maxWidth: 220,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 14,
      flexDirection: "row",
      alignItems: "center",
      gap: 9,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
    },
    thumb: {
      width: 84,
      height: 84,
      borderRadius: 14,
      overflow: "hidden",
      justifyContent: "center",
      alignItems: "stretch",
      backgroundColor: colors.active,
    },
    picture: {
      height: 220,
      borderRadius: 16,
      overflow: "hidden",
      justifyContent: "center",
      alignItems: "stretch",
      backgroundColor: colors.active,
    },
    recording: { flexDirection: "row", alignItems: "center", gap: 8 },
    player: {
      aspectRatio: 16 / 9,
      borderRadius: 16,
      overflow: "hidden",
      backgroundColor: colors.active,
    },
    images: { gap: 8, paddingTop: 8 },
    viewer: { flex: 1, backgroundColor: colors.background },
    viewerBar: { flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 8 },
  }),
);
