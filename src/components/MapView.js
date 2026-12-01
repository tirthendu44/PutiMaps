import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  useMap,
} from "react-leaflet";

import L from "leaflet";

import destinationMarker from "../assets/PinLocation.gif";
import userMarker from "../assets/putiLocator.png";
import userMarker2 from "../assets/user.png";
import offRouteMarker from "../assets/putiLocator_alternating.gif";

import { preloadImage } from "../utils/preloadImage";

// Marker images are only requested once a marker first appears, so they used
// to pop in late. Start loading and decoding them as soon as the app starts.
[destinationMarker, userMarker, userMarker2, offRouteMarker].forEach(
  preloadImage
);

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

// Further than this from the route counts as "off route"
const OFF_ROUTE_METERS = 20;

// Must come back within this distance before the next off-route event can fire.
// Slightly smaller than OFF_ROUTE_METERS so GPS jitter right at the edge
// doesn't produce a burst of warnings.
const BACK_ON_ROUTE_METERS = 15;

// The first two off-route warnings are cut short; later ones play in full
const SHORT_WARNING_COUNT = 2;
const SHORT_WARNING_MS = 1500;

const ROTATION_TRANSITION = "transform 0.3s linear";

// While navigating the map is rotated, which also rotates Leaflet's own
// controls and popups. Hide those instead of showing them sideways.
const NAV_MODE_CSS = `
  .map-rotator .leaflet-control-container,
  .map-rotator .leaflet-popup-pane {
    display: none;
  }
`;

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------

// Pins that live inside the rotating map are turned the opposite way by the
// --map-rotation CSS variable (set on the rotating wrapper below), so they
// stay upright on screen instead of tilting with the map.
const searchLocationIcon = new L.DivIcon({
  html: `<img src="${destinationMarker}" style="width:40px;height:40px;display:block;transform:rotate(var(--map-rotation, 0deg));transform-origin:50% 100%;transition:var(--map-rotation-transition, none);" />`,
  className: "",
  iconSize: [40, 40],
  iconAnchor: [20, 40],
  popupAnchor: [0, -40],
});

const defaultuserLocationIcon = new L.Icon({
  iconUrl: userMarker2,
  iconSize: [40, 40],
  iconAnchor: [20, 40],
  popupAnchor: [0, -40],
});

// Navigation marker: always points up on screen, because the map itself turns
// to match the direction you're facing
const navigationUserIcon = new L.DivIcon({
  html: `<img src="${userMarker}" style="width:50px;height:50px;display:block;transform:rotate(var(--map-rotation, 0deg));transform-origin:center center;transition:var(--map-rotation-transition, none);" />`,
  className: "",
  iconSize: [50, 50],
  iconAnchor: [25, 25],
});

// Shown instead of the navigation marker while the off-route sound plays.
// Same size, anchor and counter-rotation as navigationUserIcon so the marker
// doesn't jump when it swaps.
const offRouteUserIcon = new L.DivIcon({
  html: `<img src="${offRouteMarker}" style="width:50px;height:50px;display:block;transform:rotate(var(--map-rotation, 0deg));transform-origin:center center;transition:var(--map-rotation-transition, none);" />`,
  className: "",
  iconSize: [50, 50],
  iconAnchor: [25, 25],
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Shortest distance in meters from a point to the route line. Measures to the
// line segments, not just the route's corner points, so being on a long
// straight stretch between two points doesn't look like being off route.
function distanceToRoute(lat, lon, coords) {
  const R = 6371000;
  const cosLat = Math.cos((lat * Math.PI) / 180);

  // Flat x/y in meters with the user at (0, 0) - accurate over short distances
  const toXY = ([pLat, pLon]) => [
    (((pLon - lon) * Math.PI) / 180) * R * cosLat,
    (((pLat - lat) * Math.PI) / 180) * R,
  ];

  let [ax, ay] = toXY(coords[0]);

  if (coords.length === 1) {
    return Math.hypot(ax, ay);
  }

  let min = Infinity;

  for (let i = 1; i < coords.length; i++) {
    const [bx, by] = toXY(coords[i]);
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSq = dx * dx + dy * dy;

    // Closest point on segment A-B to the origin, clamped to the segment
    let t = lengthSq === 0 ? 0 : -(ax * dx + ay * dy) / lengthSq;
    t = Math.max(0, Math.min(1, t));

    const distance = Math.hypot(ax + t * dx, ay + t * dy);
    if (distance < min) min = distance;

    ax = bx;
    ay = by;
  }

  return min;
}

// Turns a heading that wraps around (359 -> 1) into a continuous angle
// (359 -> 361), so the map turns the short way instead of spinning almost
// a full circle backwards.
function useContinuousHeading(heading, enabled) {
  const [value, setValue] = useState(0);
  const lastRef = useRef(null);

  useEffect(() => {
    if (!enabled) {
      lastRef.current = null;
      setValue(0);
      return;
    }

    const next = (((Number(heading) || 0) % 360) + 360) % 360;

    if (lastRef.current === null) {
      setValue(next);
    } else {
      const delta = ((next - lastRef.current + 540) % 360) - 180;
      setValue((current) => current + delta);
    }

    lastRef.current = next;
  }, [heading, enabled]);

  return value;
}

// ---------------------------------------------------------------------------
// Map helper components (must live inside <MapContainer>)
// ---------------------------------------------------------------------------

// Flies the map to the target ONLY when focusKey changes (a new search result,
// or the first time the user's location is known) or when navigation/route
// mode switches off. It must not depend on a freshly built array or on raw GPS
// values: that re-ran flyTo on every render, which made the map shake and
// undid the user's own drag/pinch gestures.
function ChangeView({
  lat,
  lon,
  focusKey,
  userLat,
  userLon,
  recenterSignal,
  showRoute,
  navigationMode,
}) {
  const map = useMap();

  // Always hold the latest targets without being effect dependencies
  const latestRef = useRef([lat, lon]);
  latestRef.current = [lat, lon];

  const userRef = useRef(null);
  userRef.current =
    Number.isFinite(userLat) && Number.isFinite(userLon)
      ? [userLat, userLon]
      : null;

  useEffect(() => {
    if (showRoute || navigationMode) return;
    map.flyTo(latestRef.current, 15, { duration: 1.5 });
  }, [focusKey, showRoute, navigationMode, map]);

  // The parent bumps `recenterSignal` every time the "my location" button is
  // pressed, so it works even if the map is already focused on the user's
  // location, or the user has dragged away from it.
  const lastSignalRef = useRef(recenterSignal);

  useEffect(() => {
    if (recenterSignal === lastSignalRef.current) return;
    lastSignalRef.current = recenterSignal;

    if (navigationMode || !userRef.current) return;
    map.flyTo(userRef.current, 15, { duration: 1 });
  }, [recenterSignal, navigationMode, map]);

  return null;
}

function FitBounds({ routeCoords }) {
  const map = useMap();

  useEffect(() => {
    if (routeCoords.length > 0) {
      map.fitBounds(routeCoords, {
        padding: [120, 120],
      });
    }
  }, [routeCoords, map]);

  return null;
}

function NavigationFollow({ userLocation, navigationMode, instant = false }) {
  const map = useMap();

  useEffect(() => {
    if (!navigationMode || !userLocation) {
      return;
    }

    const target = [Number(userLocation.lat), Number(userLocation.lon)];

    if (instant) {
      // While the loading screen covers the map, nobody sees the animation, so
      // skip it. It keeps the main thread free for the loading gif.
      map.setView(target, 18, { animate: false });
      return;
    }

    map.flyTo(target, 18, {
      animate: true,
      duration: 1,
    });
  }, [navigationMode, userLocation, map, instant]);

  return null;
}

// Mounted while navigation is getting ready. Calls onReady once the map has
// finished zooming in on the user and the tiles around them have loaded.
function NavigationReadyReporter({ onReady }) {
  const map = useMap();

  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    let finished = false;
    let settled = false;
    let graceTimer = null;
    const tileLayers = [];

    const finish = () => {
      if (finished) return;
      finished = true;
      onReadyRef.current?.();
    };

    // Tiles finished loading after the map came to rest at street level
    const handleTilesLoaded = () => {
      if (settled) finish();
    };

    // The map stopped moving at street level. If every tile was already
    // cached no new "load" event will come, so don't wait for one forever.
    const handleMoveEnd = () => {
      if (map.getZoom() < 18) return;

      settled = true;
      clearTimeout(graceTimer);
      graceTimer = setTimeout(finish, 700);
    };

    map.eachLayer((layer) => {
      if (layer instanceof L.TileLayer) {
        layer.on("load", handleTilesLoaded);
        tileLayers.push(layer);
      }
    });

    map.on("moveend", handleMoveEnd);

    // The map may already be at street level (an instant jump can finish
    // before this component starts listening), so check right away
    handleMoveEnd();

    return () => {
      clearTimeout(graceTimer);
      map.off("moveend", handleMoveEnd);
      tileLayers.forEach((layer) => layer.off("load", handleTilesLoaded));
    };
  }, [map]);

  return null;
}

// Leaflet only re-measures its container on window resize. The map container
// grows/shrinks when navigation starts/stops, so tell it to re-measure.
function SyncMapSize({ sizeKey }) {
  const map = useMap();

  useLayoutEffect(() => {
    map.invalidateSize({ animate: false });
  }, [map, sizeKey]);

  return null;
}

// While the map is rotated, Leaflet would read drags and pinches in the wrong
// direction, and while navigating the map follows you anyway - so turn manual
// panning and zooming off during navigation.
function LockInteractions({ locked }) {
  const map = useMap();

  useEffect(() => {
    const handlers = [
      map.dragging,
      map.touchZoom,
      map.doubleClickZoom,
      map.scrollWheelZoom,
      map.boxZoom,
      map.keyboard,
    ];

    handlers.forEach((handler) => {
      if (locked) {
        handler.disable();
      } else {
        handler.enable();
      }
    });
  }, [locked, map]);

  return null;
}

// ---------------------------------------------------------------------------
// MapView
// ---------------------------------------------------------------------------

const rootStyle = {
  position: "relative",
  width: "100%",
  height: "100%",
  overflow: "hidden",
};

function MapView({
  searchedLocation,
  userLocation,
  showRoute,
  navigationMode,
  heading,
  offRouteSound,
  recenterSignal = 0,
  onTilesLoaded,
  prepareNavigation = false,
  onNavigationReady,
}) {
  const [routeCoords, setRouteCoords] = useState([]);

  // Bumped to ask for a fresh route from the user's current position (reroute)
  const [routeVersion, setRouteVersion] = useState(0);

  const [rootSize, setRootSize] = useState({ width: 0, height: 0 });

  // true only while the off-route sound is actually playing. Drives which
  // marker is shown for the user during navigation.
  const [isWarningPlaying, setIsWarningPlaying] = useState(false);

  const rootRef = useRef(null);
  const audioRef = useRef(null);
  const userLocationRef = useRef(userLocation);

  // true from the moment you leave the route until you're back on it
  const isOffRouteRef = useRef(false);

  // How many off-route events have happened in the current navigation session
  const offRouteCountRef = useRef(0);

  // Timer that cuts the warning sound short for the first two off-route events
  const clipTimeoutRef = useRef(null);

  // The map looks and behaves like navigation (zoomed in, rotated, locked)
  // from the moment navigation starts getting ready, so everything is already
  // in place when navigationMode actually turns on.
  const navActive = navigationMode || prepareNavigation;

  const rotation = useContinuousHeading(heading, navActive);

  const hasUserLocation = Boolean(userLocation);

  // The destination is frozen while navigating: if searchedLocation changes
  // mid-navigation, the route, destination pin and rerouting keep using the
  // destination the trip started with.
  const destinationRef = useRef(searchedLocation);
  if (!navigationMode) {
    destinationRef.current = searchedLocation;
  }
  const destination = destinationRef.current;

  const userLat = userLocation ? Number(userLocation.lat) : null;
  const userLon = userLocation ? Number(userLocation.lon) : null;

  const centerLat = destination
    ? Number(destination.lat)
    : userLocation
    ? userLat
    : 22.5726;

  const centerLon = destination
    ? Number(destination.lon)
    : userLocation
    ? userLon
    : 88.3639;

  // Changes only when the map should re-focus: a new search result, or the
  // first time the user's location becomes known. NOT on every GPS update.
  const focusKey = destination
    ? `search:${centerLat},${centerLon}`
    : hasUserLocation
    ? "user"
    : "default";

  // Only used as MapContainer's initial center
  const center = [centerLat, centerLon];

  // Keep the latest location in a ref so the route request below can read it
  // without re-running on every GPS update
  useEffect(() => {
    userLocationRef.current = userLocation;
  }, [userLocation]);

  // Measure the area the map occupies
  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;

    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setRootSize({ width, height });
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Off-route sound
  useEffect(() => {
    if (!offRouteSound) return;

    const audio = new Audio(offRouteSound);
    audio.preload = "auto";
    audioRef.current = audio;

    // The marker goes back to normal whenever the sound stops: it played to
    // the end, or it was cut short / paused.
    const handleSoundStopped = () => setIsWarningPlaying(false);

    audio.addEventListener("ended", handleSoundStopped);
    audio.addEventListener("pause", handleSoundStopped);

    // Mobile browsers (iOS Safari especially) only allow code to play a sound
    // if that audio element was played during a tap at least once. Warnings
    // are triggered by GPS, not a tap, so do a silent play/pause on the first
    // touch or click to unlock it.
    const events = ["pointerdown", "touchend", "click"];

    const unlock = () => {
      events.forEach((name) => window.removeEventListener(name, unlock));

      audio.muted = true;
      audio
        .play()
        .then(() => {
          audio.pause();
          audio.currentTime = 0;
        })
        .catch(() => {})
        .finally(() => {
          audio.muted = false;
        });
    };

    events.forEach((name) => window.addEventListener(name, unlock));

    return () => {
      events.forEach((name) => window.removeEventListener(name, unlock));

      // Detach first so pausing here doesn't update state after cleanup
      audio.removeEventListener("ended", handleSoundStopped);
      audio.removeEventListener("pause", handleSoundStopped);

      audio.pause();
      if (audioRef.current === audio) {
        audioRef.current = null;
      }
    };
  }, [offRouteSound]);

  // Start every navigation session with a clean slate
  useEffect(() => {
    if (!navigationMode) {
      offRouteCountRef.current = 0;
      isOffRouteRef.current = false;
      clearTimeout(clipTimeoutRef.current);
      audioRef.current?.pause();
      setIsWarningPlaying(false);
    }
  }, [navigationMode]);

  // Stop any pending clip timer and the audio when the component unmounts
  useEffect(() => {
    return () => {
      clearTimeout(clipTimeoutRef.current);
      audioRef.current?.pause();
    };
  }, []);

  // Fetch the route. This deliberately does NOT re-run on every GPS update:
  // if it did, the route would be redrawn starting from wherever you are right
  // now, so you could never be far from it. It runs when the destination
  // changes, when directions or navigation are switched on, when your
  // location first becomes known, and when a reroute is requested.
  useEffect(() => {
    const start = userLocationRef.current;

    if (!showRoute || !start || !destination) {
      setRouteCoords([]);
      return;
    }

    let cancelled = false;

    const fetchRoute = async () => {
      try {
        const response = await fetch(
          `https://router.project-osrm.org/route/v1/driving/${start.lon},${start.lat};${destination.lon},${destination.lat}?overview=full&geometries=geojson`
        );

        const data = await response.json();

        if (cancelled || !data.routes || !data.routes.length) {
          return;
        }

        const coords = data.routes[0].geometry.coordinates.map(
          ([lng, lat]) => [lat, lng]
        );

        setRouteCoords(coords);
      } catch (error) {
        if (!cancelled) {
          console.error(error);
        }
      }
    };

    fetchRoute();

    return () => {
      cancelled = true;
    };
  }, [showRoute, hasUserLocation, destination, navigationMode, routeVersion]);

  // Off-route detection
  useEffect(() => {
    if (!navigationMode || !userLocation || routeCoords.length === 0) {
      return;
    }

    const distance = distanceToRoute(
      Number(userLocation.lat),
      Number(userLocation.lon),
      routeCoords
    );

    if (!isOffRouteRef.current && distance > OFF_ROUTE_METERS) {
      // Just left the route: this is one off-route event
      isOffRouteRef.current = true;
      offRouteCountRef.current += 1;

      const audio = audioRef.current;

      if (audio) {
        // A new warning replaces any pending clip timer from an earlier one,
        // so a leftover timer can't cut off a later full-length playback
        clearTimeout(clipTimeoutRef.current);

        audio.currentTime = 0;

        audio
          .play()
          .then(() => {
            // The sound really started, so show the warning marker with it.
            // (If the browser blocked the sound, there is no marker change
            // either, so the two always go together.)
            if (!audio.paused && !audio.ended) {
              setIsWarningPlaying(true);
            }
          })
          .catch((error) => {
            console.warn("Off-route sound could not play:", error);
          });

        // First two events: cut the sound off after 1.5 seconds.
        // From the third on, let it play to the end.
        if (offRouteCountRef.current <= SHORT_WARNING_COUNT) {
          clipTimeoutRef.current = setTimeout(() => {
            audio.pause();
          }, SHORT_WARNING_MS);
        }
      }

      // Get a new route from where you are now
      setRouteVersion((version) => version + 1);
    } else if (isOffRouteRef.current && distance <= BACK_ON_ROUTE_METERS) {
      // Back on the route: the next time you leave it counts as a new event
      isOffRouteRef.current = false;
    }
  }, [userLocation, routeCoords, navigationMode]);

  // -------------------------------------------------------------------------
  // Rotating the map for navigation
  //
  // The map is placed in a square wrapper as wide as the screen's diagonal and
  // turned by -heading, so whichever way you face is "up" on screen. The
  // wrapper is that big so its corners never leave blank gaps once rotated.
  // -------------------------------------------------------------------------

  const isRotating =
    navActive && rootSize.width > 0 && rootSize.height > 0;

  const diagonal = Math.ceil(Math.hypot(rootSize.width, rootSize.height));

  const rotatorStyle = isRotating
    ? {
        position: "absolute",
        top: "50%",
        left: "50%",
        width: diagonal,
        height: diagonal,
        marginTop: -diagonal / 2,
        marginLeft: -diagonal / 2,
        transform: `rotate(${-rotation}deg)`,
        transition: ROTATION_TRANSITION,
        willChange: "transform",
        "--map-rotation": `${rotation}deg`,
        "--map-rotation-transition": ROTATION_TRANSITION,
      }
    : {
        width: "100%",
        height: "100%",
        "--map-rotation": "0deg",
        "--map-rotation-transition": "none",
      };

  const sizeKey = isRotating
    ? `rotating-${diagonal}`
    : `flat-${rootSize.width}x${rootSize.height}`;

  return (
    <div ref={rootRef} style={rootStyle}>
      {isRotating && <style>{NAV_MODE_CSS}</style>}

      <div className="map-rotator" style={rotatorStyle}>
        <MapContainer
          center={center}
          zoom={15}
          className="map-container"
          style={{ width: "100%", height: "100%" }}
        >
          <ChangeView
            lat={centerLat}
            lon={centerLon}
            focusKey={focusKey}
            userLat={userLat}
            userLon={userLon}
            recenterSignal={recenterSignal}
            showRoute={showRoute}
            navigationMode={navActive}
          />

          <SyncMapSize sizeKey={sizeKey} />

          <LockInteractions locked={isRotating} />

          <TileLayer
            attribution="© OpenStreetMap contributors"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            eventHandlers={{
              // Fires when all tiles currently in view have loaded
              load: () => onTilesLoaded?.(),
            }}
          />

          {navActive && userLocation && (
            <NavigationFollow
              userLocation={userLocation}
              navigationMode={navActive}
              instant={prepareNavigation && !navigationMode}
            />
          )}

          {prepareNavigation && routeCoords.length > 0 && (
            <NavigationReadyReporter onReady={onNavigationReady} />
          )}

          {showRoute && routeCoords.length > 0 && (
            <>
              {!navActive && <FitBounds routeCoords={routeCoords} />}

              <Polyline
                positions={routeCoords}
                pathOptions={{
                  color: "#1a73e8",
                  weight: 6,
                  opacity: 0.9,
                }}
              />
            </>
          )}

          {destination && (
            <Marker
              position={[Number(destination.lat), Number(destination.lon)]}
              icon={searchLocationIcon}
            >
              <Popup>{destination.display_name}</Popup>
            </Marker>
          )}

          {userLocation && !navActive && (
            <Marker
              position={[Number(userLocation.lat), Number(userLocation.lon)]}
              icon={defaultuserLocationIcon}
            >
              <Popup>Your Location</Popup>
            </Marker>
          )}

          {userLocation && navActive && (
            <Marker
              position={[Number(userLocation.lat), Number(userLocation.lon)]}
              icon={
                navigationMode && isWarningPlaying
                  ? offRouteUserIcon
                  : navigationUserIcon
              }
            >
              <Popup>Your Location</Popup>
            </Marker>
          )}
        </MapContainer>
      </div>

      {/* Leaflet's own attribution is hidden while the map is rotated, but the
          OpenStreetMap credit has to stay visible */}
      {isRotating && (
        <div
          style={{
            position: "absolute",
            right: 8,
            bottom: "calc(8px + env(safe-area-inset-bottom, 0px))",
            zIndex: 1000,
            padding: "2px 6px",
            fontSize: 11,
            background: "rgba(255, 255, 255, 0.75)",
            borderRadius: 4,
            pointerEvents: "none",
          }}
        >
          © OpenStreetMap contributors
        </div>
      )}
    </div>
  );
}

export default MapView;