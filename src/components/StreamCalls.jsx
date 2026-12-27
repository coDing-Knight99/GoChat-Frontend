import { createContext, useContext, useEffect, useState } from "react";
import {
  CallingState, CallControls, RingingCall, SpeakerLayout, StreamCall,
  StreamVideo, StreamVideoClient, useCalls,
} from "@stream-io/video-react-sdk";
import axios from "axios";
import { toast } from "react-toastify";
import "@stream-io/video-react-sdk/dist/css/styles.css";
import "./StreamCalls.css";

const CallContext = createContext({ ready: false });
const baseUrl = import.meta.env.VITE_API_BASE_URL;

export function useStreamCalls() {
  return useContext(CallContext);
}

function CallOverlay() {
  const calls = useCalls();
  const active = calls.find((call) => call.state.callingState === CallingState.JOINED);
  const ringing = calls.find((call) => call.state.callingState === CallingState.RINGING);
  const call = active || ringing;
  if (!call) return null;

  return (
    <div className="str-video gochat-call-overlay">
      <StreamCall call={call}>
        {active ? (
          <section className="gochat-call-window" aria-label="Call in progress">
            <header className="gochat-call-header">
              <div>
                <span className="gochat-call-label">GOCHAT CALL</span>
                <h2>Call in progress</h2>
              </div>
              <span className="gochat-call-live"><i /> Live</span>
            </header>
            <div className="gochat-call-stage"><SpeakerLayout /></div>
            <footer className="gochat-call-controls"><CallControls /></footer>
          </section>
        ) : (
          <section className="gochat-ringing-window" aria-label="Call invitation">
            <RingingCall />
          </section>
        )}
      </StreamCall>
    </div>
  );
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

  async function startCall(username, video) {
    if (!client || starting) return;
    setStarting(true);
    try {
      const { data } = await axios.post(`${baseUrl}/calls/invite`, { username, video });
      const call = client.call(data.type, data.id);
      await call.join();
    } catch (error) {
      console.error("Could not start call", error);
      toast.error("Could not start the call.");
    } finally {
      setStarting(false);
    }
  }

  const content = <CallContext.Provider value={{ ready: !!client && !starting, startCall }}>
    {children}
  </CallContext.Provider>;
  return client ? <StreamVideo client={client}>{content}<CallOverlay /></StreamVideo> : content;
}

