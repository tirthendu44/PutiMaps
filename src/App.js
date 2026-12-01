import { useState, useEffect, useRef, useCallback } from "react";

import "./App.css";

import SearchBar from "./components/SearchBar";
import MapView from "./components/MapView";
import SplashScreen from "./components/SplashScreen";
import { getGifDuration } from "./utils/gifDuration";
import { preloadImage } from "./utils/preloadImage";

import {
  searchLocation,
  searchPOI,
  searchPhoton,
} from "./services/locationApi";

import myLocationIcon from "./assets/my-location.png";
import directionIcon from "./assets/direction.png";
import loadingCar from "./assets/loading_car.gif";
import wawawa from "./assets/wawawa.ogg";

// Fetch and decode the loading gif up front so it plays smoothly from its
// first frame instead of loading while it is already on screen
preloadImage(loadingCar);

function App() {
  const [searchedLocation, setSearchedLocation] =
    useState(null);

  const [userLocation, setUserLocation] =
    useState(null);

  const [showRoute, setShowRoute] =
    useState(false);

  const [navigationMode, setNavigationMode] =
    useState(false);

  const [heading, setHeading] =
    useState(0);

  const [
    isLoadingNavigation,
    setIsLoadingNavigation,
  ] = useState(false);

  // Loading screen shown when the site opens
  const [showSplash, setShowSplash] =
    useState(true);

  const handleSplashDone = useCallback(() => {
    setShowSplash(false);
  }, []);

  // Real loading milestones that drive the splash screen's bar
  const [pageLoaded, setPageLoaded] =
    useState(false);

  const [locationSettled, setLocationSettled] =
    useState(false);

  const [tilesLoaded, setTilesLoaded] =
    useState(false);

  const handleTilesLoaded = useCallback(() => {
    setTilesLoaded(true);
  }, []);

  // Page assets and fonts finished loading
  useEffect(() => {
    let cancelled = false;

    const pageReady = new Promise((resolve) => {
      if (document.readyState === "complete") {
        resolve();
      } else {
        window.addEventListener("load", resolve, {
          once: true,
        });
      }
    });

    const fontsReady = document.fonts?.ready
      ? document.fonts.ready
      : Promise.resolve();

    Promise.all([pageReady, fontsReady])
      .catch(() => {})
      .then(() => {
        if (!cancelled) setPageLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Bumped every time the "my location" button is pressed. MapView flies to
  // the user's location whenever this number changes.
  const [recenterSignal, setRecenterSignal] =
    useState(0);

  // True while navigation is starting or running. A ref (not just state) so
  // async handlers like handleSearch see the latest value after an await.
  const navigationLockedRef = useRef(false);

  useEffect(() => {
    navigationLockedRef.current =
      navigationMode || isLoadingNavigation;
  }, [navigationMode, isLoadingNavigation]);

  // -------------------------------------------------------------------------
  // Starting navigation
  //
  // Tapping the drive button shows the loading car. While it plays, MapView
  // gets the map ready (zoomed in, rotated, tiles loaded). Navigation starts
  // only when BOTH are finished: the gif has played through once, and the map
  // is ready.
  // -------------------------------------------------------------------------

  // Used until the gif's real length has been read from the file
  const DEFAULT_GIF_MS = 3000;

  // Extra time allowed for the map to get ready after the gif has finished
  const READY_GRACE_MS = 4000;

  const gifDurationRef = useRef(DEFAULT_GIF_MS);
  const prepTimersRef = useRef([]);

  const [gifDone, setGifDone] =
    useState(false);

  const [navReady, setNavReady] =
    useState(false);

  // Read how long one play-through of the gif lasts (this also warms the
  // cache, so it starts instantly when shown)
  useEffect(() => {
    let cancelled = false;

    fetch(loadingCar)
      .then((response) => response.arrayBuffer())
      .then((buffer) => {
        const ms = getGifDuration(buffer);

        if (!cancelled && ms > 0) {
          gifDurationRef.current = ms;
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const clearPrepTimers = useCallback(() => {
    prepTimersRef.current.forEach(clearTimeout);
    prepTimersRef.current = [];
  }, []);

  useEffect(() => clearPrepTimers, [clearPrepTimers]);

  const handleNavigationReady = useCallback(() => {
    setNavReady(true);
  }, []);

  const cancelNavigationPrep = useCallback(() => {
    clearPrepTimers();
    setIsLoadingNavigation(false);
    setGifDone(false);
    setNavReady(false);
  }, [clearPrepTimers]);

  // Both finished: switch to navigation
  useEffect(() => {
    if (isLoadingNavigation && gifDone && navReady) {
      clearPrepTimers();

      setIsLoadingNavigation(false);
      setGifDone(false);
      setNavReady(false);

      setNavigationMode(true);
    }
  }, [isLoadingNavigation, gifDone, navReady, clearPrepTimers]);

  useEffect(() => {
    const watchId =
      navigator.geolocation.watchPosition(
        (position) => {

          // The device has responded with a reading (even a rough one)
          setLocationSettled(true);

          if (
            position.coords.accuracy > 50
          ) {
            return;
          }

          setUserLocation((prev) => {

            const newLat =
              position.coords.latitude;

            const newLon =
              position.coords.longitude;

            if (!prev) {
              return {
                lat: newLat,
                lon: newLon,
                display_name:
                  "My Location",
              };
            }

            const distance =
              Math.sqrt(
                Math.pow(
                  newLat - prev.lat,
                  2
                ) +
                  Math.pow(
                    newLon - prev.lon,
                    2
                  )
              );

            if (
              distance <
              0.00005
            ) {
              return prev;
            }

            return {
              lat: newLat,
              lon: newLon,
              display_name:
                "My Location",
            };
          });

        },
        (error) => {
          console.error(error);

          // Location failed, so there is nothing more to wait for
          setLocationSettled(true);

          alert(
            "Location access denied"
          );
        },
        {
          enableHighAccuracy: true,
          maximumAge: 2000,
          timeout: 15000,
        }
      );

    return () => {
      navigator.geolocation.clearWatch(
        watchId
      );
    };
  }, []);

  useEffect(() => {
    let handleOrientation = null;
    let cancelled = false;

    // The compass can fire dozens of times per second and every update
    // re-renders the app and map. Only pass on meaningful changes.
    let lastHeading = null;
    let lastHeadingTime = 0;

    const enableOrientation =
      async () => {
        try {

          if (
            typeof DeviceOrientationEvent !==
              "undefined" &&
            typeof DeviceOrientationEvent
              .requestPermission ===
              "function"
          ) {
            const permission =
              await DeviceOrientationEvent.requestPermission();

            if (
              permission !== "granted"
            ) {
              return;
            }
          }

          if (cancelled) return;

          handleOrientation =
            (event) => {
              let currentHeading = 0;

              if (
                event.webkitCompassHeading
              ) {
                currentHeading =
                  event.webkitCompassHeading;
              } else if (
                event.alpha != null
              ) {
                currentHeading =
                  360 -
                  event.alpha;
              }

              const rounded =
                Math.round(
                  currentHeading
                );

              const now =
                performance.now();

              // Smallest angle between the new and last heading (handles
              // the 359 -> 1 wrap-around)
              const change =
                lastHeading === null
                  ? 360
                  : Math.abs(
                      ((rounded -
                        lastHeading +
                        540) %
                        360) -
                        180
                    );

              if (
                change < 2 ||
                now - lastHeadingTime < 100
              ) {
                return;
              }

              lastHeading = rounded;
              lastHeadingTime = now;

              setHeading(rounded);
            };

          window.addEventListener(
            "deviceorientation",
            handleOrientation,
            true
          );

        } catch (err) {
          console.error(err);
        }
      };

    enableOrientation();

    // Remove the same function that was added (the old cleanup passed a new
    // empty function, which removed nothing)
    return () => {
      cancelled = true;

      if (handleOrientation) {
        window.removeEventListener(
          "deviceorientation",
          handleOrientation,
          true
        );
      }
    };
  }, []);

  // `query` is either:
  //   - a string the user typed, or
  //   - a location object ({ lat, lon, display_name }) picked from the
  //     suggestions, which already has coordinates and needs no lookup
  const handleSearch =
    async (query) => {
      // Don't let a search change the destination while navigating
      if (navigationLockedRef.current) {
        return;
      }

      let result = null;

      if (query && typeof query === "object") {
        // Picked from suggestions: coordinates are already known
        result = query;
      } else {
        // Typed search: try Nominatim, then Photon, then nearby POIs
        result =
          await searchLocation(query);

        if (!result) {
          result =
            await searchPhoton(
              query,
              userLocation
            );
        }

        if (
          !result &&
          userLocation
        ) {
          const poiResults =
            await searchPOI(
              query,
              userLocation.lat,
              userLocation.lon
            );

          if (
            poiResults &&
            poiResults.length > 0
          ) {
            result =
              poiResults[0];
          }
        }
      }

      // Navigation may have started while the search was in flight
      if (navigationLockedRef.current) {
        return;
      }

      if (result) {
        setSearchedLocation(
          result
        );

        setShowRoute(false);

        setNavigationMode(
          false
        );
      } else {
        alert(
          "No matching location found."
        );
      }
    };

  const getMyLocation = () => {
    // While navigating the map already follows you, and this button must not
    // end the trip
    if (navigationLockedRef.current) {
      return;
    }

    // watchPosition already keeps userLocation fresh, so use it right away
    // instead of waiting for a brand-new GPS fix
    if (userLocation) {
      setShowRoute(false);

      setNavigationMode(false);

      // Tell MapView to fly to the user's location, even if it is already
      // focused there or the user has dragged/pinched away
      setRecenterSignal((n) => n + 1);

      return;
    }

    // No location yet (for example the watcher is still waiting for an
    // accurate enough fix): ask once, accepting a recent cached position
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLocation({
          lat: position.coords.latitude,
          lon: position.coords.longitude,
          display_name:
            "My Location",
        });

        setShowRoute(false);

        setNavigationMode(false);

        setRecenterSignal((n) => n + 1);
      },
      () => {
        alert(
          "Unable to fetch location."
        );
      },
      {
        enableHighAccuracy: true,
        maximumAge: 10000,
        timeout: 10000,
      }
    );
  };

  const removeLocation = () => {
    cancelNavigationPrep();

    setSearchedLocation(null);

    setShowRoute(false);

    setNavigationMode(false);
  };

  const startNavigation = () => {
    // Ignore extra taps while already getting ready
    if (isLoadingNavigation) {
      return;
    }

    clearPrepTimers();

    setGifDone(false);
    setNavReady(false);
    setIsLoadingNavigation(true);

    const gifMs = gifDurationRef.current;

    prepTimersRef.current = [
      // The gif has played through once
      setTimeout(() => setGifDone(true), gifMs),

      // Safety net: never wait on the map forever
      setTimeout(() => setNavReady(true), gifMs + READY_GRACE_MS),
    ];
  };

  return (
    <div className="app">

      {showSplash && (
        <SplashScreen
          progress={
            (pageLoaded ? 20 : 0) +
            (locationSettled ? 40 : 0) +
            (tilesLoaded ? 40 : 0)
          }
          onDone={handleSplashDone}
        />
      )}

      <SearchBar
        onSearch={handleSearch}
        userLocation={userLocation}
      />

      {searchedLocation && (
        <div className="location-pill">
          <span>
            {
              searchedLocation.display_name
                .split(",")[0]
            }
          </span>

          <button
            className="remove-location"
            onClick={
              removeLocation
            }
          >
            ✕
          </button>
        </div>
      )}

      {searchedLocation &&
        userLocation &&
        !showRoute && (
          <button
            className="direction-btn"
            onClick={() =>
              setShowRoute(true)
            }
          >
            <img
              src={
                directionIcon
              }
              alt="Directions"
              className="direction-icon"
            />
          </button>
        )}

      {searchedLocation &&
        userLocation &&
        showRoute &&
        !navigationMode && (
          <button
            className="drive-btn"
            onClick={
              startNavigation
            }
          >
            🚗
          </button>
        )}

      <button
        className="location-btn"
        onClick={
          getMyLocation
        }
      >
        <img
          src={myLocationIcon}
          alt="My Location"
          className="location-icon"
        />
      </button>

      {isLoadingNavigation && (
        <div className="navigation-loader">
          <img
            src={loadingCar}
            alt="Loading"
            className="loading-car-gif"
          />
        </div>
      )}

      <MapView
        searchedLocation={
          searchedLocation
        }
        userLocation={
          userLocation
        }
        showRoute={showRoute}
        navigationMode={
          navigationMode
        }
        heading={heading}
        offRouteSound={wawawa}
        recenterSignal={
          recenterSignal
        }
        onTilesLoaded={
          handleTilesLoaded
        }
        prepareNavigation={
          isLoadingNavigation
        }
        onNavigationReady={
          handleNavigationReady
        }
      />

    </div>
  );
}

export default App;