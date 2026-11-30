import { supabase } from "@/lib/supabase";

const menuImageBucket = "lokalink-menu";
const menuImageTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
const maximumImageSize = 5 * 1024 * 1024;

export async function registerOwnerBusinessWithMenuImage(user, details, imageFile) {
  if (!supabase || !user) {
    throw new Error("Masuk dengan akun LokaLink sebelum mendaftarkan UMKM.");
  }
  if (!imageFile || !menuImageTypes.has(imageFile.type)) {
    throw new Error("Pilih foto menu berformat JPG, PNG, atau WebP.");
  }
  if (imageFile.size > maximumImageSize) {
    throw new Error("Ukuran foto menu maksimal 5 MB.");
  }

  const imagePath = `${user.id}/${crypto.randomUUID()}.${menuImageTypes.get(imageFile.type)}`;
  const { error: uploadError } = await supabase.storage
    .from(menuImageBucket)
    .upload(imagePath, imageFile, {
      cacheControl: "3600",
      contentType: imageFile.type,
      upsert: false,
    });
  if (uploadError) throw uploadError;

  const { data: businessId, error: registrationError } = await supabase.rpc(
    "register_owner_business_with_menu_image",
    {
      p_name: details.name.trim(),
      p_category: details.category,
      p_description: details.description.trim(),
      p_address: details.address.trim(),
      p_owner_name: details.ownerName.trim(),
      p_contact_phone: details.phone.trim(),
      p_menu_image_path: imagePath,
      p_products: details.products,
    },
  );
  if (registrationError) {
    const { error: cleanupError } = await supabase.storage
      .from(menuImageBucket)
      .remove([imagePath]);
    if (cleanupError) {
      throw new Error(
        `${registrationError.message} Gambar sementara gagal dibersihkan: ${cleanupError.message}`,
      );
    }
    throw registrationError;
  }

  return businessId;
}

export function getMenuImageUrl(imagePath) {
  if (!imagePath) return null;
  if (imagePath.startsWith("/") || imagePath.startsWith("https://") || imagePath.startsWith("http://")) {
    return imagePath;
  }
  if (!supabase) return null;
  return supabase.storage.from(menuImageBucket).getPublicUrl(imagePath).data.publicUrl;
}
