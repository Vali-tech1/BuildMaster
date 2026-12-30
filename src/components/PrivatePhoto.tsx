import { Image } from "expo-image";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  downloadPrivatePhoto,
  type PrivatePhotoSource,
} from "@/data/private-photos";

type PhotoState =
  | { status: "loading" | "ready"; uri: string }
  | { status: "downloading" | "failed" };

function onImageFailure(state: PhotoState): PhotoState {
  if (state.status !== "loading") return state;
  return { status: state.uri.startsWith("data:") ? "failed" : "downloading" };
}

type PhotoProps = {
  photo: PrivatePhotoSource;
  label: string;
  receipt?: boolean;
};

export function PrivatePhoto({ photo, label, receipt }: PhotoProps) {
  const [preview, setPreview] = useState<PrivatePhotoSource | null>(null);
  return (
    <>
      <PhotoImage
        photo={photo}
        label={label}
        receipt={receipt}
        onOpen={setPreview}
      />
      {preview && (
        <Modal visible onRequestClose={() => setPreview(null)}>
          <View style={styles.viewer}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                receipt ? "Mbyll faturën" : "Mbyll fotografinë"
              }
              onPress={() => setPreview(null)}
              style={styles.closeButton}
            >
              <Text style={styles.closeText}>Mbyll ×</Text>
            </Pressable>
            <PhotoImage photo={preview} label={label} />
          </View>
        </Modal>
      )}
    </>
  );
}

function PhotoImage({
  photo,
  label,
  receipt,
  onOpen,
}: PhotoProps & {
  onOpen?: (source: PrivatePhotoSource) => void;
}) {
  const [state, setState] = useState<PhotoState>(() =>
    photo.url
      ? { status: "loading", uri: photo.url }
      : { status: "downloading" },
  );

  useEffect(() => {
    if (state.status === "loading") {
      const timer = setTimeout(() => setState(onImageFailure), 15000);
      return () => clearTimeout(timer);
    }
    if (state.status !== "downloading") return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => {
      controller.abort();
      setState({ status: "failed" });
    }, 20000);
    void downloadPrivatePhoto(photo.path, signal).then(
      (uri) => {
        if (!signal.aborted) setState({ status: "loading", uri });
      },
      () => {
        if (!signal.aborted) setState({ status: "failed" });
      },
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [photo.path, state.status]);

  const frame = !onOpen
    ? styles.fullScreen
    : receipt
      ? styles.receipt
      : styles.thumbnail;
  if (state.status === "failed") {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} nuk u hap. Provo përsëri`}
        onPress={() => setState({ status: "downloading" })}
        style={[frame, styles.retry]}
      >
        <Text style={styles.message}>
          {receipt ? "Fotoja e faturës nuk u hap" : "Fotoja nuk u hap"}
        </Text>
        <Text style={styles.action}>Provo përsëri</Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      style={frame}
      accessibilityLabel={receipt ? `Hap faturën, ${label}` : label}
      accessibilityRole={onOpen ? "button" : "image"}
      disabled={!onOpen || state.status !== "ready"}
      onPress={() => {
        if (state.status === "ready")
          onOpen?.({ path: photo.path, url: state.uri });
      }}
    >
      <View style={receipt ? styles.receiptImage : styles.imageFrame}>
        {"uri" in state && (
          <Image
            key={state.uri === photo.url ? "original" : "download"}
            source={{ uri: state.uri }}
            style={StyleSheet.absoluteFill}
            contentFit={onOpen && !receipt ? "cover" : "contain"}
            cachePolicy="memory"
            onLoad={() =>
              setState((current) =>
                current.status === "loading" && current.uri === state.uri
                  ? { status: "ready", uri: current.uri }
                  : current,
              )
            }
            onError={() => setState(onImageFailure)}
          />
        )}
        {state.status !== "ready" && (
          <ActivityIndicator color={onOpen ? "#355d86" : "#fff"} />
        )}
      </View>
      {receipt && (
        <Text style={styles.receiptAction}>
          {state.status === "ready" ? "Hap faturën" : "Po ngarkohet fatura…"}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  viewer: { flex: 1, backgroundColor: "#0e151d", paddingVertical: 55 },
  closeButton: { alignSelf: "flex-end", padding: 14 },
  closeText: { color: "#ffffff", fontWeight: "600" },
  imageFrame: { flex: 1, justifyContent: "center" },
  receipt: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#eaf1fb",
    borderRadius: 10,
    padding: 10,
    gap: 14,
    marginVertical: 6,
    minHeight: 100,
  },
  receiptImage: { width: 84, height: 96, justifyContent: "center" },
  receiptAction: {
    flexShrink: 1,
    fontSize: 14,
    color: "#224f7b",
    fontWeight: "700",
  },
  thumbnail: {
    width: 112,
    height: 92,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#eaf1fb",
    justifyContent: "center",
  },
  fullScreen: { flex: 1, justifyContent: "center" },
  retry: {
    flexDirection: "column",
    justifyContent: "center",
    backgroundColor: "#eaf1fb",
    alignItems: "center",
    gap: 6,
  },
  message: { color: "#334155", fontSize: 12 },
  action: { color: "#224f7b", fontSize: 13, fontWeight: "700" },
});
