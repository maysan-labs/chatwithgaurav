import { useState, useRef } from "react";
import { LogOutIcon, VolumeOffIcon, Volume2Icon } from "lucide-react";
import { useAuthStore } from "../store/useAuthStore";
import { fileToImageDataUrl } from "../lib/image";
import toast from "react-hot-toast";
import { useChatStore } from "../store/useChatStore";
import { useEffect } from "react";
import DarkModeToggle from "./DarkModeToggle";
const mouseClickSound = new Audio("/sounds/mouse-click.mp3");

function ProfileHeader() {
  const { logout, authUser, updateProfile } = useAuthStore();
  const { isSoundEnabled, toggleSound } = useChatStore();
  const [selectedImg, setSelectedImg] = useState(authUser?.profilePic || null);
  useEffect(() => {
  if (authUser?.profilePic) {
    setSelectedImg(authUser.profilePic);
  }
}, [authUser]);

  const fileInputRef = useRef(null);

  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const base64Image = await fileToImageDataUrl(file, { maxDim: 800 });
      setSelectedImg(base64Image);
      await updateProfile({ profilePic: base64Image });
    } catch (err) {
      toast.error(err.message || "Could not read that image");
    }
  };

  return (
    <div className="p-4 sm:p-6 border-b border-slate-700/50">
      <div className="flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          {/* AVATAR */}
          <div className="avatar online flex-shrink-0">
            <button
              className="size-12 sm:size-14 rounded-full overflow-hidden relative group"
              onClick={() => fileInputRef.current.click()}
            >
              <img
                src={selectedImg || authUser.profilePic || "/avatar.png"}
                alt="User image"
                className="size-full object-cover"
              />
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <span className="text-white text-xs">Change</span>
              </div>
            </button>

            <input
              type="file"
              accept="image/*"
              ref={fileInputRef}
              onChange={handleImageUpload}
              className="hidden"
            />
          </div>

          {/* USERNAME & ONLINE TEXT */}
          <div className="min-w-0 flex-1">
            <h3 className="text-slate-200 font-medium text-sm sm:text-base max-w-[120px] sm:max-w-[180px] truncate">
              {authUser.fullName}
            </h3>

            <p className="text-slate-400 text-xs">Online</p>
          </div>
        </div>

        {/* BUTTONS */}
        <div className="flex gap-2 sm:gap-3 items-center flex-shrink-0">
          {/* DARK MODE TOGGLE */}
          <DarkModeToggle />

          {/* SOUND TOGGLE BTN */}
          <button
            className="text-slate-400 hover:text-slate-200 transition-colors p-2 rounded-lg bg-slate-800/50 hover:bg-slate-700/50"
            onClick={() => {
              // play click sound before toggling
              mouseClickSound.currentTime = 0; // reset to start
              mouseClickSound.play().catch((error) => console.log("Audio play failed:", error));
              toggleSound();
            }}
          >
            {isSoundEnabled ? (
              <Volume2Icon className="size-5" />
            ) : (
              <VolumeOffIcon className="size-5" />
            )}
          </button>

          {/* LOGOUT BTN */}
          <button
            className="text-slate-400 hover:text-slate-200 transition-colors p-2 rounded-lg bg-slate-800/50 hover:bg-slate-700/50"
            onClick={logout}
          >
            <LogOutIcon className="size-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
export default ProfileHeader;
