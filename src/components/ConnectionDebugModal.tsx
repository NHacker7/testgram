import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Activity, CheckCircle2, Radio, ShieldCheck, Wifi, X } from 'lucide-react';
import type { CallStatus, CoupleData, PresenceDoc, RoomState, UserProfile } from '../types/couplegram';

interface ConnectionDebugModalProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile | null;
  couple: CoupleData | null;
  roomState: RoomState | null;
  partnerPresence: PresenceDoc | null;
  partnerOnline: boolean;
  partnerInRoom: boolean;
  wsConnected: boolean;
  firestoreListening: boolean;
  callStatus: CallStatus;
  turnConfigured: boolean;
  inRoomSelf: boolean;
}

export const ConnectionDebugModal: React.FC<ConnectionDebugModalProps> = ({
  open,
  onClose,
  profile,
  couple,
  roomState,
  partnerPresence,
  partnerOnline,
  partnerInRoom,
  wsConnected,
  firestoreListening,
  callStatus,
  turnConfigured,
  inRoomSelf,
}) => {
  const partnerId = couple
    ? couple.userA === profile?.uid
      ? couple.userB
      : couple.userA
    : '';

  const rows: { label: string; value: string; ok?: boolean }[] = [
    {
      label: 'Authentication',
      value: profile?.uid ? 'Authenticated' : 'Not Signed In',
      ok: Boolean(profile?.uid),
    },
    {
      label: 'User ID',
      value: profile?.uid || '—',
      ok: Boolean(profile?.uid),
    },
    {
      label: 'Couple ID',
      value: couple?.coupleId || 'Unpaired',
      ok: Boolean(couple?.coupleId),
    },
    {
      label: 'Partner ID',
      value: partnerId || 'Waiting for partner',
      ok: Boolean(partnerId),
    },
    {
      label: 'Room ID',
      value: couple?.coupleId || '—',
      ok: Boolean(couple?.coupleId),
    },
    {
      label: 'Partner Online',
      value: partnerOnline ? 'YES' : 'NO',
      ok: partnerOnline,
    },
    {
      label: 'Partner In Room',
      value: partnerInRoom ? 'YES' : 'NO',
      ok: partnerInRoom,
    },
    {
      label: 'You In Room',
      value: inRoomSelf ? 'YES' : 'NO',
      ok: inRoomSelf,
    },
    {
      label: 'Firestore Listener',
      value: firestoreListening ? 'LIVE' : 'INACTIVE',
      ok: firestoreListening,
    },
    {
      label: 'WebSocket Relay',
      value: wsConnected ? 'CONNECTED' : 'RECONNECTING',
      ok: wsConnected,
    },
    {
      label: 'Presence',
      value: partnerPresence
        ? `${partnerPresence.online ? 'online' : 'offline'} · mode:${partnerPresence.currentMode}`
        : 'No partner presence doc yet',
      ok: Boolean(partnerPresence?.online),
    },
    {
      label: 'WebRTC Call',
      value: `${callStatus}${turnConfigured ? ' (STUN+TURN)' : ' (STUN only)'}`,
      ok: callStatus === 'connected',
    },
    {
      label: 'Active Mode',
      value: roomState?.mode || 'idle',
      ok: Boolean(roomState?.mode),
    },
    {
      label: 'Active Session',
      value:
        roomState?.activeSession?.status === 'active'
          ? `${roomState.activeSession.sessionType}: ${roomState.activeSession.title}`
          : 'None',
      ok: roomState?.activeSession?.status === 'active',
    },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            className="w-full max-w-lg glass-panel-solid rounded-3xl p-6 space-y-4 border border-white/12 max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#d95f76]/20 text-[#f28da0] flex items-center justify-center">
                  <Activity className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[#f5f2eb]">
                    Connection &amp; Sync Diagnostics
                  </h3>
                  <p className="text-xs text-[#9e9aa8]">
                    Live two-device Couple Room state (no secrets exposed)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 hover:bg-white/15 flex items-center justify-center text-[#dcd6cb]"
                aria-label="Close diagnostics"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {rows.map((r) => (
                <div
                  key={r.label}
                  className="rounded-2xl bg-white/[0.04] border border-white/8 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between text-[11px] text-[#9e9aa8]">
                    <span>{r.label}</span>
                    {r.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Radio className="w-3.5 h-3.5 text-[#9e9aa8]" />
                    )}
                  </div>
                  <p className="text-xs font-mono-tabular text-[#f5f2eb] break-all">
                    {r.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="rounded-2xl bg-white/[0.03] border border-white/8 p-3.5 text-[11px] text-[#9e9aa8] flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#9d84d4] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-[#dcd6cb] font-medium flex items-center gap-1.5">
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                  Room URL: <span className="font-mono-tabular">{couple ? `/couple-room/${couple.coupleId}` : '/'}</span>
                </p>
                <p>
                  Both devices share the exact same Firestore couple document, subcollections, and WebSocket room channel keyed by Couple ID.
                </p>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
