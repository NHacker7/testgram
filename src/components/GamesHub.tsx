import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Eraser,
  Gamepad2,
  RefreshCw,
  Zap,
} from 'lucide-react';
import {
  COUPLE_QUIZ_DECK,
  EMOJI_PUZZLES,
  MOVIE_SONG_GUESS_DECK,
  NEVER_HAVE_I_EVER_DECK,
  TRUTH_OR_DARE_DECK,
  WHO_KNOWS_ME_QUESTIONS,
  WOULD_YOU_RATHER_DECK,
} from '../constants/coupleData';
import {
  createMemory,
  createOrResetGameSession,
  recordCoupleActivity,
  updateGameSession,
  updateRoomState,
} from '../services/coupleService';
import { realtimeClient } from '../services/webrtcService';
import { toFriendlyError } from '../services/firebase';
import type { CoupleData, GameSession, RoomState, UserProfile } from '../types/couplegram';

interface GamesHubProps {
  profile: UserProfile;
  couple: CoupleData;
  roomState?: RoomState | null;
  activeGames: GameSession[];
  compact?: boolean;
  onToast: (title: string, subtitle?: string) => void;
}

type GameId =
  | 'lobby'
  | 'who_knows'
  | 'truth_dare'
  | 'would_rather'
  | 'never_have'
  | 'twenty_q'
  | 'guess_answer'
  | 'couple_quiz'
  | 'emoji_guess'
  | 'movie_song'
  | 'tic_tac_toe'
  | 'connect_four'
  | 'chess'
  | 'drawing'
  | 'reaction';

const GAME_CATALOG: { id: GameId; title: string; subtitle: string; tag: string }[] = [
  { id: 'who_knows', title: 'Who Knows Me Better?', subtitle: '10 categories · Match & compatibility score', tag: 'Signature' },
  { id: 'truth_dare', title: 'Truth or Dare', subtitle: 'Romantic & playful prompts', tag: 'Cards' },
  { id: 'would_rather', title: 'Would You Rather', subtitle: 'Compare picks together', tag: 'Choice' },
  { id: 'never_have', title: 'Never Have I Ever', subtitle: 'Confessions & laughs', tag: 'Party' },
  { id: 'twenty_q', title: '20 Questions', subtitle: 'Guess the secret word in 20 tries', tag: 'Classic' },
  { id: 'guess_answer', title: 'Guess My Answer', subtitle: 'Predict what your partner picks', tag: 'Sync' },
  { id: 'couple_quiz', title: 'Couple Quiz', subtitle: 'Fun relationship trivia', tag: 'Trivia' },
  { id: 'emoji_guess', title: 'Emoji Guess', subtitle: 'Decode emoji stories', tag: 'Puzzle' },
  { id: 'movie_song', title: 'Movie & Song Guess', subtitle: 'Clue-based guessing', tag: 'Cinema' },
  { id: 'tic_tac_toe', title: 'Tic-Tac-Toe', subtitle: 'Live synced 3×3 duel', tag: '2-Player' },
  { id: 'connect_four', title: 'Connect Four', subtitle: 'Drop discs in real time', tag: '2-Player' },
  { id: 'chess', title: 'Chess', subtitle: 'Synced 8×8 board for two', tag: 'Strategy' },
  { id: 'drawing', title: 'Drawing Game', subtitle: 'Live shared canvas sketch', tag: 'Canvas' },
  { id: 'reaction', title: 'Quick Reaction', subtitle: 'Millisecond reflex duel', tag: 'Reflex' },
];

const INITIAL_CHESS = [
  ['bR', 'bN', 'bB', 'bQ', 'bK', 'bB', 'bN', 'bR'],
  ['bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP'],
  ['', '', '', '', '', '', '', ''],
  ['', '', '', '', '', '', '', ''],
  ['', '', '', '', '', '', '', ''],
  ['', '', '', '', '', '', '', ''],
  ['wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP'],
  ['wR', 'wN', 'wB', 'wQ', 'wK', 'wB', 'wN', 'wR'],
];

const CHESS_GLYPHS: Record<string, string> = {
  wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
  bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟',
};

function checkTicTacWinner(board: string[]): string {
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ];
  for (const [a, b, c] of lines) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return board.every(Boolean) ? 'DRAW' : '';
}

function checkConnect4Winner(grid: string[][]): string {
  const rows = 6;
  const cols = 7;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = grid[r][c];
      if (!p) continue;
      if (c + 3 < cols && p === grid[r][c + 1] && p === grid[r][c + 2] && p === grid[r][c + 3]) return p;
      if (r + 3 < rows && p === grid[r + 1][c] && p === grid[r + 2][c] && p === grid[r + 3][c]) return p;
      if (r + 3 < rows && c + 3 < cols && p === grid[r + 1][c + 1] && p === grid[r + 2][c + 2] && p === grid[r + 3][c + 3]) return p;
      if (r - 3 >= 0 && c + 3 < cols && p === grid[r - 1][c + 1] && p === grid[r - 2][c + 2] && p === grid[r - 3][c + 3]) return p;
    }
  }
  return '';
}

function defaultStateForGame(type: Exclude<GameId, 'lobby'>): Record<string, unknown> {
  switch (type) {
    case 'who_knows':
      return { category: 'All', idx: 0, picks: {}, matchedCount: 0, playedCount: 0 };
    case 'truth_dare':
      return { tdMode: 'truth', tdIdx: 0 };
    case 'would_rather':
      return { wyrIdx: 0, picks: {} };
    case 'never_have':
      return { nhieIdx: 0, score: 0, responses: {} };
    case 'twenty_q':
      return { setterUid: '', secretWord: '', secretLocked: false, revealed: false, qLog: [] };
    case 'guess_answer':
      return { idx: 0, guesses: {}, revealed: false };
    case 'couple_quiz':
      return { quizIdx: 0, answers: {}, score: 0 };
    case 'emoji_guess':
      return { emojiIdx: 0, lastGuess: '', solved: false };
    case 'movie_song':
      return { msIdx: 0, lastGuess: '', solved: false };
    case 'tic_tac_toe':
      return { board: Array(9).fill('') };
    case 'connect_four':
      return { grid: Array(42).fill('') };
    case 'chess':
      return { board: INITIAL_CHESS.flat() };
    case 'drawing':
      return { drawPromptIdx: 0 };
    case 'reaction':
      return { scores: {} };
  }
}

export const GamesHub: React.FC<GamesHubProps> = ({
  profile,
  couple,
  roomState,
  activeGames,
  compact = false,
  onToast,
}) => {
  const isUserA = couple.userA === profile.uid;
  const partnerUid = isUserA ? couple.userB : couple.userA;
  const partnerName =
    (isUserA ? couple.partnerB?.displayName : couple.partnerA?.displayName) || 'Partner';
  const partnerPaired = Boolean(couple.userB && couple.members.length >= 2);

  const [selectedGame, setSelectedGame] = useState<GameId>('lobby');

  // Local text inputs for prompts before submitting to Firestore
  const [secretWordInput, setSecretWordInput] = useState('');
  const [qInput, setQInput] = useState('');
  const [myGuessText, setMyGuessText] = useState('');
  const [emojiGuessInput, setEmojiGuessInput] = useState('');
  const [msGuessInput, setMsGuessInput] = useState('');

  // Chess selection
  const [chessSel, setChessSel] = useState<[number, number] | null>(null);

  // Drawing canvas
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const [brushColor, setBrushColor] = useState('#f28da0');
  const DRAW_PROMPTS = ['Starry Rooftop', 'Two Coffee Cups', 'Cozy Cat', 'Paper Airplane', 'Sunset Beach'];

  // Quick reaction
  const [rxPhase, setRxPhase] = useState<'idle' | 'waiting' | 'go' | 'done'>('idle');
  const [rxStart, setRxStart] = useState(0);
  const [rxMs, setRxMs] = useState<number | null>(null);
  const [partnerRxMs, setPartnerRxMs] = useState<number | null>(null);
  const rxTimerRef = useRef<number | null>(null);

  const activeSessionFor = (gameType: string) =>
    activeGames.find((g) => g.type === gameType && g.status === 'active') ||
    activeGames.find((g) => g.type === gameType);

  // Auto-follow partner's live Game Night session when roomState.activeSession changes to a game
  const activeRoomGameType =
    roomState?.activeSession?.status === 'active' &&
    roomState.activeSession.sessionType === 'game'
      ? (roomState.activeSession.gameType as GameId | undefined)
      : undefined;

  useEffect(() => {
    if (
      activeRoomGameType &&
      activeRoomGameType !== 'lobby' &&
      selectedGame === 'lobby' &&
      roomState?.activeSession?.startedBy !== profile.uid
    ) {
      setSelectedGame(activeRoomGameType);
    }
  }, [activeRoomGameType, roomState?.activeSession?.startedBy, profile.uid, selectedGame]);

  // Listen to WebSocket real-time game events (drawing strokes, reaction scores)
  useEffect(() => {
    const unsub = realtimeClient.subscribe((evt) => {
      if (evt.type !== 'game:event' || evt.senderUid === profile.uid) return;
      const kind = evt.kind;
      if (kind === 'draw_stroke') {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!ctx || !canvas) return;
        const p = evt.payload as { x1: number; y1: number; x2: number; y2: number; color: string };
        ctx.strokeStyle = p.color || '#f28da0';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x1 * canvas.width, p.y1 * canvas.height);
        ctx.lineTo(p.x2 * canvas.width, p.y2 * canvas.height);
        ctx.stroke();
      } else if (kind === 'draw_clear') {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (ctx && canvas) ctx.clearRect(0, 0, canvas.width, canvas.height);
      } else if (kind === 'reaction_score') {
        const p = evt.payload as { ms: number };
        setPartnerRxMs(p.ms);
      }
    });
    return unsub;
  }, [profile.uid]);

  const ensureAndLaunchGame = async (gameId: Exclude<GameId, 'lobby'>, forceNew = false) => {
    setSelectedGame(gameId);
    const meta = GAME_CATALOG.find((g) => g.id === gameId);
    const title = meta?.title || 'Couple Game';
    try {
      let existing = activeGames.find((g) => g.type === gameId && g.status === 'active');
      let sessionId = existing?.id || '';
      if (!existing || forceNew) {
        sessionId = await createOrResetGameSession(
          couple,
          profile.uid,
          gameId,
          defaultStateForGame(gameId),
        );
      }
      await updateRoomState(couple.coupleId, {
        mode: 'game',
        hostUserId: profile.uid,
        activeSession: {
          sessionId,
          sessionType: 'game',
          gameType: gameId,
          title,
          startedBy: profile.uid,
          startedByName: profile.displayName || 'Partner',
          status: 'active',
          createdAt: Date.now(),
        },
      });
    } catch (err) {
      onToast('Could not sync game start', toFriendlyError(err));
    }
  };

  const patchGameState = async (
    gameId: Exclude<GameId, 'lobby'>,
    nextState: Record<string, unknown>,
  ) => {
    const existing = activeSessionFor(gameId);
    if (!existing || existing.status !== 'active') {
      await createOrResetGameSession(couple, profile.uid, gameId, nextState);
      return;
    }
    await updateGameSession(couple.coupleId, existing.id, {
      state: nextState,
    });
  };

  // --- Board Game Handlers ---
  const handleTicTacMove = async (session: GameSession, idx: number) => {
    if (session.status !== 'active') return;
    const board = [...((session.state.board as string[]) || Array(9).fill(''))];
    if (board[idx]) return;
    const mark = session.createdBy === profile.uid ? 'X' : 'O';
    board[idx] = mark;
    const winnerMark = checkTicTacWinner(board);
    await updateGameSession(couple.coupleId, session.id, {
      state: { board },
      turnUid: partnerUid || profile.uid,
      status: winnerMark ? 'finished' : 'active',
      winnerUid: winnerMark && winnerMark !== 'DRAW' ? profile.uid : '',
    });
    if (winnerMark) {
      void recordCoupleActivity(couple, 'gamesPlayed', 25);
      onToast(winnerMark === 'DRAW' ? 'Draw game!' : `${mark} wins! ❤️`);
    }
  };

  const handleConnect4Drop = async (session: GameSession, col: number) => {
    if (session.status !== 'active') return;
    const rawGrid = session.state.grid as string[] | string[][];
    const grid: string[][] = Array.isArray(rawGrid?.[0])
      ? (rawGrid as string[][]).map((r) => [...r])
      : Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 7 }, (_, c) => ((rawGrid as string[])?.[r * 7 + c] || '')),
        );

    let targetRow = -1;
    for (let r = 5; r >= 0; r--) {
      if (!grid[r][col]) {
        targetRow = r;
        break;
      }
    }
    if (targetRow === -1) return;
    const mark = session.createdBy === profile.uid ? 'R' : 'L';
    grid[targetRow][col] = mark;
    const winner = checkConnect4Winner(grid);
    await updateGameSession(couple.coupleId, session.id, {
      state: { grid: grid.flat() },
      turnUid: partnerUid || profile.uid,
      status: winner ? 'finished' : 'active',
      winnerUid: winner ? profile.uid : '',
    });
    if (winner) {
      void recordCoupleActivity(couple, 'gamesPlayed', 30);
      onToast('Connect Four Winner! ❤️');
    }
  };

  const handleChessCellClick = async (session: GameSession, r: number, c: number) => {
    if (session.status !== 'active') return;
    const flat = (session.state.board as string[]) || INITIAL_CHESS.flat();
    const board = Array.from({ length: 8 }, (_, row) => flat.slice(row * 8, row * 8 + 8));

    if (!chessSel) {
      if (board[r][c]) setChessSel([r, c]);
      return;
    }
    const [sr, sc] = chessSel;
    if (sr === r && sc === c) {
      setChessSel(null);
      return;
    }
    const piece = board[sr][sc];
    const target = board[r][c];
    if (target && target[0] === piece[0]) {
      setChessSel([r, c]);
      return;
    }
    const nextBoard = board.map((row) => [...row]);
    const capturedKing = target === 'wK' || target === 'bK';
    nextBoard[r][c] = piece;
    nextBoard[sr][sc] = '';
    setChessSel(null);
    await updateGameSession(couple.coupleId, session.id, {
      state: { board: nextBoard.flat() },
      turnUid: partnerUid || profile.uid,
      status: capturedKing ? 'finished' : 'active',
      winnerUid: capturedKing ? profile.uid : '',
    });
    if (capturedKing) {
      void recordCoupleActivity(couple, 'gamesPlayed', 40);
      onToast('Checkmate! ❤️');
    }
  };

  const startReactionRound = () => {
    setRxMs(null);
    setPartnerRxMs(null);
    setRxPhase('waiting');
    if (rxTimerRef.current) clearTimeout(rxTimerRef.current);
    rxTimerRef.current = window.setTimeout(() => {
      setRxStart(performance.now());
      setRxPhase('go');
    }, 1500 + Math.random() * 2500);
  };

  const handleReactionTap = async () => {
    if (rxPhase === 'waiting') {
      if (rxTimerRef.current) clearTimeout(rxTimerRef.current);
      setRxPhase('idle');
      onToast('Too soon! Wait for the rose glow.');
      return;
    }
    if (rxPhase === 'go') {
      const elapsed = Math.round(performance.now() - rxStart);
      setRxMs(elapsed);
      setRxPhase('done');
      realtimeClient.send({
        type: 'game:event',
        kind: 'reaction_score',
        payload: { ms: elapsed },
      });
      const sess = activeSessionFor('reaction');
      const prevScores = ((sess?.state.scores as Record<string, number>) || {});
      await patchGameState('reaction', {
        scores: { ...prevScores, [profile.uid]: elapsed },
      });
      void recordCoupleActivity(couple, 'gamesPlayed', 15);
    }
  };

  const emitStroke = (x1: number, y1: number, x2: number, y2: number) => {
    realtimeClient.send({
      type: 'game:event',
      kind: 'draw_stroke',
      payload: { x1, y1, x2, y2, color: brushColor },
    });
  };

  const getRelPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    };
  };

  const liveReactionSession = activeSessionFor('reaction');
  const syncedPartnerReactionMs = useMemo(() => {
    if (partnerRxMs !== null) return partnerRxMs;
    const scores = (liveReactionSession?.state.scores as Record<string, number>) || {};
    return partnerUid && typeof scores[partnerUid] === 'number' ? scores[partnerUid] : null;
  }, [partnerRxMs, liveReactionSession, partnerUid]);

  if (selectedGame === 'lobby') {
    return (
      <div className={compact ? 'space-y-4' : 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 space-y-6'}>
        {!compact && (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs text-[#9d84d4] font-medium">Play Together</p>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight mt-1">
                Couple Games
              </h1>
              <p className="text-sm text-[#9e9aa8] mt-1">
                14 games built for two — synced live in your private space.
              </p>
            </div>
            <div className="text-xs text-[#dcd6cb] tabular-nums">
              {couple.stats?.gamesPlayed || 0} games played · {couple.coins || 0} Couple Coins
            </div>
          </div>
        )}

        {activeRoomGameType && activeRoomGameType !== 'lobby' && (
          <div className="rounded-2xl bg-[#d95f76]/15 border border-[#d95f76]/35 p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#f28da0]">🎮 Live Game Night Session</p>
              <p className="text-sm font-medium text-[#f5f2eb] truncate">
                {roomState?.activeSession?.startedByName} started {roomState?.activeSession?.title}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedGame(activeRoomGameType)}
              className="min-h-[40px] px-4 rounded-xl bg-[#d95f76] text-white text-xs font-semibold shrink-0"
            >
              Join Game
            </button>
          </div>
        )}

        <div className={`grid gap-3 ${compact ? 'grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
          {GAME_CATALOG.map((g) => (
            <button
              key={g.id}
              onClick={() => void ensureAndLaunchGame(g.id as Exclude<GameId, 'lobby'>)}
              className="glass-surface rounded-2xl p-4 sm:p-5 text-left hover:bg-white/[0.06] active:scale-[0.99] transition-all flex flex-col justify-between gap-3 min-h-[104px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#f28da0]">{g.tag}</span>
                <Gamepad2 className="w-4 h-4 text-[#9e9aa8]" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-semibold text-[#f5f2eb]">
                  {g.title}
                </h3>
                <p className="text-xs text-[#9e9aa8] mt-0.5">{g.subtitle}</p>
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={compact ? 'space-y-4' : 'max-w-4xl mx-auto px-4 sm:px-6 pt-6 pb-28 space-y-5'}>
      <div className="flex items-center justify-between gap-3">
        <button
          onClick={() => setSelectedGame('lobby')}
          className="min-h-[44px] px-4 py-2 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-semibold"
        >
          ← All Games
        </button>
        <span className="text-xs text-[#9e9aa8]">
          {GAME_CATALOG.find((g) => g.id === selectedGame)?.title}
        </span>
      </div>

      {/* 1. WHO KNOWS ME BETTER? (Firestore Synced) */}
      {selectedGame === 'who_knows' && (() => {
        const session = activeSessionFor('who_knows');
        const st = session?.state || defaultStateForGame('who_knows');
        const wkCategory = String(st.category || 'All');
        const wkIndex = Number(st.idx || 0);
        const picks = (st.picks as Record<string, string>) || {};
        const wkMyPick = picks[profile.uid] || '';
        const wkPartnerPick = partnerUid ? picks[partnerUid] || '' : '';
        const wkMatchedCount = Number(st.matchedCount || 0);
        const wkPlayedCount = Number(st.playedCount || 0);
        const filteredWk =
          wkCategory === 'All'
            ? WHO_KNOWS_ME_QUESTIONS
            : WHO_KNOWS_ME_QUESTIONS.filter((q) => q.category === wkCategory);
        const currentWk = filteredWk[wkIndex % filteredWk.length];

        return (
          <div className="glass-surface rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-[#f28da0]">
                  Category: {currentWk.category} · Compatibility:{' '}
                  <span className="tabular-nums font-semibold">
                    {wkPlayedCount > 0 ? Math.round((wkMatchedCount / wkPlayedCount) * 100) : 100}%
                  </span>
                </p>
                <h2 className="text-xl font-semibold mt-1">{currentWk.question}</h2>
              </div>
              <select
                value={wkCategory}
                onChange={(e) =>
                  void patchGameState('who_knows', {
                    category: e.target.value,
                    idx: 0,
                    picks: {},
                    matchedCount: wkMatchedCount,
                    playedCount: wkPlayedCount,
                  })
                }
                className="min-h-[40px] px-3 rounded-xl bg-[#111118] border border-white/10 text-xs"
              >
                {['All', 'Food', 'Habits', 'Childhood', 'Personality', 'Love', 'Future', 'Travel', 'Random', 'Funny', 'Deep Questions'].map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              {currentWk.options.map((opt) => (
                <button
                  key={opt}
                  onClick={() => {
                    const nextPicks = { ...picks, [profile.uid]: opt };
                    const bothDone = Boolean(partnerUid && nextPicks[partnerUid] && !picks[profile.uid]);
                    const matched = bothDone && nextPicks[partnerUid] === opt;
                    void patchGameState('who_knows', {
                      category: wkCategory,
                      idx: wkIndex,
                      picks: nextPicks,
                      matchedCount: wkMatchedCount + (matched ? 1 : 0),
                      playedCount: wkPlayedCount + (bothDone ? 1 : 0),
                    });
                    void recordCoupleActivity(couple, 'gamesPlayed', 15);
                  }}
                  className={`min-h-[52px] px-4 py-3 rounded-2xl border text-sm font-medium text-left transition-all ${
                    wkMyPick === opt
                      ? 'bg-[#d95f76]/25 border-[#d95f76] text-white'
                      : 'bg-white/5 border-white/10 hover:bg-white/10 text-[#dcd6cb]'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>

            {wkMyPick && (
              <div className="rounded-2xl bg-white/[0.04] p-5 space-y-3 border border-white/10">
                {wkPartnerPick ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-base font-semibold text-[#f28da0]">
                        {wkMyPick === wkPartnerPick ? 'You matched! ❤️' : 'Cute difference! ✨'}
                      </span>
                      <span className="text-xs text-[#9e9aa8]">
                        You: {wkMyPick} · {partnerName}: {wkPartnerPick}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                      <button
                        onClick={() =>
                          void patchGameState('who_knows', {
                            category: wkCategory,
                            idx: wkIndex + 1,
                            picks: {},
                            matchedCount: wkMatchedCount,
                            playedCount: wkPlayedCount,
                          })
                        }
                        className="min-h-[42px] px-4 rounded-xl bg-[#d95f76] text-white text-xs font-semibold"
                      >
                        Next Question
                      </button>
                      <button
                        onClick={async () => {
                          try {
                            await createMemory(couple, profile.uid, {
                              type: 'note',
                              title: `Who Knows Me Better · ${currentWk.category}`,
                              caption: `${currentWk.question} — ${profile.displayName}: ${wkMyPick} · ${partnerName}: ${wkPartnerPick}`,
                              category: 'Game Night',
                            });
                            onToast('Saved to Our Memories ❤️');
                          } catch (err) {
                            onToast('Could not save memory', toFriendlyError(err));
                          }
                        }}
                        className="min-h-[42px] px-4 rounded-xl bg-white/10 text-xs font-medium"
                      >
                        Save as Memory
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-[#9e9aa8]">
                      Your pick ({wkMyPick}) is synced. Waiting for {partnerName} to pick on their device…
                    </span>
                    {!partnerPaired && (
                      <button
                        onClick={() => {
                          const pick = currentWk.options[Math.floor(Math.random() * currentWk.options.length)];
                          void patchGameState('who_knows', {
                            category: wkCategory,
                            idx: wkIndex,
                            picks: { ...picks, solo_preview: pick },
                            matchedCount: wkMatchedCount + (pick === wkMyPick ? 1 : 0),
                            playedCount: wkPlayedCount + 1,
                          });
                        }}
                        className="min-h-[38px] px-3 rounded-xl bg-white/10 text-xs"
                      >
                        Solo Preview
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* 2. TRUTH OR DARE (Firestore Synced) */}
      {selectedGame === 'truth_dare' && (() => {
        const session = activeSessionFor('truth_dare');
        const st = session?.state || defaultStateForGame('truth_dare');
        const tdMode = (st.tdMode as 'truth' | 'dare') || 'truth';
        const tdIdx = Number(st.tdIdx || 0);
        return (
          <div className="glass-surface rounded-3xl p-6 sm:p-8 space-y-6 text-center">
            <div className="inline-flex p-1 rounded-2xl bg-white/5 border border-white/10">
              <button
                onClick={() => void patchGameState('truth_dare', { tdMode: 'truth', tdIdx })}
                className={`min-h-[42px] px-5 rounded-xl text-xs font-semibold ${
                  tdMode === 'truth' ? 'bg-[#9d84d4] text-white' : 'text-[#9e9aa8]'
                }`}
              >
                Truth
              </button>
              <button
                onClick={() => void patchGameState('truth_dare', { tdMode: 'dare', tdIdx })}
                className={`min-h-[42px] px-5 rounded-xl text-xs font-semibold ${
                  tdMode === 'dare' ? 'bg-[#d95f76] text-white' : 'text-[#9e9aa8]'
                }`}
              >
                Dare
              </button>
            </div>
            <p className="text-xl sm:text-2xl font-semibold leading-snug max-w-lg mx-auto py-4">
              {tdMode === 'truth'
                ? TRUTH_OR_DARE_DECK.truths[tdIdx % TRUTH_OR_DARE_DECK.truths.length]
                : TRUTH_OR_DARE_DECK.dares[tdIdx % TRUTH_OR_DARE_DECK.dares.length]}
            </p>
            <button
              onClick={() => {
                void patchGameState('truth_dare', { tdMode, tdIdx: tdIdx + 1 });
                void recordCoupleActivity(couple, 'gamesPlayed', 10);
              }}
              className="min-h-[48px] px-6 rounded-2xl bg-[#d95f76] text-white text-sm font-semibold"
            >
              Next Card ❤️
            </button>
          </div>
        );
      })()}

      {/* 3. WOULD YOU RATHER (Firestore Synced) */}
      {selectedGame === 'would_rather' && (() => {
        const session = activeSessionFor('would_rather');
        const st = session?.state || defaultStateForGame('would_rather');
        const wyrIdx = Number(st.wyrIdx || 0);
        const picks = (st.picks as Record<string, 'a' | 'b'>) || {};
        const myPick = picks[profile.uid];
        const partnerPick = partnerUid ? picks[partnerUid] : undefined;
        return (
          <div className="glass-surface rounded-3xl p-6 sm:p-8 space-y-5">
            <h2 className="text-lg font-semibold text-center">Would You Rather…</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              {(['a', 'b'] as const).map((side) => (
                <button
                  key={side}
                  onClick={() => {
                    void patchGameState('would_rather', {
                      wyrIdx,
                      picks: { ...picks, [profile.uid]: side },
                    });
                    void recordCoupleActivity(couple, 'gamesPlayed', 10);
                  }}
                  className={`p-6 rounded-2xl border text-base font-medium transition-all min-h-[120px] flex flex-col justify-between gap-2 ${
                    myPick === side
                      ? 'bg-[#d95f76]/25 border-[#d95f76] text-white'
                      : 'bg-white/5 border-white/10 hover:bg-white/10'
                  }`}
                >
                  <span>{WOULD_YOU_RATHER_DECK[wyrIdx % WOULD_YOU_RATHER_DECK.length][side]}</span>
                  {partnerPick === side && (
                    <span className="text-[11px] text-[#9d84d4] font-semibold">
                      {partnerName} picked this
                    </span>
                  )}
                </button>
              ))}
            </div>
            <div className="text-center">
              <button
                onClick={() =>
                  void patchGameState('would_rather', { wyrIdx: wyrIdx + 1, picks: {} })
                }
                className="min-h-[44px] px-6 rounded-2xl bg-white/10 text-sm font-semibold"
              >
                Next Dilemma →
              </button>
            </div>
          </div>
        );
      })()}

      {/* 4. NEVER HAVE I EVER (Firestore Synced) */}
      {selectedGame === 'never_have' && (() => {
        const session = activeSessionFor('never_have');
        const st = session?.state || defaultStateForGame('never_have');
        const nhieIdx = Number(st.nhieIdx || 0);
        const nhieScore = Number(st.score || 0);
        const responses = (st.responses as Record<string, string>) || {};
        const partnerResp = partnerUid ? responses[partnerUid] : '';
        return (
          <div className="glass-surface rounded-3xl p-6 sm:p-8 space-y-6 text-center">
            <p className="text-xs text-[#9e9aa8] tabular-nums">
              Confessions: {nhieScore}
              {partnerResp ? ` · ${partnerName}: ${partnerResp}` : ''}
            </p>
            <h2 className="text-xl font-semibold max-w-lg mx-auto">
              {NEVER_HAVE_I_EVER_DECK[nhieIdx % NEVER_HAVE_I_EVER_DECK.length]}
            </h2>
            <div className="flex justify-center gap-3">
              <button
                onClick={() => {
                  void patchGameState('never_have', {
                    nhieIdx: nhieIdx + 1,
                    score: nhieScore + 1,
                    responses: { ...responses, [profile.uid]: 'I Have!' },
                  });
                  void recordCoupleActivity(couple, 'gamesPlayed', 10);
                }}
                className="min-h-[48px] px-5 rounded-2xl bg-[#d95f76] text-white text-sm font-semibold"
              >
                I Have! 🙈
              </button>
              <button
                onClick={() =>
                  void patchGameState('never_have', {
                    nhieIdx: nhieIdx + 1,
                    score: nhieScore,
                    responses: { ...responses, [profile.uid]: 'Never' },
                  })
                }
                className="min-h-[48px] px-5 rounded-2xl bg-white/10 text-sm font-semibold"
              >
                Never 😇
              </button>
            </div>
          </div>
        );
      })()}

      {/* 5. 20 QUESTIONS (Firestore Synced) */}
      {selectedGame === 'twenty_q' && (() => {
        const session = activeSessionFor('twenty_q');
        const st = session?.state || defaultStateForGame('twenty_q');
        const setterUid = String(st.setterUid || '');
        const secretWord = String(st.secretWord || '');
        const secretLocked = Boolean(st.secretLocked);
        const revealed = Boolean(st.revealed);
        const qLog = (st.qLog as { q: string; a: string }[]) || [];
        return (
          <div className="glass-surface rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">20 Questions</h2>
              <span className="text-xs text-[#f28da0] tabular-nums">{qLog.length} / 20 used</span>
            </div>
            {!secretLocked ? (
              <div className="space-y-3">
                <p className="text-xs text-[#9e9aa8]">
                  One partner locks in a secret person, place, or memory; the other asks up to 20 yes/no questions live!
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={secretWordInput}
                    onChange={(e) => setSecretWordInput(e.target.value)}
                    placeholder="Secret word…"
                    className="flex-1 min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm"
                  />
                  <button
                    onClick={() => {
                      if (!secretWordInput.trim()) return;
                      void patchGameState('twenty_q', {
                        setterUid: profile.uid,
                        secretWord: secretWordInput.trim(),
                        secretLocked: true,
                        revealed: false,
                        qLog: [],
                      });
                      setSecretWordInput('');
                    }}
                    className="min-h-[44px] px-5 rounded-2xl bg-[#9d84d4] text-white text-xs font-semibold"
                  >
                    Lock Word
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[#9e9aa8]">
                  {setterUid === profile.uid
                    ? `Your secret word (${secretWord}) is locked. Answer ${partnerName}'s questions!`
                    : revealed
                      ? `Revealed word: ${secretWord}`
                      : 'Secret word locked by partner — ask yes/no questions!'}
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={qInput}
                    onChange={(e) => setQInput(e.target.value)}
                    placeholder="Log yes/no question…"
                    className="flex-1 min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm"
                  />
                  <button
                    onClick={() => {
                      if (!qInput.trim() || qLog.length >= 20) return;
                      void patchGameState('twenty_q', {
                        setterUid,
                        secretWord,
                        secretLocked: true,
                        revealed,
                        qLog: [...qLog, { q: qInput.trim(), a: 'Pending' }],
                      });
                      setQInput('');
                    }}
                    className="min-h-[44px] px-4 rounded-2xl bg-[#d95f76] text-white text-xs font-semibold"
                  >
                    Ask
                  </button>
                </div>
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {qLog.map((item, i) => (
                    <div key={i} className="text-xs bg-white/5 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                      <span>#{i + 1} {item.q}</span>
                      {setterUid === profile.uid && item.a === 'Pending' ? (
                        <div className="flex gap-1">
                          {['Yes', 'No'].map((ans) => (
                            <button
                              key={ans}
                              onClick={() => {
                                const next = qLog.map((row, idx) =>
                                  idx === i ? { ...row, a: ans } : row,
                                );
                                void patchGameState('twenty_q', {
                                  setterUid,
                                  secretWord,
                                  secretLocked: true,
                                  revealed,
                                  qLog: next,
                                });
                              }}
                              className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[11px]"
                            >
                              {ans}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[#f28da0]">{item.a}</span>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() =>
                      void patchGameState('twenty_q', {
                        setterUid,
                        secretWord,
                        secretLocked: true,
                        revealed: true,
                        qLog,
                      })
                    }
                    className="min-h-[40px] px-4 rounded-xl bg-white/10 text-xs"
                  >
                    Reveal Word
                  </button>
                  <button
                    onClick={() =>
                      void patchGameState('twenty_q', defaultStateForGame('twenty_q'))
                    }
                    className="min-h-[40px] px-4 rounded-xl bg-white/10 text-xs"
                  >
                    Reset Round
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* 6. GUESS MY ANSWER (Firestore Synced) */}
      {selectedGame === 'guess_answer' && (() => {
        const session = activeSessionFor('guess_answer');
        const st = session?.state || defaultStateForGame('guess_answer');
        const idx = Number(st.idx || 0);
        const guesses = (st.guesses as Record<string, string>) || {};
        const revealed = Boolean(st.revealed);
        return (
          <div className="glass-surface rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-semibold">
              {WHO_KNOWS_ME_QUESTIONS[idx % WHO_KNOWS_ME_QUESTIONS.length].question}
            </h2>
            <input
              type="text"
              value={myGuessText}
              onChange={(e) => setMyGuessText(e.target.value)}
              placeholder="Write what you think your partner would say…"
              className="w-full min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm"
            />
            <div className="flex gap-2.5">
              <button
                onClick={() => {
                  const nextGuesses = { ...guesses, [profile.uid]: myGuessText.trim() || '—' };
                  void patchGameState('guess_answer', {
                    idx,
                    guesses: nextGuesses,
                    revealed: true,
                  });
                }}
                className="min-h-[44px] px-5 rounded-2xl bg-[#d95f76] text-white text-xs font-semibold"
              >
                Lock &amp; Reveal
              </button>
              <button
                onClick={() => {
                  setMyGuessText('');
                  void patchGameState('guess_answer', {
                    idx: idx + 1,
                    guesses: {},
                    revealed: false,
                  });
                }}
                className="min-h-[44px] px-4 rounded-2xl bg-white/10 text-xs"
              >
                Next
              </button>
            </div>
            {(revealed || Object.keys(guesses).length > 0) && (
              <div className="space-y-1 text-sm text-[#dcd6cb]">
                {guesses[profile.uid] && <p>You: &ldquo;{guesses[profile.uid]}&rdquo;</p>}
                {partnerUid && guesses[partnerUid] && (
                  <p className="text-[#f28da0]">
                    {partnerName}: &ldquo;{guesses[partnerUid]}&rdquo;
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* 7. COUPLE QUIZ (Firestore Synced) */}
      {selectedGame === 'couple_quiz' && (() => {
        const session = activeSessionFor('couple_quiz');
        const st = session?.state || defaultStateForGame('couple_quiz');
        const quizIdx = Number(st.quizIdx || 0);
        const quizScore = Number(st.score || 0);
        const answers = (st.answers as Record<string, number>) || {};
        const myAns = answers[profile.uid];
        const card = COUPLE_QUIZ_DECK[quizIdx % COUPLE_QUIZ_DECK.length];
        return (
          <div className="glass-surface rounded-3xl p-6 space-y-4">
            <div className="flex justify-between text-xs text-[#9e9aa8]">
              <span>Couple Quiz</span>
              <span className="tabular-nums">Score: {quizScore}</span>
            </div>
            <h2 className="text-lg font-semibold">{card.question}</h2>
            <div className="space-y-2.5">
              {card.options.map((opt, idx) => {
                const correct = idx === card.correctIndex;
                return (
                  <button
                    key={opt}
                    onClick={() => {
                      if (myAns !== undefined) return;
                      void patchGameState('couple_quiz', {
                        quizIdx,
                        answers: { ...answers, [profile.uid]: idx },
                        score: quizScore + (correct ? 1 : 0),
                      });
                      void recordCoupleActivity(couple, 'gamesPlayed', 10);
                    }}
                    className={`w-full min-h-[46px] px-4 py-2.5 rounded-2xl border text-left text-sm ${
                      myAns === undefined
                        ? 'bg-white/5 border-white/10 hover:bg-white/10'
                        : correct
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                          : myAns === idx
                            ? 'bg-[#d95f76]/20 border-[#d95f76]'
                            : 'bg-white/5 border-white/10 opacity-60'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            {myAns !== undefined && (
              <button
                onClick={() =>
                  void patchGameState('couple_quiz', {
                    quizIdx: quizIdx + 1,
                    answers: {},
                    score: quizScore,
                  })
                }
                className="min-h-[44px] px-5 rounded-2xl bg-[#9d84d4] text-white text-xs font-semibold"
              >
                Next Question
              </button>
            )}
          </div>
        );
      })()}

      {/* 8. EMOJI GUESS (Firestore Synced) */}
      {selectedGame === 'emoji_guess' && (() => {
        const session = activeSessionFor('emoji_guess');
        const st = session?.state || defaultStateForGame('emoji_guess');
        const emojiIdx = Number(st.emojiIdx || 0);
        const solved = Boolean(st.solved);
        const puzzle = EMOJI_PUZZLES[emojiIdx % EMOJI_PUZZLES.length];
        return (
          <div className="glass-surface rounded-3xl p-6 sm:p-8 text-center space-y-5">
            <div className="text-4xl sm:text-5xl tracking-widest">{puzzle.emojis}</div>
            <p className="text-xs text-[#9e9aa8]">Hint: {puzzle.hint}</p>
            <div className="flex max-w-sm mx-auto gap-2">
              <input
                type="text"
                value={emojiGuessInput}
                onChange={(e) => setEmojiGuessInput(e.target.value)}
                placeholder="Type your guess…"
                className="flex-1 min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm"
              />
              <button
                onClick={() => {
                  void patchGameState('emoji_guess', {
                    emojiIdx,
                    lastGuess: emojiGuessInput.trim(),
                    solved: true,
                  });
                  void recordCoupleActivity(couple, 'gamesPlayed', 15);
                }}
                className="min-h-[44px] px-4 rounded-2xl bg-[#d95f76] text-white text-xs font-semibold"
              >
                Check
              </button>
            </div>
            {solved && (
              <div className="space-y-2">
                <p className="text-sm text-emerald-300">Answer: {puzzle.answer}</p>
                <button
                  onClick={() => {
                    setEmojiGuessInput('');
                    void patchGameState('emoji_guess', {
                      emojiIdx: emojiIdx + 1,
                      lastGuess: '',
                      solved: false,
                    });
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-white/10 text-xs"
                >
                  Next Puzzle
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* 9. MOVIE & SONG GUESS (Firestore Synced) */}
      {selectedGame === 'movie_song' && (() => {
        const session = activeSessionFor('movie_song');
        const st = session?.state || defaultStateForGame('movie_song');
        const msIdx = Number(st.msIdx || 0);
        const msSolved = Boolean(st.solved);
        const clue = MOVIE_SONG_GUESS_DECK[msIdx % MOVIE_SONG_GUESS_DECK.length];
        return (
          <div className="glass-surface rounded-3xl p-6 sm:p-8 space-y-5 text-center">
            <p className="text-xs text-[#f28da0]">{clue.kind} Guess</p>
            <h2 className="text-lg font-semibold max-w-md mx-auto">{clue.clue}</h2>
            <div className="flex max-w-sm mx-auto gap-2">
              <input
                type="text"
                value={msGuessInput}
                onChange={(e) => setMsGuessInput(e.target.value)}
                placeholder="Title…"
                className="flex-1 min-h-[44px] px-4 rounded-2xl bg-white/5 border border-white/10 text-sm"
              />
              <button
                onClick={() =>
                  void patchGameState('movie_song', {
                    msIdx,
                    lastGuess: msGuessInput.trim(),
                    solved: true,
                  })
                }
                className="min-h-[44px] px-4 rounded-2xl bg-[#d95f76] text-white text-xs font-semibold"
              >
                Reveal
              </button>
            </div>
            {msSolved && (
              <div className="space-y-2">
                <p className="text-sm text-emerald-300">{clue.answer}</p>
                <button
                  onClick={() => {
                    setMsGuessInput('');
                    void patchGameState('movie_song', {
                      msIdx: msIdx + 1,
                      lastGuess: '',
                      solved: false,
                    });
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-white/10 text-xs"
                >
                  Next Clue
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* 10. TIC-TAC-TOE (Firestore Synced) */}
      {selectedGame === 'tic_tac_toe' && (() => {
        const session = activeSessionFor('tic_tac_toe');
        const board = (session?.state.board as string[]) || Array(9).fill('');
        return (
          <div className="glass-surface rounded-3xl p-6 space-y-5 text-center">
            <div className="flex items-center justify-between">
              <div className="text-left">
                <h2 className="text-lg font-semibold">Tic-Tac-Toe</h2>
                {session && (
                  <p className="text-[11px] text-[#9e9aa8]">
                    {session.status === 'finished'
                      ? session.winnerUid
                        ? session.winnerUid === profile.uid
                          ? 'You won! ❤️'
                          : `${partnerName} won!`
                        : 'Draw!'
                      : session.turnUid === profile.uid
                        ? 'Your turn'
                        : `${partnerName}'s turn`}
                  </p>
                )}
              </div>
              <button
                onClick={() => void ensureAndLaunchGame('tic_tac_toe', true)}
                className="min-h-[40px] px-4 rounded-xl bg-[#d95f76] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {session ? 'New Board' : 'Start Match'}
              </button>
            </div>
            {session ? (
              <div className="grid grid-cols-3 gap-2.5 max-w-[280px] mx-auto">
                {board.map((cell, i) => (
                  <button
                    key={i}
                    onClick={() => void handleTicTacMove(session, i)}
                    className="aspect-square rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-3xl font-semibold flex items-center justify-center"
                  >
                    <span className={cell === 'X' ? 'text-[#f28da0]' : 'text-[#9d84d4]'}>
                      {cell}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[#9e9aa8] py-8">
                Tap Start Match to launch a live synced board.
              </p>
            )}
          </div>
        );
      })()}

      {/* 11. CONNECT FOUR (Firestore Synced) */}
      {selectedGame === 'connect_four' && (() => {
        const session = activeSessionFor('connect_four');
        const flat = (session?.state.grid as string[]) || Array(42).fill('');
        return (
          <div className="glass-surface rounded-3xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">Connect Four</h2>
                {session && (
                  <p className="text-[11px] text-[#9e9aa8]">
                    {session.status === 'finished'
                      ? 'Match finished!'
                      : session.turnUid === profile.uid
                        ? 'Your turn'
                        : `${partnerName}'s turn`}
                  </p>
                )}
              </div>
              <button
                onClick={() => void ensureAndLaunchGame('connect_four', true)}
                className="min-h-[40px] px-4 rounded-xl bg-[#d95f76] text-white text-xs font-semibold"
              >
                {session ? 'New Board' : 'Start Match'}
              </button>
            </div>
            {session ? (
              <div className="grid grid-cols-7 gap-1.5 max-w-sm mx-auto bg-[#12121c] p-3 rounded-2xl border border-white/10">
                {flat.map((cell, idx) => (
                  <button
                    key={idx}
                    onClick={() => void handleConnect4Drop(session, idx % 7)}
                    className="aspect-square rounded-full border border-white/10 transition-colors"
                    style={{
                      backgroundColor:
                        cell === 'R' ? '#d95f76' : cell === 'L' ? '#9d84d4' : '#07070b',
                    }}
                    aria-label={`Column ${(idx % 7) + 1}`}
                  />
                ))}
              </div>
            ) : (
              <p className="text-sm text-[#9e9aa8] text-center py-8">
                Start a live Connect Four board for two.
              </p>
            )}
          </div>
        );
      })()}

      {/* 12. CHESS (Firestore Synced) */}
      {selectedGame === 'chess' && (() => {
        const session = activeSessionFor('chess');
        const flat = (session?.state.board as string[]) || INITIAL_CHESS.flat();
        return (
          <div className="glass-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">Couple Chess</h2>
                {session && (
                  <p className="text-[11px] text-[#9e9aa8]">
                    {session.status === 'finished'
                      ? 'Match finished!'
                      : session.turnUid === profile.uid
                        ? 'Your turn'
                        : `${partnerName}'s turn`}
                  </p>
                )}
              </div>
              <button
                onClick={() => void ensureAndLaunchGame('chess', true)}
                className="min-h-[40px] px-4 rounded-xl bg-[#d95f76] text-white text-xs font-semibold"
              >
                {session ? 'Reset Board' : 'Start Chess'}
              </button>
            </div>
            {session ? (
              <div className="grid grid-cols-8 max-w-sm mx-auto rounded-xl overflow-hidden border border-white/15">
                {flat.map((piece, idx) => {
                  const r = Math.floor(idx / 8);
                  const c = idx % 8;
                  const dark = (r + c) % 2 === 1;
                  const isSel = chessSel && chessSel[0] === r && chessSel[1] === c;
                  return (
                    <button
                      key={idx}
                      onClick={() => void handleChessCellClick(session, r, c)}
                      className={`aspect-square flex items-center justify-center text-xl sm:text-2xl select-none ${
                        isSel
                          ? 'bg-[#d95f76]/55'
                          : dark
                            ? 'bg-[#1f1d2c]'
                            : 'bg-[#343046]'
                      }`}
                    >
                      <span className={piece.startsWith('w') ? 'text-[#f5f2eb]' : 'text-[#f28da0]'}>
                        {CHESS_GLYPHS[piece] || ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-[#9e9aa8] text-center py-8">
                Tap Start Chess to play a synchronized 8×8 match.
              </p>
            )}
          </div>
        );
      })()}

      {/* 13. DRAWING GAME (WebSocket + Firestore Prompt Sync) */}
      {selectedGame === 'drawing' && (() => {
        const session = activeSessionFor('drawing');
        const drawPromptIdx = Number(session?.state.drawPromptIdx || 0);
        return (
          <div className="glass-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs text-[#f28da0]">Prompt: {DRAW_PROMPTS[drawPromptIdx % DRAW_PROMPTS.length]}</p>
                <h2 className="text-base font-semibold">Live Shared Sketch</h2>
              </div>
              <div className="flex items-center gap-2">
                {['#f28da0', '#9d84d4', '#f5f2eb', '#e9c46a', '#34d399'].map((col) => (
                  <button
                    key={col}
                    onClick={() => setBrushColor(col)}
                    className={`w-7 h-7 rounded-full border-2 ${
                      brushColor === col ? 'border-white scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: col }}
                    aria-label="Select brush color"
                  />
                ))}
                <button
                  onClick={() => {
                    const c = canvasRef.current;
                    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
                    realtimeClient.send({ type: 'game:event', kind: 'draw_clear' });
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-white/10 text-xs inline-flex items-center gap-1"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  Clear
                </button>
                <button
                  onClick={() =>
                    void patchGameState('drawing', { drawPromptIdx: drawPromptIdx + 1 })
                  }
                  className="min-h-[38px] px-3 rounded-xl bg-white/10 text-xs"
                >
                  New Word
                </button>
              </div>
            </div>

            <canvas
              ref={canvasRef}
              width={640}
              height={360}
              onPointerDown={(e) => {
                drawingRef.current = true;
                lastPtRef.current = getRelPoint(e);
              }}
              onPointerMove={(e) => {
                if (!drawingRef.current || !lastPtRef.current || !canvasRef.current) return;
                const next = getRelPoint(e);
                const ctx = canvasRef.current.getContext('2d');
                if (ctx) {
                  ctx.strokeStyle = brushColor;
                  ctx.lineWidth = 3;
                  ctx.lineCap = 'round';
                  ctx.beginPath();
                  ctx.moveTo(lastPtRef.current.x * canvasRef.current.width, lastPtRef.current.y * canvasRef.current.height);
                  ctx.lineTo(next.x * canvasRef.current.width, next.y * canvasRef.current.height);
                  ctx.stroke();
                }
                emitStroke(lastPtRef.current.x, lastPtRef.current.y, next.x, next.y);
                lastPtRef.current = next;
              }}
              onPointerUp={() => {
                drawingRef.current = false;
                lastPtRef.current = null;
              }}
              className="w-full aspect-video rounded-2xl bg-[#0a0a12] border border-white/10 touch-none cursor-crosshair"
            />
          </div>
        );
      })()}

      {/* 14. QUICK REACTION GAME */}
      {selectedGame === 'reaction' && (
        <div className="glass-surface rounded-3xl p-6 sm:p-8 text-center space-y-5">
          <h2 className="text-lg font-semibold">Quick Reaction Duel</h2>
          <button
            onClick={rxPhase === 'idle' || rxPhase === 'done' ? startReactionRound : () => void handleReactionTap()}
            className={`w-full max-w-sm mx-auto h-48 rounded-3xl border transition-all flex flex-col items-center justify-center gap-2 font-semibold ${
              rxPhase === 'go'
                ? 'bg-[#d95f76] border-[#f28da0] text-white scale-[1.02]'
                : rxPhase === 'waiting'
                  ? 'bg-[#1d1929] border-[#9d84d4]/40 text-[#d4c7f5]'
                  : 'bg-white/5 border-white/10 text-[#f5f2eb]'
            }`}
          >
            <Zap className="w-7 h-7" />
            {rxPhase === 'idle' && 'Tap to Start Round'}
            {rxPhase === 'waiting' && 'Wait for Rose Glow…'}
            {rxPhase === 'go' && 'TAP NOW!'}
            {rxPhase === 'done' && `${rxMs} ms — Tap to Play Again`}
          </button>
          <div className="text-xs text-[#9e9aa8] tabular-nums">
            Your last: {rxMs ? `${rxMs} ms` : '—'} · {partnerName} last:{' '}
            {syncedPartnerReactionMs ? `${syncedPartnerReactionMs} ms` : '—'}
          </div>
        </div>
      )}
    </div>
  );
};
