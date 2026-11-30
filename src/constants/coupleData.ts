import type {
  AvatarActionType,
  AvatarBodyType,
  AvatarConfig,
  AvatarHairStyle,
  RoomMode,
  RoomTheme,
  VirtualGift,
} from '../types/couplegram';

export interface HairStyleOption {
  id: AvatarHairStyle;
  label: string;
}

export const MALE_HAIR_STYLES: HairStyleOption[] = [
  { id: 'short', label: 'Short Clean' },
  { id: 'side_part', label: 'Side Part' },
  { id: 'fade', label: 'Taper Fade' },
  { id: 'spiky', label: 'Spiky' },
  { id: 'messy', label: 'Messy Crop' },
  { id: 'undercut', label: 'Undercut' },
  { id: 'medium', label: 'Medium Flow' },
  { id: 'wavy', label: 'Wavy' },
  { id: 'curly', label: 'Curly' },
  { id: 'long', label: 'Long Hair' },
];

export const FEMALE_HAIR_STYLES: HairStyleOption[] = [
  { id: 'long', label: 'Long Flow' },
  { id: 'straight', label: 'Sleek Straight' },
  { id: 'wavy', label: 'Soft Waves' },
  { id: 'curly', label: 'Bouncy Curls' },
  { id: 'bob', label: 'Chic Bob' },
  { id: 'ponytail', label: 'High Ponytail' },
  { id: 'bun', label: 'Top Bun' },
  { id: 'braids', label: 'Braids' },
  { id: 'layered', label: 'Layered' },
  { id: 'short', label: 'Pixie / Short' },
];

export const NEUTRAL_HAIR_STYLES: HairStyleOption[] = [
  { id: 'medium', label: 'Medium Flow' },
  { id: 'wavy', label: 'Soft Waves' },
  { id: 'short', label: 'Short Clean' },
  { id: 'messy', label: 'Messy Crop' },
  { id: 'side_part', label: 'Side Part' },
  { id: 'curly', label: 'Curly' },
  { id: 'bob', label: 'Chic Bob' },
  { id: 'undercut', label: 'Undercut' },
  { id: 'bun', label: 'Top Bun' },
  { id: 'long', label: 'Long Flow' },
  { id: 'layered', label: 'Layered' },
  { id: 'ponytail', label: 'Ponytail' },
];

export const BODY_SHAPE_OPTIONS: { id: AvatarBodyType; label: string; desc: string }[] = [
  { id: 'slim', label: 'Slim', desc: 'Light & lean frame' },
  { id: 'average', label: 'Regular', desc: 'Balanced classic build' },
  { id: 'athletic', label: 'Athletic', desc: 'Toned shoulders' },
  { id: 'broad', label: 'Broad', desc: 'Strong wide shoulders' },
  { id: 'curvy', label: 'Curvy', desc: 'Soft contoured waist' },
  { id: 'petite', label: 'Petite', desc: 'Compact gentle frame' },
];

export const HEIGHT_OPTIONS: { id: 'short' | 'average' | 'tall'; label: string; scale: number }[] = [
  { id: 'short', label: 'Short', scale: 0.92 },
  { id: 'average', label: 'Average', scale: 1.0 },
  { id: 'tall', label: 'Tall', scale: 1.08 },
];

export interface LiveActionOption {
  id: AvatarActionType;
  emoji: string;
  label: string;
  toastText: string;
  reactionEmoji?: string;
}

export const LIVE_ACTIONS: LiveActionOption[] = [
  { id: 'wave', emoji: '👋', label: 'Wave', toastText: 'waved at you' },
  { id: 'heart', emoji: '❤️', label: 'Make Heart', toastText: 'made a heart ❤️', reactionEmoji: '❤️' },
  { id: 'love', emoji: '🫶', label: 'Love', toastText: 'sent warm love 🫶', reactionEmoji: '🫶' },
  { id: 'kiss', emoji: '💋', label: 'Blow Kiss', toastText: 'blew a kiss 💋', reactionEmoji: '😘' },
  { id: 'send_love', emoji: '💗', label: 'Send Love', toastText: 'sent you glowing love 💗', reactionEmoji: '💗' },
  { id: 'hug', emoji: '🫂', label: 'Hug', toastText: 'gave you a virtual hug 🫂', reactionEmoji: '🤗' },
  { id: 'high_five', emoji: '🖐️', label: 'High Five', toastText: 'gave you a high five 🖐️', reactionEmoji: '🙌' },
  { id: 'laugh', emoji: '😂', label: 'Laugh', toastText: 'is laughing 😂', reactionEmoji: '😂' },
  { id: 'clap', emoji: '👏', label: 'Clap', toastText: 'is clapping 👏', reactionEmoji: '👏' },
  { id: 'celebrate', emoji: '🎉', label: 'Celebrate', toastText: 'is celebrating 🎉', reactionEmoji: '🎉' },
  { id: 'dance', emoji: '💃', label: 'Dance', toastText: 'started dancing 💃' },
  { id: 'smile', emoji: '😊', label: 'Smile', toastText: 'smiled warmly 😊' },
  { id: 'come_here', emoji: '👉', label: 'Come Here', toastText: 'called you closer 👉' },
];

export const MODE_ACTION_IDS: Record<RoomMode, AvatarActionType[]> = {
  idle: ['wave', 'heart', 'love', 'kiss', 'hug', 'laugh', 'clap', 'dance', 'smile', 'high_five'],
  hangout: ['wave', 'heart', 'love', 'kiss', 'send_love', 'hug', 'high_five', 'laugh', 'clap', 'celebrate', 'dance', 'smile', 'come_here'],
  movie: ['wave', 'heart', 'laugh', 'clap', 'hug', 'kiss', 'smile'],
  music: ['dance', 'clap', 'heart', 'love', 'celebrate', 'wave', 'smile'],
  game: ['high_five', 'clap', 'celebrate', 'laugh', 'wave', 'heart'],
  date: ['heart', 'love', 'kiss', 'send_love', 'hug', 'smile', 'come_here', 'wave'],
  chill: ['wave', 'smile', 'heart', 'love', 'hug', 'laugh'],
  memory: ['heart', 'love', 'hug', 'smile', 'clap', 'kiss'],
};

export const DEFAULT_AVATAR_A: AvatarConfig = {
  baseModel: 'male',
  bodyType: 'athletic',
  heightScale: 1.03,
  faceShape: 'oval',
  skinTone: '#ecc2aa',
  eyeStyle: 'almond',
  eyebrowStyle: 'thick',
  noseStyle: 'defined',
  mouthStyle: 'smile',
  faceDetail: 'none',
  hairStyle: 'side_part',
  hairColor: '#261915',
  outfit: 'hoodie',
  outfitColor: '#1d1f28',
  bottomColor: '#1c1e26',
  accessory: 'watch',
  accessories: ['watch'],
  accessoryColor: '#d4d8e0',
  expression: 'smile',
  presetName: 'Boy Cozy',
};

export const DEFAULT_AVATAR_B: AvatarConfig = {
  baseModel: 'female',
  bodyType: 'slim',
  heightScale: 0.96,
  faceShape: 'heart',
  skinTone: '#f4cbb6',
  eyeStyle: 'sparkle',
  eyebrowStyle: 'soft',
  noseStyle: 'button',
  mouthStyle: 'smile',
  faceDetail: 'blush',
  hairStyle: 'wavy',
  hairColor: '#4a281d',
  outfit: 'sweater',
  outfitColor: '#efe7da',
  bottomColor: '#6f94be',
  accessory: 'earrings',
  accessories: ['earrings', 'necklace'],
  accessoryColor: '#e9c46a',
  expression: 'happy',
  presetName: 'Girl Cozy',
};

export const SKIN_TONES = [
  { id: 'porcelain', label: 'Porcelain', hex: '#f4cbb6' },
  { id: 'ivory', label: 'Warm Peach', hex: '#ecc2aa' },
  { id: 'warm', label: 'Warm Sand', hex: '#d9a182' },
  { id: 'honey', label: 'Honey', hex: '#b87d5c' },
  { id: 'caramel', label: 'Caramel', hex: '#8c5a3c' },
  { id: 'espresso', label: 'Espresso', hex: '#543527' },
];

export const HAIR_COLORS = [
  { id: 'obsidian', label: 'Obsidian', hex: '#19171c' },
  { id: 'espresso_brown', label: 'Dark Espresso', hex: '#261915' },
  { id: 'chestnut', label: 'Chestnut Wave', hex: '#4a281d' },
  { id: 'auburn', label: 'Auburn', hex: '#853d2b' },
  { id: 'honey_blonde', label: 'Honey Blonde', hex: '#c89b5c' },
  { id: 'ash_silver', label: 'Silver Mist', hex: '#aeb3c2' },
  { id: 'lilac_tint', label: 'Lilac Tint', hex: '#8b75b8' },
  { id: 'rose_tint', label: 'Rosewood', hex: '#b55670' },
];

export const OUTFIT_COLORS = [
  { id: 'obsidian_hoodie', label: 'Obsidian Dark', hex: '#1d1f28' },
  { id: 'cream_knit', label: 'Cream Knit', hex: '#efe7da' },
  { id: 'rose', label: 'Velvet Rose', hex: '#d95f76' },
  { id: 'lilac', label: 'Soft Lilac', hex: '#9d84d4' },
  { id: 'midnight', label: 'Midnight Navy', hex: '#232638' },
  { id: 'ivory', label: 'Warm Ivory', hex: '#dcd6cb' },
  { id: 'sage', label: 'Deep Sage', hex: '#4f7a6b' },
  { id: 'amber', label: 'Terracotta', hex: '#c96f4a' },
  { id: 'charcoal', label: 'Charcoal', hex: '#2f303b' },
  { id: 'emerald', label: 'Forest Green', hex: '#2f5e4e' },
];

export const BOTTOM_COLORS = [
  { id: 'jet_black', label: 'Charcoal Jeans', hex: '#1c1e26' },
  { id: 'light_denim', label: 'Light Blue Jeans', hex: '#6f94be' },
  { id: 'dark_denim', label: 'Indigo Denim', hex: '#283652' },
  { id: 'slate_chino', label: 'Slate Gray', hex: '#393d4c' },
  { id: 'cream_linen', label: 'Warm Cream', hex: '#dfd7c8' },
];

export const ACCESSORY_COLORS = [
  { id: 'gold', label: 'Champagne Gold', hex: '#e9c46a' },
  { id: 'rose_gold', label: 'Rose Gold', hex: '#e5989b' },
  { id: 'silver', label: 'Brushed Silver', hex: '#d4d8e0' },
  { id: 'obsidian', label: 'Matte Black', hex: '#1d1c24' },
  { id: 'lilac', label: 'Muted Lilac', hex: '#9d84d4' },
];

export const AVATAR_PRESETS: {
  id: string;
  label: string;
  emoji: string;
  patch: Partial<AvatarConfig>;
}[] = [
  {
    id: 'boy_cozy',
    label: 'Boy Hoodie',
    emoji: '🖤',
    patch: {
      baseModel: 'male',
      bodyType: 'athletic',
      heightScale: 1.03,
      skinTone: '#ecc2aa',
      eyeStyle: 'almond',
      eyebrowStyle: 'thick',
      hairStyle: 'side_part',
      hairColor: '#261915',
      outfit: 'hoodie',
      outfitColor: '#1d1f28',
      bottomColor: '#1c1e26',
      accessories: ['watch'],
      accessory: 'watch',
      expression: 'smile',
      presetName: 'Boy Cozy',
    },
  },
  {
    id: 'girl_cozy',
    label: 'Girl Cream',
    emoji: '🤍',
    patch: {
      baseModel: 'female',
      bodyType: 'slim',
      heightScale: 0.96,
      faceShape: 'heart',
      skinTone: '#f4cbb6',
      eyeStyle: 'sparkle',
      eyebrowStyle: 'soft',
      faceDetail: 'blush',
      hairStyle: 'wavy',
      hairColor: '#4a281d',
      outfit: 'sweater',
      outfitColor: '#efe7da',
      bottomColor: '#6f94be',
      accessories: ['earrings', 'necklace'],
      accessory: 'earrings',
      expression: 'happy',
      presetName: 'Girl Cozy',
    },
  },
  {
    id: 'casual',
    label: 'Casual',
    emoji: '👕',
    patch: { outfit: 'tshirt', outfitColor: '#232638', bottomColor: '#283652', accessories: ['watch'], accessory: 'watch', expression: 'smile', presetName: 'Casual' },
  },
  {
    id: 'cozy',
    label: 'Cozy Knit',
    emoji: '🧶',
    patch: { outfit: 'sweater', outfitColor: '#d95f76', bottomColor: '#6f94be', accessories: ['headphones'], accessory: 'headphones', expression: 'happy', presetName: 'Cozy' },
  },
  {
    id: 'street',
    label: 'Street',
    emoji: '🧢',
    patch: { outfit: 'jacket', outfitColor: '#2f303b', bottomColor: '#161820', accessories: ['cap', 'watch'], accessory: 'cap', expression: 'chill', presetName: 'Street' },
  },
  {
    id: 'elegant',
    label: 'Elegant',
    emoji: '✨',
    patch: { outfit: 'formal', outfitColor: '#232638', bottomColor: '#161820', accessories: ['necklace', 'watch'], accessory: 'necklace', expression: 'smile', presetName: 'Elegant' },
  },
  {
    id: 'traditional',
    label: 'Traditional',
    emoji: '🪷',
    patch: { outfit: 'traditional', outfitColor: '#dcd6cb', bottomColor: '#dfd7c8', accessories: ['watch', 'earrings'], accessory: 'earrings', expression: 'happy', presetName: 'Traditional' },
  },
  {
    id: 'date_night',
    label: 'Date Night',
    emoji: '🌹',
    patch: { outfit: 'couple_date', outfitColor: '#d95f76', bottomColor: '#161820', accessories: ['necklace'], accessory: 'necklace', expression: 'wink', presetName: 'Date Night' },
  },
  {
    id: 'cinema',
    label: 'Cinema',
    emoji: '🎬',
    patch: { outfit: 'couple_hoodie', outfitColor: '#9d84d4', bottomColor: '#283652', accessories: ['glasses'], accessory: 'glasses', expression: 'happy', presetName: 'Cinema' },
  },
  {
    id: 'night_out',
    label: 'Night Out',
    emoji: '🌃',
    patch: { outfit: 'shirt', outfitColor: '#4f7a6b', bottomColor: '#161820', accessories: ['sunglasses', 'watch'], accessory: 'sunglasses', expression: 'chill', presetName: 'Night Out' },
  },
];

export const ROOM_DECORATIONS = [
  { id: 'plants', label: 'Monstera & Plants', emoji: '🪴' },
  { id: 'candles', label: 'Scented Candles', emoji: '🕯️' },
  { id: 'photo_frame', label: 'Couple Photo Frame', emoji: '🖼️' },
  { id: 'wall_art', label: 'Gallery Wall Art', emoji: '🎨' },
  { id: 'coffee_mugs', label: 'Steaming Coffee Mugs', emoji: '☕' },
  { id: 'bookshelf', label: 'Books & Vinyl Shelf', emoji: '📚' },
  { id: 'fairy_lights', label: 'Warm String Lights', emoji: '✨' },
  { id: 'gift_box', label: 'Keepsake Gift Box', emoji: '🎁' },
] as const;

export const ROOM_MODES: {
  id: RoomMode;
  label: string;
  emoji: string;
  subtitle: string;
  accent: string;
}[] = [
  { id: 'hangout', label: 'Hangout', emoji: '💬', subtitle: 'Cozy talk & presence', accent: '#9d84d4' },
  { id: 'movie', label: 'Movie', emoji: '🎬', subtitle: 'Synced cinema screen', accent: '#d95f76' },
  { id: 'music', label: 'Music', emoji: '🎵', subtitle: 'Our Songs & vinyl glow', accent: '#f28da0' },
  { id: 'game', label: 'Game', emoji: '🎮', subtitle: 'Play together live', accent: '#7c93e6' },
  { id: 'date', label: 'Date Night', emoji: '❤️', subtitle: 'Candlelight & curated flow', accent: '#d95f76' },
  { id: 'chill', label: 'Chill', emoji: '🌙', subtitle: 'Lo-fi midnight calm', accent: '#6d7ab8' },
  { id: 'memory', label: 'Memory', emoji: '📸', subtitle: 'Reflect on favorite moments', accent: '#c98ca7' },
];

export const ROOM_THEMES: {
  id: RoomTheme;
  label: string;
  emoji: string;
  wallHex: number;
  floorHex: number;
  lampHex: number;
  skyHex: number;
  plusOnly?: boolean;
}[] = [
  { id: 'cozy_home', label: 'Cozy Night', emoji: '🏠', wallHex: 0x1a1925, floorHex: 0x2b201b, lampHex: 0xffb36b, skyHex: 0x0a0d18 },
  { id: 'rainy_night', label: 'Rainy Window', emoji: '🌧️', wallHex: 0x131724, floorHex: 0x1e202b, lampHex: 0xf4a261, skyHex: 0x070a14 },
  { id: 'city_night', label: 'Rooftop Skyline', emoji: '🌆', wallHex: 0x161421, floorHex: 0x221b24, lampHex: 0xf7b281, skyHex: 0x0c0b1a },
  { id: 'cozy_cafe', label: 'Cozy Cafe', emoji: '☕', wallHex: 0x241b17, floorHex: 0x33241c, lampHex: 0xffc680, skyHex: 0x120d0c },
  { id: 'cinema', label: 'Cinema', emoji: '🎬', wallHex: 0x0f0f17, floorHex: 0x191520, lampHex: 0xd95f76, skyHex: 0x060609 },
  { id: 'romantic', label: 'Anniversary', emoji: '🌹', wallHex: 0x22131c, floorHex: 0x2a1a22, lampHex: 0xf28da0, skyHex: 0x120911 },
  { id: 'galaxy', label: 'Galaxy', emoji: '🌌', wallHex: 0x101227, floorHex: 0x191a32, lampHex: 0x9d84d4, skyHex: 0x050614, plusOnly: true },
  { id: 'beach', label: 'Beach Lounge', emoji: '🌊', wallHex: 0x15202b, floorHex: 0x312b25, lampHex: 0xffd194, skyHex: 0x0a1726, plusOnly: true },
  { id: 'forest', label: 'Forest Cabin', emoji: '🌲', wallHex: 0x131e19, floorHex: 0x24201a, lampHex: 0xe9c46a, skyHex: 0x07110d, plusOnly: true },
  { id: 'christmas', label: 'Winter Eve', emoji: '🎄', wallHex: 0x161d1c, floorHex: 0x2c1f1a, lampHex: 0xffcc7a, skyHex: 0x080f18, plusOnly: true },
];

export const REACTION_EMOJIS = ['❤️', '😂', '👋', '😍', '😘', '👏', '🔥', '😭', '😮'];

export const VIRTUAL_GIFTS: VirtualGift[] = [
  { id: 'rose', name: 'Velvet Rose', emoji: '🌹', cost: 20, description: 'A single midnight rose', accentColor: '#d95f76' },
  { id: 'heart', name: 'Crystal Heart', emoji: '❤️', cost: 30, description: 'Warm glowing heartbeat', accentColor: '#f28da0' },
  { id: 'love_letter', name: 'Love Letter', emoji: '💌', cost: 35, description: 'Sealed with a note', accentColor: '#e8b4bc' },
  { id: 'teddy', name: 'Plush Teddy', emoji: '🧸', cost: 50, description: 'Cozy companion for their desk', accentColor: '#c9936b' },
  { id: 'bouquet', name: 'Rose Bouquet', emoji: '💐', cost: 75, description: 'Hand-tied evening blooms', accentColor: '#d95f76' },
  { id: 'cake', name: 'Celebration Cake', emoji: '🎂', cost: 90, description: 'Make a wish together', accentColor: '#e9c46a' },
  { id: 'gift_box', name: 'Mystery Keepsake', emoji: '🎁', cost: 110, description: 'Wrapped in lilac ribbon', accentColor: '#9d84d4' },
  { id: 'ring', name: 'Promise Ring', emoji: '💍', cost: 200, description: 'A timeless keepsake', accentColor: '#dcd6cb' },
];

export const DEFAULT_PLAYLIST_TRACKS = [
  {
    id: 'track_midnight_reflections',
    title: 'Midnight Reflections',
    artist: 'Luna Elara',
    mood: 'Lo-Fi Calm',
    durationSec: 192,
    synthPreset: 'lofi_midnight',
  },
  {
    id: 'track_rainy_window',
    title: 'Rain on Apartment Glass',
    artist: 'Couplegram Studio',
    mood: 'Rainy Night',
    durationSec: 215,
    synthPreset: 'rain_piano',
  },
  {
    id: 'track_velvet_espresso',
    title: 'Velvet Espresso at 11PM',
    artist: 'Cafe Nuit',
    mood: 'Warm Jazz',
    durationSec: 184,
    synthPreset: 'warm_rhodes',
  },
  {
    id: 'track_starlight_drift',
    title: 'Two Cities, One Sky',
    artist: 'Astral Echoes',
    mood: 'Dreamy Ambient',
    durationSec: 240,
    synthPreset: 'starlight_pad',
  },
];

export const AMBIENT_CINEMA_REELS = [
  {
    id: 'reel_rainy_skyline',
    title: 'Midnight Rain & City Bokeh',
    subtitle: 'Ambient Cinema · 12 min loop',
    durationSec: 720,
    palette: ['#070a14', '#d95f76', '#ffb36b'],
    subtitles: [
      'Raindrops trace soft lines across the glass.',
      'Across miles, the same quiet night settles in.',
      'Breathe in, lean back, and enjoy the stillness together.',
      'Warm light glows from the corner lamp.',
    ],
  },
  {
    id: 'reel_fireplace_embers',
    title: 'Fireside Embers & Cocoa',
    subtitle: 'Cozy Home · 15 min loop',
    durationSec: 900,
    palette: ['#140b09', '#e76f51', '#f4a261'],
    subtitles: [
      'Soft embers crackle steadily in the hearth.',
      'Take a moment to tell each other one highlight from today.',
      'Quiet warmth, unhurried and completely yours.',
    ],
  },
  {
    id: 'reel_cosmic_aurora',
    title: 'Northern Aurora Drift',
    subtitle: 'Stargazing · 10 min loop',
    durationSec: 600,
    palette: ['#050614', '#9d84d4', '#34d399'],
    subtitles: [
      'Ribbons of violet and emerald drift across the polar sky.',
      'Make a silent wish for your next trip together.',
      'Beneath one vast sky, distance feels smaller.',
    ],
  },
];

export const DAILY_QUESTIONS_BANK = [
  { question: "What's one place you want us to visit together?", category: 'Travel' },
  { question: "What's one small thing I do that makes you happy?", category: 'Love' },
  { question: "What's your favorite memory of us so far?", category: 'Memories' },
  { question: 'If we had a completely free Sunday morning together, how would we spend it?', category: 'Future' },
  { question: 'What song immediately reminds you of me?', category: 'Music' },
  { question: 'When did you first realize how much you liked spending time with me?', category: 'Love' },
  { question: 'What comfort meal should we cook together next time we meet?', category: 'Food' },
  { question: 'What is one inside joke of ours that still makes you laugh?', category: 'Funny' },
  { question: 'What is something new you would love for us to learn or try together?', category: 'Future' },
  { question: 'Which photo of us do you look back at most often?', category: 'Memories' },
];

export const WHO_KNOWS_ME_QUESTIONS: {
  id: string;
  category: string;
  question: string;
  options: string[];
}[] = [
  { id: 'wk_1', category: 'Food', question: "What's my favorite comfort food?", options: ['Biryani', 'Pizza', 'Dosa', 'Shawarma'] },
  { id: 'wk_2', category: 'Food', question: 'My go-to late-night drink?', options: ['Iced Coffee', 'Hot Chai', 'Matcha Latte', 'Hot Chocolate'] },
  { id: 'wk_3', category: 'Habits', question: 'What do I usually do right before falling asleep?', options: ['Listen to music', 'Scroll quietly', 'Read a few pages', 'Text you goodnight'] },
  { id: 'wk_4', category: 'Childhood', question: 'Which childhood treat did I love most?', options: ['Ice cream cone', 'Chocolate bar', 'Mango candy', 'Fresh pastries'] },
  { id: 'wk_5', category: 'Personality', question: 'How do I recharge after a busy week?', options: ['Cozy movie night', 'Long quiet walk', 'Talking for hours', 'Early sleep'] },
  { id: 'wk_6', category: 'Love', question: 'Which gesture melts my heart fastest?', options: ['Handwritten note', 'Surprise snack', 'Long voice message', 'Warm hug'] },
  { id: 'wk_7', category: 'Future', question: 'Dream vibe for our future home?', options: ['City skyline apartment', 'Warm wooden cabin', 'Sunlit coastal house', 'Garden courtyard home'] },
  { id: 'wk_8', category: 'Travel', question: 'Our ideal weekend getaway together?', options: ['Misty mountains', 'Quiet beach town', 'Food-filled city', 'Cozy stargazing dome'] },
  { id: 'wk_9', category: 'Random', question: 'Which superpower would I pick?', options: ['Teleportation', 'Time pause', 'Read minds', 'Flight'] },
  { id: 'wk_10', category: 'Funny', question: 'Who takes longer to get ready?', options: ['Definitely me', 'Definitely you', 'Equal tie', 'Depends on coffee'] },
  { id: 'wk_11', category: 'Deep Questions', question: 'What do I value most in our conversations?', options: ['Honesty', 'Playful humor', 'Listening calmly', 'Dreaming ahead'] },
];

export const TRUTH_OR_DARE_DECK = {
  truths: [
    'What was your exact first impression of me?',
    'What is a quiet fear or hope you rarely say out loud?',
    'What tiny habit of mine do you secretly find adorable?',
    'When was the last time you smiled just thinking about a text from me?',
    'What is one thing on your bucket list you only want to do with me?',
    'If you could relive any single day we shared, which one would it be?',
  ],
  dares: [
    'Send a 15-second voice note describing your favorite memory of us.',
    'Do your best dramatic movie-trailer voice introducing our love story.',
    'Write a 3-line poem about my eyes right now in the chat.',
    'Show the nearest interesting object in your room on camera and invent a backstory.',
    'Give me 3 genuine compliments in 10 seconds without repeating a word.',
    'Pick the next song in Our Songs and tell me why it fits tonight.',
  ],
};

export const WOULD_YOU_RATHER_DECK = [
  { a: 'Live in a cozy cabin with snow outside', b: 'Live in a glass loft overlooking a warm city' },
  { a: 'Have a personal chef cook dinner every night', b: 'Travel anywhere free twice a year' },
  { a: 'Relive our first date', b: 'Fast-forward 5 years for one weekend peek' },
  { a: 'Spend a whole rainy week indoors with board games', b: 'Spend a summer road-tripping along the coast' },
  { a: 'Always know what the other is craving for dinner', b: 'Always share the exact same sleep schedule' },
];

export const NEVER_HAVE_I_EVER_DECK = [
  'Never have I ever re-read our old chat messages while smiling.',
  'Never have I ever stayed up way too late just to keep talking to you.',
  'Never have I ever smiled at my phone in public because of a photo you sent.',
  'Never have I ever planned a future trip in my head without telling you yet.',
  'Never have I ever kept a screenshot of something sweet you wrote.',
];

export const EMOJI_PUZZLES = [
  { emojis: '🌧️☕🎬🛋️', answer: 'Rainy Movie Night', hint: 'Perfect cozy evening indoors' },
  { emojis: '✈️🌙🗼🥐', answer: 'Paris Midnight Trip', hint: 'Dream travel destination' },
  { emojis: '🌌🔭💫❤️', answer: 'Stargazing Together', hint: 'Under the night sky' },
  { emojis: '🍕🎮😂🏆', answer: 'Pizza & Game Night', hint: 'Playful Friday evening' },
  { emojis: '💌🕰️🎂🌹', answer: 'Anniversary Surprise', hint: 'A milestone celebration' },
];

export const MOVIE_SONG_GUESS_DECK = [
  { kind: 'Movie', clue: 'A couple meets on a train to Vienna and walks through the city until sunrise.', answer: 'Before Sunrise' },
  { kind: 'Movie', clue: 'Two aspiring artists in Los Angeles fall in love through jazz and stardust.', answer: 'La La Land' },
  { kind: 'Movie', clue: 'A young man discovers he can travel back in time to relive everyday moments with the woman he loves.', answer: 'About Time' },
  { kind: 'Song', clue: 'Ed Sheeran ballad about dancing in the dark barefoot on the grass.', answer: 'Perfect' },
  { kind: 'Song', clue: 'Elvis Presley classic: "Wise men say only fools rush in..."', answer: "Can't Help Falling in Love" },
  { kind: 'Song', clue: 'John Legend piano tribute dedicated to loving all of someone.', answer: 'All of Me' },
];

export const COUPLE_QUIZ_DECK = [
  {
    question: 'Which room activity keeps long-distance couples feeling closest according to couples?',
    options: ['Quiet co-presence on call while relaxing', 'Only sending once-a-day summaries', 'Competing on chores', 'Never scheduling dates'],
    correctIndex: 0,
  },
  {
    question: 'What turns a simple evening call into a memorable Date Night?',
    options: ['Shared theme, music & undivided attention', 'Multitasking emails', 'Silence with muted audio', 'Rushing in 2 minutes'],
    correctIndex: 0,
  },
  {
    question: 'What is the best use of "My Screen" on Couplegram?',
    options: ['Controlling your own view calmly without disconnecting', 'Ending the call abruptly', 'Deleting shared memories', 'Resetting streaks'],
    correctIndex: 0,
  },
];

export const DATE_THEMES = [
  { id: 'Coffee Date', label: 'Coffee Date', emoji: '☕', duration: 25 },
  { id: 'Movie Night', label: 'Movie Night', emoji: '🎬', duration: 45 },
  { id: 'Late Night Talk', label: 'Late Night Talk', emoji: '🌙', duration: 30 },
  { id: 'Game Night', label: 'Game Night', emoji: '🎮', duration: 35 },
  { id: 'Food Date', label: 'Food Date', emoji: '🍕', duration: 40 },
  { id: 'Dream Travel Date', label: 'Dream Travel Date', emoji: '✈️', duration: 30 },
  { id: 'Romantic Date', label: 'Romantic Date', emoji: '💌', duration: 35 },
];
