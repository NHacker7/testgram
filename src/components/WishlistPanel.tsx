import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  Edit3,
  ExternalLink,
  Gift,
  Heart,
  Image as ImageIcon,
  Lock,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  addWishlistItem,
  deleteWishlistItem,
  updateWishlistItem,
  upsertPrivateGiftPlan,
} from '../services/coupleService';
import { toFriendlyError } from '../services/firebase';
import {
  formatRelativeTime,
  getNextBirthdayCountdown,
  getPartnerBirthdayDisplayName,
} from '../utils/birthdayUtils';
import type {
  CoupleData,
  PrivateGiftPlan,
  UserProfile,
  WishlistCategory,
  WishlistItem,
} from '../types/couplegram';

export const WISHLIST_CATEGORIES: {
  id: WishlistCategory;
  emoji: string;
  label: string;
}[] = [
  { id: 'Fashion', emoji: '👕', label: 'Fashion' },
  { id: 'Electronics', emoji: '🎧', label: 'Electronics' },
  { id: 'Food', emoji: '☕', label: 'Food' },
  { id: 'Travel', emoji: '✈️', label: 'Travel' },
  { id: 'Beauty', emoji: '✨', label: 'Beauty' },
  { id: 'Books', emoji: '📖', label: 'Books' },
  { id: 'Gifts', emoji: '🎁', label: 'Gifts' },
  { id: 'Experiences', emoji: '🎟️', label: 'Experiences' },
  { id: 'Dates', emoji: '🕯️', label: 'Dates' },
  { id: 'Other', emoji: '💫', label: 'Other' },
];

function categoryMeta(cat: WishlistCategory) {
  return WISHLIST_CATEGORIES.find((c) => c.id === cat) || WISHLIST_CATEGORIES[9];
}

function parseNumericPrice(raw: string): number | undefined {
  const cleaned = raw.replace(/,/g, '').match(/\d+(\.\d{1,2})?/);
  if (!cleaned) return undefined;
  const val = Number(cleaned[0]);
  return Number.isFinite(val) && val >= 0 ? val : undefined;
}

function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) return `https://${trimmed}`;
  return null;
}

interface WishlistPanelProps {
  profile: UserProfile;
  couple: CoupleData;
  wishlistItems: WishlistItem[];
  privateGiftPlans: Record<string, PrivateGiftPlan>;
  partnerName: string;
  initialSubTab?: 'mine' | 'partner';
  onToast: (title: string, subtitle?: string) => void;
}

type SortKey = 'recent' | 'category' | 'price' | 'favorites';

export const WishlistPanel: React.FC<WishlistPanelProps> = ({
  profile,
  couple,
  wishlistItems,
  privateGiftPlans,
  partnerName,
  initialSubTab = 'mine',
  onToast,
}) => {
  const isUserA = couple.userA === profile.uid;
  const partnerSnap = isUserA ? couple.partnerB : couple.partnerA;

  const [tab, setTab] = useState<'mine' | 'partner'>(initialSubTab);
  const [sortBy, setSortBy] = useState<SortKey>('recent');
  const [birthdayIdeasOnly, setBirthdayIdeasOnly] = useState(false);

  // Add / Edit Form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<WishlistItem | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<WishlistCategory>('Gifts');
  const [priceText, setPriceText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [isFavorite, setIsFavorite] = useState(false);
  const [saving, setSaving] = useState(false);

  // Delete confirmation & private partner notes drawer
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [openNoteWishId, setOpenNoteWishId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState('');
  const [draftReminder, setDraftReminder] = useState('');

  const myItems = useMemo(
    () => wishlistItems.filter((w) => w.ownerId === profile.uid),
    [wishlistItems, profile.uid],
  );
  const partnerItems = useMemo(
    () => wishlistItems.filter((w) => w.ownerId !== profile.uid),
    [wishlistItems, profile.uid],
  );

  const savedOrPlannedCount = useMemo(() => {
    return partnerItems.filter((item) => {
      const plan = privateGiftPlans[item.id];
      return Boolean(plan && (plan.savedForLater || plan.planned));
    }).length;
  }, [partnerItems, privateGiftPlans]);

  const partnerBirthdayCountdown = useMemo(() => {
    if (!partnerSnap?.birthdayMonth || !partnerSnap?.birthdayDay) return null;
    return getNextBirthdayCountdown(partnerSnap.birthdayMonth, partnerSnap.birthdayDay);
  }, [partnerSnap?.birthdayMonth, partnerSnap?.birthdayDay]);

  const partnerBirthdayLabel = useMemo(
    () => getPartnerBirthdayDisplayName(partnerSnap, partnerName),
    [partnerSnap, partnerName],
  );

  const displayedItems = useMemo(() => {
    const base = tab === 'mine' ? [...myItems] : [...partnerItems];
    const filtered =
      tab === 'partner' && birthdayIdeasOnly
        ? base.filter((item) => {
            const p = privateGiftPlans[item.id];
            return Boolean(p && (p.savedForLater || p.planned));
          })
        : base;

    filtered.sort((a, b) => {
      if (sortBy === 'favorites') {
        const fa = a.isFavorite ? 1 : 0;
        const fb = b.isFavorite ? 1 : 0;
        if (fa !== fb) return fb - fa;
        return (b.createdAtMs || 0) - (a.createdAtMs || 0);
      }
      if (sortBy === 'category') {
        const cmp = a.category.localeCompare(b.category);
        if (cmp !== 0) return cmp;
        return (b.createdAtMs || 0) - (a.createdAtMs || 0);
      }
      if (sortBy === 'price') {
        const pa = typeof a.priceValue === 'number' ? a.priceValue : Number.MAX_SAFE_INTEGER;
        const pb = typeof b.priceValue === 'number' ? b.priceValue : Number.MAX_SAFE_INTEGER;
        if (pa !== pb) return pa - pb;
        return (b.createdAtMs || 0) - (a.createdAtMs || 0);
      }
      return (b.createdAtMs || 0) - (a.createdAtMs || 0);
    });
    return filtered;
  }, [tab, myItems, partnerItems, birthdayIdeasOnly, privateGiftPlans, sortBy]);

  const resetForm = () => {
    setEditingItem(null);
    setTitle('');
    setDescription('');
    setCategory('Gifts');
    setPriceText('');
    setLinkUrl('');
    setImageUrl('');
    setIsFavorite(false);
    setFormOpen(false);
  };

  const openAddForm = () => {
    resetForm();
    setFormOpen(true);
  };

  const openEditForm = (item: WishlistItem) => {
    setEditingItem(item);
    setTitle(item.title);
    setDescription(item.description || '');
    setCategory(item.category || 'Other');
    setPriceText(item.priceText || '');
    setLinkUrl(item.linkUrl || '');
    setImageUrl(item.imageUrl || '');
    setIsFavorite(Boolean(item.isFavorite));
    setFormOpen(true);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 640;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/jpeg', 0.78);
        setImageUrl(compressed);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSubmitWish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      onToast('Please enter a wish name');
      return;
    }
    setSaving(true);
    try {
      const numericPrice = priceText.trim() ? parseNumericPrice(priceText.trim()) : undefined;
      if (editingItem) {
        await updateWishlistItem(couple.coupleId, editingItem.id, {
          title: title.trim(),
          description: description.trim(),
          category,
          priceText: priceText.trim(),
          priceValue: numericPrice ?? null,
          linkUrl: linkUrl.trim(),
          imageUrl: imageUrl.trim(),
          isFavorite,
        });
        onToast('Wish updated ❤️');
      } else {
        await addWishlistItem(couple, profile, {
          title: title.trim(),
          description: description.trim(),
          category,
          priceText: priceText.trim(),
          priceValue: numericPrice,
          linkUrl: linkUrl.trim(),
          imageUrl: imageUrl.trim(),
          isFavorite,
        });
        onToast('Added to your wishlist ❤️', `${partnerName} can see it now`);
      }
      resetForm();
    } catch (err) {
      onToast('Could not save wish', toFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (wishId: string) => {
    try {
      await deleteWishlistItem(couple.coupleId, wishId);
      setConfirmDeleteId(null);
      onToast('Wish removed');
    } catch (err) {
      onToast('Could not remove wish', toFriendlyError(err));
    }
  };

  const handleToggleFavorite = async (item: WishlistItem) => {
    try {
      await updateWishlistItem(couple.coupleId, item.id, {
        isFavorite: !item.isFavorite,
      });
    } catch (err) {
      onToast('Could not update favorite', toFriendlyError(err));
    }
  };

  const handleTogglePlanFlag = async (
    wishId: string,
    field: 'savedForLater' | 'planned' | 'purchased',
  ) => {
    const current = privateGiftPlans[wishId];
    const nextVal = !(current?.[field] ?? false);
    const updates: Partial<PrivateGiftPlan> = { [field]: nextVal };
    if (field === 'planned' && nextVal && !current?.savedForLater) {
      updates.savedForLater = true;
    }
    if (field === 'purchased' && nextVal) {
      updates.planned = true;
      updates.savedForLater = true;
    }
    try {
      await upsertPrivateGiftPlan(profile.uid, couple.coupleId, wishId, current, updates);
      if (field === 'planned' && nextVal) {
        onToast('Marked as Planned Gift 🎁', 'Strictly private — only visible to you');
      } else if (field === 'savedForLater' && nextVal) {
        onToast('Saved to Birthday Ideas ❤️', 'Strictly private — only visible to you');
      }
    } catch (err) {
      onToast('Could not update gift plan', toFriendlyError(err));
    }
  };

  const handleOpenPrivateNote = (wishId: string) => {
    if (openNoteWishId === wishId) {
      setOpenNoteWishId(null);
      return;
    }
    const existing = privateGiftPlans[wishId];
    setDraftNote(existing?.privateNote || '');
    setDraftReminder(existing?.reminderDate || '');
    setOpenNoteWishId(wishId);
  };

  const handleSavePrivateNote = async (wishId: string) => {
    try {
      await upsertPrivateGiftPlan(
        profile.uid,
        couple.coupleId,
        wishId,
        privateGiftPlans[wishId],
        {
          privateNote: draftNote.trim(),
          reminderDate: draftReminder,
        },
      );
      setOpenNoteWishId(null);
      onToast('Private gift note saved 🔒', 'Only visible to you');
    } catch (err) {
      onToast('Could not save note', toFriendlyError(err));
    }
  };

  return (
    <div className="space-y-4">
      {/* Wishlist Sub-Tabs */}
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/5 border border-white/10">
        <button
          type="button"
          onClick={() => {
            setTab('mine');
            setBirthdayIdeasOnly(false);
          }}
          className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
            tab === 'mine' ? 'bg-[#d95f76] text-white' : 'text-[#9e9aa8] hover:text-[#f5f2eb]'
          }`}
        >
          <span>❤️ My Wishlist</span>
          <span className="px-1.5 py-0.5 rounded-full bg-black/20 text-[10px] tabular-nums">
            {myItems.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('partner');
            setFormOpen(false);
          }}
          className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
            tab === 'partner' ? 'bg-[#9d84d4] text-white' : 'text-[#9e9aa8] hover:text-[#f5f2eb]'
          }`}
        >
          <span className="truncate">💝 {partnerName}&apos;s List</span>
          <span className="px-1.5 py-0.5 rounded-full bg-black/20 text-[10px] tabular-nums">
            {partnerItems.length}
          </span>
        </button>
      </div>

      {/* Birthday + Wishlist Integrated Banner (on Partner tab) */}
      {tab === 'partner' &&
        partnerBirthdayCountdown &&
        (partnerBirthdayCountdown.isToday || partnerBirthdayCountdown.totalDaysUntil <= 30) && (
          <div className="rounded-2xl bg-gradient-to-r from-[#d95f76]/20 via-[#9d84d4]/15 to-[#d95f76]/10 border border-[#d95f76]/35 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-[#f5f2eb]">
                {partnerBirthdayCountdown.isToday
                  ? `🎂 It's ${partnerBirthdayLabel}'s birthday today! ❤️`
                  : `🎂 ${partnerBirthdayLabel}'s birthday is in ${partnerBirthdayCountdown.totalDaysUntil} ${
                      partnerBirthdayCountdown.totalDaysUntil === 1 ? 'day' : 'days'
                    }.`}
              </p>
              <p className="text-[11px] text-[#dcd6cb]">
                {savedOrPlannedCount > 0
                  ? `You have ${savedOrPlannedCount} saved ${
                      savedOrPlannedCount === 1 ? 'wish' : 'wishes'
                    } from ${partnerName}'s list.`
                  : `Browse ${partnerName}'s list and save private gift ideas below.`}
              </p>
            </div>
            {savedOrPlannedCount > 0 && (
              <button
                type="button"
                onClick={() => setBirthdayIdeasOnly((v) => !v)}
                className={`min-h-[34px] px-3 rounded-xl text-[11px] font-semibold shrink-0 transition-colors ${
                  birthdayIdeasOnly
                    ? 'bg-[#d95f76] text-white'
                    : 'bg-white/10 hover:bg-white/20 text-[#f5f2eb]'
                }`}
              >
                {birthdayIdeasOnly ? 'Show All Wishes' : '🎁 Birthday Ideas'}
              </button>
            )}
          </div>
        )}

      {/* Action + Sort Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {tab === 'mine' ? (
          <button
            type="button"
            onClick={() => (formOpen ? resetForm() : openAddForm())}
            className="min-h-[40px] px-4 rounded-xl bg-[#d95f76] hover:bg-[#e16d83] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            {formOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {formOpen ? 'Close Form' : 'Add a Wish'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setBirthdayIdeasOnly((v) => !v)}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
              birthdayIdeasOnly
                ? 'bg-[#d95f76]/25 border-[#d95f76] text-white'
                : 'bg-white/5 hover:bg-white/10 border-white/10 text-[#dcd6cb]'
            }`}
          >
            <Gift className="w-3.5 h-3.5 text-[#f28da0]" />
            Birthday Ideas ({savedOrPlannedCount})
          </button>
        )}

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-[#9e9aa8]">Sort:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="min-h-[36px] px-2.5 rounded-xl bg-[#0b0b12] border border-white/10 text-xs text-[#dcd6cb]"
          >
            <option value="recent">Recently Added</option>
            <option value="favorites">Favorites First</option>
            <option value="category">Category</option>
            <option value="price">Price (Low–High)</option>
          </select>
        </div>
      </div>

      {/* Add / Edit Wish Form */}
      {formOpen && tab === 'mine' && (
        <form
          onSubmit={handleSubmitWish}
          className="rounded-2xl bg-white/[0.04] border border-[#d95f76]/35 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-[#f5f2eb] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#f28da0]" />
              {editingItem ? 'Edit Wish' : 'Add Something You’d Love'}
            </h4>
            <button
              type="button"
              onClick={() => setIsFavorite((v) => !v)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 border ${
                isFavorite
                  ? 'bg-amber-400/20 border-amber-300/50 text-amber-200'
                  : 'bg-white/5 border-white/10 text-[#9e9aa8]'
              }`}
            >
              <Star className={`w-3 h-3 ${isFavorite ? 'fill-amber-300 text-amber-300' : ''}`} />
              {isFavorite ? 'Top Wish' : 'Mark Favorite'}
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Wish name (e.g. White Sneakers)"
              className="w-full min-h-[40px] px-3 rounded-xl bg-black/35 border border-white/10 text-xs text-[#f5f2eb] placeholder-[#9e9aa8]"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as WishlistCategory)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#0b0b12] border border-white/10 text-xs text-[#f5f2eb]"
            >
              {WISHLIST_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.label}
                </option>
              ))}
            </select>
          </div>

          <textarea
            rows={2}
            maxLength={600}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Color, size, scent, or why you love it (optional)"
            className="w-full px-3 py-2 rounded-xl bg-black/35 border border-white/10 text-xs text-[#f5f2eb] placeholder-[#9e9aa8]"
          />

          <div className="grid sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              maxLength={32}
              value={priceText}
              onChange={(e) => setPriceText(e.target.value)}
              placeholder="Approx. price (optional, e.g. $65)"
              className="w-full min-h-[40px] px-3 rounded-xl bg-black/35 border border-white/10 text-xs text-[#f5f2eb] placeholder-[#9e9aa8]"
            />
            <input
              type="text"
              maxLength={500}
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="Product or inspiration link (optional)"
              className="w-full min-h-[40px] px-3 rounded-xl bg-black/35 border border-white/10 text-xs text-[#f5f2eb] placeholder-[#9e9aa8]"
            />
          </div>

          {/* Optional Image Upload or URL */}
          <div className="flex flex-wrap items-center gap-2">
            <label className="min-h-[36px] px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-[#f28da0]" />
              Upload Photo
              <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
            </label>
            <input
              type="text"
              maxLength={500}
              value={imageUrl.startsWith('data:') ? '' : imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder={imageUrl.startsWith('data:') ? 'Photo attached ✓' : 'Or paste image URL (optional)'}
              className="flex-1 min-w-[160px] min-h-[36px] px-3 rounded-xl bg-black/35 border border-white/10 text-xs text-[#f5f2eb] placeholder-[#9e9aa8]"
            />
            {imageUrl && (
              <button
                type="button"
                onClick={() => setImageUrl('')}
                className="px-2.5 min-h-[36px] rounded-xl bg-white/8 text-[11px] text-[#f28da0]"
              >
                Clear Photo
              </button>
            )}
          </div>

          {imageUrl && (
            <div className="flex items-center gap-3 p-2 rounded-xl bg-black/25 border border-white/10">
              <img
                src={imageUrl}
                alt="Wish preview"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-lg object-cover shrink-0"
              />
              <span className="text-[11px] text-[#9e9aa8]">Preview image ready</span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[42px] rounded-xl bg-[#d95f76] hover:bg-[#e16d83] text-white text-xs font-semibold disabled:opacity-50"
            >
              {saving ? 'Saving…' : editingItem ? 'Save Changes' : 'Save to My Wishlist ❤️'}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[42px] px-4 rounded-xl bg-white/10 text-xs font-medium"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Wish List or Empty State */}
      {displayedItems.length === 0 ? (
        <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-7 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#d95f76]/15 border border-[#d95f76]/30 flex items-center justify-center mx-auto text-xl">
            {tab === 'mine' ? '❤️' : '💝'}
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[#f5f2eb]">
              {tab === 'partner' && birthdayIdeasOnly
                ? 'No saved birthday ideas yet'
                : 'Nothing here yet ❤️'}
            </p>
            <p className="text-xs text-[#9e9aa8] max-w-xs mx-auto">
              {tab === 'mine'
                ? "Add something you'd love so your partner always knows thoughtful gifts and dates for you."
                : birthdayIdeasOnly
                  ? `Tap "Save" or "Plan Gift" on wishes in ${partnerName}'s list to organize private gift ideas.`
                  : `${partnerName} hasn't added wishes yet. Check back soon or add your own!`}
            </p>
          </div>
          {tab === 'mine' && !formOpen && (
            <button
              type="button"
              onClick={openAddForm}
              className="min-h-[42px] px-5 rounded-xl bg-[#d95f76] hover:bg-[#e16d83] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Your First Wish
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {displayedItems.map((item) => {
            const meta = categoryMeta(item.category);
            const mine = item.ownerId === profile.uid;
            const plan = !mine ? privateGiftPlans[item.id] : undefined;
            const extHref = safeExternalUrl(item.linkUrl);
            const confirmingDelete = confirmDeleteId === item.id;
            const noteOpen = openNoteWishId === item.id;

            return (
              <div
                key={item.id}
                className={`rounded-2xl border p-3.5 transition-all space-y-3 ${
                  item.isFavorite
                    ? 'bg-gradient-to-br from-[#d95f76]/12 via-white/[0.04] to-white/[0.02] border-[#d95f76]/35'
                    : 'bg-white/[0.03] border-white/10'
                }`}
              >
                <div className="flex items-start gap-3">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-xl object-cover shrink-0 border border-white/10 bg-black/30"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-2xl shrink-0">
                      {meta.emoji}
                    </div>
                  )}

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="text-sm font-semibold text-[#f5f2eb] leading-snug break-words">
                          {item.title}
                        </h4>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/8 text-[10px] font-medium text-[#dcd6cb]">
                            {meta.emoji} {meta.label}
                          </span>
                          {item.priceText && (
                            <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold tabular-nums">
                              {item.priceText}
                            </span>
                          )}
                          <span className="text-[10px] text-[#9e9aa8]">
                            {formatRelativeTime(item.createdAtMs)}
                          </span>
                        </div>
                      </div>

                      {mine ? (
                        <button
                          type="button"
                          onClick={() => void handleToggleFavorite(item)}
                          title={item.isFavorite ? 'Remove from favorites' : 'Mark as top wish'}
                          className="p-1.5 rounded-lg hover:bg-white/10 shrink-0"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              item.isFavorite
                                ? 'fill-amber-300 text-amber-300'
                                : 'text-[#9e9aa8]'
                            }`}
                          />
                        </button>
                      ) : (
                        item.isFavorite && (
                          <span
                            title="Partner's top wish"
                            className="p-1 text-amber-300 shrink-0 inline-flex items-center gap-0.5 text-[10px] font-semibold"
                          >
                            <Star className="w-3.5 h-3.5 fill-amber-300" />
                          </span>
                        )
                      )}
                    </div>

                    {item.description && (
                      <p className="text-xs text-[#cfc9d8] leading-relaxed pt-0.5">
                        {item.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {extHref && (
                        <a
                          href={extHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#9d84d4]/20 hover:bg-[#9d84d4]/30 text-[11px] font-medium text-[#e4dbfa] transition-colors"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Open Link
                        </a>
                      )}
                      {item.imageUrl && !item.imageUrl.startsWith('data:') && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-[#9e9aa8]">
                          <ImageIcon className="w-3 h-3" /> Photo
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Owner Controls (strictly owner only) */}
                {mine && (
                  <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                    {confirmingDelete ? (
                      <div className="w-full flex flex-wrap items-center justify-between gap-2 bg-red-500/10 border border-red-500/25 rounded-xl px-3 py-2">
                        <span className="text-[11px] text-red-200">
                          Remove this wish from your wishlist?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[30px] px-2.5 rounded-lg bg-white/10 text-[11px]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleConfirmDelete(item.id)}
                            className="min-h-[30px] px-2.5 rounded-lg bg-red-600 text-white text-[11px] font-semibold"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <span className="text-[10px] text-[#9e9aa8]">
                          Visible to {partnerName}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditForm(item)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] font-medium inline-flex items-center gap-1"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-white/8 hover:bg-red-500/20 text-[11px] font-medium text-[#f28da0] inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* Partner Strictly Private Gift Planning Actions */}
                {!mine && (
                  <div className="pt-2 border-t border-white/10 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleTogglePlanFlag(item.id, 'savedForLater')}
                          className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                            plan?.savedForLater
                              ? 'bg-[#d95f76]/25 border border-[#d95f76]/50 text-white'
                              : 'bg-white/6 hover:bg-white/12 text-[#dcd6cb]'
                          }`}
                        >
                          <Heart
                            className={`w-3 h-3 ${
                              plan?.savedForLater ? 'fill-[#f28da0] text-[#f28da0]' : ''
                            }`}
                          />
                          {plan?.savedForLater ? 'Saved' : 'Save'}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleTogglePlanFlag(item.id, 'planned')}
                          className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                            plan?.planned
                              ? 'bg-[#9d84d4]/30 border border-[#9d84d4] text-white'
                              : 'bg-white/6 hover:bg-white/12 text-[#dcd6cb]'
                          }`}
                        >
                          <Gift className="w-3 h-3 text-[#d4c7f5]" />
                          {plan?.planned ? 'Planned Gift' : 'Plan Gift'}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleTogglePlanFlag(item.id, 'purchased')}
                          className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                            plan?.purchased
                              ? 'bg-emerald-500/25 border border-emerald-400/60 text-emerald-200'
                              : 'bg-white/6 hover:bg-white/12 text-[#9e9aa8]'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                          {plan?.purchased ? 'Purchased' : 'Got It'}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleOpenPrivateNote(item.id)}
                        className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-medium inline-flex items-center gap-1 ${
                          noteOpen || plan?.privateNote || plan?.reminderDate
                            ? 'bg-amber-400/15 text-amber-200 border border-amber-300/30'
                            : 'bg-white/6 hover:bg-white/12 text-[#9e9aa8]'
                        }`}
                      >
                        <Lock className="w-3 h-3" />
                        {plan?.privateNote || plan?.reminderDate ? 'Private Note' : 'Note'}
                      </button>
                    </div>

                    {!noteOpen && (plan?.privateNote || plan?.reminderDate) && (
                      <div className="rounded-xl bg-black/30 border border-white/5 px-3 py-2 text-[11px] text-[#cfc9d8] flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <Lock className="w-3 h-3 text-amber-300 shrink-0" />
                          <span className="truncate">{plan.privateNote || 'Private reminder set'}</span>
                        </span>
                        {plan.reminderDate && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-amber-300 shrink-0">
                            <CalendarClock className="w-3 h-3" />
                            {plan.reminderDate}
                          </span>
                        )}
                      </div>
                    )}

                    {noteOpen && (
                      <div className="rounded-xl bg-black/40 border border-white/10 p-3 space-y-2.5">
                        <p className="text-[10px] text-amber-200/90 flex items-center gap-1">
                          <Lock className="w-3 h-3" />
                          Strictly private — {partnerName} can never see this note, gift plan, or reminder.
                        </p>
                        <textarea
                          rows={2}
                          maxLength={1000}
                          value={draftNote}
                          onChange={(e) => setDraftNote(e.target.value)}
                          placeholder="Private gift idea, size, wrapping plan, or budget…"
                          className="w-full px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-[#f5f2eb] placeholder-[#9e9aa8]"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-2 text-[11px] text-[#9e9aa8]">
                            <span>Reminder:</span>
                            <input
                              type="date"
                              value={draftReminder}
                              onChange={(e) => setDraftReminder(e.target.value)}
                              className="min-h-[34px] px-2 rounded-lg bg-white/5 border border-white/10 text-[11px] text-[#f5f2eb]"
                            />
                          </label>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setOpenNoteWishId(null)}
                              className="min-h-[32px] px-2.5 rounded-lg bg-white/10 text-[11px]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSavePrivateNote(item.id)}
                              className="min-h-[32px] px-3 rounded-lg bg-[#9d84d4] text-white text-[11px] font-semibold"
                            >
                              Save Note
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
