/**
 * features/pets 公共出口：宠物素材加载、图片/头像组件、选择弹窗与通用弹窗。
 */
export { default as PetsPage } from './PetsPage';
export { PetImage, PetAvatar } from './PetImage';
export type { PetImageProps, PetImageSize } from './PetImage';
export { PetPickerModal } from './PetPickerModal';
export type { PetPickerModalProps } from './PetPickerModal';
export { Dialog } from './Dialog';
export type { DialogProps } from './Dialog';
export { usePetPack } from './usePetPack';
export type { PetPackView } from './usePetPack';
export {
  PET_PACK_PATH,
  PET_LICENSE_PATH,
  EGG_IMAGE_PATH,
  PET_PACK_VERSION,
  PET_LEVEL_MIN,
  PET_LEVEL_MAX,
  joinAssetUrl,
  clampPetLevel,
  loadPetPack,
  getCachedPetPack,
  resetPetPackCache,
  findPet,
  getPetStage,
  getPetDisplayName,
  randomPetId,
} from './petsPack';
