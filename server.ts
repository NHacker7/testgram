import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const uploadsDir = path.resolve(__dirname, 'public', 'uploads');
try {
  fs.mkdirSync(uploadsDir, { recursive: true });
} catch (err) {
  console.warn('Failed to initialize uploads directory:', err);
}

const PORT = 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Initialize server-side Gemini AI client
function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface RoomClient {
  ws: WebSocket;
  coupleId: string;
  uid: string;
  displayName: string;
  inRoom: boolean;
  currentMode: string;
  lastActionAt?: number;
}

const rooms = new Map<string, Set<RoomClient>>();

function sanitizeRoomId(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  if (val.length < 1 || val.length > 128) return null;
  if (!/^[a-zA-Z0-9_-]+$/.test(val)) return null;
  return val;
}

function broadcastToRoom(
  coupleId: string,
  senderWs: WebSocket | null,
  payload: Record<string, unknown>,
) {
  const peers = rooms.get(coupleId);
  if (!peers) return;
  const serialized = JSON.stringify(payload);
  for (const client of peers) {
    if (client.ws !== senderWs && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

function getRoomParticipants(coupleId: string) {
  const peers = rooms.get(coupleId);
  if (!peers) return [];
  const seen = new Map<
    string,
    { uid: string; displayName: string; inRoom: boolean; currentMode: string }
  >();
  for (const c of peers) {
    const prev = seen.get(c.uid);
    seen.set(c.uid, {
      uid: c.uid,
      displayName: c.displayName,
      inRoom: Boolean(prev?.inRoom || c.inRoom),
      currentMode: c.inRoom ? c.currentMode : prev?.currentMode || c.currentMode,
    });
  }
  return Array.from(seen.values());
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'couplegram' });
  });

  // Media Upload Endpoint: Direct binary upload streaming from either partner to disk
  app.post('/api/media/upload', (req, res) => {
    try {
      const rawHeaderName = req.headers['x-file-name'];
      let originalName = 'video.mp4';
      if (typeof rawHeaderName === 'string') {
        try {
          originalName = decodeURIComponent(rawHeaderName);
        } catch {
          originalName = rawHeaderName;
        }
      }

      // Sanitize extension and basename
      const ext = path.extname(originalName) || '.mp4';
      const safeBase = path.basename(originalName, ext).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
      const fileId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeBase}${ext}`;
      const filePath = path.join(uploadsDir, fileId);

      const writeStream = fs.createWriteStream(filePath);

      req.pipe(writeStream);

      writeStream.on('finish', () => {
        try {
          const stats = fs.statSync(filePath);
          const streamUrl = `/api/media/stream/${encodeURIComponent(fileId)}`;
          return res.status(201).json({
            ok: true,
            fileId,
            fileName: originalName,
            size: stats.size,
            url: streamUrl,
          });
        } catch (err) {
          console.error('Error verifying uploaded media file:', err);
          return res.status(500).json({ error: 'Failed to finalize media upload' });
        }
      });

      writeStream.on('error', (err) => {
        console.error('Upload stream write error:', err);
        return res.status(500).json({ error: 'Failed to write media upload to server' });
      });

      req.on('error', (err) => {
        console.error('Incoming media request error:', err);
        try {
          writeStream.destroy();
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        } catch {
          // ignore cleanup errors
        }
      });
    } catch (err) {
      console.error('Upload endpoint error:', err);
      return res.status(500).json({ error: 'Internal media upload error' });
    }
  });

  // Media Streaming Endpoint: Supports HTTP 206 Partial Content Range requests for video players
  app.get('/api/media/stream/:fileId', (req, res) => {
    try {
      const fileId = path.basename(req.params.fileId);
      const filePath = path.join(uploadsDir, fileId);

      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Media file not found' });
      }

      const stat = fs.statSync(filePath);
      const fileSize = stat.size;
      const ext = path.extname(filePath).toLowerCase();

      const mimeTypes: Record<string, string> = {
        '.mp4': 'video/mp4',
        '.webm': 'video/webm',
        '.mov': 'video/quicktime',
        '.m4v': 'video/mp4',
        '.ogv': 'video/ogg',
        '.ogg': 'video/ogg',
        '.mkv': 'video/x-matroska',
        '.mp3': 'audio/mpeg',
        '.wav': 'audio/wav',
        '.m4a': 'audio/mp4',
      };
      const contentType = mimeTypes[ext] || 'video/mp4';

      const range = req.headers.range;
      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

        if (isNaN(start) || start >= fileSize || (parts[1] && end >= fileSize) || start > end) {
          res.status(416).set({
            'Content-Range': `bytes */${fileSize}`,
          }).end();
          return;
        }

        const chunkSize = end - start + 1;
        const fileStream = fs.createReadStream(filePath, { start, end });

        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize,
          'Content-Type': contentType,
        });

        fileStream.pipe(res);
      } else {
        res.writeHead(200, {
          'Content-Length': fileSize,
          'Accept-Ranges': 'bytes',
          'Content-Type': contentType,
        });
        fs.createReadStream(filePath).pipe(res);
      }
    } catch (err) {
      console.error('Media streaming error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to stream media file' });
      }
    }
  });

  // Recent Shared Media Library for couple
  app.get('/api/media/recent', (_req, res) => {
    try {
      if (!fs.existsSync(uploadsDir)) {
        return res.json({ ok: true, files: [] });
      }
      const files = fs.readdirSync(uploadsDir);
      const fileList = files
        .filter((name) => !name.startsWith('.'))
        .map((name) => {
          try {
            const p = path.join(uploadsDir, name);
            const st = fs.statSync(p);
            return {
              fileId: name,
              url: `/api/media/stream/${encodeURIComponent(name)}`,
              size: st.size,
              createdAt: st.mtimeMs,
            };
          } catch {
            return null;
          }
        })
        .filter(Boolean)
        .sort((a, b) => (b?.createdAt ?? 0) - (a?.createdAt ?? 0))
        .slice(0, 15);

      return res.json({ ok: true, files: fileList });
    } catch (err) {
      console.error('Failed to list media files:', err);
      return res.json({ ok: true, files: [] });
    }
  });

  // WebRTC ICE configuration (STUN + optional server-side Twilio NTS or static TURN from env vars)
  app.get('/api/webrtc/ice-config', async (_req, res) => {
    const iceServers: Record<string, unknown>[] = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ];
    let turnConfigured = false;

    const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
    if (twilioSid && twilioToken) {
      try {
        const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
        const twRes = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Tokens.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
          },
        );
        if (twRes.ok) {
          const data = (await twRes.json()) as { ice_servers?: Record<string, unknown>[] };
          if (Array.isArray(data.ice_servers) && data.ice_servers.length > 0) {
            return res.json({
              iceServers: data.ice_servers,
              turnConfigured: true,
            });
          }
        }
      } catch (err) {
        console.warn('Twilio NTS ICE fetch warning:', err);
      }
    }

    const turnUrl = process.env.TURN_URL?.trim();
    if (turnUrl) {
      const turnEntry: Record<string, unknown> = { urls: turnUrl };
      if (process.env.TURN_USERNAME) turnEntry.username = process.env.TURN_USERNAME;
      if (process.env.TURN_CREDENTIAL) turnEntry.credential = process.env.TURN_CREDENTIAL;
      iceServers.push(turnEntry);
      turnConfigured = true;
    }

    res.json({
      iceServers,
      turnConfigured,
    });
  });

  // Server-side Couple AI endpoint
  app.post('/api/ai/couple', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Couple AI is not configured yet. Please check GEMINI_API_KEY in Settings > Secrets.',
      });
    }

    const body = req.body as {
      intent?: unknown;
      message?: unknown;
      mood?: unknown;
      minutes?: unknown;
      coupleNames?: unknown;
      theme?: unknown;
    };

    const intent = typeof body.intent === 'string' ? body.intent.slice(0, 40) : 'chat';
    const message = typeof body.message === 'string' ? body.message.slice(0, 800) : '';
    const mood = typeof body.mood === 'string' ? body.mood.slice(0, 60) : 'cozy';
    const minutes = typeof body.minutes === 'number' && Number.isFinite(body.minutes) ? Math.min(240, Math.max(5, body.minutes)) : 30;
    const coupleNames = typeof body.coupleNames === 'string' ? body.coupleNames.slice(0, 80) : 'you two';
    const theme = typeof body.theme === 'string' ? body.theme.slice(0, 60) : 'Late Night Talk';

    const systemInstruction =
      'You are Couple AI inside Couplegram, a warm, playful, respectful, modern companion for couples spending time together. ' +
      'Help them decide what to do, spark engaging conversation, and plan virtual dates. ' +
      'Never act as a therapist, never give medical or relationship diagnoses, and keep responses concise, warm, and upbeat.';

    try {
      if (intent === 'date_night') {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Create a 6-step virtual date night plan for ${coupleNames} with the theme "${theme}" lasting about ${minutes} minutes.`,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                intro: { type: Type.STRING },
                steps: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      stepNumber: { type: Type.INTEGER },
                      kind: { type: Type.STRING },
                      title: { type: Type.STRING },
                      prompt: { type: Type.STRING },
                      durationMin: { type: Type.INTEGER },
                    },
                  },
                },
              },
            },
          },
        });
        const parsed = JSON.parse(response.text ?? '{}');
        return res.json({ ok: true, data: parsed });
      }

      if (intent === 'question') {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Generate one meaningful or playful couple question for ${coupleNames} in the mood "${mood}". Return JSON with question and category.`,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                category: { type: Type.STRING },
              },
            },
          },
        });
        const parsed = JSON.parse(response.text ?? '{}');
        return res.json({ ok: true, data: parsed });
      }

      if (intent === 'bored') {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `${coupleNames} clicked "We're Bored" and have about ${minutes} minutes in a ${mood} mood. Suggest one creative activity we can do on Couplegram right now (games, movie, music, questions, memory, or mini date) in 2 short inviting sentences, plus a recommended tab ("room", "play", "watch", "music", "memories", or "date").`,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                suggestion: { type: Type.STRING },
                actionLabel: { type: Type.STRING },
                targetTab: { type: Type.STRING },
              },
            },
          },
        });
        const parsed = JSON.parse(response.text ?? '{}');
        return res.json({ ok: true, data: parsed });
      }

      if (!message.trim()) {
        return res.status(400).json({ error: 'Please enter a message for Couple AI.' });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Couple context: ${coupleNames}. Message: ${message}`,
        config: {
          systemInstruction:
            systemInstruction + ' Keep replies under 90 words, warm, practical, and easy to act on inside the app.',
        },
      });

      return res.json({
        ok: true,
        data: {
          reply: response.text ?? 'How about a quick round of Who Knows Me Better or listening to Our Songs together?',
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Couple AI right now.';
      console.error('Gemini API error:', msg);
      return res.status(502).json({
        error: 'Couple AI could not respond right now. Please try again in a moment.',
      });
    }
  });

  const server = http.createServer(app);

  // Real-Time WebSocket Room Server (WebRTC Signaling, Live Sync, Reactions, Typing)
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let currentClient: RoomClient | null = null;

    ws.on('message', (raw) => {
      try {
        const text = raw.toString();
        if (text.length > 65536) return;
        const msg = JSON.parse(text) as Record<string, unknown>;
        const type = typeof msg.type === 'string' ? msg.type : '';

        if (type === 'join') {
          const coupleId = sanitizeRoomId(msg.coupleId);
          const uid = sanitizeRoomId(msg.uid);
          const displayName =
            typeof msg.displayName === 'string' ? msg.displayName.slice(0, 60) : 'Partner';
          const inRoom = Boolean(msg.inRoom);
          const currentMode =
            typeof msg.currentMode === 'string' ? msg.currentMode.slice(0, 32) : 'idle';
          if (!coupleId || !uid) return;

          // Leave prior room if switching
          if (currentClient) {
            const oldPeers = rooms.get(currentClient.coupleId);
            oldPeers?.delete(currentClient);
            if (oldPeers && oldPeers.size === 0) {
              rooms.delete(currentClient.coupleId);
            }
          }

          currentClient = { ws, coupleId, uid, displayName, inRoom, currentMode };
          if (!rooms.has(coupleId)) {
            rooms.set(coupleId, new Set());
          }
          rooms.get(coupleId)!.add(currentClient);

          const participants = getRoomParticipants(coupleId);
          // Acknowledge join with current room participants
          ws.send(
            JSON.stringify({
              type: 'room:participants',
              participants,
            }),
          );
          // Notify partner
          broadcastToRoom(coupleId, ws, {
            type: 'room:participants',
            participants,
          });
          broadcastToRoom(coupleId, ws, {
            type: 'presence',
            uid,
            displayName,
            status: 'online',
            inRoom,
            currentMode,
            ts: Date.now(),
          });
          return;
        }

        if (!currentClient) return;

        if (type === 'room:enter' || type === 'room:leave' || type === 'room:mode') {
          if (type === 'room:enter') {
            currentClient.inRoom = true;
            if (typeof msg.currentMode === 'string') {
              currentClient.currentMode = msg.currentMode.slice(0, 32);
            }
          } else if (type === 'room:leave') {
            currentClient.inRoom = false;
            currentClient.currentMode = 'idle';
          } else if (type === 'room:mode' && typeof msg.currentMode === 'string') {
            currentClient.currentMode = msg.currentMode.slice(0, 32);
          }

          const participants = getRoomParticipants(currentClient.coupleId);
          broadcastToRoom(currentClient.coupleId, null, {
            type: 'room:participants',
            participants,
          });
          broadcastToRoom(currentClient.coupleId, ws, {
            type: 'presence',
            uid: currentClient.uid,
            displayName: currentClient.displayName,
            status: 'online',
            inRoom: currentClient.inRoom,
            currentMode: currentClient.currentMode,
            ts: Date.now(),
          });
          return;
        }

        const allowedRelayTypes = new Set([
          'reaction',
          'typing',
          'webrtc:signal',
          'media:sync',
          'music:sync',
          'game:event',
          'nudge',
          'im_here',
          'avatar:updated',
          'avatar:action',
        ]);

        if (allowedRelayTypes.has(type)) {
          if (type === 'avatar:action') {
            const now = Date.now();
            if (currentClient.lastActionAt && now - currentClient.lastActionAt < 400) {
              return;
            }
            currentClient.lastActionAt = now;
          }
          broadcastToRoom(currentClient.coupleId, ws, {
            ...msg,
            senderUid: currentClient.uid,
            senderName: currentClient.displayName,
            ts: Date.now(),
          });
        }
      } catch {
        // Ignore malformed websocket packets
      }
    });

    ws.on('close', () => {
      if (!currentClient) return;
      const peers = rooms.get(currentClient.coupleId);
      peers?.delete(currentClient);
      if (peers && peers.size === 0) {
        rooms.delete(currentClient.coupleId);
      } else {
        const participants = getRoomParticipants(currentClient.coupleId);
        broadcastToRoom(currentClient.coupleId, null, {
          type: 'room:participants',
          participants,
        });
        broadcastToRoom(currentClient.coupleId, null, {
          type: 'presence',
          uid: currentClient.uid,
          displayName: currentClient.displayName,
          status: 'offline',
          ts: Date.now(),
        });
      }
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Couplegram server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Couplegram server:', err);
  process.exit(1);
});
