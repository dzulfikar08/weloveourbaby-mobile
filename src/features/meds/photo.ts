import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import type { ImagePart } from '@/features/ai/types';

/** Long side sent to the model: labels stay readable, uploads stay small. */
const MAX_SIDE = 1600;

export interface LabelPhoto {
  /** Kept copy in the app's documents (survives cache clean-up). */
  uri: string;
  image: ImagePart;
}

async function prepare(asset: ImagePicker.ImagePickerAsset): Promise<LabelPhoto> {
  const context = ImageManipulator.manipulate(asset.uri).resize(asset.width >= asset.height ? { width: Math.min(MAX_SIDE, asset.width || MAX_SIDE) } : { height: Math.min(MAX_SIDE, asset.height || MAX_SIDE) });
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  const dir = new Directory(Paths.document, 'labels');
  if (!dir.exists) dir.create({ intermediates: true });
  const dest = new File(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`);
  new File(saved.uri).copy(dest);
  return { uri: dest.uri, image: { mediaType: 'image/jpeg', base64: saved.base64 ?? '' } };
}

/** Takes one label photo with the camera. Null when cancelled or not allowed. */
export async function takeLabelPhoto(): Promise<LabelPhoto[] | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return null;
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 });
  if (result.canceled) return null;
  return Promise.all(result.assets.map(prepare));
}

/** Picks one or more label photos from the gallery (up to 10). Null when cancelled. */
export async function pickLabelPhotos(): Promise<LabelPhoto[] | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 10, quality: 0.9 });
  if (result.canceled) return null;
  return Promise.all(result.assets.map(prepare));
}
