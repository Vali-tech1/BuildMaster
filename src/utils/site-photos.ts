import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import {
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
} from "expo-image-picker";
import { Platform } from "react-native";

export type SitePhoto = { uri: string; base64: string };

export async function pickSitePhotos(
  camera: boolean,
  limit: number,
): Promise<SitePhoto[]> {
  if (limit < 1) return [];
  if (
    camera &&
    Platform.OS !== "web" &&
    !(await requestCameraPermissionsAsync()).granted
  )
    throw new Error(
      "Lejo kamerën te cilësimet ose zgjidh një foto nga galeria.",
    );
  const result = camera
    ? await launchCameraAsync({ mediaTypes: ["images"], quality: 1 })
    : await launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: limit > 1,
        selectionLimit: limit,
        quality: 1,
      });
  if (result.canceled) return [];
  const photos: SitePhoto[] = [];
  for (const asset of result.assets.slice(0, limit)) {
    const context = ImageManipulator.manipulate(asset.uri);
    try {
      if (Math.max(asset.width, asset.height) > 1920)
        context.resize(
          asset.width >= asset.height ? { width: 1920 } : { height: 1920 },
        );
      const image = await context.renderAsync();
      try {
        const output = await image.saveAsync({
          format: SaveFormat.JPEG,
          compress: 0.8,
          base64: true,
        });
        if (!output.base64)
          throw new Error("Fotografia nuk u lexua. Zgjidhe përsëri.");
        photos.push({ uri: output.uri, base64: output.base64 });
      } finally {
        image.release();
      }
    } finally {
      context.release();
    }
  }
  return photos;
}
