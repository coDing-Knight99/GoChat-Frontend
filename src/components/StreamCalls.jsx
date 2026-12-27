import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  AcceptCallButton, CancelCallButton, CallingState, CallControls, PaginatedGridLayout, SpeakerLayout, StreamCall,
  StreamVideo, StreamVideoClient, useCalls, useCallStateHooks,
} from "@stream-io/video-react-sdk";
import axios from "axios";
import { toast } from "react-toastify";
import "@stream-io/video-react-sdk/dist/css/styles.css";
import "./StreamCalls.css";
import GroupCallPicker from "./GroupCallPicker";

const CallContext = createContext({ ready: false });
const baseUrl = import.meta.env.VITE_API_BASE_URL;

export function useStreamCalls() {
  return useContext(CallContext);
}

function useRingtone(enabled) {
  const audioRef = useRef(null);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const audio = new AudioContextClass();
    audioRef.current = audio;
    let timer;
    const beep = () => {
      if (audio.state !== "running") return;
      const start = audio.currentTime;
      for (const offset of [0, 0.32]) {
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.frequency.value = 660;
        gain.gain.setValueAtTime(0, start + offset);
        gain.gain.linearRampToValueAtTime(0.12, start + offset + 0.03);
        gain.gain.linearRampToValueAtTime(0, start + offset + 0.22);
        oscillator.connect(gain);
        gain.connect(audio.destination);
        oscillator.start(start + offset);
        oscillator.stop(start + offset + 0.23);
      }
    };
    const update = () => {
      setBlocked(audio.state !== "running");
      clearInterval(timer);
      if (audio.state === "running") {
        beep();
        timer = window.setInterval(beep, 2400);
      }
    };
    const resume = () => { void audio.resume().catch(() => {}); };
    audio.onstatechange = update;
    update();
    resume();
    window.addEventListener("pointerdown", resume);
    window.addEventListener("keydown", resume);
    return () => {
      window.removeEventListener("pointerdown", resume);
      window.removeEventListener("keydown", resume);
      clearInterval(timer);
      audio.onstatechange = null;
      audioRef.current = null;
      void audio.close().catch(() => {});
    };
  }, [enabled]);

  return { blocked, enable: () => { void audioRef.current?.resume().catch(() => {}); } };
}

function CallWindow({ call }) {
  const { useCallCallingState, useCallMembers } = useCallStateHooks();
  const [inviteOpen, setInviteOpen] = useState(false);
  const state = useCallCallingState();
  const members = useCallMembers();
  const peer = members?.find((member) => member.user_id !== call.currentUserId);
  const active = state === CallingState.JOINED || state === CallingState.RECONNECTING;
  const ringing = state === CallingState.RINGING;
  const ringtone = useRingtone(ringing && !call.isCreatedByMe);
  async function inviteParticipants(usernames) {
    try {
      await axios.post(`${baseUrl}/calls/participants`, { id: call.id, type: call.type, usernames });
      toast.success("Participants invited.");
      return true;
    } catch (error) {
      console.error("Could not invite participants", error);
      return false;
    }
  }
  if (!active && !ringing && state !== CallingState.JOINING) return null;

  return (
    <div className="str-video gochat-call-overlay">
        {active ? (
          <section className="gochat-call-window" aria-label="Call in progress">
            <header className="gochat-call-header">
              <div>
                <span className="gochat-call-label">GOCHAT CALL</span>
                <h2>Call in progress</h2>
              </div>
              <span className="gochat-call-live"><i /> {state === CallingState.RECONNECTING ? "Reconnecting" : "Live"}</span>
            </header>
            <div className="gochat-call-stage">
              {members?.length > 2 ? <PaginatedGridLayout /> : <SpeakerLayout />}
            </div>
            <footer className="gochat-call-controls">
              <CallControls />
              <button type="button" className="gochat-invite-button" onClick={() => setInviteOpen(true)}>Invite people</button>
            </footer>
            {inviteOpen && (
              <GroupCallPicker inviting excluded={(members || []).map((member) => member.user_id)}
                onClose={() => setInviteOpen(false)} onSubmit={inviteParticipants} />
            )}
          </section>
        ) : (
          <section className="gochat-ringing-window" aria-label="Call invitation">
            <div className="gochat-ring-content">
              <span className="gochat-call-label">GOCHAT CALL</span>
              <h2>{state === CallingState.JOINING ? "Connecting…" : call.isCreatedByMe ? "Calling…" : "Incoming call"}</h2>
              <p>{peer?.user?.name || peer?.user_id || "GoChat contact"}</p>
              {ringing && (
                <div className="gochat-ring-controls">
                  {!call.isCreatedByMe && (
                    <div>
                      <AcceptCallButton onAccept={(error) => {
                        if (error) toast.error("Could not join the call. Check your microphone and camera permissions.");
                      }} />
                      <span>Accept</span>
                    </div>
                  )}
                  <div>
                    <CancelCallButton onClick={() => {
                      void call.leave({ reject: true, reason: call.isCreatedByMe ? "cancel" : "decline" })
                        .catch(() => toast.error("Could not dismiss the call."));
                    }} />
                    <span>{call.isCreatedByMe ? "Cancel" : "Decline"}</span>
                  </div>
                </div>
              )}
            </div>
            {ringing && !call.isCreatedByMe && ringtone.blocked && (
              <button type="button" className="gochat-enable-ringtone" onClick={ringtone.enable}>
                Enable ringtone
              </button>
            )}
          </section>
        )}
    </div>
  );
}

function CallOverlay() {
  const calls = useCalls();
  return calls.map((call) => (
    <StreamCall key={call.cid} call={call}>
      <CallWindow call={call} />
    </StreamCall>
  ));
}

// The session endpoint supplies the current user's Stream connection details.
export function StreamCallsProvider({ children }) {
  const [client, setClient] = useState(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let disposed = false;
    let current;
    async function connect() {
      try {
        const { data } = await axios.get(`${baseUrl}/calls/session`);
        if (disposed) return;
        current = new StreamVideoClient({
          apiKey: data.api_key,
          user: { id: data.user_id },
          tokenProvider: async () => {
            const response = await axios.get(`${baseUrl}/calls/session`);
            return response.data.token;
          },
        });
        setClient(current);
      } catch (error) {
        if (!disposed) console.error("Could not initialize calling", error);
      }
    }
    connect();
    return () => {
      disposed = true;
      if (current) void current.disconnectUser();
      setClient(null);
    };
  }, []);

  async function startCall(usernames, video) {
    if (!client || starting) return false;
    setStarting(true);
    try {
      const recipients = Array.isArray(usernames) ? usernames : [usernames];
      const { data } = await axios.post(`${baseUrl}/calls/invite`, { usernames: recipients, video });
      const call = client.call(data.type, data.id);
      // Let Stream ring first and join the caller after the recipient accepts.
      await call.getOrCreate({ ring: true, video });
      return true;
    } catch (error) {
      console.error("Could not start call", error);
      toast.error("Could not start the call.");
      return false;
    } finally {
      setStarting(false);
    }
  }

  const content = <CallContext.Provider value={{ ready: !!client && !starting, startCall }}>
    {children}
  </CallContext.Provider>;
  return client ? <StreamVideo client={client}>{content}<CallOverlay /></StreamVideo> : content;
}

