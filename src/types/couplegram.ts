export type MainTab = 'home' | 'room' | 'play' | 'memories' | 'profile';

export type RoomMode =
  | 'idle'
  | 'hangout'
  | 'movie'
  | 'music'
  | 'game'
  | 'date'
  | 'chill'
  | 'memory';

export type RoomTheme =
  | 'cozy_home'
  | 'rainy_night'
  | 'galaxy'
  | 'beach'
  | 'forest'
  | 'cozy_cafe'
  | 'cinema'
  | 'city_night'
  | 'christmas'
  | 'romantic';

export type AvatarBaseModel = 'male' | 'female' | 'neutral';
export type AvatarBodyType = 'slim' | 'average' | 'athletic' | 'broad' | 'curvy' | 'petite';
export type AvatarFaceShape = 'oval' | 'round' | 'square' | 'soft' | 'heart';
export type AvatarEyeStyle = 'almond' | 'round' | 'relaxed' | 'sparkle';
export type AvatarEyebrowStyle = 'natural' | 'arched' | 'thick' | 'soft';
export type AvatarNoseStyle = 'classic' | 'button' | 'defined';
export type AvatarMouthStyle = 'smile' | 'soft' | 'grin' | 'calm';
export type AvatarFaceDetail = 'none' | 'freckles' | 'blush' | 'beard' | 'stubble' | 'beauty_mark';
export type AvatarHairStyle =
  | 'short'
  | 'side_part'
  | 'fade'
  | 'spiky'
  | 'messy'
  | 'undercut'
  | 'bob'
  | 'medium'
  | 'long'
  | 'straight'
  | 'wavy'
  | 'curly'
  | 'ponytail'
  | 'bun'
  | 'braids'
  | 'layered';
export type AvatarOutfitStyle =
  | 'tshirt'
  | 'shirt'
  | 'sweater'
  | 'hoodie'
  | 'jacket'
  | 'casual'
  | 'formal'
  | 'traditional'
  | 'couple_hoodie'
  | 'couple_date';
export type AvatarAccessoryId =
  | 'none'
  | 'glasses'
  | 'sunglasses'
  | 'headphones'
  | 'beanie'
  | 'cap'
  | 'crown'
  | 'earrings'
  | 'necklace'
  | 'watch'
  | 'hair_clip';

export type AvatarActionType =
  | 'idle'
  | 'wave'
  | 'smile'
  | 'heart'
  | 'love'
  | 'laugh'
  | 'kiss'
  | 'send_love'
  | 'clap'
  | 'high_five'
  | 'dance'
  | 'hug'
  | 'celebrate'
  | 'come_here'
  | 'sit'
  | 'stand';

export interface AvatarConfig {
  baseModel?: AvatarBaseModel;
  bodyType?: AvatarBodyType;
  heightScale?: number;
  faceShape?: AvatarFaceShape;
  skinTone: string;
  eyeStyle?: AvatarEyeStyle;
  eyebrowStyle?: AvatarEyebrowStyle;
  noseStyle?: AvatarNoseStyle;
  mouthStyle?: AvatarMouthStyle;
  faceDetail?: AvatarFaceDetail;
  hairStyle: AvatarHairStyle;
  hairColor: string;
  outfit?: AvatarOutfitStyle;
  outfitColor: string;
  bottomColor?: string;
  accessory: AvatarAccessoryId;
  accessories?: AvatarAccessoryId[];
  accessoryColor?: string;
  expression: 'smile' | 'happy' | 'chill' | 'wink';
  presetName?: string;
  customizedAt?: number;
}

export interface NotificationPrefs {
  partnerOnline: boolean;
  newMessage: boolean;
  dailyQuestion: boolean;
  dateReminder: boolean;
  loveNote: boolean;
  missYouNudge: boolean;
  wishlistAlert?: boolean;
  birthdayReminder?: boolean;
}

export interface PrivacyPrefs {
  shareLocation: boolean;
  showOnlineStatus: boolean;
  disappearingDefault: boolean;
  allowReactions: boolean;
}

export interface SavedStreakEntry {
  streakCount: number;
  lastActivityDate: string;
  partnerName: string;
  coupleName?: string;
  updatedAt: number;
}

export interface UserProfile {
  uid: string;
  email?: string;
  displayName: string;
  nickname?: string;
  birthday?: string;
  birthdayMonth?: number;
  birthdayDay?: number;
  birthdayYear?: number;
  birthdayLabel?: string;
  timezone?: string;
  country?: string;
  relationshipStatus?: string;
  photoUrl?: string;
  avatarConfig: AvatarConfig;
  coupleId?: string;
  coins: number;
  isPlus?: boolean;
  shareLocation?: boolean;
  notificationPrefs?: NotificationPrefs;
  privacyPrefs?: PrivacyPrefs;
  savedStreaks?: Record<string, SavedStreakEntry>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PartnerSnapshot {
  uid: string;
  displayName: string;
  nickname?: string;
  birthdayMonth?: number;
  birthdayDay?: number;
  birthdayLabel?: string;
  timezone?: string;
  country?: string;
  avatarConfig?: AvatarConfig;
  shareLocation?: boolean;
}

export interface CoupleStats {
  gamesPlayed: number;
  questionsAnswered: number;
  watchSessions: number;
  memoriesCreated: number;
  callsCount: number;
  dateNights: number;
}

export interface NextMeeting {
  title: string;
  dateIso: string;
  location?: string;
}

export interface CoupleData {
  coupleId: string;
  userA: string;
  userB: string;
  members: string[];
  pausedUids?: string[];
  coupleName: string;
  relationshipDate?: string;
  streakCount: number;
  lastActivityDate?: string;
  coins: number;
  totalHours?: number;
  distanceKm?: number;
  isPlus?: boolean;
  stats?: CoupleStats;
  nextMeeting?: NextMeeting;
  partnerA?: PartnerSnapshot;
  partnerB?: PartnerSnapshot;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActiveRoomSession {
  sessionId: string;
  sessionType: 'movie' | 'music' | 'game' | 'date';
  mediaId?: string;
  gameType?: string;
  title: string;
  startedBy: string;
  startedByName: string;
  status: 'active' | 'ended';
  createdAt: number;
}

export interface MediaSyncState {
  mediaId: string;
  title: string;
  sourceType: 'ambient_reel' | 'local_file' | 'url';
  mediaUrl?: string;
  reelIdx?: number;
  durationSec?: number;
  playbackState: 'playing' | 'paused';
  currentTime: number;
  playbackRate: number;
  controllerUserId: string;
  lastUpdated: number;
}

export interface MusicSyncState {
  trackId: string;
  trackIdx?: number;
  title: string;
  artist: string;
  synthPreset: string;
  isPlaying: boolean;
  positionSec: number;
  controllerUserId: string;
  lastUpdated: number;
}

export type TimeAtmosphere = 'auto' | 'morning' | 'evening' | 'night' | 'late_night';
export type RoomQualityMode = 'auto' | 'high' | 'medium' | 'low';

export interface RoomState {
  theme: RoomTheme;
  mode: RoomMode;
  roomName: string;
  hostUserId?: string;
  wallpaper?: string;
  lighting?: string;
  ambientTrack?: string;
  furnitureIds?: string[];
  timeAtmosphere?: TimeAtmosphere;
  decorations?: string[];
  featuredPhotoUrl?: string;
  featuredPhotoTitle?: string;
  qualityMode?: RoomQualityMode;
  activeSession?: ActiveRoomSession | null;
  mediaState?: MediaSyncState;
  musicState?: MusicSyncState;
  updatedAt?: unknown;
}

export interface PresenceDoc {
  uid: string;
  displayName: string;
  online: boolean;
  inRoom: boolean;
  activeRoom: string;
  currentMode: string;
  lastSeen: number;
  members: string[];
  updatedAt?: unknown;
}

export interface RoomActionDoc {
  actionId: string;
  senderId: string;
  senderName: string;
  actionType: AvatarActionType;
  timestamp: number;
  members: string[];
  updatedAt?: unknown;
}

export type CallStatus =
  | 'idle'
  | 'calling'
  | 'ringing'
  | 'accepted'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'declined'
  | 'ended';

export interface CallSessionDoc {
  id?: string;
  callId: string;
  coupleId: string;
  roomId: string;
  callerId: string;
  callerName: string;
  receiverId?: string;
  status: CallStatus;
  offerSdp?: string;
  answerSdp?: string;
  members: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CallCandidateDoc {
  id?: string;
  senderId: string;
  role: 'caller' | 'callee';
  candidateJson: string;
  members: string[];
  createdAt?: unknown;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  type: 'text' | 'image' | 'voice' | 'gift' | 'system';
  content: string;
  mediaUrl?: string;
  replyToId?: string;
  replyPreview?: string;
  disappearing?: boolean;
  deleted?: boolean;
  readBy?: string[];
  members: string[];
  createdAt?: unknown;
}

export interface MemoryItem {
  id: string;
  authorId: string;
  type: 'photo' | 'video' | 'note' | 'date';
  title: string;
  caption?: string;
  mediaUrl?: string;
  category?: string;
  isFavorite?: boolean;
  memoryDate: string;
  members: string[];
  createdAt?: unknown;
}

export interface GameSession {
  id: string;
  type: string;
  status: 'active' | 'finished';
  createdBy: string;
  turnUid?: string;
  winnerUid?: string;
  state: Record<string, unknown>;
  scores?: Record<string, number>;
  members: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DailyQuestionDoc {
  dateKey: string;
  question: string;
  category: string;
  answerA?: string;
  answerB?: string;
  revealed: boolean;
  members: string[];
  updatedAt?: unknown;
}

export interface LoveNoteItem {
  id: string;
  authorId: string;
  authorName?: string;
  title: string;
  content: string;
  noteType: 'text' | 'photo' | 'voice';
  mediaUrl?: string;
  unlockAt: string;
  opened: boolean;
  members: string[];
  createdAt?: unknown;
}

export interface PlaylistTrack {
  id: string;
  addedBy: string;
  title: string;
  artist: string;
  mood?: string;
  durationSec: number;
  synthPreset: string;
  members: string[];
  createdAt?: unknown;
}

export interface MyScreenSettings {
  showPartnerVideo: boolean;
  cameraOn: boolean;
  micOn: boolean;
  speakerOn: boolean;
  layout: 'call_and_activity' | 'movie_only' | 'fullscreen_movie';
  facingMode: 'user' | 'environment';
}

export interface FloatingReaction {
  id: string;
  emoji: string;
  senderName: string;
  xOffset: number;
}

export interface VirtualGift {
  id: string;
  name: string;
  emoji: string;
  cost: number;
  description: string;
  accentColor: string;
}

export interface AchievementBadge {
  id: string;
  title: string;
  description: string;
  icon: string;
  unlocked: boolean;
  progressText: string;
}

export interface AppToast {
  id: string;
  title: string;
  subtitle?: string;
  tone?: 'rose' | 'success' | 'neutral';
}

export type WishlistCategory =
  | 'Fashion'
  | 'Electronics'
  | 'Food'
  | 'Travel'
  | 'Beauty'
  | 'Books'
  | 'Gifts'
  | 'Experiences'
  | 'Dates'
  | 'Other';

export interface WishlistItem {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  description?: string;
  category: WishlistCategory;
  imageUrl?: string;
  linkUrl?: string;
  priceText?: string;
  priceValue?: number;
  isFavorite?: boolean;
  createdAtMs: number;
  members: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PrivateGiftPlan {
  wishId: string;
  coupleId: string;
  ownerId: string;
  savedForLater: boolean;
  planned: boolean;
  purchased?: boolean;
  privateNote?: string;
  reminderDate?: string;
  updatedAt?: unknown;
}
