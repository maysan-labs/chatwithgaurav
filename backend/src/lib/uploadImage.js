import cloudinary from "./cloudinary.js";

// Cloudinary's free plan rejects images above 10 MB — stay under it so the provider never sees one.
const MAX_BYTES = 8 * 1024 * 1024;

export class ImageUploadError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "ImageUploadError";
    this.status = status;
  }
}

/**
 * The single entry point for every image upload (profile pic, chat image, group avatar, group
 * message). Validates the data URL and size, uploads to Cloudinary, and turns provider errors
 * into an ImageUploadError whose message the UI can show.
 * @returns {Promise<string>} secure_url
 */
export const uploadImage = async (dataUrl, options = {}) => {
  if (typeof dataUrl !== "string") throw new ImageUploadError("No image was received.");

  const match = /^data:image\/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) throw new ImageUploadError("That file is not a supported image.");

  const bytes = Math.floor(match[1].replace(/\s/g, "").length * 0.75);
  if (bytes > MAX_BYTES)
    throw new ImageUploadError("That image is too large (max 8 MB). Please choose a smaller photo.", 413);

  try {
    const upload = await cloudinary.uploader.upload(dataUrl, options);
    return upload.secure_url;
  } catch (error) {
    const msg = String(error?.message || "");
    if (/too large|file size/i.test(msg))
      throw new ImageUploadError("That image is too large. Please choose a smaller photo.", 413);
    if (/unsupported|invalid image|not an image|image file/i.test(msg))
      throw new ImageUploadError("That image could not be processed. Please use a JPG, PNG or WebP photo.");
    console.error("uploadImage:", error);
    throw new ImageUploadError("Image upload failed. Please try again.", 502);
  }
};

/** Controllers call this in their catch block; returns true when the error was already answered. */
export const respondIfUploadError = (error, res) => {
  if (error instanceof ImageUploadError) {
    res.status(error.status).json({ message: error.message });
    return true;
  }
  return false;
};
