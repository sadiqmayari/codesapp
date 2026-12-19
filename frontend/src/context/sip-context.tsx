'use client';

// In-browser softphone for WhatsApp Business Calling (self-hosted Asterisk SIP).
// Registers over WSS/WebRTC as the browser agent and drives call state. The UI
// lives in components/softphone/softphone-widget.tsx.
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  type ReactNode,
} from 'react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/context/auth-context';
import { useToast } from '@/components/toast';

// Plain-language reason for a call that failed on THIS device (mic blocked,
// audio could not connect). Remote cancels/busy/no-answer return null.
function localFailMessage(e: any): string | null {
  const cause = String(e?.cause ?? '');
  if (e?.originator !== 'local' && e?.originator !== 'system') return null;
  if (cause === 'User Denied Media Access')
    return 'Call dropped: microphone is blocked. Allow the microphone for this site in your browser settings, then try again.';
  if (cause === 'WebRTC Error' || cause === 'Incompatible SDP' || cause === 'Bad Media Description')
    return 'Call dropped: the call audio could not connect on this device. Try Chrome on a computer, or another network.';
  if (cause === 'Connection Error' || cause === 'Request Timeout' || cause === 'SIP Failure Code')
    return 'Call dropped: lost connection to the call server. Check your internet and try again.';
  return null;
}

type SipCreds = {
  configured: boolean;
  wssUrl: string;
  realm: string;
  username: string;
  password: string;
};

export type CallState = 'idle' | 'ringing-in' | 'ringing-out' | 'in-call' | 'ended';

type ActiveCall = {
  direction: 'inbound' | 'outbound';
  peer: string; // display number
  startedAt: number | null; // answered timestamp
};

type SipApi = {
  ready: boolean; // registered to Asterisk
  available: boolean; // feature configured (creds present)
  state: CallState;
  call: ActiveCall | null;
  muted: boolean;
  placeCall: (number: string) => void;
  answer: () => void;
  hangup: () => void;
  toggleMute: () => void;
};

const SipContext = createContext<SipApi | null>(null);
export const useSip = () => useContext(SipContext);

export function SipProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const [available, setAvailable] = useState(false);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<CallState>('idle');
  const [call, setCall] = useState<ActiveCall | null>(null);
  const [muted, setMuted] = useState(false);

  const uaRef = useRef<any>(null);
  const sessionRef = useRef<any>(null);
  const credsRef = useRef<SipCreds | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Lazy <audio> sink for the remote stream.
  useEffect(() => {
    const el = document.createElement('audio');
    el.autoplay = true;
    (el as any).playsInline = true;
    el.style.display = 'none';
    document.body.appendChild(el);
    audioRef.current = el;
    return () => {
      el.remove();
    };
  }, []);

  const attachMedia = useCallback((session: any) => {
    try {
      const pc = session.connection;
      if (!pc) return;
      pc.addEventListener('track', (e: any) => {
        if (audioRef.current && e.streams && e.streams[0]) {
          audioRef.current.srcObject = e.streams[0];
        }
      });
    } catch {
      /* best-effort */
    }
  }, []);

  const wireSession = useCallback(
    (session: any, direction: 'inbound' | 'outbound', peer: string) => {
      sessionRef.current = session;
      setMuted(false);
      session.on('accepted', () => {
        setState('in-call');
        setCall((c) => (c ? { ...c, startedAt: Date.now() } : c));
      });
      session.on('confirmed', () => setState('in-call'));
      session.on('ended', () => {
        setState('ended');
        setCall(null);
        sessionRef.current = null;
        setTimeout(() => setState('idle'), 400);
      });
      session.on('failed', (e: any) => {
        console.warn('[softphone] call failed', e?.originator, e?.cause, e?.message?.status_code);
        const msg = localFailMessage(e);
        if (msg) toastRef.current.error(msg);
        setState('ended');
        setCall(null);
        sessionRef.current = null;
        setTimeout(() => setState('idle'), 600);
      });
      session.on('peerconnection', (e: any) => {
        try {
          e.peerconnection.addEventListener('track', (ev: any) => {
            if (audioRef.current && ev.streams?.[0])
              audioRef.current.srcObject = ev.streams[0];
          });
        } catch {
          /* noop */
        }
      });
      attachMedia(session);
      setCall({ direction, peer, startedAt: direction === 'outbound' ? null : null });
      setState(direction === 'inbound' ? 'ringing-in' : 'ringing-out');
    },
    [attachMedia],
  );

  // Register when authenticated + creds available.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const creds = await apiFetch<SipCreds>('/calls/sip-credentials');
        if (cancelled || !creds?.configured || !creds.wssUrl || !creds.password) {
          setAvailable(false);
          return;
        }
        credsRef.current = creds;
        setAvailable(true);
        const JsSIP = (await import('jssip')).default as any;
        const socket = new JsSIP.WebSocketInterface(creds.wssUrl);
        const ua = new JsSIP.UA({
          sockets: [socket],
          uri: `sip:${creds.username}@${creds.realm}`,
          password: creds.password,
          register: true,
          session_timers: false,
        });
        uaRef.current = ua;
        ua.on('registered', () => setReady(true));
        ua.on('unregistered', () => setReady(false));
        ua.on('registrationFailed', () => setReady(false));
        ua.on('newRTCSession', (data: any) => {
          const session = data.session;
          if (sessionRef.current) {
            // Already on a call — reject the new one.
            try {
              session.terminate({ status_code: 486 });
            } catch {
              /* noop */
            }
            return;
          }
          if (session.direction === 'incoming') {
            // Prefer the SIP display name (Meta forwards the caller's WhatsApp
            // profile name) over the bare number, so the ring card shows who's
            // calling — fall back to the number, then 'Unknown'.
            const ri = session.remote_identity;
            const dn = (ri?.display_name ?? '').trim();
            const peer = dn || ri?.uri?.user || 'Unknown';
            wireSession(session, 'inbound', peer);
          }
        });
        ua.start();
      } catch {
        setAvailable(false);
      }
    })();
    return () => {
      cancelled = true;
      try {
        sessionRef.current?.terminate();
      } catch {
        /* noop */
      }
      try {
        uaRef.current?.stop();
      } catch {
        /* noop */
      }
      uaRef.current = null;
      sessionRef.current = null;
      setReady(false);
    };
  }, [user, wireSession]);

  const placeCall = useCallback(
    (number: string) => {
      const ua = uaRef.current;
      const creds = credsRef.current;
      if (!ua || !creds || sessionRef.current) return;
      const target = `sip:${number.replace(/[^\d+]/g, '')}@${creds.realm}`;
      const session = ua.call(target, {
        mediaConstraints: { audio: true, video: false },
        rtcOfferConstraints: { offerToReceiveAudio: true, offerToReceiveVideo: false },
      });
      wireSession(session, 'outbound', number);
    },
    [wireSession],
  );

  const answer = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    try {
      session.answer({ mediaConstraints: { audio: true, video: false } });
    } catch {
      /* noop */
    }
  }, []);

  const hangup = useCallback(() => {
    const session = sessionRef.current;
    try {
      session?.terminate();
    } catch {
      /* noop */
    }
  }, []);

  const toggleMute = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    try {
      if (muted) session.unmute({ audio: true });
      else session.mute({ audio: true });
      setMuted((m) => !m);
    } catch {
      /* noop */
    }
  }, [muted]);

  // --- Incoming ringer (WebAudio warble) + desktop notification ---
  const ringerRef = useRef<{ start: () => void; stop: () => void } | null>(null);
  useEffect(() => {
    let actx: AudioContext | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    // Classic telephone ring: 440+480 Hz dual tone with a ~20 Hz tremolo (the
    // "bell trill"), 2 s ring burst then a 2 s gap — the familiar "briiing".
    const ring = () => {
      try {
        actx =
          actx ||
          new (window.AudioContext || (window as any).webkitAudioContext)();
        if (actx.state === 'suspended') actx.resume().catch(() => {});
        const now = actx.currentTime;
        const dur = 2.0;
        [440, 480].forEach((freq) => {
          const o = actx!.createOscillator();
          const g = actx!.createGain();
          o.type = 'sine';
          o.frequency.value = freq;
          // tremolo LFO for the mechanical-bell trill
          const lfo = actx!.createOscillator();
          const lfoGain = actx!.createGain();
          lfo.type = 'sine';
          lfo.frequency.value = 20;
          lfoGain.gain.value = 0.12;
          lfo.connect(lfoGain);
          lfoGain.connect(g.gain);
          o.connect(g);
          g.connect(actx!.destination);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.exponentialRampToValueAtTime(0.3, now + 0.04);
          g.gain.setValueAtTime(0.3, now + dur - 0.08);
          g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
          o.start(now);
          o.stop(now + dur + 0.02);
          lfo.start(now);
          lfo.stop(now + dur + 0.02);
        });
      } catch {
        /* audio blocked — card still shows */
      }
    };
    ringerRef.current = {
      start: () => {
        if (timer) return;
        ring();
        timer = setInterval(ring, 4000);
      },
      stop: () => {
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
      },
    };
    return () => {
      ringerRef.current?.stop();
      try {
        actx?.close();
      } catch {
        /* noop */
      }
    };
  }, []);

  useEffect(() => {
    if (state === 'ringing-in') {
      ringerRef.current?.start();
      try {
        if (
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted' &&
          typeof document !== 'undefined' &&
          document.hidden
        ) {
          const n = new Notification('📞 Incoming WhatsApp call', {
            body: call?.peer ?? '',
            tag: 'wa-incoming-call',
          });
          n.onclick = () => {
            window.focus();
            n.close();
          };
        }
      } catch {
        /* noop */
      }
    } else {
      ringerRef.current?.stop();
    }
  }, [state, call?.peer]);

  return (
    <SipContext.Provider
      value={{ ready, available, state, call, muted, placeCall, answer, hangup, toggleMute }}
    >
      {children}
    </SipContext.Provider>
  );
}
