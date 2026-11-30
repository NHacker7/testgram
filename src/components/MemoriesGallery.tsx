import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Calendar,
  Camera,
  Heart,
  ImagePlus,
  Sparkles,
  Trash2,
  Video,
} from 'lucide-react';
import {
  createMemory,
  deleteMemory,
  toggleMemoryFavorite,
  updateRoomState,
} from '../services/coupleService';
import { toFriendlyError } from '../services/firebase';
import type { CoupleData, MemoryItem, UserProfile } from '../types/couplegram';

interface MemoriesGalleryProps {
  profile: UserProfile;
  couple: CoupleData;
  memories: MemoryItem[];
  onToast: (title: string, subtitle?: string) => void;
}

const CURATED_SAMPLES = [
  {
    id: 'sample_coffee',
    title: 'Midnight Coffee & City Lights',
    caption: 'Late night espresso talk across time zones.',
    mediaUrl: '/src/assets/images/couplegram_memory_coffee_date_1795890810322.jpg',
    memoryDate: '2026-11-28',
    type: 'photo' as const,
  },
  {
    id: 'sample_cinema',
    title: 'Cozy Home Cinema Evening',
    caption: 'Best movie night ❤️',
    mediaUrl: '/src/assets/images/couplegram_memory_cinema_night_1795890811066.jpg',
    memoryDate: '2026-11-21',
    type: 'photo' as const,
  },
  {
    id: 'sample_stars',
    title: 'Rooftop Stargazing',
    caption: 'Counting constellations and planning our next trip.',
    mediaUrl: '/src/assets/images/couplegram_memory_stargazing_1795890811480.jpg',
    memoryDate: '2025-11-28',
    type: 'photo' as const,
  },
];

async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 960;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

export const MemoriesGallery: React.FC<MemoriesGalleryProps> = ({
  profile,
  couple,
  memories,
  onToast,
}) => {
  const [tab, setTab] = useState<'timeline' | 'photos' | 'videos' | 'favorites'>('timeline');
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [type, setType] = useState<'photo' | 'video' | 'note' | 'date'>('photo');
  const [memoryDate, setMemoryDate] = useState(new Date().toISOString().slice(0, 10));
  const [mediaUrl, setMediaUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const todayMd = new Date().toISOString().slice(5, 10);
  const onThisDay = useMemo(
    () =>
      memories.filter(
        (m) => m.memoryDate?.slice(5, 10) === todayMd && m.memoryDate !== new Date().toISOString().slice(0, 10),
      ),
    [memories, todayMd],
  );

  const filtered = useMemo(() => {
    if (tab === 'photos') return memories.filter((m) => m.type === 'photo');
    if (tab === 'videos') return memories.filter((m) => m.type === 'video');
    if (tab === 'favorites') return memories.filter((m) => m.isFavorite);
    return memories;
  }, [memories, tab]);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type.startsWith('image/')) {
      try {
        const dataUrl = await compressImageToDataUrl(file);
        setMediaUrl(dataUrl);
        setType('photo');
      } catch (err) {
        onToast('Image error', toFriendlyError(err));
      }
    } else if (file.type.startsWith('video/')) {
      if (file.size > 350000) {
        onToast('Video note', 'For Firestore sync, short video clips under 350KB or photo highlights work best.');
      } else {
        const reader = new FileReader();
        reader.onload = () => {
          setMediaUrl(String(reader.result || '').slice(0, 480000));
          setType('video');
        };
        reader.readAsDataURL(file);
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await createMemory(couple, profile.uid, {
        type,
        title,
        caption,
        mediaUrl,
        memoryDate,
        category: type === 'date' ? 'Date Night' : 'Moment',
      });
      setTitle('');
      setCaption('');
      setMediaUrl('');
      setModalOpen(false);
      onToast('Memory saved ❤️');
    } catch (err) {
      onToast('Could not save memory', toFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSeedStarterMemory = async (sample: typeof CURATED_SAMPLES[number]) => {
    try {
      await createMemory(couple, profile.uid, {
        type: sample.type,
        title: sample.title,
        caption: sample.caption,
        mediaUrl: sample.mediaUrl,
        memoryDate: sample.memoryDate,
        category: 'Moment',
      });
      onToast('Added to Our Memories ❤️');
    } catch (err) {
      onToast('Could not add memory', toFriendlyError(err));
    }
  };

  const handleFeatureInRoom = async (item: MemoryItem) => {
    if (!item.mediaUrl) return;
    try {
      await updateRoomState(couple.coupleId, {
        featuredPhotoUrl: item.mediaUrl,
        featuredPhotoTitle: item.title,
      });
      onToast('Added to 3D Couple Room frame 🖼️', item.title);
    } catch (err) {
      onToast('Could not update room frame', toFriendlyError(err));
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-[#f28da0] font-medium">Private Couple Archive</p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight mt-1">
            Our Memories &amp; Gallery
          </h1>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="min-h-[48px] px-5 py-3 rounded-2xl bg-[#d95f76] hover:bg-[#e16d83] text-white text-sm font-semibold inline-flex items-center gap-2"
        >
          <ImagePlus className="w-4 h-4" />
          Add Memory
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-white/5 border border-white/10 w-fit">
        {([
          ['timeline', 'Memories'],
          ['photos', 'Photos'],
          ['videos', 'Videos'],
          ['favorites', 'Favorites'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === key ? 'bg-[#d95f76] text-white' : 'text-[#9e9aa8] hover:text-[#f5f2eb]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* On This Day */}
      {onThisDay.length > 0 && (
        <div className="glass-surface rounded-3xl p-5 border-[#9d84d4]/30 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#d4c7f5]">
            <Sparkles className="w-4 h-4" />
            On This Day
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {onThisDay.map((m) => (
              <div key={m.id} className="rounded-2xl bg-white/5 p-3.5 flex items-center gap-3">
                {m.mediaUrl && (
                  <img
                    src={m.mediaUrl}
                    alt={m.title}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-xl object-cover shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{m.title}</p>
                  <p className="text-xs text-[#9e9aa8]">{m.memoryDate}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Memories Grid or Emotional Empty State */}
      {filtered.length === 0 ? (
        <div className="glass-surface rounded-3xl p-8 sm:p-12 text-center space-y-6">
          <div className="w-14 h-14 rounded-2xl bg-[#d95f76]/15 text-[#f28da0] flex items-center justify-center mx-auto">
            <Camera className="w-7 h-7" />
          </div>
          <div className="space-y-2 max-w-md mx-auto">
            <h2 className="text-xl font-semibold">
              Your story starts here. Create your first memory ❤️
            </h2>
            <p className="text-sm text-[#9e9aa8]">
              Save photos, movie nights, special dates, and quiet notes that only the two of you can see.
            </p>
          </div>
          <div className="grid sm:grid-cols-3 gap-4 pt-2 text-left">
            {CURATED_SAMPLES.map((s) => (
              <div key={s.id} className="rounded-2xl bg-white/[0.04] border border-white/10 overflow-hidden flex flex-col">
                <img
                  src={s.mediaUrl}
                  alt={s.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-36 object-cover"
                />
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">{s.title}</p>
                    <p className="text-xs text-[#9e9aa8] mt-0.5">{s.caption}</p>
                  </div>
                  <button
                    onClick={() => void handleSeedStarterMemory(s)}
                    className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium"
                  >
                    Save Inspiration
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="glass-surface rounded-3xl overflow-hidden flex flex-col justify-between"
            >
              {item.mediaUrl && item.type === 'photo' && (
                <img
                  src={item.mediaUrl}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-52 object-cover"
                />
              )}
              {item.mediaUrl && item.type === 'video' && (
                <video
                  src={item.mediaUrl}
                  controls
                  className="w-full h-52 object-cover bg-black"
                />
              )}
              <div className="p-5 space-y-3 flex-1 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs text-[#9e9aa8]">
                    <Calendar className="w-3.5 h-3.5" />
                    <span className="tabular-nums">{item.memoryDate}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{item.type}</span>
                  </div>
                  <h3 className="text-base font-semibold">{item.title}</h3>
                  {item.caption && (
                    <p className="text-sm text-[#dcd6cb] leading-relaxed">
                      {item.caption}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/5">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() =>
                        void toggleMemoryFavorite(couple.coupleId, item.id, !item.isFavorite)
                      }
                      className={`min-h-[40px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 ${
                        item.isFavorite ? 'text-[#f28da0] bg-[#d95f76]/15' : 'text-[#9e9aa8] hover:text-white'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${item.isFavorite ? 'fill-current' : ''}`} />
                      {item.isFavorite ? 'Favorited' : 'Favorite'}
                    </button>
                    {item.mediaUrl && item.type === 'photo' && (
                      <button
                        type="button"
                        onClick={() => void handleFeatureInRoom(item)}
                        className="min-h-[40px] px-3 rounded-xl bg-white/8 hover:bg-white/15 text-[#dcd6cb] text-xs font-medium inline-flex items-center gap-1.5"
                        title="Display in 3D Couple Room photo frame"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#f28da0]" />
                        In Room
                      </button>
                    )}
                  </div>
                  <button
                    onClick={() => void deleteMemory(couple.coupleId, item.id)}
                    className="min-h-[40px] min-w-[40px] rounded-xl text-[#9e9aa8] hover:text-[#f28da0] flex items-center justify-center"
                    aria-label="Delete memory"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Memory Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-0 sm:p-6"
          >
            <motion.form
              onSubmit={handleSave}
              initial={{ y: 30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 30, opacity: 0 }}
              className="w-full sm:max-w-md glass-panel-solid rounded-t-3xl sm:rounded-3xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold">Create a Memory</h3>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[40px] px-3 rounded-xl bg-white/10 text-xs"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="min-h-[44px] px-3 rounded-2xl bg-white/5 border border-white/10 text-xs flex items-center justify-center gap-2 cursor-pointer hover:bg-white/10">
                  <Camera className="w-4 h-4 text-[#f28da0]" />
                  Upload Photo
                  <input type="file" accept="image/*" onChange={handleFilePick} className="hidden" />
                </label>
                <label className="min-h-[44px] px-3 rounded-2xl bg-white/5 border border-white/10 text-xs flex items-center justify-center gap-2 cursor-pointer hover:bg-white/10">
                  <Video className="w-4 h-4 text-[#9d84d4]" />
                  Short Clip
                  <input type="file" accept="video/*" onChange={handleFilePick} className="hidden" />
                </label>
              </div>

              {mediaUrl && type === 'photo' && (
                <img
                  src={mediaUrl}
                  alt="Memory preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-36 object-cover rounded-2xl"
                />
              )}

              <input
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Memory title (e.g. Late night movie)"
                className="w-full min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm"
              />
              <textarea
                rows={3}
                maxLength={1000}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Write a sweet note or caption…"
                className="w-full px-4 py-3 rounded-2xl bg-white/5 border border-white/10 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={memoryDate}
                  onChange={(e) => setMemoryDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-2xl bg-white/5 border border-white/10 text-xs"
                />
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as 'photo' | 'video' | 'note' | 'date')}
                  className="w-full min-h-[44px] px-3 rounded-2xl bg-[#111118] border border-white/10 text-xs"
                >
                  <option value="photo">Photo</option>
                  <option value="note">Note</option>
                  <option value="date">Date Night</option>
                  <option value="video">Video</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[48px] rounded-2xl bg-[#d95f76] text-white text-sm font-semibold disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Memory ❤️'}
              </button>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
