import { useEffect, useRef, useState } from "react";

import pin from "../assets/putiLocator.png";

import "./SplashScreen.css";

// If loading stalls (location blocked, slow network), finish anyway
const MAX_WAIT_MS = 8000;

// Bar catches up to 100%, rests briefly, then the screen fades out
const FILL_MS = 450;
const HOLD_MS = 250;
const FADE_MS = 500;

// `progress` is a real loading percentage (0-100) supplied by the app
function SplashScreen({ progress = 0, onDone }) {
  const [timedOut, setTimedOut] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // The pin only appears once its image has fully loaded, so it never paints
  // in piece by piece
  const [pinReady, setPinReady] = useState(false);
  const pinRef = useRef(null);

  useEffect(() => {
    // Covers an image that finished loading before the load handler attached
    if (pinRef.current?.complete) {
      setPinReady(true);
    }
  }, []);

  // Keep the latest callback in a ref so timers are never restarted by a
  // parent re-render
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  // Safety net so the splash can never hang forever
  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), MAX_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  const value = timedOut ? 100 : Math.max(0, Math.min(100, progress));
  const complete = value >= 100;

  useEffect(() => {
    if (!complete) return;

    const leaveTimer = setTimeout(() => setLeaving(true), FILL_MS + HOLD_MS);
    const doneTimer = setTimeout(
      () => onDoneRef.current?.(),
      FILL_MS + HOLD_MS + FADE_MS
    );

    return () => {
      clearTimeout(leaveTimer);
      clearTimeout(doneTimer);
    };
  }, [complete]);

  return (
    <div
      className={`splash ${leaving ? "splash--leaving" : ""}`}
      style={{
        "--splash-fill-ms": `${FILL_MS}ms`,
        "--splash-fade-ms": `${FADE_MS}ms`,
      }}
      aria-busy={!complete}
    >
      <img
        ref={pinRef}
        src={pin}
        alt=""
        className={`splash__pin ${pinReady ? "splash__pin--ready" : ""}`}
        draggable="false"
        decoding="async"
        onLoad={() => setPinReady(true)}
      />

      <h1 className="splash__title">PutiMaps</h1>

      <div
        className="splash__track"
        role="progressbar"
        aria-label="Loading PutiMaps"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value)}
      >
        <div
          className="splash__fill"
          style={{ transform: `scaleX(${value / 100})` }}
        />
      </div>
    </div>
  );
}

export default SplashScreen;